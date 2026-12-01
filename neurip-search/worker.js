import PAGE from "./page.html";
import MCP_DOC from "./mcp.html";
// neurip-search (11-23): ask questions about everyone in the NeurIPS network; the model plans, the database answers.
// Sonnet (Bedrock) gets four tools and must answer only from what they return:
//   sql        read-only SELECT over an allowlist of D1 tables (no e-mail columns, ever), LIMIT forced
//   papers     meaning search over the paper vectors (bge-m3 → Vectorize neurips-2026-papers)
//   people     meaning search over people's dimension vectors (neurips-2026-people-dims)
//   neighbors  graph walk: co-authors / presenters / organisers (edge) or shared intent/interest/skills/tools/taste (dim_edge)
// Modes: "rd" (R&D, Bearer OPS_KEY): public tables + progress_* + the job-portal database ; "public": public tables only.
// R&D also gets jobseeker + cv from the private D1 RD (neurip-search-rd); they live in another database, so a query
// may use them or the public tables, never both. sql returns up to 2,000 rows to the page (CSV), 200 to the model.
// CV files: private R2 CVS, GET /api/cv/<cv_id> with the key; PUT /admin/cv/<cv_id> uploads.
// Bulk pulls (11-23 user: not even with a token I gave out): every page token (OPS_KEY = the shared link, or a viewer token
// from /admin/token) has quotas in RD.usage — questions per hour/day, table rows per answer/day, CVs per day. Uploads and
// token admin need ADMIN_KEY only. E-mail: Internal mode may show it. Phone numbers (cv_phone, from the CVs): manager links, Internal
// mode, the page only (11-26, the user: "把所有cv里的手机抽出来 manager账号可以直接搜出来展示"); never user links, Public mode or MCP.
// Secrets: OPS_KEY, ADMIN_KEY, BEDROCK_KEY. Bindings: PUB, RD (D1), AI, PAPERS, PEOPLE, CVVEC, SESSIONS (Vectorize), CVS (R2).

const MODELS = {   // $ per million tokens (list prices; Haiku's for prompts up to 100K): input, output, cache write (5 min), cache read
  sonnet: { id: "global.anthropic.claude-sonnet-5-5", in: 2, out: 10, cw: 2.5, cr: 0.1 },
  haiku: { id: "global.anthropic.claude-haiku-5-5", in: 0.1, out: 0.5, cw: 0.125, cr: 0.01 },
  deepseek: { via: "bio", id: "deepseek/deepseek-v4.1-flash", in: 0.14, out: 0.42, cw: 0, cr: 0.0042 },
  // native tool calls through bio-proxy's LLM.chatTools, real token counts and cost from OpenRouter
  deepseek_t: { via: "bio", tools: true, id: "deepseek/deepseek-v4.1-flash", in: 0.14, out: 0.42, cw: 0, cr: 0.0042 },
  qwen_x: { via: "bio", tools: true, id: "qwen/qwen3.8-max-0902", reasoning: "xhigh", in: 2, out: 6, cw: 0, cr: 0 },
  qwen4_x: { via: "bio", tools: true, id: "qwen/qwen4-max", reasoning: "xhigh", in: 1.425, out: 4.275, cw: 0, cr: 0 },
  qwen4: { via: "bio", tools: true, id: "qwen/qwen4-max", reasoning: "low", in: 1.425, out: 4.275, cw: 0, cr: 0 },
  deepseek_r: { via: "bio", id: "deepseek/deepseek-v4.1-flash", reasoning: "medium", in: 0.14, out: 0.42, cw: 0, cr: 0.0042 },   // same, reasoning on (its tokens are not counted here)   // evaluation only: OpenRouter through bio-proxy's LLM.chat (text in, text out); tokens estimated from characters
};
const MODEL_DEFAULT = "sonnet";
const PUBLIC_TABLES = ["person", "paper", "authorship", "edge", "person_graph", "dim_node", "dim_edge", "org", "org_alias", "link", "session", "session_item", "sponsor", "possible_same", "paper_fts"];
const RD_COPY = ["person", "paper", "authorship", "session", "session_item", "link", "org", "paper_fts"];   // public tables copied daily into the RD database (syncPublic): joinable with the private ones
const RD_PRIVATE = ["jobseeker", "cv", "js_paper", "contact", "event_person_link"];        // in the RD database, Internal mode only
const RD_EVENTS = ["side_event", "side_event_person", "social"];       // also in the RD database, public page data: both modes
const RD_DB = [...RD_PRIVATE, ...RD_EVENTS, "cv_phone"];
const PUBLIC_ALLOWED = [...PUBLIC_TABLES, ...RD_EVENTS];
// attendee left the public library for the private one on 11-24 (it held e-mail); jobseeker holds the same people and more
const RD_TABLES = [...PUBLIC_TABLES, "progress_author", "progress_cv", "person_draft", ...RD_DB];
const PAGE_ROWS = 2000, MODEL_ROWS = 100, MODEL_LIST_ROWS = 30, MODEL_LIST_ROWS_MANAGER = 200, MODEL_CELL = 240;   // what the model reads of a result: enough to judge and pick, not the whole table
const FORBIDDEN = /\b(insert|update|delete|drop|alter|create|attach|detach|pragma|replace|vacuum|reindex|analyze)\b/i;
const NO_COLUMNS = /\b(email|emails|contact_email|homepage_email)\b/i;   // public mode only
const NO_PHONE = /\b(phone|mobile|tel|telephone|wechat|whatsapp)\b/i;
const LIMITS = { askHour: 30, askDay: 150, rowsDefault: 50, rowsAnswer: 200, rowsDay: 1000, mcpDay: 300, cvDay: 60 };

const SCHEMA = `Tables (SQLite / D1). Ids are strings.
person(id, name, institution, ror_id, venues, n_papers, neurips_url) — every NeurIPS 2026 author (37k). venues like "Sydney" / "Atlanta" / "Paris".
paper(id, title, decision, eventtype, venue, session, room, poster_position, start_utc, end_utc, topic_area, topic, code_url, abstract, arxiv_id, openreview_url, fulltext_url)
authorship(paper_id, person_id, pos, of_n, institution) — paper × author.
edge(src, rel, dst, w, src_kind) — rel: coauthor (person–person, w = shared papers), presents (person→session), organizes (person→session).
person_graph(person_id, n_coauthors, community, community_size, centrality) — co-author graph summary.
dim_node(id, kind, dims, src) — people with dimension data; kind author|cv.
dim_edge(src, dim, dst, w, via) — two people close on a dimension: dim in intent|interest|skills|tools|taste; w similarity 0–1.
org(ror_id, name, types, country) and org_alias — institutions (ROR); country = ISO code.
link(person_id, kind, url, verification, status) — public links people posted (homepage, scholar, github, x, linkedin…).
session(id, venue, kind, title, start_utc, end_utc, room, people, abstract, url) and session_item — the official programme.
paper_fts(paper_id, title, abstract, topic, authors) — full-text index (FTS5) of the papers: for words in titles / abstracts use it instead of LIKE, e.g. SELECT p.id, p.title FROM paper_fts JOIN paper p ON p.id = paper_fts.paper_id WHERE paper_fts MATCH '"speculative decoding" OR (kv AND cache)' ORDER BY bm25(paper_fts). Write the table name itself before MATCH (no alias).
sponsor(…) — official sponsors.
possible_same(…) — likely duplicate author ids (flagged, not merged).
Side events — a SEPARATE database (side_event, side_event_person). Of the tables above only person, paper, authorship, session, session_item, link, org and paper_fts exist there too (a daily copy), so those can be joined with side_event* in one query; anything else needs a second query:
side_event(slug, name, start_utc, end_utc, tz, venue_city, city, place, calendar, guest_count, approval, paid, availability, hosts, featured, start_local, about, url, kind, access) — 121 NeurIPS 2026 side events (parties, dinners, meetups, workshops) from public Luma pages and the QRS socials list. venue_city Sydney|Atlanta|Paris (NULL = online / list pages); calendar / hosts = organising company or community; guest_count = registered guests shown on the page; kind like sponsor|community|…; access like invite|signup. featured = names of the featured guests / speakers (already joined, no second query needed); start_local = start in the venue city's local time 'YYYY-MM-DD HH:MM' (use it for display and for date filters). An events list is ONE query on side_event: name AS event, start_local, place, hosts, featured, guest_count, access, url.
side_event_person(slug, person_key, role, name, bio, website, linkedin, x, luma) — people shown on those pages: role host | featured (speakers / featured guests). Full guest lists are not public: for ordinary guests only side_event.guest_count exists. To link to authors, take names here and look them up in person by name in a second query.
social(person_id, name, platform, handle, url, followers, org, venue, account_check, how, relation, source) — public follower counts (same database as side_event*; person is copied there, so join social.person_id = person.id in one query). platform X | GitHub | Xiaohongshu | Substack (subscribers). source 'author sheet' = a NeurIPS 2026 author's own account (person_id set; account_check confirmed = the account's bio or their own page names them, likely = name and field agree, unconfirmed = doubtful, may be someone else with the same name — say so when you list one); source KOL / Xiaohongshu / Substack = accounts around NeurIPS 2026 with relation (organiser, event host/guest, author, attending, commentary…; person_id NULL). Counts were read in mid-November 2026 and are not live. For "who has the most followers", order by followers and keep platforms apart (X followers ≠ Xiaohongshu fans); there is no likes or engagement data.
side_event holds the side events (the library's older event table is retired). In Internal mode side_event* share the database with jobseeker / cv / js_paper, so those can be joined (e.g. by name).`;
const SCHEMA_RD = `
R&D-only tables:
progress_author(author_id, name, institution, venue, papers, paper_on_arxiv_read, email_found, email_source, openreview_paper_done, openreview_profile, homepage_linked, homepage_read, homepage_email, own_social, portal_cv, next_step) — processing status per author.
progress_cv(cv_file_id, name, author_id, text, extracted, prebuilt_handle, relay) — job-portal CV processing status.
person_draft(person_id, facets, built_at, src) — drafted profiles (facets JSON).
Job seekers — a SEPARATE database (jobseeker, cv, js_paper, contact, event_person_link, side_event*). person, paper, authorship, session, session_item, link, org and paper_fts are copied into it every day, so join those directly in one query (jobseeker.author_id / cv.author_id = person.id = authorship.person_id). The other tables (edge, person_graph, dim_*, attendee, progress_*, person_draft…) cannot be in the same query as the job-seeker tables: use a second query with IN (...).
jobseeker(id, name, institution, country, venue, student, presenting, has_cv, cv_id, author_id, email) — the complete NeurIPS 2026 job-portal list (7,114 people, all looking for jobs). country = ISO 3166 two-letter code (CN, US, GB, KR, HK, TW… — never a full name like 'China'); venue Sydney|Paris|Atlanta|Virtual; student/presenting/has_cv "Yes"/"No"; author_id links to person.id when they are a NeurIPS author.
cv(cv_id, jobseeker_id, author_id, name, headline, current_role, current_org, location, graduation_expected, research_areas, skills, languages, awards, education, experience, publications, seeking, summary, file_ext) — fields extracted from 4,681 uploaded CVs. research_areas/skills/languages/awards are "; "-joined text; education/experience/publications/seeking are JSON arrays as text (LIKE, or json_each(c.education) + json_extract). Always include cv_id when listing people from cv, so the page can offer the CV download.
js_paper(author_id, paper_id, title, decision, eventtype, venue, session, start_utc, pos, of_n) — the NeurIPS 2026 papers of job seekers who are authors (copy of authorship × paper, same database as jobseeker/cv: join on author_id). decision like "Accept (oral)" / "Accept (spotlight)" / "Accept (poster)" — match with LIKE, case varies.
contact(name, name_key, email, emails, sources, same_name) — e-mail addresses of 14k NeurIPS people (job portal, CVs, paper PDFs, homepages). name_key = lower(trim(name)); it is keyed by name only, with no person id, and same_name = 1 only means one row in contact, not one person (many authors share a name), so a name join hands people someone else's address. Never join contact to a list of people: the page adds an email column to people tables by itself, only where the name can be one person. For job seekers use jobseeker.email. Read contact only for one named person the user asks about, and say the address is matched by name and may be someone else's.
event_person_link(slug, person_key, name, author_id, cv_id, jobseeker_id, matched_by, evidence) — side-event hosts / featured guests who are certainly a NeurIPS author (author_id = person.id) and/or a job seeker with a CV: the same LinkedIn / X / GitHub / personal site on both sides (matched_by says which). Join side_event_person on (slug, person_key). This is the only way to say an event person IS an author or job seeker — never by name alone; if someone isn't here, say no certain match.`;

