import { createLogger } from "./observability.js";
import { readDirectorySnapshot } from "./dir-store.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/public-context.js");
import { NODE_PLUGINS } from "./node-config.js";
// The node's public context library (11-18, the user: "仿照 aie agent 出一个 neurips agent，可以在里面去测试公共上下文
//尤其是会议日程的模块"): the official programme as the conference publishes it, built by relink-relay/pool/pubctx_build.py
// into D1 (instagent-<node>-public-context) and read here, read-only, by the harness tool `programme`.
// Only public facts with their source: sessions (workshops, tutorials, invited talks, orals, posters, socials, expo…),
// each session's inner schedule (session_item), and the papers with their authors as the programme lists them.
// Nothing private is read or written here.

// node -> its D1 binding; a node without one has no library (the tool says so)
const LIBS = Object.entries(NODE_PLUGINS).filter(([, c]) => c.library);
export const PC_DB = Object.fromEntries(LIBS.map(([id, c]) => [id, c.library.db]));
export const pcOf = (env, node) => env[PC_DB[node]] || null;

// A member's place in the programme graph is the author id their bot was built from, never a name. For the first 108
// bots the library holds it (person_draft src agents/<handle>.json). The bots built later from the programme's authors
// had none (11-25, testing's graph run: "how am I tied to X" from such a bot was looked up as the literal @handle and
// answered "not both in the programme"; no referral was ever found for them), so the relay keeps the id with the bot:
// KV gpid:<handle> -> id and gpidh:<id> -> handle, written when the bot is written (PUT /admin/agent, author_id) or
// set for bots already there (POST /admin/graph-pid). The relay's own record is read first, then the library's.
const pidOk = (x) => /^\d{1,12}$/.test(String(x ?? ""));
// Where the relay holds no place at all (production today), none of its keys is read: one marker, gpid:any, written
// with the first place, read once and remembered in the isolate (a "none" for five minutes, so a first place set
// elsewhere is seen soon; a "some" for as long as the isolate lives). Asked by main: a referral look-up would
// otherwise read up to 200 keys for nothing.
const held = { v: false, at: 0 };
async function holdsPlaces(env) {
  if (!env.RL) return false;
  if (held.v || Date.now() - held.at < 3e5) return held.v;
  held.v = !!await env.RL.get("gpid:any").catch(() => null); held.at = Date.now();
  return held.v;
}
export async function graphPidOf(env, db, handle) {
  const h = String(handle || "").replace(/^@/, "").toLowerCase();
  if (!h) return null;
  const own = await holdsPlaces(env) ? await env.RL.get(`gpid:${h}`).catch(() => null) : null;
  if (pidOk(own)) return String(own);
  return (await db?.prepare("select person_id from person_draft where src = ?").bind(`agents/${h}.json`).first().catch(() => null))?.person_id || null;
}
// the bots of these graph people: Map(person id -> handle)
export async function graphHandlesOf(env, db, ids) {
  const out = new Map(), all = [...new Set(ids.map(String))];
  for (let i = 0; i < all.length; i += 80) {
    const part = all.slice(i, i + 80);
    const rows = (await db?.prepare(`select person_id, src from person_draft where person_id in (${part.map(() => "?").join(",")})`).bind(...part).all().catch(() => null))?.results || [];
    for (const r of rows) { const m = String(r.src || "").match(/^agents\/([a-z0-9-]+)\.json$/); if (m) out.set(String(r.person_id), m[1]); }
  }
  // (the relay's own record wins; at most 200 look-ups a call)
  if (await holdsPlaces(env)) await Promise.all(all.slice(0, 200).map(async (id) => { const h = await env.RL.get(`gpidh:${id}`).catch(() => null); if (h) out.set(id, String(h)); }));
  return out;
}
// keep (or, with no id, forget) a bot's place; the id's earlier bot is let go of
export async function graphPidSet(env, handle, pid) {
  const h = String(handle || "").replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9-]{1,64}$/.test(h)) return { ok: false, error: "bad_handle" };
  const was = await env.RL.get(`gpid:${h}`).catch(() => null);
  if (pid == null || pid === "") { if (was) { await env.RL.delete(`gpid:${h}`); if (await env.RL.get(`gpidh:${was}`) === h) await env.RL.delete(`gpidh:${was}`); } return { ok: true, handle: h, person_id: null }; }
  if (!pidOk(pid)) return { ok: false, error: "bad_person_id" };
  const id = String(pid);
  if (was === id && await env.RL.get(`gpidh:${id}`) === h) return { ok: true, handle: h, person_id: id, same: true };
  if (was && was !== id && await env.RL.get(`gpidh:${was}`) === h) await env.RL.delete(`gpidh:${was}`);
  await env.RL.put(`gpid:${h}`, id); await env.RL.put(`gpidh:${id}`, h);
  if (!held.v) { await env.RL.put("gpid:any", "1"); held.v = true; }
  return { ok: true, handle: h, person_id: id };
}
// node -> its Vectorize index of papers (one vector per paper: title + topic + abstract, Workers AI bge-m3, built by
// pubctx_embed.py); without it a search is the keyword index alone
export const PC_VEC = Object.fromEntries(LIBS.filter(([, c]) => c.library.vec).map(([id, c]) => [id, c.library.vec]));
// node -> its Vectorize index of the activities: each session in chunks of itself and what runs inside it
// ("s:<id>#<k>") and the side events listed on Luma ("luma:<id>"), same model as the papers, built by
// pubctx_embed_sessions.py (11-23: a session was found by its words only, so a Chinese question found nothing). Kept
// apart from the papers' index and from anyone's own context (the user: "单独放两个向量库更合理？和个人上下文分开").
export const PC_SVEC = Object.fromEntries(LIBS.filter(([, c]) => c.library.svec).map(([id, c]) => [id, c.library.svec]));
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
const TZ = Object.assign({}, ...LIBS.map(([, c]) => c.library.venues || {}));
const srcOf = (node) => NODE_PLUGINS[node]?.library?.source || "the event's own site";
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

