#!/usr/bin/env node
// The person master table (11-29, the user: "先建主键，但先不要删原来的…尽量根据向量的抽取逻辑来设计，不要搞那么多复杂的跨表").
// One row per person under one key (pid), every id the person already has elsewhere as an alias of it, and their
// searchable items keyed by pid in the very shape the people index embeds them (one row = one dim + text = one vector).
// Nothing existing is changed or deleted: this reads the current tables and writes a new D1 of its own. Services keep
// reading their own tables until they are moved over one by one.
//
//   person        (pid)                    who: name, institution, city, venue, role… — the best value across sources
//   person_alias  (kind, value) → pid      handle / author / jobseeker / cv / invitee / attendee — the only cross-store link
//   person_item   (id) → pid, dim, text    the people index's items, same ids as the vectors; find reads only this + person
//
// No e-mail, phone or contact value is stored here: the private tables keep them, reached through the invitee alias.
//
//   node relink-relay/pool/person_master.mjs fetch  [--env staging|prod]   current tables → pool/person_master/<env>/in/*.json
//   node relink-relay/pool/person_master.mjs build  [--env …]              → out/{person,person_alias,person_item}.json + report.json
//   node relink-relay/pool/person_master.mjs schema [--env …]              create the tables (IF NOT EXISTS) in the master D1
//   node relink-relay/pool/person_master.mjs load   [--env …] [--dry]      upsert the built rows; a pid once given is kept
// WRANGLER=<path to wrangler.js> as in invitee_build.mjs.
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MASTER_DB = { staging: "people-master-staging", prod: "people-master" };
const PEOPLE_DB = { staging: "people-index-staging", prod: "people-index" };

// alias kinds, strongest anchor first: the pid of a new person is derived from its first anchor in this order
export const KINDS = ["author", "jobseeker", "cv", "invitee", "attendee", "handle"];
const sha = (s) => createHash("sha256").update(s).digest("hex");
export const pidOf = (anchor) => `p${sha(`person|${anchor}`).slice(0, 15)}`;

const str = (v) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

