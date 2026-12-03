import { createLogger } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/public-context.js");

// Public sessions and papers imported into the operator's catalogue.
const pcOf = env => env.PC_NEURIPS;
const PC_VEC = { "neurips-2026": "PC_NEURIPS_VEC" };
const PC_SVEC = { "neurips-2026": "PC_NEURIPS_SVEC" };
const EMBED = "@cf/baai/bge-m3";
// one embedding of a question per call of programme(), shared by the paper and the session indexes
const qvecs = new Map();
async function qvec(env, q) {
  const k = String(q || "").slice(0, 500);
  if (qvecs.has(k)) return qvecs.get(k);
  const vector = (await env.AI.run(EMBED, { text: [k] }))?.data?.[0];
  if (!vector?.length) throw new Error("empty query embedding");
  qvecs.set(k, vector);
  if (qvecs.size > 50) qvecs.delete(qvecs.keys().next().value);
  return vector;
}
// every question is rewritten to English first, the way the bio search does it (bio/worker rewriteQuery, 11-23, the user:
// "要不然就是接的时候自己会 rewrite。你看一下我…bio 里面，就有这样的处理方式"): an English query for the vectors and the
// key terms for the words (acronyms spelled out). The papers and the activities are English only, so whatever language
// is asked in, the search runs in English (11-23, the user: "英文论文和活动库没有中文对象，都是英文，所以无论用户输入什么语言，
// 改写为英文是可以的吧"); a short Chinese term alone ("上下文") is near everything by meaning.
const REWRITE_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const rewrites = new Map();
export async function rewriteQ(env, q, status) {
  const t = String(q || "").trim();
  if (!t || !env.AI) return { english: t, keywords: [] };
  if (rewrites.has(t)) return rewrites.get(t);
  let out = { english: t, keywords: [] };
  try {
    const r = await env.AI.run(REWRITE_MODEL, { max_tokens: 200, temperature: 0, messages: [
      { role: "system", content: "You optimize search queries for the programme of an AI research conference (NeurIPS): sessions, workshops, tutorials, talks, socials, papers. Given a question (in any language), output JSON with: 1. \"english_query\": an English search query for semantic search, in the field's own terms (上下文 → \"context, long context, context window, in-context learning\"); 2. \"keywords\": key terms for keyword matching, in English as papers and session titles write them (never in another language); expand acronyms; keep a person's or a title's own words as given. Omit generic words (what, which, have, workshop, session). Output ONLY valid JSON, no markdown." },
      { role: "user", content: t.slice(0, 500) }] });
    let p = r?.response;
    if (typeof p === "string") { const m = p.match(/\{[\s\S]*\}/); p = m ? JSON.parse(m[0]) : null; }
    const english = typeof p?.english_query === "string" ? p.english_query.trim() : "";
    const keywords = Array.isArray(p?.keywords) ? p.keywords.filter((k) => typeof k === "string" && k.trim()).slice(0, 8) : [];
    if (english || keywords.length) {
      out = { english: english || t, keywords };
      rewrites.set(t, out);
      if (rewrites.size > 200) rewrites.delete(rewrites.keys().next().value);
      return out;
    }
  } catch (e) { projectLog.error("programme rewrite", 113, e); }
  if (status) status.degraded = true;
  return out;
}
// the activities closest to a question: type "session" gives session ids (a session's best chunk), "luma" event ids
export async function activitiesByMeaning(env, node, q, venue, type = "session", k = 20) {
  const vec = env[PC_SVEC[node]];
  if (!vec || !env.AI || !String(q || "").trim()) return [];
  const r = await vec.query(await qvec(env, q), { topK: k, filter: { type, ...(venue ? { venue } : {}) } });
  const best = new Map();
  for (const m of r.matches || []) {
    if (m.score < 0.5) continue;
    const id = String(m.id).replace(/^s:/, "").replace(/#\d+$/, "");
    if (!best.has(id) || best.get(id) < m.score) best.set(id, m.score);
  }
  return [...best].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}
async function byMeaning(env, node, q, venue, k = 10) {
  const vec = env[PC_VEC[node]];
  if (!vec || !env.AI || !String(q || "").trim()) return [];
  const r = await vec.query(await qvec(env, q), { topK: k, ...(venue ? { filter: { venue } } : {}) });
  return (r.matches || []).filter((m) => m.score >= 0.55).map((m) => ({ id: String(m.id), score: m.score }));
}

// candidates found by the words and by meaning are also scored by a reranker against the English query, as bio's
// ragRetrieve does (11-23, the user: "可以按bio做法"). Workers AI returns [{id: input index, score}] best first (bio reads
// it by position, so its reranker leaves the order as it was). The reranker alone was tried on the real library: its first
// is good, its tail is noise (上下文 put two privacy workshops above PALM), so the three orders are fused (fuse()). A
// failure gives null.
const RERANK = "@cf/baai/bge-reranker-base";
export async function rerank(env, q, texts, status) {
  if (!env.AI || !texts.length || !String(q || "").trim()) return null;
  try {
    const r = await env.AI.run(RERANK, { query: String(q).slice(0, 500), contexts: texts.map((t) => ({ text: String(t || "").slice(0, 1500) })) });
    const out = new Array(texts.length).fill(0);
    let n = 0;
    for (const x of r?.response || []) if (Number.isInteger(x?.id) && x.id >= 0 && x.id < texts.length && Number.isFinite(x.score)) { out[x.id] = x.score; n++; }
    if (n) return out;
  } catch (e) { projectLog.error("rerank", 151, e); }
  if (status && texts.length > 1) status.degraded = true;
  return null;
}

// reciprocal rank fusion of several orders of ids (words, meaning, reranker): no weights to set by hand, an id high in
// any order rises, one high in all of them comes first. lists: [[id best first], …] -> Map id -> score
export function fuse(lists, k = 20) {
  const out = new Map();
  for (const l of lists) (l || []).forEach((id, i) => out.set(id, (out.get(id) || 0) + 1 / (k + i + 1)));
  return out;
}
const rrOrder = (ids, rr) => rr ? ids.map((id, i) => [id, rr[i]]).sort((a, b) => b[1] - a[1]).map(([id]) => id) : [];

// each venue's own clock comes with the event's library (node-config.js); the library keeps UTC
const TZ = { Sydney: [11, "Sydney time (AEDT)"], Atlanta: [-5, "Atlanta time (EST)"], Paris: [1, "Paris time (CET)"] };
const programmeSource = "neurips.cc";
const VENUES = Object.keys(TZ);
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const off = (v) => (TZ[v] || [0])[0];
const local = (iso, v) => {
  if (!iso) return null;
  const d = new Date(Date.parse(iso) + off(v) * 36e5);
  return { day: d.toISOString().slice(0, 10), wd: DAY[d.getUTCDay()], hm: d.toISOString().slice(11, 16) };
};
// a stored start as the venue's own clock, written out ("Wed 2026-12-09 10:00 Sydney time (AEDT)"); "" when not known
export const localWhen = (iso, venue) => { const a = local(iso, venue); return a ? `${a.wd} ${a.day} ${a.hm} ${TZ[venue]?.[1] || "UTC"}` : ""; };
const when = (s) => {
  const a = local(s.start_utc, s.venue), b = local(s.end_utc, s.venue);
  if (!a) return s.when_raw || "time not published";
  return `${a.wd} ${a.day} ${a.hm}${b ? `–${b.day === a.day ? b.hm : `${b.wd} ${b.hm}`}` : ""} ${TZ[s.venue]?.[1] || "UTC"}`;
};
// SQL: the venue's local date of a UTC column
const LOCAL_DATE = (col) => `date(datetime(${col}, case venue ${VENUES.map((v) => `when '${v}' then '${off(v) >= 0 ? "+" : ""}${off(v)} hours'`).join(" ")} else '+0 hours' end))`;
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const venueOf = (v) => VENUES.find((x) => x.toLowerCase() === String(v || "").trim().toLowerCase()) || "";
// the words of a search: lower case, at least two letters (CJK one), at most eight
const words = (q) => [...new Set(String(q || "").toLowerCase().split(/[^\p{L}\p{N}+#.-]+/u).filter((w) => w.length >= 2 || /[㐀-鿿]/.test(w)))].slice(0, 8);
// how many of the words a text has, as SQL over an expression
const score = (expr, ws) => ws.length ? ws.map(() => `(instr(lower(${expr}), ?) > 0)`).join(" + ") : "0";

function sessionLine(s, extra = "") {
  const ppl = cut(s.people, 90);
  return `- [${s.id}] ${s.kind} · ${cut(s.title, 140)} · ${when(s)}${s.room ? ` · ${s.room}` : ""}${ppl ? ` · ${ppl}` : ""}${extra}${s.url ? ` · ${s.url}` : ""}`;
}

// the words of a search as an FTS5 query over paper_fts (title, abstract, topic, authors): quoted, prefix, all required
const ftsQuery = (ws) => ws.map((w) => `"${w.replace(/"/g, "")}"*`).join(" ");
const paperLine = (p, names, who) => {
  const t = local(p.start_utc, p.venue);
  return `- [paper:${p.id}] ${cut(p.title, 140)} · ${p.eventtype || p.decision || ""}${p.venue ? ` · ${p.venue}` : ""}${t ? ` · ${t.wd} ${t.day} ${t.hm} ${TZ[p.venue]?.[1] || ""}` : ""}${p.room ? ` · ${p.room}` : ""}${p.poster_position ? ` · poster ${String(p.poster_position).replace(/^#*/, "#")}` : ""}${p.topic ? ` · topic ${p.topic_area && p.topic_area !== p.topic ? p.topic_area + " > " : ""}${p.topic}` : ""}${names.length ? ` · ${cut(names.slice(0, 6).join(", ") + (names.length > 6 ? ` +${names.length - 6}` : ""), 140)}` : ""}${who ? ` · ${who} is author ${names.findIndex((n) => n.toLowerCase() === who.toLowerCase()) + 1} of ${names.length}` : ""}${p.abstract ? `\n  abstract: ${cut(p.abstract, 320)}` : ""}`;
};

export async function programme(env, node, a = {}, now = Date.now()) {
  if (Object.keys(a).some(key => !["q", "id", "venue", "day", "kind", "topic", "at", "dates"].includes(key))) return { info: "Only public sessions and papers can be queried here." };
  if (!env.PC_NEURIPS) return { info: "No local public programme has been configured." };
  return programmeRun(env, "neurips-2026", a, now, { degraded: false });
}
const sessionItem = (s) => ({ id: s.id, kind: String(s.kind || "session").toLowerCase(), title: s.title, attrs: { venue: s.venue || null, start_utc: s.start_utc || null, end_utc: s.end_utc || null, room: s.room || null, people: s.people ? cut(s.people, 200) : null } });
const paperItem = (p, authors = []) => ({ id: `paper:${p.id}`, kind: "paper", title: p.title, attrs: { venue: p.venue || null, start_utc: p.start_utc || null, slot: p.eventtype || null, topic: p.topic || null, authors: authors.slice(0, 12) } });
async function programmeRun(env, node, a, now, status) {
  const db = pcOf(env, node);

  const configuredDates = {
    source: "https://neurips.cc/Conferences/2026/Dates",
    venues: { Sydney: ["2026-12-06", "2026-12-12"], Atlanta: ["2026-12-09", "2026-12-13"], Paris: ["2026-12-09", "2026-12-13"] },
  };
  // The same binding can hold an operator's own catalogue. Only the existing official
  // calendar source marker and a corresponding session identify an imported NeurIPS schedule.
  const calendar = configuredDates && await db.prepare(
    "select 1 as official_schedule from source where id = 'sched' and kind = 'official' and url = ? and exists (select 1 from session where src = 'sched')"
  ).bind("https://neurips.cc/virtual/2026/loc/{sydney,atlanta,paris}/calendar").first().catch(() => null);
  const officialDates = calendar?.official_schedule === 1 ? configuredDates : null;
  const venue = venueOf(a.venue);
  const dates = Object.entries(officialDates?.venues || {}).filter(([city]) => !venue || city === venue);
  const dateInfo = dates.length
    ? `Official conference dates (local calendar dates, inclusive; ${officialDates.source}): ${dates.map(([city, [start, end]]) => `${city} ${start} to ${end}`).join("; ")}. Use these dates when giving the conference range. Registration desks and other listings can fall outside it.`
    : "";
  if (a.dates === true) return { info: dateInfo || "The official conference dates are not available here.", items: [], found: dateInfo ? 1 : 0 };
  if (!db) return { info: "this event has no public programme library; answer from what you know of the event, or say the programme is not here yet" };
  // rewritten to English for the search (rewriteQ); the words searched are the rewrite's terms, the meaning its query
  const rw = await rewriteQ(env, a.q, status);
  if (a.q && (rw.english !== String(a.q).trim() || rw.keywords.length)) a = { ...a, q: rw.english, q0: a.q, terms: rw.keywords };
  const kind = String(a.kind || "").trim(), ws = a.terms?.length ? [...new Set(a.terms.map((t) => t.toLowerCase().trim()).filter((t) => t.length >= 2))].slice(0, 8) : words(a.q), at = String(a.at || "").toLowerCase();
  const nowIso = new Date(now).toISOString().replace(/\.\d+Z$/, "Z");
  try {
    // one session in full: what it is, its abstract, who runs it, its inner schedule, its links
    if (/^paper:\d+$/.test(String(a.id || ""))) {
      const p = await db.prepare("select * from paper where id = ?").bind(String(a.id).slice(6)).first();
      if (!p) return { info: `no paper ${a.id} in the programme`, items: [], found: 0 };
      const au = (await db.prepare("select pe.name, coalesce(au.institution, pe.institution) inst, pe.n_papers from authorship au join person pe on pe.id = au.person_id where au.paper_id = ? order by au.pos").bind(p.id).all()).results || [];
      const t = local(p.start_utc, p.venue);
      return { items: [paperItem(p, au.map((x) => x.name))], found: 1, info: [
        `PAPER (${!officialDates ? "locally configured catalogue" : "official programme, " + programmeSource}; times in ${TZ[p.venue]?.[1] || "UTC"}):`,
        `${p.title} · ${p.eventtype || ""}${p.venue ? ` · ${p.venue}` : ""}${t ? ` · ${t.wd} ${t.day} ${t.hm}` : ""}${p.room ? ` · ${p.room}` : ""}${p.poster_position ? ` · poster ${String(p.poster_position).replace(/^#*/, "#")}` : ""}${p.session ? ` · ${p.session}` : ""}`,
        p.topic ? `Topic: ${p.topic_area && p.topic_area !== p.topic ? p.topic_area + " > " : ""}${p.topic}` : "",
        `Authors: ${au.map((x) => `${x.name}${x.inst ? ` (${cut(x.inst, 60)})` : ""}${x.n_papers > 1 ? ` [${x.n_papers} papers here]` : ""}`).join("; ")}`,
        p.abstract ? `Abstract (via ${{ neurips: "neurips.cc", openalex: "OpenAlex", arxiv: "arXiv" }[p.abstract_src] || p.abstract_src}): ${cut(p.abstract, 2000)}` : "No abstract in the library yet.",
        [p.fulltext_url && `full text ${p.fulltext_url}`, p.code_url && `code ${p.code_url}`, p.openreview_url && `openreview ${p.openreview_url}`, p.neurips_url].filter(Boolean).join(" · ")
      ].filter(Boolean).join("\n") };
    }
    if (a.id) {
      const id = String(a.id).includes(":") ? String(a.id) : null;
      const s = id ? await db.prepare("select * from session where id = ?").bind(id).first()
        : await db.prepare("select * from session where id like ? order by start_utc limit 1").bind(`%:${String(a.id).replace(/[^0-9a-z-]/gi, "")}`).first();
      if (!s) return { info: `no session ${a.id} in the programme`, items: [], found: 0 };
      const items = (await db.prepare("select pos, time_raw, start_utc, name, type, people, link from session_item where session_id = ? order by pos").bind(s.id).all()).results || [];
      let links = []; try { links = JSON.parse(s.links || "[]"); } catch {}
      const its = items.slice(0, 40).map((x) => {
        const t = x.start_utc ? local(x.start_utc, s.venue).hm : x.time_raw ? cut(x.time_raw, 20) : "";
        return `  · ${t ? t + " " : ""}${x.type ? `(${x.type}) ` : ""}${cut(x.name, 120)}${x.people ? ` — ${cut(x.people, 80)}` : ""}${x.link ? ` ${x.link}` : ""}`;
      });
      return { items: [sessionItem(s), ...items.slice(0, 40).map((x) => ({ id: `${s.id}#${x.pos}`, kind: String(x.type || "talk").toLowerCase(), title: x.name, attrs: { session: s.id, start_utc: x.start_utc || null, people: x.people ? cut(x.people, 200) : null } }))], found: 1, info: [
        `PROGRAMME (${!officialDates ? "locally configured catalogue" : "official, " + programmeSource}; times in ${TZ[s.venue]?.[1] || "UTC"}):`,
        sessionLine(s),
        s.abstract ? `About: ${cut(s.abstract, 1800)}` : "No abstract published yet.",
        links.length ? `Links: ${links.slice(0, 6).map((l) => typeof l === "string" ? l : `${l.label || l.name || ""} ${l.url || l.href || ""}`.trim()).join(" | ")}` : "",
        items.length ? `Inside (${items.length}${items.length > 40 ? ", first 40" : ""}):\n${its.join("\n")}` : ""
      ].filter(Boolean).join("\n") };
    }
    const where = [], bind = [];
    if (venue) { where.push("venue = ?"); bind.push(venue); }
    if (kind) { where.push("lower(kind) like ?"); bind.push(`%${kind.toLowerCase()}%`); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(a.day || ""))) { where.push(`${LOCAL_DATE("start_utc")} = ?`); bind.push(String(a.day)); }
    let order = "start_utc", note = "";
    if (at === "now") { where.push("start_utc <= ? and end_utc > ?"); bind.push(nowIso, nowIso); }
    else if (at === "next") { where.push("start_utc > ?"); bind.push(nowIso); }
    else if (at === "today") {
      // today on each venue's own clock
      where.push(`(${VENUES.map((v) => `(venue = '${v}' and ${LOCAL_DATE("start_utc")} = '${local(nowIso, v).day}')`).join(" or ")})`);
    }
    // Registration desks can open before the conference dates that the organiser publishes.
    const relativeSchedule = ["now", "next", "today"].includes(at);
    if (relativeSchedule && dates.length && dates.every(([city, [start]]) => local(nowIso, city).day < start)) {
      note = venue ? `The conference has not started yet in ${venue}.` : "The conference has not started yet.";
    }
    let sql, rows;
    // a search ranks the sessions by their words (a term in the title counts three times) and by meaning (the sessions
    // index) together, so a session that is about the question but says it in other words is not left at the bottom
    const sc = `(${score("title", ws)}) * 3 + (${score("coalesce(people, '') || ' ' || coalesce(room, '') || ' ' || kind || ' ' || coalesce(abstract, '')", ws)})`;
    if (ws.length) {
      let mm = [];
      try { mm = await activitiesByMeaning(env, node, a.q, venue, "session", 30); } catch (e) { status.degraded = true; projectLog.error("programme sessions meaning", 479, e); }
      const near = new Map(mm.map((m) => [m.id, m.score]));
      sql = `select *, (${sc}) as sc from session ${where.length ? `where ${where.join(" and ")} and` : "where"} (${sc}) > 0 order by sc desc, start_utc limit 30`;
      const byWords = (await db.prepare(sql).bind(...ws, ...ws, ...bind, ...ws, ...ws).all()).results || [];
      const have = new Set(byWords.map((x) => x.id)), more = [...near.keys()].filter((id) => !have.has(id));
      const byMeaningRows = more.length ? (await db.prepare(`select *, 0 as sc from session where id in (${more.map(() => "?").join(",")})${where.length ? ` and ${where.join(" and ")}` : ""}`).bind(...more, ...bind).all()).results || [] : [];
      const cands = [...byWords, ...byMeaningRows].map((x) => ({ ...x, near: !x.sc }));
      const rr = await rerank(env, a.q, cands.map((x) => `${x.kind}: ${x.title}\n${cut(x.abstract, 1200)}`), status);
      const ids = cands.map((x) => x.id);
      const f = fuse([byWords.map((x) => x.id), [...near.keys()].filter((id) => ids.includes(id)), rrOrder(ids, rr)]);
      rows = cands.sort((p, q) => f.get(q.id) - f.get(p.id) || String(p.start_utc).localeCompare(String(q.start_utc))).slice(0, 15);
    } else {
      sql = `select * from session ${where.length ? `where ${where.join(" and ")}` : ""} order by ${order} limit ${at === "next" ? 8 : 25}`;
      rows = (await db.prepare(sql).bind(...bind).all()).results || [];
    }
    const found = rows.map(sessionItem);
    const total = ws.length ? null : (await db.prepare(`select count(*) n from session ${where.length ? `where ${where.join(" and ")}` : ""}`).bind(...bind).first())?.n;
    const out = [!officialDates ? "PROGRAMME (locally configured catalogue)." : `PROGRAMME (official, ${programmeSource}).`];
    if (dateInfo) out.push(dateInfo);
    if (note) out.push(note);
    out.push(rows.length ? `Sessions${total != null ? ` (${rows.length} of ${total})` : ""}:\n${rows.map((s) => sessionLine(s, s.near ? " · (found by meaning, not by the words)" : "")).join("\n")}` : "Sessions: none match.");
    // a search also looks inside the sessions (talks, workshop papers) and through the papers and their authors
    if (ws.length) {
      const isc = score("si.name || ' ' || coalesce(si.people, '')", ws);
      // the items' full-text index (item_fts, 11-23: the scan below cost ~70 ms of D1 a search); the scan when it is missing
      let its;
      try {
        its = (await db.prepare(`select si.session_id, si.name, si.type, si.people, si.start_utc, s.venue, s.title st, s.url from item_fts f join session_item si on si.rowid = f.rowid join session s on s.id = si.session_id where item_fts match ? ${venue ? "and s.venue = ?" : ""} order by bm25(item_fts) limit 10`).bind(ws.map((w) => `"${w.replace(/"/g, "")}"`).join(" OR "), ...venue ? [venue] : []).all()).results || [];
      } catch {
        its = (await db.prepare(`select si.session_id, si.name, si.type, si.people, si.start_utc, s.venue, s.title st, s.url, (${isc}) as sc from session_item si join session s on s.id = si.session_id where (${isc}) > 0 ${venue ? "and s.venue = ?" : ""} order by sc desc limit 10`).bind(...ws, ...ws, ...venue ? [venue] : []).all()).results || [];
      }
      if (its.length) out.push(`Inside sessions:\n${its.map((x) => `- ${cut(x.name, 120)}${x.type ? ` (${x.type})` : ""}${x.people ? ` — ${cut(x.people, 70)}` : ""} · in [${x.session_id}] ${cut(x.st, 80)}${x.start_utc ? ` at ${local(x.start_utc, x.venue).hm}` : ""}${x.near ? " · (found by meaning)" : ""}`).join("\n")}`);
      const topic = String(a.topic || "").trim();
      const tw = topic ? " and (lower(p.topic) like ? or lower(p.topic_area) like ?)" : "", tb = topic ? [`%${topic.toLowerCase()}%`, `%${topic.toLowerCase()}%`] : [];
      let byTitle, vecOrder = [];
      try { // the full-text index: title, abstract, topic and author names, ranked (title weighs most)
        byTitle = (await db.prepare(`select p.*, 5 as sc from paper_fts f join paper p on p.id = f.paper_id where paper_fts match ? ${venue ? "and p.venue = ?" : ""}${tw} order by bm25(paper_fts, 0, 8, 2, 3, 4) limit 25`).bind(a.terms?.length ? ws.map((w) => `"${w.replace(/"/g, "")}"*`).join(" OR ") : ftsQuery(ws), ...venue ? [venue] : [], ...tb).all()).results || [];
      } catch { // no index yet: title words
        const psc = score("p.title", ws);
        byTitle = (await db.prepare(`select p.*, (${psc}) as sc from paper p where (${psc}) > 0 ${venue ? "and p.venue = ?" : ""} order by sc desc limit 8`).bind(...ws, ...ws, ...venue ? [venue] : []).all()).results || [];
      }
      // by meaning (Vectorize): papers the words miss, e.g. "planning by imagining outcomes" for world-model papers
      try {
        const mm = await byMeaning(env, node, a.q, venue, 25);
        vecOrder = mm.map((m) => m.id);
        const have = new Set(byTitle.map((p) => String(p.id)));
        const extra = mm.filter((m) => !have.has(m.id));
        if (extra.length) {
          const rows = (await db.prepare(`select p.*, 4 as sc from paper p where p.id in (${extra.map(() => "?").join(",")})${tw}`).bind(...extra.map((m) => m.id), ...tb).all()).results || [];
          byTitle = byTitle.concat(rows.sort((x, y) => extra.findIndex((m) => m.id === String(x.id)) - extra.findIndex((m) => m.id === String(y.id))).map((p) => ({ ...p, near: true })));
        }
      } catch (e) { status.degraded = true; projectLog.error("programme meaning", 528, e); }
      // the words, the meaning and the reranker (title, topic, abstract) fused into one order
      if (byTitle.length > 1) {
        const ids = byTitle.map((p) => String(p.id));
        const rr = await rerank(env, a.q, byTitle.map((p) => `${p.title}\n${p.topic || ""}\n${cut(p.abstract, 1200)}`), status);
        const f = fuse([byTitle.filter((p) => !p.near).map((p) => String(p.id)), vecOrder.filter((id) => ids.includes(id)), rrOrder(ids, rr)]);
        byTitle = byTitle.sort((x, y) => f.get(String(y.id)) - f.get(String(x.id)));
      }
      // a name: the papers of the people by that name, as the programme lists them (the asker's own spelling)
      const nm = String(a.q0 || a.q || "").trim();
      const byName = words(nm).length >= 2 && words(nm).length <= 4 && nm.length <= 60 ? (await db.prepare(`select p.*, 9 as sc, pe.name as who from person pe join authorship au on au.person_id = pe.id join paper p on p.id = au.paper_id where lower(pe.name) = ? ${venue ? "and p.venue = ?" : ""} limit 8`).bind(nm.toLowerCase(), ...venue ? [venue] : []).all()).results || [] : [];
      const papers = [...byName, ...byTitle].filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i).slice(0, 14);
      if (papers.length) {
        const au = (await db.prepare(`select au.paper_id, pe.name from authorship au join person pe on pe.id = au.person_id where au.paper_id in (${papers.map(() => "?").join(",")}) order by au.paper_id, au.pos`).bind(...papers.map((p) => p.id)).all()).results || [];
        const names = (id) => au.filter((x) => x.paper_id === id).map((x) => x.name);
        out.push(`Papers:\n${papers.map((p) => paperLine(p, names(p.id), p.who) + (p.near ? " · (found by meaning, not by the words)" : "")).join("\n")}`);
        found.push(...papers.map((p) => paperItem(p, names(p.id))));
      }
    }
    out.push("Answer from these lines only; give times on the venue's own clock as written; for one session in full call programme {id}, for one paper programme {id: \"paper:<n>\"}.");
    // An empty unfiltered schedule still answers what's on and supplies the official dates.
    const scheduleOverview = relativeSchedule && dateInfo && !ws.length && !kind && !a.day && !a.topic;
    return { info: out.join("\n\n"), items: found, found: found.length || (scheduleOverview ? 1 : 0) };
  } catch (e) {
    projectLog.error("programme", 550, e);
    return { info: `failed: the programme library did not answer (${String(e?.message || e).slice(0, 80)})` };
  }
}