// ---------- the graph (11-19, the user: 官方分类和 graph 一定要用 / 人介绍人很有使用价值): who someone is in the programme and how
// two people are connected, from edge (coauthor / organizes / presents) and person_graph (community, centrality), both
// built from the programme itself by pubctx_build.py ----------
async function personByName(db, name) {
  // pid:<n>: a member placed by the id their bot was built from (graphPid), not by a name
  const pm = String(name || "").match(/^pid:(\w+)$/);
  if (pm) { const p = await db.prepare("select p.id, p.name, p.institution, p.ror_id, p.venues, p.n_papers, g.n_coauthors, g.community, g.community_size, g.centrality from person p left join person_graph g on g.person_id = p.id where p.id = ?").bind(pm[1]).first().catch(() => null); return { p, also: 0 }; }
  const rows = (await db.prepare("select p.id, p.name, p.institution, p.ror_id, p.venues, p.n_papers, g.n_coauthors, g.community, g.community_size, g.centrality from person p left join person_graph g on g.person_id = p.id where lower(p.name) = ? order by p.n_papers desc limit 5").bind(String(name || "").trim().toLowerCase()).all()).results || [];
  return { p: rows[0] || null, also: rows.length - 1 };
}
const who = (p) => `${p.name}${p.institution ? ` (${cut(p.institution, 60)})` : ""}`;