const PHONE_NOTE = `

PHONE NUMBERS (this viewer is a manager: allowed, overriding "never phone numbers" above): cv_phone(cv_id, jobseeker_id, phone, e164, country_code, region, cc_from, raw) — every phone number written in a job seeker's own CV, complete with country code (phone = international form "+86 183 9612 5015", e164 = "+8618396125015"; cc_from written | mainland mobile | seeker country says where the country code came from). Same database as cv / jobseeker, join on cv_id. Only job seekers who uploaded a CV can have one (4,702 of the 7,126 on the list; about half of the CVs give a number).
- Lists of people: do NOT filter or narrow by having a phone, and do not join cv_phone for a list — every person stays in the list and the phone column is filled for them (empty when their CV gives none). "带手机号", "给我手机号", "with phone numbers" mean SHOW the phone column for everyone in the list — they are not a filter (11-27, the user: "找人就是有这个字段，没有的为空"). Filter by phone only on an explicit "only those who have a phone" / "只要有手机号的". So for a hiring list, run the usual cvs / sql list without any cv_phone condition.
- Use cv_phone for counts (COUNT(DISTINCT cv_id)), a person's numbers, or a lookup by number (e164 LIKE '%…%' on digits). Only numbers from tool results; never guess one.`;
const SYSTEM = (mode) => `You answer questions about the people in the NeurIPS 2026 network (authors, attendees, sessions, events) for the team that runs it.
Work like an analyst: decide what to look up, call tools, then answer. Rules:
- Every number, name and claim in the answer must come from a tool result in this conversation. If the data doesn't hold it, say so.
- Use sql for counts, filters, rankings and joins; use papers / people / sessions for meaning ("who works on X", "which sessions are about Y"); use neighbors to walk the graph. Combine them (e.g. papers → authorship → person).
${mode === "rd" ? "- Job seekers by what they do (research area, skills, topic, kind of role): use cvs — semantic + keyword search over all 4,681 CVs, best match first. Put structured conditions (country, venue, student, graduation year, organisation) in its `where`, give the exact technical terms as `keywords`, mark it table: true. One cvs call is normally the whole lookup: do not re-run it as SQL with LIKE lists, and do not run an extra count for it. Its n is the number of ranked matches (not an exact population): say \"about n\". Use sql on cv / jobseeker only for purely structural lists and exact counts. cvs is only for finding job seekers / candidates (the user is hiring). Questions about companies, teams, team leads, authors or who works on X in general are about NeurIPS authors, not job seekers: papers / paper_fts → authorship → person → org (org.types tells companies from universities).\n" : ""}- Words in paper titles / abstracts: paper_fts MATCH, not LIKE.
- SQL: SQLite, one SELECT (or WITH … SELECT), no semicolons. Use LIKE with % for text; venues and topics are free text.
- When the user wants people (a list, "who", "find"), the final sql returns all matching rows (no LIMIT, so n is the true total, up to 2,000) with useful columns (name, institution, role, ids), ORDER BY what makes the best matches come first for this question (e.g. stronger papers, closer role, has a CV). The page table shows the first \`show\` rows: 50 by default; set show up to 200 only when the user explicitly asks for more or for all. If n is larger than what the table shows, say the total and suggest 2–3 concrete conditions from the data that would narrow it (city, research area, degree / graduation year, company, oral / spotlight…) — the user can ask again with them. Never offer further pages or batches ("the next 200", "I can fetch the rest"): the way to other people is a narrower question. For counts and rankings, aggregate as usual.
${mode === "rd" ? "- E-mail addresses may be shown (jobseeker.email, contact.email) when the user wants contact details; never phone numbers." : "- Never ask for or print e-mail addresses or phone numbers; e-mail columns are blocked."}
- Answer in the user's language, short, the finding first. When a list query gives the page its table (more than ~8 rows), do NOT write the rows again: no per-person or per-row list and no markdown table — the table under the answer is the list, and writing it twice wastes the reader's time. Whenever a table of more than ~8 rows is shown, the whole answer is at most 6 short lines (about 150 words), whatever the question — including \"which ones are suitable\" questions: your judgement goes into which rows the table query selects and how it orders them, not into prose about each row. For an events or sessions list that means: how many, which kinds, which days, the two or three biggest — never a line or bullet per event. This holds for events and sessions as much as for people: even when the user says \"list them\", the table is that list (select the columns they asked for into it). Write the total and a brief distribution in 3–6 short lines, from \`facets\` (counts over all rows) and the rows you saw: e.g. by country / city, organisation, degree or graduation year, research area. Then, if n is larger than what is shown, the narrowing suggestions. Do not name or single out individual people in such an answer (no "best matches", no examples) unless the user asks for a pick or recommendation — then at most 3. Small results (up to ~8 rows), single facts, counts and rankings: answer them directly. Never write ids (person id, cv_id, author_id, paper id, slugs) in the answer text: readers don't use them; the page links each person's CV by name.
- Links: when you name an event in the text, write it as a markdown link [name](side_event.url), and when you name people whose LinkedIn / X / website are in the results (side_event_person, link), link them too. Only URLs that came from tool results; never invent one. Select url columns in the table query.
- Column names in the table query: alias an event's name AS event and a person's name AS name (or person), so the page labels them right; role values host / featured mean 主办 / 嘉宾.
- Recall for recruiting and outreach: people we can reach come first. The page ranks the table by itself — email + CV file first, then email, then CV, then the rest. Set contactable_only: true on the table query when the user wants people to contact, hire or meet, so no one we cannot reach is handed over; leave it off for event hosts / guests (their emails are mostly unknown), counts, company rankings, or when the user asks for everyone.
- Mark the query that is the list the user asked for with table: true (the page shows its rows as the table; other queries reach the page only as names).
- Job title / role matters to the readers (HR and sales): when listing people, select title-like columns where they exist (cv.current_role, cv.headline, side_event_person.bio) and show them. Keep id columns in the SQL (cv_id especially: the page uses it for the CV download) but don't talk about them.
${SCHEMA}${mode === "rd" ? SCHEMA_RD : ""}`;

const TOOLS = [
  { name: "sql", description: "Run one read-only SQLite SELECT on the NeurIPS tables. You get up to 200 rows and the total n (up to 2,000); the user sees all rows.", input_schema: { type: "object", properties: { query: { type: "string" }, show: { type: "integer", description: "rows of this result shown to the user as a table: 50 by default, up to 200 only when the user explicitly asks for more / all" }, table: { type: "boolean", description: "true on the one query whose rows are the list the user asked for (shown as the table under the answer); without it the last query is the table" }, contactable_only: { type: "boolean", description: "Internal mode, on the table query: true when the user wants people to contact / hire / meet — people with no email are left out. Leave off for event hosts / guests, counts, company rankings, or when the user asks for everyone." } }, required: ["query"] } },
  { name: "papers", description: "Find papers by meaning (title+topic+abstract embeddings). Returns paper ids, titles, venue, score.", input_schema: { type: "object", properties: { text: { type: "string" }, k: { type: "integer", description: "1-50, default 20" }, venue: { type: "string", description: "optional exact venue filter" } }, required: ["text"] } },
  { name: "people", description: "Find people by meaning of their intent/interest/skills/tools (dimension embeddings). Returns ids and scores; join person/dim_node for names.", input_schema: { type: "object", properties: { text: { type: "string" }, k: { type: "integer" } }, required: ["text"] } },
  { name: "cvs", description: "Job seekers by what they do: semantic + keyword search over all 4,681 CVs (headline, role, research areas, skills, summary, publications, experience), ranked best match first. Returns name, current_role, current_org, institution, country, venue, student, graduation_expected, research_areas, headline, neurips_papers, email, cv_id. You see the first rows, n and facets; the page shows the table.", input_schema: { type: "object", properties: { text: { type: "string", description: "what the person should be working on / able to do, in plain words (any language)" }, keywords: { type: "array", items: { type: "string" }, description: "optional exact terms or phrases that count as a hit when they appear in the CV (e.g. vLLM, speculative decoding, KV cache); English terms as written in CVs" }, where: { type: "string", description: "optional SQL condition on j (jobseeker) and c (cv) columns, e.g. j.venue = 'Sydney' AND j.student = 'Yes' AND c.graduation_expected LIKE '%2027%'. No subqueries." }, show: { type: "integer" }, table: { type: "boolean" }, contactable_only: { type: "boolean" } }, required: ["text"] } },
  { name: "sessions", description: "Official programme sessions by meaning (title, abstract and the items inside). Returns id, venue, kind, title, start_utc, end_utc, room, people, url, score.", input_schema: { type: "object", properties: { text: { type: "string" }, k: { type: "integer", description: "1-30, default 12" }, venue: { type: "string", description: "optional: Sydney | Atlanta | Paris" } }, required: ["text"] } },
  { name: "neighbors", description: "Graph neighbours of a person id: rel = coauthor | presents | organizes (edge) or intent | interest | skills | tools | taste (dim_edge). Strongest first, with names.", input_schema: { type: "object", properties: { id: { type: "string" }, rel: { type: "string" }, limit: { type: "integer" } }, required: ["id", "rel"] } },
];