// The merge. Only links someone already decided are followed (the invitee table's merges, the portal's author ids, the
// CV map, a bot's graph id); a same-name pair (possible_same) is reported, never merged. A component that would hold two
// handles is not joined across them: each handle keeps its own person, and the link is reported for a human.
export function buildMaster({ authors = [], possibleSame = [], invitees = [], jobseekers = [], cvs = [], attendees = [], drafts = [], dir = [], items = [], gpids = [], prev = [], active = null, now = Date.now() } = {}) {
  const report = { authors: authors.length, invitees: invitees.length, jobseekers: jobseekers.length, cvs: cvs.length, attendees: attendees.length, dir: dir.length, item_rows: items.length,
    links: 0, links_refused_two_handles: [], possible_same_pairs: possibleSame.length, kept_pids: 0, new_pids: 0 };
  const parent = new Map(), handles = new Map();   // key → parent; root → handle held by that component
  // a handle enters the master only once its person confirmed it (people_status.active: claimed, or built by themselves;
  // 11-30, the user: "用户预制上下文…必须得用户创建确认后才引入主表"). A prebuilt bot nobody confirmed brings no handle, no
  // directory row and no items; the public records it was built from stay as they are. active null: every handle (tests).
  const confirmed = active ? new Set(active.map((h) => str(h).toLowerCase())) : null;
  report.unconfirmed_handles = 0;
  const skipped = new Set();
  const key = (kind, value) => {
    const v = str(value);
    if (!v) return "";
    if (kind !== "handle") return `${kind}:${v}`;
    const h = v.toLowerCase();
    if (confirmed && !confirmed.has(h)) { if (!skipped.has(h)) { skipped.add(h); report.unconfirmed_handles++; } return ""; }
    return `handle:${h}`;
  };
  const add = (k) => { if (k && !parent.has(k)) { parent.set(k, k); if (k.startsWith("handle:")) handles.set(k, k.slice(7)); } return k; };
  const root = (k) => { let r = k; while (parent.get(r) !== r) r = parent.get(r); let c = k; while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; } return r; };
  const link = (a, b, why) => {
    a = add(a); b = add(b);
    if (!a || !b) return;
    const ra = root(a), rb = root(b);
    if (ra === rb) return;
    const ha = handles.get(ra), hb = handles.get(rb);
    if (ha && hb && ha !== hb) { report.links_refused_two_handles.push({ why, a: ha, b: hb }); return; }
    parent.set(rb, ra); report.links++;
    if (!ha && hb) handles.set(ra, hb);
    handles.delete(rb);
  };
  // 1. every record becomes a key
  for (const a of authors) add(key("author", a.id));
  for (const j of jobseekers) add(key("jobseeker", j.id));
  for (const c of cvs) add(key("cv", c.cv_id));
  for (const a of attendees) add(key("attendee", a.id));
  for (const d of dir) add(key("handle", d.handle));
  for (const it of items) add(key("handle", it.handle));
  // 2. links already decided elsewhere
  for (const inv of invitees) {
    const k = add(key("invitee", inv.invitee_id));
    let ids = [];
    try { ids = JSON.parse(inv.author_ids || "[]"); } catch { ids = []; }
    for (const id of ids) link(k, key("author", id), "invitee.author_ids");
    if (str(inv.jobseeker_id)) link(k, key("jobseeker", inv.jobseeker_id), "invitee.jobseeker_id");
    if (str(inv.cv_id)) link(k, key("cv", inv.cv_id), "invitee.cv_id");
    if (str(inv.handle)) link(k, key("handle", inv.handle), "invitee.handle");
  }
  for (const j of jobseekers) {
    if (str(j.author_id)) link(key("jobseeker", j.id), key("author", j.author_id), "jobseeker.author_id");
    if (str(j.cv_id)) link(key("jobseeker", j.id), key("cv", j.cv_id), "jobseeker.cv_id");
  }
  for (const c of cvs) {
    if (str(c.jobseeker_id)) link(key("cv", c.cv_id), key("jobseeker", c.jobseeker_id), "cv.jobseeker_id");
    if (str(c.author_id)) link(key("cv", c.cv_id), key("author", c.author_id), "cv.author_id");
  }
  // the old attendee id is att:<sha1(e-mail)[:12]>, the portal id the same hash: one person
  for (const a of attendees) { const j = str(a.id).replace(/^att:/, ""); if (j && parent.has(`jobseeker:${j}`)) link(key("attendee", a.id), `jobseeker:${j}`, "attendee=jobseeker"); }
  for (const d of drafts) {
    const m = /^(?:agents\/(.+)\.json|cv:(.+)|relay:(.+))$/.exec(str(d.src));
    const h = m && (m[1] || m[2] || m[3]);
    if (h) link(key("handle", h), key("author", d.person_id), "person_draft.src");
  }
  for (const g of gpids) link(key("handle", g.handle), key("author", g.author_id), "gpid");
  // a prebuilt bot names its record in its own handle (cv_prebuild.py): <name>-a<author id>, or <name>-t<last 8 of the
  // attendee id> when the CV came from the portal list; a suffix that names no record (a file hash) links nothing
  const attBy8 = new Map();
  for (const a of attendees) { const t = str(a.id).slice(-8); attBy8.set(t, attBy8.has(t) ? "" : str(a.id)); }
  const authorIds = new Set(authors.map((a) => str(a.id)));
  for (const k of [...parent.keys()].filter((k) => k.startsWith("handle:"))) {
    const h = k.slice(7), m = /-(a\d+|t[0-9a-f]{8})$/.exec(h);
    if (!m) continue;
    if (m[1][0] === "a" && authorIds.has(m[1].slice(1))) link(k, key("author", m[1].slice(1)), "handle -a<author>");
    else if (m[1][0] === "t" && attBy8.get(m[1].slice(1))) link(k, key("attendee", attBy8.get(m[1].slice(1))), "handle -t<attendee>");
  }
  // 3. pids: a pid already given stays with its keys; a new component takes the pid of its strongest anchor
  const prevPid = new Map(prev.map((r) => [`${r.kind}:${r.value}`, r.pid]));
  const members = new Map();
  for (const k of parent.keys()) { const r = root(k); (members.get(r) || members.set(r, []).get(r)).push(k); }
  const pidByRoot = new Map(), usedPids = new Set();
  for (const [r, ks] of members) {
    const kept = ks.map((k) => prevPid.get(k)).filter(Boolean).sort()[0];
    let pid = kept && !usedPids.has(kept) ? kept : "";
    if (pid) report.kept_pids++;
    else {
      const anchor = [...ks].sort((a, b) => KINDS.indexOf(a.split(":")[0]) - KINDS.indexOf(b.split(":")[0]) || a.localeCompare(b))[0];
      pid = pidOf(anchor);
      report.new_pids++;
    }
    usedPids.add(pid); pidByRoot.set(r, pid);
  }
  const pidOfKey = (k) => (parent.has(k) ? pidByRoot.get(root(k)) : "");
  // 4. one person row: each field from the most direct source that has it (their own bot, then the invitee row the
  //    people decided, then the portal and CV, then the public author record)
  const byKey = new Map();
  const put = (k, rank, row) => { if (!k || !parent.has(k)) return; (byKey.get(k) || byKey.set(k, []).get(k)).push({ rank, row }); };
  for (const d of dir) put(key("handle", d.handle), 0, { name: d.name, institution: d.affiliation, city: d.city, venue: d.venue || "", role: d.current_role || "", event: d.event || "" });
  for (const inv of invitees) put(key("invitee", inv.invitee_id), 1, { name: inv.name, institution: inv.institution, ror_id: inv.ror_id, venue: inv.venue, student: inv.student, job_seeking: inv.job_seeking });
  for (const c of cvs) put(key("cv", c.cv_id), 2, { name: c.name, institution: c.current_org, role: c.current_role });
  for (const j of jobseekers) put(key("jobseeker", j.id), 3, { name: j.name, institution: j.institution, country: j.country, venue: j.venue, student: j.student, job_seeking: 1 });
  for (const a of attendees) put(key("attendee", a.id), 4, { name: a.name, institution: a.institution, ror_id: a.ror_id, country: a.country, venue: a.venues, student: a.student, job_seeking: a.job_seeking });
  for (const a of authors) put(key("author", a.id), 5, { name: a.name, institution: a.institution, ror_id: a.ror_id, venue: a.venues, n_papers: a.n_papers });
  const FIELDS = ["name", "institution", "ror_id", "country", "city", "venue", "role", "event", "student", "job_seeking", "n_papers"];
  const persons = [], aliases = [];
  for (const [r, ks] of members) {
    const pid = pidByRoot.get(r), rows = ks.flatMap((k) => byKey.get(k) || []).sort((a, b) => a.rank - b.rank);
    const p = { pid, handle: handles.get(r) || null };
    for (const f of FIELDS) { const hit = rows.find((x) => str(x.row[f]) !== ""); p[f] = hit ? (f === "n_papers" || f === "job_seeking" ? num(hit.row[f]) : str(hit.row[f])) : null; }
    p.kinds = [...new Set(ks.map((k) => k.split(":")[0]))].sort((a, b) => KINDS.indexOf(a) - KINDS.indexOf(b)).join(",");
    p.updated_at = now;
    persons.push(p);
    for (const k of ks) { const i = k.indexOf(":"); aliases.push({ kind: k.slice(0, i), value: k.slice(i + 1), pid, at: now }); }
  }
  // 5. items: the people index's rows, re-keyed by pid (ids unchanged, so each row still names its vector)
  const personItems = [];
  for (const it of items) {
    const pid = pidOfKey(key("handle", it.handle));
    if (!pid) continue;
    personItems.push({ id: it.id, pid, dim: it.dim, text: it.text, quote: it.quote ?? null, url: it.url ?? null, src_kind: it.src_kind ?? null, visibility: it.visibility ?? null, date: it.date ?? null, src_hash: it.src_hash ?? null, at: it.at ?? null });
  }
  // same-name pairs stay apart; they are listed with their pids for a person to decide
  report.possible_same = possibleSame.map((x) => ({ a: pidOfKey(key("author", x.a)), b: pidOfKey(key("author", x.b)) })).filter((x) => x.a && x.b && x.a !== x.b).length;
  report.persons = persons.length; report.aliases = aliases.length; report.person_items = personItems.length;
  report.with_handle = persons.filter((p) => p.handle).length;
  report.by_kinds = persons.reduce((m, p) => ((m[p.kinds] = (m[p.kinds] || 0) + 1), m), {});
  return { persons, aliases, items: personItems, report };
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS person (pid TEXT PRIMARY KEY, handle TEXT, name TEXT, institution TEXT, ror_id TEXT, country TEXT, city TEXT, venue TEXT, role TEXT, event TEXT, student TEXT, job_seeking INTEGER, n_papers INTEGER, kinds TEXT, updated_at INTEGER)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS person_handle ON person (handle) WHERE handle IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS person_institution ON person (institution)`,
  `CREATE INDEX IF NOT EXISTS person_city ON person (city)`,
  `CREATE TABLE IF NOT EXISTS person_alias (kind TEXT NOT NULL, value TEXT NOT NULL, pid TEXT NOT NULL, at INTEGER, PRIMARY KEY (kind, value))`,
  `CREATE INDEX IF NOT EXISTS person_alias_pid ON person_alias (pid)`,
  `CREATE TABLE IF NOT EXISTS person_item (id TEXT PRIMARY KEY, pid TEXT NOT NULL, dim TEXT NOT NULL, text TEXT NOT NULL, quote TEXT, url TEXT, src_kind TEXT, visibility TEXT, date TEXT, src_hash TEXT, at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS person_item_pid ON person_item (pid, dim)`,
  `CREATE INDEX IF NOT EXISTS person_item_dim ON person_item (dim)`,
];

export const sqlLit = (v) => v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
// D1 caps one statement at 100 KB; the limit counts bytes, so CJK text is measured as UTF-8
export function upserts(table, cols, rows, conflict, maxBytes = 80000) {
  const out = [], head = `INSERT INTO ${table} (${cols.join(", ")}) VALUES `, tail = ` ON CONFLICT (${conflict}) DO UPDATE SET ${cols.filter((c) => !conflict.split(", ").includes(c)).map((c) => `${c} = excluded.${c}`).join(", ")}`;
  let cur = [], size = 0;
  const bytes = (x) => Buffer.byteLength(x, "utf8"), fixed = bytes(head) + bytes(tail);
  const flush = () => { if (cur.length) out.push(head + cur.join(", ") + tail); cur = []; size = 0; };
  for (const r of rows) {
    const v = `(${cols.map((c) => sqlLit(r[c])).join(", ")})`, n = bytes(v) + 2;
    if (cur.length && fixed + size + n > maxBytes) flush();
    cur.push(v); size += n;
  }
  flush();
  return out;
}

async function main(argv) {
  const { readFileSync, writeFileSync, mkdirSync, existsSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const path = await import("node:path");
  const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "../..");
  const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const env = opt("--env", "staging");
  if (!Object.hasOwn(MASTER_DB, env)) throw new Error("--env staging|prod");
  const dir = (...a) => path.join(here, "person_master", env, ...a);
  const account = JSON.parse(readFileSync(path.join(repo, "scripts/cloudflare/targets.json"), "utf8")).accountId;
  const wrangler = process.env.WRANGLER || path.join(repo, "bio/worker/node_modules/wrangler/bin/wrangler.js");
  const exec = (args) => execFileSync("node", [wrangler, ...args], { cwd: "/tmp", env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account }, maxBuffer: 512 << 20, stdio: ["ignore", "pipe", "pipe"] }).toString();
  // wrangler 4 reads local KV unless told --remote; wrangler 3 (bio's default) has no such flag and always reads remote
  // the version from the package beside the bin (bin/wrangler.js → package.json); unknown counts as 4
  const major = (() => { try { return +JSON.parse(readFileSync(path.join(path.dirname(wrangler), "../package.json"), "utf8")).version.split(".")[0] || 4; } catch { return 4; } })();
  const run = (args) => exec(args[0] === "kv" && major < 4 ? args.filter((a) => a !== "--remote") : args);
  const d1 = (db, sql) => { const out = run(["d1", "execute", db, "--remote", "--json", "--command", sql]); return JSON.parse(out.slice(out.indexOf("[")))[0]?.results || []; };
  const save = (f, v) => { mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); writeFileSync(f, JSON.stringify(v), { mode: 0o600 }); };
  const read = (n) => (existsSync(dir("in", `${n}.json`)) ? JSON.parse(readFileSync(dir("in", `${n}.json`), "utf8")) : []);
  const PUB = "instagent-neurips-public-context", PRIV = "instagent-neurips-private-rnd", RD = "neurip-search-rd";
  const cmd = argv[0];
  if (cmd === "fetch") {
    const toml = readFileSync(path.join(repo, `relink-relay/live/${env === "prod" ? "wrangler.toml" : "wrangler.staging.toml"}`), "utf8");
    const ns = /binding = "RL"\s*\nid = "([0-9a-f]+)"/.exec(toml)?.[1];
    if (!ns) throw new Error("RL namespace id not found in the relay wrangler file");
    save(dir("in", "authors.json"), d1(PUB, "SELECT id, name, institution, ror_id, venues, n_papers FROM person"));
    save(dir("in", "possible_same.json"), d1(PUB, "SELECT a, b FROM possible_same"));
    save(dir("in", "attendees.json"), d1(PUB, "SELECT id, name, institution, ror_id, country, venues, student, job_seeking FROM attendee"));
    save(dir("in", "drafts.json"), d1(PUB, "SELECT person_id, src FROM person_draft"));
    save(dir("in", "invitees.json"), d1(PRIV, "SELECT invitee_id, author_ids, jobseeker_id, cv_id, name, institution, ror_id, venue, student, job_seeking, handle FROM invitee"));
    save(dir("in", "jobseekers.json"), d1(RD, "SELECT id, name, institution, country, venue, student, cv_id, author_id FROM jobseeker"));
    save(dir("in", "cvs.json"), d1(RD, "SELECT cv_id, jobseeker_id, author_id, name, current_role, current_org FROM cv"));
    const items = [];
    for (let off = 0; ; off += 5000) {
      const page = d1(PEOPLE_DB[env], `SELECT id, handle, dim, text, quote, url, src_kind, visibility, date, src_hash, at FROM people_items ORDER BY id LIMIT 5000 OFFSET ${off}`);
      items.push(...page);
      if (page.length < 5000) break;
    }
    save(dir("in", "items.json"), items);
    const dirRows = JSON.parse(run(["kv", "key", "get", "dir", "--namespace-id", ns, "--remote"]));
    save(dir("in", "dir.json"), dirRows.map((d) => ({ handle: d.handle, name: d.name, affiliation: d.affiliation, city: d.city, venue: d.venue, current_role: d.current_role, event: d.event })));
    // a bot's graph id: gpid:<handle> holds the author id, and every such handle ends in -a<that id>
    const keys = JSON.parse(run(["kv", "key", "list", "--namespace-id", ns, "--prefix", "gpid:", "--remote"]));
    save(dir("in", "gpids.json"), keys.map((k) => k.name.slice(5)).map((h) => ({ handle: h, author_id: /-a(\d+)$/.exec(h)?.[1] || "" })).filter((g) => g.author_id));
    let prev = [];
    try { prev = d1(MASTER_DB[env], "SELECT kind, value, pid FROM person_alias"); } catch { prev = []; }
    save(dir("in", "prev.json"), prev);
    // who confirmed: only their handles and items enter the master. Confirmed = the people index says active (set on a
    // claim), or a node lists them as "claimed", or their bot has its owner's chat (ownerc:<h>). "built" is not enough:
    // that is a bot prepared for someone (admin /build, unlisted until they confirm), and "simulated" is a prebuilt account.
    const confirmed = new Set(d1(PEOPLE_DB[env], "SELECT handle FROM people_status WHERE active = 1").map((r) => r.handle));
    for (const k of JSON.parse(run(["kv", "key", "list", "--namespace-id", ns, "--prefix", "node:", "--remote"]))) {
      if (!/^node:[^:]+:members$/.test(k.name)) continue;
      const mem = JSON.parse(run(["kv", "key", "get", k.name, "--namespace-id", ns, "--remote"]) || "[]");
      for (const m of Array.isArray(mem) ? mem : []) if (m?.status === "claimed" && m.handle) confirmed.add(String(m.handle).toLowerCase());
    }
    for (const k of JSON.parse(run(["kv", "key", "list", "--namespace-id", ns, "--prefix", "ownerc:", "--remote"]))) confirmed.add(k.name.slice(7).toLowerCase());
    save(dir("in", "active.json"), [...confirmed]);
    console.log("fetched:", ["authors", "possible_same", "attendees", "drafts", "invitees", "jobseekers", "cvs", "items", "dir", "gpids", "prev", "active"].map((n) => `${n} ${read(n).length}`).join(", "));
  } else if (cmd === "build") {
    const { persons, aliases, items, report } = buildMaster({ authors: read("authors"), possibleSame: read("possible_same"), invitees: read("invitees"), jobseekers: read("jobseekers"), cvs: read("cvs"), attendees: read("attendees"), drafts: read("drafts"), dir: read("dir"), items: read("items"), gpids: read("gpids"), prev: read("prev"), active: read("active") });
    save(dir("out", "person.json"), persons); save(dir("out", "person_alias.json"), aliases); save(dir("out", "person_item.json"), items); save(dir("out", "report.json"), report);
    const { links_refused_two_handles, ...counts } = report;
    console.log(JSON.stringify({ ...counts, links_refused_two_handles: links_refused_two_handles.length }, null, 1));
  } else if (cmd === "schema") {
    for (const s of SCHEMA) d1(MASTER_DB[env], s);
    console.log("tables:", d1(MASTER_DB[env], "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").map((r) => r.name).join(", "));
  } else if (cmd === "load") {
    const dry = argv.includes("--dry"), out = (n) => JSON.parse(readFileSync(dir("out", `${n}.json`), "utf8"));
    const PCOLS = ["pid", "handle", "name", "institution", "ror_id", "country", "city", "venue", "role", "event", "student", "job_seeking", "n_papers", "kinds", "updated_at"];
    const ICOLS = ["id", "pid", "dim", "text", "quote", "url", "src_kind", "visibility", "date", "src_hash", "at"];
    const stmts = [...upserts("person", PCOLS, out("person"), "pid"), ...upserts("person_alias", ["kind", "value", "pid", "at"], out("person_alias"), "kind, value"), ...upserts("person_item", ICOLS, out("person_item"), "id")];
    console.log(`${stmts.length} statements${dry ? " (dry run)" : ""}`);
    if (dry) return;
    let n = 0;
    // the network drops a call now and then: each statement is an idempotent upsert, so it is simply sent again
    const once = (s) => { for (let t = 1; ; t++) { try { return d1(MASTER_DB[env], s); } catch (e) { if (t >= 4) throw new Error(`statement ${n + 1}: ${String(e.stderr || e.stdout || e.message).slice(-600)}`); } } };
    for (const s of stmts) { once(s); if (++n % 25 === 0) console.log(`${n}/${stmts.length}`); }
    console.log("rows:", JSON.stringify(d1(MASTER_DB[env], "SELECT (SELECT count(*) FROM person) person, (SELECT count(*) FROM person_alias) alias, (SELECT count(*) FROM person_item) item")[0]));
  } else if (cmd === "prune") {
    // take out every handle the master holds that is not confirmed (in/active.json from fetch): its items, its alias, its
    // handle on the person row, and the person row when nothing else names it (the live mirror does the same per handle)
    const dry = argv.includes("--dry"), ok = new Set(read("active").map((h) => String(h).toLowerCase()));
    const held = d1(MASTER_DB[env], "SELECT value FROM person_alias WHERE kind = 'handle'").map((r) => r.value);
    const drop = held.filter((h) => !ok.has(h));
    console.log(`handles ${held.length}, unconfirmed ${drop.length}${dry ? " (dry run)" : ""}`);
    if (dry) return;
    for (let i = 0; i < drop.length; i += 200) {
      const list = JSON.stringify(drop.slice(i, i + 200)).replace(/'/g, "''");
      const inList = `(SELECT value FROM json_each('${list}'))`;
      const pids = JSON.stringify(d1(MASTER_DB[env], `SELECT pid FROM person_alias WHERE kind = 'handle' AND value IN ${inList}`).map((r) => r.pid)).replace(/'/g, "''");
      const inPids = `(SELECT value FROM json_each('${pids}'))`;
      d1(MASTER_DB[env], `DELETE FROM person_item WHERE pid IN ${inPids}`);
      d1(MASTER_DB[env], `DELETE FROM person_alias WHERE kind = 'handle' AND value IN ${inList}`);
      d1(MASTER_DB[env], `UPDATE person SET handle = NULL WHERE pid IN ${inPids} AND handle IN ${inList}`);
      d1(MASTER_DB[env], `DELETE FROM person WHERE pid IN ${inPids} AND pid NOT IN (SELECT pid FROM person_alias)`);
      console.log(`${Math.min(i + 200, drop.length)}/${drop.length}`);
    }
    console.log("rows:", JSON.stringify(d1(MASTER_DB[env], "SELECT (SELECT count(*) FROM person) person, (SELECT count(*) FROM person_alias) alias, (SELECT count(*) FROM person_item) item, (SELECT count(*) FROM person_alias WHERE kind = 'handle') handles")[0]));
  } else {
    console.log("usage: person_master.mjs fetch|build|schema|load|prune [--env staging|prod] [--dry]");
  }
}

if (import.meta.main ?? (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(String(e.stderr || e.message || e).slice(0, 2000)); process.exit(1); });