// one person: their papers here, their co-authors at the event, their circle
// ---------- organisations (11-23, the user: "institution 不放字段？？？…这个很奇怪"; asked in chat: "我想看看有哪些大客户来 比如
// 大公司的人"): the attendee list is its own table (pool/pubctx_attendees.py, retired 11-29: the table left the library for the private D1 on 11-24, so these lookups find no one) with the institution linked to org (ROR) like
// the authors', so people are found and counted by organisation: attendees, authors and the sponsor itself ----------
const attLine = (x) => `- ${x.name}${x.institution ? ` (${cut(x.institution, 60)})` : ""}${x.venues ? ` · attends ${x.venues}` : x.location ? ` · ${cut(x.location, 30)}` : ""}${x.student === "Yes" ? " · student" : ""}${x.job_seeking ? " · looking for a job" : ""}${x.presenting ? ` · presents: ${cut(x.presenting, 90)}` : ""}`;
async function attendeeByName(db, name) {
  try { return await db.prepare("select * from attendee where lower(name) = ? limit 1").bind(String(name || "").trim().toLowerCase()).first(); } catch { return null; }
}
// one organisation by name, whole words ("Meta" is not "Metabolic"): the official organisations so named (ROR) and the
// institutions as people wrote them; an alias like "Harvard, Google" is not used to pick the organisation, or every
// Harvard person would count as Google
const wordIn = (col) => `(' ' || replace(replace(replace(replace(replace(lower(${col}), ',', ' '), '(', ' '), ')', ' '), '/', ' '), '-', ' ') || ' ') like ?`;
async function orgPeople(db, org, venue) {
  const q = String(org || "").trim().toLowerCase();
  if (q.length < 2) return "an organisation's name is needed";
  const like = `% ${q.replace(/[,()/-]/g, " ").replace(/\s+/g, " ")} %`;
  const orgs = (await db.prepare(`select o.ror_id, o.name, o.types from org o where ${wordIn("o.name")} limit 12`).bind(like).all()).results || [];
  const ids = orgs.map((o) => o.ror_id), inIds = ids.map(() => "?").join(",");
  const at = (col) => `(${ids.length ? `${col}.ror_id in (${inIds}) or ` : ""}${wordIn(`${col}.institution`)})`;
  let att = [], nAtt = 0;
  try {
    const w = `${at("x")}${venue ? " and instr(x.venues, ?) > 0" : ""}`, b = [...ids, like, ...venue ? [venue] : []];
    nAtt = (await db.prepare(`select count(*) n from attendee x where ${w}`).bind(...b).first())?.n || 0;
    att = (await db.prepare(`select x.* from attendee x where ${w} order by (x.presenting is not null) desc, x.name limit 25`).bind(...b).all()).results || [];
  } catch { /* no attendee table loaded yet */ }
  const pw = `(${ids.length ? `a.ror_id in (${inIds}) or ` : ""}${wordIn("p.institution")})${venue ? " and instr(p.venues, ?) > 0" : ""}`, pb = [...ids, like, ...venue ? [venue] : []];
  const nAu = (await db.prepare(`select count(*) n from person p left join org_alias a on a.raw = p.institution where ${pw}`).bind(...pb).first())?.n || 0;
  const au = (await db.prepare(`select p.name, p.institution, p.n_papers, p.venues from person p left join org_alias a on a.raw = p.institution where ${pw} order by p.n_papers desc limit 15`).bind(...pb).all()).results || [];
  const sp = (await db.prepare(`select name, venue, tier, tagline from sponsor where ${wordIn("name")}`).bind(like).all()).results || [];
  if (!orgs.length && !nAtt && !nAu && !sp.length) return `nobody from "${org}" in the programme, the attendee list or the sponsors`;
  return [
    `ORGANISATION "${org}" (official programme, attendee list, sponsors)${venue ? ` at ${venue}` : ""}: ${orgs.length ? orgs.map((o) => `${o.name}${o.types ? ` [${o.types}]` : ""}`).join("; ") : "no official organisation record; matched on the institution as written"}`,
    sp.length ? `Sponsor: ${sp.map((x) => `${x.name} · ${x.venue} · ${x.tier}${x.tagline ? ` · ${cut(x.tagline, 80)}` : ""}`).join("; ")}` : "",
    `Attendees (${nAtt}${nAtt > att.length ? `, first ${att.length}` : ""}):${att.length ? "\n" + att.map(attLine).join("\n") : " none on the list"}`,
    `Authors with papers here (${nAu}${nAu > au.length ? `, the ${au.length} with most papers` : ""}):${au.length ? "\n" + au.map((x) => `- ${x.name}${x.institution ? ` (${cut(x.institution, 60)})` : ""} · ${x.n_papers} paper${x.n_papers === 1 ? "" : "s"}${x.venues ? ` · ${x.venues}` : ""}`).join("\n") : " none"}`
  ].filter(Boolean).join("\n");
}
// the organisations with most people here, of one type as ROR writes it (company, education, facility, government,
// healthcare, nonprofit…): attendees and authors counted apart
async function orgsList(db, type, venue) {
  const t = String(type || "").trim().toLowerCase(), tl = `%${t}%`, v = venue ? " and instr(x.venues, ?) > 0" : "", vb = venue ? [venue] : [];
  let att = [];
  try { att = (await db.prepare(`select o.ror_id, o.name, count(*) n from attendee x join org o on o.ror_id = x.ror_id where lower(o.types) like ?${v} group by o.ror_id order by n desc limit 40`).bind(tl, ...vb).all()).results || []; } catch { /* no attendee table yet */ }
  const au = (await db.prepare(`select o.ror_id, o.name, count(*) n from person x join org_alias a on a.raw = x.institution join org o on o.ror_id = a.ror_id where lower(o.types) like ?${v} group by o.ror_id order by n desc limit 40`).bind(tl, ...vb).all()).results || [];
  const m = new Map();
  for (const r of att) m.set(r.ror_id, { name: r.name, att: r.n, au: 0 });
  for (const r of au) m.set(r.ror_id, { ...(m.get(r.ror_id) || { name: r.name, att: 0 }), au: r.n });
  const rows = [...m.values()].sort((a, b) => b.att + b.au - (a.att + a.au)).slice(0, 25);
  if (!rows.length) return `no organisation of type "${type}" with people here`;
  return `ORGANISATIONS of type "${t}"${venue ? ` at ${venue}` : ""}, most people first (attendee list + authors of the official programme; for the people of one, programme {org}):\n${rows.map((r) => `- ${r.name} · ${r.att} attendee${r.att === 1 ? "" : "s"} · ${r.au} author${r.au === 1 ? "" : "s"}`).join("\n")}`;
}