// store-only ZIP (no compression: CVs are PDFs already) — one download for a few selected CVs
const toolsFor = (mode) => (mode === "rd" ? TOOLS : TOOLS.filter((t) => t.name !== "cvs"));
const LIST_TOOLS = ["sql", "cvs"];   // tools whose rows can be the table under the answer
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + n;
  }
  const csize = central.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)]);
}
const cvName = (name, id, ext) => (String(name || "cv").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().replace(/\s+/g, "_").slice(0, 60) || "cv") + "-" + id + ext;
const MAX_CV_ZIP = 10, MAX_CV_ZIP_MANAGER = 30;   // CVs per zip: user / manager link

const json = (o, status = 200) => new Response(JSON.stringify(o, null, 1), { status, headers: { "content-type": "application/json; charset=utf-8" } });

const day = () => new Date().toISOString().slice(0, 10), hour = () => new Date().toISOString().slice(0, 13);
const b64url = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
// who is calling a page endpoint: the shared link (OPS_KEY) or a viewer token; both are metered the same way
async function viewer(req, env, tok) {
  const m = tok ? [tok, tok] : (req.headers.get("authorization") || "").match(/^Bearer (\S{16,200})$/); if (!m) return null;
  const h = await sha(m[1]);
  if (env.OPS_KEY && m[1] === env.OPS_KEY) return { h, label: "main link", tier: "user" };
  const r = await env.RD.prepare("SELECT label, tier FROM viewer WHERE token_hash = ? AND revoked = 0").bind(h).first();
  return r ? { h, label: r.label, tier: r.tier === "manager" ? "manager" : "user" } : null;
}
// add n to a counter unless that passes cap; false = over the limit (nothing added)
// managers (tier "manager", 11-24 user: 无限量) are counted but never capped
const capOf = (who, cap) => (who && who.tier === "manager" ? 1e12 : cap);
async function take(env, h, bucket, col, n, cap) {
  await env.RD.prepare("INSERT OR IGNORE INTO usage (token_hash, bucket) VALUES (?, ?)").bind(h, bucket).run();
  const r = await env.RD.prepare(`UPDATE usage SET ${col} = ${col} + ? WHERE token_hash = ? AND bucket = ? AND ${col} + ? <= ? RETURNING ${col}`).bind(n, h, bucket, n, cap).first();
  return !!r;
}
// table rows that reach the page: ≤ rowsAnswer per answer in total (the table the page shows first; other steps keep
// only name + cv_id for the CV icons, from what is left), and within what is left of the token's rowsDay
// daily quotas count distinct things (11-24 user: 多次拉取可以去重): a person / row this link already got today, or a CV it
// already downloaded today, is free the second time. Keys live in RD.seen (token, day, key); old days are swept.
const rowKey = (r) => {
  if (!r || typeof r !== "object") return "x:" + String(r).slice(0, 200);
  if (r.cv_id) return "cv:" + r.cv_id;
  if (r.email) return "em:" + String(r.email).toLowerCase();
  for (const k of ["person_id", "author_id", "jobseeker_id", "id"]) if (r[k]) return k + ":" + r[k];
  const nm = r.name || r.person;
  if (nm) return "n:" + String(nm).toLowerCase() + "|" + String(r.institution || r.current_org || r.org || r.event || "").toLowerCase().slice(0, 80);
  return "r:" + JSON.stringify(r).slice(0, 300);
};
async function seenSet(env, h, keys) {
  const out = new Set(), d = day();
  for (let i = 0; i < keys.length; i += 90) {
    const part = keys.slice(i, i + 90);
    const r = await env.RD.prepare(`SELECT k FROM seen WHERE token_hash = ? AND day = ? AND k IN (${part.map(() => "?").join(",")})`).bind(h, d, ...part).all();
    for (const x of r.results || []) out.add(x.k);
  }
  return out;
}
async function markSeen(env, h, keys) {
  const d = day(), stmts = [];
  for (let i = 0; i < keys.length; i += 30) {
    const part = keys.slice(i, i + 30);
    stmts.push(env.RD.prepare(`INSERT OR IGNORE INTO seen (token_hash, day, k) VALUES ${part.map(() => "(?, ?, ?)").join(",")}`).bind(...part.flatMap((k) => [h, d, k])));
  }
  if (Math.random() < 0.02) stmts.push(env.RD.prepare("DELETE FROM seen WHERE day < ?").bind(new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10)));
  if (stmts.length) await env.RD.batch(stmts);
}
// let rows through: per-list display caps, and for user links at most `left` people not seen today. Returns what it admitted.
async function admit(env, who, lists, left) {
  const mgr = who.tier === "manager";
  const seen = mgr ? new Set() : await seenSet(env, who.h, [...new Set(lists.flatMap((l) => l.rows.map(rowKey)))]);
  const fresh = new Set(); let cutDay = false, cutShow = false, sent = 0;
  for (const l of lists) {
    const keep = [];
    for (const r of l.rows) {
      if (keep.length >= l.cap || sent >= l.total) { cutShow = true; break; }
      const k = rowKey(r);
      if (!mgr && !seen.has(k) && !fresh.has(k)) { if (fresh.size >= left) { cutDay = true; continue; } fresh.add(k); }
      keep.push(r); sent++;
    }
    l.set(keep);
  }
  if (fresh.size) { await take(env, who.h, day(), "rows", fresh.size, 1e12); await markSeen(env, who.h, [...fresh]); }
  else if (mgr && sent) await take(env, who.h, day(), "rows", sent, 1e12);
  return { cutDay, cutShow, fresh: fresh.size };
}
async function dayRowsLeft(env, who) {
  if (who.tier === "manager") return Infinity;
  const u = await env.RD.prepare("SELECT rows FROM usage WHERE token_hash = ? AND bucket = ?").bind(who.h, day()).first();
  return Math.max(0, LIMITS.rowsDay - ((u && u.rows) || 0));
}
// table rows that reach the page: the shown list first (its `show` cap for user links), other steps only as name + cv_id,
// ≤ rowsAnswer rows per answer in total; new people within what is left of the day
async function meter(env, who, out) {
  const steps = out.steps || [], mgr = who.tier === "manager";
  const main = pickMain(steps);
  if (main) main.main = true;
  const order = [main, ...steps.filter((x) => x !== main)].filter((s) => s && s.rows);
  for (const s of order) if (s !== main) s.rows = s.rows.filter((r) => r && r.cv_id).map((r) => ({ name: r.name || r.person, cv_id: r.cv_id }));
  const total = mgr ? PAGE_ROWS : LIMITS.rowsAnswer;
  const r = await admit(env, who, order.map((s) => ({ rows: s.rows, cap: s === main && !mgr ? s.show || LIMITS.rowsDefault : Infinity, total, set: (x) => (s.rows = x) })), await dayRowsLeft(env, who));
  if (main && r.cutDay) out.limit = who.en ? `Today's limit of new results is reached (${LIMITS.rowsDay} rows, each person counted once); people already seen today still show.` : `今天的新结果已达上限（${LIMITS.rowsDay} 行，同一个人只算一次），今天看过的人照常显示。`;
  else if (main && main.n > main.rows.length) out.limit = who.en ? `${main.n >= 2000 ? "2000+" : main.n} results; the table shows the first ${main.rows.length}.` : `共 ${main.n >= 2000 ? "2000+" : main.n} 条，表格显示前 ${main.rows.length} 条。`;
  return out;
}

