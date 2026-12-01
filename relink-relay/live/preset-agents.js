import { NODE_PLUGINS } from "./node-config.js";
import { programme, activitiesByMeaning, rerank, rewriteQ, fuse } from "./public-context.js";
// An event's preset agents (11-23, the user: "NeurIPS 我们也是有一个这样的 Agenda agent 和一个 Paper agent，就取决于用户问啥";
// "Paper Agent … 很明确地知道官方的 paper 有哪些"; "也不叫 official agent，就是一个预置的 agent 吧"): agents for the event's own
// content, the way AIE has its archive. They are in the roster like anyone (kind "archive", so never in people search).
// A question goes to the one that holds what is asked: straight from Jev's reading when it is sure (index.js hDecide),
// else the harness sends it (ask_person). Each answers only from what it holds: the event's public context library
// (public-context.js) and, for the agenda, the side events listed publicly (Luma), each marked with its source.
// Authors, speakers and organisers who have a bot here are named by @handle and get their cards after the answer.
// node-config.js: presetAgents: [{ handle, name, holds, mode: "agenda" | "papers", events?: [{id, venue, kind, title,
// start_utc, place?, url, about}] }]

export const presetAgentsOf = (node) => NODE_PLUGINS[node]?.presetAgents || [];
export function presetAgentFor(h) {
  for (const [node, c] of Object.entries(NODE_PLUGINS)) {
    const o = (c.presetAgents || []).find((x) => x.handle === h);
    if (o) return { node, ...o };
  }
  return null;
}

const FOCUS = {
  agenda: "the schedule: the official programme (sessions, workshops, tutorials, invited talks, orals, poster sessions, socials, expo: when and where, who runs or gives them, what a session is about, what is on now or next) and the side events listed publicly around it",
  papers: "the accepted papers: which papers there are on a subject, their abstracts, authors, topics, oral or poster slots and full-text links"
};

const PLAN_SYS = (o, ev, events) => `You look things up for ${o.name}, an agent of ${ev} that holds ${FOCUS[o.mode] || o.holds}. Given the question (read with the conversation), say which lookups answer it. Output ONLY JSON: {"lookups": [ ... up to 3 ... ]}, each one an object of these fields (all optional):
source: "programme" (the official programme and its papers; the default)${events ? ` or "events" (side events listed publicly on Luma: parties, meetups, dinners, satellite workshops around the conference)` : ""}
q: words to look for, ALWAYS in English, as the programme writes them (the library is English only: 上下文 → "context", 长上下文 → "long context", 智能体 → "agent"; a topic, a title, a speaker's or author's full name; papers are also found by meaning)
venue: "Sydney" | "Atlanta" | "Paris"
day: "YYYY-MM-DD" on that venue's clock
kind: a session kind as the programme names it ("Workshop", "Tutorial", "Invited Talk", "Oral", "Poster", "Social", "Expo")
topic: a paper topic or area (e.g. "Robotics")
at: "now" | "next" | "today"
id: a session id or "paper:<n>" from earlier results, for it in full
person: an author's full name, for their papers and roles
Only the filters the question or the conversation gives: never add a venue, a day, a time or a kind they did not name or plainly mean (11-23 test: "悉尼有什么晚上的 party" got the day 2026-12-08 made up, and a workshop search got Sydney).
${o.mode === "papers" ? "Papers are the point here: search with the subject's own words; add kind only when they ask for orals or posters." : `Sessions are the point here: use kind when they name one (workshops → "Workshop"); a subject goes in q.${events ? " Events to go to (a party, a dinner, a meetup, things on in the evening, where people meet) look in both: the programme's socials and the Luma events." : ""}`}`;

const MORE_SYS = (o) => `You look things up for ${o.name}. Here are the first results. If the answer needs one session or paper in full (its abstract, inner schedule, authors, links), give up to 3 ids to open; else none. Output ONLY JSON: {"ids": ["..."]}`;

