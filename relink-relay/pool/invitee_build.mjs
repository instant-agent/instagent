#!/usr/bin/env node
// NeurIPS 2026 invitees and their contact candidates (11-29, docs/INVITEE-CONTEXT.md §4.1–4.2, §5).
// One row per likely invitee: the authors with an e-mail (progress/author_contacts.csv, qi_enrich.py contacts) and the
// job-portal people (neurip-search-rd.jobseeker, plus the four on the old attendee list who are not there), merged by
// e-mail. Every e-mail or phone is one candidate row keyed to one invitee; an address claimed by two people who are not
// plainly the same person is given to neither and listed for a human. Written to the private D1
// (instagent-neurips-private-rnd), which no public Worker reads; contact data never goes into git or a log.
//
//   node relink-relay/pool/invitee_build.mjs fetch            jobseeker / cv_phone / attendee → pool/invitee/in/*.json
//   node relink-relay/pool/invitee_build.mjs build            → pool/invitee/out/{invitee,contact_candidate}.json + report.json
//   node relink-relay/pool/invitee_build.mjs schema           create the tables (IF NOT EXISTS) in the private D1
//   node relink-relay/pool/invitee_build.mjs load [--dry]     upsert the built rows, in batches, with --command only
//   node relink-relay/pool/invitee_build.mjs invited <ids>    mark invitations sent (prepared → invited), after a mailing
//   node relink-relay/pool/invitee_build.mjs own <handle> …   someone invited by their own address (h<handle>)
// Options: --contacts <author_contacts.csv> (default pool/progress/author_contacts.csv), WRANGLER=<path to wrangler.js>.
import { contactKey } from "../live/context/share.js";

export const SOURCE_ORDER = ["portal", "openreview_pdf", "arxiv_pdf", "latex", "homepage", "cv"];
const SOURCE_NAME = { "or-pdf": "openreview_pdf", "arxiv-pdf": "arxiv_pdf", latex: "latex", homepage: "homepage", portal: "portal", cv: "cv" };

export const normEmail = (s) => String(s || "").trim().toLowerCase();
const isEmail = (s) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
export const normName = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();

// "a@x.org<arxiv-pdf,homepage> b@y.edu<or-pdf>" → [{ value, sources }]; a bare address in `emails` keeps no source
export function parseEmailSources(emails, sources) {
  const out = new Map();
  for (const m of String(sources || "").matchAll(/([^\s<>]+)<([^>]*)>/g)) {
    const v = normEmail(m[1]);
    if (!isEmail(v)) continue;
    const it = out.get(v) || out.set(v, { value: v, sources: [] }).get(v);
    for (const s of m[2].split(/[,+/\s]+/).filter(Boolean)) if (!it.sources.includes(s)) it.sources.push(s);
  }
  for (const e of String(emails || "").split(/\s+/)) {
    const v = normEmail(e);
    if (isEmail(v) && !out.has(v)) out.set(v, { value: v, sources: [] });
  }
  return [...out.values()];
}

const rank = (sources) => Math.min(...(sources.length ? sources : ["?"]).map((s) => { const i = SOURCE_ORDER.indexOf(s); return i < 0 ? 99 : i; }));
// the address an invitation goes to: the one they gave the portal themselves, else the best-sourced one
export function pickInviteEmail(items) {
  return [...items].sort((a, b) => rank(a.sources) - rank(b.sources) || b.sources.length - a.sources.length || a.value.localeCompare(b.value))[0]?.value || "";
}