// the list the page shows: the query the model marked table: true, else the last sql with rows
function pickMain(steps) {
  const sqls = (steps || []).filter((s) => LIST_TOOLS.includes(s.tool) && s.rows && s.rows.length);
  return sqls.filter((s) => s.table).pop() || sqls.pop() || null;
}
// Internal mode, before the table is trimmed (11-24 user: 召回优先联系字段，cv 附件完整的优先；不要给联系不上的人):
// fill emails from contact by name (unique names only) where the row has none, drop people without one when the
// model set contactable_only on that query, then rank: email + CV file, email, CV file, the rest (stable otherwise).
// Events lists are left alone; event guests mostly have no email, so the model leaves contactable_only off for them.
// Unique means one person (11-30): contact.same_name counts contact's own rows, and 639 names there belong to more than
// one author, so a namesake was given someone else's address. A name is filled only when exactly one person carries it
// in person and jobseeker together (a job seeker linked to that author by author_id is the same person); a name found
// in neither is not filled either. contact has no person id yet, so this is the guard until it does.
export async function addEmail(env, out) {
  const main = pickMain(out.steps); if (!main) return;
  const rows = main.rows, k = ["person", "name"].find((c) => rows.some((r) => r[c]));
  if (!k || rows.some((r) => "guest_count" in r || "calendar" in r)) return;   // no people, or an events list
  const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
  const keys = [...new Set(rows.filter((r) => !r.email).map((r) => norm(r[k])).filter(Boolean))];
  const found = new Map();
  for (let i = 0; i < keys.length; i += 90) {
    const part = keys.slice(i, i + 90);
    const r = await env.RD.prepare(`SELECT name_key, email FROM contact WHERE same_name = 1 AND name_key IN (${part.map(() => "?").join(",")})`).bind(...part).all();
    for (const x of r.results || []) found.set(x.name_key, x.email);
  }
  const one = await onePerson(env, rows.filter((r) => !r.email).map((r) => r[k]), norm);
  for (const n of [...found.keys()]) if (!one.has(n)) found.delete(n);
  const taken = await seekersOf(env, [...found.values()], norm);
  for (const [n, e] of found) if ([...(taken.get(String(e).toLowerCase()) || [])].some((m) => m !== n)) found.delete(n);
  for (const r of rows) if (!r.email) r.email = found.get(norm(r[k])) || "";
  let list = rows;
  if (main.input && main.input.contactable_only) {
    list = rows.filter((r) => r.email);
    out.dropped = rows.length - list.length;
    if (main.n < PAGE_ROWS) main.n = list.length;
  }
  const rank = (r) => (r.email ? 0 : 2) + (r.cv_id ? 0 : 1);
  main.rows = list.map((r, i) => [rank(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

// the names, as norm() gives them, that exactly one person carries: authors (person) and job seekers, a job seeker with
// the author_id of one of those authors counted as that author. Exact names are looked up (D1's lower() is ASCII only).
export async function onePerson(env, names, norm) {
  const raw = [...new Set(names.map((n) => String(n || "")).filter(Boolean))], who = new Map();
  const add = (name, id) => { const n = norm(name); if (!who.has(n)) who.set(n, new Set()); who.get(n).add(id); };
  for (let i = 0; i < raw.length; i += 90) {
    const part = raw.slice(i, i + 90), q = part.map(() => "?").join(",");
    const [au, js] = await Promise.all([
      env.RD.prepare(`SELECT id, name FROM person WHERE name IN (${q})`).bind(...part).all(),
      env.RD.prepare(`SELECT id, name, author_id FROM jobseeker WHERE name IN (${q})`).bind(...part).all(),
    ]);
    for (const x of au.results || []) add(x.name, `a:${x.id}`);
    for (const x of js.results || []) add(x.name, x.author_id ? `a:${x.author_id}` : `j:${x.id}`);
  }
  return new Set([...who].filter(([, ids]) => ids.size === 1).map(([n]) => n));
}

// address -> the names (norm()) of the job seekers who gave it on the portal. A contact row can join two people's
// addresses (a shared one, a PDF matched to the wrong author: 9 rows put two job seekers together, 11-28), so an address
// a job seeker of another name gave is not handed to this name (11-30). jobseeker.email is lower-case; one pass.
export async function seekersOf(env, emails, norm) {
  const list = [...new Set(emails.map((e) => String(e || "").toLowerCase()).filter(Boolean))], by = new Map();
  if (!list.length) return by;
  const r = await env.RD.prepare("SELECT name, email FROM jobseeker WHERE email IN (SELECT value FROM json_each(?))").bind(JSON.stringify(list)).all();
  for (const x of r.results || []) { const e = String(x.email).toLowerCase(); if (!by.has(e)) by.set(e, new Set()); by.get(e).add(norm(x.name)); }
  return by;
}

// manager links: rows with a cv_id get every phone number written in that CV (11-26: all of them, with country code; a person
// without one keeps an empty field, the list is never narrowed). The page shows the international form, MCP the standard E.164.
async function fillPhone(env, rows, col = "phone") {
  const ids = [...new Set(rows.map((r) => r && r.cv_id).filter(Boolean).map(String))];
  if (!ids.length || rows.some((r) => r && "phone" in r)) return;
  const got = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const r = await env.RD.prepare(`SELECT cv_id, group_concat(${col === "e164" ? "e164" : "phone"}, ' / ') v FROM cv_phone WHERE cv_id IN (${part.map(() => "?").join(",")}) GROUP BY cv_id`).bind(...part).all();
    for (const x of r.results || []) got.set(x.cv_id, x.v);
  }
  for (const r of rows) if (r && r.cv_id) r.phone = got.get(String(r.cv_id)) || "";
}
async function addPhone(env, out) {
  const main = pickMain(out.steps); if (main && main.rows.length) await fillPhone(env, main.rows);
}

const MCP_TOOLS = [
  { name: "schema", description: "Describe every table you can query (columns, meaning, joins) and the rules. Call this first.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: {} } },
  { name: "sql", description: "Run one read-only SQLite SELECT (or WITH … SELECT). Tables live in two databases: the private ones (jobseeker, cv, js_paper, contact, event_person_link, side_event, side_event_person, social) and the public library (person, paper, authorship, …); one query uses one side only — combine in two steps with IN (...). Returns { n, rows } (rows capped per call; n is the total up to 2,000).", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  { name: "search_papers", description: "Papers by meaning (title + topic + abstract embeddings). Returns id, title, venue, eventtype, topic, score.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { text: { type: "string" }, k: { type: "integer", description: "1–50, default 20" }, venue: { type: "string", description: "optional exact venue: Sydney | Atlanta | Paris" } }, required: ["text"] } },
  { name: "search_people", description: "People by meaning of their intent / interest / skills / tools. Returns person ids + score; join person for names.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { text: { type: "string" }, k: { type: "integer" } }, required: ["text"] } },
  { name: "search_cvs", description: "Job seekers by what they do: semantic + keyword search over all CVs, best match first. Returns name, current_role, current_org, institution, country, venue, student, graduation_expected, research_areas, headline, neurips_papers, email, cv_id. Prefer this to LIKE over cv.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { text: { type: "string", description: "what the person works on / can do" }, keywords: { type: "array", items: { type: "string" }, description: "optional exact terms that count as a hit (vLLM, speculative decoding…)" }, where: { type: "string", description: "optional SQL condition on j (jobseeker) / c (cv) columns, e.g. j.venue = 'Sydney' AND j.student = 'Yes'; no subqueries" } }, required: ["text"] } },
  { name: "search_sessions", description: "Official programme sessions by meaning. Returns id, venue, kind, title, start_utc, end_utc, room, people, url, score.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { text: { type: "string" }, k: { type: "integer", description: "1–30, default 12" }, venue: { type: "string", description: "optional: Sydney | Atlanta | Paris" } }, required: ["text"] } },
  { name: "neighbors", description: "Graph neighbours of a person id. rel = coauthor | presents | organizes, or intent | interest | skills | tools | taste (similar people). Strongest first.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { id: { type: "string" }, rel: { type: "string" }, limit: { type: "integer" } }, required: ["id", "rel"] } },
  { name: "cv_url", description: "Download address of one job seeker's CV file (cv_id from the cv / jobseeker tables). GET it as is; each download counts toward the link's daily CV quota.", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { cv_id: { type: "string" } }, required: ["cv_id"] } },
];
const MCP_NOTE = `a network search — MCP (data only). You do the reasoning; this server runs read-only queries.
Rules: SQLite dialect; LIMIT is forced; e-mail is available (jobseeker.email, contact.email); contact is matched by name only and same_name = 1 is not one person, so never join it to a list of people or present its address as certain; there are no phone numbers.
An event host/guest is an author or job seeker only via event_person_link (same account on both sides) — never by name alone.
CV data is for this network's own recruiting/BD work: don't publish it or pass it to third parties.`;
async function mcp(req, env, who, base) {
  let msg; try { msg = await req.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, 400); }
  const one = async (m) => {
    if (!m || m.id === undefined || m.id === null) return null;   // notification
    const ok = (result) => ({ jsonrpc: "2.0", id: m.id, result }), err = (code, message) => ({ jsonrpc: "2.0", id: m.id, error: { code, message } });
    if (m.method === "initialize") return ok({ protocolVersion: (m.params && m.params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "a-network-search", version: "1.0.0" }, instructions: MCP_NOTE });
    if (m.method === "ping") return ok({});
    if (m.method === "tools/list") return ok({ tools: MCP_TOOLS });
    if (m.method !== "tools/call") return err(-32601, "method not found");
    const name = m.params && m.params.name, a = (m.params && m.params.arguments) || {};
    const text = (o, isError = false) => ok({ content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }], ...(isError ? { isError: true } : {}) });
    if (!(await take(env, who.h, day(), "calls", 1, capOf(who, LIMITS.mcpDay)))) return text(`daily MCP call limit reached (${LIMITS.mcpDay}); a manager link has none`, true);
    if (name === "schema") return text(MCP_NOTE + "\n\n" + SCHEMA + SCHEMA_RD + (who.tier === "manager" ? PHONE_NOTE.replace("The page also adds", "Rows with cv_id also get") + "\nThrough MCP, rows with a cv_id carry phone in E.164 (\"+8618396125015\", several joined by \" / \")." : ""));
    if (name === "cv_url") return /^[0-9a-f]{12}$/.test(String(a.cv_id || "")) ? text({ url: base + "/cv/" + a.cv_id }) : text("cv_id: 12 hex characters", true);
    const tool = { sql: "sql", search_papers: "papers", search_people: "people", search_cvs: "cvs", search_sessions: "sessions", neighbors: "neighbors" }[name];
    if (!tool) return err(-32602, "unknown tool " + name);
    const mgr = who.tier === "manager";
    // user links may not pull the library: no folding many rows into one (group_concat & co., recursive CTEs), cells cut at 4,000 chars
    if (!mgr && tool === "sql" && /\b(group_concat|json_group_array|json_group_object|string_agg)\b|\bwith\s+recursive\b/i.test(String(a.query || "")))
      return text("this link can't fold many rows into one value (group_concat, json_group_array, recursive WITH): select the rows themselves; the daily row quota applies", true);
    const res = await runTool(env, "rd", tool, a, mgr);
    if (res.error) return text(res.error, true);
    let rows = res.rows || [];
    if (mgr) await fillPhone(env, rows, "e164");
    if (!mgr) rows = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && v.length > 4000 ? v.slice(0, 4000) + "…" : v])));
    let out = rows;
    const r = await admit(env, who, [{ rows, cap: mgr ? PAGE_ROWS : LIMITS.rowsAnswer, total: Infinity, set: (x) => (out = x) }], await dayRowsLeft(env, who));
    return text({ n: rows.length, rows: out, ...(r.cutDay ? { note: `daily quota of new rows reached (${LIMITS.rowsDay}; rows already returned today stay free)` } : out.length < rows.length ? { note: `first ${out.length} of ${rows.length} rows (per-call cap); narrow the query` } : {}) });
  };
  const batch = Array.isArray(msg), outs = (await Promise.all((batch ? msg : [msg]).map(one))).filter(Boolean);
  if (!outs.length) return new Response(null, { status: 202 });
  return new Response(JSON.stringify(batch ? outs : outs[0]), { headers: { "content-type": "application/json" } });
}

// CVs downloaded again the same day are free; only new ones count toward cvDay
async function chargeCvs(env, who, ids) {
  const keys = ids.map((i) => "dl:" + i), seen = who.tier === "manager" ? new Set() : await seenSet(env, who.h, keys);
  const fresh = keys.filter((k) => !seen.has(k));
  if (fresh.length && !(await take(env, who.h, day(), "cvs", fresh.length, capOf(who, LIMITS.cvDay)))) return false;
  if (fresh.length && who.tier !== "manager") await markSeen(env, who.h, fresh);
  return true;
}
async function serveCv(env, who, id) {
  if (!(await chargeCvs(env, who, [id]))) return json({ error: who.en ? `Today's CV download limit is reached (${LIMITS.cvDay})` : `今天的简历下载已达上限（${LIMITS.cvDay} 份）` }, 429);
  const o = await env.CVS.get(id);
  if (!o) return json({ error: "no file" }, 404);
  const ext = (o.customMetadata && o.customMetadata.ext) || ".pdf";
  const nm = await env.RD.prepare("SELECT name FROM cv WHERE cv_id = ?").bind(id).first().catch(() => null);
  const base = String((nm && nm.name) || "cv").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().replace(/\s+/g, "_").slice(0, 60) || "cv";
  const fname = `${base}-${id}${ext}`;
  return new Response(o.body, { headers: { "content-type": (o.httpMetadata && o.httpMetadata.contentType) || "application/octet-stream", "content-disposition": `attachment; filename="cv-${id}${ext}"; filename*=UTF-8''${encodeURIComponent(fname)}`, "cache-control": "private, no-store" } });
}

function checkSql(q, mode, phone = false) {
  const s = String(q || "").trim().replace(/;+\s*$/, "");
  if (!/^(with|select)\b/i.test(s)) return { error: "only SELECT / WITH … SELECT" };
  if (s.includes(";")) return { error: "one statement only" };
  if (FORBIDDEN.test(s)) return { error: "read-only" };
  if (mode !== "rd" && NO_COLUMNS.test(s)) return { error: "e-mail data is not available" };
  phone = phone && mode === "rd";
  if (!phone && (NO_PHONE.test(s) || /cv_phone/i.test(s))) return { error: "phone data is not available" };
  const allowed = new Set(mode === "rd" ? [...RD_TABLES, ...(phone ? ["cv_phone"] : [])] : PUBLIC_ALLOWED);
  const ctes = new Set([...s.matchAll(/\b(\w+)\s+as\s*\(/gi)].map((m) => m[1].toLowerCase()));
  let priv = false, pub = false; const only = [];
  for (const m of s.matchAll(/\b(?:from|join)\s+([A-Za-z_][\w]*)/gi)) {
    const t = m[1].toLowerCase();
    if (ctes.has(t) || t === "json_each" || t === "json_tree") continue;   // read-only JSON walkers, either database
    if (!allowed.has(t)) return { error: `table ${t} is not available` };
    if (RD_DB.includes(t)) priv = true; else if (RD_COPY.includes(t)) pub = true; else only.push(t);
  }
  // the copied public tables are read from the RD database (11-24: a few heavy queries overloaded the shared public library for
  // everyone reading it); only queries that need a table without a copy go to the public library
  if (priv && only.length) return { error: `${[...new Set(only)].join(", ")} cannot be in the same query as jobseeker / cv / js_paper / contact / side_event*: only person, paper, authorship, session, session_item, link, org and paper_fts can be joined with them. Query the rest in a second step (… WHERE id IN (...))` };
  return { sql: `SELECT * FROM (${s}) LIMIT ${PAGE_ROWS}`, db: priv || !only.length ? "RD" : "PUB" };
}

const CV_FLOOR = 0.8;   // a CV counts as a semantic match when its score is within this share of the best one
async function embed(env, text) {
  const r = await env.AI.run("@cf/baai/bge-m3", { text: [String(text).slice(0, 2000)] });
  return r.data[0];
}

async function runTool(env, mode, name, input, phone = false) {
  try {
    if (name === "sql") {
      const c = checkSql(input.query, mode, phone);
      if (c.error) return { error: c.error };
      const rows = (await env[c.db].prepare(c.sql).all()).results;
      return { rows, n: rows.length };
    }
    if (name === "papers") {
      const k = Math.min(Math.max(Number(input.k) || 20, 1), 50);
      const q = await env.PAPERS.query(await embed(env, input.text), { topK: k, returnMetadata: "all", ...(input.venue ? { filter: { venue: input.venue } } : {}) });
      const ids = q.matches.map((m) => m.id);
      if (!ids.length) return { rows: [] };
      const meta = (await env.PUB.prepare(`SELECT id, title, venue, eventtype, topic FROM paper WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results;
      const by = new Map(meta.map((p) => [p.id, p]));
      return { rows: q.matches.map((m) => ({ ...(by.get(m.id) || { id: m.id }), score: Math.round(m.score * 1000) / 1000 })) };
    }
    if (name === "people") {
      const k = Math.min(Math.max(Number(input.k) || 20, 1), 50);
      const q = await env.PEOPLE.query(await embed(env, input.text), { topK: k, returnMetadata: "all" });
      return { rows: q.matches.map((m) => ({ id: m.id, score: Math.round(m.score * 1000) / 1000, ...(m.metadata || {}) })) };
    }
    if (name === "cvs") {
      if (mode !== "rd") return { error: "not available" };
      const text = String(input.text || "").trim(), where = String(input.where || "").trim();
      if (!text) return { error: "text is required" };
      if (where && (where.length > 600 || where.includes(";") || FORBIDDEN.test(where) || NO_PHONE.test(where) || /\b(select|from|join|union)\b/i.test(where))) return { error: "where: one plain condition on j.* / c.* columns, no subqueries" };
      // two rankings, fused by reciprocal rank: meaning (vectors of the CV text) and exact terms (FTS5, bm25)
      const score = new Map(), add = (ids) => ids.forEach((id, i) => score.set(id, (score.get(id) || 0) + 1 / (60 + i)));
      const v = await env.CVVEC.query(await embed(env, text), { topK: 100 });
      const top = v.matches.length ? v.matches[0].score : 0;
      add(v.matches.filter((m) => m.score >= top * CV_FLOOR).map((m) => m.id));
      const kws = (Array.isArray(input.keywords) ? input.keywords : []).map((k) => String(k).replace(/[^\p{L}\p{N} .+#-]/gu, " ").trim()).filter((k) => k.length > 1).slice(0, 24);
      if (kws.length) {
        const f = await env.RD.prepare("SELECT cv_id FROM cv_fts WHERE cv_fts MATCH ? ORDER BY bm25(cv_fts) LIMIT 300").bind(kws.map((k) => `"${k}"`).join(" OR ")).all();
        add(f.results.map((r) => r.cv_id));
      }
      const ids = [...score.keys()].filter((id) => /^[0-9a-f]{12}$/.test(id));
      if (!ids.length) return { rows: [], n: 0 };
      const rows = (await env.RD.prepare(`SELECT c.name, c.current_role, c.current_org, j.institution, j.country, j.venue, j.student, c.graduation_expected, c.research_areas, c.headline, (SELECT count(*) FROM js_paper p WHERE p.author_id = c.author_id) neurips_papers, j.email, c.cv_id FROM cv c LEFT JOIN jobseeker j ON j.id = c.jobseeker_id WHERE c.cv_id IN (${ids.map((i) => `'${i}'`).join(",")})${where ? ` AND (${where})` : ""}`).all()).results;
      rows.sort((a, b) => score.get(b.cv_id) - score.get(a.cv_id));
      return { rows, n: rows.length };
    }
    if (name === "sessions") {
      const k = Math.min(Math.max(Number(input.k) || 12, 1), 30);
      const q = await env.SESSIONS.query(await embed(env, input.text), { topK: k, filter: { type: "session", ...(input.venue ? { venue: input.venue } : {}) } });
      const ids = q.matches.map((m) => String(m.id).replace(/^s:/, ""));
      if (!ids.length) return { rows: [] };
      const meta = (await env.PUB.prepare(`SELECT id, venue, kind, title, start_utc, end_utc, room, people, url FROM session WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results;
      const by = new Map(meta.map((p) => [String(p.id), p]));
      return { rows: q.matches.map((m, i) => ({ ...(by.get(ids[i]) || { id: ids[i] }), score: Math.round(m.score * 1000) / 1000 })) };
    }
    if (name === "neighbors") {
      const lim = Math.min(Math.max(Number(input.limit) || 25, 1), 100), rel = String(input.rel);
      const dims = ["intent", "interest", "skills", "tools", "taste"];
      const sql = dims.includes(rel)
        ? `SELECT d.dst id, p.name, p.institution, d.w, d.via FROM dim_edge d LEFT JOIN person p ON p.id = d.dst WHERE d.src = ? AND d.dim = ? ORDER BY d.w DESC LIMIT ${lim}`
        : `SELECT e.dst id, COALESCE(p.name, s.title) name, p.institution, e.w FROM edge e LEFT JOIN person p ON p.id = e.dst LEFT JOIN session s ON s.id = e.dst WHERE e.src = ? AND e.rel = ? ORDER BY e.w DESC LIMIT ${lim}`;
      return { rows: (await env.PUB.prepare(sql).bind(String(input.id), rel).all()).results };
    }
    return { error: "unknown tool" };
  } catch (e) {
    return { error: String(e.message || e).slice(0, 300) };
  }
}

// prompt caching: each turn resends everything before it, so mark the newest block; the next turn reads the prefix
// from cache (0.05x the input price) instead of paying it again. Copies, so the conversation itself stays unmarked.
function cacheTail(messages) {
  const m = messages.slice(), last = m[m.length - 1];
  const content = typeof last.content === "string" ? [{ type: "text", text: last.content }] : last.content.map((b) => ({ ...b }));
  content[content.length - 1] = { ...content[content.length - 1], cache_control: { type: "ephemeral" } };
  m[m.length - 1] = { ...last, content };
  return m;
}
const clip = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && v.length > MODEL_CELL ? v.slice(0, MODEL_CELL) + "…" : v && typeof v === "object" ? JSON.stringify(v).slice(0, MODEL_CELL) : v]));
// counts over all rows of a list, per low-variety column: what the answer's "distribution" is written from
function facets(rows) {
  const out = {};
  for (const c of Object.keys(rows[0] || {})) {
    if (/(^|_)(id|url|email|name|person|title|bio|summary|headline|abstract|about|evidence|website|linkedin|x|luma)$/i.test(c)) continue;
    const multi = /research_areas|skills/.test(c), m = new Map();
    for (const r of rows) {
      const v = r[c]; if (v === null || v === undefined || v === "") continue;
      for (const x of multi ? String(v).split(";") : [String(v)]) { const k = (multi ? x.toLowerCase() : x).trim().slice(0, 60); if (k) m.set(k, (m.get(k) || 0) + 1); }
    }
    const top = [...m].sort((a, b) => b[1] - a[1]);
    if (top.length < 2 || top[0][1] < 2) continue;
    out[c] = top.slice(0, multi ? 12 : 6).map(([k, n]) => `${k}: ${n}`).join(", ");
  }
  return out;
}
// A model reached as plain chat (no tool API): the tools are described in the system text and a tool call is a JSON object in
// the reply. The conversation is flattened to text both ways, so the rest of the loop is the same as for Claude.
async function chatModel(env, mode, messages, final, u) {
  const P = MODELS[u.model];
  const sys = SYSTEM(mode) + "\n\nTOOLS (JSON schemas):\n" + JSON.stringify(toolsFor(mode).map((t) => ({ name: t.name, description: t.description, input: t.input_schema.properties, required: t.input_schema.required }))) +
    '\n\nHow to call tools: reply with ONLY one JSON object and nothing else: {"tool_calls":[{"name":"sql","input":{"query":"..."}}]} (one or more calls). You then get the results. When you have what you need, reply with the answer as plain text (markdown), not JSON.';
  const flat = (c) => typeof c === "string" ? c : c.map((b) => b.type === "text" ? b.text : b.type === "tool_use" ? JSON.stringify({ tool_calls: [{ name: b.name, input: b.input }] }) : b.type === "tool_result" ? "TOOL RESULT:\n" + b.content : "").filter(Boolean).join("\n");
  const msgs = [{ role: "system", content: sys }, ...messages.map((m) => ({ role: m.role, content: flat(m.content) }))];
  if (final) msgs.push({ role: "user", content: "No more tool calls: write the answer now as plain text." });
  const r = await env.BIO_LLM.chat({ model: P.id, messages: msgs, max_tokens: 8000, reasoning: P.reasoning || false });
  if (!r.ok) throw new Error("model " + r.status);
  const text = String(r.text || ""), tok = (x) => Math.ceil(x.length / 3);   // rough: mixed Chinese / English / JSON
  u.turns++; u.in += tok(msgs.map((m) => m.content).join("")); u.out += tok(text); u.peak = Math.max(u.peak, tok(msgs.map((m) => m.content).join("")));
  let calls = null;
  if (!final && text.includes('"tool_calls"')) {   // one object, or several on separate lines
    const body = text.replace(/```(?:json)?/g, "").trim(), got = [];
    try { got.push(...(JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1)).tool_calls || [])); }
    catch { for (const ln of body.split("\n")) { try { got.push(...(JSON.parse(ln.trim()).tool_calls || [])); } catch {} } }
    calls = got;
  }
  if (Array.isArray(calls) && calls.length) return { stop_reason: "tool_use", content: calls.filter((c) => c && c.name).map((c, i) => ({ type: "tool_use", id: "t" + u.turns + "_" + i, name: String(c.name), input: c.input || {} })) };
  return { stop_reason: "end_turn", content: [{ type: "text", text }] };
}
// The same, with the model's own tool calling (OpenAI shape) through bio-proxy's LLM.chatTools.
async function chatModelTools(env, mode, messages, final, u) {
  const P = MODELS[u.model], msgs = [{ role: "system", content: SYSTEM(mode) }];
  for (const m of messages) {
    if (typeof m.content === "string") { msgs.push({ role: m.role, content: m.content }); continue; }
    const text = m.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    if (m.role === "assistant") {
      const tc = m.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
      msgs.push({ role: "assistant", content: text || null, ...(tc.length ? { tool_calls: tc } : {}) });
    } else {
      for (const b of m.content) if (b.type === "tool_result") msgs.push({ role: "tool", tool_call_id: b.tool_use_id, content: typeof b.content === "string" ? b.content : JSON.stringify(b.content) });
      if (text) msgs.push({ role: "user", content: text });
    }
  }
  if (final) msgs.push({ role: "user", content: "No more tool calls: write the answer now." });
  const tools = toolsFor(mode).map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  const r = await env.BIO_LLM.chatTools({ model: P.id, messages: msgs, max_tokens: 16000, reasoning: P.reasoning || false, tools, tool_choice: final ? "none" : "auto" });
  if (!r.ok) throw new Error("model " + r.status + " " + String(r.error || "").slice(0, 200));
  const us = r.usage || {}, msg = r.message || {};
  u.turns++; u.in += us.prompt_tokens || 0; u.out += us.completion_tokens || 0; u.peak = Math.max(u.peak, us.prompt_tokens || 0);
  if (typeof us.cost === "number") u.real = (u.real || 0) + us.cost;
  u.think = (u.think || 0) + ((us.completion_tokens_details || {}).reasoning_tokens || 0);
  const content = [];
  if (msg.content) content.push({ type: "text", text: String(msg.content) });
  if (!final) for (const c of msg.tool_calls || []) { let input = {}; try { input = JSON.parse((c.function || {}).arguments || "{}"); } catch {} content.push({ type: "tool_use", id: c.id || "t" + u.turns + "_" + content.length, name: String((c.function || {}).name || ""), input }); }
  return { stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", content: content.length ? content : [{ type: "text", text: "" }] };
}
async function claude(env, mode, messages, final = false, u = null, onText = null) {
  if (u && MODELS[u.model] && MODELS[u.model].via === "bio") return MODELS[u.model].tools ? chatModelTools(env, mode, messages, final, u) : chatModel(env, mode, messages, final, u);
  const r = await fetch(`https://bedrock-runtime.us-east-1.amazonaws.com/model/${MODELS[(u && u.model) || MODEL_DEFAULT].id}/invoke-with-response-stream`, {
    method: "POST", headers: { Authorization: "Bearer " + env.BEDROCK_KEY, "content-type": "application/json" },
    body: JSON.stringify({ anthropic_version: "bedrock-2023-05-31", max_tokens: 8000, system: [{ type: "text", text: SYSTEM(mode) + (u && u.phone ? PHONE_NOTE : ""), cache_control: { type: "ephemeral" } }], tools: toolsFor(mode), ...(final ? { tool_choice: { type: "none" } } : {}), messages: cacheTail(messages) }),
  });
  if (!r.ok) throw new Error("model " + r.status + " " + (await r.text()).slice(0, 200));
  // AWS event stream: frames of [total length u32][headers length u32][crc u32][headers][payload][crc u32]; the payload is
  // JSON { bytes: base64 of one Anthropic stream event }. The events are put back together into the usual message.
  const out = { content: [], stop_reason: null, usage: {} }, parts = [], dec = new TextDecoder();
  const on = (ev) => {
    if (ev.type === "message_start") Object.assign(out.usage, (ev.message && ev.message.usage) || {});
    else if (ev.type === "content_block_start") { out.content[ev.index] = { ...ev.content_block }; if (ev.content_block.type === "tool_use") parts[ev.index] = ""; }
    else if (ev.type === "content_block_delta") {
      const b = out.content[ev.index]; if (!b) return;
      if (ev.delta.type === "text_delta") { b.text = (b.text || "") + ev.delta.text; if (onText) onText(ev.delta.text); }
      else if (ev.delta.type === "input_json_delta") parts[ev.index] += ev.delta.partial_json || "";
      else if (ev.delta.type === "thinking_delta") b.thinking = (b.thinking || "") + ev.delta.thinking;   // thinking blocks go back to the model whole
      else if (ev.delta.type === "signature_delta") b.signature = (b.signature || "") + ev.delta.signature;
    } else if (ev.type === "content_block_stop") {
      const b = out.content[ev.index];
      if (b && b.type === "tool_use") { try { b.input = JSON.parse(parts[ev.index] || "{}"); } catch { b.input = {}; out.stop_reason = "max_tokens"; } }
    } else if (ev.type === "message_delta") { if (ev.delta && ev.delta.stop_reason && out.stop_reason !== "max_tokens") out.stop_reason = ev.delta.stop_reason; Object.assign(out.usage, ev.usage || {}); }
  };
  let buf = new Uint8Array(0);
  for (const reader = r.body.getReader(); ;) {
    const { value, done } = await reader.read();
    if (done) break;
    const nb = new Uint8Array(buf.length + value.length); nb.set(buf); nb.set(value, buf.length); buf = nb;
    while (buf.length >= 12) {
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), total = dv.getUint32(0), hl = dv.getUint32(4);
      if (buf.length < total) break;
      const payload = dec.decode(buf.subarray(12 + hl, total - 4)); buf = buf.subarray(total);
      let p; try { p = JSON.parse(payload); } catch { continue; }
      if (!p.bytes) { if (p.message) throw new Error("model stream: " + String(p.message).slice(0, 200)); continue; }
      on(JSON.parse(dec.decode(Uint8Array.from(atob(p.bytes), (ch) => ch.charCodeAt(0)))));
    }
  }
  out.content = out.content.filter(Boolean);
  if (u && out.usage) { u.turns++; u.in += out.usage.input_tokens || 0; u.out += out.usage.output_tokens || 0; u.cr += out.usage.cache_read_input_tokens || 0; u.cw += out.usage.cache_creation_input_tokens || 0; u.peak = Math.max(u.peak, (out.usage.input_tokens || 0) + (out.usage.cache_read_input_tokens || 0) + (out.usage.cache_creation_input_tokens || 0)); }
  return out;
}

async function ask(env, mode, question, history = [], model = MODEL_DEFAULT, emit = null, phone = false) {
  const u = { phone: phone && mode === "rd", model: MODELS[model] ? model : MODEL_DEFAULT, turns: 0, in: 0, out: 0, cr: 0, cw: 0, peak: 0, emit: emit || (() => {}) };
  const out = await askLoop(env, mode, question, history, u);
  const P = MODELS[u.model];
  u.usd = +((u.in * P.in + u.out * P.out + u.cw * P.cw + u.cr * P.cr) / 1e6).toFixed(4);
  if (typeof u.real === "number") u.usd = +u.real.toFixed(4);
  delete u.emit;
  out.usage = u;
  return out;
}
async function askLoop(env, mode, question, history, u) {
  // follow-ups: the last few questions and answers as plain text (no tool results), then the new question
  const messages = [];
  for (const h of (Array.isArray(history) ? history : []).slice(-3)) {
    if (h && h.q && h.a) messages.push({ role: "user", content: String(h.q).slice(0, 1000) }, { role: "assistant", content: String(h.a).slice(0, 3000) });
  }
  messages.push({ role: "user", content: String(question).slice(0, 2000) });
  const steps = [];
  const MAX = 14;
  for (let turn = 0; turn < MAX; turn++) {
    const last = turn === MAX - 1;   // the last turn may not call tools: answer from what was found
    const out = await claude(env, mode, messages, last, u, (t) => u.emit({ d: t }));
    const calls = out.content.filter((c) => c.type === "tool_use");
    if (!calls.length || out.stop_reason !== "tool_use") {
      const text = out.content.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
      if (text && out.stop_reason !== "max_tokens") return { answer: text, steps };
      // cut off (max_tokens, possibly mid tool call) or empty: drop that turn and ask once for the answer, no tools
      const lm = messages[messages.length - 1];
      lm.content = [].concat(typeof lm.content === "string" ? [{ type: "text", text: lm.content }] : lm.content,
        [{ type: "text", text: "Write the answer now from the results above, briefly: the page already shows the full table." }]);
      u.emit({ r: 1 });
      const fin = await claude(env, mode, messages, true, u, (t) => u.emit({ d: t }));
      const t2 = fin.content.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
      return { answer: t2 || text || "Stopped without a final answer.", steps };
    }
    messages.push({ role: "assistant", content: out.content });
    u.emit({ r: 1 });   // what was written before a lookup is not the answer
    const results = [];
    for (const c of calls) {
      const res = await runTool(env, mode, c.name, c.input, !!u.phone);
      const n = res.rows ? res.rows.length : 0;
      // the page gets every row of a list (table + CSV). The model gets less: for a list of people the first rows, the total
      // and counts per column (the answer describes the distribution, the table is the list); otherwise up to MODEL_ROWS
      const list = LIST_TOOLS.includes(c.name);
      steps.push({ tool: c.name, input: c.input, n, table: list && !!(c.input && c.input.table), show: list ? Math.max(1, Math.min(LIMITS.rowsAnswer, parseInt(c.input && c.input.show, 10) || LIMITS.rowsDefault)) : undefined, error: res.error, rows: res.rows ? (list ? res.rows : res.rows.slice(0, 50)) : undefined });
      u.emit({ s: c.name, n });
      const people = list && n > MODEL_LIST_ROWS && res.rows[0] && ("name" in res.rows[0] || "person" in res.rows[0]);
      // manager links (11-27, the user: "manager版好像不该限制这个啊"): the model reads up to 200 rows of a list, so it never has to
      // judge a 40-row list from its first 30 and rebuild the table from those
      const cap = people ? (u.phone ? MODEL_LIST_ROWS_MANAGER : MODEL_LIST_ROWS) : MODEL_ROWS;
      const forModel = res.rows ? { rows: res.rows.slice(0, cap).map(clip), n, ...(people ? { facets: facets(res.rows) } : {}), ...(n > cap ? { note: `you see ${cap} of ${n} rows${people ? "; facets = counts over all rows" : ""}; the page table shows the first ${Math.min(n, steps[steps.length - 1].show || LIMITS.rowsDefault)}` } : {}) } : res;
      // said next to the data, where it is read last: which result is the table, and how short the answer is
      if (res.rows && list && c.input && c.input.table) forModel.page = n > 8
        ? `These ${n} rows are now THE table under your answer (it replaces any table marked earlier, so it must hold every row you mean to show). Your answer text: at most 6 short lines — total, kinds / distribution, days, the two or three biggest. No line or bullet per row, no restating of rows. Do not query again to add columns to these rows (no WHERE cv_id IN (…) over ids you were shown): e-mail and, for managers, phone are added to every row by the page, and a re-query of the rows you saw would cut the table down to them.`
        : "These rows are now the table under your answer (it replaces any table marked earlier).";
      results.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(forModel).slice(0, 60000) });
    }
    if (turn === MAX - 2) results.push({ type: "text", text: "No more lookups: write the answer now from the results above." });
    messages.push({ role: "user", content: results });
  }
  return { answer: "Stopped without a final answer.", steps };
}