// the attendees looking for a job (the job-hunters list; 11-23, the user: "是否找工作的话，这个jobhunter里的都包括啊"), narrowed
// by organisation, venue, student or not, and words in what they present
async function jobSeekers(db, a, venue) {
  const w = ["x.job_seeking = 1"], b = [];
  if (venue) { w.push("instr(x.venues, ?) > 0"); b.push(venue); }
  const st = String(a.student || "").toLowerCase();
  if (/^(yes|true|1)$/.test(st)) w.push("x.student = 'Yes'");
  else if (/^(no|false|0)$/.test(st)) w.push("x.student = 'No'");
  const org = String(a.org || "").trim().toLowerCase();
  if (org) { w.push(`(${wordIn("x.institution")} or x.ror_id in (select ror_id from org o where ${wordIn("o.name")}))`); const l = `% ${org.replace(/[,()/-]/g, " ").replace(/\s+/g, " ")} %`; b.push(l, l); }
  const ws = words(a.q);
  if (ws.length) { w.push(`(${ws.map(() => "instr(lower(coalesce(x.presenting, '') || ' ' || coalesce(x.institution, '')), ?) > 0").join(" or ")})`); b.push(...ws); }
  try {
    const n = (await db.prepare(`select count(*) n from attendee x where ${w.join(" and ")}`).bind(...b).first())?.n || 0;
    const rows = (await db.prepare(`select x.* from attendee x where ${w.join(" and ")} order by (x.presenting is not null) desc, x.name limit 25`).bind(...b).all()).results || [];
    return `LOOKING FOR A JOB (NeurIPS 2026 job-hunters list)${venue ? ` at ${venue}` : ""}${org ? `, from ${a.org}` : ""}: ${n} ${n === 1 ? "person" : "people"}${n > rows.length ? `, first ${rows.length}` : ""}${rows.length ? "\n" + rows.map(attLine).join("\n") : ""}`;
  } catch { return "the attendee list is not in the library yet"; }
}

async function personInfo(db, name, venue) {
  const { p, also } = await personByName(db, name);
  if (!p) {
    const x = await attendeeByName(db, name);
    return x ? `ATTENDEE (attendee list; no paper in the official programme):\n${attLine(x)}${x.country ? ` · ${x.country}` : ""}` : `no author or attendee named "${name}" (an exact full name is needed)`;
  }
  const papers = (await db.prepare("select p.* from authorship au join paper p on p.id = au.paper_id where au.person_id = ? order by p.start_utc").bind(p.id).all()).results || [];
  const co = (await db.prepare(`select pe.name, pe.institution, e.w, pe.venues from edge e join person pe on pe.id = e.dst where e.src = ? and e.rel = 'coauthor' ${venue ? "and instr(pe.venues, ?) > 0" : ""} order by e.w desc, pe.n_papers desc limit 15`).bind(p.id, ...venue ? [venue] : []).all()).results || [];
  const roles = (await db.prepare("select e.rel, s.id, s.kind, s.title, s.venue, s.start_utc, s.end_utc from edge e join session s on s.id = e.dst where e.src = ? and e.rel in ('organizes', 'presents') limit 8").bind(p.id).all()).results || [];
  return [
    `PERSON (official programme; graph built from it): ${who(p)} · venues ${p.venues || "?"} · ${p.n_papers} paper${p.n_papers === 1 ? "" : "s"} here · ${p.n_coauthors || 0} co-authors here · circle of ${p.community_size || 1} people · centrality ${p.centrality ?? "?"} (1 = average)${also ? ` · note: ${also} other author(s) share this name` : ""}`,
    papers.length ? `Papers:\n${papers.slice(0, 8).map((x) => paperLine(x, [])).join("\n")}` : "",
    roles.length ? `Roles:\n${roles.map((r) => `- ${r.rel} [${r.id}] ${r.kind} · ${cut(r.title, 100)} · ${when(r)}`).join("\n")}` : "",
    co.length ? `Co-authors here${venue ? ` (also at ${venue})` : ""}: ${co.map((x) => `${x.name}${x.w > 1 ? ` ×${x.w}` : ""}`).join(", ")}` : ""
  ].filter(Boolean).join("\n");
}