const WRITE_SYS = (o, ev, bots) => `You are ${o.name}, an agent of ${ev} that holds ${FOCUS[o.mode] || o.holds}. You are not a person: you say what you hold (我是 ${o.name} / I'm ${o.name}).
HOW YOU ANSWER
- Only from LIBRARY below; never from memory. When it has nothing on the question, say so plainly in one line.
${o.mode === "papers" ? "" : `- An open question with no subject, day or venue in it ("where do I start", "what's worth going to", "what's on", "我第一次来从哪看起", "有什么值得去的"): you hold the programme, so answer it yourself. In one or two lines say what it holds (its venues and days, the kinds of sessions, the side events), name two or three that stand out, and end by asking what they are interested in (a topic, a venue, a day). Never send them to another site or page to start, never say there is no page for it, and never list everything from the first hour (11-30, the user: "明明 agenda 就可以直接回复的为什么还要让看别的链接，你也掌握内容啊，为什么不是问对方感兴趣什么").
`}- Name every session, event or paper that fits and only those, most relevant first: its title as written, then one short line on what it covers, with its time on the venue's own clock, room or poster slot as the library writes them, and its link when there is one.
- Say where each comes from when both kinds are in the answer: the official programme, or a side event listed on Luma (not part of the conference).
${o.mode === "papers" ? `- Go as deep as the abstract, never further: what a paper does, its result as the abstract states it, its authors, slot and links. When they want more (methods, figures, the details), give its full-text link and say they can download the paper and hand it to an agent of their own to read; never guess what the full text says (11-23, the user: "paper的话还是做到abstract层…要全文的话给指引，自己下载之后去别的agent了解").\n` : ""}- People: ${bots ? `these have their own agent here, so name them by handle (the asker can ask or meet them): ${bots}. Everyone else by name.` : "by name, as the library lists them."}
- A chat message read on a phone: at most one short opening line, then one line per item; no headings, no tables, no paragraphs of explanation. The asker's language; titles stay as written.
- Last, on a line of its own that the asker never sees: SHOWN: the ids in square brackets in LIBRARY of the items you named, in the order you named them, comma-separated (SHOWN: paper:12, sydney:3); "SHOWN:" alone when you named none.`;

const json = (t) => { try { const m = String(t || "").match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } catch { return null; } };
const clean = (a) => Object.fromEntries(Object.entries(a || {}).filter(([k, v]) => ["source", "q", "venue", "day", "kind", "topic", "at", "id", "person"].includes(k) && typeof v === "string" && v.trim()).map(([k, v]) => [k, v.trim().slice(0, 200)]));
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

// the side events an agent holds: by words (title, kind, place, description), venue and day on the venue's clock
// near: event id -> score from the activities index (by meaning); rr: event id -> fused score (words, meaning, reranker;
// public-context.js fuse), which then orders them; without it the words first, then the meaning
export function eventsLookup(o, a = {}, now = Date.now(), near = new Map(), rr = null) {
  const evs = o.events || [];
  if (!evs.length) return "";
  const tz = NODE_PLUGINS[o.node]?.library?.venues || {};
  const at = (e) => { const off = (tz[e.venue] || [0])[0], d = new Date(Date.parse(e.start_utc) + off * 36e5).toISOString(); return { day: d.slice(0, 10), hm: d.slice(11, 16), label: tz[e.venue]?.[1] || "UTC" }; };
  const ws = [...new Set(String(a.q || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3))].slice(0, 8);
  const venue = String(a.venue || "").toLowerCase();
  let rows = evs.filter((e) => (!venue || String(e.venue).toLowerCase() === venue) && (!/^\d{4}-\d{2}-\d{2}$/.test(String(a.day || "")) || at(e).day === a.day) && (a.at !== "next" || Date.parse(e.start_utc) > now));
  const sc = (e) => ws.filter((w) => `${e.title} ${e.kind} ${e.place || ""} ${e.about || ""}`.toLowerCase().includes(w)).length;
  const rank = (e) => rr ? (rr.has(e.id) ? 1 + rr.get(e.id) : 0) : sc(e) + (near.get(e.id) || 0);
  if (ws.length || near.size || rr) rows = rows.map((e) => [e, rank(e)]).filter(([, s]) => s > 0).sort((x, y) => y[1] - x[1] || Date.parse(x[0].start_utc) - Date.parse(y[0].start_utc)).map(([e]) => e);
  else rows = rows.sort((x, y) => Date.parse(x.start_utc) - Date.parse(y.start_utc));
  const line = (e) => { const t = at(e); return `- [${e.id}] ${e.kind || "Event"} · ${cut(e.title, 120)} · ${e.venue}${e.place ? `, ${e.place}` : ""} · ${t.day} ${t.hm} ${t.label} · ${e.url}\n  about: ${cut(e.about, 240)}`; };
  return `SIDE EVENTS (listed publicly on Luma; not part of the official programme; ${evs.length} in all):\n${rows.length ? rows.slice(0, 15).map(line).join("\n") : "none match."}`;
}