// authors: [{author_id, name, institution, emails, email_sources}]; jobseekers: [{id, name, institution, country, venue,
// student, presenting, cv_id, author_id, email}]; phones: [{jobseeker_id, e164, phone}]; attendees: the old list's rows
// ({id: "att:<12>", name, institution, venues, student, presenting, email}) — used only for people not on the portal list
// overrides: what a person decided where the rules above could not (11-29, pool/invitee/overrides.json, not in git):
//   same_person: [["557730", "563942"], …]   author records that are one person, whatever their addresses say
//   multi_portal: {"<author_id>": "<jobseeker_id>"}   one person with several portal entries; the id given is the main one
//   exclude_authors: ["…"]   author records never made an invitee
export function buildInvitees({ authors = [], jobseekers = [], phones = [], attendees = [], overrides = {}, now = new Date().toISOString() } = {}) {
  const report = { authors_in: authors.length, authors_with_email: 0, jobseekers_in: jobseekers.length, jobseekers_with_email: 0, attendees_extra: 0,
    merged_same_person: 0, merged_by_hand: 0, excluded_by_hand: 0, joined_by_author_id: 0, joined_by_email: 0, portal_only: 0, conflicts: [], dropped_no_address: 0, phones: 0 };
  const excluded = new Set((overrides.exclude_authors || []).map(String)), multi = overrides.multi_portal || {}, byHand = new Set();
  const inv = new Map(), cands = new Map();   // invitee_id → row; invitee_id → Map(kind|value → {kind, value, sources})
  const add = (id, kind, value, source) => {
    const m = cands.get(id) || cands.set(id, new Map()).get(id), k = `${kind}|${value}`;
    const it = m.get(k) || m.set(k, { kind, value, sources: [] }).get(k);
    if (source && !it.sources.includes(source)) it.sources.push(source);
  };
  // 1. authors with an address, and which authors each address names
  const byEmail = new Map(), authorItems = new Map(), authorRow = new Map();
  for (const a of authors) {
    const id = String(a.author_id || "").trim(), items = parseEmailSources(a.emails, a.email_sources);
    if (!id) continue;
    authorRow.set(id, a);
    if (!items.length) continue;
    report.authors_with_email++;
    authorItems.set(id, items);
    for (const it of items) (byEmail.get(it.value) || byEmail.set(it.value, new Set()).get(it.value)).add(id);
  }
  // an address on two author records of the same name is one person under two ids; anything else is not decided here
  const unionOf = new Map(), blocked = new Set();
  const root = (id) => { while (unionOf.has(id)) id = unionOf.get(id); return id; };
  for (const [email, ids] of byEmail) {
    if (ids.size === 1) continue;
    const list = [...ids], names = new Set(list.map((x) => normName(authorRow.get(x)?.name)));
    if (list.length === 2 && names.size === 1) {
      const [a, b] = list.map(root).sort((x, y) => Number(x) - Number(y) || x.localeCompare(y));
      if (a !== b) { unionOf.set(b, a); report.merged_same_person++; }
    } else { blocked.add(email); report.conflicts.push({ kind: "email", authors: list.length, reason: names.size === 1 ? "more than two records" : "different names" }); }
  }
  for (const pair of overrides.same_person || []) {
    const [a, b] = pair.map(String).map(root).sort((x, y) => Number(x) - Number(y) || x.localeCompare(y));
    if (a !== b) { unionOf.set(b, a); report.merged_by_hand++; byHand.add(`p${a}`); }
  }
  for (const [id, items] of authorItems) {
    if (excluded.has(id)) { report.excluded_by_hand++; continue; }
    const r = root(id), a = authorRow.get(id), keep = items.filter((x) => !blocked.has(x.value));
    if (!keep.length) { report.dropped_no_address++; continue; }
    const iid = `p${r}`, row = inv.get(iid) || inv.set(iid, { invitee_id: iid, author_ids: [], name: a.name || "", institution: a.institution || "" }).get(iid);
    if (!row.author_ids.includes(id)) row.author_ids.push(id);
    for (const it of keep) for (const s of it.sources.length ? it.sources : [""]) add(iid, "email", it.value, SOURCE_NAME[s] || s || "");
  }
  // who holds each address now (after the authors), so the portal list joins the right person
  const holder = new Map();
  for (const [iid, m] of cands) for (const c of m.values()) if (c.kind === "email") holder.set(c.value, iid);
  // 2. the portal list (and the few old-list people missing from it)
  const portal = jobseekers.map((j) => ({ ...j, from: "portal" }));
  const seenJs = new Set(portal.map((j) => String(j.id)));
  for (const a of attendees) {
    const jid = String(a.id || "").replace(/^att:/, "");
    if (!jid || seenJs.has(jid)) continue;
    report.attendees_extra++;
    portal.push({ id: jid, name: a.name, institution: a.institution, country: a.country, venue: a.venues, student: a.student, presenting: a.presenting, email: a.email, from: "attendee" });
  }
  for (const j of portal) {
    const email = normEmail(j.email);
    if (!isEmail(email)) continue;
    if (j.from === "portal") report.jobseekers_with_email++;
    if (blocked.has(email)) { report.conflicts.push({ kind: "portal", reason: "address shared by authors" }); continue; }
    const aid = String(j.author_id || "").trim();
    let iid = "";
    if (aid && inv.has(`p${root(aid)}`)) { iid = `p${root(aid)}`; report.joined_by_author_id++; }
    else if (holder.has(email)) { iid = holder.get(email); report.joined_by_email++; }
    else if (aid && authorRow.has(aid)) { iid = `p${root(aid)}`; report.joined_by_author_id++; }
    else { iid = `a${j.id}`; report.portal_only++; }
    if (holder.has(email) && holder.get(email) !== iid) { report.conflicts.push({ kind: "portal", reason: "address on another invitee" }); continue; }
    const row = inv.get(iid) || inv.set(iid, { invitee_id: iid, author_ids: iid.startsWith("p") ? [iid.slice(1)] : [], name: j.name || authorRow.get(aid)?.name || "", institution: j.institution || authorRow.get(aid)?.institution || "" }).get(iid);
    if (row.jobseeker_id && row.jobseeker_id !== String(j.id)) {
      const main = multi[iid.slice(1)] ?? multi[iid];
      if (!main) { report.conflicts.push({ kind: "portal", reason: "two portal entries for one invitee" }); continue; }
      // one person's several portal entries: the main one's fields, the others' filling what it lacks; every address kept
      const isMain = String(main) === String(j.id), other = isMain ? row.jobseeker_id : String(j.id);
      row.extra_jobseekers = [...new Set([...row.extra_jobseekers || [], other])];
      if (isMain) Object.assign(row, { jobseeker_id: String(j.id), cv_id: j.cv_id || row.cv_id || null, venue: j.venue || row.venue || null, student: j.student || row.student || null, presenting: j.presenting || row.presenting || null });
      else Object.assign(row, { cv_id: row.cv_id || j.cv_id || null, venue: row.venue || j.venue || null, student: row.student || j.student || null, presenting: row.presenting || j.presenting || null });
      add(iid, "email", email, "portal");
      holder.set(email, iid);
      byHand.add(iid); report.merged_by_hand++;
      continue;
    }
    Object.assign(row, { jobseeker_id: String(j.id), cv_id: j.cv_id || row.cv_id || null, venue: j.venue || null, student: j.student || null, presenting: j.presenting || null, job_seeking: 1 });
    add(iid, "email", email, "portal");
    holder.set(email, iid);
  }
  // 3. phones written in a CV, kept with the person whose portal entry the CV came with
  const byJs = new Map([...inv.values()].flatMap((r) => [r.jobseeker_id, ...r.extra_jobseekers || []].filter(Boolean).map((js) => [js, r.invitee_id])));
  for (const p of phones) {
    const iid = byJs.get(String(p.jobseeker_id || "")), v = String(p.e164 || p.phone || "").replace(/[^\d+]/g, "");
    if (!iid || v.replace(/\D/g, "").length < 7) continue;
    add(iid, "phone", v, "cv");
    report.phones++;
  }
  // rows
  const invitees = [], candidates = [];
  for (const row of inv.values()) {
    const items = [...(cands.get(row.invitee_id) || new Map()).values()];
    const emails = items.filter((x) => x.kind === "email");
    if (!emails.length) continue;
    const target = pickInviteEmail(emails);
    invitees.push({ invitee_id: row.invitee_id, author_ids: JSON.stringify(row.author_ids.sort()), jobseeker_id: row.jobseeker_id || null, cv_id: row.cv_id || null,
      name: row.name || null, institution: row.institution || null, venue: row.venue || null, student: row.student || null, presenting: row.presenting || null,
      job_seeking: row.job_seeking ? 1 : 0, invite_email: target, status: "prepared", merge_note: byHand.has(row.invitee_id) ? "merged by hand (overrides.json)" : null, prepared_at: now, updated_at: now });
    for (const it of items) for (const s of it.sources.length ? it.sources : [""]) {
      candidates.push({ invitee_id: row.invitee_id, kind: it.kind, value: it.value, key: contactKey(it.kind, it.value), source: s || "unknown",
        confidence: s === "portal" ? "verified" : "likely", is_invite_target: it.kind === "email" && it.value === target ? 1 : 0, seen_at: now });
    }
  }
  report.invitees = invitees.length;
  report.by_kind = { authors: invitees.filter((x) => x.invitee_id.startsWith("p")).length, portal_only: invitees.filter((x) => x.invitee_id.startsWith("a")).length };
  report.candidates = candidates.length;
  report.conflict_count = report.conflicts.length;
  return { invitees, candidates, report };
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS invitee (invitee_id TEXT PRIMARY KEY, author_ids TEXT, jobseeker_id TEXT, cv_id TEXT, name TEXT, institution TEXT, ror_id TEXT, venue TEXT, student TEXT, presenting TEXT, job_seeking INTEGER, invite_email TEXT, status TEXT NOT NULL, handle TEXT, card_version INTEGER, merge_note TEXT, prepared_at TEXT, invited_at TEXT, opened_at TEXT, accepted_at TEXT, seeded_at TEXT, updated_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS invitee_status ON invitee (status)`,
  `CREATE INDEX IF NOT EXISTS invitee_handle ON invitee (handle)`,
  `CREATE INDEX IF NOT EXISTS invitee_jobseeker ON invitee (jobseeker_id)`,
  `CREATE TABLE IF NOT EXISTS contact_candidate (invitee_id TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, key TEXT NOT NULL, source TEXT NOT NULL, confidence TEXT, is_invite_target INTEGER DEFAULT 0, seen_at TEXT, PRIMARY KEY (invitee_id, kind, value, source))`,
  `CREATE INDEX IF NOT EXISTS contact_candidate_key ON contact_candidate (invitee_id, key)`,
  `CREATE TABLE IF NOT EXISTS contact_decision (invitee_id TEXT NOT NULL, key TEXT NOT NULL, decision TEXT NOT NULL, at TEXT, PRIMARY KEY (invitee_id, key))`,
  `CREATE TABLE IF NOT EXISTS contact_access (invitee_id TEXT NOT NULL, op TEXT NOT NULL, at TEXT NOT NULL)`,
];

export const sqlLit = (v) => v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
// multi-row upserts no longer than maxChars each; an invitee's state after preparation (status, handle, times) is kept
export function upsertBatches(table, rows, cols, conflict, keep = [], maxChars = 90000) {
  const out = [];
  const set = cols.filter((c) => !conflict.includes(c) && !keep.includes(c)).map((c) => `${c} = excluded.${c}`).join(", ");
  const head = `INSERT INTO ${table} (${cols.join(", ")}) VALUES `, tail = ` ON CONFLICT (${conflict.join(", ")}) DO ${set ? `UPDATE SET ${set}` : "NOTHING"}`;
  let cur = [];
  const flush = () => { if (cur.length) out.push(head + cur.join(", ") + tail); cur = []; };
  for (const r of rows) {
    const v = `(${cols.map((c) => sqlLit(r[c])).join(", ")})`;
    if (cur.length && head.length + cur.join(", ").length + v.length + tail.length > maxChars) flush();
    cur.push(v);
  }
  flush();
  return out;
}
// the invitations sent (11-29): "prepared" → "invited" with the time, for each id an invite link was made for
// (invite.mjs: an author id, p<id>, a<12 hex> or att:<12 hex>); an id merged into another person is found by its
// author or portal id; anything already past "prepared" keeps its state
export function invitedStatements(ids, now = new Date().toISOString()) {
  const norm = [...new Set(ids.map((x) => String(x || "").trim()).map((x) => /^\d{1,9}$/.test(x) ? `p${x}` : /^att:[0-9a-f]{12}$/.test(x) ? `a${x.slice(4)}` : x)
    .filter((x) => /^(?:p\d{1,9}|a[0-9a-f]{12}|h[a-z0-9][a-z0-9-]{1,29})$/.test(x)))];
  const set = `SET status = 'invited', invited_at = COALESCE(invited_at, ${sqlLit(now)}), updated_at = ${sqlLit(now)}`;
  const out = [];
  for (let i = 0; i < norm.length; i += 200) {
    const part = norm.slice(i, i + 200);
    const ors = part.map((id) => id[0] === "p"
      ? `invitee_id = ${sqlLit(id)} OR author_ids LIKE ${sqlLit(`%"${id.slice(1)}"%`)}`
      : id[0] === "h" ? `invitee_id = ${sqlLit(id)} OR handle = ${sqlLit(id.slice(1))}`
      : `invitee_id = ${sqlLit(id)} OR jobseeker_id = ${sqlLit(id.slice(1))}`).join(" OR ");
    out.push(`UPDATE invitee ${set} WHERE status = 'prepared' AND (${ors})`);
  }
  return { ids: norm, statements: out };
}
// someone invited by their own address (profiles.js, <handle>.neu.rip): their invitation names h<handle>. Either the
// handle is written beside the invitee they already are (an author or portal entry: --as p<id> | a<12 hex>), or they
// are prepared as h<handle> with the addresses given (--email, one or more; source "invite", the first is the target)
export function ownStatements({ handle, as = "", emails = [], name = "", now = new Date().toISOString() }) {
  const h = String(handle || "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(h)) throw new Error("a handle is needed");
  if (as) {
    if (!/^(?:p\d{1,9}|a[0-9a-f]{12})$/.test(as)) throw new Error("--as takes p<id> or a<12 hex>");
    return [`UPDATE invitee SET handle = ${sqlLit(h)}, updated_at = ${sqlLit(now)}
      WHERE invitee_id = ${sqlLit(as)} AND (handle IS NULL OR handle = '' OR handle = ${sqlLit(h)})
      AND NOT EXISTS (SELECT 1 FROM invitee WHERE handle = ${sqlLit(h)} AND invitee_id <> ${sqlLit(as)})
      RETURNING invitee_id, status, handle`];
  }
  const list = [...new Set(emails.map(normEmail).filter(isEmail))];
  if (!list.length) throw new Error("--email is needed when the person is not --as an existing invitee");
  const id = `h${h}`;
  return [
    `INSERT INTO invitee (invitee_id, author_ids, name, invite_email, status, prepared_at, updated_at, handle)
      SELECT ${[id, "[]", name || null, list[0], "prepared", now, now, h].map(sqlLit).join(", ")}
      WHERE NOT EXISTS (SELECT 1 FROM invitee WHERE handle = ${sqlLit(h)} AND invitee_id <> ${sqlLit(id)})
      ON CONFLICT (invitee_id) DO UPDATE SET name = excluded.name, invite_email = excluded.invite_email, updated_at = excluded.updated_at, handle = excluded.handle
      WHERE invitee.handle IS NULL OR invitee.handle = '' OR invitee.handle = excluded.handle
      RETURNING invitee_id, status, handle`,
    ...upsertBatches("contact_candidate", list.map((v, i) => ({ invitee_id: id, kind: "email", value: v, key: contactKey("email", v), source: "invite", confidence: "likely", is_invite_target: i ? 0 : 1, seen_at: now })), CANDIDATE_COLS, ["invitee_id", "kind", "value", "source"], ["seen_at"]),
  ];
}
export const INVITEE_COLS = ["invitee_id", "author_ids", "jobseeker_id", "cv_id", "name", "institution", "venue", "student", "presenting", "job_seeking", "invite_email", "status", "merge_note", "prepared_at", "updated_at"];
// what a rebuild leaves behind (11-29): invitees no longer made (merged into someone, or excluded) and candidate rows no
// longer found, for people still "prepared" only; anyone past it (invited, opened, accepted) keeps everything they had
export function pruneStatements(liveInvitees, liveCandidates, invitees, candidates) {
  const status = new Map(liveInvitees.map((r) => [r.invitee_id, r.status]));
  const keep = new Set(invitees.map((r) => r.invitee_id));
  // h<handle>: someone invited by their own address, written by "own", never by a build: never pruned by one
  const own = (id) => String(id).startsWith("h");
  const goneInv = liveInvitees.filter((r) => r.status === "prepared" && !own(r.invitee_id) && !keep.has(r.invitee_id)).map((r) => r.invitee_id);
  const kc = (c) => [c.invitee_id, c.kind, c.value, c.source].join("\u0000");
  const want = new Set(candidates.map(kc));
  const goneCand = liveCandidates.filter((c) => status.get(c.invitee_id) === "prepared" && !own(c.invitee_id) && !want.has(kc(c)));
  const out = [];
  for (let i = 0; i < goneCand.length; i += 100) out.push(`DELETE FROM contact_candidate WHERE (invitee_id, kind, value, source) IN (VALUES ${goneCand.slice(i, i + 100).map((c) => `(${[c.invitee_id, c.kind, c.value, c.source].map(sqlLit).join(", ")})`).join(", ")})`);
  for (let i = 0; i < goneInv.length; i += 200) out.push(`DELETE FROM invitee WHERE status = 'prepared' AND invitee_id IN (${goneInv.slice(i, i + 200).map(sqlLit).join(", ")})`);
  return { statements: out, invitees: goneInv.length, candidates: goneCand.length };
}
export const CANDIDATE_COLS = ["invitee_id", "kind", "value", "key", "source", "confidence", "is_invite_target", "seen_at"];

// ---------- command line ----------
async function main(argv) {
  const { readFileSync, writeFileSync, mkdirSync, existsSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const path = await import("node:path");
  const here = path.dirname(new URL(import.meta.url).pathname), repo = path.resolve(here, "../..");
  const dir = (...a) => path.join(here, "invitee", ...a);
  const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const account = JSON.parse(readFileSync(path.join(repo, "scripts/cloudflare/targets.json"), "utf8")).accountId;
  const wrangler = process.env.WRANGLER || path.join(repo, "bio/worker/node_modules/wrangler/bin/wrangler.js");
  const DB = "instagent-neurips-private-rnd", RD = "neurip-search-rd";
  const d1 = (db, sql) => {
    const out = execFileSync("node", [wrangler, "d1", "execute", db, "--remote", "--json", "--command", sql], { cwd: "/tmp", env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account }, maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "pipe"] }).toString();
    return JSON.parse(out.slice(out.indexOf("[")))[0]?.results || [];
  };
  const save = (f, v) => { mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); writeFileSync(f, JSON.stringify(v), { mode: 0o600 }); };
  const cmd = argv[0];
  if (cmd === "fetch") {
    save(dir("in", "jobseeker.json"), d1(RD, "SELECT id, name, institution, country, venue, student, presenting, cv_id, author_id, email FROM jobseeker"));
    save(dir("in", "cv_phone.json"), d1(RD, "SELECT jobseeker_id, e164, phone FROM cv_phone"));
    // the old attendee list (retired 11-29 once backed up: everyone but four is on the portal list, and those four are in invitee)
    let att = [];
    try { att = d1(DB, "SELECT id, name, institution, country, venues, student, presenting, email FROM attendee"); } catch { /* retired */ }
    save(dir("in", "attendee.json"), att);
    console.log("fetched (counts only):", ["jobseeker", "cv_phone", "attendee"].map((n) => `${n} ${JSON.parse(readFileSync(dir("in", `${n}.json`), "utf8")).length}`).join(", "));
  } else if (cmd === "build") {
    const csvPath = opt("--contacts", path.join(here, "progress/author_contacts.csv"));
    const authors = parseCsv(readFileSync(csvPath, "utf8"));
    const read = (n) => existsSync(dir("in", `${n}.json`)) ? JSON.parse(readFileSync(dir("in", `${n}.json`), "utf8")) : [];
    const ovFile = opt("--overrides", dir("overrides.json"));
    const overrides = existsSync(ovFile) ? JSON.parse(readFileSync(ovFile, "utf8")) : {};
    const { invitees, candidates, report } = buildInvitees({ authors, jobseekers: read("jobseeker"), phones: read("cv_phone"), attendees: read("attendee"), overrides });
    save(dir("out", "invitee.json"), invitees);
    save(dir("out", "contact_candidate.json"), candidates);
    const { conflicts, ...counts } = report;
    save(dir("out", "report.json"), report);
    console.log(JSON.stringify({ ...counts, conflicts_by_reason: conflicts.reduce((m, c) => ((m[`${c.kind}: ${c.reason}`] = (m[`${c.kind}: ${c.reason}`] || 0) + 1), m), {}) }, null, 1));
  } else if (cmd === "schema") {
    for (const s of SCHEMA) d1(DB, s);
    console.log("tables:", d1(DB, "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('invitee','contact_candidate','contact_decision','contact_access') ORDER BY name").map((r) => r.name).join(", "));
  } else if (cmd === "load") {
    const dry = argv.includes("--dry");
    const invitees = JSON.parse(readFileSync(dir("out", "invitee.json"), "utf8")), candidates = JSON.parse(readFileSync(dir("out", "contact_candidate.json"), "utf8"));
    const batches = [
      ...upsertBatches("invitee", invitees, INVITEE_COLS, ["invitee_id"], ["status", "prepared_at"]),
      ...upsertBatches("contact_candidate", candidates, CANDIDATE_COLS, ["invitee_id", "kind", "value", "source"], ["seen_at"]),
    ];
    const prune = pruneStatements(d1(DB, "SELECT invitee_id, status FROM invitee"), d1(DB, "SELECT invitee_id, kind, value, source FROM contact_candidate"), invitees, candidates);
    console.log(`${invitees.length} invitees, ${candidates.length} candidates, ${batches.length} statements; to remove: ${prune.invitees} invitees, ${prune.candidates} candidate rows${dry ? " (dry run)" : ""}`);
    if (dry) return;
    batches.push(...prune.statements);
    batches.forEach((sql, i) => { d1(DB, sql); if ((i + 1) % 20 === 0 || i === batches.length - 1) console.log(`${i + 1}/${batches.length}`); });
    console.log("in D1:", JSON.stringify(d1(DB, "SELECT (SELECT COUNT(*) FROM invitee) invitees, (SELECT COUNT(*) FROM contact_candidate) candidates")[0]));
  } else if (cmd === "own") {
    // node invitee_build.mjs own <handle> --as <p<id>|a<12 hex>>  |  own <handle> --email <a> [--email <b>] [--name <n>]
    const emails = argv.flatMap((a, i) => (a === "--email" ? [argv[i + 1]] : []));
    const statements = ownStatements({ handle: argv[1], as: opt("--as", ""), emails, name: opt("--name", "") });
    if (argv.includes("--dry")) { console.log(`${statements.length} statements (dry run)`); return; }
    const [binding, ...contacts] = statements;
    const bound = d1(DB, binding);
    if (!bound.length) { console.error("person_conflict"); process.exitCode = 1; return; }
    for (const sql of contacts) d1(DB, sql);
    console.log(JSON.stringify(bound));
  } else if (cmd === "invited") {
    // node invitee_build.mjs invited <id ...> | --file <one id per line, or invite.mjs output: the id first on each line>
    const file = opt("--file", "");
    const ids = file ? readFileSync(file, "utf8").split("\n").map((l) => l.trim().split(/\s+/)[0]).filter(Boolean) : argv.slice(1).filter((a) => !a.startsWith("--"));
    const { ids: norm, statements } = invitedStatements(ids);
    console.log(`${norm.length} invitee ids, ${statements.length} statements${argv.includes("--dry") ? " (dry run)" : ""}`);
    if (argv.includes("--dry")) return;
    for (const sql of statements) d1(DB, sql);
    console.log("by status:", JSON.stringify(d1(DB, "SELECT status, COUNT(*) n FROM invitee GROUP BY status")));
  } else {
    console.log("usage: invitee_build.mjs fetch | build [--contacts file] | schema | load [--dry] | invited <ids> | invited --file <file> [--dry] | own <handle> (--as <id> | --email <a>...) [--dry]");
  }
}
// RFC 4180 enough for the contacts CSV (quoted fields with commas, doubled quotes, newlines in quotes)
export function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...rest] = rows.filter((r) => r.length > 1 || r[0]);
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h.replace(/^\ufeff/, ""), r[i] ?? ""])));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.message || e).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<email>")); process.exit(1); });