const toolLog = (out) => { try { return JSON.stringify((out.steps || []).map((s) => ({ t: s.tool, i: s.input, n: s.n, ...(s.error ? { e: s.error } : {}) }))).slice(0, 6000); } catch { return null; } };

// Public tables the job-seeker database keeps a copy of, so Internal-mode questions join authors / papers / sessions with job
// seekers in one query (the two D1 databases cannot be joined). Read-only on the public library; each table is written to
// <name>_new and swapped in only when every row arrived. Runs daily (cron) and on POST /admin/sync-public.
const COPIES = {
  person: { cols: ["id", "name", "institution", "ror_id", "venues", "n_papers", "neurips_url"], pk: "id", idx: ["name", "lower(name)"] },
  paper: { cols: ["id", "title", "decision", "eventtype", "venue", "session", "room", "poster_position", "start_utc", "end_utc", "topic_area", "topic", "code_url", "abstract", "arxiv_id", "openreview_url", "fulltext_url", "neurips_url"], pk: "id", idx: ["venue, start_utc"] },
  authorship: { cols: ["paper_id", "person_id", "pos", "of_n", "institution"], pk: "paper_id, person_id", idx: ["person_id"] },
  session: { cols: ["id", "venue", "kind", "title", "start_utc", "end_utc", "room", "people", "abstract", "url"], pk: "id", idx: ["venue, start_utc"] },
  link: { cols: ["person_id", "kind", "url", "verification", "status"], pk: "person_id, kind, url", idx: [] },
  org: { cols: ["ror_id", "name", "types", "country"], pk: "ror_id", idx: [] },
  session_item: { cols: ["session_id", "pos", "time_raw", "start_utc", "name", "type", "people", "abstract", "link", "url"], pk: "session_id, pos", idx: [] },
};
async function syncPublic(env, only) {
  const done = {};
  for (const [t, c] of Object.entries(COPIES)) {
    if (only && only !== t) continue;
    const ints = ["n_papers", "pos", "of_n"].filter((x) => t !== "session_item" || x !== "pos").concat(t === "session_item" ? ["pos"] : []), per = Math.floor(100 / c.cols.length);   // D1: at most 100 bound values per statement
    await env.RD.batch([env.RD.prepare(`DROP TABLE IF EXISTS ${t}_new`), env.RD.prepare(`CREATE TABLE ${t}_new (${c.cols.map((x) => x + (ints.includes(x) ? " INTEGER" : " TEXT")).join(", ")}, PRIMARY KEY (${c.pk}))`)]);
    let last = 0, n = 0;
    for (;;) {
      const rows = (await env.PUB.prepare(`SELECT rowid AS _r, ${c.cols.join(", ")} FROM ${t} WHERE rowid > ? ORDER BY rowid LIMIT 1000`).bind(last).all()).results;
      if (!rows.length) break;
      last = rows[rows.length - 1]._r; n += rows.length;
      const stmts = [];
      for (let i = 0; i < rows.length; i += per) {
        const part = rows.slice(i, i + per);
        stmts.push(env.RD.prepare(`INSERT OR REPLACE INTO ${t}_new (${c.cols.join(", ")}) VALUES ${part.map(() => "(" + c.cols.map(() => "?").join(",") + ")").join(",")}`).bind(...part.flatMap((r) => c.cols.map((x) => (r[x] === undefined ? null : r[x])))));
      }
      for (let i = 0; i < stmts.length; i += 50) await env.RD.batch(stmts.slice(i, i + 50));
    }
    const have = (await env.RD.prepare(`SELECT count(*) n FROM ${t}_new`).first()).n;
    if (!n || have !== n) { done[t] = { error: `read ${n}, wrote ${have}: kept the old copy` }; continue; }
    await env.RD.batch([env.RD.prepare(`DROP TABLE IF EXISTS ${t}`), env.RD.prepare(`ALTER TABLE ${t}_new RENAME TO ${t}`), ...c.idx.map((x, i) => env.RD.prepare(`CREATE INDEX rdc_${t}_${i} ON ${t}(${x})`))]);
    done[t] = n;
  }
  if (!only || only === "paper_fts") {   // the papers' full-text index, rebuilt from the copies
    await env.RD.batch([env.RD.prepare("DROP TABLE IF EXISTS paper_fts"),
      env.RD.prepare("CREATE VIRTUAL TABLE paper_fts USING fts5(paper_id UNINDEXED, title, abstract, topic, authors, tokenize='porter unicode61 remove_diacritics 2')"),
      env.RD.prepare("INSERT INTO paper_fts SELECT p.id, p.title, p.abstract, p.topic, (SELECT group_concat(pe.name, ', ') FROM authorship a JOIN person pe ON pe.id = a.person_id WHERE a.paper_id = p.id) FROM paper p")]);
    done.paper_fts = (await env.RD.prepare("SELECT count(*) n FROM paper_fts").first()).n;
  }
  return done;
}