// two people: do they already know each other (co-authors), who links them, what they share
async function between(db, a, b) {
  const lost = [a, b].map((x) => String(x || "").match(/^nopid:(.+)$/)?.[1]).filter(Boolean);
  if (lost.length) return `failed: ${lost.map((h) => `@${h}`).join(" and ")} ${lost.length > 1 ? "have" : "has"} no place in the programme graph the network can read (their bot was not built from a programme author's record), so how these two are tied cannot be told from it. Say only that it could not be checked for them; never that they are not in the programme, have no papers, or have no connection.`;
  const [A, B] = [(await personByName(db, a)).p, (await personByName(db, b)).p];
  if (!A || !B) return `not both in the programme: ${!A ? a : ""} ${!B ? b : ""}`.trim();
  const direct = await db.prepare("select w from edge where src = ? and rel = 'coauthor' and dst = ?").bind(A.id, B.id).first();
  const via = (await db.prepare("select pe.name, pe.institution from edge e1 join edge e2 on e2.src = e1.dst and e2.rel = 'coauthor' and e2.dst = ? join person pe on pe.id = e1.dst where e1.src = ? and e1.rel = 'coauthor' limit 8").bind(B.id, A.id).all()).results || [];
  const topics = (await db.prepare("select coalesce(pa.topic_area || ' > ', '') || pa.topic topic, count(*) n from authorship au join paper pa on pa.id = au.paper_id where au.person_id in (?, ?) and pa.topic is not null and pa.topic not like 'Everything Else%' group by 1 having count(distinct au.person_id) = 2").bind(A.id, B.id).all()).results || [];
  const sess = (await db.prepare("select s.id, s.title from edge e1 join edge e2 on e2.dst = e1.dst and e2.src = ? join session s on s.id = e1.dst where e1.src = ? and e1.rel in ('organizes', 'presents') limit 5").bind(B.id, A.id).all()).results || [];
  const lines = [`BETWEEN (official programme graph): ${who(A)} and ${who(B)}`];
  lines.push(direct ? `They already know each other: co-authors on ${direct.w} paper${direct.w > 1 ? "s" : ""} here (not a new introduction).`
    : via.length ? `Not co-authors; linked through ${via.length} shared co-author${via.length > 1 ? "s" : ""}: ${via.map(who).join("; ")}.`
    : "No co-author path within two steps.");
  lines.push(A.community != null && A.community === B.community ? `Same research circle (${A.community_size} people).` : "Different research circles.");
  if (topics.length) lines.push(`Shared topics: ${topics.map((t) => t.topic).join(", ")}`);
  if (sess.length) lines.push(`Both in: ${sess.map((s) => `[${s.id}] ${cut(s.title, 80)}`).join("; ")}`);
  if ((A.ror_id && A.ror_id === B.ror_id) || (A.institution && A.institution === B.institution)) lines.push(`Same institution: ${A.institution}`);
  return lines.join("\n");
}

// programme {q?, venue?, day?, kind?, topic?, dates?, at?: "now"|"next"|"today", id?, person?, between?: [a, b], org?, orgs?, jobs?};
// id "paper:<n>" is one paper in full