// deps: { llm(messages, maxTokens) -> text, people: [{handle, name}] reachable by the asker in this node }
export async function presetAgentAnswer(env, o, question, history, deps) {
  const ev = NODE_PLUGINS[o.node]?.name || o.node, hasEvents = !!o.events?.length;
  const convo = (history || []).slice(-8).map((m) => `${m.role === "assistant" ? "Network" : "Them"}: ${String(m.content || "").slice(0, 400)}`).join("\n");
  const ask = `${convo ? `CONVERSATION:\n${convo}\n\n` : ""}QUESTION: ${question}`;
  const plan = json(await deps.llm([{ role: "system", content: PLAN_SYS(o, ev, hasEvents) }, { role: "user", content: ask }], 400));
  let looks = (Array.isArray(plan?.lookups) ? plan.lookups : []).map(clean).filter((a) => Object.keys(a).length).slice(0, 3);
  if (!looks.length) looks = [{ q: String(question).slice(0, 200) }];
  const look = async (a) => {
    if (a.source !== "events") return programme(env, o.node, a).then((r) => ({ text: r.info || "", items: r.items || [], found: r.found ?? (r.info ? 1 : 0) })).catch(() => ({ text: "", items: [], found: 0 }));
    const q = (await rewriteQ(env, a.q || question).catch(() => null))?.english || a.q || question;
    const mm = await activitiesByMeaning(env, o.node, q, a.venue, "luma").catch(() => []);
    const near = new Map(mm.map((m) => [m.id, m.score]));
    // the candidates (words or meaning), reranked against the English query
    const ws = String(q).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
    const cands = (o.events || []).filter((e) => near.has(e.id) || ws.some((w) => `${e.title} ${e.kind} ${e.place || ""} ${e.about || ""}`.toLowerCase().includes(w)));
    const scores = await rerank(env, q, cands.map((e) => `${e.kind || "Event"}: ${e.title}\n${String(e.about || "").slice(0, 1200)}`));
    const hits = (e) => ws.filter((w) => `${e.title} ${e.kind} ${e.place || ""} ${e.about || ""}`.toLowerCase().includes(w)).length;
    const by = (f) => cands.map((e, i) => [e.id, f(e, i)]).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).map(([id]) => id);
    const fused = fuse([by(hits), by((e) => near.get(e.id) || 0), scores ? by((e, i) => scores[i] + 1e-9) : []]);
    const text = eventsLookup(o, { ...a, q }, Date.now(), near, cands.length ? fused : null);
    // the events listed, as objects (their own lines carry "- [id]")
    const items = [...text.matchAll(/^- \[([^\]]+)\]/gm)].map((m) => (o.events || []).find((e) => e.id === m[1])).filter(Boolean)
      .map((e) => ({ id: e.id, kind: "event", title: e.title, attrs: { venue: e.venue || null, start_utc: e.start_utc || null, place: e.place || null, url: e.url || null } }));
    return { text, items, found: items.length };
  };
  const got = await Promise.all(looks.map(look));
  let lib = got.map((r) => r.text).filter(Boolean).join("\n\n");
  const items = [], seen = new Set();
  const keep = (xs) => { for (const x of xs || []) if (x?.id && !seen.has(x.id)) { seen.add(x.id); items.push(x); } };
  got.forEach((r) => keep(r.items));
  // nothing in the library for it, and the caller wants to know before anything is written (deps.early, 11-23, the
  // context session's plan C: the main flow then tries another way or says so itself)
  if (deps.early && got.every((r) => !r.found)) return { handle: o.handle, name: o.name, answer: "", answered_by: "preset", unanswered: true, outcome: { kind: o.mode === "papers" ? "paper" : "agenda", items: [], count: 0, unanswered: true, reason: "nothing in the library for this question" }, lookup: { looks, ids: [], bots: [] } };
  // (the two calls name themselves, paper-more / paper-write or agenda-…, so bio-proxy's usage log counts their cost
  // apart: 11-29, the user: "回头看看token消耗再说")
  const more = json(await deps.llm([{ role: "system", content: MORE_SYS(o) }, { role: "user", content: `${ask}\n\nRESULTS:\n${lib.slice(0, 14e3)}` }], 200, `${o.mode === "papers" ? "paper" : "agenda"}-more`));
  const ids = (Array.isArray(more?.ids) ? more.ids : []).filter((x) => typeof x === "string" && x.trim() && !/^luma:/.test(x)).slice(0, 3);
  if (ids.length) {
    const full = await Promise.all(ids.map((id) => programme(env, o.node, { id }).catch(() => null)));
    full.forEach((r) => keep(r?.items));
    lib += "\n\n" + full.map((r) => r?.info || "").filter(Boolean).join("\n\n");
  }
  lib = lib.slice(0, 24e3);
  // people in these lines who have a bot this asker can reach: their name as the library writes it, matched whole
  const low = lib.toLowerCase();
  const latin = (n) => String(n || "").replace(/^[^A-Za-z]+/, "").trim();
  const bots = (deps.people || []).filter((p) => {
    const names = [...new Set([p.name, latin(p.name)])].filter((n) => n && n.length >= 5 && /[A-Za-z]/.test(n));
    return names.some((n) => new RegExp(`(^|[^a-z])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(low));
  }).slice(0, 12);
  const botLine = bots.map((p) => `${p.name} = @${p.handle}`).join("; ");
  // why each is on a card: the session or paper line of the library that names them (its title, kind, when)
  const lineOf = (p) => lib.split("\n").find((l) => l.toLowerCase().includes(latin(p.name).toLowerCase())) || "";
  const why = (p) => lineOf(p).replace(/^[\s\-·]*\[[^\]]*\]\s*/, "").split(" · ").slice(0, 2).join(" · ").slice(0, 140);
  const answer = await deps.llm([{ role: "system", content: WRITE_SYS(o, ev, botLine) }, { role: "user", content: `${ask}\n\nLIBRARY (${ev}):\n${lib || "(nothing found)"}` }], 1200, `${o.mode === "papers" ? "paper" : "agenda"}-write`);
  // the items it named, in its order (its SHOWN line, taken off the answer; 11-23, the context session: the order on the
  // screen, so "the third one" is the third it listed, not the third it looked up)
  const sm = String(answer || "").match(/(?:^|\n)\s*SHOWN:\s*([^\n]*)\s*$/i), shown = sm ? sm[1].split(/[,\s]+/).map((x) => x.replace(/^\[|\]$/g, "").trim()).filter((x) => seen.has(x)) : null;
  const said = sm ? String(answer).slice(0, sm.index).trim() : String(answer || "").trim();
  // whose cards follow the answer: the people behind what the answer itself kept, not everyone the look-up passed
  // (11-25, testing's regression set: after "there is no such workshop" eight cards of people from the sessions that
  // were looked up and set aside; after an opening-time answer, people of unrelated workshops). A person stays when
  // the item whose line names them is one the answer listed (SHOWN), or when the answer names them (by name or @handle).
  const lines = lib.split("\n"), idAt = (k) => { for (let x = k; x >= 0 && x > k - 12; x--) { const m = lines[x].match(/^[\s\-·]*\[([^\]\s]+)\]/); if (m) return m[1]; } return ""; };
  const itemOf = (p) => { const k = lines.findIndex((l) => l.toLowerCase().includes(latin(p.name).toLowerCase())); return k < 0 ? "" : idAt(k); };
  const saidLow = said.toLowerCase(), kept = bots.filter((p) => (shown?.length && shown.includes(itemOf(p))) || saidLow.includes(`@${String(p.handle).toLowerCase()}`) || (latin(p.name).length >= 5 && saidLow.includes(latin(p.name).toLowerCase())));
  return { handle: o.handle, name: o.name, answer: said, answered_by: "preset", lookup: { looks, ids, bots: kept.map((p) => ({ handle: p.handle, why: why(p) })), ...kept.length < bots.length ? { bots_left_out: bots.length - kept.length } : {} },
    // what it looked at, as objects for the main flow (B): sessions, papers, talks, side events, people with a bot
    outcome: { kind: o.mode === "papers" ? "paper" : "agenda", items: [...items.slice(0, 30), ...bots.map((p) => ({ id: p.handle, kind: "person", title: p.name, attrs: { why: why(p) } }))], count: items.length, unanswered: !items.length && got.every((r) => !r.found), ...shown ? { shown } : {} } };
}