export default {
  async scheduled(ev, env, ctx) { ctx.waitUntil(syncPublic(env).then((r) => console.log("sync-public", JSON.stringify(r))).catch((e) => console.log("sync-public failed", String(e.message || e)))); },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    const admin = !!env.ADMIN_KEY && req.headers.get("authorization") === "Bearer " + env.ADMIN_KEY;
    if (url.pathname.startsWith("/admin/")) {
      if (!admin) return json({ error: "unauthorized" }, 401);
      if (url.pathname === "/admin/token" && req.method === "POST") {   // one viewer token per person: own quota, revocable alone
        const b = await req.json().catch(() => ({}));
        const label = String(b.label || "").trim().slice(0, 80); if (!label) return json({ error: "label" }, 400);
        const tok = b64url(crypto.getRandomValues(new Uint8Array(24))), tier = b.tier === "manager" ? "manager" : "user";
        await env.RD.prepare("INSERT INTO viewer (token_hash, label, created, tier) VALUES (?, ?, ?, ?)").bind(await sha(tok), label, new Date().toISOString(), tier).run();
        return json({ label, tier, link: "https://search.neu.rip/#k=" + tok });
      }
      if (url.pathname === "/admin/ask" && req.method === "POST") {   // model comparison: same pipeline, chosen model, no quota, full usage back
        const b = await req.json().catch(() => ({}));
        const t0 = Date.now(), mode = b.mode === "public" ? "public" : "rd";
        // a slow reasoning model can take minutes: answer as a stream, a space every 10 s, then the JSON
        const ts = new TransformStream(), w = ts.writable.getWriter(), enc = new TextEncoder();
        const beat = setInterval(() => w.write(enc.encode(" ")).catch(() => {}), 10000);
        ctx.waitUntil((async () => {
        let out; try { out = await ask(env, mode, b.q || "", b.history, b.model); if (mode === "rd") await addEmail(env, out); } catch (e) { out = { error: String(e.message || e) }; }
        out.ms = Date.now() - t0;
        const u = out.usage || {};
        await env.RD.prepare("INSERT INTO ask_log (ts, who, mode, q, ms, turns, steps, in_tok, out_tok, cache_r, cache_w, peak, usd, err, tools) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(new Date().toISOString(), "admin:" + (u.model || "?"), mode, String(b.q || "").slice(0, 300), out.ms, u.turns || 0, (out.steps || []).length, u.in || 0, u.out || 0, u.cr || 0, u.cw || 0, u.peak || 0, u.usd || 0, out.error ? String(out.error).slice(0, 200) : null, toolLog(out)).run().catch(() => {});
        for (const s of out.steps || []) if (s.rows) s.rows = s.rows.slice(0, 5);
        clearInterval(beat); await w.write(enc.encode(JSON.stringify(out))); await w.close();
        })());
        return new Response(ts.readable, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }
      if (url.pathname === "/admin/token/revoke" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const r = await env.RD.prepare("UPDATE viewer SET revoked = 1 WHERE label = ?").bind(String(b.label || "")).run();
        return json({ revoked: r.meta.changes });
      }
      if (url.pathname === "/admin/cv-index" && req.method === "POST") {   // (re)build the CV vectors, 50 CVs per call: { offset } → { next }
        const b = await req.json().catch(() => ({})), off = Math.max(0, parseInt(b.offset, 10) || 0);
        const rows = (await env.RD.prepare("SELECT cv_id, headline, current_role, current_org, research_areas, skills, summary, seeking, publications FROM cv ORDER BY cv_id LIMIT 50 OFFSET ?").bind(off).all()).results;
        if (!rows.length) return json({ done: true, next: off });
        const texts = rows.map((r) => [r.headline, [r.current_role, r.current_org].filter(Boolean).join(" at "), r.research_areas, r.skills, r.summary, r.seeking, r.publications].filter(Boolean).join("\n").slice(0, 3000) || "-");
        const e = await env.AI.run("@cf/baai/bge-m3", { text: texts });
        await env.CVVEC.upsert(rows.map((r, i) => ({ id: r.cv_id, values: e.data[i] })));
        return json({ next: off + rows.length, done: rows.length < 50 });
      }
      if (url.pathname === "/admin/sync-public" && req.method === "POST") {   // copy one public table (or all) into the RD database now
        const b = await req.json().catch(() => ({}));
        try { return json(await syncPublic(env, b.table)); } catch (e) { return json({ error: String(e.message || e) }, 500); }
      }
      if (url.pathname === "/admin/tokens" && req.method === "GET") {
        const r = await env.RD.prepare("SELECT v.label, v.tier, v.created, v.revoked, u.asks, u.rows, u.cvs FROM viewer v LEFT JOIN usage u ON u.token_hash = v.token_hash AND u.bucket = ? ORDER BY v.created").bind(day()).all();
        const main = await env.RD.prepare("SELECT asks, rows, cvs FROM usage WHERE token_hash = ? AND bucket = ?").bind(await sha(env.OPS_KEY || ""), day()).first();
        return json({ today: day(), limits: LIMITS, main_link: main || {}, viewers: r.results });
      }
    }
    if (url.pathname === "/docs/mcp") return new Response(MCP_DOC, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    // MCP for agents (11-24 user: 取数用，生成成本 agent 自己承担): data tools only, no model on our side. The token rides in the
    // path (/mcp/<token>) for clients that only take a URL, or in Authorization: Bearer. /mcp/<token>/cv/<cv_id> downloads a CV.
    const mm = url.pathname.match(/^\/mcp(?:\/([A-Za-z0-9_-]{16,200}))?(?:\/cv\/([0-9a-f]{12}))?\/?$/);
    if (mm) {
      const mw = await viewer(req, env, mm[1]);
      if (!mw) return json({ error: "unauthorized" }, 401);
      if (mm[2]) return req.method === "GET" ? serveCv(env, mw, mm[2]) : json({ error: "method" }, 405);
      if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
      return mcp(req, env, mw, url.origin + "/mcp/" + (mm[1] || "<token>"));
    }
    const who = await viewer(req, env);
    if (who) who.en = req.headers.get("x-lang") === "en";   // the page's language (11-25): notes and limit errors follow it
    if (url.pathname === "/api/quota" && req.method === "GET") {   // the page shows limits + today's use on entry
      if (!who) return json({ error: "unauthorized" }, 401);
      const u = await env.RD.prepare("SELECT bucket, asks, rows, cvs FROM usage WHERE token_hash = ? AND bucket IN (?, ?)").bind(who.h, day(), hour()).all();
      const d = (u.results || []).find((r) => r.bucket === day()) || {}, hr = (u.results || []).find((r) => r.bucket === hour()) || {};
      return json({ tier: who.tier, zip: who.tier === "manager" ? MAX_CV_ZIP_MANAGER : MAX_CV_ZIP, limits: LIMITS, today: { asks: d.asks || 0, rows: d.rows || 0, cvs: d.cvs || 0 }, hour: { asks: hr.asks || 0 } });
    }
    const cvm = url.pathname.match(/^\/(api|admin)\/cv\/([0-9a-f]{12})$/);
    if (cvm) {
      if (cvm[1] === "admin" ? !admin : !who) return json({ error: "unauthorized" }, 401);
      const id = cvm[2];
      if (cvm[1] === "admin" && req.method === "PUT") {
        const ext = (url.searchParams.get("ext") || ".pdf").toLowerCase();
        if (!/^\.(pdf|docx?|txt|rtf|pptx?|xlsx?|zip|jpe?g|png)$/.test(ext)) return json({ error: "ext" }, 400);
        await env.CVS.put(id, req.body, { httpMetadata: { contentType: req.headers.get("content-type") || "application/octet-stream" }, customMetadata: { ext } });
        return json({ ok: true, id });
      }
      if (cvm[1] === "api" && req.method === "GET") return serveCv(env, who, id);
      return json({ error: "method" }, 405);
    }
    if (url.pathname === "/api/cvs" && req.method === "POST") {   // up to 10 selected CVs as one zip
      if (!who) return json({ error: "unauthorized" }, 401);
      const b = await req.json().catch(() => ({}));
      const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))].filter((x) => /^[0-9a-f]{12}$/.test(x));
      if (!ids.length) return json({ error: "no ids" }, 400);
      const zipCap = who.tier === "manager" ? MAX_CV_ZIP_MANAGER : MAX_CV_ZIP;
      if (ids.length > zipCap) return json({ error: `at most ${zipCap} CVs at a time` }, 400);
      if (!(await chargeCvs(env, who, ids))) return json({ error: who.en ? `Today's CV download limit is reached (${LIMITS.cvDay})` : `今天的简历下载已达上限（${LIMITS.cvDay} 份）` }, 429);
      const names = new Map(((await env.RD.prepare(`SELECT cv_id, name FROM cv WHERE cv_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all().catch(() => ({ results: [] }))).results || []).map((r) => [r.cv_id, r.name]));
      const files = [];
      for (const id of ids) {
        const o = await env.CVS.get(id); if (!o) continue;
        const ext = (o.customMetadata && o.customMetadata.ext) || ".pdf";
        files.push({ name: cvName(names.get(id), id, ext), data: new Uint8Array(await o.arrayBuffer()) });
      }
      if (!files.length) return json({ error: "no files" }, 404);
      return new Response(zip(files), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="cvs-${files.length}.zip"`, "cache-control": "private, no-store" } });
    }
    if (url.pathname === "/api/ask" && req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      // the public mode is not opened to the internet yet: both modes need a token for now
      if (!who) return json({ error: "unauthorized" }, 401);
      if (!(await take(env, who.h, hour(), "asks", 1, capOf(who, LIMITS.askHour)))) return json({ error: who.en ? `This link has reached its limit of ${LIMITS.askHour} questions this hour. Please try again later.` : `这个链接这一小时的提问已达上限（${LIMITS.askHour} 次），请稍后再试。` }, 429);
      if (!(await take(env, who.h, day(), "asks", 1, capOf(who, LIMITS.askDay)))) return json({ error: who.en ? `This link has reached its limit of ${LIMITS.askDay} questions today.` : `这个链接今天的提问已达上限（${LIMITS.askDay} 次）。` }, 429);
      const mode = b.mode === "public" ? "public" : "rd";
      // long questions can run past Cloudflare's ~100 s idle limit: send a space every 10 s, then the JSON (leading spaces parse fine)
      const { readable, writable } = new TransformStream();
      const w = writable.getWriter(), enc = new TextEncoder();
      const line = (o) => w.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => {});   // { d: text } as the answer is written, { r: 1 } drop what was shown, { s, n } a lookup finished, { out } the result
      const tick = setInterval(() => w.write(enc.encode("\n")).catch(() => {}), 10000);
      ctx.waitUntil((async () => {
        let out;
        const t0 = Date.now();
        const phone = who.tier === "manager" && mode === "rd";
        try { out = await ask(env, mode, b.q || "", b.history, MODEL_DEFAULT, line, phone); if (mode === "rd") await addEmail(env, out); if (phone) await addPhone(env, out); out = await meter(env, who, out);
          if (out.dropped) out.limit = (out.limit ? out.limit + " " : "") + (who.en ? `${out.dropped} people without contact details were left out.` : `已去掉 ${out.dropped} 位没有联系方式的人。`); } catch (e) { out = { error: String(e.message || e) }; }
        const u = out.usage || {}; delete out.usage;   // cost stays server-side: ask_log
        await env.RD.prepare("INSERT INTO ask_log (ts, who, mode, q, ms, turns, steps, in_tok, out_tok, cache_r, cache_w, peak, usd, err, tools) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(new Date().toISOString(), who.label, mode, String(b.q || "").slice(0, 300), Date.now() - t0, u.turns || 0, (out.steps || []).length, u.in || 0, u.out || 0, u.cr || 0, u.cw || 0, u.peak || 0, u.usd || 0, out.error ? String(out.error).slice(0, 200) : null, toolLog(out)).run().catch(() => {});
        clearInterval(tick);
        await line({ out });
        await w.close().catch(() => {});
      })());
      return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" } });
    }
    return new Response("not found", { status: 404 });
  },
};