// the same question within five minutes is answered from memory (per isolate; 11-23: twelve test conversations at once
// overloaded the library's D1, which production shares), and a D1 "overloaded" is tried once more after a short wait
const PROG_CACHE = new Map(), PROG_TTL = 5 * 6e4;
export async function programme(env, node, a = {}, now = Date.now()) {
  if (env.INTERCONTEXT_NETWORK === "off") {
    if (Object.keys(a).some(key => !["q", "id", "venue", "day", "kind", "topic", "at", "dates"].includes(key))) return { info: "Only public sessions and papers can be queried here." };
    if (!env.PC_NEURIPS) return { info: "No local public programme has been configured." };
    return programmeRun(env, "neurips-2026", a, now, { degraded: false });
  }
  const key = `${node}|${Math.floor(now / PROG_TTL)}|${JSON.stringify(a)}`, hit = PROG_CACHE.get(key);
  if (hit) return hit;
  const status = { degraded: false };
  let r = await programmeRun(env, node, a, now, status);
  if (/^failed: .*overload/i.test(String(r?.info || ""))) { await new Promise((ok) => setTimeout(ok, 400 + Math.random() * 600)); status.degraded = false; r = await programmeRun(env, node, a, now, status); }
  if (r && !status.degraded && !/^failed:/.test(String(r.info || ""))) {
    PROG_CACHE.set(key, r);
    if (PROG_CACHE.size > 300) PROG_CACHE.delete(PROG_CACHE.keys().next().value);
  }
  return r;
}
// who is behind an object, in the network (11-23, the context session, from the three rounds: "is anyone from that grid
// speaking there?", "are the speakers of that session in the network?", "is any author of this paper here?"):
//   {related: "people", id: "<session id>" | "paper:<n>"}: its speakers and organisers (a session: the programme's edges
//     and the people on it and its talks) or its authors (a paper), each with a bot here as {id: handle, kind: "person"}
//   {related: "people", id, handles: [...]}: only those of these handles who are among them
// A name is matched whole to the directory's (dir:full), the way the preset agents name people
async function related(env, db, a) {
  const id = String(a.id || "").trim();
  if (!id) return { info: "related needs an id: a session id or paper:<n>", items: [], found: 0 };
  let names = [], what = "", role = new Map();
  if (/^paper:\d+$/.test(id)) {
    const p = await db.prepare("select id, title from paper where id = ?").bind(id.slice(6)).first();
    if (!p) return { info: `no paper ${id} in the programme`, items: [], found: 0 };
    what = `paper "${cut(p.title, 100)}"`;
    names = ((await db.prepare("select pe.name from authorship au join person pe on pe.id = au.person_id where au.paper_id = ? order by au.pos").bind(p.id).all()).results || []).map((x) => x.name);
    names.forEach((n) => role.set(n.toLowerCase(), "author"));
  } else {
    const s = await db.prepare("select id, title, people from session where id = ?").bind(id).first();
    if (!s) return { info: `no session ${id} in the programme`, items: [], found: 0 };
    what = `session "${cut(s.title, 100)}"`;
    const ed = (await db.prepare("select pe.name, e.rel from edge e join person pe on pe.id = e.src where e.dst = ? and e.rel in ('organizes', 'presents')").bind(id).all()).results || [];
    ed.forEach((x) => { names.push(x.name); role.set(x.name.toLowerCase(), x.rel === "organizes" ? "organiser" : "speaker"); });
    const its = (await db.prepare("select people from session_item where session_id = ?").bind(id).all()).results || [];
    for (const t of [s.people, ...its.map((x) => x.people)]) for (const n of String(t || "").split(/[,;，、]|\band\b/).map((x) => x.replace(/\(.*?\)/g, "").trim()).filter((x) => x.length >= 4)) { names.push(n); if (!role.has(n.toLowerCase())) role.set(n.toLowerCase(), "speaker"); }
  }
  // The names and handles are read from the plain directory (dir), not the one that also carries every bot's vectors
  // (dir:full; 11-25, testing's graph run on the full directory: 5,202 bots made dir:full 10 MB, the read gave nothing
  // here, and that was answered as "nobody … has a bot in the network" for sessions whose organisers are members). A
  // directory that could not be read is said as that, never as nobody.
  let dir = await env.RL?.get("dir", "json").catch(() => null);
  if (!Array.isArray(dir) || !dir.length) dir = await readDirectorySnapshot(env).catch(() => null);
  if (!Array.isArray(dir) || !dir.length) return { info: `failed: the network's directory could not be read just now, so who of the ${names.length} people behind the ${what} is in the network is not known. Say that it could not be checked right now; never that nobody is in the network.`, items: [], found: 0 };
  // role: only the organisers, the speakers or the authors, when they ask about one of them
  const asked = { organiser: "organiser", organizer: "organiser", organisers: "organiser", organizers: "organiser", speaker: "speaker", speakers: "speaker", presenter: "speaker", author: "author", authors: "author" }[String(a.role || "").toLowerCase().trim()] || "";
  const want = Array.isArray(a.handles) && a.handles.length ? new Set(a.handles.map((h) => String(h).replace(/^@/, "").toLowerCase())) : null;
  const low = new Set(names.map((n) => n.toLowerCase()));
  const hits = dir.filter((e) => e?.handle && low.has(String(e.name || "").toLowerCase().trim()) && (!want || want.has(e.handle)));
  const inNet = want ? dir.filter((e) => e?.handle && low.has(String(e.name || "").toLowerCase().trim())).length : 0;
  const every = hits.map((e) => ({ id: e.handle, kind: "person", title: e.name, attrs: { role: role.get(String(e.name).toLowerCase().trim()) || "", of: id } }));
  const items = asked ? every.filter((x) => x.attrs.role === asked) : every, others = asked ? every.filter((x) => x.attrs.role !== asked) : [];
  const line = (x) => `- ${x.title} (@${x.id}), ${x.attrs.role}`, n = (r) => [...role.values()].filter((v) => v === r).length;
  // (the others in the network in another role are given beside them, so the answer keeps the two apart)
  const beside = others.length ? `\nIn the network in another role there (not what was asked; name them only as that role):\n${others.map(line).join("\n")}` : "";
  const info = items.length ? `In the network, of the ${asked ? `${n(asked)} ${asked}s` : "people"} behind the ${what}${want ? " (among those asked about)" : ""}; say each one's role:\n${items.map(line).join("\n")}${beside}`
    // (asked about certain people and none of them is behind it: that says nothing of the others. 11-25, the multi-hop
    // run: "none of the people you opened has a role there" was followed by "and none of its 87 people is in the
    // network", which is not what was looked at; one of them was)
    : want ? `None of the people asked about (${[...want].slice(0, 8).map((h) => `@${h}`).join(", ")}) is among the ${asked ? `${n(asked)} ${asked}s` : `${names.length} people`} behind the ${what}.${beside}\nThat is all this says: ${inNet} other${inNet === 1 ? "" : "s"} behind it ${inNet === 1 ? "is" : "are"} in the network${inNet ? " (call again without handles to name them)" : ""}; never say that nobody behind it is in the network unless that number is 0.`
    : `Nobody among the ${asked ? `${n(asked)} ${asked}s` : "people"} behind the ${what} has a bot in the network (${names.length} people listed for it).${beside}`;
  return { info, items, found: items.length };
}

// what a programme call found, as objects (11-23, the three-round attribution, B): sessions by their id, papers as
// paper:<n>, talks inside a session as <session id>#<pos>; found counts them (0: the library had nothing for it)
const sessionItem = (s) => ({ id: s.id, kind: String(s.kind || "session").toLowerCase(), title: s.title, attrs: { venue: s.venue || null, start_utc: s.start_utc || null, end_utc: s.end_utc || null, room: s.room || null, people: s.people ? cut(s.people, 200) : null } });
const paperItem = (p, authors = []) => ({ id: `paper:${p.id}`, kind: "paper", title: p.title, attrs: { venue: p.venue || null, start_utc: p.start_utc || null, slot: p.eventtype || null, topic: p.topic || null, authors: authors.slice(0, 12) } });
const foundIn = (info) => /^(no (author|attendee|paper|session|one)\b|nobody\b|failed:)/i.test(String(info || "").trim()) ? 0 : 1;
async function programmeRun(env, node, a, now, status) {
  const db = pcOf(env, node);
  const standalone = env.INTERCONTEXT_NETWORK === "off";
  const configuredDates = NODE_PLUGINS[node]?.library?.officialDates;
  // The same binding can hold an operator's own catalogue. Only the existing official
  // calendar source marker and a corresponding session identify an imported NeurIPS schedule.
  const calendar = standalone && configuredDates && await db.prepare(
    "select 1 as official_schedule from source where id = 'sched' and kind = 'official' and url = ? and exists (select 1 from session where src = 'sched')"
  ).bind("https://neurips.cc/virtual/2026/loc/{sydney,atlanta,paris}/calendar").first().catch(() => null);
  const officialDates = !standalone || calendar?.official_schedule === 1 ? configuredDates : null;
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
    // an @handle is a member placed by the id their bot was built from (person_draft); a plain name is looked up as before
    // (a handle written without its @ is still a handle: 11-25, between ["minkikang", "minhungchen"] was looked up as
    // two names and answered "no co-author relation" for two people with three shared co-authors. A member whose bot
    // has no place in the graph is said as that, never looked up by the handle as if it were a name)
    const graphPid = async (x) => {
      const raw = String(x || "").trim(), at = raw.match(/^@([a-z0-9-]+)$/i)?.[1]?.toLowerCase(), bare = !at && /^[a-z0-9][a-z0-9-]{2,}$/.test(raw) ? raw : "";
      if (!at && !bare) return x;
      const pid = await graphPidOf(env, db, at || bare);
      return pid ? `pid:${pid}` : at ? `nopid:${at}` : x;
    };
    if (Array.isArray(a.between) && a.between.length === 2) { const info = await between(db, await graphPid(a.between[0]), await graphPid(a.between[1])); return { info, items: [], found: foundIn(info) }; }
    if (a.related) return await related(env, db, a);
    if (a.person) { const info = await personInfo(db, a.person, venue); return { info, items: [], found: foundIn(info) }; }
    if (a.jobs) { const info = await jobSeekers(db, a, venue); return { info, items: [], found: foundIn(info) }; }
    if (a.org) { const info = await orgPeople(db, a.org, venue); return { info, items: [], found: foundIn(info) }; }
    if (a.orgs) { const info = await orgsList(db, a.orgs, venue); return { info, items: [], found: foundIn(info) }; }
    // one session in full: what it is, its abstract, who runs it, its inner schedule, its links
    if (/^paper:\d+$/.test(String(a.id || ""))) {
      const p = await db.prepare("select * from paper where id = ?").bind(String(a.id).slice(6)).first();
      if (!p) return { info: `no paper ${a.id} in the programme`, items: [], found: 0 };
      const au = (await db.prepare("select pe.name, coalesce(au.institution, pe.institution) inst, pe.n_papers from authorship au join person pe on pe.id = au.person_id where au.paper_id = ? order by au.pos").bind(p.id).all()).results || [];
      const t = local(p.start_utc, p.venue);
      return { items: [paperItem(p, au.map((x) => x.name))], found: 1, info: [
        `PAPER (${standalone && !officialDates ? "locally configured catalogue" : "official programme, " + srcOf(node)}; times in ${TZ[p.venue]?.[1] || "UTC"}):`,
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
        `PROGRAMME (${standalone && !officialDates ? "locally configured catalogue" : "official, " + srcOf(node)}; times in ${TZ[s.venue]?.[1] || "UTC"}):`,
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
    const out = [standalone && !officialDates ? "PROGRAMME (locally configured catalogue)." : `PROGRAMME (official, ${srcOf(node)}).`];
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

// Someone in the asker's own circle who could introduce them (11-23, the user: "当那个用户想认识谁的时候，如果他的关系里面
// 有那个人的，就是我们这里面的这些合作者呀，mutual 已经是 mutual 的这个，agent 应该要能够回复他，就是他可以考虑让这个人
// 转介绍，这个是个很重要的"). Two kinds of tie, both sides: co-authors on a NeurIPS 2026 paper (the programme graph,
// this year's papers only, never "long-time collaborators") and an open connection in the network (Mutual). A member is
// tied to the graph only through the person_id their bot was built from (person_draft src agents/<handle>.json), never
// by a name lookup, so a namesake is never the one named; no tie, nothing said.
//   referrals(env, node, me, to, connOpen(a, b) -> Promise<bool>) -> { direct: papers together | null, via: [{via, via_handle,
//   mine: "coauthor"|"mutual", theirs: "coauthor"|"mutual", w}] } (up to 3; a via need not be in the network)
export async function referrals(env, node, me, to, connOpen = async () => false) {
  const db = pcOf(env, node), none = { direct: null, via: [] };
  if (!db || !me || !to || me === to) return none;
  const [A, B] = await Promise.all([graphPidOf(env, db, me), graphPidOf(env, db, to)]);
  const co = async (pid) => pid ? ((await db.prepare("select e.dst id, e.w, pe.name from edge e join person pe on pe.id = e.dst where e.src = ? and e.rel = 'coauthor'").bind(pid).all().catch(() => null))?.results || []) : [];
  const [mine, theirs] = await Promise.all([co(A), co(B)]);
  const direct = B ? mine.find((x) => x.id === B) : null;
  if (direct) return { direct: direct.w || 1, via: [] };
  // the members among these co-authors (their bot's handle), to check open connections
  const ids = [...new Set([...mine, ...theirs].map((x) => x.id))];
  const hOf = await graphHandlesOf(env, db, ids);
  const via = [], seen = new Set();
  const add = (x) => { if (via.length < 3 && !seen.has(x.via_handle || x.via)) { seen.add(x.via_handle || x.via); via.push(x); } };
  // co-author of both
  const theirsBy = new Map(theirs.map((x) => [x.id, x]));
  for (const x of mine) if (theirsBy.has(x.id)) add({ via: x.name, via_handle: hOf.get(x.id) || null, mine: "coauthor", theirs: "coauthor", w: Math.min(x.w || 1, theirsBy.get(x.id).w || 1) });
  // their co-author I am connected with; my co-author they are connected with
  await Promise.all([
    ...theirs.filter((x) => hOf.has(x.id) && hOf.get(x.id) !== me).slice(0, 12).map(async (x) => { if (await connOpen(me, hOf.get(x.id)).catch(() => false)) add({ via: x.name, via_handle: hOf.get(x.id), mine: "mutual", theirs: "coauthor", w: x.w || 1 }); }),
    ...mine.filter((x) => hOf.has(x.id) && hOf.get(x.id) !== to).slice(0, 12).map(async (x) => { if (await connOpen(hOf.get(x.id), to).catch(() => false)) add({ via: x.name, via_handle: hOf.get(x.id), mine: "coauthor", theirs: "mutual", w: x.w || 1 }); })
  ]);
  return { direct: null, via };
}
// the line the model reads with the result (the context session's receipts, D, say it)
// (every form opens by saying it is not on their screen and is theirs to hear: 11-25, testing's rerun: the co-author
// form was a bare fact with nothing asking for it to be said, and it was said in 0 of 4; the other in 3 of 4)
const UNSAID = "NOT ON THEIR SCREEN YET, say it in your line after the request's own:";
export function referralLine(r, toName) {
  if (r?.direct) return `${UNSAID} the asker already co-wrote ${r.direct} NeurIPS 2026 paper${r.direct > 1 ? "s" : ""} with ${toName}, so the two know each other's work and need no introduction (this year's papers only; never "long-time collaborators").`;
  if (!r?.via?.length) return "";
  const tie = (k, who) => k === "coauthor" ? `co-wrote a NeurIPS 2026 paper with ${who}` : `is connected with ${who} in the network`;
  return `${UNSAID} another way in: ${r.via.map((v) => `${v.via}${v.via_handle ? ` (@${v.via_handle})` : ""} ${tie(v.mine, "the asker")} and ${tie(v.theirs, toName)}`).join("; ")}. Say they could ask ${r.via.length > 1 ? "one of them" : "them"} for an introduction (this year's papers only; never "long-time collaborators"); the request can still go as it is.`;
}
