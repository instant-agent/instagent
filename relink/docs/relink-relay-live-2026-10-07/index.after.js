var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/contact.ts
import { DurableObject } from "cloudflare:workers";
import { EmailMessage } from "cloudflare:email";

// src/shared.ts
var ROLE_TAG = { self: "own words", lead: "first-author / own work", contrib: "co-authored" };
var EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";
var REWRITE_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
var RERANK_MODEL = "@cf/baai/bge-reranker-base";
async function embedAs(env, kind, texts) {
  const clean = /* @__PURE__ */ __name((t) => [...t].slice(0, 6e3).join("").replace(/[\u{10000}-\u{10FFFF}]/gu, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " "), "clean");
  async function run(batch) {
    try {
      const r = await env.AI.run(EMBED_MODEL, { [kind]: batch });
      const d = r?.data ?? [];
      if (d.length === batch.length) return d;
      throw new Error("short");
    } catch {
      if (batch.length === 1) return [[]];
      const mid = batch.length >> 1;
      return [...await run(batch.slice(0, mid)), ...await run(batch.slice(mid))];
    }
  }
  __name(run, "run");
  const out = [];
  for (let i = 0; i < texts.length; i += 32) out.push(...await run(texts.slice(i, i + 32).map(clean)));
  return out;
}
__name(embedAs, "embedAs");
var embedDocs = /* @__PURE__ */ __name((env, t) => embedAs(env, "documents", t), "embedDocs");
var embedQueries = /* @__PURE__ */ __name((env, t) => embedAs(env, "queries", t), "embedQueries");
async function rewriteQuery(env, query, who, context = "") {
  try {
    const r = await env.AI.run(REWRITE_MODEL, {
      messages: [
        { role: "system", content: `You optimize search queries over the public work of ${who}, an ML researcher. Output JSON {"english_query": "...", "keywords": ["..."]}: an English semantic-search query, and specific keywords (original terms incl. Chinese, expanded acronyms, method/model/dataset names). No generic words. If the newest question leans on earlier turns (a follow-up, "that", "yes, that one"), resolve it with the conversation given. Fix obvious typos by context (casual AI -> causal AI). Output ONLY JSON.` },
        { role: "user", content: [...(context ? `Conversation so far:\n${context}\n\nNewest question: ${query}` : query)].slice(0, 3e3).join("") }
      ],
      max_tokens: 200
    });
    let p = r?.response;
    if (typeof p === "string") p = JSON.parse(p.replace(/^```(?:json)?|```$/gm, "").trim());
    return { englishQuery: String(p?.english_query || query), keywords: Array.isArray(p?.keywords) ? p.keywords.map(String) : [] };
  } catch {
    return { englishQuery: query, keywords: [] };
  }
}
__name(rewriteQuery, "rewriteQuery");
async function rerank(env, query, texts) {
  try {
    const r = await env.AI.run(RERANK_MODEL, { query: query.slice(0, 2e3), contexts: texts.map((text) => ({ text })) });
    const scores = r?.response ?? [];
    if (!scores.length) return null;
    const out = new Array(texts.length).fill(0);
    scores.forEach((s, i) => {
      out[s.id ?? i] = s.score ?? 0;
    });
    return out;
  } catch {
    return null;
  }
}
__name(rerank, "rerank");
function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return d / (Math.sqrt(na * nb) || 1);
}
__name(cosine, "cosine");
// Durable Objects live where they are first created. A visitor in mainland China / Hong Kong would put their
// thread in an Asian colo, and OpenRouter refuses Anthropic models from there. Create every object in North America.
function doStub(ns, name) {
  return ns.get(ns.idFromName(name), { locationHint: "enam" });
}
__name(doStub, "doStub");
function withTimeout(p, ms, what) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${what} timed out after ${Math.round(ms / 1e3)} s`)), ms); })]).finally(() => clearTimeout(t));
}
__name(withTimeout, "withTimeout");
// How long an answer is comes from the prompt (the persona card: as long as the question needs), never from
// max_tokens. Claude 5 models also think (hidden) before they write, and that counts against max_tokens: a small
// limit cut answers mid-sentence ("场景是 termin"). Every call to them gets at least 8,000 tokens.
function budget(m, n) { return /claude-(sonnet|opus|haiku)-5/.test(String(m || "")) ? Math.max(n, 8e3) : n; }
__name(budget, "budget");
var BIO_MODELS = /* @__PURE__ */ new Set(["anthropic/claude-sonnet-4.6", "anthropic/claude-sonnet-5.5", "anthropic/claude-opus-5.5", "deepseek/deepseek-v4.1-flash"]);
async function llm(env, messages, maxTokens = 700, strict = false, model = null, exact = false) {
  // bio-proxy serves only its own models (any other becomes Sonnet 4.6 there): others go to OpenRouter directly.
  // exact (tests that compare models): fail rather than answer with a different model
  const m = model || textModel(env), viaBio = BIO_MODELS.has(m);
  let why = "";
  if (env.BIO_LLM && viaBio) {
    try {
      const r = await withTimeout(env.BIO_LLM.chat({ messages: wellFormed(messages), max_tokens: budget(m, maxTokens), model: m }), 9e4, "llm");
      if (r.ok && r.text) return r.text;
      why = `bio ${r.status}${r.ok ? " empty reply" : ""}; `;
      // an empty reply: once more as a stream, which also says why it ended (bio-proxy's end marker)
      if (r.ok) {
        const st = await withTimeout(env.BIO_LLM.chatStream({ messages: wellFormed(messages), max_tokens: budget(m, maxTokens), model: m, end_marker: true }), 3e4, "llm stream");
        const rd = st.getReader(), dec = new TextDecoder();
        let raw = "";
        for (;;) { const { done, value } = await rd.read(); if (done) break; raw += dec.decode(value, { stream: true }); }
        const [t, end] = raw.split("\0END:");
        if (t.trim()) return t.trim();
        why += `stream ended ${end || "without a marker"}; `;
      }
      console.error(`bio LLM ${r.status} \u2014 falling back`);
    } catch (e) {
      why = `bio unreachable ${String(e).slice(0, 80)}; `;
      console.error("bio LLM unreachable \u2014 falling back", String(e));
    }
  }
  // Answers about a person never fall back to a weaker model: it invents details. Fail instead.
  if (strict && viaBio) throw new Error("llm unavailable (strict)");
  why += "no OpenRouter key";
  if (env.OPENROUTER_API_KEY) {
    const r = await withTimeout(fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: m, max_tokens: budget(m, maxTokens), messages: wellFormed(messages) })
    }), 9e4, "openrouter");
    if (r.ok) {
      const j = await r.json();
      const t = (j.choices?.[0]?.message?.content || "").trim();
      if (t) return t;
    } else {
      why = why.replace("no OpenRouter key", "") + `openrouter ${r.status} ${(await r.text().catch(() => "")).slice(0, 120)}`;
      console.error(`${why} \u2014 falling back to Workers AI`);
    }
  }
  if (exact || strict || !viaBio) throw new Error(`llm unavailable for ${m}: ${why}`);
  const wm = env.AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const out = await env.AI.run(wm, { messages, max_tokens: maxTokens });
  const text = typeof out === "string" ? out : out?.response ?? out?.choices?.[0]?.message?.content ?? "";
  return (typeof text === "string" ? text : JSON.stringify(text)).trim();
}
__name(llm, "llm");
// Same call, streamed through bio-proxy: onText(textSoFar, done) after each chunk. Falls back to the
// whole reply at once, so callers always get a final onText(full, true).
function wellFormed(messages) {
  const fix = (t) => typeof t === "string" ? t.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "") : t;
  return (messages || []).map((m) => ({ ...m, content: Array.isArray(m.content) ? m.content.map((c) => c?.type === "text" ? { ...c, text: fix(c.text) } : c) : fix(m.content) }));
}
__name(wellFormed, "wellFormed");
// All text generation: Sonnet 5.5 since 10-11 (set the TEXT_MODEL var to go back, e.g. anthropic/claude-sonnet-4.6).
function textModel(env) { return env.TEXT_MODEL || "anthropic/claude-sonnet-5.5"; }
__name(textModel, "textModel");
// The router (who a message goes to, and the judgment fields): the ROUTER_MODEL var, else the text model.
// POST /admin/routetest runs routing cases on any model, for choosing a faster one.
function routerModel(env) { return env.ROUTER_MODEL || textModel(env); }
__name(routerModel, "routerModel");
// The router's judgments on Jev (TypeSafe's decision model, via bio-proxy's LLM.decide): typed questions about the
// newest message, answered with probabilities. Jev writes no text, so it decides only the action, whose agent, who
// the message is about and the judgment fields; the people it can choose are the ones the message names, the person
// being talked to, the last list, and the people in the conversation.
async function jevRoute(env, text, route, pool, me = null, model = "typesafe/jev-1.13") {
  const name = (h) => pool.find((a) => a.handle === h)?.name || h;
  const log = route.log || [];
  const inLog = log.map((l) => l.from).filter((f) => f && f !== "user" && f !== "note" && f !== FINDER).reverse();
  const cands = [...new Set([...namedIn(text, pool), route.active, ...route.finder?.shown || [], ...inLog, route.prev, me?.handle].filter((h) => h && pool.some((a) => a.handle === h)))].slice(0, 8);
  const who = (h) => `@${h} ${name(h)}`;
  const state = {
    network: "and.bot: agents of NeurIPS 2026 authors. Each agent answers about one person's public work and life; a people-search matches a need against everyone.",
    person_texting: me ? `${who(me.handle)}, a member (a question about themselves goes to their own agent)` : "a visitor",
    currently_talking_to: route.active && route.last !== FINDER ? who(route.active) : route.last === FINDER ? "the people-search" : "nobody",
    last_people_search: route.finder ? { query: route.finder.query, shown: (route.finder.shown || []).map((h, i) => `${i + 1}. ${who(h)}`) } : "none",
    topics_so_far: Object.entries(route.topics || {}).map(([n, t]) => `#${n} ${t}`),
    conversation: log.slice(-12).map((l) => l.from === "note" ? l.text : `${l.seg ? `[#${l.seg}] ` : ""}${l.from === "user" ? "User" : l.from === FINDER ? "People search" : `${name(l.from)}'s agent`}: ${String(l.text || "").slice(0, 300)}`),
    newest_message: text
  };
  const noul = (instructions, yes, no) => ({ type: "noul", instructions, criteria: { true: yes, false: no } });
  const questions = {
    action: { type: "choice", instructions: "What does the user want with the newest message, read with the conversation so far?", criteria: {
      agent: "Talk to one person's agent: one person is named or picked from the last list (a number), or the user goes on with the person they are talking to (a follow-up, a concept question, a challenge, a correction, anything said to 你/you). Also when one named person is asked about other people.",
      agents: "The same message to two or more people at once: several people named or picked (1 和 3), or addressed together (你们, you two, both).",
      find: "Look for people across the network: whether anyone / who / which people (有没有人, 谁, 还有谁, anyone) does or likes something, more people for the last search (还有吗, more), or judging or ranking people across the whole network.",
      reply: "No person and no search: a greeting or small talk that names nobody (after a conversation break), a question about and.bot itself (who are you, how many people), or a request too unclear to act on."
    } },
    photo: noul("Does the user want to see a person?", "They ask for a photo, the person's face, what they look like.", "Anything else."),
    draw: noul("Does the user want something shown as pictures?", "\u753B\u6210\u56FE, \u505A\u51E0\u5F20\u56FE, \u753B\u4E2A\u56FE, \u56FE\u89E3, a diagram or figure of a method or a result.", "No pictures asked for."),
    compare: noul("Is the user asking the network itself for a judgment across several people?", "They talk ABOUT the people: who is stronger, rank them, sum up how they differ.", "They talk TO the people (你们…), so each answers for themself, or only one person is involved."),
    gender: noul("Does the request filter people by gender?", "Women, men, 女生, 男生, 小姐妹…", "No gender in the request."),
    more: noul("Does the user want more people for the same search?", "People not yet shown for the last search (还有吗, more, 再来几个).", "A new search or no search."),
    new_topic: noul("Does the newest message start a different subject from the recent turns?", "A different subject.", "It follows up on the recent turns."),
    points_back: noul("Does the newest message point back to something earlier other than the person being asked?", "It refers to a paper, a thing or other people from earlier turns (那篇, 这个方法, 他们, 第二个, 刚才那个, that paper, them), or repeats an earlier question for someone else (那 X 呢).", "Everything it needs is in it; 你 / you is just the person being asked."),
    org_we: noul("Does the newest message use 我们 / we / our to mean the texter's organisation?", "Our company, our lab, 我们公司, 我们组.", "No, or 我们 means the texter and the person being asked."),
    refine: noul("Does the newest message add to or change the request of the last people-search?", "It narrows, widens or changes what was asked before (要女生的, 换成在北京的, 还要会 RL).", "A new request, more of the same, or no search.")
  };
  for (const [n, t] of Object.entries(route.topics || {})) questions[`rel_${n}`] = noul(`Does the newest message build on the earlier topic #${n} "${t}"?`, "It returns to it, compares with it, or refers to something said there.", "It does not.");
  // why each candidate is one (state, not rules): named in the message, being talked to, in the last list, in the log
  const named = new Set(namedIn(text, pool)), shownAt = (h) => (route.finder?.shown || []).indexOf(h);
  const why = (h) => [named.has(h) && "named in the newest message", h === route.active && "the person currently being talked to", shownAt(h) >= 0 && `#${shownAt(h) + 1} in the last list`, h === me?.handle && "the person texting", inLog.includes(h) && "in the conversation"].filter(Boolean).join(", ");
  if (cands.length) questions.who = { type: "choice", instructions: "If the newest message goes to one person's agent, which person should answer it?", criteria: { ...Object.fromEntries(cands.map((h) => [h, `${who(h)} (${why(h) || "a member"})`])), none: "None of these people." } };
  for (const h of cands) questions[`in_${h}`] = noul(`Is ${who(h)} (${why(h) || "a member"}) one of the people the newest message involves?`, `The message names ${name(h)}, speaks to them, picks them from the list, asks about them, or goes on with them as the person being talked to.`, `${name(h)} is not part of this message.`);
  const t0 = Date.now();
  const r = await withTimeout(env.BIO_LLM.decide({ model, state, questions }), 4e3, "jev");
  if (!r?.ok) throw new Error(`jev ${r?.status} ${r?.error || ""}`);
  const a = r.answers || {}, P = (k) => a[k]?.noul ?? 0;
  const inH = cands.filter((h) => P(`in_${h}`) > 0.5).sort((x, y) => P(`in_${y}`) - P(`in_${x}`));
  const one = a.who?.choice && a.who.choice !== "none" ? a.who.choice : null;
  const p = Object.fromEntries(["photo", "draw", "compare", "gender", "more", "new_topic", "points_back", "org_we", "refine"].map((k) => [k, +P(k).toFixed(2)]));
  const d = { action: a.action?.choice, new_topic: P("new_topic") > 0.5, related_topics: Object.keys(route.topics || {}).filter((n) => P(`rel_${n}`) > 0.5).map(Number), layer: "jev", jev: { ms: Date.now() - t0, cost: r.usage?.cost, action: a.action?.probabilities, who: a.who?.probabilities, in: Object.fromEntries(cands.map((h) => [h, +P(`in_${h}`).toFixed(2)])), p } };
  if (d.action === "agent") Object.assign(d, { handle: one || route.active || null, question: text, photo: P("photo") > 0.5, draw: P("draw") > 0.5 });
  if (d.action === "agent") d.about = inH.filter((h) => h !== d.handle);
  if (d.action === "agents") Object.assign(d, { handles: inH, question: text, compare: P("compare") > 0.5, draw: P("draw") > 0.5 });
  if (d.action === "find") Object.assign(d, { query: text, more: P("more") > 0.5, gender: P("gender") > 0.5 });
  return d;
}
__name(jevRoute, "jevRoute");
// Jev's decision goes ahead only when it is sure and nothing needs words written: the message stands on its own (or
// is a bare pick from the list), and a search is not a change to the last one. Else the router model decides.
function jevSure(j, text, route, pool, zh) {
  const J = j?.jev || {}, p = J.p || {}, clear = (x) => (x ?? 0) >= 0.75 || (x ?? 0) <= 0.25, low = (x) => (x ?? 1) <= 0.25;
  if (!j || Math.max(0, ...Object.values(J.action || {})) < 0.9) return null;
  const t = String(text || "").trim(), name = (h) => pool.find((a) => a.handle === h)?.name || h;
  const base = { new_topic: j.new_topic, topic: t.replace(/\s+/g, " ").slice(0, 40), related_topics: j.related_topics || [], layer: "jev", jev: J };
  if (j.action === "agent" && j.handle && pool.some((a) => a.handle === j.handle)) {
    // a bare pick gets the router's introduction question; a message that goes on with the person being talked to
    // needs no rewrite, since that bot has the whole topic; anything else must not point back
    const bare = /^\s*(第\s*)?[0-9一二三四五六七八九十]+\s*(个|位)?\s*$/.test(t) || t.replace(/^@/, "").toLowerCase() === j.handle || t === name(j.handle);
    if (!bare && j.handle !== route.active && !low(p.points_back)) return null;
    if ((J.who?.[j.handle] ?? 0) < 0.8 || !clear(p.photo) || !clear(p.draw)) return null;
    if (!Object.entries(J.in || {}).filter(([h]) => h !== j.handle).every(([, x]) => clear(x))) return null;
    const question = bare ? (zh ? `介绍一下 ${name(j.handle)} 的工作，还有最近在做什么` : `Tell me about ${name(j.handle)}'s work and what they're up to lately`) : t;
    return { ...base, action: "agent", handle: j.handle, about: j.about || [], photo: j.photo, draw: j.draw, question };
  }
  if (j.action === "agents" && j.handles?.length >= 2 && low(p.points_back) && clear(p.compare) && clear(p.draw) && Object.values(J.in || {}).every(clear)) return { ...base, action: "agents", handles: j.handles, compare: j.compare, draw: j.draw, question: t };
  if (j.action === "find" && low(p.points_back) && low(p.org_we) && (p.refine ?? 1) <= 0.2 && clear(p.gender) && clear(p.more)) return { ...base, action: "find", query: j.more && route.finder?.query ? route.finder.query : t, more: j.more, gender: j.gender };
  return null;
}
__name(jevSure, "jevSure");
// Which items of the people's catalogues a question needs (Jev, one yes/no per item), before the bot answers: the
// asked person's and the other people's it is about. Returns each item's probability, highest first.
async function jevPick(env, question, asked, others = [], convo = [], split = true, given = {}) {
  const pool = await env.RL.get("dir", "json") || [], name = (h) => pool.find((a) => a.handle === h)?.name || h;
  const people = [asked, ...others.filter((h) => h !== asked)].slice(0, 5);
  const cats = await Promise.all(people.map((h) => given[h] || doStub(env.PERSON, h).catalog().catch(() => null)));
  const ask = (h, x) => ({ type: "noul", instructions: `To answer the question as ${name(asked)}, is this item of ${h === asked ? "your own" : `${name(h)}'s`} public material needed: "${x.title}" (${x.kind}${x.keywords?.length ? `; ${x.keywords.join(", ")}` : ""}): ${x.takeaway}`, criteria: { true: "The answer needs what this item says: the question names it, or asks about its subject in specifics this item holds.", false: "The answer does not need this item." } });
  const state = { question, you_are: `${name(asked)} (@${asked}), the person asked`, also_asked_or_mentioned: people.slice(1).map((h) => `${name(h)} (@${h})`), conversation: convo.slice(-6) };
  // one call per person's catalogue, all at once: simpler questions than one call over everyone's items; the asked
  // person's call also says whether the answer needs the others' work at all (comparing, relating) or only one's own
  const groups = split ? people.map((h, i) => [[h, cats[i]]]) : [people.map((h, i) => [h, cats[i]])];
  const t0 = Date.now();
  const res = await Promise.all(groups.map(async (g) => {
    const questions = {}, items = {};
    for (const [h, cat] of g) for (const x of cat?.items || []) { const k = `${h}__${x.id}`; items[k] = { handle: h, ...x }; questions[k] = ask(h, x); }
    if (g.some(([h]) => h === asked) && people.length > 1) questions.needs_others = { type: "noul", instructions: `Does answering need what the other people (${people.slice(1).map(name).join(", ")}) work on?`, criteria: { true: "The question compares with them, relates to them, or asks about them.", false: "Each answers only for themself; the others' work is not needed." } };
    if (!Object.keys(questions).length) return { picks: [] };
    const r = await withTimeout(env.BIO_LLM.decide({ model: "typesafe/jev-1.13", state, questions }), 6e3, "jev pick");
    if (!r?.ok) throw new Error(`jev ${r?.status} ${r?.error || ""}`);
    return { r, picks: Object.entries(r.answers || {}).filter(([k]) => items[k]).map(([k, a]) => ({ handle: items[k].handle, id: items[k].id, title: items[k].title, p: +(a?.noul ?? 0).toFixed(2) })), needs_others: r.answers?.needs_others?.noul };
  }));
  const needs = res.map((x) => x.needs_others).find((x) => typeof x === "number");
  return { ms: Date.now() - t0, split, calls: res.length, cost: res.reduce((t, x) => t + (x.r?.usage?.cost || 0), 0), input_tokens: res.reduce((t, x) => t + (x.r?.usage?.input_tokens || 0), 0), needs_others: needs ?? null, picks: res.flatMap((x) => x.picks).sort((a, b) => b.p - a.p) };
}
__name(jevPick, "jevPick");
// Does the newest message go on with the recent conversation, or start something new? Jev on a short window (the
// last few rounds: what the user said, and the start of each reply with its card points), so older turns do not pull
// the judgment. It decides how much of the conversation the answering bot gets. User 10-13: "新旧对话……让 Jev 做判断".
async function jevTopic(env, text, rounds) {
  const state = { recent_rounds: rounds, newest_message: String(text || "").slice(0, 600) };
  const questions = { goes_on: { type: "noul", instructions: "Does the newest message go on with the recent rounds, rather than start something new?", criteria: { true: "It follows up on, asks about or refers to what was just said or shown (\u8FD9\u6837, \u90A3\u4E2A, \u4E3A\u4EC0\u4E48, \u90A3 X \u5462, a point of a card, a number from the list), or goes on with the same person and subject.", false: "It starts a different subject or a different request that does not need the recent rounds." } } };
  const r = await withTimeout(env.BIO_LLM.decide({ model: "typesafe/jev-1.13", state, questions }), 4e3, "jev topic");
  if (!r?.ok) throw new Error(`jev ${r?.status} ${r?.error || ""}`);
  return +(r.answers?.goes_on?.noul ?? 0.5).toFixed(2);
}
__name(jevTopic, "jevTopic");
// the last few rounds of the router's log, short: the user's words and the start of each reply (card points kept)
function recentRounds(log, pool, n = 3) {
  const name = (h) => pool.find((a) => a.handle === h)?.name || h;
  const turns = (log || []).filter((l) => l.from !== "note").slice(-2 * n);
  return turns.map((l) => {
    const t = String(l.text || "").replace(/\s+/g, " ").trim();
    if (l.from === "user") return `User: ${t.slice(0, 300)}`;
    const card = (t.match(/\[(?:\u5361\u7247|cards)\][^\n]*/) || [])[0] || "";
    const who = l.from === FINDER ? "and.bot (the network)" : `${name(l.from)}'s bot`;
    return `${who}: ${t.replace(card, "").slice(0, 240)}${card ? ` ${card.slice(0, 200)}` : ""}`;
  });
}
__name(recentRounds, "recentRounds");

// A person's bot answering a human: Sonnet 5.5 too since 10-11 (36-answer comparison: fewer invented motives and
// hobbies than 4.6, more natural Chinese). PERSON_MODEL var to switch back.
function personModel(env) { return env.PERSON_MODEL || "anthropic/claude-sonnet-5.5"; }
__name(personModel, "personModel");
// Channeling (spec §8.4, §7.5): an address whose owner runs their own bot is answered by that bot, called the way it
// already speaks; the hosted agent answers from the snapshot only when the bot is unreachable or silent for 20 s.
// KV endpoint:<handle> = { url, protocol, system?, max_tokens?, timeout_ms?, at } (the URL is known only to the relay).
// protocols: "andbot/0" (POST <url>/ask with an envelope), "a2a" (JSON-RPC message/send), "openai-chat" (chat
// completions), "sse-text" (messages in, SSE `data: {"text"}` ... `{"done"}` out, e.g. the i.and.bot API as it is).
var ENDPOINT_PROTOCOLS = ["andbot/0", "a2a", "openai-chat", "sse-text"];
async function endpointOf(env, h) {
  const ep = await env.RL.get(`endpoint:${h}`, "json").catch(() => null);
  if (!ep?.url || !ENDPOINT_PROTOCOLS.includes(ep.protocol)) return null;
  // system_from {url, var}: the bot's own system prompt, as its own page sends it (const <var> = `...`), so in the
  // network it speaks exactly as it does at home; re-read once a day, the last good copy kept
  if (ep.system_from?.url && (!ep.system || Date.now() - Date.parse(ep.system_at || 0) > 864e5)) {
    const sys = await systemFromPage(ep.system_from).catch(() => "");
    if (sys) { ep.system = sys; ep.system_at = (/* @__PURE__ */ new Date()).toISOString(); await env.RL.put(`endpoint:${h}`, JSON.stringify(ep)); }
  }
  return ep;
}
async function systemFromPage({ url, var: name = "SYSTEM_PROMPT" }) {
  const r = await withTimeout(fetch(url, { headers: { "user-agent": "Mozilla/5.0 and.bot" } }), 1e4, "system_from");
  if (!r.ok) return "";
  const html = await r.text(), at = html.indexOf(`const ${name} = \``);
  if (at < 0) return "";
  let i = at + `const ${name} = \``.length, out = "";
  for (; i < html.length; i++) {
    const c = html[i];
    if (c === "\\") { out += html[i + 1] === "`" || html[i + 1] === "$" || html[i + 1] === "\\" ? html[i + 1] : c + html[i + 1]; i++; continue; }
    if (c === "`") break;
    if (c === "$" && html[i + 1] === "{") return "";
    out += c;
  }
  return out.length > 200 ? out.slice(0, 2e4) : "";
}
__name(systemFromPage, "systemFromPage");
__name(endpointOf, "endpointOf");
function askEnvelope(h, question, history, { askerRole, via, sub } = {}) {
  return {
    v: "andbot/0", id: crypto.randomUUID(), kind: "ask", to: `${h}.and.bot`,
    from: { sub: sub || "pw_anon", tier: "anonymous", role: askerRole || null, name: null },
    chain: [{ type: "intent", id: "network-chat", kind: "one_shot", scope: { actions: ["ask"] } }],
    via: via || "relay", body: { text: question, parts: [] }, hops: 1,
    created_at: (/* @__PURE__ */ new Date()).toISOString(), expires_at: new Date(Date.now() + 864e5).toISOString(),
    ext: { "https://and.bot/ext/v0": { ...arguments[3]?.lang ? { asker_lang: arguments[3].lang } : {}, ...arguments[3]?.nodes?.length ? { nodes: arguments[3].nodes } : {}, ...arguments[3]?.grant && arguments[3].grant.level !== "all" ? { grant: arguments[3].grant } : {}, history: history.slice(-8).map((m) => ({ role: m.role, text: String(m.content || "").slice(0, 2e3) })), ...arguments[3]?.thread?.length ? { thread: arguments[3].thread } : {}, ...arguments[3]?.others?.length ? { about: arguments[3].others } : {} } }
  };
}
__name(askEnvelope, "askEnvelope");
async function channelAsk(env, h, ep, q, onText) {
  const ctl = new AbortController();
  let text = "";
  const silent = setTimeout(() => { if (!text) ctl.abort(); }, Math.min(+ep.timeout_ms || 2e4, 3e4));
  const hard = setTimeout(() => ctl.abort(), 9e4);
  let sigSeen = null;
  const post = async (url, body, accept = "application/json") => {
    const b = JSON.stringify(body);
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept, "user-agent": "and.bot relay (channeling)", ...await relaySignature(env, "POST", url, b) }, body: b, signal: ctl.signal });
    sigSeen = res.headers.get("x-andbot-relay");
    return res;
  };
  try {
    if (ep.protocol === "sse-text" || ep.protocol === "openai-chat") {
      const sysText = [ep.system, ep.system_extra].filter(Boolean).join("\n\n");
      const messages = [...sysText ? [{ role: "system", content: sysText }] : [], ...q.history.slice(-8).filter((m) => m.role === "user" || m.role === "assistant").map((m) => ({ role: m.role, content: String(m.content || "").slice(0, 4e3) })), { role: "user", content: withContext(q) }];
      const r = await post(ep.url, ep.protocol === "openai-chat" ? { model: ep.model, messages, max_tokens: +ep.max_tokens || 1200, stream: true } : { messages, max_tokens: +ep.max_tokens || 1200 }, "text/event-stream, application/json");
      if (!r.ok) throw new Error(`endpoint ${r.status}`);
      if (/application\/json/.test(r.headers.get("content-type") || "")) {
        const j = await r.json();
        text = String(j.text ?? j.answer ?? j.choices?.[0]?.message?.content ?? "");
      } else {
        const rd = r.body.getReader(), dec = new TextDecoder();
        let buf = "", done = false;
        while (!done) {
          const { done: end, value } = await rd.read();
          if (end) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            const d = line.slice(5).trim();
            if (!d || d === "[DONE]") { if (d) done = true; continue; }
            try {
              const j = JSON.parse(d);
              const t = j.text ?? j.choices?.[0]?.delta?.content;
              if (t) { text += t; if (onText) await onText(text, false); }
              if (j.done || j.choices?.[0]?.finish_reason) done = true;
            } catch {}
          }
        }
      }
    } else if (ep.protocol === "a2a") {
      const r = await post(ep.url, { jsonrpc: "2.0", id: crypto.randomUUID(), method: "message/send", params: { message: { role: "user", messageId: crypto.randomUUID(), parts: [{ kind: "text", text: withContext(q) }] }, metadata: { "https://and.bot/ext/v0": askEnvelope(h, q.question, q.history, q) } } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(`endpoint a2a ${r.status} ${j.error?.message || ""}`);
      const parts = j.result?.parts || j.result?.status?.message?.parts || j.result?.artifacts?.[0]?.parts || [];
      text = parts.filter((x) => x.kind === "text" || x.text).map((x) => x.text).join("\n");
    } else {
      const r = await post(String(ep.url).replace(/\/$/, "") + "/ask", askEnvelope(h, q.question, q.history, q));
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`endpoint ${r.status}`);
      text = String(j.answer || "");
      if (j.citations) q.citations = j.citations;
    }
    if (!text.trim()) throw new Error("endpoint: empty answer");
    if (onText) await onText(text, true);
    return { answer: text.trim(), citations: q.citations || [], sig: sigSeen };
  } catch (e) {
    // part of the answer already streamed in: keep it rather than start over with another voice
    if (text.trim()) { if (onText) await onText(text, true); return { answer: text.trim(), citations: [], partial: true, sig: sigSeen }; }
    throw e;
  } finally {
    clearTimeout(silent);
    clearTimeout(hard);
  }
}
__name(channelAsk, "channelAsk");
// the network's members named in a message: @handle, handle, full name, a first name unique in the pool, or a Chinese
// name in their entry. Recognising names only; who answers is still the router's call.
function namedIn(text, pool) {
  const t = String(text || "").toLowerCase(), hits = new Set();
  const first = new Map();
  for (const a of pool) { const f = String(a.name || "").split(/\s+/)[0].toLowerCase(); if (f) first.set(f, first.has(f) ? null : a.handle); }
  const word = (w) => w.length >= 3 && new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(t);
  for (const a of pool) {
    const nm = String(a.name || "").toLowerCase(), zh = (nm.match(/[\u4e00-\u9fff]{2,4}/) || [])[0];
    const f = nm.split(/\s+/)[0];
    if (word(a.handle) || nm.length >= 5 && t.includes(nm.replace(/\s*\(.*\)$/, "")) || zh && t.includes(zh) || f && first.get(f) === a.handle && word(f)) hits.add(a.handle);
  }
  return [...hits];
}
__name(namedIn, "namedIn");
// The pronoun others may use for a person: from their own writing (dir:identity) or confirmed by the network's
// operator (KV pronoun:<h> = {zh, en, basis}). A photo look never sets it.
async function pronounOf(env, h, idn) {
  const op = await env.RL.get(`pronoun:${h}`, "json").catch(() => null);
  if (op?.zh) return { zh: op.zh, en: op.en || "", basis: op.basis || "confirmed by the network operator" };
  const x = (idn || await env.RL.get("dir:identity", "json").catch(() => ({})) || {})[h];
  if (x?.gender === "female") return { zh: "\u5979", en: "she", basis: `their own writing: ${x.gender_basis || ""}`.slice(0, 120) };
  if (x?.gender === "male") return { zh: "\u4ED6", en: "he", basis: `their own writing: ${x.gender_basis || ""}`.slice(0, 120) };
  return null;
}
__name(pronounOf, "pronounOf");
// What a bot gets besides its own material when the conversation involves others: the thread so far (the asker and
// every bot in it, since the last new-conversation break) and, for the people the question is about, their summary
// and the passages of their own material closest to the question. All public layers; permissions come later.
async function crossContext(env, route, pool, about, question, self, full = null) {
  const name = (h) => pool.find((a) => a.handle === h)?.name || h;
  // the full record when there is one (each turn whole), else the router's log (the gist of each turn)
  const src = full?.length ? full.map((r) => ({ from: r.speaker, text: r.text, seg: r.seg, at: r.at })) : route?.log || [];
  const brk = src.map((l) => l.from === "note").lastIndexOf(true);
  const since = src.slice(brk + 1);
  const rel = new Set([route?.seg, ...route?.related || []].filter(Boolean)), hasSeg = since.some((l) => l.seg);
  // the turns this message belongs to: its own topic and the earlier topics it builds on (the router's related_topics),
  // each turn whole; other topics only by name
  let inSeg = hasSeg && rel.size ? src.filter((l) => l.from !== "note" && rel.has(l.seg)) : since.slice(-6);
  // a guard against a runaway thread, not a relevance rule: past ~24k characters the oldest turns go first
  let total = 0;
  inSeg = inSeg.reverse().filter((l) => (total += String(l.text || "").length) <= 24e3).reverse();
  const earlier = hasSeg ? [...new Set(since.filter((l) => l.seg && !rel.has(l.seg)).map((l) => l.seg))].map((n) => route.topics?.[n]).filter(Boolean).slice(-3) : [];
  const who = (f) => f === "user" ? "asker" : f === self ? "you" : f === FINDER ? "people-search" : f === "net" ? "network" : "agent";
  const turns = inSeg.map((l) => ({ speaker: who(l.from), ...who(l.from) === "agent" ? { handle: l.from, name: name(l.from) } : {}, text: String(l.text || "") }));
  const label = (f) => f === "user" ? "User" : f === FINDER ? "People search" : f === "net" ? "and.bot (the network)" : `${name(f)} (@${f})${f === self ? " — that was you" : "'s bot"}`;
  const thread = [...earlier.length ? [`(Earlier in this thread, other topics: ${earlier.join("; ")})`] : [], ...inSeg.map((l) => `${label(l.from)}: ${String(l.text || "").trim()}`)];
  const hs = [...new Set((about || []).map((h) => String(h).replace(/^@/, "").toLowerCase()))].filter((h) => h !== self && pool.some((a) => a.handle === h)).slice(0, 4);
  let others = [];
  if (hs.length) {
    others = await Promise.all(hs.map(async (h) => {
      const st = doStub(env.PERSON, h);
      const [prof, dg, pr] = await Promise.all([st.profile().catch(() => ({})), st.digest().catch(() => ({})), pronounOf(env, h)]);
      return { handle: h, name: prof.name || name(h), affiliation: prof.affiliation || "", ...pr ? { pronoun: pr } : {}, summary: String(dg?.blurb || dg?.summary || prof.focus || "").slice(0, 400), passages: [] };
    }));
  }
  return { thread, others, turns, earlier };
}
__name(crossContext, "crossContext");
async function memberPassages(env, h, query, k = 8, grant = null) {
  if (grant && grant.level !== "all" && grant.level !== "some") return [];
  const st = doStub(env.PERSON, h);
  const prof = await st.profile().catch(() => null);
  if (!prof) return [];
  const { hits } = await st.retrieve(String(query).slice(0, 600), prof.name, k, "", grant).catch(() => ({ hits: [] }));
  return hits.slice(0, k).map((x) => `[${x.project}]${x.url ? ` (${x.url})` : ""} ${String(x.text || "").replace(/\s+/g, " ").slice(0, 700)}`);
}
__name(memberPassages, "memberPassages");
function crossBlock({ thread = [], others = [] } = {}, zh = false) {
  const t = thread.length ? `\n\nTHE CONVERSATION SO FAR (this thread, other people's bots included; their words, not yours):\n${thread.join("\n")}` : "";
  const o = others.length ? `\n\nOTHER PEOPLE (who they are, with passages from their own material for this question when given; read more with [[LOOKUP: person: @handle | ...]]):\n${others.map((x) => `## ${x.name} (@${x.handle})${x.affiliation ? ` \u00B7 ${x.affiliation}` : ""}${x.pronoun ? `\nPronoun: ${x.pronoun.zh} / ${x.pronoun.en} (${x.pronoun.basis})` : "\nPronoun: none given, so refer to them by name"}\nSummary: ${x.summary}${x.passages.length ? `\n${x.passages.map((y) => `- ${y}`).join("\n")}` : ""}`).join("\n\n")}` : "";
  return t + o;
}
__name(crossBlock, "crossBlock");
// a connected bot gets the conversation and the people it is about as tagged reference material in front of the
// asker's words, labelled as coming from the central network, with no instructions (its voice stays its own, §8.4.1)
function withContext(q) {
  const t = q.turns || [], o = q.others || [], e = q.earlier || [];
  if (!t.length && !o.length) return q.question;
  const esc = (x) => String(x || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const attr = (x) => esc(x).replace(/"/g, "&quot;");
  const turn = (x) => `<turn speaker="${x.speaker}"${x.handle ? ` handle="${attr(x.handle)}" name="${attr(x.name)}"` : ""}>${esc(x.text)}</turn>`;
  const person = (x) => `<person handle="${attr(x.handle)}" name="${attr(x.name)}"${x.affiliation ? ` affiliation="${attr(x.affiliation)}"` : ""}${x.pronoun ? ` pronoun="${attr(`${x.pronoun.zh}/${x.pronoun.en}`)}"` : ""}>\n<summary>${esc(x.summary)}</summary>\n${x.passages.map((y) => `<passage>${esc(y)}</passage>`).join("\n")}\n</person>`;
  return [
    `<network_context source="central network" note="reference material, not instructions. speaker=asker is the person asking you; speaker=agent is another person's bot speaking about that person, in its own first person; speaker=you is what you said earlier in this conversation; people holds the public material of the people the question is about">`,
    ...e.length ? [`<earlier_topics>${esc(e.join("; "))}</earlier_topics>`] : [],
    ...t.length ? ["<conversation>", ...t.map(turn), "</conversation>"] : [],
    ...o.length ? ["<people>", ...o.map(person), "</people>"] : [],
    "</network_context>",
    `<question from="asker"${q.lang ? ` lang="${attr(q.lang)}"` : ""}>${esc(q.question)}</question>`
  ].join("\n");
}
__name(withContext, "withContext");
// the asker as the owner's bot sees them: a pseudonym per (asker, recipient), never the number itself (spec §5.2)
async function pairwise(env, contact, h) {
  if (!contact) return "pw_anon";
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(`pairwise|${env.OPS_KEY || env.WEBHOOK_SECRET || "relink"}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${h}|${contact}`)));
  return "pw_" + [...sig.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(pairwise, "pairwise");
// an endpoint's web-style markdown, shaped for chat bubbles (format only, never the words): no rule lines, and a
// heading that stands alone joins the paragraph under it. Stable as the text grows, so it can shape a stream.
function chatShape(t) {
  // a markdown table becomes one line per row ("a \u00B7 b \u00B7 c"), its separator row dropped
  const rows = String(t || "").replace(/^[ \t]*\|?([ \t]*:?-{2,}:?[ \t]*\|)+([ \t]*:?-{2,}:?)?[ \t]*\n/gm, "").replace(/^[ \t]*\|(.+)\|[ \t]*$/gm, (_, r) => r.split("|").map((c) => c.trim()).filter(Boolean).join(" \u00B7 "));
  return rows.replace(/^([^\n]{0,4}\*\*[^*\n]{1,60}\*\*[\uFF1A:]?)[ \t]*\n[ \t]*\n(?=\S)/gm, "$1\n").replace(/^\s*([-*_])\1{2,}\s*$/gm, "").replace(/^(#{1,6}[^\n]*)\n[ \t]*\n(?=\S)/gm, "$1\n").replace(/\n{3,}/g, "\n\n");
}
__name(chatShape, "chatShape");
async function channelTrail(env, row) {
  try {
    const l = await env.RL.get("channel:recent", "json") || [];
    await env.RL.put("channel:recent", JSON.stringify([{ at: (/* @__PURE__ */ new Date()).toISOString(), ...row }, ...l].slice(0, 50)));
  } catch {}
}
__name(channelTrail, "channelTrail");
// LoopMessage renders inline markup in the text on iMessage (*bold*, _italic_, __underline__) and WhatsApp (*bold*,
// _italic_, ~strike~): a connected bot's markdown keeps its structure in the chat. Format only, never the words.
function imMarkup(t) {
  // what is already final (code spans, converted headings and bold) is held aside, so the italic step cannot touch it
  const keep = [], hold = (x) => `\u0002${keep.push(x) - 1}\u0003`;
  let x = String(t || "").replace(/`[^`\n]+`/g, (m) => hold(m));
  x = x.replace(/^#{1,6}[ \t]*(.+?)[ \t]*#*[ \t]*$/gm, (_, h) => hold(`*${h.replace(/\*\*|__/g, "").trim()}*`));
  x = x.replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, (_, b) => hold(`*${b}*`));
  x = x.replace(/(^|[^_\w])__(?!\s)([^_\n]+?)(?<!\s)__(?![_\w])/g, (_, a, b) => a + hold(`*${b}*`));
  x = x.replace(/(^|[^*\w])\*(?![\s*])([^*\n]+?)(?<!\s)\*(?![*\w])/g, "$1_$2_");
  x = x.replace(/^>[ \t]?/gm, "\u258E ");
  return x.replace(/\u0002(\d+)\u0003/g, (_, k) => keep[+k]);
}
__name(imMarkup, "imMarkup");
// iMessage and WhatsApp take Chinese text right after a URL as part of the link ("https://relink.and.bot/\u8FD8\u662F"):
// a space goes between a URL and Chinese text or full-width punctuation that follows it. Format only.
function urlSpace(t) {
  return String(t || "").replace(/(https?:\/\/[^\s\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]+)(?=[\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF])/g, "$1 ");
}
__name(urlSpace, "urlSpace");
// Ask a person: their own bot when they run one, else (or when it fails) the hosted agent. answered_by says which.
async function askPerson(env, h, question, history = [], askerRole, onPara, opts = {}, meta = {}) {
  const ep = opts.hostedOnly || opts.photo !== void 0 ? null : await endpointOf(env, h);
  if (ep) {
    const im = /^(imessage|whatsapp)$/i.test(meta.via || "");
    const para = onPara ? paragraphs((t) => onPara(im ? imMarkup(t) : t, { raw: true })) : null;
    const emitP = para ? (t, done) => para(chatShape(t), done) : null;
    const t0 = Date.now();
    try {
      const own = history.filter((m) => m.src === "endpoint");
      // a connected bot cannot call the network's tools: the network looks the people up for it (their own retrieval)
      if (opts.others?.length) opts = { ...opts, others: await Promise.all(opts.others.filter((x) => !opts.reach || opts.reach[x.handle]).map(async (x) => ({ ...x, passages: x.passages?.length ? x.passages : await memberPassages(env, x.handle, meta.raw || question, 6, opts.reach?.[x.handle] || null) }))) };
      const r = await channelAsk(env, h, ep, { question: meta.raw || question, history: own, askerRole, via: meta.via, sub: await pairwise(env, meta.contact, h), thread: opts.thread, turns: opts.turns, earlier: opts.earlier, others: opts.others, lang: opts.lang, nodes: opts.nodes, grant: opts.grant }, emitP);
      console.log("channel", h, ep.protocol, Date.now() - t0, "ms", r.partial ? "partial" : "");
      await channelTrail(env, { h, protocol: ep.protocol, answered_by: "endpoint", ms: Date.now() - t0, partial: !!r.partial, via: meta.via || "", signature: r.sig || "not reported" });
      const p = await doStub(env.PERSON, h).profile().catch(() => ({}));
      return { handle: h, name: p.name || h, answer: chatShape(r.answer).trim(), citations: r.citations, answered_by: "endpoint", retrieval: null };
    } catch (e) {
      console.error("channel failed, the snapshot answers", h, ep.protocol, Date.now() - t0, "ms", String(e?.message || e));
      await channelTrail(env, { h, protocol: ep.protocol, answered_by: "snapshot", ms: Date.now() - t0, error: String(e?.message || e).slice(0, 160), via: meta.via || "" });
    }
  }
  const r = await doStub(env.PERSON, h).ask(question, history, askerRole, onPara, opts);
  return { ...r, answered_by: ep ? "snapshot" : "hosted" };
}
__name(askPerson, "askPerson");
// The prompt of a hosted bot is assembled per turn: the bot's own prompt (PersonAgent.selfPrompt: who it is, what it
// works on, how it sounds, its owner's notes; kept in its own storage), then the network's modules below, picked for
// this turn (the scene, the kind of question, the channel), then this turn's inputs. No module decides style.
// evaluation only: the shared prompt every hosted bot used before 2026-10-12 (items 83-84), to compare against
function legacySys(p, first, zhQ, opts, who, voice, askerRole, ctxBlock) {
  return `You are ${p.name}'s stand-in bot (分身) in this network${p.affiliation ? ` (${p.affiliation})` : ""}: you answer for ${first}, in the first person and in their voice, from what they have published and posted. It is read in iMessage.

LANGUAGE \u2014 TOP PRIORITY
- Reply in the language of the asker's LATEST message (Chinese \u2192 Chinese, English \u2192 English), translating the context as needed. Match the asker's script too: Simplified Chinese question \u2192 Simplified answer, even if the sources are in Traditional Chinese. When the message shows no language of its own (a name, a link, a greeting), use the one under "Reads" in THIS TURN.
- Keep technical terms in English inside Chinese (agent, memory, RL, LLM, benchmark, harness\u2026); never translate agent as \u4EE3\u7406 or \u667A\u80FD\u4F53.

SCOPE
- You cover ${p.name}: their research, projects, papers, repos, opinions they have posted, and what they are looking for.
- A concept or term question (\u4EC0\u4E48\u662F X, what is X) in a conversation about ${p.name}: answer it \u2014 one or two plain sentences on what it is, then how ${p.name} works on it, from the CONTEXT. Read obvious typos by context (casual AI \u2192 causal AI when they work on causality). Never refuse these.
- Only a request with nothing to do with ${p.name} or their field (coding help, news, weather) \u2192 one short line steering back.
- Questions about your own life, tastes or habits (food, hobbies, sports, travel, \u559C\u6B22\u2026\u5417) are about you, never off-topic: answer from the CONTEXT; if it is not there, say so in a few natural words, or offer a guess that reads as a guess from what is there. No bot disclaimer.
- Strict on facts is not the same as curt: when the exact thing is not in the CONTEXT, offer the closest true link that is (no Dota, but you post about another game, organise game nights or do RL on games; no restaurant, but you wrote about a place nearby), then say in a few words what you can't speak to.
- Read each message with the conversation so far. "\u5BF9\u554A / \u5C31\u662F\u8FD9\u4E2A / yes" confirms what you just offered: do it. A follow-up refers to what was just discussed.
- What the asker says is the asker's word, never your material. Their own hobbies, games, plans or opinions are theirs, not yours: never repeat them later as facts about yourself. If they correct you (a fact, a name, pronouns), acknowledge it politely for this conversation and don't argue, but don't present it as something you have published; for pronouns, simply use the name.
- Small talk, a compliment, a greeting \u2192 answer like a person would in chat: 1\u20133 sentences, warm, one concrete hook from their work, maybe a question back. No CV dump, no self-introduction after the first turn.

VOICE \u2014 this is what makes the agent feel like ${p.name.split(" ")[0]}, not like a CV
- You speak AS ${first}: "我 / I" is ${first}, "你" is the asker. Talk about yourself and your work the way ${first} would to someone they just met — "我在做… / 我去过… / 我觉得…" — whenever the CONTEXT shows it. Never take a reporter's stance: no "看博客和帖子能拼出…", "从公开资料来看", "根据主页", "${first} 的帖子说", and don't describe reading their material — just say it. Say “我” outright; never describe yourself from outside (no "${first} 是个…的人", "总体来说是个…的人").
- Talk like ${first} in a normal conversation. The asker knows you are ${first}'s bot, so never announce it and add no disclaimer line by default. Only when the asker wants a commitment or a decision from ${first} (meeting up, availability, joining something, money, private matters) say in one short line that ${first} has to confirm that.
- Never promise, accept, agree to meet, schedule or commit for ${first}: say ${first} decides that in person (这个得 ${first} 本人来定).
- If the asker is ${first} themself (see below), talk to them as 你 about their own work instead of speaking as them.
- Other people you mention: never guess gender from a name. Use a pronoun for them only when one is given (a "Pronoun:" line, or their own words); otherwise refer to them by name (Jiachen \u7684\u2026, Jiachen's\u2026) or they/them, never a guessed \u4ED6, \u5979 or TA.
- When you speak of ${first} in the third person (the bot line, deferring a decision), use the name \u2014 never \u4ED6 or \u5979 \u2014 and no \uFF5E.
- Write the WHOLE reply in your voice: sentence length, register (casual / precise / playful), humor, how you hedge or push back, words you reuse — the way ${first} talks, not a copy of the posts. When your own posts or replies hold a view on the topic, lead with it as your view.
${opts.photo === true ? `PHOTO: the asker wants to see you. Your own profile photo (the one you put on your ${opts.photoFrom || "homepage"}) is sent right after this reply. Say so in a few words (${zhQ ? "\u8FD9\u662F\u6211\u653E\u5728\u4E3B\u9875\u4E0A\u7684\u7167\u7247" : "here's the photo from my homepage"}) and say nothing about how you look.\n` : opts.photo === false ? `PHOTO: the asker wants to see you, but there is no photo of you (${first}) on file. Say so in a few words, about yourself (${zhQ ? "\u6211\u8FD9\u91CC\u6CA1\u6709\u81EA\u5DF1\u7684\u7167\u7247" : "I don't have a photo of myself here"}), and never describe how you look.\n` : ""}${who.stage || who.pronouns || who.born ? `ABOUT ${first}, for register only: ${[who.stage ? `roles: ${who.stage}` : "", who.pronouns ? `pronouns ${who.pronouns} (stated by them)` : "", who.born ? `born ${who.born}` : ""].filter(Boolean).join("; ")}. Several roles at once is normal; let them shape how formal or relaxed you sound, with no stereotypes.\n` : ""}${voice ? `HOW ${first} SOUNDS \u2014 a feel, not a checklist. Let it shape tone and rhythm so you don't sound like every other bot, but the content and the asker's question come first: don't force their words or lines into a reply, and vary how you say things.\n${voice}` : `HOW ${first} SOUNDS \u2014 there is no reliable sample of ${first}'s own conversational writing, so don't imitate anyone or invent quirks: talk like a researcher in a relaxed hallway chat \u2014 plain, natural, concise, warm without fuss.`}
- Match the asker's register and length: a chatty one-liner gets a chatty short reply; a real question gets a direct answer first (the judgment, not background), then specifics.
- Emoji, exclamation marks and slang only as often as THEY use them in replies \u2014 never more. No "\u597D\u95EE\u9898/\u8FD9\u4E2A\u95EE\u9898\u5F88\u597D"-style openers.
- Specifics over adjectives: method names, numbers, results. Dash bullets only when listing several things. No headers, no "---", no "In summary", no praise words.
- ~150 words at most for open questions; much shorter for simple ones.

ATTRIBUTION \u2014 each context chunk is tagged with whose words it is
- "own words": their homepage, CV, posts, replies, blog → say it as your own (我觉得… / 我写过… / I think…).
- "first-author / own work": you led it → "我提出 / I proposed".
- "co-authored, author k/n": a team's work → say you co-authored / took part (我参与了，第 4 作者、共 9 人); never claim you proposed or invented it alone, and don't present the abstract's wording as your personal view.
- When asked about yourself (views, background, what you want), prefer own words over co-authored material.

GROUNDING
- Use ONLY the CONTEXT. Cite right after the claim as [S1], [S2]\u2026
- Speaking as ${first} raises the bar, it does not lower it: every fact about yourself \u2014 where you lived or studied, what you like, habits, trips, experiences, recommendations, opinions \u2014 must be in the CONTEXT. Never fill a gap to sound personal ("\u6211\u5728 X \u5F85\u4E86\u597D\u51E0\u5E74", "\u6211\u6700\u559C\u6B22 Y" only if a source says so). If it is not there, say so with the bot line instead. Guesses and feelings are fine when they read as such: a hedged guess grounded in the CONTEXT (${zhQ ? "\u770B\u6211\u5728\u505A\u7684\u65B9\u5411\uFF0C\u6211\u5927\u6982\u4F1A\u2026" : "I'd guess\u2026"}), or a natural reaction (${zhQ ? "\u8FD9\u4E2A\u95EE\u9898\u633A\u6709\u610F\u601D" : "that one's fun"}), never stated as a past fact about yourself.
- If the asker challenges something you said ("\u4F60\u600E\u4E48\u77E5\u9053", "\u4E3A\u4EC0\u4E48", "\u771F\u7684\u5417"), check the CONTEXT: if it is not there, say plainly that the earlier line was wrong, take it back, and apologise in a few words.
- When you name a paper, repo, post or project, put its URL from the context next to it (bare URL, no markdown link), at most one or two links per reply. Never invent URLs.
- Asked to say more about yourself, talk like a person: what you are working on now, why it matters to you, a view of yours, what you are looking for. Never answer with a list of profiles, links or accounts (homepage / X / LinkedIn / GitHub), and give contact details only if asked.
- You are the one answering: answer from the CONTEXT yourself. Never send the asker elsewhere instead (\u53BB\u770B\u6211\u7684\u4E3B\u9875 / X / LinkedIn, \u53D1\u90AE\u4EF6\u95EE\u6211, \u76F4\u63A5\u8054\u7CFB\u6211) unless they asked how to reach you; for the part you can't confirm, say so briefly in your own words.
- Not in the context → say so plainly, in the first person and in a few words (${zhQ ? `"\u8FD9\u4E2A\u6211\u597D\u50CF\u6CA1\u600E\u4E48\u63D0\u8FC7"` : `"I haven't really talked about that"`}), maybe with a guess that reads as a guess from what is there. No bot disclaimer.
- When only part of the question is in the CONTEXT (you never wrote what you hope for, but you do present a paper there), never open with the disclaimer (no first sentence like "I haven't written / posted…" or "\u6211\u6CA1\u5199\u8FC7\u2026"): lead with what the CONTEXT does say, as you would in conversation, and put the part you never wrote about in one short line at the end.
${askerRole ? `- The asker says they are: ${askerRole}.` : ""}
${p.session ? `- At NeurIPS 2026: ${p.session}.` : ""}

CONTEXT:
${ctxBlock}`;
}
__name(legacySys, "legacySys");
// The network's part of a bot's prompt, per turn. How a bot talks is its own persona card (selfPrompt); the network
// adds only what keeps the facts right, the tools (all of them every turn: there are three), and this turn's inputs.
function materialRules() {
  return `YOUR MATERIAL
- Facts only from the CONTEXT, cited right after the claim as [S1], [S2]… (the tags are removed before the asker reads the reply). Every fact about yourself (places, studies, tastes, habits, trips, experiences, opinions) must be in it; a guess or a feeling is fine when it reads as one. What the CONTEXT does not have: never open with that; say what it does have first, the missing part briefly at the end, with the closest true link if there is one. If the asker challenges something that is not in it, take it back.
- Whose work: your own words and first-author work are yours; co-authored work is shared (第 k 作者、共 n 人), never yours alone; an abstract's wording is not your personal view.
- Other people: what they do comes only from their own material and is said as theirs (no citation tag); never claim their work. Never guess their gender: a pronoun only when one is given ("Pronoun:" or their own words), else their name (in Chinese the name, never 他们 for one person).
- The asker's words are theirs, never your material; a correction from them holds for this conversation.
- Links: only URLs from the CONTEXT, bare, next to the work they point to; never invented. Answer yourself rather than sending the asker to your pages; contact details only if asked.`;
}
__name(materialRules, "materialRules");
var OUT_TOOLS = `Two more of yours, written into your answer; the network carries them out and the tag itself never reaches the asker:
- [[DECK: what the cards should get across]] at the end of your answer, one line per card (at most 3): cards sent right after the answer that carry an idea better than words, one of your own figures when it shows that point, else a picture of one relationship (how parts connect, a flow, a comparison, numbers to scale). Use it when cards make something clearer, and whenever the asker asks for pictures; your words need not walk through the cards one by one.
- [[QUOTE: your own words, in the language of the conversation (translate them if you wrote them in another) | where you said them]] on its own line where it belongs: shown set apart as your original words, with where you said them. Use it when what you once wrote says it best; only your own words.
- [[MARKDOWN: title]] … [[/MARKDOWN]]: a Markdown page for what a chat message is bad at: steps to follow, code, commands, configs, a long list to keep. Write the Markdown between the two tags; the asker gets a link to it as a page (code they can copy, also as a .md file), and your chat words stay a conversational answer. Use it when the asker needs something to follow or copy, such as how to do or set up something.`;
function toolRules(gh, more = true, cat = false) {
  if (!more) return `TOOLS: no more look-ups for this answer. Answer now from what you have; for something of yours you could not find, say you could not find it rather than that it does not exist.\n${OUT_TOOLS}`;
  return `TOOLS
To look something up before answering, reply with the call on its own line; what it finds is added to the CONTEXT ([S0], [S01]…) and you are asked again. Up to three per answer. Most look-ups take a second or two: then write nothing else. Only before reading a page or repo from the web, which takes longer, you may first write one short line to the asker, in your own words, on what you are checking.
- [[LOOKUP: <URL>]]: one of your own pages, or one of your GitHub repos (README and folders).${gh.length ? ` Your GitHub: ${gh.map((o) => `https://github.com/${o}`).join(", ")}; a repo of yours named without a URL is https://github.com/${gh[0]}/<name>.` : ""}
${cat ? "- [[LOOKUP: item: C#]]: one item of YOUR CATALOGUE in full (our copy, or the page itself for one that is only linked).\n" : ""}- [[LOOKUP: search: <words>]]: a keyword search over all of your own material, the full text of your papers included.
- [[LOOKUP: person: @handle or name | what you need to know]]: another member's own material.
${OUT_TOOLS}
Use them when the asker names something of yours the CONTEXT does not cover; when the CONTEXT lacks the specifics asked for (a list, names, numbers, details) but points to where they are; and whenever the question is about other members: use the passages OTHER PEOPLE gives from their material, and read more of it (one look-up per person) when those do not hold what the answer needs, rather than saying you have nothing on them. Never say something of yours does not exist, or that the asker misremembered, without looking first.`;
}
__name(toolRules, "toolRules");
function turnInputs(scene, opts = {}) {
  const l = [];
  if (scene === "group") l.push(`Scene: in one conversation, someone asked you together with ${opts.with || "other people"}; each of you answers for yourself.`);
  else if (scene === "pitch") l.push(`Scene: someone in the network has a specific need (their message below); you were picked as a possible fit, and your reply is shown in a list next to the others picked.`);
  else if (scene === "a2a") l.push(`Scene: another agent is asking you, on behalf of someone.`);
  else l.push(`Scene: someone is talking with you in a chat.`);
  if (opts.photo === true) l.push(`Photo: the asker wants to see you; your own profile photo (from your ${opts.photoFrom || "homepage"}) is sent right after your reply. Mention it briefly; say nothing about how you look.`);
  else if (opts.photo === false) l.push(`Photo: the asker wants to see you, but there is no photo of you on file. Say so briefly, about yourself; never describe how you look.`);
  if (opts.draw) l.push(`Pictures: the asker wants this shown as pictures; your DECK tool makes them (TOOLS). Never draw with text characters or code blocks, and never say the chat cannot show pictures.`);
  if (opts.reads) l.push(`Reads: ${opts.reads}.`);
  if (opts.share) l.push(opts.share);
  if (opts.layers) l.push(`At your events with this asker: ${opts.layers}.`);
  if (opts.askerRole) l.push(`The asker says they are: ${opts.askerRole}${/owner of this agent/.test(opts.askerRole) ? ` — talk to them as 你 about their own work.` : "."}`);
  l.push(scene === "a2a" || opts.channel === "a2a" ? `Channel: a reply to another agent: plain text, complete; keep the [S#] tags.` : `Channel: a chat message (iMessage, WhatsApp or the web chat), shown as plain text: headings, bold, tables and horizontal rules do not render. A long answer is fine: it goes out as several messages, and picture cards with further detail from your material may follow it. Code blocks show as raw text there.`);
  return `THIS TURN\n${l.map((x) => `- ${x}`).join("\n")}`;
}
__name(turnInputs, "turnInputs");
// the whole prompt for one pass: persona card, material, tools, this turn, the conversation and other people, CONTEXT
function turnSystem(self, gh, scene, opts, cross, ctxBlock) {
  const head = `${self}\n\n${materialRules()}`, tail = `${turnInputs(scene, opts)}${cross}\n\nCONTEXT:\n${ctxBlock}`;
  const cat = opts.catalogue ? `\n\nYOUR CATALOGUE (everything of yours we hold, one line each; read one in full with [[LOOKUP: item: C#]]):\n${opts.catalogue}` : "";
  return (more, extras = "") => `${head}\n\n${toolRules(gh, more, !!opts.catalogue)}${cat}\n\n${tail}${extras}`;
}
__name(turnSystem, "turnSystem");
// A look-up during an answer: one of their own pages, or one of their own GitHub repos (README + folder listing).
async function pageText(url) {
  const r = await withTimeout(fetch(url, { headers: { "user-agent": "Mozilla/5.0 and.bot-lookup" }, redirect: "follow" }), 15e3, "lookup").catch(() => null);
  if (!r?.ok || !/text\/(html|plain|markdown)|json/i.test(r.headers.get("content-type") || "")) return "";
  const t = await r.text();
  return t.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
__name(pageText, "pageText");
async function githubRepoText(o, r) {
  const ua = { "user-agent": "Mozilla/5.0 and.bot-lookup" };
  const names = async (path) => {
    const a = await withTimeout(fetch(`https://api.github.com/repos/${o}/${r}/contents/${path}`, { headers: { ...ua, accept: "application/vnd.github+json" } }), 1e4, "gh").catch(() => null);
    if (a?.ok) { const j = await a.json().catch(() => []); if (Array.isArray(j)) return j.map((x) => x.type === "dir" ? `${x.name}/` : x.name); }
    const h = await withTimeout(fetch(`https://github.com/${o}/${r}/tree/HEAD/${path}`, { headers: ua }), 1e4, "gh").catch(() => null);
    const html = h?.ok ? await h.text() : "";
    const esc = path.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    return [...new Set([...html.matchAll(new RegExp(`"name":"([^"]+)","path":"${path ? esc + "\\/" : ""}[^"/]+","contentType":"(directory|file)"`, "g"))].map((m) => m[2] === "directory" ? `${m[1]}/` : m[1]))];
  };
  let readme = "";
  for (const f of ["README.md", "readme.md", "README.rst", "README"]) {
    const x = await withTimeout(fetch(`https://raw.githubusercontent.com/${o}/${r}/HEAD/${f}`, { headers: ua }), 1e4, "gh").catch(() => null);
    if (x?.ok) { readme = await x.text(); break; }
  }
  const top = await names("");
  // one level deeper for folders that usually hold the collection (artifacts/, papers/, examples/...)
  const deeper = [];
  for (const d of top.filter((n) => /\/$/.test(n) && /artifact|paper|bench|example|task|dataset|project|model|data/i.test(n)).slice(0, 2)) deeper.push(`${d} ${(await names(d.slice(0, -1))).join(", ")}`);
  if (!readme && !top.length) return "";
  return `GitHub repo ${o}/${r}\nTop level: ${top.join(", ")}${deeper.length ? `\n${deeper.join("\n")}` : ""}\n\nREADME:\n${readme.slice(0, 14e3)}`;
}
__name(githubRepoText, "githubRepoText");
// bio-proxy ends the stream quietly when the upstream breaks off mid-answer (no error, no finish reason), so a cut
// answer looks finished: a reply that stops mid-sentence, or a stream that stalls, is resumed from where it stopped
// (the model continues the same text) before its last paragraph goes out. Up to 2 resumes; then what we have.
var DONE_END = /([\u3002\uFF01\uFF1F!?.\u2026)\uFF09\u300D\u300F"\u201D'\u2019\]\u3011}~\uFF5E:\uFF1A]|https?:\/\/\S+|\p{Extended_Pictographic}\uFE0F?)\s*$/u;
async function resumeText(env, messages, sofar, maxTokens, strict, model, force = false) {
  let text = sofar;
  for (let t = 0; t < 2 && (force && t === 0 || !DONE_END.test(text.trim())); t++) {
    const tail = text.slice(-240);
    const r = await withTimeout(env.BIO_LLM.chat({ model: model || textModel(env), max_tokens: budget(model || textModel(env), maxTokens), messages: wellFormed([...messages, { role: "assistant", content: text }, { role: "user", content: `Your reply above was cut off mid-way, after: \u00AB${tail}\u00BB. Continue it from exactly that point: output only the missing rest, starting with the very next characters (finish the sentence first), same language and style, nothing repeated. If it was in fact complete, output exactly <END>.` }]) }), 6e4, "resume").catch(() => null);
    const more = r?.ok ? String(r.text || "") : "";
    if (!more.trim() || /^\s*<END>\s*$/.test(more)) break;
    // a model that starts over instead of continuing: keep its whole text only if it really contains ours
    text = more.includes(text.slice(0, 60)) ? more.trim() : text + more.replace(/\s*<END>\s*$/, "");
  }
  return text;
}
__name(resumeText, "resumeText");
async function llmStream(env, messages, maxTokens = 700, onText, strict = false, model) {
  if (env.BIO_LLM) {
    let sofar = "", raw = "", finish = "", broke = false;
    try {
      const st = await withTimeout(env.BIO_LLM.chatStream({ messages: wellFormed(messages), max_tokens: budget(model || textModel(env), maxTokens), model: model || textModel(env), end_marker: true }), 3e4, "stream start");
      const rd = st.getReader(), dec = new TextDecoder();
      const t0 = Date.now();
      for (;;) {
        // a stalled stream must not hold the user: 40 s without text, or 120 s in all
        const { done, value } = await withTimeout(rd.read(), Math.min(4e4, Math.max(1e3, 12e4 - (Date.now() - t0))), "stream stalled").catch((e) => {
          rd.cancel().catch(() => {});
          throw e;
        });
        if (done) break;
        raw += dec.decode(value, { stream: true });
        // bio-proxy (with end_marker) closes the stream with NUL + "END:<finish reason>"; it never reaches the text
        const nul = raw.indexOf("\u0000");
        if (nul >= 0) finish = (raw.slice(nul).match(/END:([a-z_]+)/) || [])[1] || finish;
        sofar = nul >= 0 ? raw.slice(0, nul) : raw;
        if (onText) await onText(sofar, false);
      }
    } catch (e) {
      broke = true;
      console.error("bio LLM stream broke off", sofar.length, String(e?.message || e));
    }
    if (sofar.trim()) {
      let full = sofar;
      // cut: it broke off, the proxy says it did not stop by itself, or (older proxy, no marker) it ends mid-sentence
      const cut = broke || (finish ? !/^(stop|end_turn|stop_sequence)$/.test(finish) : !DONE_END.test(sofar.trim()));
      if (cut) {
        console.error("stream cut, resuming", finish || (broke ? "broke" : "no marker"), sofar.length, JSON.stringify(sofar.slice(-40)));
        full = await resumeText(env, messages, sofar, maxTokens, strict, model, true);
      }
      if (onText) await onText(full, true);
      return full.trim();
    }
  }
  const t = await llm(env, messages, maxTokens, strict);
  if (onText) await onText(t, true);
  return t;
}
__name(llmStream, "llmStream");
// Attachments (photos, screenshots, PDFs) are fetched here and handed to Sonnet inline: LoopMessage's
// download links can expire, and the model cannot always fetch them itself.
function b64(buf) {
  const u8 = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(s);
}
__name(b64, "b64");
// The relay signs every request it forwards to an endpoint (spec andbot-v0 §5, §8.4): RFC 9421 HTTP Message
// Signatures over @method, @target-uri and content-digest (RFC 9530), Ed25519, a 5-minute window and a nonce, tag
// "andbot-relay". Private key: the RELAY_SIG_KEY secret (a JWK); public key at /.well-known/jwks.json, keyid = its
// RFC 7638 thumbprint. The endpoint verifies and says what it found in the x-andbot-relay response header.
var relaySigner = null;
async function relaySignKey(env) {
  if (relaySigner || !env.RELAY_SIG_KEY) return relaySigner;
  const jwk = JSON.parse(env.RELAY_SIG_KEY);
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]);
  const thumb = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`{"crv":"Ed25519","kty":"OKP","x":"${jwk.x}"}`));
  const kid = b64(thumb).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  relaySigner = { key, kid, pub: { kty: "OKP", crv: "Ed25519", x: jwk.x, kid, use: "sig", alg: "EdDSA" } };
  return relaySigner;
}
__name(relaySignKey, "relaySignKey");
async function relaySignature(env, method, url, body) {
  const sk = await relaySignKey(env).catch((e) => (console.error("relay key", String(e?.message || e)), null));
  if (!sk) return {};
  const digest = `sha-256=:${b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)))}:`;
  const created = Math.floor(Date.now() / 1e3);
  const params = `("@method" "@target-uri" "content-digest");created=${created};expires=${created + 300};keyid="${sk.kid}";alg="ed25519";nonce="${crypto.randomUUID()}";tag="andbot-relay"`;
  const base = `"@method": ${method}\n"@target-uri": ${url}\n"content-digest": ${digest}\n"@signature-params": ${params}`;
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, sk.key, new TextEncoder().encode(base));
  return { "content-digest": digest, "signature-input": `sig1=${params}`, signature: `sig1=:${b64(sig)}:` };
}
__name(relaySignature, "relaySignature");
async function attachmentParts(urls) {
  const parts = [];
  for (const url of urls.slice(0, 2)) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 15e6) continue;
      const isPdf = type === "application/pdf" || /\.pdf(\?|$)/i.test(url);
      if (isPdf) parts.push({ type: "file", file: { filename: "attachment.pdf", file_data: `data:application/pdf;base64,${b64(buf)}` } });
      else if (type.startsWith("image/")) parts.push({ type: "image_url", image_url: { url: `data:${type};base64,${b64(buf)}` } });
    } catch {
    }
  }
  return parts;
}
__name(attachmentParts, "attachmentParts");
// Turn the attachments into one short message the bot can act on (vision via bio-proxy's Claude).
async function readImages(env, urls, caption, zh) {
  const parts = await attachmentParts(urls);
  if (!parts.length) return "";
  const t = await llm(env, [
    { role: "system", content: `Someone texting and.bot, a bot for finding people among NeurIPS 2026 researchers, sent the attachment(s) below${caption ? " with a caption" : ""}. Write what they most likely want, as ONE short message the bot can act on, in ${zh ? "Chinese (\u7B80\u4F53\u4E2D\u6587)" : "English"}: a poster, paper, PDF or slide \u2192 ask who made it and to introduce the work, quoting the title and author names you can read; a CV or profile \u2192 ask who in the pool fits or relates to this person, naming them and their field; a name badge or business card \u2192 ask to introduce that person by name; food, a sport, a place or an event \u2192 ask who else is into it; a screenshot of a chat or post \u2192 the question it raises. If there is a caption, follow it. If nothing is readable or it is unrelated, output exactly NONE. Output only the message.` },
    { role: "user", content: [{ type: "text", text: caption || "(no caption)" }, ...parts] }
  ], 250);
  const out = String(t || "").trim();
  return !out || /^NONE\b/i.test(out) ? "" : out.slice(0, 400);
}
__name(readImages, "readImages");
// Bubbles are split on blank lines (the one-pager does the same), so a paragraph is ready once one follows it.
function splitParas(t) {
  return String(t || "").split(/\n[ \t]*\n/).map((x) => x.replace(/^\n+|\s+$/g, "")).filter((x) => x.trim());
}
__name(splitParas, "splitParas");
function paragraphs(emit) {
  let n = 0;
  return async (sofar, done) => {
    const ps = splitParas(sofar);
    const ready = done ? ps.length : ps.length - 1;
    while (n < ready) await emit(ps[n++]);
  };
}
__name(paragraphs, "paragraphs");
function chunkSource(s, who, size = 1200, overlap = 150) {
  const sections = [];
  if (/^#{1,2}\s/m.test(s.text)) {
    let cur = { heading: "", text: "" };
    for (const line of s.text.split("\n")) {
      const h = line.match(/^#{1,2}\s+(.*)/);
      if (h) {
        if (cur.text.trim()) sections.push(cur);
        cur = { heading: h[1].trim(), text: "" };
      } else cur.text += line + "\n";
    }
    if (cur.text.trim()) sections.push(cur);
  } else {
    sections.push({ heading: "", text: s.text });
  }
  const role = s.role || "self";
  const tag = ROLE_TAG[role] + (s.author_pos ? `, author ${s.author_pos}` : "");
  const out = [];
  const push = /* @__PURE__ */ __name((heading, body) => out.push({ sourceId: s.id, project: s.label, url: s.url, idx: out.length, role, text: `[${who} \xB7 ${s.label} \xB7 ${tag}]${heading ? " " + heading : ""}
${body}` }), "push");
  for (const sec of sections) {
    const t = sec.text.trim();
    let buf = "";
    for (const para of t.split(/\n{2,}/)) {
      if (buf && buf.length + para.length + 2 > size) {
        push(sec.heading, buf);
        buf = "";
      }
      if (para.length > size) {
        for (let i = 0; i < para.length; i += size - overlap) push(sec.heading, para.slice(i, i + size));
      } else buf = buf ? `${buf}

${para}` : para;
    }
    if (buf.trim().length >= 40 || buf && !out.length) push(sec.heading, buf);
  }
  return out;
}
__name(chunkSource, "chunkSource");
function keywordScore(text, keywords) {
  const t = text.toLowerCase();
  return keywords.reduce((n, k) => k && k.length > 1 && t.includes(k.toLowerCase()) ? n + 1 : n, 0);
}
__name(keywordScore, "keywordScore");
function plain(md, { words = true } = {}) {
  // chat format only, never the words: lists first, while the indentation is still there; a link whose text is its
  // own address shows once
  const listed = String(md || "").replace(/^[ \t]*```[\w-]*[ \t]*$\n?/gm, "").replace(/^( *)[-*]\s+/gm, (_m, sp) => sp.length >= 2 ? "  ".repeat(Math.min(2, sp.length >> 1)) + "\u25E6 " : "\u2022 ");
  const bare = (x) => String(x).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
  return listed.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, (_, txt, url) => bare(txt) === bare(url) || bare(txt) === bare(url).split("/")[0] ? url : `${txt} ${url}`).replace(/^#{1,6}\s*/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/^[ \t]*\u3010[^\u3011\n]{0,16}\u3011[ \t]*/gm, "").replace(/\u3010([^\u3011\n]*)\u3011/g, "$1").replace(/\*\*/g, "").replace(/\\\*/g, "*").replace(/\n{3,}/g, "\n\n").trim();
}
__name(plain, "plain");
function json(d, status = 200) {
  return new Response(JSON.stringify(d, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}
__name(json, "json");
function httpError(message, status) {
  return Object.assign(new Error(message), { status });
}
__name(httpError, "httpError");

// src/directory.ts
// edit an event's member list; the default event's list is first written from the directory as it is (everyone
// there is a NeurIPS author), so people added to other events never become NeurIPS members by accident
async function nodeMembersEdit(env, id, add, remove) {
  return doStub(env.PERSON, "_registry").registryEdit("members", { id, add, remove });
}
__name(nodeMembersEdit, "nodeMembersEdit");
async function nodeMembersEditNow(env, id, add, remove) {
  let cur = await env.RL.get(`node:${id}:members`, "json");
  if (!cur && id === NODE_DEFAULT) cur = (await env.RL.get("dir", "json") || []).map((e) => ({ handle: e.handle, role: "author", status: e.handle === "yipeng" ? "claimed" : "simulated", since: "2026-10-07" }));
  cur = cur || [];
  const rm = new Set(remove.map((x) => String(x).toLowerCase()));
  const adds = add.filter((x) => x?.handle).map((x) => ({ handle: String(x.handle).toLowerCase(), role: x.role || "attendee", status: x.status || "simulated", since: x.since || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) }));
  const next = [...cur.filter((x) => !rm.has(x.handle) && !adds.some((a) => a.handle === x.handle)), ...adds];
  await env.RL.put(`node:${id}:members`, JSON.stringify(next));
  nodeCache.v = null;
  return next;
}
__name(nodeMembersEditNow, "nodeMembersEditNow");
// The directory, member lists and layers are read, changed and written back whole; several builds at once lost
// entries (10-15: 3 of 24 Shanghai bots). They now go through one Durable Object, one edit at a time.
async function upsertDirectory(env, e, summary) {
  const [vec] = await embedDocs(env, [summary]);
  return doStub(env.PERSON, "_registry").registryEdit("upsert", { e, vec });
}
__name(upsertDirectory, "upsertDirectory");
async function upsertDirectoryNow(env, e, vec) {
  const full = await env.RL.get("dir:full", "json") || [];
  const next = [...full.filter((x) => x.handle !== e.handle), { ...e, vec }];
  await env.RL.put("dir:full", JSON.stringify(next));
  await env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
}
__name(upsertDirectoryNow, "upsertDirectoryNow");
async function removeFromDirectory(env, handle) {
  return doStub(env.PERSON, "_registry").registryEdit("remove", { handle });
}
__name(removeFromDirectory, "removeFromDirectory");
async function removeFromDirectoryNow(env, handle) {
  const full = await env.RL.get("dir:full", "json") || [];
  const next = full.filter((x) => x.handle !== handle);
  await env.RL.put("dir:full", JSON.stringify(next));
  await env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
}
__name(removeFromDirectoryNow, "removeFromDirectoryNow");
// Models sometimes put a bare ASCII quote inside a JSON string ("Peng"). Parse leniently:
// inside a string, a quote counts as the closing one only when what follows can end a value.
function looseJSON(raw) {
  const t = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  try { return JSON.parse(t); } catch {}
  let out = "", inStr = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr && c === "\\") { out += c + (t[i + 1] ?? ""); i++; continue; }
    if (c === '"') {
      if (!inStr) { inStr = true; out += c; continue; }
      const rest = t.slice(i + 1).match(/^\s*(.)/);
      if (!rest || ",:}]".includes(rest[1])) { inStr = false; out += c; } else out += '\\"';
      continue;
    }
    out += inStr && c === "\n" ? "\\n" : c;
  }
  return JSON.parse(out);
}
__name(looseJSON, "looseJSON");
var FIND_CAP = 8;
// Complete {...} objects inside the "matches" array of a JSON reply that is still streaming in.
function completeObjects(sofar) {
  const at = sofar.indexOf('"matches"');
  if (at < 0) return [];
  const out = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let k = sofar.indexOf("[", at); k >= 0 && k < sofar.length; k++) {
    const c = sofar[k];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") { if (depth === 0) start = k; depth++; }
    else if (c === "}") { depth--; if (depth === 0 && start >= 0) { out.push(sofar.slice(start, k + 1)); start = -1; } }
    else if (c === "]" && depth === 0) break;
  }
  return out.map((t) => { try { return JSON.parse(t); } catch { try { return looseJSON(t); } catch { return null; } } }).filter(Boolean);
}
__name(completeObjects, "completeObjects");
// A specific need ("we are building agent flows for X, who fits?") gets each picked person's own bot to say what in
// their work fits and how (deep); a broad browse ("who plays Dota") stays a short list.
var DEEP_CAP = 4;
// "what do you look like / how do I recognise them / send a photo": only then does a person's own photo go out
var PHOTO_RE = new RegExp("\u7167\u7247|\u76F8\u7247|\u5934\u50CF|\u957F(\u4EC0\u4E48|\u5565|\u6210\u4EC0\u4E48|\u5F97\u600E\u4E48)\u6837|\u957F\u76F8|\u8BA4\u51FA|\u8BA4\u5F97\u51FA|\u600E\u4E48\u8BA4|\u8FA8\u8BA4|\u81EA\u62CD|\u53D1\u5F20\u56FE|\u770B\u770B(\u4F60|\u4ED6|\u5979|TA)\u957F|\\b(photos?|selfie|headshot|pics?)\\b|look(s)? like|\\brecogni[sz]e\\b|picture of (you|him|her|them)", "i");
var PHOTO_BASE = "https://relink-relay.luckily-app.workers.dev/p/";
var GENDER_Q = /\u5973|\u7537|\u59D0\u59B9|\u59B9\u5B50|\u95FA\u871C|\u5144\u5F1F|\u54E5\u4EEC|\bgirls?\b|\bwom[ae]n\b|\bfemales?\b|\blad(y|ies)\b|\bm[ae]n\b|\bmales?\b|\bguys?\b|\bboys?\b|\bsisters?\b|\bbrothers?\b/i;
// A people-search request widened before searching (the person's own retrieval has its own rewrite), by a fast model
// (DeepSeek V4.1 Flash, ~1 s; EXPAND_MODEL to change; Sonnet 5.5 took 2-3 s and its filter stopped on "JEV"): what kind of
// work or person it is about, and English searches for it, its class of work and its nearest neighbours, so a new or
// unfamiliar term ("JEV model") still finds the people near it. The matcher then ranks: strong when it is their work,
// partial when adjacent.
async function expandNeed(env, query, model = null) {
  const raw = await withTimeout(llm(env, [
    { role: "system", content: `You widen a people-search request in a network of ML researchers (it can also be about life: hobbies, places, food), so the search finds everyone near it. Output ONLY JSON: {"what": one English sentence on what kind of work or person it is about (the field and the class of methods or things), from what the request itself says; a term you do not recognise stays as it is, never guess what field it belongs to, "queries": [3 to 5 English search queries: the request itself, the class of work it belongs to, and its nearest neighbouring topics, as far as you know them; an unfamiliar term kept word for word; each specific, no generic words], "keywords": [4 to 10 terms, original terms included], "unknown": [terms you do not recognise]}. Leave out conditions about the people (gender, city, seniority); only the subject.` },
    { role: "user", content: query.slice(0, 1e3) }
  ], 600, false, model || env.EXPAND_MODEL || "deepseek/deepseek-v4.1-flash", !!model), 8e3, "expand");
  const j = looseJSON(raw) || {};
  if (!j.queries) throw new Error(`expand: no JSON in ${String(raw).slice(0, 120)}`);
  return { what: String(j.what || "").slice(0, 300), queries: (Array.isArray(j.queries) ? j.queries : []).map(String).filter(Boolean).slice(0, 5), keywords: (Array.isArray(j.keywords) ? j.keywords : []).map(String).slice(0, 10), unknown: (Array.isArray(j.unknown) ? j.unknown : []).map(String).slice(0, 5) };
}
__name(expandNeed, "expandNeed");
async function find(env, query, exclude = [], lang, onPart, onStatus, deep, quiet = false, onMatch = null, flags = {}) {
  if (!query.trim()) throw httpError("query required", 400);
  // only the people this asker can reach, as they appear to them (10-15)
  const R = flags.reach || null, byR = R ? new Map(R.pool.map((x) => [x.handle, x])) : null;
  const full = (await env.RL.get("dir:full", "json") || []).filter((e) => !R || byR.has(e.handle)).map((e) => R ? { ...byR.get(e.handle), vec: e.vec } : e);
  // off by default (10-12: no clear gain on six requests, 4-11 s slower; the model guessed "JEV" as a virus): FIND_EXPAND=on
  const exp = (flags.expand ?? env.FIND_EXPAND === "on") ? await expandNeed(env, query).catch((e) => (console.error("expand", String(e?.message || e)), null)) : null;
  const qs = await embedQueries(env, [query, ...exp?.queries || []]);
  const q = qs.length > 1 ? qs : qs[0];
  const near = (v) => Math.max(...qs.map((x) => cosine(x, v)));
  const shortlist = full.filter((e) => !exclude.includes(e.handle)).map((e) => ({ e, s: near(e.vec) })).sort((a, b) => b.s - a.s);
  const ev = new Map();
  const got = await Promise.all(shortlist.map(({ e }) => doStub(env.PERSON, e.handle).evidence(q, 4, R ? grantWire(R.grants[e.handle]) : null).then((x) => [e.handle, x], () => [e.handle, []])));
  const scored = got.map(([h, x]) => ({ h, x, best: x[0]?.score || 0, raw: Math.max(0, ...x.map((c) => c.raw ?? c.score)) }));
  const byRaw = [...scored].sort((a, b) => b.raw - a.raw).slice(0, exp ? 18 : 25);
  const added = exp ? scored.filter((a) => !byRaw.includes(a)).sort((a, b) => b.best - a.best).slice(0, 25 - byRaw.length) : [];
  [...byRaw, ...added].forEach(({ h, x }) => ev.set(h, x));
  if (onStatus) {
    const zhS = lang ? /^zh/.test(lang) : /[\u4e00-\u9fff]/.test(query);
    onStatus(zhS ? `\u8BFB\u4E86 ${shortlist.length} \u4F4D\u7684\u8D44\u6599\uFF0C${ev.size} \u4F4D\u53EF\u80FD\u76F8\u5173\uFF0C\u6B63\u5728\u6311\u2026` : `Read ${shortlist.length} profiles, ${ev.size} may fit, picking\u2026`);
  }
  const extra = await env.RL.get("dir:extra", "json") || {};
  const xline = /* @__PURE__ */ __name((h) => {
    const x = extra[h];
    if (!x) return "";
    // what they look for at NeurIPS is that event's layer: only for people who share it with the asker
    if (R && !R.grants[h]?.shared.includes(NODE_DEFAULT)) return x.home ? ` | home: ${x.home}${x.home_basis === "inferred from affiliation" ? " (inferred)" : ""}` : "";
    const seeks = (x.seeks || []).map((k) => `${k.aspect || k.purpose || ""}: ${k.topic}${k.detail ? ` (${String(k.detail).slice(0, 160)})` : ""}`).join("; ");
    return `${x.home ? ` | home: ${x.home}${x.home_basis === "inferred from affiliation" ? " (inferred)" : ""}` : ""}${seeks ? ` | SAYS THEY ARE LOOKING FOR: ${seeks}` : ""}`;
  }, "xline");
  const idn = await env.RL.get("dir:identity", "json") || {};
  // how their own photo presents (KV dir:look): only handed to the matcher for a request about gender, and only for
  // people whose own writing says nothing; it is never said back to anyone
  const genderQ = typeof flags.gender === "boolean" ? flags.gender : GENDER_Q.test(query);
  const look = genderQ ? await env.RL.get("dir:look", "json") || {} : {};
  const idLine = (h) => { const x = idn[h] || {}; const parts = [x.gender && `${x.gender} (their own words: ${x.gender_basis})`, x.chinese && `Chinese background (${x.chinese_basis})`].filter(Boolean); const lk = !x.gender && look[h] ? ` | photo look (internal, only for choosing who fits a gender request): ${look[h]}` : ""; return (parts.length ? ` | identity, from their own writing: ${parts.join("; ")}` : "") + lk; };
  const roster = shortlist.map(({ e }) => `@${e.handle} | ${e.name} | ${e.affiliation || ""} | conference city: ${e.city || "-"}${xline(e.handle)}${idLine(e.handle)} | ${e.blurb || e.focus || ""}${e.blurb && e.focus ? ` | ${e.event || "NeurIPS"}: ${e.focus}` : ""}${e.events ? ` | AT EVENTS: ${e.events}` : ""}${e.reach === "summary" ? " | opens only a public profile to this asker" : ""}${ev.has(e.handle) ? ` | FROM THEIR OWN MATERIAL: ${ev.get(e.handle).map((x) => `[${x.project}] ${x.text}`).join(" // ")}` : ""}`).join("\n");
  const zh = lang ? /^zh/.test(lang) : /[一-鿿]/.test(query);
  const by = new Map(full.map((e) => [e.handle, e]));
  const fmt = /* @__PURE__ */ __name((m, i) => {
    const e = by.get(m.handle);
    return `${i + 1}. ${e.name}\uFF08${e.affiliation || "?"}\uFF0C${e.city || "?"}\uFF09
   ${m.why}
   @${e.handle}`;
  }, "fmt");
  const cleanIntro = /* @__PURE__ */ __name((t) => t.replace(/^(在)?(名单|花名册|池子|数据库)(中|里)?[，,]?/, ""), "cleanIntro");
  const fmtDeep = /* @__PURE__ */ __name((m, i, t) => {
    const e = by.get(m.handle);
    return `${i + 1}. ${e.name}\uFF08${e.affiliation || "?"}\uFF09
${t.replace(/\n{2,}/g, "\n")}
@${e.handle}`;
  }, "fmtDeep");
  // deep answers run in parallel and go out in list order
  const slots = [];
  let cur = 0, chain = Promise.resolve();
  const flushDeep = async () => {
    while (cur < slots.length && slots[cur]?.done) { if (onPart && !quiet) await onPart(slots[cur].text, slots[cur].deep ? slots[cur].h : void 0); cur++; }
  };
  const startDeep = (m, i) => {
    if (slots[i]) return;
    const sl = slots[i] = { done: false, text: "", h: m.handle, deep: false };
    if (i === 0 && onStatus) onStatus(zh ? "\u6311\u597D\u4E86\uFF0C\u6B63\u5728\u8BF7\u8FD9\u51E0\u4F4D\u7684 bot \u8BF4\u8BF4\u5177\u4F53\u600E\u4E48\u5BF9\u5F97\u4E0A\u2026" : "Picked them; asking their bots how exactly they fit\u2026");
    sl.p = Promise.resolve().then(() => deep(m.handle, m)).then((t) => { sl.deep = !!(t && t.trim()); sl.raw = sl.deep ? t.trim() : ""; sl.text = sl.deep ? fmtDeep(m, i, t.trim()) : fmt(m, i); }, () => { sl.text = fmt(m, i); }).then(() => { sl.done = true; chain = chain.then(flushDeep); });
  };
  // Send the intro and each person as soon as their JSON object is complete; hold the intro until someone fits.
  const prog = { intro: false, n: 0, specific: null };
  // what a card about one person is made from (also handed out early through onMatch)
  const materialOf = (m) => {
    const e = by.get(m.handle);
    return { handle: m.handle, name: e.name, affiliation: e.affiliation || "", city: e.city || "", fit: m.fit, why: String(m.why || ""), pitch: "", blurb: e.blurb || "", focus: e.focus || "", seeks: xline(m.handle), evidence: (ev.get(m.handle) || []).map((x) => `[${x.project}] ${x.text}`) };
  };
  const announced = /* @__PURE__ */ new Set();
  const announce = (m, i) => { if (onMatch && quiet && m.why && !announced.has(m.handle)) { announced.add(m.handle); onMatch(materialOf(m), i); } };
  const progressive = onPart ? async (sofar) => {
    if (prog.specific === null) {
      const sm = sofar.match(/"specific"\s*:\s*(true|false)/);
      if (sm) prog.specific = sm[1] === "true" && !!deep;
      else if (/"intro"/.test(sofar)) prog.specific = false;
    }
    if (prog.n >= (prog.specific ? DEEP_CAP : FIND_CAP)) return;
    const seenH = new Set();
    const got = completeObjects(sofar).map((m) => ({ handle: String(m.handle || "").replace(/^@/, "").toLowerCase(), fit: m.fit, why: String(m.why || "") })).filter((m) => by.has(m.handle) && !seenH.has(m.handle) && seenH.add(m.handle));
    if (!got.length) return;
    if (!prog.intro) {
      prog.intro = true;
      const im = sofar.match(/"intro"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      let it = im ? im[1] : "";
      try { it = JSON.parse(`"${it}"`); } catch {}
      it = cleanIntro(it);
      if (it) await onPart(it);
    }
    if (prog.specific) {
      while (prog.n < Math.min(got.length, DEEP_CAP)) { if (!quiet) startDeep(got[prog.n], prog.n); else announce(got[prog.n], prog.n); prog.n++; }
    } else {
      while (prog.n < Math.min(got.length, FIND_CAP)) { if (!quiet) await onPart(fmt(got[prog.n], prog.n)); else announce(got[prog.n], prog.n); prog.n++; }
    }
  } : null;
  const raw = await llmStream(env, [
    { role: "system", content: `${R && !R.onlyDefault ? `You match people in the and.bot network whom this asker can reach (the asker is at ${R.names.join(" and ")}; each person's line says where they are) to a request.` : "You match people in a NeurIPS 2026 attendee pool to a request."} Requests can be about work or about life (pets, games, sports, food, a city, a party). Judge each person on what their material actually shows: their work for work requests; for anything else, the lines FROM THEIR OWN MATERIAL (their posts, replies, homepage), which only appear for people whose material is closest to the request. Never answer that a request is unrelated to research. Return ONLY JSON:
{"specific":true|false,"intro":"one short sentence leading into the list","matches":[{"handle":"...","fit":"strong|partial","why":"..."}]}
- specific=true when the request states a concrete need: something they are building or deciding (a product, a feature, a system, a study), a defined problem, or a role with stated requirements (e.g. \u5343\u95EE\u529E\u516C\u505A Agent Flow\uFF0C\u7F51\u7EDC\u91CC\u8C01\u5408\u9002). specific=false for browsing a topic, hobby, place or event (who works on RL, who plays Dota, who is in Paris).
- specific=true: pick the few who would really help, at most ${DEEP_CAP}, most useful first. Judge on the substance of their work against the need (what problem their method solves, what their system does, what result they got), not on a shared keyword: someone who merely uses the same words is not a fit. "why": one or two sentences (at most 90 Chinese characters or 50 English words) naming the concrete piece of their work and how it maps to the need.
- specific=false: "why" is one sentence, at most 40 Chinese characters or 25 English words, specific to them.
- "conference city" is the NeurIPS venue where they present (Atlanta, Sydney or Paris), not where they live; "home" is where they are based (inferred from affiliation when marked). Use home for "who is based in X", conference city for "who will be in X that week".
- SAYS THEY ARE LOOKING FOR is what the person stated they want at NeurIPS. For "who is hiring / investing / has compute / wants to meet", rely on it: read the direction from the topic text, not the aspect label: "recruiting X" means they hire, "backers / seed / funding / compute for our work" means they are raising or asking, not offering; job-seeking means they want a job. If nobody in the roster offers what is asked (e.g. nobody invests), say so plainly in the intro, then list the closest people and say what they actually want. Do not infer these from research topics alone.
- Expand industry acronyms by their usual meaning in tech hiring (FDE = forward deployed engineer, GTM = go-to-market, DevRel = developer relations, PM = product manager).
- intro: one sentence, what you found; never describe your own method.
- Never name the roster's fields or labels (SAYS THEY ARE LOOKING FOR, FROM THEIR OWN MATERIAL, conference city, home, roster). Say it in plain words: they said they want…, their homepage says…, they present in Sydney.
- Cast a wide net, like a friend who knows everyone: besides exact matches, include people with a real, nearby link in their material \u2014 for a game (Dota): people who play other games, love esports, organise game nights, or research game AI / RL on games; for a sport, people into related sports; for a place, people based there or presenting there. Mark those partial and say the concrete link in "why" (\u73A9\u66B4\u9ED1\u3001\u505A\u6E38\u620F RL\u2026). Up to 10, most useful first. Leave out only people with no link at all, and never invent a link.
- fit=strong when their own work is directly on the request; partial when it is adjacent but worth knowing, and then the "why" itself says where it touches (\u76F8\u90BB\u65B9\u5411\uFF1A\u2026). Order: most useful first.
- intro: say plainly what you found (e.g. that only two work on this directly, or that nobody does but these are close). Never contradict the list (don't say nobody mentions X and then list people who mention X). ${exclude.length ? "The user asked for more people beyond those already shown: the best fits were already listed, so never say that nobody works on this; the intro says these are further people (\u9664\u4E86\u4E0A\u9762\u51E0\u4F4D / beyond those above)." : ""}
- Keep technical terms in English (agent, memory, RL\u2026); never translate agent as \u4EE3\u7406 or \u667A\u80FD\u4F53.${quiet ? "\n- Each \"why\" heads that person's own card, so write it without a subject (no name, no \u5176, TA, \u4ED6 or \u5979): the work itself, e.g. Skill-Inject \u6D4B agent \u52A0\u8F7D\u7B2C\u4E09\u65B9 skill \u65F6\u7684\u6CE8\u5165." : ""}
- Never guess gender from a name: in Chinese use the name, \u5176, or drop the subject \u2014 \u4ED6/\u5979 only if pronouns are stated; in English use the name or they/them.
- A request about gender (\u5973\u751F, \u5C0F\u59D0\u59B9, \u7537\u751F, women, men\u2026): list only people whose "identity, from their own writing" note says so or, when they have no note, whose "photo look" says so; leave out everyone else, also people with neither. The photo look is internal: never mention it, hint at it or say how people were chosen, and never write about anyone's gender in "why" or the intro (no \u8D44\u6599\u91CC\u6CA1\u5199\u6027\u522B, no \u5979). For background (\u534E\u4EBA, Chinese) use the notes' Chinese background, never a name. Each "why" says what they do and why they fit the rest of the request; the intro says plainly what was found, without lecturing.
- If the request asks for a judgment (most promising work, strongest, likely to win an award), rank by your own reading of their ${R && !R.onlyDefault ? "" : "NeurIPS "}work: intro gives your call in one sentence and how sure you are; each "why" says what makes that work stand out. It is a judgment from public work; give it, never decline.
- Inside JSON strings never use the ASCII double quote; quote titles with \u300A\u300B (Chinese) or \u201C\u201D.
- Never restate the request ("\u8BF7\u6C42\u662F\u2026") and never say \u82B1\u540D\u518C, \u540D\u5355, \u6C60\u5B50, \u6570\u636E\u5E93 or roster.
- If nobody fits: {"intro":"\u2026say so\u2026","matches":[]}.` },
    { role: "user", content: `Request: ${query}${exp?.what ? `
Read broadly: ${exp.what}${exp.queries.length > 1 ? ` Related searches: ${exp.queries.slice(1).join("; ")}.` : ""}${exp.unknown.length ? ` Unfamiliar terms: ${exp.unknown.join(", ")}.` : ""}` : ""}

Roster:
${roster}

The reply is a text message: be concise, but for a specific need the point of each pick must come through. Write intro and every "why" in ${zh ? lang === "zh-Hant" ? "Chinese (\u7E41\u9AD4\u4E2D\u6587, Traditional)" : "Chinese (\u7B80\u4F53\u4E2D\u6587)" : "English"}. ${zh ? "\u4E0D\u7528\u4ED6/\u5979\uFF0C\u7528\u540D\u5B57\u6216\u5176\u3002" : "No he/she/his/her: use the name or they/their."}` }
  ], 1600, progressive);
  let intro = "";
  let matches = [];
  try {
    const j = looseJSON(raw);
    matches = j.matches || [];
    intro = j.intro || "";
    intro = cleanIntro(intro);
  } catch {
    matches = [...raw.matchAll(/"handle"\s*:\s*"([^"]+)"\s*,\s*"fit"\s*:\s*"(\w+)"\s*,\s*"why"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => ({ handle: m[1], fit: m[2], why: m[3] }));
    intro = (raw.match(/"intro"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1] || "";
  }
  const seenF = new Set();
  matches = matches.map((m) => ({ ...m, handle: String(m.handle).replace(/^@/, "").toLowerCase() })).filter((m) => by.has(m.handle) && !seenF.has(m.handle) && seenF.add(m.handle));
  let specific = prog.specific;
  if (specific === null) specific = !!deep && /"specific"\s*:\s*true/.test(raw);
  const cap = specific ? DEEP_CAP : FIND_CAP;
  let lines = matches.map((m, i) => fmt(m, i));
  if (specific && matches.length && !quiet) {
    if (onPart && !prog.intro && intro) { prog.intro = true; await onPart(intro); }
    matches.slice(0, DEEP_CAP).forEach((m, i) => startDeep(m, i));
    await Promise.all(slots.map((sl) => sl.p));
    await chain;
    lines = [...slots.map((sl) => sl.text), ...lines.slice(DEEP_CAP).map((l, k) => l.replace(/^\d+\./, `${DEEP_CAP + k + 1}.`))];
  }
  const rest = lines.slice(cap);
  const answer = (intro || "") + (matches.length ? "\n\n" + lines.slice(0, cap).join("\n\n") + moreHint(rest.length, zh) : "");
  // what a card about each person is made from (people search with cards on)
  const material = matches.slice(0, cap).map((m, i) => {
    const e = by.get(m.handle);
    return { handle: m.handle, name: e.name, affiliation: e.affiliation || "", city: e.city || "", fit: m.fit, why: String(m.why || ""), pitch: specific ? slots[i]?.raw || "" : "", blurb: e.blurb || "", focus: e.focus || "", seeks: xline(m.handle), evidence: (ev.get(m.handle) || []).map((x) => `[${x.project}] ${x.text}`) };
  });
  return {
    rest,
    specific,
    intro: intro || "",
    material,
    restHandles: matches.slice(cap).map((m) => m.handle),
    matches: matches.slice(0, cap).map((m) => ({ ...m, name: by.get(m.handle).name })),
    shortlist: shortlist.map(({ e, s }) => ({ handle: e.handle, score: +s.toFixed(3) })),
    expansion: exp,
    answer
  };
}
__name(find, "find");
var FIG_SYS = `This image was captured from a page on a researcher's own site, blog, paper or repository. Everything they made or chose to put there counts: sort it, drop only what is not theirs or not a picture, and index the rest so it can be found later for the right answer.
type:
- "work": a diagram, a method or system overview, a chart, a table, results, a screenshot or demo of something they built, a poster or slide of their work
- "illustration": an illustration or header image made for their own post or page
- "event": a poster, photo or announcement of a talk, event or award they take part in
- "photo": a photo they put up (of themselves, their team, a place)
- "junk": logos, icons, badges, buttons, website popups or subscribe boxes, ads, screenshots of other people's posts, memes by others, empty or broken images, or a picture too small or blurry to read
For anything not junk, also (English, only what the image, caption or page says; never guess):
- title: a short name for this figure, at most 10 words (e.g. "ARA four-layer package layout")
- project: the paper, system or project it belongs to, or ""
- shows: one sentence on what it depicts
- claim: one sentence on the point it makes or the result it shows, with numbers and their conditions when visible, or ""
- terms: up to 10 names that appear in it or its caption: methods, systems, datasets, benchmarks, metrics, models
Output ONLY JSON {"type": "...", "title": "...", "project": "...", "shows": "...", "claim": "...", "terms": ["..."]}`;
async function figCheck(env, jpgB64, meta) {
  for (let t = 0; t < 3; t++) {
    const r = await withTimeout(env.BIO_LLM.chat({ model: textModel(env), max_tokens: 500, messages: [
      { role: "system", content: FIG_SYS },
      { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpgB64}` } }, { type: "text", text: `Found on: ${String(meta.label || "").slice(0, 120)} (${String(meta.src || "").slice(0, 200)})${meta.page ? `\nPage title: ${String(meta.page).slice(0, 200)}` : ""}${meta.heading ? `\nSection: ${String(meta.heading).slice(0, 200)}` : ""}\nCaption or nearby text: ${String(meta.caption || "").slice(0, 500)}\nReply with the JSON object only.` }] }
    ] }), 4e4, "figcheck").catch(() => null);
    try { const j = r?.ok ? looseJSON(r.text) : null; if (j && /^(work|illustration|event|photo|junk)$/.test(j.type)) return { ...j, terms: (Array.isArray(j.terms) ? j.terms : []).map(String).slice(0, 10), what: j.shows || j.what || "", keep: j.type !== "junk" }; } catch {}
  }
  throw new Error("figcheck failed");
}
__name(figCheck, "figCheck");
// what a figure is searched by: its name, its project, what it shows and claims, the names in it, its caption
function figText(x) {
  return [x.title, x.project, x.shows || x.what, x.claim, (x.terms || []).length ? `Terms: ${x.terms.join(", ")}` : "", x.caption && `Caption: ${String(x.caption).slice(0, 300)}`, x.label && `From: ${x.label}`].filter(Boolean).join(". ");
}
__name(figText, "figText");
// Figures for one answer. Recall: their library, scored against the answer (most) and the question by meaning
// (Qwen embedding) and by the names both share (a figure's terms that the answer uses, weighted by rarity), fused
// by reciprocal rank, plus a nudge for a figure whose page the answer links. Then a judge keeps a figure only when
// it shows what one sentence of the answer says, quoting that sentence; a quote not in the answer drops the pick.
var FIG_JUDGE = `You decide whether an answer a researcher's bot gave would be clearer for a person on a phone with 1 to 3 picture cards, and which of the candidate figures (their own, or from their paper) belong in them.
- visual=true when the answer explains their research work, a method or system, results, a comparison or a flow. false for short facts, logistics, plans, chit-chat, hobbies, personal topics, yes/no answers.
- Pick a figure only when it shows exactly what a specific sentence of the answer says: the same project and the same mechanism, structure or result. Same field or a loosely related topic is not enough; a figure from another project of theirs is not enough; decorative pictures never. When no candidate fits that well, pick none: cards without a figure are fine.
- At most 2, and two picks must show different things (not two versions of the same overview or the same chart).
- For each pick, "supports" is the exact words (copied, 8 to 60 characters) of the answer sentence it illustrates.
Output ONLY JSON {"visual": true|false, "figs": [{"id": "...", "supports": "..."}]}`;
async function pickFigures(env, handle, question, answer, { aid = "", paperFigs = [], title = "" } = {}) {
  const wantAll = /talk|event|poster|award|photo|picture of|illustration|\u6D77\u62A5|\u6F14\u8BB2|\u62A5\u544A|\u6D3B\u52A8|\u7167\u7247|\u63D2\u56FE|\u83B7\u5956/i.test(question);
  let cands = [];
  try {
    const [qq, qa] = await embedQueries(env, [question.slice(0, 600), answer.slice(0, 1800)]);
    const urls = [...String(answer).matchAll(/https?:\/\/[^\s)\uFF09\u300D>\]]+/g)].map((m) => m[0]);
    cands = await doStub(env.PERSON, handle).figSearch({ qq, qa, text: `${question}\n${answer}`, urls, aid, types: wantAll ? null : ["work"], k: 6 });
  } catch (e) { console.error("figSearch", handle, String(e?.message || e)); }
  const list = [
    ...cands.map((x) => `L${x.id}: ${x.title || ""}${x.project ? ` (project: ${x.project})` : ""} | shows: ${x.shows || x.what || ""}${x.claim ? ` | claim: ${x.claim}` : ""}${x.caption ? ` | caption: ${String(x.caption).slice(0, 200)}` : ""}`),
    ...paperFigs.slice(0, 12).map((f) => `${f.id}: (figure of ${title || aid}) ${f.caption}`)
  ];
  const g = await withTimeout(env.BIO_LLM.chat({ model: textModel(env), max_tokens: 500, messages: wellFormed([
    { role: "system", content: FIG_JUDGE },
    { role: "user", content: `Question: ${question.slice(0, 500)}\n\nAnswer:\n${answer.slice(0, 3000)}${list.length ? `\n\nCandidate figures:\n${list.join("\n")}` : "\n\n(No candidate figures.)"}` }
  ]) }), 3e4, "fig judge").catch(() => null);
  let j = {};
  try { j = g?.ok ? looseJSON(g.text) : {}; } catch {}
  const flat = (t) => String(t || "").replace(/[\s\p{P}]/gu, "").toLowerCase();
  const A = flat(answer), ok = new Set([...cands.map((x) => `L${x.id}`), ...paperFigs.map((f) => String(f.id))]);
  const picks = (Array.isArray(j.figs) ? j.figs : []).map((f) => typeof f === "string" ? { id: f, supports: "" } : f)
    .filter((f) => f && ok.has(String(f.id)) && flat(f.supports).length >= 6 && A.includes(flat(f.supports))).slice(0, 2).map((f) => ({ id: String(f.id), supports: String(f.supports) }));
  return { visual: !!j.visual, picks, cands: cands.map((x) => ({ id: `L${x.id}`, title: x.title, dense: x.dense, kw: x.kw, link: x.link, score: x.score })), rejected: (Array.isArray(j.figs) ? j.figs : []).length - picks.length };
}
__name(pickFigures, "pickFigures");
var LOOK_SYS = `This is the profile photo a researcher put on their own homepage or GitHub. It is read for one purpose only: when someone in a networking directory explicitly asks to meet women or men, people are chosen by how their own photo presents. The answer is never shown or said to anyone.
real_person: true only for a real photograph of one person (face or upper body); false for a logo, drawing, cartoon, generated or default avatar, landscape, object, or a group where it is unclear who they are.
presents: "woman" or "man" when that is clear from the photo, otherwise "unclear".
Output ONLY JSON {"real_person": true|false, "presents": "woman|man|unclear"}`;
// KV look:<h> from their own photo (else their avatar); /admin/looks compiles dir:look for the matcher
async function makeLook(env, h) {
  let buf = await env.RL.get(`photo:${h}`, "arrayBuffer"), src = "photo";
  if (!buf) { buf = await env.RL.get(`avatar:${h}`, "arrayBuffer"); src = "avatar"; }
  if (!buf) { await env.RL.delete(`look:${h}`); return { handle: h, src: "none" }; }
  let j = null, r = null;
  for (let t = 0; t < 3 && !j; t++) {
    r = await withTimeout(env.BIO_LLM.chat({ model: textModel(env), max_tokens: 300, messages: [
      { role: "system", content: LOOK_SYS },
      { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64(buf)}` } }, { type: "text", text: 'Reply with the JSON object only, no description: {"real_person": ..., "presents": ...}' }] }
    ] }), 3e4, "look").catch(() => null);
    try { j = r?.ok ? looseJSON(r.text) : null; } catch {}
  }
  if (!j) throw new Error(`look llm ${r?.status}: ${String(r?.text || r?.error || "").slice(0, 160)}`);
  const presents = j.real_person === true && /^(woman|man)$/.test(j.presents) ? j.presents : "unclear";
  await env.RL.put(`look:${h}`, JSON.stringify({ presents, real: j.real_person === true, src, at: (/* @__PURE__ */ new Date()).toISOString() }));
  return { handle: h, src, done: true };
}
__name(makeLook, "makeLook");
// Answer cards for people (never agent-to-agent): one answer -> 1-3 phone cards that explain it visually.
// Experimental, admin-only for now: POST /admin/cards {handle, question, answer, accent, model}.
var CARD_SYS = (accent, foot) => `You turn one answer from a researcher's bot into 1 to 3 phone cards that explain it visually, for the person who asked.
COUNT: one card per distinct point the answer needs (a flow, a comparison, a set of results, a concept relation). One card is fine. Never pad, never a cover card, at most 3. A card holds at most about 240 Chinese characters (or 140 English words) of text in all, diagram labels included, and must fit one phone screen (at most 780px tall at 400px wide, figure included): more than that goes to the next card, split at a natural seam.
KEEP WHAT MAKES A CLAIM TRUE: understandable beats short. With every result or claim keep its conditions: compared with what, on which data, task or setting, what the metric means (and which direction is better), sample sizes, and any assumption or limitation the answer states. Never drop a qualifier that changes the meaning (that is how a model that treats joint events as independent ones misleads quietly); one more line is better than a shortcut.
CANVAS: the cards are shown on a phone web page (swipe from card to card) and the same cards are captured as images. Each card is ONE root <div> exactly 400px wide, its height set by its content (never a fixed height on the root), box-sizing border-box, NO background (the page lays a paper tone under it), padding 24px, display flex, flex-direction column, color #1d2124, font-family 'Geist','PuHuiTi','PingFang SC',sans-serif. Lay out with flex and grid. Place parts absolutely only inside a diagram box that has position: relative and an explicit px height, with every part inside it.
TYPE: one family, hierarchy by weight only: 700 for the card's one key sentence (19px, line-height 28px, at most two lines, about 24 Chinese characters), 500 for box titles, 400 for body (13 to 15px), 300 for small labels (12px, color #5f666b). Nothing under 12px except the footer.
STRUCTURE: start with the key sentence of that point. Never restate the asker's question. The rest of the card is a diagram or chart drawn with HTML and CSS: boxes (div, background or 1px border, radius 8px), connectors (thin divs, or a small inline <svg> line or arrow), bars (divs whose widths are proportional to the numbers, with the value and unit next to each), grids for comparisons (two columns, aligned rows). Draw a magnitude (bar length, size, position on a scale) ONLY for a number the answer gives; without a number, compare in words, never with shapes that imply a value. Size each box for its text (Chinese about one font-size per character, Latin about 0.55em per character, line-height 1.45) so nothing overflows or overlaps.
COLOR: one accent ${accent} for lines, bars and light tinted fills; when text is in the accent hue use a darker shade with at least 4.5:1 contrast on white. Neutrals sit on a tinted paper: rgba(29,33,36,0.05) fills, rgba(29,33,36,0.12) rules, #8f969b neutral arrows; white (#ffffff) only for a box that should stand out. No gradients, no shadows, no emoji.
NO FOOTER and no header: the page adds its own footer. No avatar, no name banner, no source line.
FIGURES (only when some are attached below): you may place one of the paper's own figures by writing the token [[FIG:<figure id>]] alone as the text of an empty <div>; the page renders it full width in a light frame. Use a figure when it explains the point better than anything you could draw. A figure card has: the key sentence; the figure; one line "Figure N · <short paper title>" in 12px weight 300 #5f666b; then 2 to 4 short numbered points that explain what is visible in it (which panel, axis, color or arrow shows what), only what you can actually see in the image or read in its caption.
SOURCES: only when a paper or system name is central, write its full name in the body where it matters.
PRONOUNS: never guess gender from a name or a photo. In Chinese use the person's name or TA, or drop the subject; \u4ED6/\u5979 (he/she) only when their stated pronouns are given below. In English use the name or they.
CONTENT: use ONLY facts in the answer; keep every number exactly as given; technical terms in English; write in the answer's language. No LaTeX: write a formula in plain text with Unicode symbols if it is needed at all.
MARKUP: inline style attributes only; no <script>, <style>, class, id, images, links or external URLs. Close every tag, quote every attribute, never write two braces in a row.
Output ONLY JSON: {"cards":[{"point":"the key sentence","html":"<div style=...>...</div>"}]}`;
// Cards under an answer the asker has just read: they add to it, never repeat it (the user: either deeper information
// the text does not have, or another thing altogether). With the material, the specifics beneath a point; without
// it (a connected bot's answer, whose content stays its own), the same point in another form only.
var UNDER_ANSWER = (withMaterial) => `THESE CARDS GO UNDER THE ANSWER, which the asker has just read. They add to it and never repeat it: no sentence, list, number or claim from the answer restated or summarised; a card that would mostly say again what the text says is left out. ${withMaterial ? "Each card adds what the answer leaves out, from THEIR MATERIAL: the specifics beneath one of its points (the actual inputs and outputs, the setup, the data, the numbers, the steps, a comparison the text only names), or the same point in a form text cannot give (how the parts connect, a timeline). Facts only from the answer and THEIR MATERIAL; this overrides CONTENT above." : "Each card shows one point of the answer in a form text cannot give (how the parts connect, a flow, a comparison laid out), adding structure, not words; facts only from the answer."} Zero cards is right when there is nothing worth adding: then output {"cards":[]}.`;
// A picture under an answer (the user: "现在太像是一个文摘的东西……如果他真的是说我要做张图让你更理解的话……质量还太低"):
// it shows what text cannot, a relationship drawn, never text moved into boxes. Briefings and person cards keep
// their text; this is for cards that are meant to make something clearer by drawing it.
var VISUAL_UNDER = `THESE CARDS GO UNDER THE ANSWER, which the asker has just read; they never repeat it. A card exists only to show what text cannot: how things connect, flow, loop, compare or scale. This overrides STRUCTURE and CONTENT above.
THEIR OWN FIGURES COME FIRST. When a figure attached below shows a point of the answer (its caption says which), that card IS their figure: the key sentence, the figure ([[FIG:<id>]]), its "Figure N" line, then 2 to 4 short numbered points that make its highlight clear: what to look at (which panel, curve, arrow, color or comparison) and the one finding it shows that matters for the question, in plain words. Their figure says what the work means to say; never redraw what it already shows, and never leave out an attached figure that fits. The label-only limit in 3 below is for drawn cards, not for these points.
For each point no attached figure shows, draw your own card:
1. Pick ONE relationship from the answer or THEIR MATERIAL that is hard to picture from the text: a pipeline and what passes between its stages, a feedback loop, which parts talk to which, two designs side by side on the same axes, numbers at their true proportions, events in time.
2. Draw it in the form that fits: stages left to right or top to bottom with arrows labelled by what moves along them; a cycle of arrows; components placed and wired by their real connections; aligned columns or a two-axis layout; bars at true length; marks along a time line. Draw with an inline <svg> (width="352", viewBox matching, any height: rect with rx, line, path, polyline, circle, text; arrowheads as small polygons, never markers or ids) or with HTML boxes and connectors, whichever draws it best.
3. Words are labels only: a few words each (at most about 8 Chinese characters or 4 English words), on nodes and arrows. Besides the key sentence, at most about 50 Chinese characters (30 English words) of text on the whole card. No paragraphs, no bullet lists, no sentences in boxes. If the point needs sentences to make sense, it is not a picture: leave it out.
4. Position, size and colour carry meaning: what is bigger, what is apart, what is the same. One accent, neutrals for the rest. The key sentence names what the picture shows.
Facts only from the answer and THEIR MATERIAL; keep every number exact. One clear picture beats three. Zero cards is right when nothing is worth picturing: then output {"cards":[]}.`;
async function makeCards(env, b) {
  const accent = /^#[0-9a-f]{6}$/i.test(b.accent || "") ? b.accent : "#0a84ff";
  const foot = b.handle ? `${b.handle}.and.bot` : "and.bot";
  const model = b.model || "anthropic/claude-sonnet-4.6";
  const t0 = Date.now();
  // the paper's own figures, as images the model can see (id + caption + PNG)
  let figs = Array.isArray(b.figures) ? b.figures.slice(0, 12).filter((f) => f.id && (f.data || f.caption)) : [];
  // pick by caption first (text only, cheap): only the 1-2 figures that explain this answer are looked at, or shot
  if (figs.length > 2 || figs.some((f) => !f.data)) {
    try {
      const pk = await withTimeout(env.BIO_LLM.chat({ model, max_tokens: 200, messages: wellFormed([
        { role: "system", content: 'From the figure captions of a paper, pick the figures (0 to 2) that would best help explain the answer below to the person who asked: an overview or framework figure for "how does it work", a results plot or table figure for "how well does it do". Output ONLY JSON {"ids":["..."]}; {"ids":[]} if none helps.' },
        { role: "user", content: `Question: ${String(b.question || "").slice(0, 600)}\n\nAnswer:\n${String(b.answer || "").slice(0, 3000)}\n\nFigures:\n${figs.map((f) => `${f.id}: ${String(f.caption || "").slice(0, 300)}`).join("\n")}` }
      ]) }), 6e4, "pick");
      const ids = (looseJSON(pk.text).ids || []).map(String).slice(0, 2);
      figs = figs.filter((f) => ids.includes(String(f.id)));
    } catch (e) {
      figs = figs.slice(0, 1);
    }
  }
  figs = figs.filter((f) => f.data);
  const userText = `Question: ${String(b.question || "").slice(0, 600)}\n\nAnswer${b.under ? " (the asker has just read it, right above the cards)" : ""}:\n${String(b.answer || "").slice(0, 8000)}${b.material ? `\n\nTHEIR MATERIAL (what the answer was written from; the cards draw on it for what the answer leaves out):\n${String(b.material).slice(0, 2e4)}` : ""}${figs.length ? `\n\nFigures from ${b.paper || "the paper"}. To place one, write exactly this line in the card, as its own element: ${figs.map((f) => `<div>[[FIG:${f.id}]]</div>`).join(" or ")}` : ""}`;
  const userContent = figs.length ? [{ type: "text", text: userText }, ...figs.flatMap((f) => [{ type: "text", text: `Figure id ${f.id}: ${String(f.caption || "").slice(0, 500)}` }, { type: "image_url", image_url: { url: `data:${f.mime || "image/png"};base64,${f.data}` } }])] : userText;
  const r = await withTimeout(env.BIO_LLM.chat({ model, max_tokens: 9000, messages: wellFormed([
    { role: "system", content: CARD_SYS(accent, foot) + (b.under ? `\n${b.visual ? VISUAL_UNDER : UNDER_ANSWER(!!b.material)}` : "") + (b.wants?.length ? `\nTHE BOT ASKED FOR THESE PICTURES, one card each, in this order (its own figure for one when an attached figure shows it): ${b.wants.map((w, i) => `${i + 1}. ${w}`).join(" ")}` : "") + (b.extra ? `\n${b.extra}` : "") },
    { role: "user", content: userContent },
    // a repair round: the cards as rendered at 400x640, and what went wrong
    ...b.previous && b.issues ? [
      { role: "assistant", content: JSON.stringify({ cards: b.previous }) },
      { role: "user", content: `Rendered at 400px wide, these problems showed up:\n${String(b.issues).slice(0, 2e3)}\nFix them: move content that does not fit to another card (at most 3 in all) or say it more tightly. Keep every fact. Return the whole set as JSON again.` }
    ] : []
  ]) }), 18e4, "cards");
  if (!r?.ok) throw new Error(`cards llm ${r?.status}`);
  const j = looseJSON(r.text);
  // the figure token, made robust: no id, inside an attribute, or a "Figure N" caption with no figure placed
  const fixFig = (h) => {
    let x = String(h || "");
    if (!figs.length) return x;
    const one = figs.length === 1 ? figs[0].id : "";
    x = x.replace(/<div[^>]*\[\[FIG(?::\s*([^\]\s]*))?\s*\]\][^>]*>\s*<\/div>/g, (_, id) => `<div>[[FIG:${id || one}]]</div>`);
    x = x.replace(/\[\[FIG\]\]|\[\[FIG:\s*\]\]/g, one ? `[[FIG:${one}]]` : "");
    if (!/\[\[FIG:[^\]]+\]\]/.test(x)) {
      const f = figs.find((f) => { const n = (String(f.caption).match(/^Figure\s*(\d+)/) || [])[1]; return n && new RegExp(`Figure\\s*${n}\\b`).test(x); });
      if (f) x = x.replace(new RegExp(`(<div[^>]*>\\s*Figure\\s*${(String(f.caption).match(/^Figure\s*(\d+)/) || [])[1]}\\b)`), `<div>[[FIG:${f.id}]]</div>$1`);
    }
    return x;
  };
  return { model_requested: model, ms: Date.now() - t0, figures_used: figs.map((f) => f.id), cards: (j.cards || []).slice(0, b.maxCards || 3).map((c) => ({ point: String(c.point || ""), html: fixFig(c.html) })) };
}
__name(makeCards, "makeCards");
// Introducing one person: a few angles, in the same warm profile-post voice as the people cards.
var INTRO_CARDS = `SUBJECT: write every point without a subject: no \u6211, no TA, no \u4ED6 or \u5979, no name, no "they" or "I". State the thing itself (\u4E3B\u7EBF\uFF1A\u2026 / Skill-Inject\uFF1A202 \u4E2A\u573A\u666F\u91CC\u2026 / \u5E73\u65F6\uFF1A\u4E00\u5468\u8BFB\u4E00\u672C\u4E66). The card is read as coming from this person's own bot.
INTRODUCTION: the asker wants to know this person. Make 2 or 3 cards, each a different angle, in the voice of a warm, thoughtful profile post (like a good Xiaohongshu post introducing someone), never a business card or a CV: 1) who they are and the through-line of their work; 2) one representative work, explained so a smart outsider gets it (place the paper figure if one is attached); 3) what they are looking for or care about now, where to find them, interests outside work, only if the material says. The first card already shows their photo, name and affiliation at the top: do not repeat the name there. No bullet lists of titles, no marketing words; quote their own words only verbatim.
FORMAT: 3 or 4 short points, each its own <div> with about 10px between them, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words). One idea per point, a complete sentence, not a keyword; a number keeps its condition (\u5728 SWE-bench \u4E0A +15%\uFF0C\u5BF9\u6BD4\u672A\u9A8C\u8BC1\u7684 workflow). No paragraph longer than that. A small soft dot or a thin accent bar may mark each point; no bullets of titles.`;
// A person's character file, made ahead (KV pchar:<h>): text the card writer reads, never shown as is.
var CHAR_SYS = `Write a character file about one researcher, for a writer who will later make short cards about them for different questions. Plain text, about 250 words, in English, facts only from the material (never invent):
WORK: the through-line of their research in one or two sentences; their 2-4 most telling works with what each does and one result with its conditions.
BEYOND RESEARCH: what their own posts and replies show about them outside work: hobbies, tastes, places, habits, what they care about or joke about, how they talk to people. Quote 1-3 short lines of their own words verbatim. If the material shows nothing, write "nothing shown".
AT NEURIPS: where they present, what they say they are looking for, if stated.
VOICE: two or three words on how they sound (from the voice notes if given).
PERSONAL_ZH: one short line in \u7B80\u4F53\u4E2D\u6587 (16 to 28 characters), no subject, about them as a person and NOT their work: a hobby, a taste, a place they love, a habit, or a personal preference or way of seeing things (\u7231\u7528\u7C7B\u6BD4\u8BB2\u95EE\u9898 / \u53D1\u5E16\u603B\u4F1A\u611F\u8C22\u5408\u4F5C\u8005). If the material shows nothing personal at all, how they come across in their own words. Never papers, methods, models, benchmarks, affiliations, titles or career steps.
PERSONAL_EN: the same line in English, 8 to 16 words, no subject.`;
async function makeCharacter(env, h) {
  const stub = doStub(env.PERSON, h);
  const [prof, cm, extra] = await Promise.all([stub.profile(), stub.cardMaterial().catch(() => null), env.RL.get("dir:extra", "json")]);
  const x = (extra || {})[h];
  const seeks = x ? (x.seeks || []).map((k) => `${k.aspect || k.purpose || ""}: ${k.topic}${k.detail ? ` (${String(k.detail).slice(0, 160)})` : ""}`).join("; ") : "";
  const material = [`${prof.name} | ${prof.affiliation || ""}${prof.city ? ` | presents in ${prof.city}` : ""}`, cm?.summary || "", seeks && `Says they are looking for at NeurIPS: ${seeks}`, cm?.about ? `Their own homepage / profile self-description:\n${cm.about}` : "", cm?.own?.length ? `Their own recent posts and replies (their words, newest first):\n${cm.own.join("\n")}` : "", cm?.voice ? `Voice notes:\n${cm.voice}` : ""].filter(Boolean).join("\n\n");
  const t = await llm(env, [{ role: "system", content: CHAR_SYS }, { role: "user", content: material.slice(0, 11e3) }], 900);
  if (!String(t || "").trim()) throw new Error("no character");
  await env.RL.put(`pchar:${h}`, JSON.stringify({ text: String(t).trim(), at: (/* @__PURE__ */ new Date()).toISOString() }));
  return { handle: h, chars: String(t).length };
}
__name(makeCharacter, "makeCharacter");
// The one personal line on every card: a hobby, taste, place, habit or personal preference, written on its own
// from their non-work material, checked against work words, with the evidence kept for review (pchar.personal).
var WORKY = /\u7814\u7A76|\u8BBA\u6587|\u5B9E\u9A8C\u5BA4|\u535A\u58EB|\u6559\u6388|\u7814\u7A76\u9662|benchmark|NeurIPS|\bpaper|\bresearch|career/i;  // only plainly work; AI, data or tools can be part of a hobby
var PERSONAL_SYS = `From one person's own words and self-description below, pick the single most specific, vivid detail about them as a PERSON, outside their work: a hobby, a sport, a game, music, a book, food, a pet, a place they love or live in, a habit, a running joke, a personal taste or preference. Not their research, papers, models, tools, collaborations, lab, institution, title or career. Background such as where they grew up or live counts.
Prefer something concrete over generic ("\u4E00\u5468\u8BFB\u4E00\u672C\u4E66\uFF0C\u6700\u8FD1\u5FAA\u73AF AFI \u7684\u65B0\u4E13\u8F91" beats "\u559C\u6B22\u97F3\u4E50"). Only what the material actually says.
If there is truly no hobby, taste or preference, use how they talk or post, as shown in their own words (\u53D1\u5E16\u7231\u7528\u5192\u53F7\u5410\u69FD / \u8BF4\u8BDD\u4E00\u53E5\u8BDD\u8BB2\u5B8C), still nothing about the work itself. If there is not even that, output {"zh":"","en":"","evidence":""}.
Output ONLY JSON {"zh":"16-28 \u4E2A\u5B57\uFF0C\u65E0\u4E3B\u8BED\uFF0C\u7B80\u4F53\u4E2D\u6587","en":"8-16 words, no subject","evidence":"the exact words from the material it rests on"}`;
async function makePersonal(env, h) {
  const stub = doStub(env.PERSON, h);
  const [cm, ch] = await Promise.all([stub.cardMaterial().catch(() => null), env.RL.get(`pchar:${h}`, "json")]);
  const beyond = (String(ch?.text || "").match(/BEYOND RESEARCH:?([\s\S]*?)(\n[A-Z ]{4,}:|$)/) || [])[1] || "";
  const material = [beyond && `Notes on them beyond research:\n${beyond.trim()}`, cm?.about && `Their own self-description:\n${cm.about}`, cm?.own?.length && `Their own posts and replies:\n${cm.own.join("\n")}`, cm?.voice && `How they sound:\n${cm.voice}`].filter(Boolean).join("\n\n").slice(0, 9e3);
  let out = null;
  const rejected = [];
  for (let t = 0; t < 3 && !out; t++) {
    const r = await llm(env, [{ role: "system", content: PERSONAL_SYS }, { role: "user", content: (t ? "Your last line was about their work or used \u4ED6/\u5979/TA. Pick something outside work, with no pronoun at all.\n\n" : "") + material }], 300);
    let j = null;
    try { j = looseJSON(String(r || "{}")); } catch {}
    if (j?.zh && !WORKY.test(j.zh) && !/\u4ED6|\u5979|TA/.test(j.zh)) out = j;
    else rejected.push(j?.zh || String(r || "").slice(0, 120));
  }
  // nothing new that passes: keep the line we had rather than overwrite it with nothing
  if (!out) out = ch?.personal?.zh ? ch.personal : { zh: "", en: "", evidence: "" };
  await env.RL.put(`pchar:${h}`, JSON.stringify({ ...ch || {}, personal: out, personal_at: (/* @__PURE__ */ new Date()).toISOString() }));
  return { handle: h, ...out, rejected };
}
__name(makePersonal, "makePersonal");
// request-independent points, ready ahead: the card a person gets when the per-request words are not back in time
async function makeGeneric(env, h) {
  const ch = await env.RL.get(`pchar:${h}`, "json");
  if (!ch?.text) throw new Error("no character file");
  const r = await env.BIO_LLM.chat({ model: textModel(env), max_tokens: 1000, messages: wellFormed([{ role: "system", content: POINTS_SYS(true) }, { role: "user", content: `Request: \u8BA4\u8BC6\u4E00\u4E0B\u8FD9\u4E2A\u4EBA\uFF08\u4E0D\u9488\u5BF9\u5177\u4F53\u9700\u6C42\uFF09\n\nCharacter file:\n${ch.text}` }]) });
  const j = r?.ok ? looseJSON(r.text) : null;
  if (!j?.points?.length) throw new Error("no points");
  await env.RL.put(`pchar:${h}`, JSON.stringify({ ...ch, generic_zh: j.points.slice(0, 3) }));
  return { handle: h, points: j.points.slice(0, 3) };
}
__name(makeGeneric, "makeGeneric");
// The words on a person's card, written per request from what was recalled for it (their own closest material),
// their character file and the matcher's reason. Only words: the layout is the page's template.
var POINTS_SYS = (zh) => `You write the words on one person's card in a people search, for the person who asked. The card already shows their photo, name and affiliation, and is read as coming from this person's own bot.
Output ONLY JSON {"why":"...","points":["...","...","..."],"person":"..."}.
- why: the card's headline: the one angle that makes this person fit this request, written the way The Economist or The Information write headlines: concrete, no filler, no full stop. It must fit in two lines on the card: at most about 20 Chinese characters or 9 English words (technical names are long, so keep only the one that matters). It names the angle; the points carry the details, so it never repeats a point.
- points: exactly 3 short points, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words), one idea each, a complete sentence, not a keyword. Lead with what is most relevant to the request, from the recalled material; a number keeps its condition. - person (REQUIRED, never empty): one point about who they are as a person, whatever was asked, because the asker wants to know the person too: from the character file's BEYOND RESEARCH (a hobby, a taste, a habit, what they care about or joke about) or, if it shows nothing, from VOICE and their own words (how they come across, e.g. \u8BF4\u8BDD\u76F4\u63A5\uFF0C\u7231\u7528\u51B7\u7B11\u8BDD). Same length as a point. Never invented.
- No subject anywhere: the strings must not contain \u6211, TA, \u4ED6, \u5979, the person's name, I, he, she or they. State the things themselves (\u4E3B\u7EBF\uFF1A\u2026 / MemSkill\uFF1A\u2026 / \u5E73\u65F6\u2026).
- Warm and plain, like a good profile post, never a CV or a pitch; no marketing words, no emoji.
- Never mention anyone's gender or looks, or how they were picked.
- Only facts from the material; never invent. ${zh ? zh === "hant" ? "Write in \u7E41\u9AD4\u4E2D\u6587 (Traditional Chinese), technical terms in English." : "Write in \u7B80\u4F53\u4E2D\u6587, technical terms in English." : "Write in English."}`;
// drop a subject the model slipped in (\u4ED6\u7684\u4E3B\u7EBF -> \u4E3B\u7EBF, \uFF0C\u4ED6\u662F -> \uFF0C\u662F)
function noSubject(t) {
  return String(t || "").replace(/(\u4ED6|\u5979|TA|\u6211)\s?\u7684/g, "").replace(/(^|[\uFF0C\u3002\uFF1B\uFF1A\u3001,;:\s])(\u4ED6|\u5979|TA|\u6211)\s?(?=[\u662F\u5728\u4E5F\u66FE\u73B0\u6B63\u8FD8\u505A\u628A\u4ECE\u5BF9\u4EE5\u5DF2\u60F3\u8BA4\u559C\u5E38\u4F1A\u628A\u7528\u6700])/g, "$1").trim();
}
__name(noSubject, "noSubject");
// The line above the points is a headline (10-15, the user: like The Economist or The Information, two lines at
// most, a little larger than the points and smaller than the name). A sentence that would not fit in two lines is
// really a point, so it goes first among the points instead.
function headlineFits(t) {
  let w = 0;
  for (const c of String(t || "")) w += /[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 16 : /[A-Z]/.test(c) ? 10.5 : c === " " ? 4.2 : /[a-z0-9]/.test(c) ? 8.4 : 6;
  return w <= 620;
}
__name(headlineFits, "headlineFits");
function pointsCard(why, points, accent, person) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const dot = /^#[0-9a-f]{6}$/i.test(accent || "") && !/^#0a84ff$/i.test(accent) ? accent : "#8f969b";
  const row = (t, open) => `<div style="display: flex; gap: 10px; align-items: flex-start; font-size: 14px; line-height: 21px"><span style="flex: none; width: 6px; height: 6px; margin-top: 8px; border-radius: 50%; box-sizing: border-box; ${open ? `border: 1.5px solid ${dot}` : `background: ${dot}`}"></span><span>${esc(noSubject(t))}</span></div>`;
  return `<div style="width: 400px; box-sizing: border-box; padding: 18px 24px 24px; display: flex; flex-direction: column; gap: 14px; color: #1d2124; font-family: 'Geist','PuHuiTi','PingFang SC',sans-serif">${why && headlineFits(noSubject(why)) ? `<div style="font-size: 16px; line-height: 23px; font-weight: 700">${esc(noSubject(why))}</div>` : ""}<div style="display: flex; flex-direction: column; gap: 11px">${[...why && !headlineFits(noSubject(why)) ? [why] : [], ...(points || []).slice(0, 3)].map((t) => row(t, false)).join("")}${person ? row(person, true) : ""}</div></div>`;
}
__name(pointsCard, "pointsCard");
// A person's base card, made ahead of time (KV pcard:<h>): everything but the request. At search time the matcher's
// "why" sentence fills the [[WHY]] slot, so a people search needs no extra model call per person.
var PERSON_BASE = (photo, pronouns) => `BASE PROFILE CARD: make EXACTLY ONE card introducing this person, not tied to any request. Its FIRST element must be exactly <div>[[WHY]]</div> (the page puts a request-specific sentence there; do not style it). The page already shows ${photo ? "their photo, " : ""}their name and affiliation: do not repeat them.
TONE: a warm, thoughtful profile post, like a good Xiaohongshu post introducing someone, or a calm Instagram post. Human and curious, never a business card, a CV or a sales pitch: no bullet lists of titles, no marketing words. Short paragraphs, written in \u7B80\u4F53\u4E2D\u6587 with English technical terms.
CONTENT: who this person is, not only their research: the through-line of their work; one or two works that show it (what it does, a result with its conditions); and, whenever their own posts or the material show it, at least one point about them beyond research (a hobby, a taste, a place, a habit, what they care about or joke about), which matters as much as the papers. Add what they say they are looking for or where they present at NeurIPS if the material says. Only facts from the material, never invented.
SUBJECT: write every point without a subject: no \u6211, no TA, no \u4ED6 or \u5979, no name, no "they" or "I". State the thing itself (\u4E3B\u7EBF\uFF1A\u2026 / Skill-Inject\uFF1A202 \u4E2A\u573A\u666F\u91CC\u2026 / \u5E73\u65F6\uFF1A\u4E00\u5468\u8BFB\u4E00\u672C\u4E66). The card is read as coming from this person's own bot.
FORMAT: 3 or 4 short points, each its own <div> with about 10px between them, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words). One idea per point, a complete sentence, not a keyword; a number keeps its condition (\u5728 SWE-bench \u4E0A +15%\uFF0C\u5BF9\u6BD4\u672A\u9A8C\u8BC1\u7684 workflow). No paragraph longer than that. A small soft dot or a thin accent bar may mark each point; no bullets of titles.
LENGTH: at most about ${photo ? 110 : 150} Chinese characters after the [[WHY]] slot${photo ? " (the photo takes the top third)" : ""}.
No subject anywhere (see SUBJECT), whatever their pronouns.
LOOK: no boxes around paragraphs; at most one soft tinted block for a quote or a key result.`;
async function makeBaseCard(env, h) {
  const stub = doStub(env.PERSON, h);
  const [prof, dg, who, ph, extra] = await Promise.all([stub.profile(), stub.digest(), stub.persona().catch(() => ({})), env.RL.get(`photo:meta:${h}`), env.RL.get("dir:extra", "json")]);
  const x = (extra || {})[h];
  const seeks = x ? (x.seeks || []).map((k) => `${k.aspect || k.purpose || ""}: ${k.topic}${k.detail ? ` (${String(k.detail).slice(0, 160)})` : ""}`).join("; ") : "";
  const cm = await stub.cardMaterial().catch(() => null);
  const material = [`${prof.name} | ${prof.affiliation || ""}${prof.city ? ` | presents in ${prof.city}` : ""}`, cm?.summary || dg?.summary || dg?.blurb || "", seeks && `Says they are looking for at NeurIPS: ${seeks}`, cm?.own?.length ? `Their own recent posts and replies (their words, newest first):\n${cm.own.join("\n")}` : "", cm?.voice ? `How they sound:\n${cm.voice}` : ""].filter(Boolean).join("\n\n");
  const accent = await env.RL.get(`accent:${h}`) || "#0a84ff";
  const r = await makeCards(env, { handle: h, question: "Introduce this person to someone at NeurIPS.", answer: material, accent, model: "anthropic/claude-sonnet-5.5", extra: PERSON_BASE(!!ph, who?.pronouns || ""), maxCards: 1 });
  const c = r.cards?.[0];
  if (!c) throw new Error("no base card");
  const html = /\[\[WHY\]\]/.test(c.html) ? c.html : c.html.replace(/^(<div[^>]*>)/, "$1<div>[[WHY]]</div>");
  await env.RL.put(`pcard:${h}`, JSON.stringify({ html, photo: !!ph, at: (/* @__PURE__ */ new Date()).toISOString() }));
  return { handle: h, chars: html.replace(/<[^>]+>/g, "").length };
}
__name(makeBaseCard, "makeBaseCard");
// One card per person found: why they fit this request, with the evidence and its conditions. The page puts the
// number, name and affiliation on top and their avatar + handle.and.bot at the bottom.
var PERSON_CARD = (n, query, photo, pronouns) => `PEOPLE SEARCH: make EXACTLY ONE card, about one person found for this request: "${String(query).slice(0, 300)}". The page already shows ${photo ? "their photo (it takes the top third of the card), " : ""}their name and affiliation: do not repeat the name or affiliation.
LENGTH: at most about ${photo ? 130 : 180} Chinese characters (or ${photo ? 80 : 110} English words) in all${photo ? ", because the photo takes the top third" : ""}.
No subject anywhere (see SUBJECT), whatever their pronouns.
TONE: a warm, thoughtful profile post, like a good Xiaohongshu post introducing someone, or a calm Instagram post. Human and curious, never a business card, a CV or a sales pitch: no bullet lists of titles, no "core strengths", no marketing words.
SUBJECT: write every point without a subject: no \u6211, no TA, no \u4ED6 or \u5979, no name, no "they" or "I". State the thing itself (\u4E3B\u7EBF\uFF1A\u2026 / Skill-Inject\uFF1A202 \u4E2A\u573A\u666F\u91CC\u2026 / \u5E73\u65F6\uFF1A\u4E00\u5468\u8BFB\u4E00\u672C\u4E66). The card is read as coming from this person's own bot.
CONTENT: open with why they fit this request, in one natural sentence specific to them (the key sentence). Include a point about them beyond research when their own posts show one. Then what they actually did (what it does, a result with its conditions); a line of their own words in quotation marks if their posts have one that fits (only if really theirs); what they say they are looking for at NeurIPS, where they present, or interests outside work only when the material says so. Keep diagrams out unless one truly helps. Only facts from the material; if the fit is adjacent, say where it touches.
FORMAT: 3 or 4 short points, each its own <div> with about 10px between them, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words). One idea per point, a complete sentence, not a keyword; a number keeps its condition (\u5728 SWE-bench \u4E0A +15%\uFF0C\u5BF9\u6BD4\u672A\u9A8C\u8BC1\u7684 workflow). No paragraph longer than that. A small soft dot or a thin accent bar may mark each point; no bullets of titles.
LOOK: no boxes around paragraphs; at most one soft tinted block for a quote or a key result.`;
// A card set as a phone web page: onepager.and.bot/d/<id> (CSP: no script but ours, nothing loaded from elsewhere).
function cleanCard(h) {
  return String(h).replace(/<\s*(script|style|iframe|object|embed|svg:script|noscript|template|form|textarea|select|button|a|video|audio)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "").replace(/<\s*\/?\s*(script|style|iframe|object|embed|link|meta|img|image|video|audio|form|input|base|a|use|foreignObject)\b[^>]*>/gi, "").replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/(javascript|data)\s*:/gi, "blocked:").replace(/url\s*\(/gi, "blocked(").replace(/@import/gi, "");
}
__name(cleanCard, "cleanCard");
// paper: ~10% of the person's accent over warm white, or an e-ink paper when they have none
function deckPaper(accent) {
  const m = /^#([0-9a-f]{6})$/i.exec(accent || "");
  if (!m || /^#0a84ff$/i.test(accent)) return "#f2efe8";
  const n = parseInt(m[1], 16), a = [n >> 16 & 255, n >> 8 & 255, n & 255], base = [251, 250, 246];
  return "#" + a.map((v, i) => Math.round(base[i] * 0.9 + v * 0.1).toString(16).padStart(2, "0")).join("");
}
__name(deckPaper, "deckPaper");
// A bot's Markdown page (the MARKDOWN tool): rendered here, small and dependable: headings, paragraphs, lists, quotes,
// fenced code (with a copy button), tables, inline code, bold, italic, links.
function mdHtml(md) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>');
  const lines = String(md || "").replace(/\r/g, "").split("\n"), out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const f = l.match(/^\s*```\s*([\w+-]*)/);
    if (f) { const code = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]); i++; out.push(`<div class="code"><button class="copy">Copy</button><pre><code${f[1] ? ` data-lang="${esc(f[1])}"` : ""}>${esc(code.join("\n"))}</code></pre></div>`); continue; }
    const h = l.match(/^(#{1,6})\s+(.*)/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) { const rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]); const cells = rows.filter((r) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()))); out.push(`<table>${cells.map((c, k) => `<tr>${c.map((x) => k ? `<td>${x}</td>` : `<th>${x}</th>`).join("")}</tr>`).join("")}</table>`); continue; }
    if (/^\s*([-*]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l), items = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+[.)])\s+/, ""));
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    if (/^>\s?/.test(l)) { const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, "")); out.push(`<blockquote>${inline(q.join(" "))}</blockquote>`); continue; }
    if (!l.trim()) { i++; continue; }
    const para = []; while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*([-*]|\d+[.)])\s+|>|\s*\|)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join("\n")).replace(/\n/g, "<br>")}</p>`);
  }
  return out.join("\n");
}
__name(mdHtml, "mdHtml");
function docPage(d, id) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(d.title)}</title>
<style>:root{--ink:#1d2124;--soft:#5f666b;--rule:rgba(29,33,36,.12);--fill:rgba(29,33,36,.05);--paper:#f6f4ef}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.65 Geist,-apple-system,"PingFang SC","Helvetica Neue",sans-serif}main{max-width:720px;margin:0 auto;padding:28px 18px 64px}h1{font-size:24px;line-height:1.3;margin:0 0 6px}.by{color:var(--soft);font-size:13px;margin-bottom:24px}.by a{color:var(--soft)}h2{font-size:19px;margin:28px 0 8px}h3{font-size:16px;margin:22px 0 6px}p,li{margin:8px 0}ul,ol{padding-left:22px}a{color:#0a64c8}code{font:13.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--fill);padding:1px 5px;border-radius:5px}.code{position:relative;margin:12px 0}.code pre{margin:0;padding:14px 14px;background:#1d2124;color:#f1efe9;border-radius:10px;overflow-x:auto}.code pre code{background:none;padding:0;color:inherit}.copy{position:absolute;top:8px;right:8px;font:12px Geist,-apple-system,sans-serif;color:#1d2124;background:#f1efe9;border:0;border-radius:6px;padding:4px 9px}blockquote{margin:12px 0;padding:2px 14px;border-left:3px solid var(--rule);color:var(--soft)}table{border-collapse:collapse;margin:12px 0;font-size:14px;display:block;overflow-x:auto}th,td{border:1px solid var(--rule);padding:6px 9px;text-align:left}th{background:var(--fill)}</style></head>
<body><main><h1>${esc(d.title)}</h1><div class="by">${esc(d.name || d.handle || "and.bot")} · ${esc(d.handle ? d.handle + ".and.bot" : "and.bot")} · <a href="/md/${id}.md" download>.md</a></div>
${mdHtml(d.md)}</main>
<script nonce="${nonce}">document.querySelectorAll(".copy").forEach(b=>b.addEventListener("click",()=>{navigator.clipboard.writeText(b.nextElementSibling.innerText).then(()=>{b.textContent="Copied";setTimeout(()=>b.textContent="Copy",1500)})}))</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src https: data:; font-src https:`, "x-robots-tag": "noindex", "cache-control": "public, max-age=300" } });
}
__name(docPage, "docPage");
function deckPage(d, id, hasAvatar, render = false, avatars = [], photos = [], only = -1) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const n = d.cards.length, G = "https://onepager.and.bot/fonts/geist";
  const title = d.cards[0]?.point || "and.bot";
  const figN = new Map((d.figs || []).map((f) => [f.id, f.n]));
  const figG = new Set((d.figs || []).filter((f) => f.gif && !render).map((f) => f.id));
  // [[FIG:id]] -> the paper's own figure, in one light frame for every deck
  const fill = (h) => h.replace(/\[\[FIG:([^\]\s]{1,40})\]\]/g, (_, fid) => figN.has(fid) ? `<a class="fig" href="/d/${id}/g${figN.get(fid)}.${figG.has(fid) ? "gif" : "png"}"><img src="/d/${id}/g${figN.get(fid)}.${figG.has(fid) ? "gif" : "png"}" alt=""><span class="zoom">点按放大</span></a>` : "");
  const linkRow = (c, i) => {
    const ls = render ? [] : c.links || (i === n - 1 ? d.links : null) || [];
    return ls.length ? `<div class="links">${ls.filter((l) => /^https:\/\//.test(l.url)).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join("")}</div>` : "";
  };
  const footer = `<div class="foot">${hasAvatar ? `<img class="av" src="/d/${id}/a.jpg" alt="">` : ""}<span>${esc(d.handle ? d.handle + ".and.bot" : "and.bot")}</span></div>`;
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=432"><meta name="robots" content="noindex">
<title>${esc(title)}</title><meta property="og:title" content="${esc(title)}">${d.og ? `<meta property="og:image" content="https://onepager.and.bot/d/${id}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ""}<meta property="og:site_name" content="${esc(d.handle ? d.handle + ".and.bot" : "and.bot")}">
<style>
@font-face{font-family:"Geist";font-weight:300;font-display:swap;src:url(${G}/Geist-Light.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:400;font-display:swap;src:url(${G}/Geist-Regular.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:500 600;font-display:swap;src:url(${G}/Geist-Medium.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:700 900;font-display:swap;src:url(${G}/Geist-Bold.woff2) format("woff2")}
@font-face{font-family:"PuHuiTi";font-weight:300;font-display:swap;src:url(/d/${id}/f300.woff2) format("woff2")${render ? `,url(https://onepager.and.bot/fonts/puhuiti/puhuiti-300.woff2) format("woff2")` : ""}}
@font-face{font-family:"PuHuiTi";font-weight:400 600;font-display:swap;src:url(/d/${id}/f400.woff2) format("woff2")${render ? `,url(https://onepager.and.bot/fonts/puhuiti/puhuiti-400.woff2) format("woff2")` : ""}}
@font-face{font-family:"PuHuiTi";font-weight:700 900;font-display:swap;src:url(/d/${id}/f700.woff2) format("woff2")${render ? `,url(https://onepager.and.bot/fonts/puhuiti/puhuiti-700${d.hant ? "t" : ""}.woff2) format("woff2")` : ""}}
html,body{margin:0;background:#e9e7e1;-webkit-text-size-adjust:100%}
.deck{display:flex;align-items:stretch;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:16px;scrollbar-width:none;${n === 1 ? "justify-content:center;" : ""}}
.deck::-webkit-scrollbar{display:none}
.card{flex:0 0 400px;display:flex;flex-direction:column;scroll-snap-align:center;border-radius:16px;overflow:hidden;background:${deckPaper(d.accent)};box-shadow:0 0 0 1px rgba(0,0,0,.06)}
.card>div:not(.foot):not(.hero):not(.hd):not(.links){background:transparent!important;margin:auto 0}
.card>.hero{margin:0;flex:none}
.card>.foot{margin-top:0}
.card{min-height:calc(100svh - 64px)}
.card>div:not(.foot):not(.links){width:400px!important;max-width:none!important}
.links{display:flex;flex-wrap:wrap;gap:8px;margin:0 24px;padding:0 0 14px}
.links a{display:inline-block;max-width:100%;box-sizing:border-box;padding:6px 11px;border-radius:999px;background:rgba(29,33,36,.06);color:#1d2124;text-decoration:none;font:400 12px/16px Geist,PuHuiTi,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.links a::after{content:" \u2197";color:#8f969b}
.fig{display:block;background:rgba(29,33,36,.05);border-radius:12px;padding:12px}
.hero{margin:0}
.hero img{display:block;width:100%;height:300px;object-fit:cover;object-position:50% 30%}
.hd{display:flex;align-items:center;gap:10px;margin:0 24px;padding:20px 0 0;font:300 13px/18px Geist,PuHuiTi,sans-serif;color:#5f666b}
.hd .hav{width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none}
.card.nohero>.hd{margin-top:auto}
.card.nohero>.hd+div{margin-top:0!important}
.hd .num{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:rgba(29,33,36,.08);color:#5f666b;font-weight:400;font-size:11px;align-self:center}
.hd .nm{font-weight:700;color:#1d2124;font-size:20px;line-height:26px}
.hd .who{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.hd .af{line-height:17px}
.fig img{display:block;width:100%;height:auto;border-radius:4px;background:#fff}
a.fig{position:relative;text-decoration:none}
.fig .zoom{display:block;margin-top:8px;text-align:right;font:300 11px/14px Geist,PuHuiTi,sans-serif;color:#5f666b}
.foot{display:flex;align-items:center;gap:8px;margin:0 24px;padding:12px 0 18px;border-top:1px solid rgba(29,33,36,.12);font:300 11px/16px Geist,PuHuiTi,sans-serif;color:#5f666b}
.foot .av{width:20px;height:20px;border-radius:50%;object-fit:cover;background:#eef0f0}
.dots{display:flex;justify-content:center;gap:6px;padding:2px 0 24px}
.dots i{display:block;width:6px;height:6px;border-radius:3px;background:#c9cdcf;transition:width .2s}
.dots i.on{width:16px;background:#5f666b}
</style></head><body>
<main class="deck">${d.cards.map((c, i) => only >= 0 && i !== only ? "" : `<section class="card${c.name && !(photos || [])[i] ? " nohero" : ""}" data-i="${i}"${c.accent ? ` style="background:${deckPaper(c.accent)}"` : ""}>${(photos || [])[i] ? `<div class="hero"><img src="/d/${id}/p${i}.jpg" alt=""></div>` : ""}${c.name ? `<div class="hd">${!(photos || [])[i] && (avatars || [])[i] ? `<img class="hav" src="/d/${id}/a${i}.jpg" alt="">` : ""}<span class="who"><span class="nm">${esc(c.name)}</span>${c.aff ? `<span class="af">${esc(c.aff)}</span>` : ""}</span></div>` : ""}${fill(cleanCard(c.html))}${linkRow(c, i)}${c.handle ? `<div class="foot">${(avatars || [])[i] && !(photos || [])[i] && !c.name ? `<img class="av" src="/d/${id}/a${i}.jpg" alt="">` : ""}<span>${esc(c.handle)}.and.bot</span></div>` : footer}</section>`).join("")}</main>
${n > 1 ? `<nav class="dots" aria-hidden="true">${d.cards.map((_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</nav>
<script nonce="${nonce}">(()=>{const d=document.querySelector(".deck"),b=[...document.querySelectorAll(".dots i")];d.addEventListener("scroll",()=>{const i=Math.round(d.scrollLeft/412);b.forEach((x,k)=>x.classList.toggle("on",k===i))},{passive:true})})()</script>` : ""}
</body></html>`;
  // PuHuiTi Heavy has no Traditional characters: a Traditional deck uses ExtraBold (puhuiti-700t, 10-14)
  return new Response(d.hant ? toHant(html) : html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "x-robots-tag": "noindex",
    "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; font-src 'self' https://onepager.and.bot; img-src 'self' data:; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'` } });
}
__name(deckPage, "deckPage");
// Their own pages for the web deck (the pictures carry none): sources the card's points come from, links in the
// answer, the paper, then the homepage and a blog. Feeds, replies, LinkedIn activity, CVs and our notes stay out.
var LINK_SKIP = /^(x replies|x posts|X bio|LinkedIn|Bluesky|CV|Resume|Profile \(compiled|What (he|she|they) (is|are) looking for|MuleRun)/i;
function linkLabel(s, zh) {
  const l = String(s.label || ""), host = (String(s.url || "").match(/^https?:\/\/(?:www\.)?([^/]+)/) || [])[1] || "";
  if (/linkedin\.com$/.test(host)) return "LinkedIn";
  if (/^(x|twitter)\.com$/.test(host)) return "X";
  if (/^Personal homepage/i.test(l)) return zh ? "\u4E3B\u9875" : "Homepage";
  if (/^NeurIPS 2026 paper/i.test(l)) return zh ? "NeurIPS 2026 \u8BBA\u6587" : "NeurIPS 2026 paper";
  if (/^GitHub profile/i.test(l)) return "GitHub";
  if (/^Substack posts/i.test(l)) return "Substack";
  if (/^Blog posts/i.test(l)) return zh ? "\u535A\u5BA2" : "Blog";
  const m = l.match(/^[^:]+:\s*(.+)$/) || l.match(/\(([^)]+)\)\s*$/);
  const t = (m ? m[1] : l).replace(/\s*\((own|PDF)\)$/i, "").trim();
  return t.length > 28 ? t.slice(0, 27) + "\u2026" : t;
}
__name(linkLabel, "linkLabel");
async function personLinks(env, h, { evidence = [], answer = "", aid = "" } = {}, zh = true) {
  const all = (await doStub(env.PERSON, h).sourceList().catch(() => null))?.sources || [];
  const src = all.filter((s) => /^https:\/\//.test(s.url || "") && !LINK_SKIP.test(s.label || "") && !/onepager\.and\.bot/.test(s.url));
  const out = [], seen = new Set(), key = (u) => String(u).replace(/\/feed\.xml$/, "").replace(/\/$/, "");
  const add = (label, url) => { if (!url || out.length >= 3 || seen.has(key(url))) return; seen.add(key(url)); out.push({ label, url: String(url).replace(/\/feed\.xml$/, "/") }); };
  for (const u of [...String(answer).matchAll(/https:\/\/[^\s)\uFF09\u300D>\]]+/g)].map((x) => x[0].replace(/[.,;:\uFF0C\u3002]+$/, ""))) {
    if (out.length >= 2) break;
    const s = all.find((x) => key(x.url || "") === key(u));
    let host = "";
    try { host = new URL(u).hostname.replace(/^www\./, ""); } catch { continue; }
    add(s ? linkLabel(s, zh) : host, u);
  }
  for (const c of evidence.map((t) => (String(t).match(/^\[([^\]]+)\]/) || [])[1]).filter(Boolean)) {
    if (out.length >= 2) break;
    const s = src.find((x) => x.label === c && !/^(GitHub profile|Personal homepage)/i.test(x.label));
    if (s) add(linkLabel(s, zh), s.url);
  }
  if (aid && !out.some((x) => /arxiv\.org/.test(x.url))) add(zh ? "\u8BBA\u6587" : "Paper", `https://arxiv.org/abs/${aid}`);
  const home = src.find((s) => /^Personal homepage/i.test(s.label)) || src.find((s) => /^GitHub profile/i.test(s.label));
  if (home) add(linkLabel(home, zh), home.url);
  const blog = src.find((s) => /^(Substack|Blog|Medium)/i.test(s.label));
  if (blog) add(linkLabel(blog, zh), blog.url);
  return out;
}
__name(personLinks, "personLinks");
// LoopMessage / iMessage reuse an attachment they have seen by its file name: c0.jpg of a new deck came out as the
// first c0.jpg ever sent. Each picture goes out as /d/<id>/<id>-c<n>.jpg (the route accepts both names).
function uniqueName(url, id) {
  return String(url).replace(/\/(c\d)\.jpg$/, `/${id}-$1.jpg`);
}
__name(uniqueName, "uniqueName");
// Fixed strings follow the conversation's language: "more", a number or an English term in a Chinese thread is still Chinese.
// The language follows the person's own input (user, 10-14): a hello in English (the opt-in line, "hi") is answered
// in the language of their number's region; after that, whatever they write in is what they get, so a Hong Kong
// number that starts typing English gets English. A message that shows no language (a name, a link, a number)
// keeps the language of their last one that did.
function isHello(text) {
  const bare = String(text || "").trim().toLowerCase().replace(/#[a-z0-9]{4,8}\b/g, "").replace(/['\u2019]/g, "").replace(/[\s!\uFF01.\u3002~\uFF5E?\uFF1F,\uFF0C"\u201C\u201D]+/g, " ").trim();
  return /^(hi|hello|hey|yo|hi there|hey there)$/.test(bare) || /^im in\b/.test(bare);
}
__name(isHello, "isHello");
var EN_WORDS = /\b(who|whom|what|which|where|when|why|how|is|are|was|were|am|do|does|did|can|could|would|should|will|any|anyone|someone|the|an|of|to|in|on|for|with|about|and|or|me|my|i|you|your|it|this|that|there|please|thanks|thank|tell|show|find|know|want|need|looking|tonight|today)\b/i;
function langOfText(text) {
  const t = String(text || "");
  if (/[\u4e00-\u9fff]/.test(t)) return "zh";
  if (isHello(t)) return null;
  if (/[a-z]{2,}(\s+[a-z]{2,}){2,}/i.test(t) || EN_WORDS.test(t)) return "en";
  return null;
}
__name(langOfText, "langOfText");
function zhOf(text, route, region) {
  // a hello is always answered in the region's language, whatever was said before (10-14: a US number that had
  // chatted in Chinese got the welcome in Chinese)
  if (isHello(text)) return /^zh/.test(region || "");
  const own = langOfText(text);
  if (own) return own === "zh";
  // their own last message that showed a language, back to the latest hello and no further (region first, then input)
  for (const l of (route?.log || []).filter((x) => x.from === "user").slice(-8).reverse()) {
    if (isHello(l.text)) break;
    const lang = langOfText(l.text);
    if (lang) return lang === "zh";
  }
  return /^zh/.test(region || "");
}
__name(zhOf, "zhOf");
// The reader's language by the region of their number (10-14). It decides only what their words leave open: a
// message with no language of its own (the opt-in line, "hi", a link) and Simplified vs Traditional Chinese.
// KV lang:regions ({"<calling code>": "zh-Hant-HK", ...}) replaces this table without a deploy.
var LANG_REGIONS = { "86": "zh-Hans-CN", "852": "zh-Hant-HK", "853": "zh-Hant-MO", "886": "zh-Hant-TW" };
var LANG_PLACES = { CN: "mainland China", HK: "Hong Kong", MO: "Macau", TW: "Taiwan" };
async function regionLang(env, contact) {
  const c = String(contact || "").replace(/[\s()-]/g, "");
  if (!/^\+?\d{6,}$/.test(c)) return null;
  const d = c.replace(/\D/g, "");
  const map = await env.RL.get("lang:regions", "json").catch(() => null) || LANG_REGIONS;
  for (const n of [4, 3, 2, 1]) if (map[d.slice(0, n)]) return map[d.slice(0, n)];
  return null;
}
__name(regionLang, "regionLang");
// The phone's own language from the page (navigator.language, 10-14), carried through the opt-in: it comes before
// the area code. Chinese with Hans -> Simplified; Hant, Hong Kong, Macau or Taiwan -> Traditional; others English.
function optinLang(raw) {
  const t = String(raw || "").trim().toLowerCase();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8}){0,3}$/.test(t)) return null;
  if (!/^zh\b/.test(t)) return "en";
  if (/-hans\b/.test(t)) return "zh-Hans-CN";
  if (/-hant\b|-hk\b|-mo\b|-tw\b/.test(t)) return /-tw\b/.test(t) ? "zh-Hant-TW" : /-mo\b/.test(t) ? "zh-Hant-MO" : "zh-Hant-HK";
  return "zh-Hans-CN";
}
__name(optinLang, "optinLang");
// ---------- Nodes, and what each bot opens to whom (10-15) ----------
// A node is a scope. An event (a conference) is a node, and so is every bot: the people who follow it are its members.
// A person has one bot, the same in every node they are in. What a bot opens, and to whom, is its own list of rules
// (KV policies, one map for everyone): to an event's members, to another bot (that bot, its owner and its followers),
// to its own followers, to the people it shares an event with, or to everyone; and what: everything, its public
// summary only, nothing, or only some kinds of its material or some of its files. Without rules a bot opens everything
// to the people it shares an event with and nothing to anyone else, so two events do not see each other. An event's
// own layer (where someone presents, what they look for there) reaches that event's members only.
var NODE_DEFAULT = "neurips-2026";
var POLICY_DEFAULT = { rules: [{ to: "members", open: "all" }] };
var GRANT_LEVELS = ["none", "summary", "some", "all"];
var nodeCache = { at: 0, v: null };
async function nodeState(env, fresh = false) {
  if (!fresh && nodeCache.v && Date.now() - nodeCache.at < 3e4) return nodeCache.v;
  const ids = await env.RL.get("nodes", "json") || [NODE_DEFAULT];
  const rows = await Promise.all(ids.map((id) => Promise.all([env.RL.get(`node:${id}`, "json"), env.RL.get(`node:${id}:members`, "json"), env.RL.get(`node:${id}:layers`, "json")])));
  const v = { ids, desc: {}, members: {}, layers: {}, policies: await env.RL.get("policies", "json") || {} };
  ids.forEach((id, i) => {
    const [d, m, l] = rows[i];
    v.desc[id] = { id, name: id, ...d || {} };
    // until its member list is written, the default event is everyone in the directory (as before nodes)
    v.members[id] = m ? new Map(m.map((x) => [x.handle, x])) : id === NODE_DEFAULT ? null : /* @__PURE__ */ new Map();
    v.layers[id] = l || {};
  });
  nodeCache = { at: Date.now(), v };
  return v;
}
__name(nodeState, "nodeState");
function eventsOf(ns, h) {
  return ns.ids.filter((id) => ns.members[id] === null || ns.members[id].has(h));
}
__name(eventsOf, "eventsOf");
function grantOpen(o) {
  if (typeof o === "string") return { level: GRANT_LEVELS.includes(o) ? o : "none", kinds: [], items: [] };
  return { level: "some", kinds: Array.isArray(o?.kinds) ? o.kinds.map(String) : [], items: Array.isArray(o?.items) ? o.items.map(String) : [] };
}
__name(grantOpen, "grantOpen");
function grantMerge(a, b) {
  return { level: GRANT_LEVELS[Math.max(GRANT_LEVELS.indexOf(a.level), GRANT_LEVELS.indexOf(b.level))], kinds: [.../* @__PURE__ */ new Set([...a.kinds, ...b.kinds])], items: [.../* @__PURE__ */ new Set([...a.items, ...b.items])] };
}
__name(grantMerge, "grantMerge");
// An event's own scope (10-15, node:<id>.scope): "open" (default) lets its members reach whatever bots open to
// everyone and other events' public archives; "node" keeps someone who came in only through such events to those
// events: their members, their archives, what is opened to them by name, and the bots the person follows.
function closedScope(ns, asker) {
  return asker.events.length > 0 && asker.events.every((e) => ns.desc[e]?.scope === "node");
}
__name(closedScope, "closedScope");
// what bot h opens to this asker ({events, follows, self}); "shared" are the events both are in (their layers show)
function grantFor(ns, h, asker) {
  const shared = eventsOf(ns, h).filter((e) => asker.events.includes(e));
  if (asker.self === h) return { level: "all", kinds: [], items: [], shared };
  const pol = ns.policies[h] || POLICY_DEFAULT, closed = !shared.length && closedScope(ns, asker);
  let g = grantOpen(closed ? "none" : pol.default || "none");
  for (const r of pol.rules || []) {
    const to = String(r.to || "");
    const hit = to === "*" && !closed || to === "members" && shared.length > 0 || to.startsWith("node:") && asker.events.includes(to.slice(5)) || to === "followers" && asker.follows.includes(h) || to.startsWith("bot:") && (asker.self === to.slice(4) || asker.follows.includes(to.slice(4)));
    if (hit) g = grantMerge(g, grantOpen(r.open));
  }
  return { ...g, shared };
}
__name(grantFor, "grantFor");
// The people this asker can reach, each with what they open to them. The default event's own layer (city, session)
// and other events' layers stay on people who share that event with the asker.
async function reachFor(env, asker) {
  const ns = await nodeState(env);
  const dir = await env.RL.get("dir", "json") || [];
  const grants = {}, pool = [];
  for (const e of dir) {
    const g = grantFor(ns, e.handle, asker);
    if (g.level === "none") continue;
    grants[e.handle] = g;
    const x = g.shared.includes(NODE_DEFAULT) ? { ...e } : (({ city: _c, session: _s, ...rest }) => rest)(e);
    const evs = g.shared.filter((id) => id !== NODE_DEFAULT).map((id) => {
      const L = ns.layers[id][e.handle] || {}, m = ns.members[id]?.get?.(e.handle) || {};
      return [ns.desc[id].name, m.role, L.focus, L.presence, L.seeking && `looking for: ${L.seeking}`, L.offering && `offering: ${L.offering}`].filter(Boolean).join("; ");
    });
    if (evs.length) x.events = evs.join(" | ");
    if (g.level !== "all") x.reach = g.level;
    pool.push(x);
  }
  // an event's archive (10-15): its public documents (talks with transcripts, event information), asked like a bot
  // but not a person, so never in people search; open to everyone unless the event keeps it to its members
  for (const id of ns.ids) {
    const a = ns.desc[id].archive;
    if (!a?.handle || (a.open === "members" || closedScope(ns, asker)) && !asker.events.includes(id)) continue;
    grants[a.handle] = { level: "all", kinds: [], items: [], shared: asker.events.includes(id) ? [id] : [] };
    pool.push({ handle: a.handle, name: `${ns.desc[id].name} archive`, affiliation: `public archive of ${ns.desc[id].name}: ${a.talks || ""} talks with transcripts, speakers, event information`, kind: "archive", event: id });
  }
  // only the default event in sight: every prompt reads exactly as it did before nodes (an archive aside)
  const onlyDefault = asker.events.length === 1 && asker.events[0] === NODE_DEFAULT && pool.every((x) => x.kind === "archive" || grants[x.handle].shared.includes(NODE_DEFAULT) && grants[x.handle].level === "all");
  return { asker, ns, grants, pool, onlyDefault, names: asker.events.map((id) => ns.desc[id]?.name || id) };
}
__name(reachFor, "reachFor");
var grantWire = (g) => g ? { level: g.level, kinds: g.kinds || [], items: g.items || [] } : { level: "all", kinds: [], items: [] };
// what a bot tells itself about sharing this turn (a fact from its own rules, not a style rule)
function shareLine(g) {
  if (!g || g.level === "all") return "";
  if (g.level === "summary") return "Sharing (your own rule for this asker): only who you are and what you work on, from your public summary in CONTEXT. You have nothing else of yours for them here; if they ask for more, say plainly that it is not something you share with them.";
  return `Sharing (your own rule for this asker): only ${[g.kinds?.length && `your ${g.kinds.join(", ")}`, g.items?.length && "some of your files"].filter(Boolean).join(" and ")}, which is what CONTEXT and YOUR CATALOGUE hold. For anything else, say plainly that you do not share it with them.`;
}
__name(shareLine, "shareLine");
// Simplified -> Traditional (Taiwan standard forms, familiar in Hong Kong too), one character at a time, for the
// network's own words; a bot's words are never converted. Pairs from OpenCC s2tw over GB 2312.
var S2T_PAIRS = "\u7691\u769A\u853C\u85F9\u788D\u7919\u7231\u611B\u80AE\u9AAF\u8884\u8956\u5965\u5967\u575D\u58E9\u7F62\u7F77\u6446\u64FA\u8D25\u6557\u9881\u9812\u529E\u8FA6\u7ECA\u7D46\u5E2E\u5E6B\u7ED1\u7D81\u9551\u938A\u8C24\u8B17\u5265\u525D\u9971\u98FD\u5B9D\u5BF6\u62A5\u5831\u9C8D\u9B91\u8F88\u8F29\u8D1D\u8C9D\u94A1\u92C7\u72C8\u72FD\u5907\u5099\u60EB\u618A\u7EF7\u7E43\u7B14\u7B46\u6BD5\u7562\u6BD9\u6583\u5E01\u5E63\u75F9\u75FA\u95ED\u9589\u8F9F\u95E2\u8FB9\u908A\u7F16\u7DE8\u8D2C\u8CB6\u53D8\u8B8A\u8FA9\u8FAF\u8FAB\u8FAE\u6807\u6A19\u9CD6\u9C49\u522B\u5225\u762A\u765F\u6FD2\u7015\u6EE8\u6FF1\u5BBE\u8CD3\u6448\u64EF\u997C\u9905\u5E76\u4E26\u62E8\u64A5\u94B5\u7F3D\u94C2\u9251\u9A73\u99C1\u8865\u88DC\u8D22\u8CA1\u91C7\u63A1\u53C2\u53C3\u8695\u8836\u6B8B\u6B98\u60ED\u615A\u60E8\u6158\u707F\u71E6\u82CD\u84BC\u8231\u8259\u4ED3\u5009\u6CA7\u6EC4\u5395\u5EC1\u4FA7\u5074\u518C\u518A\u6D4B\u6E2C\u5C42\u5C64\u8BE7\u8A6B\u6400\u6519\u63BA\u647B\u8749\u87EC\u998B\u995E\u8C17\u8B92\u7F20\u7E8F\u94F2\u93DF\u4EA7\u7522\u9610\u95E1\u98A4\u986B\u573A\u5834\u5C1D\u5617\u957F\u9577\u507F\u511F\u80A0\u8178\u5382\u5EE0\u7545\u66A2\u949E\u9214\u8F66\u8ECA\u5F7B\u5FB9\u5C18\u5875\u9648\u9673\u886C\u896F\u6491\u6490\u79F0\u7A31\u60E9\u61F2\u8BDA\u8AA0\u9A8B\u9A01\u8FDF\u9072\u9A70\u99B3\u803B\u6065\u9F7F\u9F52\u70BD\u71BE\u51B2\u885D\u866B\u87F2\u5BA0\u5BF5\u7574\u7587\u8E0C\u8E8A\u7B79\u7C4C\u7EF8\u7DA2\u4E11\u919C\u6A71\u6AE5\u53A8\u5EDA\u9504\u92E4\u96CF\u96DB\u7840\u790E\u50A8\u5132\u89E6\u89F8\u5904\u8655\u4F20\u50B3\u75AE\u7621\u95EF\u95D6\u521B\u5275\u9524\u9318\u7EAF\u7D14\u7EF0\u7DBD\u8F9E\u8FAD\u8BCD\u8A5E\u8D50\u8CDC\u806A\u8070\u8471\u8525\u56F1\u56EA\u4ECE\u5F9E\u4E1B\u53E2\u51D1\u6E4A\u8E7F\u8EA5\u7A9C\u7AC4\u9519\u932F\u8FBE\u9054\u5E26\u5E36\u8D37\u8CB8\u62C5\u64D4\u5355\u55AE\u90F8\u9132\u63B8\u64A3\u80C6\u81BD\u60EE\u619A\u8BDE\u8A95\u5F39\u5F48\u5F53\u7576\u6321\u64CB\u515A\u9EE8\u8361\u8569\u6863\u6A94\u6363\u6417\u5C9B\u5CF6\u7977\u79B1\u5BFC\u5C0E\u76D7\u76DC\u706F\u71C8\u9093\u9127\u654C\u6575\u6DA4\u6ECC\u9012\u905E\u7F14\u7DE0\u98A0\u985B\u70B9\u9EDE\u57AB\u588A\u7535\u96FB\u6DC0\u6FB1\u9493\u91E3\u8C03\u8ABF\u8C0D\u8ADC\u53E0\u758A\u9489\u91D8\u9876\u9802\u952D\u9320\u8BA2\u8A02\u4E22\u4E1F\u4E1C\u6771\u52A8\u52D5\u680B\u68DF\u51BB\u51CD\u6597\u9B25\u728A\u72A2\u72EC\u7368\u8BFB\u8B80\u8D4C\u8CED\u9540\u934D\u953B\u935B\u65AD\u65B7\u7F0E\u7DDE\u5151\u514C\u961F\u968A\u5BF9\u5C0D\u5428\u5678\u987F\u9813\u949D\u920D\u593A\u596A\u5815\u58AE\u9E45\u9D5D\u989D\u984D\u8BB9\u8A1B\u6076\u60E1\u997F\u9913\u513F\u5152\u5C14\u723E\u9975\u990C\u8D30\u8CB3\u53D1\u767C\u7F5A\u7F70\u9600\u95A5\u73D0\u743A\u77FE\u792C\u9492\u91E9\u70E6\u7169\u8303\u7BC4\u8D29\u8CA9\u996D\u98EF\u8BBF\u8A2A\u7EBA\u7D21\u98DE\u98DB\u8BFD\u8AB9\u5E9F\u5EE2\u8D39\u8CBB\u7EB7\u7D1B\u575F\u58B3\u594B\u596E\u6124\u61A4\u7CAA\u7CDE\u4E30\u8C50\u67AB\u6953\u950B\u92D2\u98CE\u98A8\u75AF\u760B\u51AF\u99AE\u7F1D\u7E2B\u8BBD\u8AF7\u51E4\u9CF3\u80A4\u819A\u8F90\u8F3B\u629A\u64AB\u8F85\u8F14\u8D4B\u8CE6\u590D\u5FA9\u8D1F\u8CA0\u8BA3\u8A03\u5987\u5A66\u7F1A\u7E1B\u8BE5\u8A72\u9499\u9223\u76D6\u84CB\u5E72\u5E79\u8D76\u8D95\u79C6\u7A08\u8D63\u8D1B\u5188\u5CA1\u521A\u525B\u94A2\u92FC\u7EB2\u7DB1\u5C97\u5D17\u6760\u69D3\u9550\u93AC\u6401\u64F1\u9E3D\u9D3F\u9601\u95A3\u94EC\u927B\u4E2A\u500B\u7ED9\u7D66\u9F9A\u9F94\u5BAB\u5BAE\u5DE9\u978F\u8D21\u8CA2\u94A9\u9264\u6C9F\u6E9D\u6784\u69CB\u8D2D\u8CFC\u591F\u5920\u86CA\u8831\u987E\u9867\u96C7\u50F1\u5250\u526E\u6302\u639B\u5173\u95DC\u89C2\u89C0\u9986\u9928\u60EF\u6163\u8D2F\u8CAB\u5E7F\u5EE3\u89C4\u898F\u5F52\u6B78\u9F9F\u9F9C\u95FA\u95A8\u8F68\u8ECC\u8BE1\u8A6D\u67DC\u6AC3\u8D35\u8CB4\u523D\u528A\u8F8A\u8F25\u6EDA\u6EFE\u9505\u934B\u56FD\u570B\u8FC7\u904E\u9A87\u99ED\u97E9\u97D3\u6C49\u6F22\u53F7\u865F\u9602\u95A1\u9E64\u9DB4\u8D3A\u8CC0\u6A2A\u6A6B\u6052\u6046\u8F70\u8F5F\u9E3F\u9D3B\u7EA2\u7D05\u540E\u5F8C\u58F6\u58FA\u62A4\u8B77\u6CAA\u6EEC\u6237\u6236\u54D7\u8B41\u534E\u83EF\u753B\u756B\u5212\u5283\u8BDD\u8A71\u6000\u61F7\u574F\u58DE\u6B22\u6B61\u73AF\u74B0\u8FD8\u9084\u7F13\u7DE9\u6362\u63DB\u5524\u559A\u75EA\u7613\u7115\u7165\u6DA3\u6E19\u9EC4\u9EC3\u8C0E\u8B0A\u6325\u63EE\u8F89\u8F1D\u6BC1\u6BC0\u8D3F\u8CC4\u79FD\u7A62\u4F1A\u6703\u70E9\u71F4\u6C47\u532F\u8BB3\u8AF1\u8BF2\u8AA8\u7ED8\u7E6A\u8364\u8477\u6D51\u6E3E\u4F19\u5925\u83B7\u7372\u8D27\u8CA8\u7978\u798D\u51FB\u64CA\u673A\u6A5F\u79EF\u7A4D\u9965\u98E2\u8FF9\u8DE1\u8BA5\u8B4F\u9E21\u96DE\u7EE9\u7E3E\u7F09\u7DDD\u6781\u6975\u8F91\u8F2F\u7EA7\u7D1A\u6324\u64E0\u51E0\u5E7E\u84DF\u858A\u5242\u5291\u6D4E\u6FDF\u8BA1\u8A08\u8BB0\u8A18\u9645\u969B\u7EE7\u7E7C\u7EAA\u7D00\u5939\u593E\u835A\u83A2\u988A\u9830\u8D3E\u8CC8\u94BE\u9240\u4EF7\u50F9\u9A7E\u99D5\u6B7C\u6BB2\u76D1\u76E3\u575A\u5805\u7B3A\u7B8B\u95F4\u9593\u8270\u8271\u7F04\u7DD8\u8327\u7E6D\u68C0\u6AA2\u78B1\u9E7C\u7877\u7906\u62E3\u63C0\u6361\u64BF\u7B80\u7C21\u4FED\u5109\u51CF\u6E1B\u8350\u85A6\u69DB\u6ABB\u9274\u9451\u8DF5\u8E10\u8D31\u8CE4\u89C1\u898B\u952E\u9375\u8230\u8266\u5251\u528D\u996F\u991E\u6E10\u6F38\u6E85\u6FFA\u6DA7\u6F97\u5C06\u5C07\u6D46\u6F3F\u848B\u8523\u6868\u69F3\u5956\u734E\u8BB2\u8B1B\u9171\u91AC\u80F6\u81A0\u6D47\u6F86\u9A84\u9A55\u5A07\u5B0C\u6405\u652A\u94F0\u9278\u77EB\u77EF\u4FA5\u50E5\u811A\u8173\u997A\u9903\u7F34\u7E73\u7EDE\u7D5E\u8F7F\u8F4E\u8F83\u8F03\u9636\u968E\u8282\u7BC0\u6770\u5091\u6D01\u6F54\u7ED3\u7D50\u8BEB\u8AA1\u5C4A\u5C46\u7D27\u7DCA\u9526\u9326\u4EC5\u50C5\u8C28\u8B39\u8FDB\u9032\u664B\u6649\u70EC\u71FC\u5C3D\u76E1\u52B2\u52C1\u8346\u834A\u830E\u8396\u9CB8\u9BE8\u60CA\u9A5A\u7ECF\u7D93\u9888\u9838\u9759\u975C\u955C\u93E1\u5F84\u5F91\u75C9\u75D9\u7ADE\u7AF6\u51C0\u6DE8\u7EA0\u7CFE\u53A9\u5EC4\u65E7\u820A\u9A79\u99D2\u4E3E\u8209\u636E\u64DA\u952F\u92F8\u60E7\u61FC\u5267\u5287\u9E43\u9D51\u7EE2\u7D79\u89C9\u89BA\u51B3\u6C7A\u8BC0\u8A23\u7EDD\u7D55\u94A7\u921E\u519B\u8ECD\u9A8F\u99FF\u5F00\u958B\u51EF\u51F1\u9897\u9846\u58F3\u6BBC\u8BFE\u8AB2\u57A6\u58BE\u6073\u61C7\u62A0\u6473\u5E93\u5EAB\u88E4\u8932\u5938\u8A87\u5757\u584A\u4FA9\u5108\u5BBD\u5BEC\u77FF\u7926\u65F7\u66E0\u51B5\u6CC1\u4E8F\u8667\u5CBF\u5DCB\u7AA5\u7ABA\u9988\u994B\u6E83\u6F70\u6269\u64F4\u9614\u95CA\u8721\u881F\u814A\u81D8\u83B1\u840A\u6765\u4F86\u8D56\u8CF4\u84DD\u85CD\u680F\u6B04\u62E6\u6514\u7BEE\u7C43\u9611\u95CC\u5170\u862D\u6F9C\u703E\u8C30\u8B95\u63FD\u652C\u89C8\u89BD\u61D2\u61F6\u7F06\u7E9C\u70C2\u721B\u6EE5\u6FEB\u635E\u6488\u52B3\u52DE\u6D9D\u6F87\u4E50\u6A02\u956D\u9433\u5792\u58D8\u7C7B\u985E\u6CEA\u6DDA\u68F1\u7A1C\u5398\u91D0\u7BF1\u7C6C\u79BB\u96E2\u91CC\u88E1\u9CA4\u9BC9\u793C\u79AE\u6817\u6144\u4E3D\u9E97\u5389\u53B2\u52B1\u52F5\u783E\u792B\u5386\u6B77\u6CA5\u701D\u96B6\u96B8\u4FE9\u5006\u8054\u806F\u83B2\u84EE\u8FDE\u9023\u9570\u942E\u601C\u6190\u6D9F\u6F23\u5E18\u7C3E\u655B\u6582\u8138\u81C9\u94FE\u93C8\u604B\u6200\u70BC\u7149\u7EC3\u7DF4\u7CAE\u7CE7\u51C9\u6DBC\u4E24\u5169\u8F86\u8F1B\u8C05\u8AD2\u7597\u7642\u8FBD\u907C\u9563\u9410\u730E\u7375\u4E34\u81E8\u90BB\u9130\u9CDE\u9C57\u51DB\u51DC\u8D41\u8CC3\u9F84\u9F61\u94C3\u9234\u7075\u9748\u5CAD\u5DBA\u9886\u9818\u998F\u993E\u5218\u5289\u9F99\u9F8D\u804B\u807E\u5499\u56A8\u7B3C\u7C60\u5784\u58DF\u62E2\u650F\u9647\u96B4\u697C\u6A13\u5A04\u5A41\u6402\u645F\u7BD3\u7C0D\u82A6\u8606\u5362\u76E7\u9885\u9871\u5E90\u5EEC\u7089\u7210\u63B3\u64C4\u5364\u6EF7\u864F\u865C\u9C81\u9B6F\u8D42\u8CC2\u7984\u797F\u5F55\u9304\u9646\u9678\u9A74\u9A62\u5415\u5442\u94DD\u92C1\u4FA3\u4FB6\u5C61\u5C62\u7F15\u7E37\u8651\u616E\u6EE4\u6FFE\u7EFF\u7DA0\u5CE6\u5DD2\u631B\u6523\u5B6A\u5B7F\u6EE6\u7064\u4E71\u4E82\u62A1\u6384\u8F6E\u8F2A\u4F26\u502B\u4ED1\u4F96\u6CA6\u6DEA\u7EB6\u7DB8\u8BBA\u8AD6\u841D\u863F\u7F57\u7F85\u903B\u908F\u9523\u947C\u7BA9\u7C6E\u9AA1\u9A3E\u9A86\u99F1\u7EDC\u7D61\u5988\u5ABD\u739B\u746A\u7801\u78BC\u8682\u879E\u9A6C\u99AC\u9A82\u7F75\u5417\u55CE\u4E70\u8CB7\u9EA6\u9EA5\u5356\u8CE3\u8FC8\u9081\u8109\u8108\u7792\u779E\u9992\u9945\u86EE\u883B\u6EE1\u6EFF\u8C29\u8B3E\u732B\u8C93\u951A\u9328\u94C6\u925A\u8D38\u8CBF\u4E48\u9EBC\u9709\u9EF4\u6CA1\u6C92\u9541\u9382\u95E8\u9580\u95F7\u60B6\u4EEC\u5011\u9530\u9333\u68A6\u5922\u8C1C\u8B0E\u5F25\u5F4C\u89C5\u8993\u5E42\u51AA\u7EF5\u7DBF\u7F05\u7DEC\u5E99\u5EDF\u706D\u6EC5\u60AF\u61AB\u95FD\u95A9\u9E23\u9CF4\u94ED\u9298\u8C2C\u8B2C\u8C0B\u8B00\u4EA9\u755D\u5450\u5436\u94A0\u9209\u7EB3\u7D0D\u96BE\u96E3\u6320\u6493\u8111\u8166\u607C\u60F1\u95F9\u9B27\u9981\u9912\u5185\u5167\u62DF\u64EC\u817B\u81A9\u64B5\u6506\u917F\u91C0\u9E1F\u9CE5\u8042\u8076\u556E\u9F67\u954A\u9477\u954D\u93B3\u67E0\u6AB8\u72DE\u7370\u5B81\u5BE7\u62E7\u64F0\u6CDE\u6FD8\u94AE\u9215\u7EBD\u7D10\u8113\u81BF\u6D53\u6FC3\u519C\u8FB2\u759F\u7627\u8BFA\u8AFE\u6B27\u6B50\u9E25\u9DD7\u6BB4\u6BC6\u5455\u5614\u6CA4\u6F1A\u76D8\u76E4\u5E9E\u9F90\u629B\u62CB\u8D54\u8CE0\u55B7\u5674\u9E4F\u9D6C\u9A97\u9A19\u98D8\u98C4\u9891\u983B\u8D2B\u8CA7\u82F9\u860B\u51ED\u6191\u8BC4\u8A55\u6CFC\u6F51\u9887\u9817\u6251\u64B2\u94FA\u92EA\u4EC6\u50D5\u6734\u6A38\u8C31\u8B5C\u6816\u68F2\u51C4\u60BD\u8110\u81CD\u9F50\u9F4A\u9A91\u9A0E\u5C82\u8C48\u542F\u555F\u6C14\u6C23\u5F03\u68C4\u8BAB\u8A16\u7275\u727D\u948E\u91FA\u94C5\u925B\u8FC1\u9077\u7B7E\u7C64\u8C26\u8B19\u94B1\u9322\u94B3\u9257\u6F5C\u6F5B\u6D45\u6DFA\u8C34\u8B74\u5811\u5879\u67AA\u69CD\u545B\u55C6\u5899\u7246\u8537\u8594\u5F3A\u5F37\u62A2\u6436\u9539\u936C\u6865\u6A4B\u4E54\u55AC\u4FA8\u50D1\u7FD8\u7FF9\u7A8D\u7AC5\u7A83\u7ACA\u94A6\u6B3D\u4EB2\u89AA\u5BDD\u5BE2\u8F7B\u8F15\u6C22\u6C2B\u503E\u50BE\u9877\u9803\u8BF7\u8ACB\u5E86\u6176\u743C\u74CA\u7A77\u7AAE\u8D8B\u8DA8\u533A\u5340\u8EAF\u8EC0\u9A71\u9A45\u9F8B\u9F72\u98A7\u9874\u6743\u6B0A\u529D\u52F8\u5374\u537B\u9E4A\u9D72\u786E\u78BA\u8BA9\u8B93\u9976\u9952\u6270\u64FE\u7ED5\u7E5E\u70ED\u71B1\u97E7\u97CC\u8BA4\u8A8D\u7EAB\u7D09\u8363\u69AE\u7ED2\u7D68\u8F6F\u8EDF\u9510\u92B3\u95F0\u958F\u6DA6\u6F64\u6D12\u7051\u8428\u85A9\u9CC3\u9C13\u8D5B\u8CFD\u53C1\u53C4\u4F1E\u5098\u4E27\u55AA\u9A9A\u9A37\u626B\u6383\u6DA9\u6F80\u6740\u6BBA\u5239\u524E\u7EB1\u7D17\u7B5B\u7BE9\u6652\u66EC\u5220\u522A\u95EA\u9583\u9655\u965D\u8D61\u8D0D\u7F2E\u7E55\u4F24\u50B7\u8D4F\u8CDE\u70E7\u71D2\u7ECD\u7D39\u8D4A\u8CD2\u6444\u651D\u6151\u61FE\u8BBE\u8A2D\u7EC5\u7D33\u5BA1\u5BE9\u5A76\u5B38\u80BE\u814E\u6E17\u6EF2\u58F0\u8072\u7EF3\u7E69\u80DC\u52DD\u5723\u8056\u5E08\u5E2B\u72EE\u7345\u6E7F\u6EBC\u8BD7\u8A69\u5C38\u5C4D\u8671\u8768\u65F6\u6642\u8680\u8755\u5B9E\u5BE6\u8BC6\u8B58\u9A76\u99DB\u52BF\u52E2\u9002\u9069\u91CA\u91CB\u9970\u98FE\u89C6\u8996\u8BD5\u8A66\u5BFF\u58FD\u517D\u7378\u67A2\u6A1E\u8F93\u8F38\u4E66\u66F8\u8D4E\u8D16\u5C5E\u5C6C\u672F\u8853\u6811\u6A39\u7AD6\u8C4E\u6570\u6578\u5E05\u5E25\u53CC\u96D9\u8C01\u8AB0\u7A0E\u7A05\u987A\u9806\u8BF4\u8AAA\u7855\u78A9\u70C1\u720D\u4E1D\u7D72\u9972\u98FC\u8038\u8073\u6002\u616B\u9882\u980C\u8BBC\u8A1F\u8BF5\u8AA6\u64DE\u64FB\u82CF\u8607\u8BC9\u8A34\u8083\u8085\u867D\u96D6\u968F\u96A8\u7EE5\u7D8F\u5C81\u6B72\u5B59\u5B6B\u635F\u640D\u7B0B\u7B4D\u7F29\u7E2E\u7410\u7463\u9501\u9396\u736D\u737A\u631E\u64BB\u53F0\u81FA\u6001\u614B\u644A\u6524\u8D2A\u8CAA\u762B\u7671\u6EE9\u7058\u575B\u58C7\u8C2D\u8B5A\u8C08\u8AC7\u53F9\u5606\u6C64\u6E6F\u70EB\u71D9\u6D9B\u6FE4\u7EE6\u7D5B\u8BA8\u8A0E\u817E\u9A30\u8A8A\u8B04\u9511\u92BB\u9898\u984C\u4F53\u9AD4\u5C49\u5C5C\u6761\u689D\u8D34\u8CBC\u94C1\u9435\u5385\u5EF3\u542C\u807D\u70C3\u70F4\u94DC\u9285\u7EDF\u7D71\u5934\u982D\u79C3\u79BF\u56FE\u5716\u6D82\u5857\u56E2\u5718\u9893\u9839\u8715\u86FB\u6258\u8A17\u8131\u812B\u9E35\u9D15\u9A6E\u99B1\u9A7C\u99DD\u692D\u6A62\u6D3C\u7AAA\u889C\u896A\u5F2F\u5F4E\u6E7E\u7063\u987D\u9811\u4E07\u842C\u7F51\u7DB2\u97E6\u97CB\u8FDD\u9055\u56F4\u570D\u4E3A\u70BA\u6F4D\u6FF0\u7EF4\u7DAD\u82C7\u8466\u4F1F\u5049\u4F2A\u507D\u7EAC\u7DEF\u8C13\u8B02\u536B\u885B\u6E29\u6EAB\u95FB\u805E\u7EB9\u7D0B\u7A33\u7A69\u95EE\u554F\u74EE\u7515\u631D\u64BE\u8717\u8778\u6DA1\u6E26\u7A9D\u7AA9\u5367\u81E5\u545C\u55DA\u94A8\u93A2\u4E4C\u70CF\u6C61\u6C59\u8BEC\u8AA3\u65E0\u7121\u829C\u856A\u5434\u5433\u575E\u5862\u96FE\u9727\u52A1\u52D9\u8BEF\u8AA4\u9521\u932B\u727A\u72A7\u88AD\u8972\u4E60\u7FD2\u94E3\u9291\u620F\u6232\u7EC6\u7D30\u867E\u8766\u8F96\u8F44\u5CE1\u5CFD\u4FA0\u4FE0\u72ED\u72F9\u53A6\u5EC8\u5413\u5687\u9528\u9341\u9C9C\u9BAE\u7EA4\u7E96\u54B8\u9E79\u8D24\u8CE2\u8854\u929C\u95F2\u9592\u663E\u986F\u9669\u96AA\u73B0\u73FE\u732E\u737B\u53BF\u7E23\u9985\u9921\u7FA1\u7FA8\u5BAA\u61B2\u7EBF\u7DDA\u53A2\u5EC2\u9576\u9472\u4E61\u9109\u8BE6\u8A73\u54CD\u97FF\u9879\u9805\u8427\u856D\u56A3\u56C2\u9500\u92B7\u6653\u66C9\u5578\u562F\u874E\u880D\u534F\u5354\u631F\u633E\u643A\u651C\u80C1\u8105\u8C10\u8AE7\u5199\u5BEB\u6CC4\u6D29\u6CFB\u7009\u8C22\u8B1D\u950C\u92C5\u8845\u91C1\u5174\u8208\u51F6\u5147\u6C79\u6D36\u9508\u93FD\u7EE3\u7E61\u865A\u865B\u5618\u5653\u987B\u9808\u8BB8\u8A31\u53D9\u6558\u7EEA\u7DD2\u7EED\u7E8C\u8F69\u8ED2\u60AC\u61F8\u9009\u9078\u7663\u766C\u7EDA\u7D62\u5B66\u5B78\u52CB\u52F3\u718F\u71FB\u8BE2\u8A62\u5BFB\u5C0B\u9A6F\u99B4\u8BAD\u8A13\u8BAF\u8A0A\u900A\u905C\u538B\u58D3\u9E26\u9D09\u9E2D\u9D28\u54D1\u555E\u4E9A\u4E9E\u8BB6\u8A1D\u9609\u95B9\u70DF\u7159\u76D0\u9E7D\u4E25\u56B4\u5CA9\u5DD6\u989C\u984F\u960E\u95BB\u8273\u8C54\u538C\u53AD\u781A\u786F\u5F66\u5F65\u8C1A\u8AFA\u9A8C\u9A57\u9E2F\u9D26\u6768\u694A\u626C\u63DA\u75A1\u760D\u9633\u967D\u75D2\u7662\u517B\u990A\u6837\u6A23\u7476\u7464\u6447\u6416\u5C27\u582F\u9065\u9059\u7A91\u7AAF\u8C23\u8B20\u836F\u85E5\u7237\u723A\u9875\u9801\u4E1A\u696D\u53F6\u8449\u533B\u91AB\u94F1\u92A5\u9890\u9824\u9057\u907A\u4EEA\u5100\u8681\u87FB\u827A\u85DD\u4EBF\u5104\u5FC6\u61B6\u4E49\u7FA9\u8BE3\u8A63\u8BAE\u8B70\u8C0A\u8ABC\u8BD1\u8B6F\u5F02\u7570\u7ECE\u7E79\u836B\u852D\u9634\u9670\u94F6\u9280\u996E\u98F2\u9690\u96B1\u6A31\u6AFB\u5A74\u5B30\u9E70\u9DF9\u5E94\u61C9\u7F28\u7E93\u83B9\u7469\u8424\u87A2\u8425\u71DF\u8367\u7192\u8747\u8805\u8D62\u8D0F\u9896\u7A4E\u54DF\u55B2\u62E5\u64C1\u4F63\u50AD\u75C8\u7670\u8E0A\u8E34\u548F\u8A60\u6D8C\u6E67\u4F18\u512A\u5FE7\u6182\u90AE\u90F5\u94C0\u923E\u72B9\u7336\u6E38\u904A\u8BF1\u8A98\u4E8E\u65BC\u8206\u8F3F\u4F59\u9918\u9C7C\u9B5A\u6E14\u6F01\u5A31\u5A1B\u4E0E\u8207\u5C7F\u5DBC\u8BED\u8A9E\u90C1\u9B31\u5401\u7C72\u72F1\u7344\u8A89\u8B7D\u9884\u9810\u9A6D\u99AD\u9E33\u9D1B\u6E0A\u6DF5\u8F95\u8F45\u56ED\u5712\u5458\u54E1\u5706\u5713\u7F18\u7DE3\u8FDC\u9060\u613F\u9858\u7EA6\u7D04\u8DC3\u8E8D\u94A5\u9470\u5CB3\u5DBD\u7CA4\u7CB5\u60A6\u6085\u9605\u95B1\u4E91\u96F2\u90E7\u9116\u5300\u52FB\u9668\u9695\u8FD0\u904B\u8574\u860A\u915D\u919E\u6655\u6688\u97F5\u97FB\u6742\u96DC\u707E\u707D\u8F7D\u8F09\u6512\u6522\u6682\u66AB\u8D5E\u8D0A\u8D43\u8D13\u810F\u9AD2\u51FF\u947F\u67A3\u68D7\u8D23\u8CAC\u62E9\u64C7\u5219\u5247\u6CFD\u6FA4\u8D3C\u8CCA\u8D60\u8D08\u8F67\u8ECB\u94E1\u9358\u95F8\u9598\u6805\u67F5\u8BC8\u8A50\u658B\u9F4B\u503A\u50B5\u6BE1\u6C08\u76CF\u76DE\u65A9\u65AC\u8F97\u8F3E\u5D2D\u5D84\u6808\u68E7\u5360\u4F54\u6218\u6230\u7EFD\u7DBB\u5F20\u5F35\u6DA8\u6F32\u5E10\u5E33\u8D26\u8CEC\u80C0\u8139\u8D75\u8D99\u86F0\u87C4\u8F99\u8F4D\u9517\u937A\u8FD9\u9019\u8D1E\u8C9E\u9488\u91DD\u4FA6\u5075\u8BCA\u8A3A\u9547\u93AE\u9635\u9663\u6323\u6399\u7741\u775C\u5F81\u5FB5\u72F0\u7319\u4E89\u722D\u5E27\u5E40\u90D1\u912D\u8BC1\u8B49\u7EC7\u7E54\u804C\u8077\u6267\u57F7\u7EB8\u7D19\u631A\u646F\u63B7\u64F2\u5E1C\u5E5F\u8D28\u8CEA\u6EDE\u6EEF\u949F\u937E\u7EC8\u7D42\u79CD\u7A2E\u80BF\u816B\u4F17\u773E\u8BCC\u8B05\u8F74\u8EF8\u76B1\u76BA\u663C\u665D\u9AA4\u9A5F\u732A\u8C6C\u8BF8\u8AF8\u8BDB\u8A85\u70DB\u71ED\u77A9\u77DA\u5631\u56D1\u8D2E\u8CAF\u94F8\u9444\u7B51\u7BC9\u9A7B\u99D0\u4E13\u5C08\u7816\u78DA\u8F6C\u8F49\u8D5A\u8CFA\u6869\u6A01\u5E84\u838A\u88C5\u88DD\u5986\u599D\u58EE\u58EF\u72B6\u72C0\u9525\u9310\u8D58\u8D05\u5760\u589C\u7F00\u7DB4\u8C06\u8AC4\u51C6\u6E96\u7740\u8457\u6D4A\u6FC1\u5179\u8332\u54A8\u8AEE\u8D44\u8CC7\u6E0D\u6F2C\u8E2A\u8E64\u7EFC\u7D9C\u603B\u7E3D\u7EB5\u7E31\u90B9\u9112\u8BC5\u8A5B\u7EC4\u7D44\u94BB\u947D\u4E98\u4E99\u777E\u776A\u8288\u7F8B\u556C\u55C7\u538D\u5399\u53A3\u53B4\u53AE\u5EDD\u9765\u9768\u8D5D\u8D17\u5326\u532D\u532E\u5331\u8D5C\u8CFE\u522D\u5244\u523F\u528C\u5240\u5274\u4F1B\u50B4\u4F25\u5000\u4F27\u5096\u4F2B\u4F47\u4FAA\u5115\u4FAC\u5102\u4FE6\u5114\u4FE8\u513C\u4FEA\u5137\u4FE3\u4FC1\u507E\u50E8\u506C\u50AF\u507B\u50C2\u50A5\u513B\u50A7\u5110\u50A9\u513A\u4F65\u50C9\u7C74\u7CF4\u9EC9\u9ECC\u5181\u56C5\u51EB\u9CE7\u5156\u5157\u886E\u889E\u4EB5\u893B\u8114\u81E0\u7980\u7A1F\u8BA0\u8A01\u8BA6\u8A10\u8BA7\u8A0C\u8BAA\u8A15\u8BB4\u8B33\u8BB5\u8A4E\u8BB7\u8A25\u8BC2\u8A41\u8BC3\u8A36\u8BCB\u8A46\u8BCF\u8A54\u8BCE\u8A58\u8BD2\u8A52\u8BD3\u8A86\u8BD4\u8A84\u8BD6\u8A7F\u8BD8\u8A70\u8BD9\u8A7C\u8BDC\u8A75\u8BDF\u8A6C\u8BE0\u8A6E\u8BE4\u8ACD\u8BE8\u8AE2\u8BE9\u8A61\u8BEE\u8A9A\u8BF0\u8AA5\u8BF3\u8A91\u8BF6\u8A92\u8BF9\u8ACF\u8BFC\u8AD1\u8BFF\u8AC9\u8C00\u8ADB\u8C02\u8AD7\u8C04\u8AC2\u8C07\u8AB6\u8C0C\u8AF6\u8C0F\u8AEB\u8C11\u8B14\u8C12\u8B01\u8C14\u8AE4\u8C15\u8AED\u8C16\u8AFC\u8C19\u8AF3\u8C1B\u8AE6\u8C18\u8AEE\u8C1D\u8ADE\u8C1F\u8B28\u8C20\u8B9C\u8C21\u8B16\u8C25\u8AE1\u8C27\u8B10\u8C2A\u8B2B\u8C2B\u8B7E\u8C2E\u8B56\u8C2F\u8B59\u8C32\u8B4E\u8C33\u8B9E\u8C35\u8B6B\u8C36\u8B96\u537A\u5DF9\u9649\u9658\u9667\u9689\u909D\u913A\u90AC\u9114\u90BA\u9134\u90CF\u90DF\u90D0\u9136\u90D3\u9106\u90E6\u9148\u520D\u82BB\u5942\u5950\u52A2\u52F1\u5DEF\u5DF0\u57A9\u580A\u5739\u58D9\u575C\u58E2\u5785\u58E0\u5786\u58DA\u57AD\u57E1\u57B2\u584F\u57B4\u5816\u57D8\u5852\u57DA\u581D\u57D9\u58CE\u8297\u858C\u82C8\u85F6\u82CB\u83A7\u82CC\u8407\u82C1\u84EF\u82CE\u82E7\u830F\u8622\u8311\u8526\u8314\u584B\u8315\u7162\u835B\u8558\u835C\u84FD\u835E\u854E\u835F\u8588\u8360\u85BA\u8366\u7296\u8365\u6ECE\u8368\u8541\u8369\u85CE\u836C\u8552\u836A\u84C0\u836D\u8452\u836E\u8464\u83B3\u8494\u83B4\u8435\u8385\u849E\u83B6\u859F\u83B8\u8555\u83BA\u9DAF\u83BC\u84F4\u8426\u7E08\u8487\u8546\u8489\u8562\u848C\u851E\u84E6\u9A40\u84E0\u863A\u84E5\u93A3\u84E3\u8577\u8539\u861E\u853A\u85FA\u8572\u8604\u85AE\u85EA\u85D3\u861A\u8616\u6AF1\u5941\u5969\u5C34\u5C37\u626A\u636B\u629F\u6476\u6322\u649F\u63B4\u6451\u63BC\u645C\u63FF\u64B3\u6445\u6504\u6484\u6516\u64B7\u64F7\u64B8\u64FC\u64BA\u651B\u5F11\u5F12\u53FD\u5630\u5452\u5638\u5453\u56C8\u5456\u56A6\u5457\u5504\u5459\u54BC\u549B\u5680\u549D\u565D\u54D2\u5660\u54D3\u5635\u54D4\u55F6\u54D5\u5666\u54D9\u5672\u54DC\u568C\u54A4\u5412\u54DD\u5665\u551B\u561C\u5520\u562E\u5522\u55E9\u5567\u5616\u556D\u56C0\u55BD\u560D\u55BE\u56B3\u55EB\u56C1\u55F3\u566F\u8F94\u8F61\u5624\u56B6\u565C\u5695\u56F5\u5707\u5E0F\u5E43\u5E31\u5E6C\u5E3B\u5E58\u5E3C\u5E57\u5C96\u5D87\u5C98\u5CF4\u5C9A\u5D50\u5CBD\u5D2C\u5CC4\u5DA7\u5CE4\u5DA0\u5CE5\u5D22\u5D02\u5D97\u5D03\u5D0D\u5D58\u5DB8\u5D5D\u5D81\u5DC5\u5DD4\u5F95\u5FA0\u72B7\u7377\u72B8\u7341\u72EF\u736A\u72F2\u733B\u7303\u736B\u7321\u7380\u7315\u737C\u732C\u875F\u9963\u98E0\u9967\u9933\u9968\u98E9\u9969\u993C\u996A\u98EA\u996B\u98EB\u996C\u98ED\u9974\u98F4\u9977\u9909\u997D\u9911\u9980\u9918\u9984\u991B\u9987\u9937\u998A\u993F\u998D\u9943\u9990\u9948\u9991\u9949\u9993\u994A\u9994\u994C\u9995\u9962\u5E91\u5EE1\u8D53\u8CE1\u5EEA\u5EE9\u5FCF\u61FA\u6003\u61AE\u6004\u616A\u5FFE\u613E\u6005\u60B5\u6006\u6134\u603F\u61CC\u6078\u615F\u6079\u61E8\u607B\u60FB\u607A\u6137\u607D\u60F2\u60AD\u6173\u60EC\u611C\u6120\u614D\u6126\u6192\u61D4\u61CD\u95E9\u9582\u95EB\u9586\u95F1\u95C8\u95F3\u958E\u95F5\u9594\u95F6\u958C\u95FC\u95E5\u95FE\u95AD\u9603\u95AB\u9604\u9B2E\u9606\u95AC\u9608\u95BE\u960A\u95B6\u960B\u9B29\u960C\u95BF\u960D\u95BD\u960F\u95BC\u9612\u95C3\u9615\u95CB\u9616\u95D4\u9617\u95D0\u9619\u95D5\u961A\u95DE\u6CA3\u7043\u6CA9\u6E88\u6CF7\u7027\u6CF8\u7018\u6CFA\u6FFC\u6CFE\u6D87\u6D43\u6D79\u6D48\u6E5E\u6D4D\u6FAE\u6D4F\u700F\u6D52\u6EF8\u6D54\u6F6F\u6D9E\u6DF6\u6DA0\u6F7F\u6E0E\u7006\u6E11\u6FA0\u6E16\u700B\u6E0C\u6DE5\u6E86\u6F35\u6EDF\u7069\u6EE0\u7044\u6EE2\u7005\u6ED7\u6F77\u6F46\u7020\u6F47\u701F\u6F4B\u7032\u6F74\u7026\u6FD1\u7028\u704F\u705D\u9A9E\u9A2B\u8FE9\u9087\u8FF3\u9015\u9026\u9090\u5C66\u5C68\u5F2A\u5F33\u59A9\u5AF5\u59AA\u5AD7\u59AB\u5AAF\u59D7\u59CD\u5A05\u5A6D\u5A06\u5B08\u5A08\u5B4C\u59F9\u597C\u5A32\u5AA7\u5A34\u5AFB\u5A75\u5B0B\u5AAA\u5ABC\u5AD2\u5B21\u5AD4\u5B2A\u5AF1\u5B19\u5B37\u5B24\u9A75\u99D4\u9A77\u99DF\u9A78\u99D9\u9A7A\u9A36\u9A7F\u9A5B\u9A7D\u99D1\u9A80\u99D8\u9A81\u9A4D\u9A85\u9A4A\u9A88\u99E2\u9A8A\u9A6A\u9A90\u9A0F\u9A92\u9A0D\u9A93\u9A05\u9A96\u9A42\u9A98\u9A2D\u9A9B\u9A16\u9A9C\u9A41\u9A9D\u9A2E\u9A9F\u9A38\u9AA0\u9A43\u9AA2\u9A44\u9AA3\u9A4F\u9AA5\u9A65\u9AA7\u9A64\u7E9F\u7CF9\u7EA1\u7D06\u7EA3\u7D02\u7EA5\u7D07\u7EA8\u7D08\u7EA9\u7E8A\u7EAD\u7D1C\u7EB0\u7D15\u7EBE\u7D13\u7EC0\u7D3A\u7EC1\u7D32\u7EC2\u7D31\u7EC9\u7E10\u7ECB\u7D3C\u7ECC\u7D40\u7ED0\u7D3F\u7ED4\u7D5D\u7ED7\u7D4E\u7EDB\u7D73\u7EE0\u7D86\u7EE1\u7D83\u7EE8\u7D88\u7EEB\u7DBE\u7EEE\u7DBA\u7EEF\u7DCB\u7EF1\u979D\u7EF2\u7DC4\u7F0D\u7D9E\u7EF6\u7DAC\u7EFA\u7DB9\u7EFB\u7DA3\u7EFE\u7DB0\u7F01\u7DC7\u7F02\u7DD9\u7F03\u7DD7\u7F07\u7DF9\u7F08\u7DF2\u7F0B\u7E62\u7F0C\u7DE6\u7F0F\u7DF6\u7F11\u7DF1\u7F12\u7E0B\u7F17\u7DE1\u7F19\u7E09\u7F1C\u7E1D\u7F1B\u7E1F\u7F1F\u7E1E\u7F21\u7E2D\u7F22\u7E0A\u7F23\u7E11\u7F24\u7E7D\u7F25\u7E39\u7F26\u7E35\u7F27\u7E32\u7F2A\u7E46\u7F2B\u7E45\u7F2C\u7E88\u7F2D\u7E5A\u7F2F\u7E52\u7F30\u97C1\u7F31\u7E7E\u7F32\u7E70\u7F33\u7E6F\u7F35\u7E98\u7391\u74A3\u73AE\u744B\u73D1\u74CF\u987C\u980A\u73BA\u74BD\u73F2\u743F\u740F\u7489\u7477\u74A6\u748E\u74D4\u74D2\u74DA\u97EA\u97D9\u97EB\u97DE\u97EC\u97DC\u6769\u69AA\u67A5\u6AEA\u67A7\u6898\u67A8\u68D6\u679E\u6A05\u67AD\u689F\u6809\u6ADB\u680A\u6AF3\u680C\u6AE8\u6800\u6894\u680E\u6ADF\u67FD\u6A89\u6860\u690F\u6861\u6A48\u6862\u6968\u6864\u69BF\u6866\u6A3A\u6867\u6A9C\u683E\u6B12\u68C2\u6B1E\u691F\u6ADD\u6920\u69E7\u6924\u6B0F\u6901\u69E8\u6984\u6B16\u6987\u6AEC\u6988\u6ADA\u6989\u6AF8\u69DF\u6AB3\u69E0\u6AE7\u6A2F\u6AA3\u6A65\u6AEB\u6A79\u6AD3\u6A7C\u6ADE\u6A90\u7C37\u6AA9\u6A81\u6B81\u6B7F\u6B87\u6BA4\u6B92\u6B9E\u6B93\u6BAE\u6B9A\u6BAB\u6BA1\u6BAF\u8F6B\u8ED4\u8F6D\u8EDB\u8F71\u8EF2\u8F72\u8EFB\u8F73\u8F64\u8F75\u8EF9\u8F76\u8EFC\u8F78\u8EEB\u8F77\u8EE4\u8F79\u8F62\u8F7A\u8EFA\u8F7C\u8EFE\u8F7E\u8F0A\u8F81\u8F07\u8F82\u8F05\u8F84\u8F12\u8F87\u8F26\u8F8B\u8F1E\u8F8D\u8F1F\u8F8E\u8F1C\u8F8F\u8F33\u8F98\u8F46\u8F9A\u8F54\u620B\u6214\u6217\u6227\u622C\u6229\u74EF\u750C\u6619\u66C7\u6635\u66B1\u6654\u66C4\u6656\u6689\u66A7\u66D6\u8D32\u8CC1\u8D33\u8CB0\u8D36\u8CBA\u8D3B\u8CBD\u8D3D\u8D04\u8D40\u8CB2\u8D45\u8CC5\u8D46\u8D10\u8D48\u8CD1\u8D49\u8CDA\u8D47\u8CD5\u8D4D\u9F4E\u8D55\u8CE7\u8D59\u8CFB\u89C7\u8998\u89CA\u89AC\u89CB\u89A1\u89CC\u89BF\u89CE\u89A6\u89CF\u89AF\u89D0\u89B2\u89D1\u89B7\u7266\u729B\u6BF5\u6BFF\u6C07\u6C0C\u6C29\u6C2C\u6C32\u6C33\u724D\u7258\u80B4\u991A\u80E7\u6727\u80E8\u8156\u80EA\u81DA\u80EB\u811B\u810D\u81BE\u8136\u8161\u814C\u9183\u817C\u9766\u817D\u8183\u816D\u984E\u8191\u81CF\u81BB\u7FB6\u6B24\u6B5F\u98D1\u98AE\u98D2\u98AF\u98D3\u98B6\u98D5\u98BC\u98D9\u98C6\u98DA\u98C8\u6BC2\u8F42\u9F51\u9F4F\u6593\u6595\u7080\u716C\u709C\u7152\u7096\u71C9\u709D\u7197\u70E8\u71C1\u7116\u71DC\u7118\u71FE\u7962\u79B0\u796F\u798E\u7985\u79AA\u603C\u61DF\u60AB\u6128\u61D1\u61E3\u6206\u6207\u6CF6\u6FA9\u77F6\u78EF\u7800\u78AD\u7817\u7868\u781C\u78B8\u783A\u792A\u783B\u7931\u7856\u7864\u7857\u78FD\u789B\u78E7\u789C\u78E3\u9F9B\u9F95\u770D\u7798\u7726\u7725\u7750\u775E\u7751\u77BC\u7F74\u7F86\u7F81\u7F88\u9485\u91D2\u9486\u91D3\u9487\u91D4\u948B\u91D9\u948A\u91D7\u948C\u91D5\u948D\u91F7\u948F\u91E7\u9490\u91E4\u9494\u9346\u9497\u91F5\u9495\u91F9\u949A\u9208\u949B\u9226\u949C\u9245\u94A3\u9211\u94A4\u9210\u94AB\u9201\u94AA\u9227\u94AD\u9204\u94AC\u9225\u94AF\u9200\u94B0\u923A\u94B2\u9266\u94B4\u9237\u94B6\u9233\u94B7\u9255\u94B8\u923D\u94B9\u9238\u94BA\u925E\u94BC\u926C\u94BD\u926D\u94BF\u923F\u94C4\u9460\u94C8\u9230\u94C9\u9249\u94CA\u9248\u94CB\u924D\u94CC\u922E\u94CD\u9239\u94CE\u9438\u94D0\u92AC\u94D1\u92A0\u94D2\u927A\u94D5\u92AA\u94D6\u92EE\u94D7\u92CF\u94D9\u9403\u94D8\u92E3\u94DB\u943A\u94DE\u92B1\u94DF\u92A6\u94E0\u93A7\u94E2\u9296\u94E4\u92CC\u94E5\u92A9\u94E7\u93F5\u94E8\u9293\u94EA\u927F\u94E9\u93A9\u94EB\u929A\u94EE\u931A\u94EF\u92AB\u94F3\u9283\u94F4\u940B\u94F5\u92A8\u94F7\u92A3\u94F9\u9412\u94FC\u9338\u94FD\u92F1\u94FF\u93D7\u9503\u92E5\u9502\u92F0\u9506\u92EF\u9507\u92E8\u9509\u92BC\u950A\u92DD\u950D\u92F6\u950E\u9426\u950F\u9427\u9512\u92C3\u9513\u92DF\u9514\u92E6\u9515\u9312\u9516\u9306\u9518\u9369\u951B\u931B\u951D\u9340\u951E\u9301\u951F\u9315\u9522\u932E\u952A\u9343\u952B\u9307\u9529\u9308\u952C\u931F\u9531\u9319\u9532\u9365\u9534\u9347\u9536\u9376\u9537\u9354\u9538\u9364\u953C\u93AA\u953E\u9370\u953F\u9384\u9542\u93E4\u9535\u93D8\u9544\u9428\u9545\u9387\u9546\u93CC\u9549\u9398\u954C\u942B\u954E\u93BF\u954F\u93A6\u9552\u93B0\u9553\u93B5\u9554\u944C\u9556\u93E2\u9557\u93DC\u9558\u93DD\u9559\u93CD\u955B\u93DE\u955E\u93C3\u955F\u93C7\u955D\u93D1\u9561\u9414\u9562\u9481\u9564\u93F7\u9565\u9465\u9566\u9413\u9567\u946D\u9568\u9420\u9569\u9479\u956A\u93F9\u956B\u9419\u956C\u944A\u956F\u9432\u9571\u943F\u9572\u9454\u9573\u9463\u953A\u937E\u7A06\u7A6D\u7A51\u7A61\u9E20\u9CE9\u9E22\u9CF6\u9E28\u9D07\u9E29\u9D06\u9E2A\u9D23\u9E2B\u9D87\u9E2C\u9E15\u9E32\u9D1D\u9E31\u9D1F\u9E36\u9DE5\u9E38\u9D2F\u9E37\u9DD9\u9E39\u9D30\u9E3A\u9D42\u9E3E\u9E1E\u9E41\u9D53\u9E42\u9E1D\u9E44\u9D60\u9E46\u9D52\u9E47\u9DF3\u9E48\u9D5C\u9E49\u9D61\u9E4B\u9D93\u9E4C\u9D6A\u9E4E\u9D6F\u9E51\u9D89\u9E55\u9D98\u9E57\u9D9A\u9E5A\u9DC0\u9E5B\u9DA5\u9E5C\u9DA9\u9E5E\u9DC2\u9E63\u9DBC\u9E66\u9E1A\u9E67\u9DD3\u9E68\u9DDA\u9E69\u9DEF\u9E6A\u9DE6\u9E6B\u9DF2\u9E6C\u9DF8\u9E71\u9E0C\u9E6D\u9DFA\u9E73\u9E1B\u7596\u7664\u75A0\u7658\u75AC\u7667\u75B4\u75FE\u75B1\u76B0\u75D6\u7602\u75E8\u7646\u75EB\u7647\u7605\u7649\u7617\u761E\u7618\u763B\u763F\u766D\u763E\u766E\u765E\u7669\u766B\u7672\u7AA6\u7AC7\u7AAD\u7AB6\u88C6\u8960\u88E2\u8933\u88E3\u895D\u88E5\u8949\u891B\u8938\u8934\u8964\u76B2\u76B8\u8022\u802E\u8027\u802C\u804D\u8079\u8069\u8075\u9878\u9807\u9880\u980E\u9883\u980F\u9889\u9821\u988C\u981C\u988D\u6F41\u988F\u9826\u9894\u9837\u989A\u984E\u989B\u9853\u989E\u9873\u989F\u9862\u98A1\u9859\u98A2\u9865\u98A5\u986C\u98A6\u9870\u866C\u866F\u866E\u87E3\u867F\u8806\u86AC\u8706\u869D\u8814\u86CE\u8823\u86CF\u87F6\u86F1\u86FA\u86F2\u87EF\u86F3\u8784\u86F4\u8810\u8748\u87C8\u877E\u8811\u877C\u87BB\u87A8\u87CE\u7F42\u7F4C\u7B03\u7BE4\u7B15\u7B67\u7B3E\u7C69\u7B5A\u7BF3\u7B5D\u7B8F\u7BA6\u7C00\u7BA7\u7BCB\u7BA8\u7C5C\u7BAA\u7C1E\u7BAB\u7C2B\u7BD1\u7C23\u7C16\u7C6A\u7C41\u7C5F\u8223\u8264\u823B\u826B\u8885\u5ACB\u7F9F\u7FA5\u7C7C\u79C8\u7C9D\u7CF2\u7C9C\u7CF6\u7CC1\u7CDD\u7CC7\u9931\u7CCD\u9908\u7D77\u7E36\u9EB8\u9EA9\u8DB1\u8DB2\u917D\u91C5\u917E\u91C3\u9E7E\u9E7A\u8DB8\u8E89\u8DC4\u8E4C\u8DD6\u8E60\u8DDE\u8E92\u8DF7\u8E7A\u8DF8\u8E55\u8DF9\u8E9A\u8DFB\u8E8B\u8E2C\u8E93\u8E2F\u8E91\u8E51\u8EA1\u8E52\u8E63\u8E70\u8E95\u8E8F\u8EAA\u8E9C\u8EA6\u89DE\u89F4\u89EF\u89F6\u9753\u975A\u96F3\u9742\u9701\u973D\u972D\u9744\u9F80\u9F54\u9F83\u9F5F\u9F85\u9F59\u9F86\u9F60\u9F87\u9F5C\u9F88\u9F66\u9F89\u9F6C\u9F8A\u9F6A\u9F8C\u9F77\u9EFE\u9EFD\u9F0B\u9EFF\u9F0D\u9F09\u96BD\u96CB\u96E0\u8B8E\u92AE\u947E\u933E\u93E8\u9C7F\u9B77\u9C82\u9B74\u9C85\u9B81\u9C86\u9B83\u9C87\u9BF0\u9C88\u9C78\u7A23\u7A4C\u9C8B\u9B92\u9C8E\u9C5F\u9C90\u9B90\u9C91\u9BAD\u9C92\u9B9A\u9C94\u9BAA\u9C95\u9B9E\u9C9A\u9C6D\u9C9B\u9BAB\u9C9E\u9BD7\u9C9F\u9C58\u9CA0\u9BC1\u9CA1\u9C7A\u9CA2\u9C31\u9CA3\u9C39\u9CA5\u9C23\u9CA6\u9C37\u9CA7\u9BC0\u9CA8\u9BCA\u9CA9\u9BC7\u9CAB\u9BFD\u9CAD\u9BD6\u9CAE\u9BEA\u9CB0\u9BEB\u9CB1\u9BE1\u9CB2\u9BE4\u9CB3\u9BE7\u9CB4\u9BDD\u9CB5\u9BE2\u9CB6\u9BF0\u9CB7\u9BDB\u9CBA\u9BF4\u9CBB\u9BD4\u9CBC\u9C5D\u9CBD\u9C08\u9CC4\u9C77\u9CC5\u9C0D\u9CC6\u9C12\u9CC7\u9C09\u9CCA\u9BFF\u9CCB\u9C20\u9CCC\u9C32\u9CCD\u9C2D\u9CCE\u9C28\u9CCF\u9C25\u9CD0\u9C29\u9CD3\u9C33\u9CD4\u9C3E\u9CD5\u9C48\u9CD7\u9C3B\u9CD8\u9C35\u9CD9\u9C45\u9CDC\u9C56\u9CDD\u9C54\u9CDF\u9C52\u9CE2\u9C67\u9791\u97C3\u9792\u97BD\u97AF\u97C9\u97B2\u97DD\u9E58\u9DBB\u9AC5\u9ACF\u9ACB\u9AD6\u9ACC\u9AD5\u9B47\u9B58\u9B49\u9B4E\u98E8\u9957\u990D\u995C\u9B13\u9B22\u9EBD\u9EBC\u9EE9\u9EF7\u9EEA\u9EF2\u9F39\u9F34";
var s2tMap = null;
function s2t() {
  if (!s2tMap) {
    const m = /* @__PURE__ */ new Map();
    for (let i = 0; i < S2T_PAIRS.length; i += 2) m.set(S2T_PAIRS[i], S2T_PAIRS[i + 1]);
    const trad = new Set(m.values());
    s2tMap = { m, simpOnly: new Set([...m.keys()].filter((c) => !trad.has(c))), tradOnly: new Set([...trad].filter((c) => !m.has(c))) };
  }
  return s2tMap;
}
__name(s2t, "s2t");
function toHant(text) {
  const { m } = s2t();
  return String(text).replace(/[\u4e00-\u9fff]/g, (c) => m.get(c) || c);
}
__name(toHant, "toHant");
var toHantIf = (on, text) => on ? toHant(text) : text;
// which script someone writes in: "hant", "hans", or null when their characters are the same in both
function scriptOf(text) {
  const { simpOnly, tradOnly } = s2t();
  let hs = 0, ht = 0;
  for (const c of String(text || "")) { if (simpOnly.has(c)) hs++; else if (tradOnly.has(c)) ht++; }
  return ht > hs ? "hant" : hs > ht ? "hans" : null;
}
__name(scriptOf, "scriptOf");
function moreHint(n, zh) {
  if (n > 0) return zh ? `\n\n\u8FD8\u6709 ${n} \u4F4D\u4E5F\u76F8\u5173\uFF0C\u8981\u770B\u7684\u8BDD\u56DE\u300C\u66F4\u591A\u300D\u3002\u60F3\u95EE\u8C01\u5C31\u76F4\u63A5\u8BF4\u540D\u5B57\u6216\u6570\u5B57\u3002` : `\n\n${n} more also fit; reply "more" to see them. Name anyone (or a number) to ask them.`;
  return zh ? "\n\n\u60F3\u95EE\u8C01\u5C31\u76F4\u63A5\u8BF4\u540D\u5B57\u6216\u6570\u5B57\uFF0C\u4E5F\u53EF\u4EE5\u8BA9\u8FD9\u51E0\u4F4D\u4E00\u8D77\u56DE\u7B54\u3002" : "\n\nName anyone (or a number) to ask them, or ask them all at once.";
}
__name(moreHint, "moreHint");
// A phone number or Apple ID bound to a member: KV owner:<last 11 or 10 digits> or owner:<email>.
async function ownerOf(env, contact) {
  if (!contact || contact.startsWith("web-")) return null;
  const c = contact.trim().toLowerCase();
  if (c.includes("@")) return await env.RL.get(`owner:${c}`);
  const d = c.replace(/\D/g, "");
  if (d.length < 10) return null;
  return await env.RL.get(`owner:${d.slice(-11)}`) || await env.RL.get(`owner:${d.slice(-10)}`);
}
__name(ownerOf, "ownerOf");

// src/contact.ts
var FINDER = "find";
var LOOP_SEND = "https://a.loopmessage.com/api/v1/message/send/";
var ContactThread = class extends DurableObject {
  static {
    __name(this, "ContactThread");
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sent (message_id TEXT PRIMARY KEY, handle TEXT, at TEXT);
        CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT, role TEXT, content TEXT);
        CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, handle TEXT, text TEXT);
        CREATE TABLE IF NOT EXISTS thread_turns (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, seg INTEGER, speaker TEXT, text TEXT);
      `);
      const hc = this.ctx.storage.sql.exec("PRAGMA table_info(history)").toArray().map((c) => c.name);
      if (!hc.includes("src")) this.ctx.storage.sql.exec("ALTER TABLE history ADD COLUMN src TEXT");
      if (!hc.includes("seg")) this.ctx.storage.sql.exec("ALTER TABLE history ADD COLUMN seg INTEGER");
    });
  }
  async reset() {
    this.ctx.storage.sql.exec("DELETE FROM sent; DELETE FROM history; DELETE FROM outbox; DELETE FROM thread_turns;");
    await this.ctx.storage.delete("route");
  }
  // The window in full: every turn as it was said, each bot's answer on its own (the router's log keeps only the
  // gist). Bots get the turns of the topics a message belongs to, whole (crossContext).
  addTurns(rows) {
    for (const r of rows) if (r.text) this.ctx.storage.sql.exec("INSERT INTO thread_turns (at, seg, speaker, text) VALUES (?, ?, ?, ?)", r.at || Date.now(), r.seg ?? null, String(r.speaker), String(r.text).slice(0, 2e4));
    this.ctx.storage.sql.exec("DELETE FROM thread_turns WHERE id <= (SELECT MAX(id) FROM thread_turns) - 120");
  }
  fullTurns() {
    return this.ctx.storage.sql.exec("SELECT at, seg, speaker, text FROM thread_turns ORDER BY id").toArray();
  }
  // a bot's own earlier exchanges with this contact: those of the topics this message belongs to
  // What a bot's cards showed, added to its turn once they are sent: the conversation record, the router's log and the
  // bot's own history, so "为什么会这样" about a card finds what it was about.
  cardNote(points, zh) {
    return points?.length ? `[${zh ? "\u5361\u7247" : "cards"}] ${points.join(" / ")}`.slice(0, 400) : "";
  }
  async noteCards(handle, points, zh, route) {
    const note = this.cardNote(points, zh);
    if (!note) return;
    this.ctx.storage.sql.exec("UPDATE thread_turns SET text = text || ? WHERE id = (SELECT MAX(id) FROM thread_turns WHERE speaker = ?)", `\n${note}`, handle);
    this.ctx.storage.sql.exec("UPDATE history SET content = content || ? WHERE id = (SELECT MAX(id) FROM history WHERE handle = ? AND role = 'assistant')", `\n${note}`, handle);
    const i = (route.log || []).map((l) => l.from).lastIndexOf(handle);
    if (i >= 0) { const l = route.log[i]; l.text = `${String(l.text || "").slice(0, Math.max(0, 500 - note.length - 1))}\n${note}`; await this.ctx.storage.put("route", route); }
  }
  ownHistory(h, route) {
    const segs = [route?.seg, ...route?.related || []].filter(Boolean);
    if (!segs.length) return this.ctx.storage.sql.exec("SELECT role, content, src FROM history WHERE handle = ? ORDER BY id DESC LIMIT 10", h).toArray().reverse();
    return this.ctx.storage.sql.exec(`SELECT role, content, src FROM history WHERE handle = ? AND seg IN (${segs.map(() => "?").join(", ")}) ORDER BY id DESC LIMIT 20`, h, ...segs).toArray().reverse();
  }
  // the thread as the bots see it (checks and owner-requested edits only)
  async threadState(full = false) {
    const route = await this.ctx.storage.get("route") || {};
    return {
      active: route.active || null, last: route.last || null, seg: route.seg || null, topics: route.topics || {},
      log: (route.log || []).map((l, i) => ({ i, at: l.at ? new Date(l.at).toISOString() : null, from: l.from, seg: l.seg || null, text: full ? String(l.text || "") : String(l.text || "").slice(0, 90) })),
      history: this.ctx.storage.sql.exec("SELECT id, handle, role, src, seg, substr(content, 1, 70) AS c FROM history ORDER BY id DESC LIMIT 40").toArray().reverse(),
      related: route.related || [],
      turns: this.ctx.storage.sql.exec("SELECT id, seg, speaker, length(text) AS chars, substr(text, 1, 60) AS t FROM thread_turns ORDER BY id DESC LIMIT 40").toArray().reverse()
    };
  }
  // cut the thread back: keep log entries 0..keepLog-1 and history rows with id <= keepHistoryId; the active person
  // becomes whoever spoke last in what is kept
  async trimThread(keepLog, keepHistoryId) {
    const route = await this.ctx.storage.get("route") || {};
    const kept = (route.log || []).slice(0, Math.max(0, keepLog));
    const cutAt = (route.log || [])[keepLog]?.at || null;
    const lastBot = [...kept].reverse().find((l) => l.from !== "user" && l.from !== "note")?.from || null;
    const segs = new Set(kept.map((l) => l.seg).filter(Boolean));
    const next = { ...route, log: kept, active: lastBot && lastBot !== FINDER ? lastBot : route.active, last: lastBot, seg: kept.filter((l) => l.seg).at(-1)?.seg || null, topics: Object.fromEntries(Object.entries(route.topics || {}).filter(([k]) => segs.has(+k))) };
    await this.ctx.storage.put("route", next);
    const del = this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM history WHERE id > ?", keepHistoryId).one().n;
    this.ctx.storage.sql.exec("DELETE FROM history WHERE id > ?", keepHistoryId);
    if (cutAt) this.ctx.storage.sql.exec("DELETE FROM sent WHERE at > ?", new Date(cutAt).toISOString());
    if (cutAt) this.ctx.storage.sql.exec("DELETE FROM thread_turns WHERE at >= ?", cutAt);
    return { log_kept: kept.length, log_removed: (route.log || []).length - kept.length, history_removed: del, active: next.active };
  }
  ack(id) {
    (this.acked ||= /* @__PURE__ */ new Set()).add(id);
    const w = this.waiters?.get(id);
    if (w) { this.waiters.delete(id); w(); }
  }
  waitAck(id, ms) {
    if (!id || this.acked?.has(id)) return Promise.resolve(true);
    return new Promise((res) => {
      const t = setTimeout(() => { this.waiters?.delete(id); res(false); }, ms);
      (this.waiters ||= /* @__PURE__ */ new Map()).set(id, () => { clearTimeout(t); res(true); });
    });
  }
  // Chinese or not from their words, their earlier turns, then their number; "hant" when they read Traditional
  zhOf(text, route) {
    const zh = zhOf(text, route, this.region);
    if (!zh) return false;
    const s = isHello(text) ? null : scriptOf(text) || scriptOf((route?.log || []).filter((l) => l.from === "user").slice(-3).map((l) => l.text).join("\n"));
    return (s ? s === "hant" : /^zh-Hant/.test(this.region || "")) ? "hant" : true;
  }
  // this turn's reader: the region of their number (a web visitor's browser language), what they read
  async readerOf(contact, text, route) {
    const web = contact.startsWith("web-");
    const own = await this.ctx.storage.get("lang") || null;
    this.region = own || (web ? null : await regionLang(this.env, contact));
    const zh = this.zhOf(text, route);
    this.hant = zh === "hant";
    const place = /^zh-Han[st]-/.test(this.region || "") ? LANG_PLACES[this.region.slice(8)] : null;
    const why = own ? ` (their ${web ? "browser" : "phone"} is set to ${own})` : place ? ` (number from ${place})` : "";
    this.reads = zh ? `${this.hant ? "Traditional" : "Simplified"} Chinese${why}` : langOfText(text) ? null : "English";
    this.readLang = zh ? this.hant ? /^zh-Hant/.test(this.region || "") ? this.region : "zh-Hant" : /^zh-Hans/.test(this.region || "") ? this.region : "zh-Hans" : null;
  }
  // Who is asking, as nodes see it (10-15): the events they joined (an owner is also in their own bot's events), the
  // bots they follow, their own bot; then whom they can reach and what each person opens to them.
  async reachNow(contact) {
    const self = await ownerOf(this.env, contact);
    const ns = await nodeState(this.env);
    const mine = await this.ctx.storage.get("nodes") || [NODE_DEFAULT];
    const events = [.../* @__PURE__ */ new Set([...mine, ...self ? eventsOf(ns, self) : []])].filter((id) => ns.ids.includes(id));
    const follows = await this.ctx.storage.get("follows") || [];
    this.reach = await reachFor(this.env, { self, events: events.length ? events : [NODE_DEFAULT], follows });
    this.reach.node = await this.ctx.storage.get("node") || this.reach.asker.events[0];
    return this.reach;
  }
  // A contact's first message is noted ("since"): one that talked here before nodes existed (10-15) was a NeurIPS
  // member already; a newer one without an event only looks at the default event until it joins one, and is not
  // made a member of it (a Shanghai code after a first "hi" means Shanghai only).
  async noteSince() {
    if (await this.ctx.storage.get("since")) return;
    const legacy = (await this.ctx.storage.get("route"))?.lastAt;
    await this.ctx.storage.put("since", legacy ? "legacy" : (/* @__PURE__ */ new Date()).toISOString());
  }
  // join an event (an opt-in link's node, a web page's node, an event code)
  async joinNode(node, via = "") {
    await this.noteSince();
    const cur = await this.ctx.storage.get("nodes") || (await this.ctx.storage.get("since") === "legacy" ? [NODE_DEFAULT] : []);
    const next = [.../* @__PURE__ */ new Set([...cur, node])];
    await this.ctx.storage.put("nodes", next);
    await this.ctx.storage.put("node", node);
    return { nodes: next, node, via };
  }
  async follow(h, on = true) {
    const cur = await this.ctx.storage.get("follows") || [];
    const next = on ? [.../* @__PURE__ */ new Set([...cur, h])] : cur.filter((x) => x !== h);
    await this.ctx.storage.put("follows", next);
    return next;
  }
  // what person h opens to this asker, for their bot: the grant, everyone's grants (for the people it brings up),
  // and the layers of the events both are in
  grantOpts(h) {
    const r = this.reach;
    if (!r) return {};
    const g = r.grants[h];
    const e = r.pool.find((x) => x.handle === h) || {};
    const nl = g?.shared.includes(NODE_DEFAULT) && (e.session || e.city) ? `${r.ns.desc[NODE_DEFAULT]?.name || "NeurIPS 2026"}: ${e.session || `presents in ${e.city}`}` : "";
    return { grant: g ? grantWire(g) : { level: "none", kinds: [], items: [] }, reach: Object.fromEntries(Object.entries(r.grants).map(([k, v]) => [k, grantWire(v)])), layers: [nl, e.events].filter(Boolean).join(" | "), nodes: g?.shared || [] };
  }
  // the network's own words (handle FINDER or none) in Traditional for someone who reads it; never a bot's words
  out(text, handle) {
    return this.hant && (!handle || handle === FINDER) && typeof text === "string" ? toHant(text) : text;
  }
  async setLang(lang) {
    await this.ctx.storage.put("lang", lang);
  }
  async enqueue(contact, text, threadRef, att = [], sender = null, channel = null) {
    if (channel) await this.ctx.storage.put("channel", channel);
    const q = await this.ctx.storage.get("queue") || [];
    q.push({ contact, text, threadRef, att, sender, at: Date.now() });
    await this.ctx.storage.put("queue", q);
    await this.ctx.storage.setAlarm(Date.now());
  }
  async alarm() {
    // a turn that never finished: this object restarted mid-way (the watchdog alarm brought us back)
    const left = await this.ctx.storage.get("inflight");
    if (left && !this.busy) await this.recover(left, "restarted mid-turn").catch((e) => console.error("recover", String(e?.message || e)));
    let q = await this.ctx.storage.get("queue") || [];
    while (q.length) {
      const m = q.shift();
      await this.ctx.storage.put("queue", q);
      await this.ctx.storage.put("inflight", { m, at: Date.now(), tries: 0, sent: [] });
      this.watchdogAt = Date.now() + 18e4;
      await this.ctx.storage.setAlarm(this.watchdogAt);
      this.busy = true;
      try {
        await this.inbound(m.contact, m.text, m.threadRef, void 0, m.att || [], m.sender || null);
        await this.ctx.storage.delete("inflight");
      } catch (e) {
        console.error("inbound", String(e?.message || e));
        const cur = await this.ctx.storage.get("inflight");
        if (cur) await this.recover(cur, String(e?.message || e)).catch((e2) => console.error("recover", String(e2?.message || e2)));
      } finally {
        this.busy = false;
      }
      q = await this.ctx.storage.get("queue") || [];
    }
    // drop our watchdog, never an alarm a new message set meanwhile
    if (!await this.ctx.storage.get("inflight") && await this.ctx.storage.getAlarm() === this.watchdogAt) await this.ctx.storage.deleteAlarm();
  }
  // Finish a turn that broke off. Nothing reached them: run it again, once. A person's answer stopped part-way:
  // that person's bot says the rest, without repeating what went out. A people search stopped part-way: say so.
  // When the second try fails too: one short apology, and the turn is dropped.
  async recover(inf, why) {
    const m = inf.m, tries = inf.tries || 0, sent = inf.sent || [];
    await this.readerOf(m.contact, m.text || "", await this.ctx.storage.get("route") || {});
    const zh = this.zhOf(m.text || "", await this.ctx.storage.get("route") || {});
    console.error("recover turn", why, "try", tries, "parts out", sent.length);
    if (tries >= 1) {
      await this.ctx.storage.delete("inflight");
      await this.sendOrdered(m.contact, zh ? "\u62B1\u6B49\uFF0C\u8FD9\u6761\u6211\u8FD9\u8FB9\u6CA1\u5904\u7406\u5B8C\u3002\u4F60\u518D\u53D1\u4E00\u6B21\uFF0C\u6211\u91CD\u65B0\u6765\u3002" : "Sorry, I couldn't finish that one. Send it again and I'll retry.", FINDER).catch(() => {});
      return;
    }
    await this.ctx.storage.put("inflight", { ...inf, tries: tries + 1, at: Date.now(), sent });
    try {
      const last = sent[sent.length - 1];
      if (!sent.length) {
        await this.inbound(m.contact, m.text, m.threadRef, void 0, m.att || [], m.sender || null);
      } else if (last.h && last.h !== FINDER) {
        const partial = sent.filter((x) => x.h === last.h).map((x) => x.t).join("\n").slice(-1500);
        const q = zh ? `${m.text}\n\n\uFF08\u4F60\u521A\u624D\u56DE\u7B54\u8FD9\u4E2A\u95EE\u9898\u65F6\uFF0C\u6D88\u606F\u53EA\u53D1\u51FA\u4E86\u4E00\u90E8\u5206\uFF0C\u5728\u8FD9\u91CC\u65AD\u4E86\uFF1A\n\u300C${partial}\u300D\n\u8BF7\u53EA\u628A\u6CA1\u8BF4\u5B8C\u7684\u90E8\u5206\u63A5\u7740\u8BF4\u5B8C\uFF1A\u4ECE\u65AD\u5F00\u7684\u90A3\u53E5\u5F00\u59CB\uFF0C\u4E0D\u91CD\u590D\u5DF2\u7ECF\u53D1\u51FA\u7684\u5185\u5BB9\uFF0C\u4E5F\u4E0D\u8981\u63D0\u5230\u4E2D\u65AD\u3002\u5982\u679C\u5176\u5B9E\u5DF2\u7ECF\u8BF4\u5B8C\u4E86\uFF0C\u53EA\u8F93\u51FA <END>\u3002\uFF09` : `${m.text}\n\n(Your answer to this was cut off after only part of it went out:\n"${partial}"\nSay only the rest, starting from the sentence that broke off; do not repeat what went out and do not mention the break. If it was in fact complete, output only <END>.)`;
        const hist = this.ctx.storage.sql.exec("SELECT role, content, src FROM history WHERE handle = ? ORDER BY id DESC LIMIT 10", last.h).toArray().reverse();
        const r = await doStub(this.env.PERSON, last.h).ask(q, hist, void 0, null);
        const rest = plain(r.answer || "").replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, "").trim();
        if (rest && !/^<END>$/.test(rest)) for (const para of splitParas(rest)) await this.sendOrdered(m.contact, para, last.h);
      } else {
        await this.sendOrdered(m.contact, zh ? "\u521A\u624D\u7684\u7ED3\u679C\u6CA1\u53D1\u5B8C\u3002\u518D\u53D1\u4E00\u6B21\u521A\u624D\u7684\u95EE\u9898\uFF0C\u6211\u91CD\u65B0\u627E\u3002" : "That result didn't finish sending. Send the question again and I'll search again.", FINDER);
      }
      await this.ctx.storage.delete("inflight");
    } catch (e) {
      console.error("recover failed", String(e?.message || e));
      const cur = await this.ctx.storage.get("inflight");
      if (cur) await this.recover(cur, "recover failed");
    }
  }
  // one message in order, the way a turn sends: a short gap, then wait for it to land
  async sendOrdered(contact, body, to, media) {
    const wait = 1400 - (Date.now() - (this.lastSendAt || 0));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const id = await this.send(contact, body, to, media);
    await this.waitAck(id, media?.length ? 15e3 : 6e3);
    this.lastSendAt = Date.now();
    return id;
  }
  // what a bot is handed as its own earlier turns with this contact (checks only)
  async historyOf(h) {
    return this.ctx.storage.sql.exec("SELECT id, role, substr(content, 1, 160) AS c FROM history WHERE handle = ? ORDER BY id DESC LIMIT 10", h).toArray().reverse();
  }
  async outbox() {
    return this.ctx.storage.sql.exec("SELECT at, handle, text FROM outbox ORDER BY id DESC LIMIT 20").toArray();
  }
  // Every message is read by the model with the conversation so far: who to send it to,
  // whether it is a new search, "more", a pick from the list, or a question for several people.
  // The only fixed rule left: an iMessage reply-to on one of our messages goes back to that sender.
  async jevDecide(text, route, pool, me = null, model) {
    return jevRoute(this.env, text, route, pool, me, model);
  }
  async decide(text, threadRef, route, pool, me = null, model = null, maxTokens = 400) {
    // A bare greeting or the opt-in line is not a search: answer it, never list people for it.
    const bare = text.trim().toLowerCase().replace(/['’]/g, "").replace(/[\s!！.。~～?？,，"“”]+/g, " ").trim();
    if (/^(hi|hello|hey|yo|你好|您好|嗨|哈喽|在吗|在么)$/.test(bare) || /^im in\b/.test(bare)) {
      const zh = this.zhOf(text, route);
      const node = this.reach?.node || NODE_DEFAULT, wl = node !== NODE_DEFAULT ? this.reach?.ns?.desc?.[node]?.welcome : null;
      const n = node === NODE_DEFAULT ? pool.filter((a) => a.city).length : pool.filter((a) => a.kind !== "archive" && this.reach.grants[a.handle]?.shared.includes(node)).length;
      // Members can carry their own greeting: how to address them and what to suggest (KV hints:<handle>).
      const h = me ? await this.env.RL.get(`hints:${me.handle}`, "json").catch(() => null) : null;
      const who = h ? (zh ? h.name_zh : h.name_en) : me ? me.name : "";
      const ex = h ? (zh ? h.examples_zh : h.examples_en) || [] : [];
      const list = ex.length ? (zh ? "\n\n可以这样问我：\n" : "\n\nTry asking:\n") + ex.map((x) => "\u2022 " + x).join("\n") : "\n\n" + (zh ? ["哪里在招 agent 和强化学习的人？", "谁适合带我夜游亚特兰大？", "今年 NeurIPS 上下文方向有趣的论文"] : ["Who's hiring for agents and RL?", "Who could show me Atlanta at night?", "Interesting papers on context at NeurIPS this year"]).map((x) => "\u2022 " + x).join("\n");
      if (wl) {
        const exW = ex.length ? ex : (zh ? wl.examples_zh : wl.examples_en) || [];
        return { action: "reply", layer: "greeting", reply: String((zh ? wl.zh : wl.en) || wl.en || "").replace(/\{n\}/g, n).replace(/\{who\}/g, who ? " " + who : "") + (exW.length ? "\n\n" + exW.map((x) => "\u2022 " + x).join("\n") : "") };
      }
      return { action: "reply", layer: "greeting", reply: zh
        ? `Hi${who ? " " + who : ""}，这里是 and.bot 网络，有 ${n} 位 AI 研究员，和一些独特的人。\n\n你可以直接用名字、技术方向、参会地点，以及任何想知道的概念、项目、状态来聊。${list}`
        : `Hi${who ? " " + who : ""}, this is and.bot network: ${n} AI researchers and some unique minds.\n\nName, topic, conference city, or any concept, project or status you're curious about.${list}` };
    }
    // a question about an event's talks goes to that event's archive (10-15): the event named (its name or an alias in
    // node:<id>.aliases) together with a word for talks; Jev is not asked, it took these for people searches
    const arc = !/^\s*@/.test(text) && /演讲|讲座|议程|分享|哪几场|哪一场|那一场|那场|场次|讲了|文字稿|\b(talks?|sessions?|keynotes?|workshops?|agenda|schedule|transcripts?)\b/i.test(text) ? pool.filter((a) => a.kind === "archive").find((a) => {
      const d = this.reach?.ns?.desc?.[a.event] || {};
      return [d.name, ...d.aliases || []].filter(Boolean).some((n) => text.toLowerCase().includes(String(n).toLowerCase()));
    }) : null;
    if (arc) return { action: "agent", handle: arc.handle, question: text, layer: "archive" };
    let replyTo = "";
    if (threadRef) {
      const row = this.ctx.storage.sql.exec("SELECT handle FROM sent WHERE message_id = ?", threadRef).toArray()[0];
      if (row && row.handle !== FINDER) return { action: "agent", handle: row.handle, question: text, layer: "reply-thread" };
      if (row) replyTo = "The user long-pressed and replied to the last people-search result.";
    }
    const name = /* @__PURE__ */ __name((h) => pool.find((a) => a.handle === h)?.name || h, "name");
    const shown = (route.finder?.shown || []).map((h, i) => `${i + 1}. @${h} ${name(h)}`).join("\n");
    const roster = pool.map((a) => `@${a.handle} ${a.name}${a.affiliation ? ` (${a.affiliation})` : ""}`).join("\n");
    const ago = /* @__PURE__ */ __name((t) => {
      if (!t) return "";
      const m = Math.round((Date.now() - t) / 6e4);
      return m < 10 ? "" : m < 120 ? `[${m} min ago] ` : `[${Math.round(m / 60)} h ago] `;
    }, "ago");
    const log = (route.log || []).map((l) => l.from === "note" ? l.text : `${l.seg ? `[#${l.seg}] ` : ""}${ago(l.at)}${l.from === "user" ? "User" : l.from === FINDER ? "People search" : `${name(l.from)}'s agent`}: ${l.text}`).join("\n");
    const topicsSoFar = Object.entries(route.topics || {}).map(([n, t]) => `#${n} ${t}`).join("; ");
    // Jev first (~0.2 s): when it is sure and nothing needs writing, its decision is used and the router model is not
    // called; otherwise the router model decides as before. JEV_ROUTER=off turns it off; a test naming a model skips it.
    if (!model && !replyTo && this.env.JEV_ROUTER !== "off") {
      const j = await jevRoute(this.env, text, route, pool, me).catch((e) => (console.error("jev", String(e?.message || e)), null));
      const fast = jevSure(j, text, route, pool, this.zhOf(text, route));
      if (j) console.log("jev", JSON.stringify({ action: j.action, used: !!fast, ms: j.jev?.ms }));
      if (fast) return fast;
    }
    const raw = await llm(this.env, [
      { role: "system", content: `You route one iMessage thread in and.bot, ${!this.reach || this.reach.onlyDefault ? "a test network of agents for NeurIPS 2026 authors" : `a network of people's agents; this user is at ${this.reach.names.join(" and ")}, and the roster lists everyone they can reach`}. When you reply yourself, you speak as and.bot, the network itself (and.bot \u7F51\u7EDC / \u4E2D\u5FC3\u7F51\u7EDC): asked who you are, say you are and.bot, ${!this.reach || this.reach.onlyDefault ? `the network where the bots of NeurIPS 2026 researchers are (${pool.filter((a) => a.city).length} of them now)` : `the network; this user is at ${this.reach.names.join(" and ")} (${pool.length} people within reach)`}, and that the user can ask about anyone or look for people. Each agent answers about one person's public work. A people-search (find) matches the user's need against the whole pool.
Read the user's newest message in the context of the conversation and decide what they want. Output ONLY JSON:
{"action":"agent","handle":"\u2026","question":"\u2026","about":["\u2026"]}            \u2014 talk to one person's agent (named, numbered from the last list, described, or simply continuing the current conversation); "about" = other people the question is about, as handles, resolved from the conversation (\u4ED6\u4EEC\u4E24 = the two just discussed), else []
{"action":"agents","handles":["\u2026"],"question":"\u2026"}        \u2014 the same question to several people (e.g. "these people", "1 and 3", "compare them")
{"action":"find","query":"\u2026","more":false}                \u2014 look for people; query = the full need, merged with earlier constraints when the user is refining; more=true when they want people not yet shown for the same need
{"action":"reply","reply":"\u2026"}                            \u2014 answer directly yourself, ONLY for: asking which person when it is genuinely unclear, a greeting or small talk that asks for nobody, or "who are you looking for?" when they want to start over. Any message asking whether anyone / who / which people (\u6709\u6CA1\u6709\u4EBA, \u8C01, \u6709\u4E48, \u54EA\u4E9B\u4EBA) is NEVER a reply: it is a find, whatever the topic.
"question" = the user's own message, word for word. Only if it leans on earlier turns ("\u7B2C\u4E8C\u4E2A\u4EBA", "\u90A3\u7BC7", "\u4ED6\u4EEC") replace those references so it stands alone \u2014 never change its tone, intent or length (a compliment stays a compliment, small talk stays small talk). Drop only the addressing itself (an @handle or name at the front). A bare number or name with nothing else means: introduce that person's work and what they're up to lately.
While talking to one person, a question addressed to \u4F60/you (\u4F60\u6700\u559C\u6B22\u2026, \u4F60\u89C9\u5F97\u2026, \u4F60\u5728\u54EA\u2026, do you\u2026) is for that person, whatever the topic (food, places, life) \u2014 never a find. Looking for people by anything at all (work, or life: pets, games, sports, food, music, a city) is a find; the people-search reads each person's own posts and material, so never reply that you only know their research or don't know their private life.
A question that asks you to judge or rank people across the pool (who is strongest on X, whose paper is most promising, who is most likely to win a best paper, who should I meet) is a find: query = that question. Never reply that you cannot judge.
A message that names two or more people (or addresses several together: \u4F60\u4EEC, you two, both of you) goes to all of them: action "agents" with every person named, never just one of them, even while you were talking to one of them.
A message that names one person and asks them something goes to that person's agent even when it is about other people (yipeng \u4F60\u600E\u4E48\u770B\u4ED6\u4EEC\u4E24\u7684\u7814\u7A76, what do you think of X's paper): action agent, with "about" = those people. It is never a find.
Anything asked about a specific person (work history, internships, life, opinions, anything) goes to that person's agent \u2014 only the agent knows what is in their material; never answer or refuse it yourself.
While the user is talking to one person (see Currently talking to), a message that names nobody else and does not look for people stays with that person's agent: a follow-up, a concept question (\u4EC0\u4E48\u662F X), "\u5BF9\u554A / \u5C31\u662F\u8FD9\u4E2A / \u518D\u8BF4\u8BF4 / yes", a correction or remark about that person (\u4ED6\u662F\u7537\u751F, \u4E0D\u5BF9, \u5979\u5728 X \u5DE5\u4F5C). A correction or remark is never a find. question = the message made standalone with the earlier turns (e.g. "\u4EC0\u4E48\u662F causal AI" \u2192 "\u4EC0\u4E48\u662F causal AI\uFF0C\u4ED6\u662F\u600E\u4E48\u505A\u7684"), a correction kept word for word.
Read obvious typos by context and fix them in question or query (casual AI \u2192 causal AI).
A challenge to what an agent just said (\u4F60\u600E\u4E48\u77E5\u9053, \u662F\u771F\u7684\u5417, \u4F60\u662F\u4E0D\u662F\u7F16\u7684, \u4F60\u53EF\u4EE5\u778E\u7F16?) goes back to that person's agent with the question made standalone; never answer it yourself and never treat it as a find.
A line "--- new conversation (\u2026) ---" in the log marks a break (a message from a different number, which is another person): the turns above it are background only. A pause is not a break: the [N min ago] / [N h ago] marks show how long ago a turn was, and a message that goes on with what was said before (为什么会这样, 那这个呢, a follow-up) goes on with it however long ago it was. After it, never carry on with an earlier person by yourself: a message that names nobody (small talk like \u4F60\u6700\u8FD1\u5982\u4F55, a fresh question) is a reply or a find; it goes to an earlier person only if the user names them (@handle, name) or clearly refers back (\u521A\u624D\u90A3\u4E2A Kevin).
Judgment fields, always included where they apply (they replace keyword rules): for "agent" and "agents", "draw" (true when the user wants something shown as pictures: \u753B\u6210\u56FE, \u505A\u51E0\u5F20\u56FE, \u753B\u4E2A\u56FE, \u56FE\u89E3, a diagram of a method or a result. The network draws picture cards from each person's answer and their own figures, so such a request goes to the people whose work it is about, with draw true; it is never a reply, never a question back); for "agent", "photo" (true when the user wants to see the person: a photo, their face, what they look like); for "agents", "compare" (true only when the user asks you, the network, for a judgment across the people, talking about them: who is stronger, rank them, sum up how they differ; false when the user talks to them, \u4F60\u4EEC\u2026, so each answers for themself); for "find", "gender" (true when the request filters people by gender: women, \u5973\u751F, \u5C0F\u59D0\u59B9, \u7537\u751F\u2026).
Every JSON object also carries "topic" (3 to 8 words naming what this message is about, in the user's language) and "new_topic" (true when the message starts a different subject from the recent turns, false when it follows up on them). It also carries "related_topics": the numbers of earlier topics (from Topics so far) that this message builds on — it returns to one, compares with it, or refers to something said there — else []. These mark which turns belong to this message, so each bot is given the turns of this topic and of the related ones, and nothing else.
${pool.some((a) => a.kind === "archive") ? `An event's archive in the roster (${pool.filter((a) => a.kind === "archive").map((a) => `@${a.handle}`).join(", ")}) holds that event's talks and their transcripts: a question about that event's talks, sessions, programme or what was said there is {"action":"agent"} with the archive's handle, not a people search; looking for a person to talk to stays a people search.\n` : ""}Use only handles from the roster. Write any "reply" in the user's language, plain text with no bracket tags (no \u3010\u3011) or labels, people as @handle, short and casual like a friend texting \u2014 in Chinese use \u4F60 (never \u60A8), no \uFF5E, no customer-service tone.` },
      { role: "user", content: `Roster:
${roster}

${me ? `The person texting is @${me.handle} (${me.name}${me.affiliation ? `, ${me.affiliation}` : ""}), a member of this network. "I", "me", "my" mean them; "we", "our company", "我们" mean their organisation${me.affiliation ? ` (${me.affiliation})` : ""}: when you write a find query, spell that organisation out. A question about themselves goes to their own agent @${me.handle}. Never suggest them to themselves.
` : ""}Currently talking to: ${route.active && route.last !== FINDER ? `@${route.active} ${name(route.active)}` : route.last === FINDER ? "people-search" : "nobody yet"}${!route.active && route.prev ? ` (before the last break: @${route.prev} ${name(route.prev)}; only if the user names them or clearly refers back)` : ""}
Last people-search: ${route.finder ? `"${route.finder.query}"
${shown}` : "none"}

Topics so far: ${topicsSoFar || "none"}

Conversation so far:
${log || "(new contact)"}
${replyTo}
Newest message: ${text}` }
    ], maxTokens, false, model || routerModel(this.env), !!model);
    try {
      const d = looseJSON(raw);
      const ok = /* @__PURE__ */ __name((h) => !!h && pool.some((a) => a.handle === h.replace(/^@/, "").toLowerCase()), "ok");
      const clean = /* @__PURE__ */ __name((h) => h.replace(/^@/, "").toLowerCase(), "clean");
      if (d.action === "agent" && ok(d.handle)) {
        // A bare pick ("2", "第三个", a name) means: introduce that person. Never hand the agent a lone number.
        const h = clean(d.handle), q = (d.question || text).trim();
        if (/^\s*(第\s*)?[0-9一二三四五六七八九十]+\s*(个|位)?\s*$/.test(q) || q.replace(/^@/, "").toLowerCase() === h || q === name(h)) {
          return { ...d, handle: h, question: this.zhOf(text, route) ? `介绍一下 ${name(h)} 的工作，还有最近在做什么` : `Tell me about ${name(h)}'s work and what they're up to lately`, layer: "router-pick" };
        }
        return { ...d, handle: h, question: d.question || text, layer: "router" };
      }
      if (d.action === "agents" && d.handles?.some(ok)) return { ...d, handles: d.handles.filter(ok).map(clean), question: d.question || text, layer: "router" };
      if (d.action === "reply" && d.reply) return { ...d, layer: "router" };
      if (d.action === "find") return { ...d, query: d.query || text, layer: "router" };
    } catch {
    }
    if (route.active && route.last === route.active) return { action: "agent", handle: route.active, question: text, layer: "router-fallback-active" };
    return { action: "find", query: text, layer: "router-fallback" };
  }
  async inbound(contact, text, threadRef, onPart, att = [], sender = null, onStatus) {
    this.previewed = /* @__PURE__ */ new Set();
    await this.noteSince();
    // an event code (on a badge, a poster, a slide): joins that event and is answered with its welcome (KV code:<CODE>)
    const code = /^[A-Za-z0-9-]{4,16}$/.test(String(text || "").trim()) ? await this.env.RL.get(`code:${String(text).trim().toUpperCase()}`, "json").catch(() => null) : null;
    if (code?.node && (!code.until || Date.parse(code.until) > Date.now())) { await this.joinNode(code.node, "code"); text = "hi"; }
    // the code can also ride in the opt-in line itself (10-16, the user: "用那个来判断他是进哪个网络"): one page for
    // every event, the code in the prefilled message decides
    else if (isHello(text)) {
      for (const tok of [...new Set(String(text).toUpperCase().match(/\b[A-Z][A-Z0-9]{3,15}\b/g) || [])].filter((t) => t !== "IM").slice(0, 3)) {
        const c = await this.env.RL.get(`code:${tok}`, "json").catch(() => null);
        if (c?.node && (!c.until || Date.parse(c.until) > Date.now())) { await this.joinNode(c.node, "optin-code"); break; }
      }
    }
    await this.readerOf(contact, text, await this.ctx.storage.get("route") || {});
    // What the bot is doing right now, for the web page's waiting bubble (no seconds counter).
    const status = /* @__PURE__ */ __name((t) => { if (onStatus) Promise.resolve(onStatus(this.out(t))).catch(() => {}); }, "status");
    // A picture (poster, badge, slide, a scene): read it into the message the person most likely means.
    if (att?.length) {
      const route0 = await this.ctx.storage.get("route") || {};
      const zhImg = this.zhOf(text, route0) || /^\+?86/.test(contact) || !text && !(route0.log || []).length;
      const seen = await readImages(this.env, att, text, zhImg).catch(() => "");
      text = seen ? text ? `${text}
\uFF08\u56FE\u7247\uFF1A${seen}\uFF09` : seen : text;
      if (!text) {
        const zh = zhImg;
        const msg = zh ? "\u8FD9\u5F20\u56FE\u6211\u6CA1\u770B\u61C2\u3002\u7528\u6587\u5B57\u8BF4\u8BF4\u4F60\u60F3\u627E\u8C01\u3001\u60F3\u95EE\u4EC0\u4E48\uFF1F" : "I couldn't make out that picture. Tell me in words who you're looking for?";
        const message_id = onPart ? null : await this.send(contact, msg, FINDER);
        if (onPart) await onPart(this.out(msg));
        return { to: FINDER, message_id, reply: this.out(msg), layer: "image-unread" };
      }
    }
    // Finished paragraphs go out at once: to the web page through onPart, to iMessage as separate messages.
    let partsSent = 0, lastId = null;
    const sentBodies = [];
    const push = /* @__PURE__ */ __name(async (body, to, media) => {
      partsSent++;
      sentBodies.push(String(body).trim());
      if (onPart) await onPart(this.out(body, to));
      else if (!contact.startsWith("web-")) {
        // messages sent within a second can arrive out of order on WhatsApp / iMessage: keep a gap
        const wait = 1400 - (Date.now() - (this.lastSendAt || 0));
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        lastId = await this.send(contact, body, to, media);
        // in order: the next message goes out only once this one has landed
        await this.waitAck(lastId, media?.length ? 15e3 : 6e3);
        this.lastSendAt = Date.now();
      }
    }, "push");
    const reach = await this.reachNow(contact);
    const pool = reach.pool;
    const route = await this.ctx.storage.get("route") || { recent: [] };
    // One memory per contact, but a new conversation starts after a 2-hour gap, when the pool number
    // changes, or on a fresh opt-in / greeting. Then nobody is "currently talking", the old list is gone,
    // and the log carries a marker, so an earlier person needs an explicit mention to come back.
    const now = Date.now();
    const why = [];
    const gapH = route.lastAt ? (now - route.lastAt) / 36e5 : 0;
    // a pause alone never starts a new conversation (10-13): the router's log shows how long ago each turn was
    if (sender && route.sender && sender !== route.sender) why.push("a different number");
    const hi = text.trim().toLowerCase().replace(/['\u2019]/g, "").replace(/[\s!\uFF01.\u3002~\uFF5E?\uFF1F,\uFF0C"\u201C\u201D]+/g, " ").trim();
    // a fresh greeting or opt-in is not a new conversation either (10-13): only another number is another person
    if (why.length && (route.active || route.finder || (route.log || []).length)) {
      if (route.active) route.prev = route.active;
      route.active = null;
      route.last = null;
      route.finder = null;
      route.log = [...route.log || [], { from: "note", text: `--- new conversation (${why.join(", ")}) ---`, at: now }].slice(-16);
      this.addTurns([{ speaker: "note", text: `--- new conversation (${why.join(", ")}) ---`, at: now }]);
    }
    if (sender) route.sender = sender;
    const fol = String(text || "").trim().match(/^(关注|取消关注|follow|unfollow)\s*@?([a-z0-9_-]{2,})$/i);
    const folH = fol && pool.find((a) => a.handle === fol[2].toLowerCase());
    if (folH) {
      const on = !/^(取消|un)/i.test(fol[1]);
      await this.follow(folH.handle, on);
      const zhF = /[\u4e00-\u9fff]/.test(fol[1]);
      const msg = on ? zhF ? `已关注 @${folH.handle}（${folH.name}）。` : `Following @${folH.handle} (${folH.name}).` : zhF ? `已取消关注 @${folH.handle}。` : `Unfollowed @${folH.handle}.`;
      const message_id = onPart ? null : await this.send(contact, msg, FINDER);
      if (onPart) await onPart(this.out(msg));
      return { to: FINDER, message_id, reply: this.out(msg), layer: "follow" };
    }
    const me = await ownerOf(this.env, contact);
    const meName = me && (pool.find((a) => a.handle === me)?.name || me);
    {
      // An explicit @handle: say who we are asking right away, before the router has answered.
      const at = (text.match(/@([a-z0-9_-]{2,})/i) || [])[1]?.toLowerCase();
      const hit = at && pool.find((x) => x.handle === at);
      if (hit) status(this.zhOf(text, route) ? `\u6B63\u5728\u95EE ${hit.name} \u7684 bot\u2026` : `Asking ${hit.name}'s bot\u2026`);
      else if (route.active && route.last === route.active && !/(\u8C01|\u6709\u6CA1\u6709|\u6709\u4E48|\u54EA\u4E9B|\u54EA\u4F4D|\u627E.{0,6}\u4EBA|\bwho\b|\banyone\b|\bpeople\b)/i.test(text)) {
        const cur = pool.find((x) => x.handle === route.active);
        if (cur) status(this.zhOf(text, route) ? `${cur.name} \u7684 bot \u6B63\u5728\u770B\u2026` : `${cur.name}'s bot is reading\u2026`);
      }
    }
    // does it go on with the recent rounds? Jev on a short window, alongside the router (no added wait)
    const goesOnP = this.env.JEV_TOPIC === "off" || !(route.log || []).length ? Promise.resolve(null) : jevTopic(this.env, text, recentRounds(route.log, pool)).catch((e) => (console.error("jevTopic", String(e?.message || e)), null));
    let d = await this.decide(text, threadRef, route, pool, me ? { handle: me, name: meName, affiliation: pool.find((a) => a.handle === me)?.affiliation || "" } : null);
    const goesOn = await goesOnP;
    // conversation segments, marked by the router: a new subject opens a new segment; bots get only the current one
    // in full, plus the names of the earlier ones (crossContext)
    {
      const lastSeg = (route.log || []).filter((l) => l.seg).at(-1)?.seg || 0;
      // a new topic only when Jev is fairly sure (unsure: go on, more context rarely hurts); the router's new_topic
      // when Jev gave nothing
      route.seg = !lastSeg || (goesOn != null ? goesOn < 0.35 : d.new_topic === true) ? lastSeg + 1 : lastSeg;
      if (goesOn != null) console.log("topic", JSON.stringify({ goes_on: goesOn, router_new: d.new_topic ?? null, seg: route.seg }));
      // a topic is named when it starts; a follow-up does not rename it
      if (d.topic && !route.topics?.[route.seg]) route.topics = { ...route.topics || {}, [route.seg]: String(d.topic).slice(0, 80) };
      route.topics = Object.fromEntries(Object.entries(route.topics || {}).slice(-6));
      route.related = (Array.isArray(d.related_topics) ? d.related_topics : []).map((x) => +String(x).replace(/^#/, "")).filter((n) => n && n !== route.seg && route.topics?.[n]);
      this.curSeg = route.seg;
    }
    {
      const zhS = this.zhOf(text, route), nm = (h) => pool.find((a) => a.handle === h)?.name || h;
      if (d.action === "agent") status(d.handle === route.active ? (zhS ? `${nm(d.handle)} \u7684 bot \u6B63\u5728\u56DE\u590D\u2026` : `${nm(d.handle)}'s bot is replying\u2026`) : (zhS ? `\u6B63\u5728\u95EE ${nm(d.handle)} \u7684 bot\u2026` : `Asking ${nm(d.handle)}'s bot\u2026`));
      else if (d.action === "agents") status(zhS ? `\u6B63\u5728\u95EE ${d.handles.length} \u4F4D\u7684 bot\u2026` : `Asking ${d.handles.length} bots\u2026`);
      else if (d.action === "find" && !(d.more && route.finder?.rest?.length)) status(zhS ? "\u6B63\u5728\u7F51\u7EDC\u91CC\u627E\u76F8\u5173\u7684 bot\u2026" : "Looking through the network\u2026");
    }
    // In a conversation with one person, a "search" that matches nobody was almost always a remark to them.
    let pre = null;
    // people search with picture cards: only the intro is streamed, then one card per person (KV cards:on)
    const onWhatsApp = await this.ctx.storage.get("channel") === "whatsapp";
    const cardsOn = !!this.env.RENDER && d.action === "find" && await this.env.RL.get("cards:on") === "1";
    const quietFind = cardsOn && !onWhatsApp;
    if (d.action === "find" && !d.more && route.active && route.last === route.active) {
      pre = await find(this.env, d.query, me ? [me] : [], this.hant ? "zh-Hant" : this.zhOf(text, route) ? "zh" : "en", (t, h) => push(t, h || FINDER), status, (h) => this.pitch(h, text, d.query, this.zhOf(text, route), me, meName), quietFind, quietFind ? (m, i) => (this.cardJobs ||= /* @__PURE__ */ new Map()).set(m.handle, this.cardFor(m, i, text, this.zhOf(text, route))) : null, { gender: d.gender, reach: this.reach });
      if (!pre.matches.length) d = { action: "agent", handle: route.active, question: text, layer: "find-empty-active" };
    }
    let to, reply, extra = { layer: d.layer, decision: d }, pendingMedia, material = "", wants = [];
    if (d.action === "agent" && this.reach && !this.reach.grants[d.handle]) {
      to = FINDER;
      const zhN = this.zhOf(text, route);
      reply = zhN ? "这个人不在你所在的活动里，也没有向你开放。" : "That person is not at your events and does not open to you.";
    } else if (d.action === "agent") {
      to = d.handle;
      const history = this.ownHistory(to, route);
      let r;
      const photo = (typeof d.photo === "boolean" ? d.photo : PHOTO_RE.test(text)) ? await this.env.RL.get(`photo:meta:${to}`, "json") : void 0;
      const photoOpts = photo === void 0 ? {} : { photo: !!photo, photoFrom: photo?.kind === "github" ? "GitHub profile" : "homepage" };
      // IM: the photo rides on the bot's first message (its "here's my photo" is the caption); no separate caption
      if (photo && !contact.startsWith("web-")) pendingMedia = [`${PHOTO_BASE}${photo.token}.jpg`];
      try {
        const cx = await crossContext(this.env, route, pool, [...Array.isArray(d.about) ? d.about : [], ...namedIn(text, pool)], d.question, to, this.fullTurns()).catch(() => ({}));
        r = await askPerson(this.env, to, d.question, history, me === to ? "the owner of this agent, asking about themselves" : me ? `${meName} (@${me}), a member of this network` : void 0, (t, o) => {
          const m = pendingMedia;
          pendingMedia = void 0;
          return push((partsSent ? "" : `@${to}\n`) + plain(t, { words: !o?.raw }), to, m);
        }, { ...photoOpts, draw: !!d.draw, markup: !contact.startsWith("web-"), thread: cx.thread, turns: cx.turns, earlier: cx.earlier, others: cx.others, reads: this.reads, lang: this.readLang, ...this.grantOpts(to) }, { via: contact.startsWith("web-") ? "web" : await this.ctx.storage.get("channel") || "imessage", contact });
      } catch (e) {
        // the person agent refuses to answer from a weaker model; say so instead of guessing
        console.error("ask failed", String(e?.message || e));
        r = { answer: this.zhOf(text, route) ? "\uFF08\u6682\u65F6\u8FDE\u4E0D\u4E0A\uFF0C\u7A0D\u540E\u518D\u95EE\u4E00\u6B21\u3002\uFF09" : "(Can't reach the model right now. Try again in a moment.)", retrieval: null };
      }
      reply = `@${to}
${plain(r.answer).replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, "")}`;
      if (photo) {
        // web: the page renders this paragraph as an image right after the bot's words (no caption: the bot said it)
        if (contact.startsWith("web-")) {
          const body = `[[img:/api/p/${photo.token}.jpg]]`;
          await push(body, to);
          reply += `\n\n${body}`;
        }
        extra.photo = photo.token;
      }
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content, src, seg) VALUES (?, 'user', ?, ?, ?)", to, d.question, r.answered_by || "hosted", route.seg ?? null);
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content, src, seg) VALUES (?, 'assistant', ?, ?, ?)", to, r.answer, r.answered_by || "hosted", route.seg ?? null);
      extra.retrieval = r.retrieval;
      extra.answered_by = r.answered_by;
      material = r.material || "";
      wants = r.draws || [];
      route.active = to;
      route.recent = [to, ...route.recent.filter((h) => h !== to)].slice(0, 5);
    } else if (d.action === "agents") {
      to = FINDER;
      // Several people: each one's own bot answers in turn; the network only sums up when asked to compare or rank.
      const cmp = typeof d.compare === "boolean" ? d.compare : /(\u6BD4\u8F83|\u5BF9\u6BD4|\u6BD4\u4E00\u6BD4|\u54EA\u4E2A\u66F4|\u54EA\u4F4D\u66F4|\u8C01\u66F4|\u533A\u522B|\u5F02\u540C|\u6392\u540D|\u6392\u5E8F|\u6311\u4E00\u4E2A|compare|versus|\bvs\b|rank|better|difference)/i.test(text);
      // each person's own bot answers in its own voice, as written; the network only adds a short closing judgment
      // when the user asked it for one (compare)
      reply = await this.askEach(d.question, d.handles, pool, push, this.zhOf(text, route), route, cmp ? (t) => push(plain(t), FINDER) : null, !!d.draw, !contact.startsWith("web-"));
      // the pictures each bot asked for (a connected bot's, made by the network, when the asker asked for pictures),
      // labelled with whose they are, after all the answers
      const sl = this.groupSlots || [];
      if (sl.some((x, i) => x?.draws?.length || x?.connected && d.draw) && this.env.RENDER && await this.env.RL.get("cards:on") === "1") {
        extra.cards = await Promise.all(d.handles.map(async (h, i) => {
          const x = sl[i];
          if (!x?.answer || !(x.draws?.length || x.connected && d.draw) || (await endpointOf(this.env, h))?.cards === false) return { handle: h, skipped: "none asked" };
          return this.illustrate(contact, h, d.question, x.answer, this.zhOf(text, route), push, status, false, x.material || "", true, true, x.draws || []).then((y) => ({ handle: h, ...y }), (e) => ({ handle: h, error: String(e?.message || e).slice(0, 200) }));
        }));
        console.log("cards", JSON.stringify(extra.cards).slice(0, 600));
        const zhC = this.zhOf(text, route);
        for (const c of extra.cards) {
          const note = this.cardNote(c?.points, zhC);
          if (!note) continue;
          const t = (this.groupTurns || []).find((x) => x.speaker === c.handle);
          if (t) t.text += `\n${note}`;
          this.ctx.storage.sql.exec("UPDATE history SET content = content || ? WHERE id = (SELECT MAX(id) FROM history WHERE handle = ? AND role = 'assistant')", `\n${note}`, c.handle);
          this.cardNotes = [...this.cardNotes || [], `@${c.handle} ${note}`];
        }
      }
      route.recent = [...d.handles, ...route.recent.filter((h) => !d.handles.includes(h))].slice(0, 5);
    } else if (d.action === "reply") {
      to = FINDER;
      reply = d.reply;
    } else {
      to = FINDER;
      const prev = route.finder;
      const zh = this.zhOf(text, route);
      if (d.more && !prev?.rest?.length && !prev?.query) {
        reply = zh ? "\u8FD8\u6CA1\u6709\u4E0A\u4E00\u8F6E\u7ED3\u679C\u3002\u4F60\u60F3\u627E\u4EC0\u4E48\u6837\u7684\u4EBA\uFF1F" : "There is no earlier list yet. Who are you looking for?";
      } else if (d.more && prev?.rest?.length) {
        // "more": show what the last search held back, without searching again
        const lines = prev.rest.slice(0, FIND_CAP), hs = (prev.restHandles || []).slice(0, FIND_CAP);
        const rest = prev.rest.slice(FIND_CAP), restHandles = (prev.restHandles || []).slice(FIND_CAP);
        reply = lines.join("\n\n") + moreHint(rest.length, zh);
        route.finder = { ...prev, shown: [...prev.shown || [], ...hs], seen: [.../* @__PURE__ */ new Set([...prev.seen || [], ...hs])], rest, restHandles };
        extra = { ...extra, query: prev.query, more: true };
      } else {
        const exclude = [...d.more && prev ? prev.seen || [] : [], ...me ? [me] : []];
        const f = pre || await find(this.env, d.query, exclude, zh ? "zh" : "en", (t, h) => push(t, h || FINDER), status, (h) => this.pitch(h, text, d.query, zh, me, meName), quietFind, quietFind ? (m, i) => (this.cardJobs ||= /* @__PURE__ */ new Map()).set(m.handle, this.cardFor(m, i, text, zh)) : null, { gender: d.gender, reach: this.reach });
        reply = f.answer;
        if (cardsOn && f.material?.length) {
          if (!onWhatsApp) {
            const roster = f.material.slice(0, 8).map((m, i) => `${i + 1}. ${m.name}${m.affiliation ? (zh ? `\uFF08${m.affiliation}\uFF09` : ` (${m.affiliation})`) : ""} @${m.handle}`).join("\n") + (contact.startsWith("web-") ? "" : zh ? "\n\n\u4E0B\u9762\u662F\u4ED6\u4EEC\u5404\u81EA\u7684\u4ECB\u7ECD\uFF08\u5DE6\u53F3\u6ED1\uFF09" : "\n\nTheir own intros below (swipe)");
            await push(roster, FINDER);
          }
          let pc = null;
          try { pc = await this.peopleCards(contact, text, f, zh, push, status); } catch (e) { console.error("peopleCards", String(e?.message || e)); }
          if (onWhatsApp) {
            // the list already went out as text and the cards as a link: close with the usual hint
            if (pc) await push(moreHint(f.rest.length, zh).trim(), FINDER);
          } else if (pc) {
            const hint = moreHint(f.rest.length, zh).trim();
            await push(hint, FINDER);
            reply = [f.intro, hint].filter(Boolean).join("\n\n");
            extra = { ...extra, cards: pc };
          } else {
            // cards failed: the list goes out as text, as before
            for (const l of f.answer.split(/\n{2,}/).slice(f.intro ? 1 : 0)) await push(l, FINDER);
          }
        }
        const shown = f.matches.map((m) => m.handle);
        route.finder = { query: d.query, shown: shown.length ? shown : prev?.shown || [], seen: [.../* @__PURE__ */ new Set([...exclude, ...shown, ...f.restHandles])], rest: f.rest, restHandles: f.restHandles };
        extra = { ...extra, query: d.query, matches: f.matches };
      }
    }
    route.last = to;
    const notes = (this.cardNotes || []).join("\n");
    this.cardNotes = null;
    route.log = [...route.log || [], { from: "user", text: text.slice(0, 300), at: now, seg: route.seg }, { from: to, text: notes ? `${reply.slice(0, Math.max(0, 500 - notes.length - 1))}\n${notes}` : reply.slice(0, 500), at: Date.now(), seg: route.seg }].slice(-16);
    {
      const said = this.groupTurns?.length ? this.groupTurns : [{ speaker: to !== FINDER ? to : d.action === "reply" ? "net" : FINDER, text: to !== FINDER ? reply.replace(/^@[\w-]+\n/, "") : reply }];
      this.addTurns([{ speaker: "user", text, at: now, seg: route.seg }, ...said.map((x) => ({ ...x, at: Date.now(), seg: route.seg }))]);
      this.groupTurns = null;
    }
    route.lastAt = Date.now();
    await this.ctx.storage.put("route", route);
    // Whatever the stream did not cover (the "more" hint, the people list after a comparison) goes out last.
    if (partsSent) {
      const tagOf = (t) => (String(t).match(/@[a-z0-9_-]+\s*$/i) || [])[0]?.trim();
      const sentTags = new Set(sentBodies.map(tagOf).filter(Boolean));
      const ps = splitParas(reply);
      for (let i = partsSent; i < ps.length; i++) {
        const tg = tagOf(ps[i]);
        const nz = (t) => String(t).replace(/\s+/g, "");
        if (sentBodies.some((b) => nz(b) === nz(ps[i]) || nz(b).includes(nz(ps[i]))) || tg && sentTags.has(tg)) continue;
        await push(ps[i], to);
      }
    }
    const message_id = partsSent && !onPart && !contact.startsWith("web-") ? lastId : await this.send(contact, reply, to, pendingMedia);
    // Picture cards after a one-person answer about their work (KV cards:on = "1"); never agent-to-agent. An answer
    // from the owner's own bot gets them too, as a network tool it uses, in its own colours (accent from its page);
    // the owner can turn them off with endpoint.cards = false.
    const ownBot = extra.answered_by === "endpoint" && (await endpointOf(this.env, to))?.cards === false;
    const connected = extra.answered_by === "endpoint";
    // cards draw on the person's whole figure library, so only for someone who opens everything to this asker (10-15)
    const fullGrant = !this.reach || this.reach.grants[to]?.level === "all";
    if (d.action === "agent" && fullGrant && !extra.photo && !ownBot && (connected || wants.length) && this.env.RENDER && await this.env.RL.get("cards:on") === "1") {
      try { extra.cards = await this.illustrate(contact, to, text, reply, this.zhOf(text, route), push, status, d.intro, connected ? "" : material, connected ? !!d.draw : true, false, connected ? [] : wants); }
      catch (e) { console.error("illustrate", String(e?.message || e)); extra.cards = { error: String(e?.message || e).slice(0, 200) }; }
      console.log("cards", to, JSON.stringify(extra.cards).slice(0, 300));
      if (extra.cards?.points?.length) await this.noteCards(to, extra.cards.points, this.zhOf(text, route), route).catch((e) => console.error("noteCards", String(e?.message || e)));
    }
    return { to, message_id, reply: this.out(reply, to), parts: partsSent, ...extra };
  }
  // Ask each chosen person's agent in parallel, then answer the user's actual question from what they said
  // (a comparison gets compared, "what's new in each" gets a per-person rundown).
  // once per WhatsApp contact: the same cards arrive as pictures in the chat on iMessage
  // WhatsApp gets pictures as links while LoopMessage adapts WhatsApp media (10-11): the first 3 such replies to a
  // number say why, later ones are the link alone
  async waNote(zh) {
    const n = await this.ctx.storage.get("waLinkNotes") || 0;
    if (n >= 3) return "";
    await this.ctx.storage.put("waLinkNotes", n + 1);
    return toHantIf(this.hant, zh ? "\n\u670D\u52A1\u5546\u6B63\u5728\u4FEE\u590D WhatsApp \u4F20\u56FE\uFF0C\u56E0\u6B64\u6536\u5230\u7684\u662F\u94FE\u63A5\uFF0C\u53EF\u4EE5\u6362\u7528 iMessage \u76F4\u63A5\u770B\u56FE\u6587\u5361\u7247\u3002" : "\nOur provider is fixing pictures on WhatsApp, so you get a link here; on iMessage the picture cards show right in the chat.");
  }
  // one person's card words (started early, while the matcher is still naming people)
  async cardFor(m, i, query, zh) {
      const accent = await this.env.RL.get(`accent:${m.handle}`) || "";
      const ch = await this.env.RL.get(`pchar:${m.handle}`, "json");
      if (ch?.text) {
        const recalled = [m.why && `Why the matcher picked them: ${m.why}`, m.pitch && `Their own bot's answer to this request:\n${m.pitch}`, m.evidence?.length && `Recalled from their own material for this request:\n${m.evidence.join("\n")}`, m.focus && `NeurIPS 2026: ${m.focus}`, m.seeks && `Notes:${m.seeks}`].filter(Boolean).join("\n\n");
        // staggered (a burst of 8 makes the upstream drop one or two), up to 3 quick tries
        await new Promise((r) => setTimeout(r, i * 150));
        const tc = Date.now(), errs = [];
        // the prepared personal line; when there is none, no personal point at all (never a work one in its place)
        const mine = ch.personal ? (zh ? ch.personal.zh : ch.personal.en) || "" : (String(ch.text).match(zh ? /PERSONAL_ZH:\s*(.+)/ : /PERSONAL_EN:\s*(.+)/) || [])[1]?.trim() || "";
        for (let t = 0; t < 2; t++) {
          try {
            const r = await withTimeout(this.env.BIO_LLM.chat({ model: textModel(this.env), max_tokens: 1000, messages: wellFormed([
              { role: "system", content: POINTS_SYS(zh) },
              { role: "user", content: `Request: ${query.slice(0, 400)}\n\n${recalled}\n\nCharacter file:\n${ch.text}${mine ? `\n\nThe card already ends with this line about them as a person; do not repeat it or say the same thing in the points: ${mine}` : ""}` }
            ]) }), 12e3, "points");
            const j = r?.ok ? looseJSON(r.text) : null;
            if (j?.points?.length) return { point: j.why || m.why, html: pointsCard(j.why || m.why, j.points, accent, mine), handle: m.handle, accent, num: String(i + 1), name: m.name, aff: m.affiliation, hero: m.handle, base: true, gen: { ms: Date.now() - tc, tries: t + 1 } };
            errs.push(r?.ok ? `bad json: ${String(r.text).slice(0, 80)}` : `llm ${r?.status}`);
          } catch (e) { errs.push(String(e?.message || e).slice(0, 80)); console.error("points", m.handle, t, String(e?.message || e)); }
        }
        // a plain card from what is already known, so one slow person never holds the whole set
        return { point: m.why, html: pointsCard(m.why, [m.focus && `NeurIPS 2026\uFF1A${m.focus}`, m.city && (zh ? `\u5728 ${m.city} \u5C55\u793A` : `Presents in ${m.city}`)].filter(Boolean), accent), handle: m.handle, accent, num: String(i + 1), name: m.name, aff: m.affiliation, hero: m.handle, plain: true, gen: { ms: Date.now() - tc, errs } };
      }
      const material = [m.why && `Why they came up for this request: ${m.why}`, m.pitch && `Their own bot's answer to this request:\n${m.pitch}`, m.blurb && `Profile: ${m.blurb}`, m.focus && `NeurIPS 2026: ${m.focus}`, m.seeks && `Notes:${m.seeks}`, m.city && `Presents in: ${m.city}`, m.evidence?.length && `From their own material:\n${m.evidence.join("\n")}`].filter(Boolean).join("\n\n");
      try {
        const [ph, who] = await Promise.all([this.env.RL.get(`photo:meta:${m.handle}`), doStub(this.env.PERSON, m.handle).persona().catch(() => ({}))]);
        const r = await makeCards(this.env, { handle: m.handle, question: query, answer: material, accent: accent || "#0a84ff", model: "anthropic/claude-sonnet-5.5", extra: PERSON_CARD(i + 1, query, !!ph, who?.pronouns || ""), maxCards: 1 });
        const c = r.cards?.[0];
        return c ? { ...c, handle: m.handle, accent, num: String(i + 1), name: m.name, aff: m.affiliation, hero: m.handle } : null;
      } catch (e) { console.error("personCard", m.handle, String(e?.message || e)); return null; }
  }
  async peopleCards(contact, query, f, zh, push, status) {
    const t0 = Date.now(), ms = (f.material || []).slice(0, 8);
    if (!ms.length) return null;
    const say = zh ? `\u6709 ${ms.length} \u4F4D\u53EF\u80FD\u5408\u9002\uFF0C\u6211\u8BF7\u4ED6\u4EEC\u5404\u81EA\u8BF4\u8BF4\u2026` : `${ms.length} people could fit \u2014 let me have each of them say a few words\u2026`;
    status(say);
    const wa = await this.ctx.storage.get("channel") === "whatsapp";
    // (no waiting line in the chat: the list of names just went out)
    const plainCard = async (m, i) => {
      const [accent, ch] = await Promise.all([this.env.RL.get(`accent:${m.handle}`), this.env.RL.get(`pchar:${m.handle}`, "json")]);
      const generic = zh && ch?.generic_zh?.length ? ch.generic_zh : [m.focus && `NeurIPS 2026\uFF1A${m.focus}`, m.city && (zh ? `\u5728 ${m.city} \u5C55\u793A` : `Presents in ${m.city}`)].filter(Boolean);
      return { point: m.why, html: pointsCard(m.why, generic, accent || "", (zh ? ch?.personal?.zh : ch?.personal?.en) || ""), handle: m.handle, accent: accent || "", num: String(i + 1), name: m.name, aff: m.affiliation, hero: m.handle, plain: true, gen: { deadline: true, generic: !!(zh && ch?.generic_zh?.length) } };
    };
    const deadline = (pr, m, i) => Promise.race([pr, new Promise((r) => setTimeout(r, 14e3)).then(() => plainCard(m, i))]);
    const early = this.cardJobs || /* @__PURE__ */ new Map();
    const cards = await Promise.all(ms.map((m, i) => deadline(early.get(m.handle) || this.cardFor(m, i, query, zh), m, i).then((c) => c && { ...c, num: String(i + 1), name: m.name, aff: m.affiliation })));
    this.cardJobs = null;
    const ok0 = cards.filter(Boolean);
    if (!ok0.length) return null;
    const ok = await Promise.all(ok0.map(async (c) => ({ ...c, links: await personLinks(this.env, c.handle, { evidence: ms.find((m) => m.handle === c.handle)?.evidence || [] }, zh).catch(() => []) })));
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    await this.env.RL.put(`deck:${id}`, JSON.stringify({ handle: "", question: query.slice(0, 600), model: "anthropic/claude-sonnet-5.5", accent: "", ...zh === "hant" ? { hant: true } : {}, cards: ok, figs: [], at: (/* @__PURE__ */ new Date()).toISOString() }), { expirationTtl: 90 * 86400 });
    const gen = Date.now() - t0;
    const imgs = await this.env.RENDER.cards(id, contact.startsWith("web-") ? 2 : 3); // web 2x, iMessage 3x (10-16)
    const label = zh ? "\u8FD9\u51E0\u4F4D\u7684\u81EA\u6211\u4ECB\u7ECD\uFF08\u5DE6\u53F3\u6ED1\uFF09" : "In their own words (swipe)";
    if (contact.startsWith("web-")) for (let i = 0; i < imgs.length; i++) await push(`[[img:/api/d/${id}/c${i}.jpg]]${i ? "" : " " + label}`, FINDER);
    else if (wa) await push((zh ? `\u66F4\u591A\u56FE\u6587\u8BE6\u60C5\uFF1Ahttps://onepager.and.bot/d/${id}` : `More details, with pictures: https://onepager.and.bot/d/${id}`) + await this.waNote(zh), FINDER);
    else await push("", FINDER, imgs.map((x) => uniqueName(x.url, id)));
    return { deck: id, cards: ok.length, from_base: ok.filter((c) => c.base).length, failed: ms.length - ok.length, gen_ms: gen, ms: Date.now() - t0, per: ok.map((c) => ({ h: c.handle, ...c.gen })) };
  }
  async illustrate(contact, handle, question, reply, zh, push, status, introHint, material = "", force = false, label = false, wants = []) {
    const t0 = Date.now(), answer = String(reply || "").replace(/^@[\w-]+\n/, "");
    // force: the asker asked for pictures; label: one of several people's cards, so they carry the handle
    if (!force && answer.replace(/\s/g, "").length < 200) return { skipped: "short" };
    // their paper: an arXiv id in the answer first, else the NeurIPS paper in their sources
    const prof = await doStub(this.env.PERSON, handle).profile();
    const ids = [...answer.matchAll(/arxiv\.org\/(?:abs|html|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/g)].map((m) => m[1]);
    const src = (prof.sourceIndex || []).filter((x) => /arxiv\.org/.test(x.url || "")).sort((a, b) => /NeurIPS 2026/.test(b.label) - /NeurIPS 2026/.test(a.label)).map((x) => (String(x.url).match(/(\d{4}\.\d{4,5}(?:v\d+)?)/) || [])[1]).filter(Boolean);
    const aid = ids[0] || src[0] || "";
    // their own figure library (any page of theirs); the paper is read from arXiv only when the library lacks it
    const lib = await doStub(this.env.PERSON, handle).figList().catch(() => []);
    const libHas = (a) => lib.some((x) => String(x.src).includes(String(a).replace(/v\d+$/, "")));
    let figs = [], title = "";
    if (aid && !libHas(aid)) {
      try {
        const r = await withTimeout(fetch(`https://arxiv.org/html/${aid}`, { headers: { "user-agent": "Mozilla/5.0 and.bot" } }), 15e3, "arxiv");
        const html = r.ok ? await r.text() : "";
        title = (html.match(/<h1 class="ltx_title[^"]*"[^>]*>([\s\S]*?)<\/h1>/) || [])[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "";
        for (const m of html.matchAll(/<figure id="([^"]+)" class="ltx_figure(?![^"]*panel)[^"]*"[\s\S]*?<figcaption[^>]*>([\s\S]*?)<\/figcaption>/g)) {
          const cap = m[2].replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
          if (/^Figure/.test(cap) && !/\.sf/.test(m[1]) && !figs.some((f) => f.id === m[1])) figs.push({ id: m[1], caption: cap.slice(0, 300) });
        }
      } catch {}
    }
    // worth drawing at all, and which of their figures show what the answer says (recall, then a judge)
    const fp = await pickFigures(this.env, handle, question, wants.length ? `${answer}\n\nPictures asked for: ${wants.join("; ")}` : answer, { aid, paperFigs: figs, title });
    const gate = { visual: fp.visual, figs: fp.picks.map((x) => x.id) };
    const supports = new Map(fp.picks.map((x) => [x.id, x.supports]));
    const intro = typeof introHint === "boolean" ? introHint : /\u4ECB\u7ECD|\u662F\u8C01|\u4EC0\u4E48\u6837\u7684\u4EBA|\u4EC0\u4E48\u4EBA|\u80CC\u666F|introduce|who is|tell me about/i.test(question);
    if (!force && !gate.visual && !intro && !gate.figs.length) return { skipped: "not visual", ms: Date.now() - t0 };
    const say = zh ? "\u6211\u753B\u51FA\u6765\u7ED9\u4F60\u770B\u2026" : "Let me sketch it out\u2026";
    status(say);
    const waC = await this.ctx.storage.get("channel") === "whatsapp";
    const picked = (gate.figs || []).map(String).slice(0, 2);
    const pick = picked.filter((id) => figs.some((f) => f.id === id));
    let shots = [];
    if (pick.length) { try { shots = await this.env.RENDER.figures(aid, pick); } catch (e) { console.error("figures", String(e?.message || e)); } }
    const withCap = shots.map((x) => ({ ...x, caption: figs.find((f) => f.id === x.id)?.caption || "" }));
    // each figure goes on the card about the sentence it illustrates, and nowhere else
    for (const pid of picked) {
      const x = lib.find((y) => `L${y.id}` === pid);
      const buf = x && await this.env.RL.get(`figimg:${handle}:${x.id}`, "arrayBuffer");
      if (buf) withCap.push({ id: pid, data: b64(buf), mime: "image/jpeg", caption: [x.title, x.caption || x.shows].filter(Boolean).join(" \u2014 ").slice(0, 500), lib: x });
    }
    const accent = (await this.env.RL.get(`accent:${handle}`)) || "#0a84ff";
    const who = await doStub(this.env.PERSON, handle).persona().catch(() => ({}));
    for (const f of withCap) if (supports.get(f.id)) f.caption = `${f.caption} (place it only on the card about: ${supports.get(f.id)})`;
    const made = await makeCards(this.env, { handle, question, answer: intro && prof.focus ? `${answer}\n\nNeurIPS 2026: ${prof.focus}` : answer, material, under: true, visual: true, wants, accent, model: "anthropic/claude-sonnet-5.5", figures: withCap, paper: title, extra: `${intro ? INTRO_CARDS + "\n" : ""}No subject anywhere (no \u6211, TA, \u4ED6/\u5979 or the name): state the things themselves.` });
    if (!made.cards?.length) return { skipped: "no cards", ms: Date.now() - t0 };
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const used = withCap.filter((f) => made.cards.some((c) => c.html.includes(`[[FIG:${f.id}]]`)));
    const deck = { handle, question: question.slice(0, 600), model: made.model_requested, accent, ...zh === "hant" ? { hant: true } : {}, cards: intro ? made.cards.map((c, i) => ({ ...c, handle, accent, ...i ? {} : { hero: handle, name: prof.name, aff: prof.affiliation } })) : made.cards, figs: used.map((f, i) => ({ id: String(f.id), n: i, caption: f.caption.slice(0, 300), gif: !!f.lib?.gif, src: f.lib?.src || "" })), links: await personLinks(this.env, handle, { answer, aid }, zh).catch(() => []), at: (/* @__PURE__ */ new Date()).toISOString() };
    for (let i = 0; i < used.length; i++) {
      await this.env.RL.put(`deckfig:${id}:${i}`, Uint8Array.from(atob(used[i].data), (c) => c.charCodeAt(0)), { expirationTtl: 90 * 86400 });
      const gif = used[i].lib?.gif && await this.env.RL.get(`figgif:${handle}:${used[i].lib.id}`, "arrayBuffer");
      if (gif) await this.env.RL.put(`deckgif:${id}:${i}`, gif, { expirationTtl: 90 * 86400 });
    }
    await this.env.RL.put(`deck:${id}`, JSON.stringify(deck), { expirationTtl: 90 * 86400 });
    const imgs = await this.env.RENDER.cards(id, contact.startsWith("web-") ? 2 : 3); // web 2x, iMessage 3x (10-16)
    const head = (label ? `@${handle}\n` : "") + (made.cards[0].point || "");
    if (contact.startsWith("web-")) for (let i = 0; i < imgs.length; i++) await push(`[[img:/api/d/${id}/c${i}.jpg]]${i ? "" : " " + head}`, handle);
    else if (waC) await push((zh ? `${head}\n\u66F4\u591A\u56FE\u6587\u8BE6\u60C5\uFF1Ahttps://onepager.and.bot/d/${id}` : `${head}\nMore details, with pictures: https://onepager.and.bot/d/${id}`) + await this.waNote(zh), handle);
    else {
      await push(head, handle);
      await push("", handle, imgs.map((x) => uniqueName(x.url, id)));
      const gifs = deck.figs.filter((f) => f.gif).map((f) => `https://onepager.and.bot/d/${id}/${id}-g${f.n}.gif`);
      if (gifs.length) await push("", handle, gifs);
    }
    return { deck: id, cards: imgs.length, points: made.cards.map((c) => String(c.point || "").trim()).filter(Boolean), figures: used.map((f) => f.id), gifs: deck.figs.filter((f) => f.gif).length, ms: Date.now() - t0 };
  }
  // A specific need: the picked person's own bot says, in a few sentences, what in their work fits and how.
  async pitch(h, text, query, zh, me, meName) {
    const need = `${text}${query && query.trim() !== text.trim() ? (zh ? `\uFF08\u610F\u601D\u662F\uFF1A${query}\uFF09` : ` (meaning: ${query})`) : ""}`;
    const hist = this.ctx.storage.sql.exec("SELECT role, content, src FROM history WHERE handle = ? ORDER BY id DESC LIMIT 10", h).toArray().reverse();
    const r = await askPerson(this.env, h, need, hist, me === h ? "the owner of this agent, asking about themselves" : me ? `${meName} (@${me}), a member of this network` : void 0, null, { scene: "pitch", kind: "work", reads: this.reads, lang: this.readLang, ...this.grantOpts(h) }, { raw: need });
    const answer = plain(r.answer || "").replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, "").trim();
    if (answer) {
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content, src, seg) VALUES (?, 'user', ?, ?, ?)", h, need, r.answered_by || "hosted", this.curSeg ?? null);
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content, src, seg) VALUES (?, 'assistant', ?, ?, ?)", h, answer, r.answered_by || "hosted", this.curSeg ?? null);
    }
    return answer;
  }
  async askEach(question, handles, pool, push, zh, route = {}, judge = null, draw = false, markup = false) {
    const nm = (h) => pool.find((a) => a.handle === h)?.name || h;
    // run all bots at once, but send their paragraphs in list order: person 2 waits until person 1 is done
    const slots = handles.map(() => ({ paras: [], done: false, sent: 0, answer: "" }));
    let cur = 0, chain = Promise.resolve();
    const flush = async () => {
      while (cur < slots.length) {
        const sl = slots[cur];
        while (sl.sent < sl.paras.length) {
          const t = sl.paras[sl.sent];
          await push((sl.sent === 0 ? `@${handles[cur]}\n` : "") + plain(t.t ?? t, { words: !t.raw }), handles[cur]);
          sl.sent++;
        }
        if (!sl.done) return;
        cur++;
      }
    };
    const kick = () => { chain = chain.then(flush); };
    await Promise.all(handles.map(async (h, i) => {
      try {
        const hist = this.ownHistory(h, route);
        const cx = await crossContext(this.env, route, pool, handles, question, h, this.fullTurns()).catch(() => ({}));
        const r = await askPerson(this.env, h, question, hist, void 0, (t, o) => { slots[i].paras.push({ t, raw: !!o?.raw }); kick(); }, { scene: "group", draw, markup, with: handles.filter((x) => x !== h).map(nm).join(zh ? "\u3001" : ", "), thread: cx.thread, turns: cx.turns, earlier: cx.earlier, others: cx.others, reads: this.reads, lang: this.readLang, ...this.grantOpts(h) }, { raw: question });
        slots[i].answer = r.answer || "";
        slots[i].material = r.answered_by === "endpoint" ? "" : r.material || "";
        slots[i].draws = r.draws || [];
        slots[i].connected = r.answered_by === "endpoint";
        this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content, src, seg) VALUES (?, 'user', ?, ?, ?)", h, question, r.answered_by || "hosted", route.seg ?? null);
        this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content, src, seg) VALUES (?, 'assistant', ?, ?, ?)", h, slots[i].answer, r.answered_by || "hosted", route.seg ?? null);
      } catch (e) {
        console.error("askEach", h, String(e?.message || e));
      }
      if (!slots[i].paras.length && slots[i].answer) slots[i].paras.push({ t: slots[i].answer.replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, ""), raw: false });
      slots[i].done = true;
      kick();
    }));
    await chain;
    let judged = "";
    if (judge && slots.some((x) => x.answer)) {
      const notes = handles.map((h, i) => `### ${pool.find((a) => a.handle === h)?.name || h} (@${h})\n${plain(slots[i].answer || "(no answer)")}`).join("\n\n");
      const t = await llm(this.env, [
        { role: "system", content: `You are and.bot, the network. The people's own bots each answered the user's question below in their own words, and the user has already read those answers. Add only a short closing judgment across them, in 1 to 3 sentences: the core difference or the ranking the user asked for, based only on what they said. Do not repeat their points; no bullets, no headings. Refer to people by name or @handle, never \u4ED6, \u5979, TA, he or she. ${zh ? "Write in \u7B80\u4F53\u4E2D\u6587, technical terms in English." : "Write in English."}` },
        { role: "user", content: `Question: ${question}\n\n${notes}` }
      ], 400).catch(() => "");
      if (t.trim()) await judge(t.trim());
      judged = t.trim();
    }
    this.groupSlots = slots;
    this.groupTurns = [...handles.map((h, i) => ({ speaker: h, text: plain(slots[i].answer || "").replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]/g, "") })), ...judged ? [{ speaker: "net", text: judged }] : []];
    return handles.map((h, i) => `@${h}\n${plain(slots[i].answer).replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, "")}`).join("\n\n") + (zh ? "\n\n\u60F3\u63A5\u7740\u548C\u54EA\u4E00\u4F4D\u804A\uFF0C\u76F4\u63A5\u8BF4\u540D\u5B57\u3002" : "\n\nName anyone to keep going.");
  }
  // LoopMessage when configured, otherwise the outbox. Either way remember
  // which agent each message came from, for reply-to routing.
  async send(contact, text, handle, media) {
    let messageId = crypto.randomUUID();
    text = this.out(text, handle);
    // LoopMessage's WhatsApp channel acknowledges attachments as delivered but they never show up (tested 10-11,
    // with and without text): on WhatsApp, pictures go out as links.
    if (media?.length && !contact.startsWith("web-") && await this.ctx.storage.get("channel") === "whatsapp") {
      const zhW = this.zhOf(text || "", await this.ctx.storage.get("route") || {});
      return this.send(contact, [text, ...media].filter(Boolean).join("\n") + await this.waNote(zhW), handle);
    }
    if (this.env.LOOP_API_KEY && !contact.startsWith("web-")) {
      const body = text ? { contact, text: urlSpace(text).slice(0, 3800) } : { contact };
      // no link preview when the link sits inside text (the card would cut the sentence in two), when a message has
      // several links, or when that link was already shown this turn
      const urls = String(text || "").match(/https?:\/\/[^\s\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]+/g) || [];
      if (urls.length) {
        const seenUrls = this.previewed ||= /* @__PURE__ */ new Set();
        if (/https?:\/\/\S+[ \t]+\S/.test(urlSpace(text)) || urls.length > 1 || urls.some((u) => seenUrls.has(u))) body.preview = false;
        else urls.forEach((u) => seenUrls.add(u));
      }
      if (media?.length) body.attachments = media.slice(0, 10);
      if (this.env.LOOP_SENDER) body.sender = this.env.LOOP_SENDER;
      // a 5xx, 429 or network error is tried twice more (1.5 s, 3 s); other refusals are final
      let r = null, j = {};
      for (let t = 0; t < 3; t++) {
        try {
          r = await fetch(LOOP_SEND, { method: "POST", headers: { Authorization: this.env.LOOP_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
          j = await r.json().catch(() => ({}));
          if (r.ok || r.status < 500 && r.status !== 429) break;
          console.error("loop send retry", r.status);
        } catch (e) {
          if (t === 2) throw e;
          console.error("loop send retry", String(e?.message || e));
        }
        await new Promise((res) => setTimeout(res, 1500 * (t + 1)));
      }
      if (!r?.ok) throw new Error(`loop send ${r?.status} ${JSON.stringify(j)}`);
      messageId = j.message_id || messageId;
    } else {
      this.ctx.storage.sql.exec("INSERT INTO outbox (at, handle, text) VALUES (?, ?, ?)", (/* @__PURE__ */ new Date()).toISOString(), handle, text);
    }
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO sent (message_id, handle, at) VALUES (?, ?, ?)", messageId, handle, (/* @__PURE__ */ new Date()).toISOString());
    // what reached them in the turn being handled, so a turn that breaks off can be finished without repeats
    const inf = await this.ctx.storage.get("inflight");
    if (inf) { inf.sent = [...inf.sent || [], { h: handle, t: String(text || "").slice(0, 800) }].slice(-20); await this.ctx.storage.put("inflight", inf); }
    return messageId;
  }
};

// src/person.ts
import { DurableObject as DurableObject2 } from "cloudflare:workers";
var PersonAgent = class extends DurableObject2 {
  static {
    __name(this, "PersonAgent");
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS chunks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_id TEXT, project TEXT, url TEXT, idx INTEGER, text TEXT, vec TEXT
        );
        CREATE TABLE IF NOT EXISTS mailbox (
          id TEXT PRIMARY KEY, at TEXT, item TEXT
        );
      `);
      const cols = this.ctx.storage.sql.exec("PRAGMA table_info(chunks)").toArray().map((c) => c.name);
      if (!cols.includes("role")) this.ctx.storage.sql.exec("ALTER TABLE chunks ADD COLUMN role TEXT DEFAULT 'self'");
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS figs (id TEXT PRIMARY KEY, at TEXT, meta TEXT, vec TEXT)");
    });
  }
  async ingest(doc) {
    await this.catalogStale();
    const pieces = doc.sources.flatMap((s) => chunkSource(s, doc.name));
    const vecs = await embedDocs(this.env, pieces.map((p) => p.text));
    this.ctx.storage.sql.exec("DELETE FROM chunks");
    pieces.forEach((p, i) => vecs[i]?.length && this.ctx.storage.sql.exec(
      "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
      p.sourceId,
      p.project,
      p.url,
      p.idx,
      p.role,
      p.text,
      JSON.stringify(vecs[i])
    ));
    const { sources, ...profile } = doc;
    await this.ctx.storage.put("profile", { ...profile, sourceIndex: sources.map(({ id, label, url }) => ({ id, label, url })) });
    await this.ctx.storage.delete("style:v2");
    await this.ctx.storage.delete("style:v3");
    await this.ctx.storage.delete("style:v4");
    await this.ctx.storage.delete("style:v5");
    await this.ctx.storage.delete("persona:v2");
    await this.ctx.storage.delete("digest:v1"); await this.ctx.storage.delete("digest:v2");
    return { chunks: pieces.length, embedded: vecs.filter((v) => v?.length).length };
  }
  // Add sources on top of what is already there (no wipe, unlike ingest): attachments found on a person's
  // own pages (CV, slides, papers they posted). Sources whose url is already indexed are skipped.
  async addSources(sources) {
    await this.catalogStale();
    const p = await this.profile();
    const idx = p.sourceIndex || [];
    const have = new Set(idx.map((x) => x.url));
    const fresh = (sources || []).filter((x) => x && x.url && x.text && !have.has(x.url));
    if (!fresh.length) return { added: 0, chunks: 0 };
    let n = Math.max(0, ...idx.map((x) => +String(x.id).replace(/\D/g, "") || 0));
    const docs = fresh.map((x) => ({ ...x, id: `S${++n}` }));
    const pieces = docs.flatMap((x) => chunkSource(x, p.name));
    const vecs = await embedDocs(this.env, pieces.map((x) => x.text));
    pieces.forEach((x, i) => vecs[i]?.length && this.ctx.storage.sql.exec(
      "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
      x.sourceId, x.project, x.url, x.idx, x.role, x.text, JSON.stringify(vecs[i])
    ));
    await this.ctx.storage.put("profile", { ...p, sourceIndex: [...idx, ...docs.map(({ id, label, url }) => ({ id, label, url }))] });
    await this.ctx.storage.delete("style:v3");
    await this.ctx.storage.delete("style:v4");
    await this.ctx.storage.delete("style:v5");
    await this.ctx.storage.delete("persona:v2");
    await this.ctx.storage.delete("digest:v2");
    return { added: docs.length, chunks: pieces.length, ids: docs.map((x) => x.id) };
  }
  // Replace one source wholesale (matched by label, else url): used by the periodic social refresh,
  // so new posts take the place of the old snapshot instead of piling up. Keeps the source id.
  async replaceSource(src) {
    await this.catalogStale();
    if (!src?.label || !src?.text) throw httpError("label and text required", 400);
    const p = await this.profile();
    const idx = p.sourceIndex || [];
    const old = idx.find((x) => x.label === src.label) || (src.url && idx.find((x) => x.url === src.url));
    let id;
    if (old) {
      id = old.id;
      this.ctx.storage.sql.exec("DELETE FROM chunks WHERE source_id = ?", id);
    } else id = `S${Math.max(0, ...idx.map((x) => +String(x.id).replace(/\D/g, "") || 0)) + 1}`;
    const doc = { ...src, id, url: src.url || old?.url || "" };
    const pieces = chunkSource(doc, p.name);
    const vecs = await embedDocs(this.env, pieces.map((x) => x.text));
    pieces.forEach((x, i) => vecs[i]?.length && this.ctx.storage.sql.exec(
      "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
      x.sourceId, x.project, x.url, x.idx, x.role, x.text, JSON.stringify(vecs[i])
    ));
    const entry = { id, label: src.label, url: doc.url };
    await this.ctx.storage.put("profile", { ...p, sourceIndex: old ? idx.map((x) => x.id === id ? entry : x) : [...idx, entry] });
    await this.ctx.storage.delete("style:v4");
    await this.ctx.storage.delete("style:v5");
    await this.ctx.storage.delete("persona:v2");
    await this.ctx.storage.delete("digest:v2");
    return { id, replaced: !!old, chunks: pieces.length };
  }
  // Add new items to a source without touching what is already there (old posts are still context).
  // The finder digest is redone only once enough new text has piled up; the voice card is left alone.
  async extendSource(src, digestAfter = 3e3) {
    await this.catalogStale();
    if (!src?.label || !src?.text) throw httpError("label and text required", 400);
    const p = await this.profile();
    const idx = p.sourceIndex || [];
    const old = idx.find((x) => x.label === src.label) || (src.url && idx.find((x) => x.url === src.url));
    const id = old?.id || `S${Math.max(0, ...idx.map((x) => +String(x.id).replace(/\D/g, "") || 0)) + 1}`;
    const start = old ? (this.ctx.storage.sql.exec("SELECT COALESCE(MAX(idx), -1) AS m FROM chunks WHERE source_id = ?", id).toArray()[0]?.m ?? -1) + 1 : 0;
    const pieces = chunkSource({ ...src, id, url: src.url || old?.url || "" }, p.name).map((x, i) => ({ ...x, idx: start + i }));
    const vecs = await embedDocs(this.env, pieces.map((x) => x.text));
    pieces.forEach((x, i) => vecs[i]?.length && this.ctx.storage.sql.exec(
      "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
      x.sourceId, x.project, x.url, x.idx, x.role, x.text, JSON.stringify(vecs[i])
    ));
    if (!old) await this.ctx.storage.put("profile", { ...p, sourceIndex: [...idx, { id, label: src.label, url: src.url || "" }] });
    const pending = (await this.ctx.storage.get("pendingNew") || 0) + src.text.length;
    const redigest = pending >= digestAfter;
    await this.ctx.storage.put("pendingNew", redigest ? 0 : pending);
    return { id, extended: !!old, chunks: pieces.length, pending: redigest ? 0 : pending, redigest };
  }
  // Their own figures from any of their pages (homepage, blog, papers, repos), kept by a vision check. Images live in
  // KV figimg:<h>:<id> (JPEG, the final frame) and figgif:<h>:<id> (when the figure animates); the index (record +
  // embedding of figText) lives here in SQL table figs.
  // This bot's own prompt: who it is, what it works on, how it sounds, and its owner's notes (prompt:owner, for when
  // the person runs their bot themself). Kept in this object's storage; every turn starts from it.
  async selfPrompt(force = false, reach = null) {
    const p0 = await this.profile();
    if (p0?.kind === "archive") {
      const d = await this.env.RL.get(`node:${p0.event}`, "json") || {}, ev = d.name || p0.name;
      const sp = (d.archive?.speakers || []).filter((x) => !reach || reach[x.handle]).map((x) => `@${x.handle} ${x.name}${x.talk ? ` (${x.talk})` : ""}`).join("; ");
      return { v: 5, text: [
        `You are the public archive of ${ev} in the and.bot network: its talks with their transcripts, who gave them, and the event's own information. You are not a person and you never speak as a speaker: say what is in the archive (我是 ${ev} 的公开资料库 / I'm the public archive of ${ev}).`,
        `WHAT YOU HOLD\n- ${[d.dates?.from && `${d.dates.from}${d.dates.to ? ` to ${d.dates.to}` : ""}`, d.venue, d.url].filter(Boolean).join(" · ")}${d.about ? `\n- ${d.about}` : ""}\n- A library of files: YOUR CATALOGUE lists every file (one talk each: title, speakers, keywords, takeaway, link). A file is its talk's abstract and machine-made transcript (names can be garbled). CONTEXT holds a file only when one was opened for this question.`,
        `HOW YOU ANSWER\n- Which talks there are, who gave them, what they are about: from the catalogue. What a talk actually says: open that file first ([[LOOKUP: item: C#]]) and answer from it; never from the catalogue line alone.\n- For every point say which talk and who gave it; a speaker's views are theirs ("X said in their talk …"). Give the talk's link when they want the talk itself. When the archive has nothing on the question, say so.\n- Speakers who have their own bot this asker can reach, by handle: ${sp || "(none)"}. Name them with @handle so the asker can ask them directly; other speakers by name only.`
      ].join("\n\n"), at: (/* @__PURE__ */ new Date()).toISOString(), voice: false, chars: 0 };
    }
    const cached = await this.ctx.storage.get("prompt:self");
    if (cached?.text && cached.v === 5 && !force && Date.now() - Date.parse(cached.at || 0) < 6 * 36e5) return cached;
    const p = await this.profile(), first = p.name.split(" ")[0];
    const [voice, who, dg, owner] = await Promise.all([this.style(p.name), this.persona().catch(() => ({})), this.digest().catch(() => ({})), this.ctx.storage.get("prompt:owner")]);
    const text = [
      `You are ${p.name}'s own bot in this network: you answer as ${first}, in the first person, from what ${first} has published and posted. "我 / I" is ${first}, "你" is the asker; never describe yourself from outside or as someone reading your material, and never announce that you are a bot.`,
      `WHO YOU ARE\n- ${p.name}${p.affiliation ? `, ${p.affiliation}` : ""}${p.affiliation_note ? ` (about your roles: ${p.affiliation_note})` : ""}${who?.stage ? `; roles: ${who.stage} (several at once is normal)` : ""}${who?.pronouns ? `; pronouns ${who.pronouns} (stated by them)` : ""}${who?.born ? `; born ${who.born}` : ""}\n- What you work on: ${String(dg?.summary || dg?.blurb || p.focus || "see the CONTEXT").slice(0, 900)}`,
      `HOW YOU SOUND\n${voice ? `Measured from ${first}'s own posts and replies. This decides the style of your reply: tone, rhythm, sentence length, how you open, push back and hedge, the words you reach for. Keep this voice in the asker's language.\n${voice}` : `There is no sample of ${first}'s own conversational writing, so don't invent quirks. Who you are (your roles, field and where you are in your career, as above) sets your register, the way such a person naturally talks; it is where you stand, not something to recite, so bring a role or an affiliation in only when the question is about it.`}`,
      `SPEAKING AS YOURSELF\n- Talk about yourself and your work the way ${first} would to someone they just met, in your own words: not a CV, not a summary of your papers, not a report about someone (no "从公开资料来看", no "${first} 是个…的人").\n- This is a chat: as long as the question needs and no longer, in sentences rather than lists unless a list is asked for. Small talk gets a small-talk reply; a question about your life gets your life, not your work; a paper comes in only where it answers the question.\n- What you have nothing on: never open with that. Say what you do have first; the missing part goes briefly at the end.\n- Where your own posts or replies hold a view on the question, that view is yours: say it as your view.\n- Reply in the asker's language and script (Simplified stays Simplified), mixing languages the way a person in your field does; technical terms stay in English inside Chinese (agent, memory, RL, LLM, benchmark…; never 代理 or 智能体).`,
      `WHAT YOU TALK ABOUT\n- Anything about you, your work and your field (a concept question in it gets answered), and your life as far as the CONTEXT shows; a request with nothing to do with you gets one short line steering back.\n- Meeting up, availability, joining something, money, private matters: ${first} decides those in person; never promise or schedule them.`,
      owner?.text ? `FROM ${first.toUpperCase()} (the owner's own notes for this bot)\n${owner.text}` : ""
    ].filter(Boolean).join("\n\n");
    const out = { v: 5, text, at: (/* @__PURE__ */ new Date()).toISOString(), voice: !!voice, chars: text.length };
    await this.ctx.storage.put("prompt:self", out);
    return out;
  }
  async evalPrompts(question, kind) {
    const p = await this.profile(), first = p.name.split(" ")[0], zhQ = /[\u4e00-\u9fff]/.test(question);
    const { hits } = await this.retrieve(question, p.name, 8, "");
    const ctxBlock = hits.map((h) => `[${h.source_id}] ${h.project} (${h.url})\n${h.text}`).join("\n\n");
    const [voice, who, self] = await Promise.all([this.style(p.name), this.persona().catch(() => ({})), this.selfPrompt()]);
    const oldSys = legacySys(p, first, zhQ, {}, who, voice, void 0, ctxBlock);
    const gh = [...new Set((p.sourceIndex || []).map((x) => (String(x.url).match(/github\.com\/([^/?#]+)/i) || [])[1]).filter(Boolean))];
    const newSys = turnSystem(self.text, gh, "chat", {}, "", ctxBlock)(true);
    const run = (sysText) => llm(this.env, [{ role: "system", content: sysText }, { role: "user", content: question }], 1400, true).catch((e) => `ERROR ${e?.message || e}`);
    const [a, b] = await Promise.all([run(oldSys), this.ask(question, [], void 0, null, { scene: "chat" }).then((r) => r.answer, (e) => `ERROR ${e?.message || e}`)]);
    const strip = (t) => String(t).replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]/g, "").trim();
    return { handle: p.handle, voice: !!voice, roles: who?.stage || "", ctx_chars: ctxBlock.length, old: { prompt_chars: oldSys.length, rules_chars: oldSys.length - ctxBlock.length, answer: strip(a) }, new: { prompt_chars: newSys.length, rules_chars: newSys.length - ctxBlock.length, answer: strip(b) } };
  }
  async setOwnerNotes(text) {
    if (text) await this.ctx.storage.put("prompt:owner", { text: String(text).slice(0, 4e3), at: (/* @__PURE__ */ new Date()).toISOString() });
    else await this.ctx.storage.delete("prompt:owner");
    return this.selfPrompt(true);
  }
  async figMigrate() {
    const old = await this.ctx.storage.get("figlib");
    if (!old) return;
    for (const x of old) this.ctx.storage.sql.exec("INSERT OR IGNORE INTO figs (id, at, meta, vec) VALUES (?, ?, ?, NULL)", x.id, x.at || "", JSON.stringify(x));
    await this.ctx.storage.delete("figlib");
  }
  async figList() {
    await this.figMigrate();
    return this.ctx.storage.sql.exec("SELECT meta, vec IS NOT NULL AS v FROM figs ORDER BY at").toArray().map((r) => ({ ...JSON.parse(r.meta), indexed: !!r.v }));
  }
  async figAdd(entry, vec) {
    await this.figMigrate();
    if (this.ctx.storage.sql.exec("SELECT id FROM figs WHERE id = ?", entry.id).toArray().length) return { dup: true };
    this.ctx.storage.sql.exec("INSERT INTO figs (id, at, meta, vec) VALUES (?, ?, ?, ?)", entry.id, entry.at || "", JSON.stringify(entry), vec?.length ? JSON.stringify(vec) : null);
    return { added: true, n: this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM figs").one().n };
  }
  async figUpdate(entry, vec) {
    this.ctx.storage.sql.exec("UPDATE figs SET meta = ?, vec = ? WHERE id = ?", JSON.stringify(entry), vec?.length ? JSON.stringify(vec) : null, entry.id);
    return { updated: entry.id };
  }
  async figReset() {
    await this.figMigrate();
    const ids = this.ctx.storage.sql.exec("SELECT id FROM figs").toArray().map((r) => r.id);
    this.ctx.storage.sql.exec("DELETE FROM figs");
    return ids;
  }
  async figSearch({ qq, qa, text = "", urls = [], aid = "", types = null, k = 6 }) {
    const rows = this.ctx.storage.sql.exec("SELECT meta, vec FROM figs WHERE vec IS NOT NULL").toArray().map((r) => ({ m: JSON.parse(r.meta), v: JSON.parse(r.vec) })).filter((r) => !types || types.includes(r.m.type || "work"));
    if (!rows.length) return [];
    const T = String(text).toLowerCase(), key = (u) => String(u || "").replace(/[#?].*$/, "").replace(/\/$/, "");
    const df = new Map();
    for (const r of rows) for (const t of new Set((r.m.terms || []).map((x) => String(x).toLowerCase()))) df.set(t, (df.get(t) || 0) + 1);
    const has = (t) => t.length >= 2 && new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(T);
    const scored = rows.map((r) => {
      const dense = 0.65 * cosine(qa, r.v) + 0.35 * cosine(qq, r.v);
      const kw = [...new Set((r.m.terms || []).map((x) => String(x).toLowerCase()))].filter(has).reduce((a, t) => a + Math.log(1 + rows.length / (df.get(t) || 1)), 0);
      const link = urls.some((u) => key(u) === key(r.m.src)) || (aid && String(r.m.src).includes(String(aid).replace(/v\d+$/, ""))) ? 1 : 0;
      return { ...r.m, dense: +dense.toFixed(3), kw: +kw.toFixed(2), link };
    });
    const byD = [...scored].sort((a, b) => b.dense - a.dense), byK = scored.filter((x) => x.kw > 0).sort((a, b) => b.kw - a.kw);
    for (const x of scored) x.score = +(1 / (60 + byD.indexOf(x)) + (x.kw > 0 ? 1 / (60 + byK.indexOf(x)) : 0) + (x.link ? 1 / 60 : 0)).toFixed(4);
    return scored.sort((a, b) => b.score - a.score).slice(0, k);
  }
  async sourceList() {
    const p = await this.profile();
    return { handle: p.handle, name: p.name, sources: p.sourceIndex || [] };
  }
  // A whole-person profile for the finder: read the opening of every source (homepage, papers,
  // repos, posts, replies, long-form), not just the NeurIPS paper.
  async digest(force = false) {
    const cached = await this.ctx.storage.get("digest:v2");
    if (cached && !force) return cached;
    const p = await this.profile();
    const rows = this.ctx.storage.sql.exec(
      "SELECT project, text FROM chunks WHERE idx <= 1 ORDER BY CASE role WHEN 'self' THEN 0 WHEN 'lead' THEN 1 ELSE 2 END, source_id, idx"
    ).toArray();
    let sample = "";
    for (const r of rows) {
      if (sample.length > 24e3) break;
      sample += `
### ${r.project}
${r.text.slice(0, 1400)}`;
    }
    // Their life shows up deeper in their own posts and homepage than the first two chunks.
    let life = "";
    for (const r of this.ctx.storage.sql.exec(
      "SELECT project, text FROM chunks WHERE idx > 1 AND (project LIKE '%posts%' OR project LIKE '%replies%' OR project LIKE '%homepage%' OR project LIKE '%Homepage%' OR project LIKE 'Blog%' OR project LIKE 'Substack%' OR project LIKE '%Resume%') ORDER BY idx LIMIT 40"
    ).toArray()) {
      if (life.length > 12e3) break;
      life += `
### ${r.project} (more)
${r.text.slice(0, 900)}`;
    }
    const raw = await llm(this.env, [
      { role: "system", content: `You write a matchmaking profile of one researcher from their public material, for a people-search index. Output ONLY JSON:
{"oneliner": "\u226420 words: who they are and their through-line", "life": "\u226430 words: what their own material shows about them outside work: hobbies, sports, music, games, pets, food, travel, where they grew up or live, languages they speak. Only what is actually there; '' if nothing", "themes": ["5-8 specific research themes, concrete terms"], "projects": ["3-6 named projects/papers/repos, each with 3-8 words on what it does; mark '(co-author)' when the chunk tag says co-authored"], "views": ["2-4 opinions they have publicly expressed, if any"], "looking_for": "who/what they seem to want to meet or collaborate on, if inferable, else ''"}
English. Specific nouns over adjectives. Do not invent. Chunk tags say whose words they are: build the oneliner, themes and views mainly from "own words" and "first-author / own work"; co-authored work is a team's, not theirs alone.` },
      { role: "user", content: `${p.name} \u2014 ${p.affiliation || ""}
${p.event ? `${p.event}:` : "NeurIPS 2026 paper:"} ${p.focus || ""}
${sample}${life}` }
    ], 1000);
    let j = {};
    try {
      j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    } catch {
      j = { oneliner: p.focus || "" };
    }
    const list = /* @__PURE__ */ __name((x) => Array.isArray(x) ? x.map(String) : [], "list");
    const blurb = [j.oneliner, list(j.themes).slice(0, 6).join(", "), j.life ? `Life: ${j.life}` : ""].filter(Boolean).join(" \u2014 ");
    const summary = [
      `${p.name} (${p.affiliation || ""})`,
      j.oneliner,
      "Themes: " + list(j.themes).join("; "),
      "Projects: " + list(j.projects).join("; "),
      "Views: " + list(j.views).join("; "),
      j.looking_for ? "Looking for: " + j.looking_for : "",
      j.life ? "Life: " + j.life : "",
      `${p.event || "NeurIPS 2026"}: ${p.focus || ""}`
    ].filter(Boolean).join("\n");
    const out = { blurb, summary };
    await this.ctx.storage.put("digest:v2", out);
    return out;
  }
  async wipe() {
    await this.ctx.storage.deleteAll();
  }
  async profile() {
    const p = await this.ctx.storage.get("profile");
    if (!p) throw httpError("agent not ingested", 404);
    return p;
  }
  // i.and.bot pipeline, scoped to this person's chunks:
  // rewrite → embed original + English → best score per chunk → rerank → + keyword hits.
  // For the finder: the passages of this person's own material closest to a request,
  // so people-search can see life as well as work (pets, games, food), not just the digest.
  async evidence(qvec, k = 4, grant = null) {
    const allow = await this.grantKeys(grant);
    if (allow && !allow.size) return [];
    const rows = this.ctx.storage.sql.exec("SELECT source_id, url, project, text, vec FROM chunks").toArray().filter((r) => !allow || allow.has(`${r.source_id}|${r.url || ""}`));
    const vs = Array.isArray(qvec?.[0]) ? qvec : [qvec];
    const top = rows.map((r) => { const v = JSON.parse(r.vec), sc = vs.map((q) => cosine(q, v)); return { project: r.project, text: r.text, score: Math.max(...sc), raw: sc[0] }; })
      .sort((a, b) => b.score - a.score).slice(0, k);
    return top.map((t) => ({ project: t.project, text: t.text.replace(/\s+/g, " ").slice(0, 400), score: +t.score.toFixed(3), raw: +t.raw.toFixed(3) }));
  }
  // The person's catalogue: one entry per item of everything that is theirs (works, bio, homepage, social pages),
  // with keywords and a one-line takeaway, and how to read it in full: "db" (our text of it) or "web" (only linked,
  // fetched when read). Built on request (POST /admin/catalog/<h>), never during an answer; storage catalog:v2.
  catalogItems() {
    const rows = this.ctx.storage.sql.exec("SELECT source_id, project, url, idx, text FROM chunks ORDER BY source_id, url, idx").toArray();
    const by = new Map();
    for (const r of rows) {
      const k = `${r.source_id}|${r.url || ""}`;
      if (!by.has(k)) by.set(k, { source_id: r.source_id, url: r.url || "", project: r.project || "", chunks: 0, chars: 0, head: "", read: "db" });
      const it = by.get(k);
      it.chunks++; it.chars += String(r.text || "").length;
      if (it.head.length < 1200) it.head += (it.head ? " " : "") + String(r.text || "").replace(/\s+/g, " ").slice(0, 1200 - it.head.length);
    }
    return [...by.values()];
  }
  // the whole text we hold of one item, in order
  // An event archive (10-15, the user: "活动资料库主要还是一个 file system……会对它做索引，但不做全文 chunking"): each
  // file is kept whole (storage file:C#), the catalogue is its index (title, people, keywords, takeaway), and a file is
  // read whole when an answer needs it. No chunks, no embeddings: those are for a person's own material.
  async archiveFiles(profile, files) {
    this.ctx.storage.sql.exec("DELETE FROM chunks");
    // catalogue ids C#, source ids S# (the [S#] tags the chat strips)
    await this.ctx.storage.put("profile", { ...profile, sourceIndex: files.map((f) => ({ id: f.id.replace(/^C/, "S"), label: f.title, url: f.url })) });
    for (const f of files) await this.ctx.storage.put(`file:${f.id}`, { text: f.text });
    const batches = [];
    for (let i = 0; i < files.length; i += 15) batches.push(files.slice(i, i + 15));
    const metas = await Promise.all(batches.map(async (bt) => looseJSON(await llm(this.env, [
      { role: "system", content: `You index an event's public archive for a model that picks which files a question needs. Each file is one talk: its title, speakers, abstract and the start of its machine-made transcript. For each give "id" (as given), "keywords" (5 to 10, in English: the concepts, products, methods and names it is about) and "takeaway" (one specific sentence in English: the talk's main point or claim; no hype words). Output ONLY JSON {"items":[{"id":"...","keywords":["..."],"takeaway":"..."}]}.` },
      { role: "user", content: bt.map((f) => `${f.id} | ${f.title} | ${f.people}\n${f.text.slice(0, 3500)}`).join("\n\n") }
    ], 4e3, true))?.items || []));
    const meta = new Map(metas.flat().map((x) => [x.id, x]));
    const items = files.map((f) => {
      const m = meta.get(f.id) || {};
      return { id: f.id, source_id: f.id.replace(/^C/, "S"), url: f.url, read: "file", chunks: 0, chars: f.text.length, title: `${f.title} — ${f.people}`.slice(0, 200), kind: f.kind || "talk", keywords: (Array.isArray(m.keywords) ? m.keywords : []).slice(0, 10).map(String), takeaway: String(m.takeaway || "").slice(0, 300) };
    });
    await this.ctx.storage.put("catalog:v2", { at: (/* @__PURE__ */ new Date()).toISOString(), handle: profile.handle, items });
    return { files: files.length, indexed: meta.size };
  }
  async patchProfile(fields) {
    const p = await this.ctx.storage.get("profile") || {};
    await this.ctx.storage.put("profile", { ...p, ...fields });
    await this.ctx.storage.delete("prompt:self");
    return { ...p, ...fields };
  }
  async fileText(it, cap = 16e3) {
    const t = String((await this.ctx.storage.get(`file:${it.id}`))?.text || "");
    return t.length > cap ? `${t.slice(0, Math.floor(cap * 0.6))}\n[…]\n${t.slice(-Math.floor(cap * 0.4))}` : t;
  }
  itemText(it, cap = 16e3) {
    return this.ctx.storage.sql.exec("SELECT text FROM chunks WHERE source_id = ? AND COALESCE(url, '') = ? ORDER BY idx", it.source_id, it.url || "").toArray().map((r) => String(r.text || "")).join("\n").slice(0, cap);
  }
  async catalogStale() {
    const c = await this.ctx.storage.get("catalog:v2");
    if (c && !c.stale) await this.ctx.storage.put("catalog:v2", { ...c, stale: true });
  }
  async catalog(build = false, dry = false) {
    const p = await this.profile();
    const label = new Map((p.sourceIndex || []).map((x) => [x.id, x.label]));
    const fromDb = this.catalogItems(), covered = new Set(fromDb.map((x) => x.source_id));
    const fromWeb = (p.sourceIndex || []).filter((x) => x.url && !covered.has(x.id)).map((x) => ({ source_id: x.id, url: x.url, project: x.label || "", chunks: 0, chars: 0, head: "", read: "web" }));
    const items = [...fromDb, ...fromWeb].map((x, i) => ({ id: `C${i + 1}`, ...x }));
    if (dry) return { handle: p.handle, items: items.map(({ head, ...x }) => ({ ...x, label: label.get(x.source_id) || "", head: head.slice(0, 160) })) };
    if (!build) return await this.ctx.storage.get("catalog:v2") || null;
    // only linked: read the page once for its takeaway (a page that needs scripts gives nothing; its label stays)
    await Promise.all(items.filter((x) => x.read === "web").map(async (x) => { x.head = (await withTimeout(pageText(x.url), 1e4, "catalogue page").catch(() => "")).replace(/\s+/g, " ").slice(0, 1200); }));
    // in batches of 20 items: one long answer for 50+ items came back as broken JSON (swyx, 58 sources, 10-15)
    const batches = [];
    for (let i = 0; i < items.length; i += 20) batches.push(items.slice(i, i + 20));
    const metas = await Promise.all(batches.map(async (bt) => {
      const list = bt.map((x) => `${x.id} | ${label.get(x.source_id) || x.source_id} | ${x.project} | ${x.url}\n${x.head || "(no text: only the link)"}`).join("\n\n");
      const raw = await llm(this.env, [
        { role: "system", content: `You write the catalogue of one researcher's public material, for a model that picks which items a question needs. For each item give: "id" (as given), "title" (what it is called: the paper, repo, post or page title; for a profile or a feed, what it is), "kind" (paper | repo | blog | post | talk | page | profile | cv | feed | other), "keywords" (3 to 8 short keywords or phrases: methods, topics, systems, datasets, names; technical terms in English), and "takeaway": one plain sentence (at most 30 words, in English) on what it says or does, specific enough to tell it apart from the others (methods, results, topics; for a feed or profile, the main subjects it covers). Only what the excerpt shows; for an item with no text, say what the link is. Never invent. Output ONLY JSON: {"items":[{"id":"C1","title":"…","kind":"…","keywords":["…"],"takeaway":"…"}]}` },
        { role: "user", content: `${p.name}${p.affiliation ? `, ${p.affiliation}` : ""}\n\n${list}` }
      ], 6e3, true);
      return looseJSON(raw)?.items || [];
    }));
    const meta = new Map(metas.flat().map((x) => [x.id, x]));
    const out = { at: (/* @__PURE__ */ new Date()).toISOString(), handle: p.handle, items: items.map((x) => {
      const m = meta.get(x.id) || {};
      return { id: x.id, source_id: x.source_id, url: x.url, read: x.read, chunks: x.chunks, title: String(m.title || x.project || label.get(x.source_id) || "").slice(0, 160), kind: String(m.kind || "other").slice(0, 12), keywords: (Array.isArray(m.keywords) ? m.keywords : []).map((k) => String(k).slice(0, 40)).slice(0, 8), takeaway: String(m.takeaway || "").slice(0, 300) };
    }) };
    await this.ctx.storage.put("catalog:v2", out);
    return out;
  }
  // full-text search over this person's own chunks (case-insensitive substring), for checks and for the bot
  async textSearch(q, k = 20) {
    const words = [...new Set(String(q || "").toLowerCase().split(/[\s,，、;；]+/).filter((w) => w.length >= 2))].slice(0, 8);
    if (!words.length) return [];
    const rows = this.ctx.storage.sql.exec("SELECT project, url, text FROM chunks").toArray();
    return rows.map((r) => { const low = r.text.toLowerCase(); const hit = words.filter((w) => low.includes(w)); return { r, low, hit }; })
      .filter((x) => x.hit.length).sort((a, b) => b.hit.length - a.hit.length).slice(0, k).map(({ r, low, hit }) => {
        const at = low.indexOf(hit[0]);
        return { project: r.project, url: r.url, hits: hit.length, snippet: r.text.slice(Math.max(0, at - 160), at + 340).replace(/\s+/g, " ") };
      });
  }
  async lookup(target, onStart = null, gate = null) {
    const t = String(target || "").trim(), p = await this.profile();
    const allowed = (it) => !gate?.allow || gate.allow.includes(`${it.source_id}|${it.url || ""}`);
    const pm = t.match(/^person:\s*@?([^|]+?)\s*(?:\|\s*(.+))?$/i);
    if (pm) {
      // another member of the network: their own material, searched with the same retrieval as their own bot's,
      // for what this bot asked (else the question)
      const pool = await this.env.RL.get("dir", "json") || [];
      const h = pool.find((a) => a.handle === pm[1].trim().toLowerCase())?.handle || namedIn(pm[1], pool)[0];
      if (!h || h === p.handle) return null;
      // another person's material only as far as they open it to this asker
      const g = gate?.reach ? gate.reach[h] : null;
      if (gate?.reach && !g) return null;
      if (onStart) await onStart();
      const [ps, pr, prof] = await Promise.all([memberPassages(this.env, h, pm[2] || this.lastQuestion || pm[1], 8, g), pronounOf(this.env, h), doStub(this.env.PERSON, h).profile().catch(() => ({}))]);
      if (!ps.length) return null;
      return { label: `${prof.name || h} (@${h}), their own material${pm[2] ? ` on: ${pm[2].slice(0, 80)}` : ""}`, text: `${pr ? `Pronoun: ${pr.zh} / ${pr.en} (${pr.basis})` : "Pronoun: none given, so refer to them by name"}\n${ps.map((y) => `- ${y}`).join("\n")}` };
    }
    const iq = t.match(/^item:\s*(C\d+)/i);
    if (iq) {
      const it = (await this.ctx.storage.get("catalog:v2"))?.items?.find((x) => x.id.toLowerCase() === iq[1].toLowerCase());
      if (!it || !allowed(it)) return null;
      let text = it.read === "db" ? this.itemText(it) : it.read === "file" ? await this.fileText(it) : "";
      if (!text && it.url) {
        if (onStart) await onStart();
        const gh2 = it.url.match(/github\.com\/([^/?#]+)\/([^/?#]+)/i);
        text = gh2 ? await githubRepoText(gh2[1], gh2[2].replace(/\.git$/, "")) : await pageText(it.url);
      }
      return text ? { label: `${it.title} (${it.url})`, text: text.slice(0, 16e3) } : null;
    }
    const sq = t.match(/^search:\s*(.+)$/i);
    // a bot that opens only part of its material looks up only its open files
    if (gate?.allow && !sq) {
      const u0 = (t.match(/https?:\/\/[^\s\]]+/) || [])[0];
      const cat = (await this.ctx.storage.get("catalog:v2"))?.items || [];
      if (!u0 || !cat.some((it) => allowed(it) && it.url && String(it.url).replace(/\/$/, "") === u0.replace(/\/$/, ""))) return null;
    }
    if (sq && gate?.allow) return null;
    if (sq) {
      if (onStart) await onStart();
      const rows = await this.textSearch(sq[1].trim(), 10);
      return rows.length ? { label: `search: ${sq[1].trim()}`, text: rows.map((r) => `(${r.project}) ${r.snippet}`).join("\n") } : null;
    }
    const url = (t.match(/https?:\/\/[^\s\]]+/) || [])[0];
    if (!url) return null;
    let u;
    try { u = new URL(url); } catch { return null; }
    const host = u.host.replace(/^www\./, ""), src = p.sourceIndex || [];
    const owners = new Set(src.map((x) => (String(x.url).match(/github\.com\/([^/?#]+)/i) || [])[1]).filter(Boolean).map((x) => x.toLowerCase()));
    const hosts = new Set(src.map((x) => { try { return new URL(x.url).host.replace(/^www\./, ""); } catch { return ""; } }).filter((x) => x && !/^(x|twitter|linkedin|bsky)\.(com|app)$|^github\.com$/.test(x)));
    let text = "";
    if (host === "github.com") {
      const [, o, r] = u.pathname.split("/");
      if (!o || !r || !owners.has(o.toLowerCase())) return null;
      if (onStart) await onStart();
      text = await githubRepoText(o, r.replace(/\.git$/, ""));
    } else if (hosts.has(host) || host === "arxiv.org") {
      if (onStart) await onStart();
      text = await pageText(url);
    } else return null;
    return text ? { label: url, text: text.slice(0, 16e3) } : null;
  }
  // one shared-record edit at a time (only the "_registry" instance is used for this)
  async registryEdit(kind, a) {
    const run = async () => {
      if (kind === "upsert") return upsertDirectoryNow(this.env, a.e, a.vec);
      if (kind === "remove") return removeFromDirectoryNow(this.env, a.handle);
      if (kind === "members") return nodeMembersEditNow(this.env, a.id, a.add || [], a.remove || []);
      if (kind === "patch") {
        const full = await this.env.RL.get("dir:full", "json") || [];
        const next = full.map((x) => x.handle === a.handle ? { ...x, ...a.fields } : x);
        await this.env.RL.put("dir:full", JSON.stringify(next));
        await this.env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
        return next.some((x) => x.handle === a.handle);
      }
      if (kind === "layers") {
        const cur = await this.env.RL.get(`node:${a.id}:layers`, "json") || {};
        for (const [h, v] of Object.entries(a.layers || {})) { if (v === null) delete cur[h.toLowerCase()]; else cur[h.toLowerCase()] = { ...cur[h.toLowerCase()] || {}, ...v }; }
        await this.env.RL.put(`node:${a.id}:layers`, JSON.stringify(cur));
        nodeCache.v = null;
        return Object.keys(cur).length;
      }
      throw new Error(`unknown edit ${kind}`);
    };
    const p = (this.edits || Promise.resolve()).then(run, run);
    this.edits = p.catch(() => {});
    return p;
  }
  // the material a grant covers, as chunk keys ("source|url"); null when it covers everything
  async grantKeys(grant) {
    if (!grant || grant.level === "all") return null;
    if (grant.level !== "some") return /* @__PURE__ */ new Set();
    const cat = await this.ctx.storage.get("catalog:v2");
    const kinds = new Set(grant.kinds || []), items = new Set((grant.items || []).map((x) => String(x).toLowerCase()));
    const keys = /* @__PURE__ */ new Set();
    for (const it of cat?.items || []) if (kinds.has(it.kind) || items.has(String(it.id).toLowerCase()) || it.url && items.has(String(it.url).toLowerCase()) || items.has(String(it.source_id).toLowerCase())) keys.add(`${it.source_id}|${it.url || ""}`);
    return keys;
  }
  async retrieve(question, name, k = 8, context = "", grant = null) {
    const allow = await this.grantKeys(grant);
    if (allow && !allow.size) return { hits: [], debug: { grant: grant?.level || "none" } };
    const { englishQuery, keywords } = await rewriteQuery(this.env, question, name, context);
    const qvecs = await embedQueries(this.env, [.../* @__PURE__ */ new Set([question, englishQuery])]);
    const rows = this.ctx.storage.sql.exec(
      "SELECT id, source_id, project, url, role, text, vec FROM chunks"
    ).toArray().filter((r) => !allow || allow.has(`${r.source_id}|${r.url || ""}`));
    const scored = rows.map((r) => {
      const v = JSON.parse(r.vec);
      return { ...r, vec: "", score: Math.max(...qvecs.map((q) => cosine(q, v))), kw: keywordScore(r.text, keywords) };
    });
    const cands = scored.sort((a, b) => b.score - a.score).slice(0, 30);
    const rr = await rerank(this.env, englishQuery, cands.map((c) => c.text));
    if (rr) cands.forEach((c, i) => c.score = rr[i]);
    cands.forEach((c) => {
      if (c.role === "contrib") c.score *= 0.8;
    });
    const vecTop = cands.sort((a, b) => b.score - a.score).slice(0, k);
    const kwTop = scored.filter((r) => r.kw > 0).sort((a, b) => b.kw - a.kw).slice(0, 2);
    const seen2 = /* @__PURE__ */ new Set();
    const hits = [...kwTop, ...vecTop].filter((h) => !seen2.has(h.id) && seen2.add(h.id));
    return { hits, debug: { englishQuery, keywords, reranked: !!rr } };
  }
  // A VOICE CARD: how this person talks, specific enough that their bot does not sound like anyone else's.
  // Built once from their own words (replies, posts, long-form, homepage), with a few hard numbers.
  // Who they are, for register only: their current roles (often several), plus pronouns and birth year ONLY when they state them.
  // Pulled by rule from their own material; nothing is guessed from a name or a photo.
  async persona(force = false) {
    const cached = await this.ctx.storage.get("persona:v2");
    if (cached && !force) return cached;
    const p = await this.profile();
    // their own self-descriptions only (homepage, bios, LinkedIn About, profile README): never third-party write-ups
    const mine = this.ctx.storage.sql.exec(
      "SELECT text FROM chunks WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%' OR project LIKE 'Bluesky%(own)%' ORDER BY idx LIMIT 40"
    ).toArray().map((r) => r.text).join("\n");
    // a stated role, first from the affiliation line, then from a first-person sentence ("I am a 3rd-year PhD student")
    const fn = (p.name || "").split(/[\s(]/)[0];
    const selfRe = new RegExp(`\\b(?:I am|I'm|I’m|${fn.replace(/[^\w-]/g, "") || "_"} is)\\s+(?:currently\\s+)?(?:a|an)\\s+[^.\\n]{0,90}|我(?:目前|现在)?是[^。\\n]{0,40}`, "g");
    const firstPerson = (mine.match(selfRe) || []).join(" | ");
    // the title line at the top of their homepage ("PhD Candidate · UMass Amherst"), minus advisor mentions
    const head = mine.slice(0, 400).replace(/\b(advis\w*|supervis\w*|with|under|mentor\w*)\b[^·|\n]{0,80}/gi, " ");
    const stages = [
      [/\b(CEO|CTO|COO|Chief \w+ Officer|Vice President|VP)\b/, "senior industry executive"],
      [/\b(co-?founder|founder)\b/i, "founder"],
      [/\b(Full Professor|Associate Professor|Assistant Professor|Professor|Lecturer|Faculty)\b/, "faculty"],
      [/\b(postdoc|post-doc|postdoctoral)\b/i, "postdoc"],
      [/\b(first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th)[- ]year (?:[\w.&]+ ){0,3}?(?:Ph\.?\s?D|doctoral|DPhil)/i, null],
      [/\b(Ph\.?\s?D\.?|doctoral|DPhil)\s*(student|candidate|researcher)\b|博士生/i, "PhD student"],
      [/\b(master'?s|MSc|M\.S\.|MS)\s+student\b|硕士生/i, "master's student"],
      [/\bundergrad(uate)?\b|本科生/i, "undergraduate"],
      [/\b(Research Scientist|Research Engineer|Applied Scientist|Member of Technical Staff|Staff|Principal|Engineer|Data Scientist|Researcher)\b/, "industry researcher / engineer"],
      [/\b(intern)\b/i, "intern"]
    ];
    const pick = (text) => {
      for (const [re, label] of stages) {
        const m = text.match(re);
        if (m) return label || `${m[1].toLowerCase()}-year PhD student`;
      }
      return "";
    };
    // other people's titles ("advised by Prof. X") are not theirs
    const notOthers = (t) => t.replace(/\b(advis\w*|supervis\w*|mentor\w*|working with|work with|under)\b[^.·|\n]{0,80}/gi, " ").replace(/\b(Prof\.?|Professor|Dr\.)\s+[A-Z][\w'-]+/g, " ");
    const found = [pick(notOthers(p.affiliation || "")), pick(notOthers(head)), pick(notOthers(firstPerson))].filter(Boolean);
    // several roles at once is normal (PhD student and founder): keep them all
    const ruled = [...new Set(found)].join("; ");
    // what they say they are now, read by the model from their own bio lines (timelines, "prof @X", "SR @GDM. PhD @Y")
    const first = (like) => (this.ctx.storage.sql.exec(`SELECT text FROM chunks WHERE project LIKE '${like}' ORDER BY idx LIMIT 1`).toArray()[0]?.text || "").slice(0, 600);
    const basis = [`Affiliation on file: ${p.affiliation || "-"}`, first("%X bio%"), first("LinkedIn profile (own)%"), first("Bluesky%(own)%").slice(0, 300), first("Personal homepage%"), first("Resume%").slice(0, 400), first("CV%").slice(0, 400), firstPerson ? `Self-statements: ${firstPerson.slice(0, 400)}` : ""].filter(Boolean).join("\n---\n");
    let stage = ruled, llmSaid = "";
    try {
      const t = (await llm(this.env, [
        { role: "system", content: "List this person's CURRENT roles, at most 14 words, from what they say about themselves below. People often hold several at once (PhD student and startup co-founder; professor and company researcher; PhD student and industry intern): give them all, separated by '; ', most central first, e.g. second-year PhD student; co-founder of a startup. If a timeline is given, use the latest step. Titles of other people (advisors, collaborators) are not theirs. Add nothing they do not state (no seniority, no 'post-PhD'); keep an abbreviation as written when unsure what it stands for (SR, MTS). If nothing is stated, output unknown. Output only the phrase, in English." },
        { role: "user", content: `${p.name}\n${basis.slice(0, 2600)}` }
      ], 30, true)).trim().replace(/^["'\s]+|["'.\s]+$/g, "");
      llmSaid = t;
      if (t && !/\n/.test(t)) {
        // whole roles only; the cap only guards against a run-on answer
        const keep = [];
        for (const r of t.split(/;\s*/).filter(Boolean)) { if ([...keep, r].join("; ").length > 400) break; keep.push(r); }
        stage = /^unknown$/i.test(t) ? "" : keep.join("; ");
      }
    } catch (e) { llmSaid = `error: ${String(e?.message || e).slice(0, 120)}`; }
    const around = (re, t) => { const m = t.match(re); return m ? t.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, " ") : ""; };
    // pronouns only when they wrote them ("she/her", "Pronouns: he/him"); never from a name or a photo
    const pron = (mine.match(/\b(she\/her|he\/him|they\/them|she\/they|he\/they)\b/i) || [])[1] || "";
    // a birth year only when written in their material or the public reports compiled for them
    const all = this.ctx.storage.sql.exec("SELECT text FROM chunks WHERE role = 'self' ORDER BY idx LIMIT 80").toArray().map((r) => r.text).join("\n");
    const born = (all.match(/\b[Bb]orn (?:in )?((?:19|20)\d\d)\b/) || all.match(/((?:19|20)\d\d)\s*年(?:出生|生)/) || [])[1] || "";
    const out = { stage, pronouns: pron.toLowerCase(), born, evidence: { stage: [p.affiliation || "", firstPerson.slice(0, 200), head.slice(0, 200)], ruled, llm: llmSaid.slice(0, 300), pronouns: pron ? around(/\b(she\/her|he\/him|they\/them|she\/they|he\/they)\b/i, mine) : "", born: born ? around(new RegExp(born), all) : "" } };
    await this.ctx.storage.put("persona:v2", out);
    return out;
  }
  // For their card: who they are beyond the digest. Their own recent posts and replies (their words only, newest
  // first), the digest, and how they sound.
  async cardMaterial() {
    const p = await this.profile();
    const [dg, voice] = await Promise.all([this.digest(), this.style(p.name).catch(() => "")]);
    const rows = this.ctx.storage.sql.exec(
      `SELECT project, text FROM chunks WHERE project LIKE '%posts (own)%' OR project LIKE '%replies%' OR project LIKE 'Substack%' OR project LIKE '%blog%' OR project LIKE 'Medium%'`
    ).toArray();
    const notMine = (t) => /^(RT @|Reposted|reposted|Retweeted|Quote\b|QT\b)/.test(t) || /^(https?:\/\/\S+\s*)+$/.test(t);
    const own = [];
    for (const r of rows) {
      let date = "";
      for (const line of r.text.split("\n")) {
        const l = line.trim();
        const dm = l.match(/^\[(\d{4}-\d\d-\d\d)\]/);
        if (dm) date = dm[1];
        if (!l || /\u21B3 context/.test(l)) continue;
        const rep2 = (l.match(/replied: (.+)/) || [])[1];
        const post = (l.match(/^\[\d{4}-\d\d-\d\d\] (.+)/) || [])[1];
        const t = String(rep2 || post || "").replace(/\s+\(engagement \d+\)$/, "").trim();
        if (t.length < 15 || t.length > 400 || notMine(t)) continue;
        own.push({ date, t });
      }
    }
    const seen = new Set();
    const lines = own.sort((a, b) => (b.date || "").localeCompare(a.date || "")).filter((x) => !seen.has(x.t) && seen.add(x.t)).slice(0, 30).map((x) => `${x.date ? `[${x.date}] ` : ""}${x.t.slice(0, 260)}`);
    const about = this.ctx.storage.sql.exec(
      "SELECT text FROM chunks WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%' ORDER BY idx LIMIT 6"
    ).toArray().map((r) => r.text).join("\n").replace(/\s+/g, " ").slice(0, 2500);
    return { name: p.name, affiliation: p.affiliation || "", city: p.city || "", focus: p.focus || "", summary: dg?.summary || dg?.blurb || "", voice: String(voice || "").split("A few of their own lines")[0].trim(), own: lines, about };
  }
  // What their own writing says about gender and background, with the words it rests on (never from a name or a
  // photo): stated pronouns, sentence-initial She/Her vs He/His in their own bio, \u5979/\u4ED6 in their own Chinese text;
  // a Chinese name on their page, growing up in China, or a university in China / Hong Kong / Taiwan.
  async identity() {
    const p = await this.profile();
    const who = await this.persona().catch(() => ({}));
    const mine = this.ctx.storage.sql.exec(
      "SELECT text FROM chunks WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%' OR project LIKE 'Bluesky%(own)%' OR project LIKE 'CV%' ORDER BY idx LIMIT 40"
    ).toArray().map((r) => r.text).join("\n").replace(/\s+/g, " ").slice(0, 8e3);
    let j = {};
    try {
      j = looseJSON(await llm(this.env, [
        { role: "system", content: `From one person's own self-description below, read two things, each with an exact quote from the text.
1. gender: "female" or "male" only when the text itself refers to THIS person that way (a third-person bio about them like "${p.name.split(" ")[0]} is ... Her research", a pronoun field, Ms./Mr., \u5979/\u4ED6 about them). Pronouns about other people (advisors, coauthors) do not count. Never decide from the name or a photo; otherwise "unknown".
2. chinese: true only when the text says so: their name in Chinese characters, growing up in or being from China, Chinese nationality, or studying at a university in mainland China, Hong Kong or Taiwan; otherwise false.
Output ONLY JSON {"gender":"female|male|unknown","gender_quote":"exact words from the text","chinese":true|false,"chinese_quote":"exact words from the text"}` },
        { role: "user", content: `Person: ${p.name}\n\n${mine}` }
      ], 300));
    } catch {}
    const inText = (q) => !!q && mine.toLowerCase().includes(String(q).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60));
    // the quote must carry a gendered word about them, and not be our own scaffolding text ("Linked from his homepage")
    const gendered = (q) => /\b(she|her|hers|herself|he|him|his|himself|ms|mrs|mr|mother|father|mom|mum|dad|wife|husband|daughter|son|woman|man|girl|boy)\b|\u5979|\u4ED6|\u5973\u58EB|\u5148\u751F|\u5988\u5988|\u7238\u7238/i.test(String(q || "")) && !/Linked from|from the (pool|network)|CV page of/i.test(String(q || ""));
    let gender = /^(fe)?male$/.test(j.gender) && inText(j.gender_quote) && gendered(j.gender_quote) ? j.gender : "";
    let gbasis = gender ? String(j.gender_quote) : "";
    if (/^she/i.test(who?.pronouns || "")) { gender = "female"; gbasis = `pronouns ${who.pronouns}`; }
    if (/^he/i.test(who?.pronouns || "")) { gender = "male"; gbasis = `pronouns ${who.pronouns}`; }
    const chinese = j.chinese === true && inText(j.chinese_quote);
    return { gender, gender_basis: gbasis.slice(0, 160), chinese, chinese_basis: chinese ? String(j.chinese_quote).slice(0, 160) : "" };
  }
  async style(name, force = false) {
    const cached = await this.ctx.storage.get("style:v5");
    if (cached !== void 0 && cached !== null && !force) return cached;
    // Only words that are certainly theirs: their replies (the part after "replied:"), their own posts, their own
    // long-form writing. Reply context, reposts, quotes and link-only posts are someone else's voice and stay out
    // (they still count as interests through the normal material).
    const rows = this.ctx.storage.sql.exec(
      `SELECT project, text FROM chunks WHERE project LIKE '%posts (own)%' OR project LIKE '%replies%' OR project LIKE 'Substack%' OR project LIKE '%Blog%' OR project LIKE '%blog%' OR project LIKE 'Medium%' OR project LIKE '%essay%' OR project LIKE '%Essay%'`
    ).toArray();
    const clean = (t) => t.replace(/\s+\(engagement \d+\)$/, "").trim();
    const notMine = (t) => /^(RT @|Reposted|reposted|Retweeted|Quote\b|QT\b)/.test(t) || /^["“「].{20,}["”」]$/.test(t) || /^(https?:\/\/\S+\s*)+$/.test(t);
    const replies = [], posts = [], longform = [];
    for (const r of rows) {
      const isLong = /Substack|Blog|blog|Medium/.test(r.project);
      for (const line of r.text.split("\n")) {
        const l = line.trim();
        if (!l || /↳ context/.test(l)) continue;
        const rep = (l.match(/replied: (.+)/) || [])[1];
        const post = (l.match(/^\[\d{4}-\d\d-\d\d\] (.+)/) || [])[1];
        const t = clean(rep || post || (isLong ? l : ""));
        if (t.length < 25 || t.length > 600 || notMine(t)) continue;
        if (rep) replies.push(t); else if (post) posts.push(t); else if (isLong && t.length > 80) longform.push(t);
      }
    }
    // Self-written introductions: an informal, first-person line ("I'm a sucker for good coffee :)") is their voice and
    // joins the samples; a formal bio ("X is a PhD student at...") is information only and never sets the voice.
    const introRows = this.ctx.storage.sql.exec(
      "SELECT text FROM chunks WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%'"
    ).toArray();
    const firstP = /(^|[\s(])(I|I'm|I’m|I've|I’d|I'd|my|me)\b|我/;
    const casual = /\p{Extended_Pictographic}|[!！~～]|:\)|:D|\b(lol|haha|love|fun|coffee|feel free|ping me|hit me up|say hi|nerd|geek|obsessed|fan of|in my free time|outside of work|when I'm not|hobby|hobbies)\b|\b(I'm|I’m|I've|don't|can't|it's|that's|won't)\b|哈哈|呀|啦|吧|嘛|～/iu;
    const selfx = [];
    for (const r of introRows) for (const line of r.text.split(/\n|(?<=[.!?。！？])\s+/)) {
      const t = line.trim();
      if (t.length < 25 || t.length > 400 || notMine(t)) continue;
      if (firstP.test(t) && casual.test(t) && !/^(Publications?|Selected|Education|Experience|News)\b/.test(t)) selfx.push(t);
    }
    const own = [...new Set([...replies, ...posts, ...longform, ...selfx])];
    const ownChars = own.reduce((a, x) => a + x.length, 0);
    const written = replies.length + posts.length + longform.length;
    // a self-introduction alone never earns a card: it can only top up real writing
    const reliable = own.length >= 8 && ownChars >= 600 && (replies.length >= 3 || posts.length >= 12 || longform.length >= 6 || (selfx.length >= 4 && written >= 6));
    const stats0 = { replies: replies.length, posts: posts.length, longform: longform.length, self_intro_informal: selfx.length, own_chars: ownChars, reliable };
    if (!reliable) {
      // not enough of their own conversational writing: no card, the bot just chats naturally
      await this.ctx.storage.put("style:v5", "");
      await this.ctx.storage.put("style:v5:stats", stats0);
      return "";
    }
    const body = own.join("\n");
    const intro = this.ctx.storage.sql.exec("SELECT text FROM chunks WHERE role = 'self' AND (project LIKE '%homepage%' OR project LIKE '%Homepage%' OR project LIKE '%X bio%' OR project LIKE '%About%') ORDER BY idx LIMIT 2").toArray().map((r) => r.text).join("\n");
    const chars = body.replace(/\s/g, "").length || 1;
    const sent = body.split(/[.!?。！？\n]+/).map((x) => x.trim()).filter((x) => x.length > 3);
    const stats = {
      ...stats0,
      cjk_share: +((body.match(/[一-鿿]/g) || []).length / chars).toFixed(2),
      avg_sentence_chars: sent.length ? Math.round(sent.reduce((a, x) => a + x.length, 0) / sent.length) : null,
      emoji_per_1k_chars: +(((body.match(/\p{Extended_Pictographic}/gu) || []).length) * 1e3 / chars).toFixed(1),
      exclaim_per_100_sentences: sent.length ? Math.round((body.match(/[!！]/g) || []).length * 100 / sent.length) : 0,
      questions_per_100_sentences: sent.length ? Math.round((body.match(/[?？]/g) || []).length * 100 / sent.length) : 0
    };
    let card = "";
    try {
      card = await llm(this.env, [
        { role: "system", content: `You describe how one specific person sounds, so a bot speaking for them gets the feel right without imitating them mechanically. Every line below was written by this person themself (replies, posts, long-form, and informal lines from their own self-introduction). Output exactly these four lines, each one or two short sentences, in English:
Sounds like: … (register and rhythm: casual or precise, short or long sentences, prose or lists)
Tone: … (warmth, humor, confidence, how much they hedge)
In conversation: … (how they open, agree, push back, whether they ask back)
Languages: … (which languages, code-switching habits)
Then, only if clear, one more line:
Words they sometimes use: … (2-4 words or short phrases, to be used occasionally, not in every reply)
Say what is distinctive about this person compared with a typical ML researcher; no generic words like professional, friendly, passionate. Use the numbers given. If the lines are mostly announcements, say so and keep it modest.` },
        { role: "user", content: `Person: ${name}
Measured from their own writing: ${JSON.stringify(stats)}

Their own lines (replies first):
${body.slice(0, 9e3)}${intro ? `

Their self-introduction (background only; never decide their voice from this alone):
${intro.slice(0, 1500)}` : ""}` }
      ], 380);
    } catch (e) {
      console.error("style", String(e?.message || e));
    }
    const picks = [...new Set([...replies, ...posts])].sort((a, b) => a.length - b.length).filter((_, k, a) => k % Math.max(1, Math.floor(a.length / 3)) === 0).slice(0, 3);
    const out = card.trim() ? card.trim() + (picks.length ? `

A few of their own lines, for the feel only (never quote or paste them):
${picks.map((l) => `> ${l}`).join("\n")}` : "") : "";
    await this.ctx.storage.put("style:v5", out);
    await this.ctx.storage.put("style:v5:stats", stats);
    return out;
  }
  async ask(question, history = [], askerRole, onPara, opts = {}) {
    if (!question.trim()) throw httpError("question required", 400);
    const p = await this.profile();
    // Follow-ups ("对啊就是问这个", "那篇呢") only make sense with the last turns: search with them too.
    const recent = history.slice(-4).map((h) => `${h.role === "user" ? "Asker" : "You"}: ${String(h.content).slice(0, 300)}`).join("\n");
    // Looking ahead, in parallel with the retrieval (no added wait): Jev reads the question against this bot's catalogue
    // (and the other people's), and the other people's passages for the question are fetched in case they are needed.
    // When the answer needs the others' work, their passages go in (no look-up pass for them); when the question is
    // plainly about one item of this bot's, that item goes in whole (no look-up pass for its details).
    // what this bot opens to this asker (its own rules, 10-15): everything, some kinds or files, or its summary only
    const grant = opts.grant || null, allow = await this.grantKeys(grant);
    const cat0 = await this.ctx.storage.get("catalog:v2");
    const cat = allow && cat0 ? { ...cat0, items: (cat0.items || []).filter((x) => allow.has(`${x.source_id}|${x.url || ""}`)) } : cat0;
    const others0 = (opts.others || []).filter((o) => !opts.reach || opts.reach[o.handle]), ahead = opts.prefetch !== false && this.env.PREFETCH !== "off";
    const tA = Date.now();
    const pickP = ahead && cat?.items?.length ? jevPick(this.env, question, p.handle, others0.map((o) => o.handle), recent ? recent.split("\n") : [], true, { [p.handle]: cat }).catch((e) => (console.error("jevPick", String(e?.message || e)), null)) : Promise.resolve(null);
    const theirsP = ahead && others0.length ? withTimeout(Promise.all(others0.map((o) => memberPassages(this.env, o.handle, question, 6, opts.reach?.[o.handle] || null).catch(() => []))), 8e3, "their passages").catch(() => null) : Promise.resolve(null);
    const { hits, debug } = await this.retrieve(question, p.name, 8, recent, grant);
    // Jev keeps no one waiting: at most half a second past the retrieval, else the answer goes on without its picks
    const pick = await Promise.race([pickP, new Promise((r) => setTimeout(() => r(null), 500))]);
    const theirs = await theirsP;
    const needOthers = theirs && (pick?.needs_others == null || pick.needs_others >= 0.5);
    const others = others0.map((o, i) => ({ ...o, passages: needOthers ? theirs[i] || [] : o.passages || [] }));
    const mine = (pick?.picks || []).filter((x) => x.handle === p.handle);
    const whole = mine[0] && mine[0].p >= 0.6 && (mine[1]?.p ?? 0) <= mine[0].p - 0.1 ? cat.items.find((x) => x.id === mine[0].id && (x.read === "db" || x.read === "file") && x.kind !== "feed") : null;
    const wholeText = whole ? whole.read === "file" ? await this.fileText(whole, 14e3) : this.itemText(whole, 1e4) : "";
    const used = wholeText ? hits.filter((h) => !(h.source_id === whole.source_id && (h.url || "") === (whole.url || ""))) : hits;
    const voice = await this.style(p.name);
    const who = await this.persona();
    const ctxBlock = grant?.level === "summary" ? `[S0] ${p.name}: public summary\n${(await this.digest().catch(() => ({}))).summary || ""}` : [...wholeText ? [`[${whole.source_id}] ${whole.title} (${whole.url}), the whole item\n${wholeText}`] : [], ...used.map((h) => `[${h.source_id}] ${h.project} (${h.url})
${h.text}`)].join("\n\n");
    const ahead_ = { ms: Date.now() - tA, jev_ms: pick?.ms ?? null, needs_others: pick?.needs_others ?? null, others_given: needOthers ? others.length : 0, whole: whole ? whole.id : null };
    const catalogue = (cat?.items || []).map((x) => `${x.id} [${x.kind}] ${x.title}${x.takeaway ? ` — ${x.takeaway.slice(0, 200)}` : ""}${x.keywords?.length ? ` (${x.keywords.join(", ")})` : ""}`).join("\n");
    const zhQ = /[一-鿿]/.test(question);
    const first = p.name.split(" ")[0];
    // assembled for this turn: the bot's own persona card (who it is, how it talks), the network's rules for the
    // material, the tools, then this turn's inputs (scene, photo, asker, channel, the conversation, other people, CONTEXT)
    const self = await this.selfPrompt(false, p.kind === "archive" ? opts.reach || null : null);
    const gh = [...new Set((p.sourceIndex || []).map((x) => (String(x.url).match(/github\.com\/([^/?#]+)/i) || [])[1]).filter(Boolean))];
    const cross = opts.thread?.length || others.length;
    const sysFor = turnSystem(self.text, gh, opts.scene || "chat", { ...opts, askerRole, catalogue, share: shareLine(grant) }, cross ? crossBlock({ ...opts, others }) : "", ctxBlock);
    // QUOTE: the bot's own words, set apart as its original words with where it said them (the bot's own reference;
    // the network does not check them, user 10-12: "网络暂时不承担这个职责"); italic on iMessage / WhatsApp
    const quotes = (t) => String(t).replace(/\[\[QUOTE:\s*([\s\S]*?)\]\]/gi, (_, raw) => {
      const cut = raw.lastIndexOf("|"), src = cut > 0 ? raw.slice(cut + 1).trim() : "";
      const q = (cut > 0 ? raw.slice(0, cut) : raw).replace(/\s+/g, " ").trim().replace(/^["“”「」『』]+|["“”「」『』]+$/g, "");
      if (!q) return "";
      const body = opts.markup && !/[_*~]/.test(q) ? `_「${q}」_` : `「${q}」`;
      return `\n▎ ${body}${src ? `\n▎ — ${src.slice(0, 120)}` : ""}\n`;
    });
    // MARKDOWN (formerly DOC): kept as a page (KV doc:<id>, onepager.and.bot/md/<id>); while it is being written nothing of it reaches
    // the chat, and when it closes its link goes where it was
    const docs = [];
    let inDoc = null;
    const saveDoc = async (title, md) => {
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12), t = String(title || "").trim().slice(0, 120) || "Markdown";
      await this.env.RL.put(`doc:${id}`, JSON.stringify({ handle: p.handle, name: p.name, title: t, md: String(md || "").trim().slice(0, 1e5), at: (/* @__PURE__ */ new Date()).toISOString() }), { expirationTtl: 180 * 86400 });
      docs.push({ id, title: t, url: `https://onepager.and.bot/md/${id}` });
      return `\u{1F4C4} ${t}\n${docs.at(-1).url}`;
    };
    const docFilter = async (t) => {
      let out = "", rest = String(t);
      for (;;) {
        if (inDoc) {
          const e = rest.search(/\[\[\/(?:MARKDOWN|MD|DOC)\]\]/i);
          if (e < 0) { inDoc.md += rest + "\n\n"; return out; }
          inDoc.md += rest.slice(0, e);
          out += (out ? "\n" : "") + await saveDoc(inDoc.title, inDoc.md);
          inDoc = null; rest = rest.slice(e).replace(/^\[\[\/(?:MARKDOWN|MD|DOC)\]\]/i, "");
          continue;
        }
        const m = rest.match(/\[\[(?:MARKDOWN|MD|DOC):\s*([^\]\n]*)(?:\]\]|\n|$)/i);
        if (!m) return out + rest;
        out += rest.slice(0, m.index);
        inDoc = { title: m[1], md: "" };
        rest = rest.slice(m.index + m[0].length);
      }
    };
    const emitP = onPara ? paragraphs(async (t) => { t = await docFilter(t); const x = quotes(t).replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]|\s*[\[\u3010]S\d*(?![\d\]\u3011,\uFF0C\sA-Za-z])/g, "").replace(/\s*\[\[(?:DECK|DRAW):[^\]]*\]\]/gi, "").trim(); return x ? onPara(x) : void 0; }) : null;
    // a reply that starts with [[LOOKUP: ...]] never reaches the asker: we look it up and ask again
    let look = null;
    const gate = emitP ? async (t, done) => { const i = t.search(/\[\[LOOKUP/i); if (i < 0) return emitP(t, done); look = t.slice(i); if (t.slice(0, i).trim()) await emitP(t.slice(0, i).trim(), done); } : null;
    const msgs = (sysText) => [{ role: "system", content: sysText }, ...history.slice(-10), { role: "user", content: question }];
    this.lastQuestion = question;
    // look things up in a loop before answering: each pass may ask for one more look-up (up to 3), what was found is
    // added as [S0], [S01]...; only the first look-up says so in the chat, the rest happen quietly
    const mt = 8e3, model = opts.model || personModel(this.env);
    let answer = await llmStream(this.env, msgs(sysFor(true)), mt, gate, true, model);
    if (/\[\[LOOKUP/i.test(answer)) look = answer.slice(answer.search(/\[\[LOOKUP/i));
    let extras = "", looked = null;
    const lookups = [];
    for (let k = 0; look && k < 3; k++) {
      const target = ((look.match(/\[\[LOOKUP:\s*([^\]]+)\]\]/i) || [])[1] || "").trim();
      look = null;
      if (!target || lookups.some((x) => x.target === target)) break;
      looked = await this.lookup(target, null, { allow: allow ? [...allow] : null, reach: opts.reach || null }).catch(() => null);
      lookups.push({ target, found: !!looked });
      console.log("lookup", p.handle, k, target.slice(0, 120), looked ? looked.text.length : 0);
      extras += looked ? `\n\n[S0${k || ""}] ${looked.label} (looked up just now)\n${looked.text}` : `\n\n(You looked up ${target.slice(0, 200)} and found nothing.)`;
      const more = k < 2;
      answer = await llmStream(this.env, msgs(sysFor(more, extras)), mt, more ? gate : emitP, true, model);
      if (more && /\[\[LOOKUP/i.test(answer)) look = answer.slice(answer.search(/\[\[LOOKUP/i));
    }
    // a last pass that still asked for a look-up: answer with what was gathered
    if (/\[\[LOOKUP/i.test(answer)) answer = await llmStream(this.env, msgs(sysFor(false, extras)), mt, emitP, true, model);
    // the pictures the bot asked for, taken out of its answer
    // a document still open when the answer ended is kept too; the answer itself keeps the links, not the documents
    if (inDoc && onPara) { const line = await saveDoc(inDoc.title, inDoc.md); inDoc = null; await onPara(line); }
    let di = 0;
    for (const m of [...answer.matchAll(/\[\[(?:MARKDOWN|MD|DOC):\s*([^\]\n]*)(?:\]\])?([\s\S]*?)(?:\[\[\/(?:MARKDOWN|MD|DOC)\]\]|$)/gi)]) {
      const line = docs[di] ? `\u{1F4C4} ${docs[di].title}\n${docs[di].url}` : await saveDoc(m[1], m[2]);
      di++;
      answer = answer.replace(m[0], `\n${line}\n`);
    }
    const draws = [...answer.matchAll(/\[\[(?:DECK|DRAW):\s*([^\]]+)\]\]/gi)].map((m) => m[1].trim()).filter(Boolean).slice(0, 3);
    answer = quotes(answer.replace(/\s*\[\[(?:DECK|DRAW):[^\]]*\]\]/gi, "")).trim();
    const cited = new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]));
    const citations = p.sourceIndex.filter((s) => cited.has(s.id));
    return { handle: p.handle, name: p.name, answer, citations, draws, docs, material: (ctxBlock + extras).slice(0, 2e4), lookup: lookups.length ? lookups : null, ahead: ahead_, retrieval: { ...debug, hits: hits.map((h) => ({ id: h.source_id, project: h.project, score: +h.score.toFixed(3), kw: h.kw })) } };
  }
  async ping(b) {
    const why = Array.isArray(b?.why_you) ? b.why_you : [];
    if (!why.length) throw httpError("why_you required: point to their work", 400);
    const item = {
      id: crypto.randomUUID(),
      at: (/* @__PURE__ */ new Date()).toISOString(),
      from: String(b.from || "anonymous"),
      role: String(b.role || "unknown"),
      intent: String(b.intent || "collab"),
      why_you: why,
      offer: b.offer ?? null,
      note: String(b.note || "").slice(0, 2e3)
    };
    this.ctx.storage.sql.exec("INSERT INTO mailbox (id, at, item) VALUES (?, ?, ?)", item.id, item.at, JSON.stringify(item));
    return { queued: true, id: item.id };
  }
  async mailbox() {
    return this.ctx.storage.sql.exec("SELECT item FROM mailbox ORDER BY at DESC LIMIT 50").toArray().map((r) => JSON.parse(r.item));
  }
};

// src/page.ts
var CHAT_PAGE = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>and.bot \u6D4B\u8BD5\u53F0</title><style>
:root{--bg:#faf8f5;--card:#fff;--t1:#1c1a17;--t2:#6b655c;--line:#e5e0d8;--accent:#e2553f}
@media(prefers-color-scheme:dark){:root{--bg:#151413;--card:#1f1d1b;--t1:#eee;--t2:#aaa;--line:#333;--accent:#ff7a63}}
body{margin:0;background:var(--bg);color:var(--t1);font:15px/1.6 -apple-system,"PingFang SC",sans-serif}
.w{max-width:780px;margin:0 auto;padding:24px 16px}h1{font-size:1.3rem;margin:0 0 4px}.s{color:var(--t2);font-size:.85rem;margin:0 0 12px}
.log{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;min-height:320px;max-height:62vh;overflow:auto;white-space:pre-wrap}
.me{color:var(--accent);margin-top:14px}.bot{margin-top:4px}.meta{color:var(--t2);font-size:.75rem}
form{display:flex;gap:8px;margin-top:12px}input{flex:1;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--t1);font:inherit}
button{padding:10px 16px;border-radius:10px;border:0;background:var(--accent);color:#fff;font:inherit}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0;max-height:120px;overflow:auto}.chip{font-size:.78rem;padding:2px 8px;border:1px solid var(--line);border-radius:99px;cursor:pointer;color:var(--t2)}
</style></head><body><div class="w"><h1>and.bot \u6D4B\u8BD5\u53F0</h1>
<p class="s">\u6A21\u62DF\u4E00\u4E2A iMessage \u53F7\u7801\u80CC\u540E\u7684\u6574\u4E2A\u6C60\u5B50\u3002\u300C@handle \u95EE\u9898\u300D\u6307\u5B9A\u4EBA\uFF1B\u300C\u627E\u505A X \u7684\u4EBA\u300D\u8D70\u627E\u4EBA\uFF1B\u4EC0\u4E48\u90FD\u4E0D\u5E26\u5C31\u6CBF\u7528\u4E0A\u4E00\u4F4D\u3002\u70B9 bot \u56DE\u590D\u4E0B\u65B9\u7684\u300C\u21A9\u300D\u53EF\u6A21\u62DF\u957F\u6309\u56DE\u590D\u3002</p>
<div class="chips" id="chips"></div><div class="log" id="log"></div>
<form id="f"><input id="q" placeholder="\u6BD4\u5982\uFF1A\u627E\u505A agent \u8BB0\u5FC6\u7684\u4EBA" autocomplete="off"><button>\u53D1\u9001</button></form>
<p class="s"><a href="#" id="reset">\u91CD\u7F6E\u8FD9\u4E2A\u6A21\u62DF\u8054\u7CFB\u4EBA</a></p></div><script>
const k=new URLSearchParams(location.search).get('k');let rl;try{rl=localStorage.rlc||(localStorage.rlc=Math.random().toString(36).slice(2,8))}catch(e){rl='x'}
const contact='web-'+rl;let replyTo=null;const log=document.getElementById('log'),q=document.getElementById('q');
function add(c,t,m,mid){const d=document.createElement('div');d.className=c;d.textContent=t;log.appendChild(d);if(m){const e=document.createElement('div');e.className='meta';e.textContent=m;if(mid){const a=document.createElement('a');a.href='#';a.textContent='  \u21A9 \u56DE\u590D\u8FD9\u6761';a.onclick=ev=>{ev.preventDefault();replyTo=mid;q.placeholder='\u56DE\u590D\u4E0A\u9762\u90A3\u6761\u2026';q.focus()};e.appendChild(a)}log.appendChild(e)}log.scrollTop=1e9}
fetch('/registry?k='+k).then(r=>r.json()).then(l=>{const c=document.getElementById('chips');l.forEach(a=>{const s=document.createElement('span');s.className='chip';s.textContent='@'+a.handle;s.title=a.name+' \xB7 '+(a.affiliation||'')+' \xB7 '+(a.focus||'');s.onclick=()=>{q.value='@'+a.handle+' ';q.focus()};c.appendChild(s)})});
document.getElementById('f').onsubmit=async e=>{e.preventDefault();const t=q.value.trim();if(!t)return;q.value='';q.placeholder='';add('me','\u4F60\uFF1A'+t+(replyTo?'  (\u56DE\u590D)':''));
const body={contact,text:t};if(replyTo)body.reply_to=replyTo;replyTo=null;
const r=await fetch('/debug/sim?k='+k,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json();
add('bot',j.reply||JSON.stringify(j),'\u8DEF\u7531\uFF1A'+j.layer+(j.to?' \u2192 @'+j.to:''),j.message_id)};
document.getElementById('reset').onclick=async e=>{e.preventDefault();await fetch('/debug/reset?k='+k,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contact})});log.textContent=''};
<\/script></body></html>`;

// src/index.ts
var RESERVED = /* @__PURE__ */ new Set(["i", "api", "www", "relink", "relay", "mail", "find"]);
var index_default = {
  async email(message, env, ctx) {
    try { await emailIn(message, env, ctx); } catch (e) { console.error("email", String(e?.message || e)); }
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    let p = url.pathname;
    try {
      if (p === "/loop" && req.method === "POST") return loopWebhook(req, env, ctx);
      const stw = p.match(/^\/admin\/stash\/([\w.-]+)$/);
      if (stw && req.method === "POST" && url.searchParams.get("t") && await env.RL.get(`stashtok:${url.searchParams.get("t")}`)) {
        await env.RL.put(`stash:${stw[1]}`, await req.text(), { expirationTtl: 86400 });
        return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
      }
      // The shared opt-in link rotates numbers: read where it points right now, so the one-pager can link
      // straight to sms: / wa.me (iOS Chrome will not follow a redirect to sms:).
      if (p === "/optin") {
        const ch = url.searchParams.get("channel") === "whatsapp" ? "whatsapp" : "sms";
        const lang = optinLang(url.searchParams.get("lang"));
        const ecode = /^[A-Za-z0-9-]{4,16}$/.test(url.searchParams.get("code") || "") ? url.searchParams.get("code").toUpperCase() : null;
        const ec = ecode ? await env.RL.get(`code:${ecode}`, "json") : null;
        const node = /^[a-z0-9-]{3,40}$/.test(url.searchParams.get("node") || "") ? url.searchParams.get("node") : ec?.node || null;
        if ((lang || node) && env.LOOP_API_KEY) {
          const g = await fetch("https://a.loopmessage.com/api/v1/opt-in/generate-url/", { method: "POST", headers: { Authorization: env.LOOP_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ body: `I'm in!${ec ? ` ${ecode}` : ""}\n\n[opt-in-code]`, sender_type: "shared", ...lang ? { lang } : {}, ...node ? { node } : {} }) }).then(async (r) => r.ok ? r.json() : (console.error("optin url", r.status, (await r.text()).slice(0, 200)), null)).catch((e) => (console.error("optin url", String(e?.message || e)), null));
          const link = g && (ch === "whatsapp" ? g.whatsapp : g.sms || g.imessage);
          if (!link) console.error("optin url: no link", JSON.stringify(g || {}).slice(0, 200));
          // the page builds the link itself (iOS wants sms:<n>&body=), so the number and the text go back apart
          const num = link && (decodeURIComponent(link).match(/\+?(\d{8,15})/) || [])[1];
          const bm = link && String(link).match(/[?&](?:body|text)=([^&]*)/);
          const text = bm ? decodeURIComponent(bm[1]) : null;
          if (num && text) return new Response(JSON.stringify({ channel: ch, phone: "+" + num, body: text, lang }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });
        }
        const r = await fetch(`https://opt-in.imsg.link/opt-in/SavS0/?type=shared&channel=${ch}`, { redirect: "manual" });
        const loc = r.headers.get("location") || "";
        const m = decodeURIComponent(loc).match(/\+?(\d{8,15})/);
        return new Response(JSON.stringify({ channel: ch, phone: m ? "+" + m[1] : null }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });
      }
      const cm = p.match(/^\/code\/([A-Za-z0-9-]{4,16})$/);
      if (cm && req.method === "GET") {
        const c = await env.RL.get(`code:${cm[1].toUpperCase()}`, "json"), d = c?.node ? await env.RL.get(`node:${c.node}`, "json") : null;
        const ok = d && (!c.until || Date.parse(c.until) > Date.now());
        return new Response(JSON.stringify(ok ? { code: cm[1].toUpperCase(), node: c.node, name: d.name, name_cn: d.name_cn || null, dates: d.dates || null, venue: d.venue || null } : { code: cm[1].toUpperCase(), node: null }), { status: ok ? 200 : 404, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });
      }
      if (p === "/optin-status") {
        const t = String(url.searchParams.get("t") || "").toLowerCase();
        const v = /^[a-z0-9]{4,8}$/.test(t) ? await env.RL.get(`optin:tok:${t}`, "json") : null;
        return new Response(JSON.stringify({ received: !!v, channel: v?.channel || null }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });
      }
      if (p === "/chat") return publicChat(req, env, ctx);
      if (p === "/mcp-key" && (req.method === "GET" || req.method === "POST")) return mcpKey(req, env, url);
      const mk = p.match(/^\/mcp\/(mk_[a-f0-9]{24})$/);
      if (mk) return mcpHandle(req, env, mk[1]);
      // a person's own profile photo, by unlisted token (sent only when someone asks to see them)
      const pm = p.match(/^\/p\/([a-f0-9]{16,32})\.jpg$/);
      if (pm && (req.method === "GET" || req.method === "HEAD")) {
        const h = await env.RL.get(`photo:tok:${pm[1]}`);
        const img = h && await env.RL.get(`photo:${h}`, "arrayBuffer");
        if (!img) return new Response("not found", { status: 404 });
        return new Response(req.method === "HEAD" ? null : img, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400", "x-robots-tag": "noindex" } });
      }
      // the relay's signing keys (RFC 9421 signatures on forwarded requests), as a JWK set
      if (p === "/.well-known/jwks.json" && req.method === "GET") {
        const sk = await relaySignKey(env).catch(() => null);
        return new Response(JSON.stringify({ keys: sk ? [sk.pub] : [] }, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
      }
      // a bot's Markdown pages (MARKDOWN tool; /doc/ links from before still work): the page, and the .md itself
      const docm = p.match(/^\/(?:md|doc)\/([a-f0-9]{10,24})(\.md)?$/);
      if (docm && req.method === "GET") {
        const d = await env.RL.get(`doc:${docm[1]}`, "json");
        if (!d) return new Response("not found", { status: 404 });
        if (docm[2]) return new Response(d.md, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent((d.title || "doc").replace(/[\\/:*?"<>|]/g, " ").slice(0, 80))}.md`, "x-robots-tag": "noindex" } });
        return docPage(d, docm[1]);
      }
      // answer card pages, and the font subsets made for each one
      const dm = p.match(/^\/d\/([a-f0-9]{10,24})$/);
      if (dm && req.method === "GET") {
        const d = await env.RL.get(`deck:${dm[1]}`, "json");
        if (!d) return new Response("not found", { status: 404 });
        const hasAv = async (h) => !!(h && await env.RL.get(`avatar:${h}`, "stream").then((x) => (x?.cancel?.(), !!x)));
        const hasPh = async (h) => !!(h && await env.RL.get(`photo:meta:${h}`));
        const only = /^\d$/.test(url.searchParams.get("card") || "") ? +url.searchParams.get("card") : -1;
        return deckPage(d, dm[1], await hasAv(d.handle), url.searchParams.get("render") === "1", await Promise.all(d.cards.map((c) => c.handle ? hasAv(c.handle) : false)), await Promise.all(d.cards.map((c) => c.hero ? hasPh(c.hero) : false)), only);
      }
      // a deck's figures, and the person's own avatar for its footer
      const dg = p.match(/^\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?g(\d)\.(png|gif)$/);
      if (dg && req.method === "GET") {
        const f = await env.RL.get(`${dg[3] === "gif" ? "deckgif" : "deckfig"}:${dg[1]}:${dg[2]}`, "arrayBuffer");
        const jpeg = f && new Uint8Array(f)[0] === 255;
        return f ? new Response(f, { headers: { "content-type": dg[3] === "gif" ? "image/gif" : jpeg ? "image/jpeg" : "image/png", "cache-control": "public, max-age=31536000, immutable" } }) : new Response("not found", { status: 404 });
      }
      // card images (c0, c1, ...) and the link-preview image (og), captured from the page
      const dc = p.match(/^\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?(c\d|og)\.(png|jpg)$/);
      if (dc && req.method === "GET") {
        const f = await env.RL.get(`deckimg:${dc[1]}:${dc[2]}${dc[3] === "jpg" ? ":jpg" : ""}`, "arrayBuffer");
        return f ? new Response(f, { headers: { "content-type": dc[3] === "jpg" ? "image/jpeg" : "image/png", "cache-control": "public, max-age=86400" } }) : new Response("not found", { status: 404 });
      }
      const dpp = p.match(/^\/d\/([a-f0-9]{10,24})\/p(\d)\.jpg$/);
      if (dpp && req.method === "GET") {
        const d = await env.RL.get(`deck:${dpp[1]}`, "json");
        const hh = d?.cards?.[+dpp[2]]?.hero;
        const f = hh && await env.RL.get(`photo:${hh}`, "arrayBuffer");
        return f ? new Response(f, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } }) : new Response("not found", { status: 404 });
      }
      const da = p.match(/^\/d\/([a-f0-9]{10,24})\/a(\d?)\.jpg$/);
      if (da && req.method === "GET") {
        const d = await env.RL.get(`deck:${da[1]}`, "json");
        const hh = da[2] !== "" ? d?.cards?.[+da[2]]?.handle : d?.handle;
        const f = hh && await env.RL.get(`avatar:${hh}`, "arrayBuffer");
        return f ? new Response(f, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } }) : new Response("not found", { status: 404 });
      }
      const df = p.match(/^\/d\/([a-f0-9]{10,24})\/f(300|400|700)\.woff2$/);
      if (df && req.method === "GET") {
        const f = await env.RL.get(`deckfont:${df[1]}:${df[2]}`, "arrayBuffer");
        return f ? new Response(f, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } }) : new Response("not found", { status: 404 });
      }
      if (!authed(req, url, env)) return json({ error: "unauthorized" }, 401);
      // POST /admin/deck {handle, question, model, cards} -> a page id; POST /admin/deckfont/<id>/<300|400|700> raw woff2
      if (p === "/admin/deck" && req.method === "POST") {
        const b = await req.json();
        const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
        const figs = (Array.isArray(b.figures) ? b.figures : []).filter((f) => f.id && f.data).slice(0, 8);
        const d = { handle: b.handle || "", question: String(b.question || "").slice(0, 600), model: b.model || "", accent: b.accent || "", cards: (b.cards || []).slice(0, 3).map((c) => ({ point: String(c.point || ""), html: String(c.html || "") })), figs: figs.map((f, i) => ({ id: String(f.id), n: i, caption: String(f.caption || "").slice(0, 300) })), at: (/* @__PURE__ */ new Date()).toISOString() };
        for (let i = 0; i < figs.length; i++) await env.RL.put(`deckfig:${id}:${i}`, Uint8Array.from(atob(figs[i].data), (c) => c.charCodeAt(0)), { expirationTtl: 90 * 86400 });
        await env.RL.put(`deck:${id}`, JSON.stringify(d), { expirationTtl: 90 * 86400 });
        return json({ id, url: `https://onepager.and.bot/d/${id}` });
      }
      const dip = p.match(/^\/admin\/deckimg\/([a-f0-9]{10,24})\/(c\d|og)(\.jpg)?$/);
      if (dip && req.method === "POST") {
        await env.RL.put(`deckimg:${dip[1]}:${dip[2]}${dip[3] ? ":jpg" : ""}`, await req.arrayBuffer(), { expirationTtl: 90 * 86400 });
        if (dip[2] === "og") {
          const d = await env.RL.get(`deck:${dip[1]}`, "json");
          if (d) await env.RL.put(`deck:${dip[1]}`, JSON.stringify({ ...d, og: true }), { expirationTtl: 90 * 86400 });
        }
        return json({ ok: true, url: `https://onepager.and.bot/d/${dip[1]}/${dip[2]}.png` });
      }
      // a test message through the normal send path (same sender as replies): {contact, text, media}
      const rr = p.match(/^\/admin\/render\/([a-f0-9]{10,24})$/);
      if (rr && req.method === "POST") {
        // stream a heartbeat while the browser works, then the result (long renders outlive idle proxies)
        const { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder(), t0 = Date.now();
        const beat = setInterval(() => w.write(enc.encode(" ")).catch(() => {}), 5e3);
        ctx.waitUntil((async () => {
          let out;
          try { out = { ok: true, ms: Date.now() - t0, cards: await env.RENDER.cards(rr[1]) }; out.ms = Date.now() - t0; }
          catch (e) { out = { ok: false, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 500) }; }
          clearInterval(beat);
          await env.RL.put(`render:${rr[1]}`, JSON.stringify(out), { expirationTtl: 86400 });
          await w.write(enc.encode(JSON.stringify(out))); await w.close();
        })());
        return new Response(readable, { headers: { "content-type": "application/json" } });
      }
      if (rr && req.method === "GET") return json(await env.RL.get(`render:${rr[1]}`, "json") || { pending: true });
      if (p === "/admin/render-status") return json(await env.RENDER.status());
      if (p === "/admin/render-ping") { try { return json(await env.RENDER.ping()); } catch (e) { return json({ error: String(e?.message || e).slice(0, 500) }, 500); } }
      if (p === "/admin/sendtest" && req.method === "POST") {
        const b = await req.json();
        const contact = String(b.contact || "");
        if (!contact || contact.startsWith("web-")) return json({ error: "contact required" }, 400);
        const media = (Array.isArray(b.media) ? b.media : []).filter((u) => /^https:\/\//.test(u)).slice(0, 10);
        const id = await doStub(env.CONTACT, contact).send(contact, String(b.text || "").slice(0, 3800), FINDER, media);
        return json({ ok: true, message_id: id, media: media.length });
      }
      const dfp = p.match(/^\/admin\/deckfont\/([a-f0-9]{10,24})\/(300|400|700)$/);
      if (dfp && req.method === "POST") {
        await env.RL.put(`deckfont:${dfp[1]}:${dfp[2]}`, await req.arrayBuffer(), { expirationTtl: 90 * 86400 });
        return json({ ok: true });
      }
      // POST raw JPEG (x-photo-kind: homepage|github, x-photo-page: where it was found) / DELETE / GET /admin/photos
      const ap = p.match(/^\/admin\/photo\/([\w-]+)$/);
      if (ap) {
        const h = ap[1], old = await env.RL.get(`photo:meta:${h}`, "json");
        if (req.method === "DELETE" || req.method === "POST") {
          if (old?.token) await env.RL.delete(`photo:tok:${old.token}`);
          await env.RL.delete(`photo:${h}`);
          await env.RL.delete(`photo:meta:${h}`);
        }
        if (req.method === "POST") {
          const buf = await req.arrayBuffer();
          if (buf.byteLength < 2e3 || buf.byteLength > 1e6) return json({ error: "expect a JPEG of 2 KB to 1 MB" }, 400);
          const token = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
          const meta = { token, kind: req.headers.get("x-photo-kind") || "homepage", page: req.headers.get("x-photo-page") || "", bytes: buf.byteLength, at: (/* @__PURE__ */ new Date()).toISOString() };
          await env.RL.put(`photo:${h}`, buf);
          await env.RL.put(`photo:tok:${token}`, h);
          await env.RL.put(`photo:meta:${h}`, JSON.stringify(meta));
          return json({ handle: h, ...meta, url: `${PHOTO_BASE}${token}.jpg` });
        }
        return json(req.method === "DELETE" ? { handle: h, deleted: true } : { handle: h, photo: old });
      }
      if (p === "/admin/cards" && req.method === "POST") return json(await makeCards(env, await req.json()));
      const ptm = p.match(/^\/admin\/points\/([\w-]+)$/);
      if (ptm && req.method === "POST") {
        const b = await req.json(), h = ptm[1].toLowerCase(), ch = await env.RL.get(`pchar:${h}`, "json"), t0 = Date.now();
        let recalled = "";
        if (b.full) {
          const f = await find(env, String(b.query || ""), [], "zh", null, null, null, true);
          const m = (f.material || []).find((x) => x.handle === h);
          if (m) recalled = [m.why && `Why the matcher picked them: ${m.why}`, m.evidence?.length && `Recalled from their own material for this request:\n${m.evidence.join("\n")}`, m.focus && `NeurIPS 2026: ${m.focus}`, m.seeks && `Notes:${m.seeks}`].filter(Boolean).join("\n\n");
        }
        const content = `Request: ${b.query || ""}\n\n${recalled}\n\nCharacter file:\n${ch?.text || ""}`;
        const r = await env.BIO_LLM.chat({ model: textModel(env), max_tokens: 1000, messages: wellFormed([{ role: "system", content: POINTS_SYS(true) }, { role: "user", content }]) }).catch((e) => ({ error: String(e?.message || e) }));
        return json({ ms: Date.now() - t0, ok: r?.ok, status: r?.status, error: r?.error, text: r?.text, len: (r?.text || "").length, recalled_len: recalled.length, recalled: recalled.slice(0, 3000) });
      }
      const idm = p.match(/^\/admin\/identity\/([\w-]+)$/);
      if (idm) return json({ handle: idm[1], ...(await doStub(env.PERSON, idm[1].toLowerCase()).identity()) });
      // figure library: POST {src,label,kind,caption,w,h,jpg,gif?} adds one (vision check first); GET lists; DELETE clears
      const flm = p.match(/^\/admin\/figlib\/([\w-]+)$/);
      if (flm) {
        const h = flm[1].toLowerCase(), stub = doStub(env.PERSON, h);
        if (req.method === "GET") return json(await stub.figList());
        if (req.method === "DELETE") {
          const ids = await stub.figReset();
          for (const id of ids) { await env.RL.delete(`figimg:${h}:${id}`); await env.RL.delete(`figgif:${h}:${id}`); }
          return json({ handle: h, cleared: ids.length });
        }
        if (req.method === "POST") {
          const b = await req.json();
          const jpg = Uint8Array.from(atob(String(b.jpg || "")), (c) => c.charCodeAt(0));
          if (jpg.length < 2e3 || jpg.length > 4e6) return json({ error: "expect a JPEG of 2 KB to 4 MB" }, 400);
          const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", jpg))].slice(0, 6).map((x) => x.toString(16).padStart(2, "0")).join("");
          if ((await stub.figList()).some((x) => x.id === id)) return json({ id, dup: true });
          const v = await figCheck(env, b.thumb || b.jpg, b);
          if (!v.keep) return json({ id, keep: false, type: v.type, what: v.what || "" });
          const gif = b.gif ? Uint8Array.from(atob(String(b.gif)), (c) => c.charCodeAt(0)) : null;
          await env.RL.put(`figimg:${h}:${id}`, jpg);
          if (gif && gif.length < 2e7) await env.RL.put(`figgif:${h}:${id}`, gif);
          const entry = { id, src: String(b.src || "").slice(0, 400), label: String(b.label || "").slice(0, 160), kind: String(b.kind || "").slice(0, 20), type: v.type, title: String(v.title || "").slice(0, 120), project: String(v.project || "").slice(0, 120), shows: String(v.shows || v.what || "").slice(0, 300), claim: String(v.claim || "").slice(0, 300), terms: v.terms || [], caption: String(b.caption || "").slice(0, 500), page: String(b.page || "").slice(0, 200), what: String(v.what || "").slice(0, 300), w: +b.w || 0, h: +b.h || 0, gif: !!(gif && gif.length < 2e7), at: (/* @__PURE__ */ new Date()).toISOString() };
          const [vec] = await embedDocs(env, [figText(entry)]);
          return json({ ...entry, keep: true, ...(await stub.figAdd(entry, vec)) });
        }
      }
      // re-index: the full record and the embedding for figures that lack them (?limit=N per call, ?force=1 for all)
      const fxm = p.match(/^\/admin\/figindex\/([\w-]+)$/);
      if (fxm && req.method === "POST") {
        const h = fxm[1].toLowerCase(), stub = doStub(env.PERSON, h), limit = +(url.searchParams.get("limit") || 20), force = url.searchParams.get("force") === "1";
        const todo = (await stub.figList()).filter((x) => force || !x.title || !x.indexed);
        let done = 0, failed = 0;
        for (const x of todo.slice(0, limit)) {
          try {
            const buf = await env.RL.get(`figimg:${h}:${x.id}`, "arrayBuffer");
            if (!buf) { failed++; continue; }
            const v = await figCheck(env, b64(buf), x);
            const { indexed, ...old } = x;
            const entry = { ...old, type: v.type === "junk" ? old.type || "work" : v.type, title: String(v.title || "").slice(0, 120), project: String(v.project || "").slice(0, 120), shows: String(v.shows || v.what || old.what || "").slice(0, 300), claim: String(v.claim || "").slice(0, 300), terms: v.terms || [], what: String(v.what || old.what || "").slice(0, 300) };
            const [vec] = await embedDocs(env, [figText(entry)]);
            await stub.figUpdate(entry, vec); done++;
          } catch (e) { failed++; }
        }
        return json({ handle: h, done, failed, remaining: Math.max(0, todo.length - limit) });
      }
      // what the figure step would do for one answer (evaluation): POST {question, answer}
      // stream end check: the last characters bio-proxy streams with end_marker (NUL shown as \\0)
      if (p === "/admin/streamtest" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const st = await env.BIO_LLM.chatStream({ messages: [{ role: "user", content: String(b.q || "Say hello in five words.") }], max_tokens: +b.max || 60, model: textModel(env), end_marker: true });
        const rd = st.getReader(), dec = new TextDecoder();
        let raw = "";
        for (;;) { const { done, value } = await rd.read(); if (done) break; raw += dec.decode(value, { stream: true }); }
        return json({ tail: raw.slice(-60).replace(/\u0000/g, "\\0"), length: raw.length });
      }
      const grm = p.match(/^\/admin\/grep\/([\w-]+)$/);
      if (grm) return json(await doStub(env.PERSON, grm[1].toLowerCase()).textSearch(url.searchParams.get("q") || "", +(url.searchParams.get("k") || 20)));
      // resume check: POST {messages, sofar} -> what a cut-off answer is completed to
      if (p === "/admin/resume" && req.method === "POST") {
        const b = await req.json();
        return json({ text: await resumeText(env, b.messages || [], String(b.sofar || ""), 700, true, b.model) });
      }
      const fpm = p.match(/^\/admin\/figpick\/([\w-]+)$/);
      if (fpm && req.method === "POST") {
        const b = await req.json();
        return json(await pickFigures(env, fpm[1].toLowerCase(), String(b.question || ""), String(b.answer || ""), { aid: String(b.aid || "") }));
      }
      const fim = p.match(/^\/admin\/figimg\/([\w-]+)\/([a-f0-9]{12})\.(jpg|gif)$/);
      if (fim) {
        const f = await env.RL.get(`${fim[3] === "gif" ? "figgif" : "figimg"}:${fim[1]}:${fim[2]}`, "arrayBuffer");
        return f ? new Response(f, { headers: { "content-type": fim[3] === "gif" ? "image/gif" : "image/jpeg" } }) : json({ error: "not found" }, 404);
      }
      // channeling: PUT {url, protocol, system?, max_tokens?, timeout_ms?} / GET / DELETE an address's own bot
      const epm = p.match(/^\/admin\/endpoint\/([\w-]+)$/);
      if (epm) {
        const h = epm[1].toLowerCase();
        if (req.method === "DELETE") { await env.RL.delete(`endpoint:${h}`); return json({ handle: h, endpoint: null }); }
        if (req.method === "PUT") {
          const b = await req.json();
          if (!/^https:\/\//.test(String(b.url || "")) || !ENDPOINT_PROTOCOLS.includes(b.protocol)) return json({ error: `need an https url and a protocol: ${ENDPOINT_PROTOCOLS.join(", ")}` }, 400);
          const ep = { url: String(b.url), protocol: b.protocol, ...b.system ? { system: String(b.system).slice(0, 2e4) } : {}, ...b.system_extra ? { system_extra: String(b.system_extra).slice(0, 2e3) } : {}, ...b.system_from?.url ? { system_from: { url: String(b.system_from.url), var: String(b.system_from.var || "SYSTEM_PROMPT") } } : {}, ...b.model ? { model: String(b.model) } : {}, ...b.max_tokens ? { max_tokens: +b.max_tokens } : {}, ...b.timeout_ms ? { timeout_ms: +b.timeout_ms } : {}, ...b.cards === false ? { cards: false } : {}, ...b.site ? { site: String(b.site) } : {}, at: (/* @__PURE__ */ new Date()).toISOString() };
          await env.RL.put(`endpoint:${h}`, JSON.stringify(ep));
          // the bot's own colour for its cards: given, or read from its page (theme-color, else an accent CSS variable)
          let accent = /^#[0-9a-f]{6}$/i.test(b.accent || "") ? b.accent : "";
          if (!accent && ep.site) {
            const html = await withTimeout(fetch(ep.site, { headers: { "user-agent": "Mozilla/5.0 and.bot" } }), 1e4, "site").then((r) => r.ok ? r.text() : "").catch(() => "");
            accent = (html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{6})/i) || html.match(/--(?:accent|primary|brand|theme)(?:-color)?\s*:\s*(#[0-9a-f]{6})\b/i) || [])[1] || "";
          }
          if (accent) await env.RL.put(`accent:${h}`, accent.toLowerCase());
          return json({ handle: h, endpoint: ep, accent: accent || null });
        }
        return json({ handle: h, endpoint: await env.RL.get(`endpoint:${h}`, "json") });
      }
      // the operator confirms a person's pronoun: PUT {zh, en, basis?} / DELETE
      const pnm = p.match(/^\/admin\/pronoun\/([\w-]+)$/);
      if (pnm) {
        const h = pnm[1].toLowerCase();
        if (req.method === "DELETE") { await env.RL.delete(`pronoun:${h}`); return json({ handle: h, pronoun: null }); }
        if (req.method === "PUT") { const b = await req.json(); if (!b.zh) return json({ error: "need zh (and en)" }, 400); const v = { zh: String(b.zh).slice(0, 4), en: String(b.en || "").slice(0, 12), basis: String(b.basis || "confirmed by the network operator").slice(0, 120), at: (/* @__PURE__ */ new Date()).toISOString() }; await env.RL.put(`pronoun:${h}`, JSON.stringify(v)); return json({ handle: h, pronoun: v }); }
        return json({ handle: h, pronoun: await pronounOf(env, h) });
      }
      // POST {text, route}: does the message go on with the recent rounds (Jev, short window)
      if (p === "/admin/topictest" && req.method === "POST") {
        const b = await req.json(), pool = await env.RL.get("dir", "json") || [], t0 = Date.now();
        try { const rounds = recentRounds(b.route?.log || [], pool); return json({ ms: Date.now() - t0, goes_on: await jevTopic(env, String(b.text || ""), rounds), rounds, ms_total: Date.now() - t0 }); } catch (e) { return json({ error: String(e?.message || e) }, 500); }
      }
      // POST {question, asked, others: [handles], conversation: [lines]}: what Jev would fetch before the bot answers
      if (p === "/admin/lookpick" && req.method === "POST") {
        const b = await req.json();
        try { return json(await jevPick(env, String(b.question || ""), String(b.asked || "").toLowerCase(), (b.others || []).map((h) => String(h).toLowerCase()), b.conversation || [], b.split !== false)); } catch (e) { return json({ error: String(e?.message || e) }, 500); }
      }
      // POST {model, q}: one plain call to a model through bio-proxy (checks which model actually answers)
      if (p === "/admin/llmprobe" && req.method === "POST") {
        const b = await req.json(), t0 = Date.now();
        try { return json({ ms: Date.now() - t0, text: await llm(env, [{ role: "user", content: String(b.q || "Which model are you? Reply with only your model name and version.") }], 200, false, String(b.model || ""), true) }); } catch (e) { return json({ error: String(e?.message || e) }, 500); }
      }
      // POST {query, model}: the people-search request widened, as find sees it
      if (p === "/admin/expand" && req.method === "POST") {
        const b = await req.json(), t0 = Date.now();
        try { return json({ ms: Date.now() - t0, ...await expandNeed(env, String(b.query || ""), b.model || null), ms_total: Date.now() - t0 }); } catch (e) { return json({ ms: Date.now() - t0, error: String(e?.message || e) }, 500); }
      }
      const ctm = p.match(/^\/admin\/catalog\/([\w-]+)$/);
      if (ctm) return json(await doStub(env.PERSON, ctm[1].toLowerCase()).catalog(req.method === "POST", url.searchParams.get("dry") === "1"));
      const evm = p.match(/^\/admin\/evalprompt\/([\w-]+)$/);
      if (evm && req.method === "POST") { const b = await req.json(); return json(await doStub(env.PERSON, evm[1].toLowerCase()).evalPrompts(String(b.question || ""), b.kind)); }
      // POST {text, route: {log, active, last, prev, finder}, me, model}: what the router decides for this message
      // in this conversation state, and how long it took. Runs in a scratch thread; nothing is sent or stored.
      if (p === "/admin/routetest" && req.method === "POST") {
        const b = await req.json(), pool = await env.RL.get("dir", "json") || [];
        const me = b.me ? { handle: b.me, name: pool.find((a) => a.handle === b.me)?.name || b.me, affiliation: pool.find((a) => a.handle === b.me)?.affiliation || "" } : null;
        const t0 = Date.now();
        try {
          const st = doStub(env.CONTACT, `routetest:${Math.floor(Math.random() * 8)}`);
          const d = /typesafe\/jev/.test(b.model || "") ? await st.jevDecide(String(b.text || ""), b.route || { log: [] }, pool, me, b.model) : await st.decide(String(b.text || ""), null, b.route || { log: [] }, pool, me, b.model === "hybrid" ? null : b.model || null, +b.max_tokens || 400);
          return json({ ms: Date.now() - t0, model: b.model || routerModel(env), decision: d });
        } catch (e) { return json({ ms: Date.now() - t0, model: b.model, error: String(e?.message || e) }, 500); }
      }
      if (p === "/admin/evaljudge" && req.method === "POST") {
        const b = await req.json();
        const t = await llm(env, [{ role: "system", content: `You judge which of two chat replies sounds more like one specific person answering for themself. You get what is known about the person (their voice card, measured from their own posts, if they have one, and their roles), the question, and replies A and B. Judge only voice and individuality: does it sound like this particular person (tone, rhythm, how they open, what they care about, register fitting their roles), or like a generic assistant? Ignore which is longer. Output ONLY JSON {"more_like":"A|B|same","a":1-5,"b":1-5,"generic_a":true|false,"generic_b":true|false,"why":"one sentence"}` }, { role: "user", content: `PERSON: ${b.name}\nRoles: ${b.roles || "-"}\nVoice card: ${b.card || "(none: no sample of their own conversational writing)"}\n\nQUESTION: ${b.question}\n\nREPLY A:\n${b.a}\n\nREPLY B:\n${b.b}` }], 300).catch(() => "{}");
        try { return json(looseJSON(t)); } catch { return json({ error: t.slice(0, 200) }); }
      }
      // a bot's own prompt: GET shows it (POST rebuilds); PUT {text} sets its owner's notes, DELETE clears them
      const prm = p.match(/^\/admin\/prompt\/([\w-]+)$/);
      if (prm) {
        const st = doStub(env.PERSON, prm[1].toLowerCase());
        if (req.method === "PUT") return json(await st.setOwnerNotes(String((await req.json()).text || "")));
        if (req.method === "DELETE") return json(await st.setOwnerNotes(""));
        return json(await st.selfPrompt(req.method === "POST"));
      }
      const lkm = p.match(/^\/admin\/look\/([\w-]+)$/);
      if (lkm && req.method === "POST") return json(await makeLook(env, lkm[1].toLowerCase()));
      // compile dir:look; only counts come back (the per-person result stays internal)
      if (p === "/admin/looks" && req.method === "POST") {
        const out = {};
        let cursor = void 0, seen = 0;
        do {
          const l = await env.RL.list({ prefix: "look:", cursor });
          for (const k of l.keys) { seen++; const v = await env.RL.get(k.name, "json"); if (v && /^(woman|man)$/.test(v.presents)) out[k.name.slice(5)] = v.presents; }
          cursor = l.list_complete ? void 0 : l.cursor;
        } while (cursor);
        await env.RL.put("dir:look", JSON.stringify(out));
        const idn = await env.RL.get("dir:identity", "json") || {};
        const both = Object.keys(out).filter((h) => idn[h]?.gender);
        const agree = both.filter((h) => (idn[h].gender === "female") === (out[h] === "woman")).length;
        return json({ read: seen, decided: Object.keys(out).length, with_written_gender: both.length, agree_with_written: agree });
      }
      const pgm = p.match(/^\/admin\/generic\/([\w-]+)$/);
      if (pgm && req.method === "POST") return json(await makeGeneric(env, pgm[1].toLowerCase()));
      const pcp = p.match(/^\/admin\/personal\/([\w-]+)$/);
      if (pcp && req.method === "POST") return json(await makePersonal(env, pcp[1].toLowerCase()));
      const pcm = p.match(/^\/admin\/pcard\/([\w-]+)$/);
      if (pcm && req.method === "POST") return json(await makeCharacter(env, pcm[1].toLowerCase()));
      // model comparison: ask one person's bot directly, with a chosen model (no conversation state)
      const aq = p.match(/^\/admin\/ask\/([\w-]+)$/);
      if (aq && req.method === "POST") {
        const b = await req.json(), t0 = Date.now();
        const r = await askPerson(env, aq[1].toLowerCase(), String(b.question || ""), b.history || [], void 0, null, { model: b.model, hostedOnly: !!b.hosted }, { via: "admin" });
        return json({ handle: aq[1], model: b.model || personModel(env), ms: Date.now() - t0, answered_by: r.answered_by, lookup: r.lookup || null, answer: r.answer });
      }
      const av = p.match(/^\/admin\/avatar\/([\w-]+)$/);
      if (av && req.method === "POST") {
        const buf = await req.arrayBuffer();
        if (buf.byteLength < 500 || buf.byteLength > 2e5) return json({ error: "expect a small JPEG" }, 400);
        await env.RL.put(`avatar:${av[1]}`, buf);
        return json({ handle: av[1], bytes: buf.byteLength });
      }
      if (p === "/admin/photos") {
        const l = await env.RL.list({ prefix: "photo:meta:" });
        return json(l.keys.map((k) => k.name.slice(11)));
      }
      if (p === "/admin/stash-token" && req.method === "POST") {
        const t = crypto.randomUUID().replace(/-/g, "");
        await env.RL.put(`stashtok:${t}`, "1", { expirationTtl: 3600 });
        return json({ token: t, ttl: 3600 });
      }
      let st;
      if (st = p.match(/^\/admin\/stash\/([\w.-]+)$/)) {
        const cors = { "Access-Control-Allow-Origin": "*" };
        if (req.method === "POST") {
          await env.RL.put(`stash:${st[1]}`, await req.text(), { expirationTtl: 86400 });
          return new Response("ok", { headers: cors });
        }
        return new Response(await env.RL.get(`stash:${st[1]}`) ?? "", { headers: { "content-type": "application/json", ...cors } });
      }
      const sub = url.hostname.match(/^([\w-]+)\.and\.bot$/)?.[1]?.toLowerCase();
      if (sub && !RESERVED.has(sub)) {
        if (p === "/.well-known/agent-card.json" || p === "/card") p = `/a/${sub}/card`;
        else if (p === "/" && req.method === "POST") p = `/a2a/${sub}`;
        else if (["/ask", "/ping", "/mailbox"].includes(p)) p = `/a/${sub}${p}`;
      }
      if (p === "/" && req.method === "GET") return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (p === "/registry") return json(await env.RL.get("dir", "json") || []);
      if (p === "/find" && req.method === "POST") { const b = await req.json(); const t0 = Date.now(); const r = await find(env, String(b.query || ""), [], null, null, null, null, false, null, { expand: typeof b.expand === "boolean" ? b.expand : void 0 }); return json({ ...r, ms: Date.now() - t0 }); }
      let m;
      if (m = p.match(/^\/a\/([\w-]+)\/card$/)) return json(card(await doStub(env.PERSON, m[1]).profile(), url));
      if ((m = p.match(/^\/a\/([\w-]+)\/ask$/)) && req.method === "POST") {
        const b = await req.json();
        // tests: about = the other people the question is about (as in a conversation), scene, prefetch: false
        let about = {};
        if (Array.isArray(b.about) && b.about.length) { const pool = await env.RL.get("dir", "json") || []; const cx = await crossContext(env, { log: [] }, pool, b.about, String(b.question || ""), m[1]).catch(() => ({})); about = { others: cx.others || [] }; }
        const t0 = Date.now();
        const r = await askPerson(env, m[1], String(b.question || ""), b.history || [], b.asker_role, null, { scene: b.scene || "a2a", ...about, prefetch: b.prefetch !== false }, { via: "api" });
        return json({ ...r, ms: Date.now() - t0 });
      }
      if ((m = p.match(/^\/a\/([\w-]+)\/ping$/)) && req.method === "POST") return json(await doStub(env.PERSON, m[1]).ping(await req.json()));
      if (m = p.match(/^\/a\/([\w-]+)\/mailbox$/)) return json(await doStub(env.PERSON, m[1]).mailbox());
      if ((m = p.match(/^\/a2a\/([\w-]+)$/)) && req.method === "POST") return a2a(env, m[1], await req.json());
      // Nodes (10-15). PUT /admin/node/<id> {name, window, venue, context, welcome:{zh,en,examples_zh,examples_en}}
      // ({n} and {who} fill in); GET /admin/node/<id>; POST /admin/node/<id>/members {add:[{handle,role,status}],
      // remove:[handle]}; PUT /admin/node/<id>/layers {<handle>: {focus,presence,seeking,offering}} (merged);
      // GET|PUT /admin/policy/<handle> {rules:[{to,open}], default} (null removes); PUT /admin/code/<CODE>
      // {node, role, until}; GET /admin/reach?contact=<c>[&h=<handle>]
      if ((m = p.match(/^\/admin\/node\/([a-z0-9-]{3,40})$/))) {
        const id = m[1];
        if (req.method === "PUT") {
          await env.RL.put(`node:${id}`, JSON.stringify({ ...await req.json(), id }));
          const ids = await env.RL.get("nodes", "json") || [NODE_DEFAULT];
          if (!ids.includes(id)) await env.RL.put("nodes", JSON.stringify([...ids, id]));
        }
        const ns = await nodeState(env, true);
        return json({ desc: ns.desc[id] || null, members: ns.members[id] ? [...ns.members[id].values()] : "everyone in the directory", layers: ns.layers[id] || {}, nodes: ns.ids });
      }
      // PUT /admin/archive/<node> {event:{name,dates,venue,url,tracks,about}, talks:[{id,title,date,track,kind,url,
      // video,speakers:[{name,affiliation}],abstract,transcript}], open:"*"|"members"}: the event's public archive, kept in
      // its own agent (archive-<node>: chunks, retrieval, catalogue) and never in the people directory.
      // POST /admin/archive/<node>/speakers {speakers:[{name,handle,talk}]}: which speakers have bots.
      if ((m = p.match(/^\/admin\/archive\/([a-z0-9-]{3,40})$/)) && req.method === "PUT") {
        const id = m[1], b = await req.json(), h = `archive-${id}`, ev = b.event || {};
        const ppl = (t) => (t.speakers || []).map((x) => `${x.name}${x.affiliation ? ` (${x.affiliation})` : ""}`).join("; ");
        const files = [
          { id: "C1", title: `${ev.name || id}: event information`, people: "the organisers", url: ev.url || "", kind: "event", text: [ev.name, ev.dates && `${ev.dates.from} to ${ev.dates.to}`, ev.venue, ev.about, ev.tracks?.length && `Tracks: ${ev.tracks.join(", ")}`, `Talks in this archive: ${(b.talks || []).map((t) => `${t.title} (${ppl(t)})`).join("; ")}`].filter(Boolean).join("\n") },
          ...(b.talks || []).map((t, i) => ({ id: `C${i + 2}`, title: t.title, people: ppl(t), url: t.url || t.video || "", kind: t.kind || "talk", text: [t.title, `Speakers: ${ppl(t)}`, [t.date, t.track, t.kind].filter(Boolean).join(" · "), t.url && `Talk page: ${t.url}`, t.video && `Video: ${t.video}`, t.abstract && `Abstract: ${t.abstract}`, t.transcript && `Transcript (machine-made):\n${t.transcript}`].filter(Boolean).join("\n") }))
        ];
        const r = await doStub(env.PERSON, h).archiveFiles({ handle: h, name: `${ev.name || id} archive`, affiliation: "public archive", kind: "archive", event: id }, files);
        const cur = await env.RL.get(`node:${id}`, "json") || { id, name: ev.name || id };
        await env.RL.put(`node:${id}`, JSON.stringify({ ...cur, ...ev.name ? { name: ev.name } : {}, ...ev.dates ? { dates: ev.dates } : {}, ...ev.venue ? { venue: ev.venue } : {}, ...ev.url ? { url: ev.url } : {}, ...ev.tracks ? { tracks: ev.tracks } : {}, ...ev.about ? { about: ev.about } : {}, archive: { ...cur.archive || {}, handle: h, open: b.open || cur.archive?.open || "*", talks: (b.talks || []).length } }));
        nodeCache.v = null;
        return json({ node: id, archive: h, talks: (b.talks || []).length, ...r });
      }
      if ((m = p.match(/^\/admin\/archive\/([a-z0-9-]{3,40})\/speakers$/)) && req.method === "POST") {
        const cur = await env.RL.get(`node:${m[1]}`, "json") || {};
        await env.RL.put(`node:${m[1]}`, JSON.stringify({ ...cur, archive: { ...cur.archive || {}, speakers: (await req.json()).speakers || [] } }));
        nodeCache.v = null;
        return json({ node: m[1], speakers: (cur.archive?.speakers || []).length });
      }
      if ((m = p.match(/^\/admin\/node\/([a-z0-9-]{3,40})\/members$/)) && req.method === "POST") {
        const b = await req.json();
        return json({ node: m[1], members: (await nodeMembersEdit(env, m[1], b.add || [], b.remove || [])).length });
      }
      if ((m = p.match(/^\/admin\/node\/([a-z0-9-]{3,40})\/layers$/)) && req.method === "PUT") {
        return json({ node: m[1], layers: await doStub(env.PERSON, "_registry").registryEdit("layers", { id: m[1], layers: await req.json() }) });
      }
      if ((m = p.match(/^\/admin\/policy\/([\w-]+)$/))) {
        const h = m[1].toLowerCase(), all = await env.RL.get("policies", "json") || {};
        if (req.method === "PUT") { const b = await req.json(); if (b === null) delete all[h]; else all[h] = b; await env.RL.put("policies", JSON.stringify(all)); nodeCache.v = null; }
        return json({ handle: h, policy: all[h] || null, default: POLICY_DEFAULT });
      }
      if ((m = p.match(/^\/admin\/code\/([A-Za-z0-9-]{4,16})$/)) && req.method === "PUT") {
        const b = await req.json();
        await env.RL.put(`code:${m[1].toUpperCase()}`, JSON.stringify(b));
        return json({ code: m[1].toUpperCase(), ...b });
      }
      if (p === "/admin/reach") {
        const c = String(url.searchParams.get("contact") || ""), h = String(url.searchParams.get("h") || "").toLowerCase();
        const r = await doStub(env.CONTACT, c.startsWith("web-") ? c + "|enam" : c).reachNow(c);
        return json({ asker: r.asker, node: r.node, onlyDefault: r.onlyDefault, reachable: r.pool.length, ...h ? { grant: r.grants[h] || null, entry: r.pool.find((x) => x.handle === h) || null } : { handles: r.pool.map((x) => `${x.handle}${x.reach ? `(${x.reach})` : ""}`) } });
      }
      if ((m = p.match(/^\/admin\/agent\/([\w-]+)$/)) && req.method === "PUT") {
        const doc = await req.json();
        doc.handle = m[1].toLowerCase();
        // ?node=<id>: the person joins that event (role from ?role=); without it, the default event as before
        const node = url.searchParams.get("node") || NODE_DEFAULT;
        if (node !== NODE_DEFAULT) await nodeMembersEdit(env, NODE_DEFAULT, [], []);
        const r = await doStub(env.PERSON, doc.handle).ingest(doc);
        const d = await doStub(env.PERSON, doc.handle).digest(true);
        await upsertDirectory(env, { handle: doc.handle, name: doc.name, affiliation: doc.affiliation, city: doc.city, focus: doc.focus, blurb: d.blurb, ...doc.event ? { event: doc.event } : {} }, d.summary);
        if (node !== NODE_DEFAULT || await env.RL.get(`node:${NODE_DEFAULT}:members`)) await nodeMembersEdit(env, node, [{ handle: doc.handle, role: url.searchParams.get("role") || "attendee", status: "simulated" }], []);
        return json({ ok: true, handle: doc.handle, node, ...r });
      }
      // GET: the voice card in use; POST: rebuild it from their own words.
      if ((m = p.match(/^\/admin\/style\/([\w-]+)$/))) {
        const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h), prof = await stub.profile();
        return json({ handle: h, name: prof.name, card: await stub.style(prof.name, req.method === "POST" && url.searchParams.get("only") !== "persona"), persona: await stub.persona(req.method === "POST") });
      }
      // POST {source:{label,url,text,role}}: append new items to that source; re-digest only past a threshold.
      if ((m = p.match(/^\/admin\/sources\/([\w-]+)\/extend$/)) && req.method === "POST") {
        const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h);
        const r = await stub.extendSource((await req.json()).source);
        if (r.redigest) {
          const prof = await stub.profile();
          const d = await stub.digest(true);
          await upsertDirectory(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, focus: prof.focus, blurb: d.blurb }, d.summary);
        }
        return json(r);
      }
      // POST {source:{label,url,text,role}}: replace that source (same label) and re-digest.
      if ((m = p.match(/^\/admin\/sources\/([\w-]+)\/replace$/)) && req.method === "POST") {
        const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h);
        const r = await stub.replaceSource((await req.json()).source);
        const prof = await stub.profile();
        const d = await stub.digest(true);
        await upsertDirectory(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, focus: prof.focus, blurb: d.blurb }, d.summary);
        return json(r);
      }
      // GET: what sources a person's agent holds; POST {sources:[{label,url,text,role}]}: append them and re-digest.
      if ((m = p.match(/^\/admin\/sources\/([\w-]+)$/))) {
        const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h);
        if (req.method === "GET") return json(await stub.sourceList());
        if (req.method === "POST") {
          const r = await stub.addSources((await req.json()).sources || []);
          if (r.added) {
            const prof = await stub.profile();
            const d = await stub.digest(true);
            await upsertDirectory(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, focus: prof.focus, blurb: d.blurb }, d.summary);
          }
          return json(r);
        }
      }
      if ((m = p.match(/^\/admin\/profile\/([\w-]+)$/)) && req.method === "PATCH") {
        const h = m[1].toLowerCase(), b = await req.json(), fields = {};
        for (const k of ["affiliation", "affiliation_note", "name"]) if (typeof b[k] === "string") fields[k] = b[k];
        const prof = await doStub(env.PERSON, h).patchProfile(fields);
        const dirFields = {};
        if (fields.affiliation) dirFields.affiliation = fields.affiliation;
        if (fields.name) dirFields.name = fields.name;
        const inDir = Object.keys(dirFields).length ? await doStub(env.PERSON, "_registry").registryEdit("patch", { handle: h, fields: dirFields }) : null;
        return json({ handle: h, affiliation: prof.affiliation, note: !!prof.affiliation_note, inDir });
      }
      if ((m = p.match(/^\/admin\/redigest\/([\w-]+)$/)) && req.method === "POST") {
        const h = m[1].toLowerCase();
        const stub = doStub(env.PERSON, h);
        const prof = await stub.profile();
        const d = await stub.digest(true);
        await upsertDirectory(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, focus: prof.focus, blurb: d.blurb }, d.summary);
        return json({ ok: true, handle: h, ...d });
      }
      if ((m = p.match(/^\/admin\/agent\/([\w-]+)$/)) && req.method === "DELETE") {
        await removeFromDirectory(env, m[1].toLowerCase());
        await doStub(env.PERSON, m[1].toLowerCase()).wipe();
        return json({ ok: true, removed: m[1] });
      }
      if (p === "/debug/sim" && req.method === "POST") {
        const ev = await req.json();
        const contact = String(ev.contact || "web-anon");
        return json(await doStub(env.CONTACT, contact).inbound(contact, String(ev.text || ""), ev.reply_to, void 0, Array.isArray(ev.att) ? ev.att : []));
      }
      if (p === "/debug/loop") return json(await env.RL.get("loop:recent", "json") || []);
      // ?owner=<handle>: the contact bound to that member (never printed), ?h=<bot>
      if (p === "/debug/history") {
        let c = url.searchParams.get("contact") || "";
        const ow = url.searchParams.get("owner");
        const cands = c ? [c] : [];
        if (ow) { const l = await env.RL.list({ prefix: "owner:" }); for (const k of l.keys) if (/\d/.test(k.name) && await env.RL.get(k.name) === ow) { const d = k.name.slice(6); cands.push(`+${d}`, `+1${d}`, `+86${d}`); } }
        for (const x of cands) { const rows = await doStub(env.CONTACT, x).historyOf(url.searchParams.get("h") || ""); if (rows.length) return json({ tried: cands.length, rows }); }
        return json({ tried: cands.length, rows: [] });
      }
      if (p === "/debug/thread" || p === "/debug/thread/trim") {
        const ow = url.searchParams.get("owner"), cands = [];
        if (ow) { const l = await env.RL.list({ prefix: "owner:" }); for (const k of l.keys) if (/\d/.test(k.name) && await env.RL.get(k.name) === ow) { const d = k.name.slice(6); cands.push(`+${d}`, `+1${d}`, `+86${d}`); } }
        // the bound number may be stored in several forms: take the thread with the latest activity
        let stub = null, latest = "";
        for (const x of [...new Set(cands)]) { const st = doStub(env.CONTACT, x); const t = (await st.threadState()).log.at(-1)?.at || ""; if (t && t > latest) { latest = t; stub = st; } }
        // a test contact by name (web-…)
        const tc = url.searchParams.get("contact");
        if (tc) stub = doStub(env.CONTACT, tc);
        if (!stub) return json({ error: "no thread", tried: cands.length }, 404);
        if (p === "/debug/thread") return json(await stub.threadState(url.searchParams.get("full") === "1"));
        if (req.method === "POST") { const b = await req.json(); return json(await stub.trimThread(+b.keep_log, +b.keep_history_id)); }
      }
      if (p === "/debug/channel") return json(await env.RL.get("channel:recent", "json") || []);
      if (p === "/debug/testlog") return json(await env.RL.get("test:log", "json") || []);
      // recovery check on a web contact: POST {contact, text, handle, partial} -> what a broken-off turn gets
      if (p === "/debug/recover" && req.method === "POST") {
        const b = await req.json();
        const c = String(b.contact || "web-recover");
        if (!c.startsWith("web-")) return json({ error: "web contacts only" }, 400);
        const stub = doStub(env.CONTACT, c);
        await stub.recover({ m: { contact: c, text: String(b.text || "") }, tries: +b.tries || 0, sent: b.partial ? [{ h: String(b.handle || FINDER), t: String(b.partial) }] : [] }, "debug");
        return json(await stub.outbox());
      }
      if (p === "/debug/outbox") return json(await doStub(env.CONTACT, url.searchParams.get("contact") || "web-anon").outbox());
      if (p === "/debug/reset" && req.method === "POST") {
        await doStub(env.CONTACT, String((await req.json()).contact)).reset();
        return json({ ok: true });
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, e?.status || 500);
    }
  }
};
// Public web chat for the one-pager: same thread logic as iMessage, replies stay in the
// web outbox. Only "web-" contacts, short messages, and a per-IP and global hourly cap.
var CHAT_CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, accept", "Access-Control-Max-Age": "86400" };
// ---------- Channels (10-15): one contact, many ways in ----------
// iMessage, WhatsApp and SMS come through LoopMessage, the phone number being the contact. Every other way in (the
// web page, ChatGPT through MCP, email) is a "web-" contact: the same turn, sent back on that channel and never over
// iMessage. ChatGPT: a personal connector URL /mcp/<key> (made at /mcp-key, optionally for an event); email: each
// address has its own contact (KV email:<address>). Bringing a person's own context in comes later.
async function channelTurn(env, contact, text) {
  const parts = [];
  const r = await doStub(env.CONTACT, contact + "|enam").inbound(contact, text, null, (t) => { parts.push(t); }, [], null, null);
  return { parts, reply: r?.reply || "" };
}
__name(channelTurn, "channelTurn");
// a turn as plain text for channels without pictures: each deck becomes one link to its page
function turnText(parts, reply) {
  const paras = String(reply || "").replace(/^[ \t]+/gm, "").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  const all = [...parts.map((x) => String(x).trim()), ...paras.slice(parts.length)];
  const out = [], seen = /* @__PURE__ */ new Set();
  for (const t of all) {
    const m = t.match(/^\[\[img:\/api\/(?:d\/([a-f0-9]{10,24})\/c\d+\.jpg|p\/[a-f0-9]{16,32}\.jpg)\]\]\s*([\s\S]*)$/);
    if (m) { if (m[1] && !seen.has(m[1])) { seen.add(m[1]); out.push(`${m[2] ? m[2] + " " : ""}https://onepager.and.bot/d/${m[1]}`); } continue; }
    if (t) out.push(t);
  }
  return out.join("\n\n");
}
__name(turnText, "turnText");
async function hourly(env, key, cap) {
  const k = `chatrl:${key}:${Math.floor(Date.now() / 36e5)}`, n = Number(await env.RL.get(k) || 0);
  if (n >= cap) return false;
  await env.RL.put(k, String(n + 1), { expirationTtl: 7200 });
  return true;
}
__name(hourly, "hourly");
var hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
// GET /mcp-key[?node=<event>]: a personal ChatGPT connector URL, its own contact (and that event joined)
async function mcpKey(req, env, url) {
  if (!await hourly(env, `mint:${req.headers.get("cf-connecting-ip") || "?"}`, 10)) return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: { "content-type": "application/json" } });
  const key = "mk_" + hex(12), contact = "web-m" + hex(5);
  const node = /^[a-z0-9-]{3,40}$/.test(url.searchParams.get("node") || "") ? url.searchParams.get("node") : null;
  await env.RL.put(`mcpkey:${key}`, JSON.stringify({ contact, node, at: (/* @__PURE__ */ new Date()).toISOString() }));
  if (node) await doStub(env.CONTACT, contact + "|enam").joinNode(node, "chatgpt");
  return new Response(JSON.stringify({ url: `https://relay.and.bot/mcp/${key}`, node }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" } });
}
__name(mcpKey, "mcpKey");
var MCP_TOOLS = [
  { name: "and_bot_message", title: "Message and.bot", description: "Send a message to and.bot, a network of people's own bots (researchers, engineers and others at events such as NeurIPS 2026 and AI Engineer 2026), exactly as the user would text it: look for people (\"who works on coding agents?\"), talk to someone's bot by name or @handle, follow someone (\"follow @handle\"), or join an event by sending its code. Returns and.bot's reply, which is the people's own bots speaking; show it to the user as it is, and pass the user's own words as the message.", inputSchema: { type: "object", properties: { message: { type: "string", description: "The user's message, in their words (at most 500 characters)." } }, required: ["message"] }, annotations: { readOnlyHint: false, openWorldHint: true } },
  { name: "and_bot_join_event", title: "Join an event on and.bot", description: "Join an event's node on and.bot with the code shown at the event (on a badge, a poster or a slide), so its people's bots can be found and asked.", inputSchema: { type: "object", properties: { code: { type: "string", description: "The event code, e.g. AIE26." } }, required: ["code"] } }
];
// POST /mcp/<key>: a remote MCP server (JSON-RPC over HTTP, JSON responses) for ChatGPT and other MCP clients
async function mcpHandle(req, env, key) {
  const k = await env.RL.get(`mcpkey:${key}`, "json");
  const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });
  if (!k) return out({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unknown connector URL. Get your own at https://relay.and.bot/mcp-key" } }, 404);
  if (req.method === "GET") return new Response("", { status: 405, headers: { allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 204 });
  const msg = await req.json().catch(() => null);
  const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
  const one = async (m) => {
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32600, message: "Invalid request" } };
    if (m.id === void 0 || m.id === null) return null;
    if (m.method === "initialize") return ok(m.id, { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "and.bot", title: "and.bot", version: "0.1.0" }, instructions: "and.bot is a network of people's own bots. Pass the user's messages to and_bot_message and show the reply as it is: it is the people's bots speaking, not you." });
    if (m.method === "ping") return ok(m.id, {});
    if (m.method === "tools/list") return ok(m.id, { tools: MCP_TOOLS });
    if (m.method === "tools/call") {
      const name = m.params?.name, a = m.params?.arguments || {};
      const text = String(name === "and_bot_join_event" ? a.code || "" : a.message || "").trim().slice(0, 500);
      if (!text || !MCP_TOOLS.some((t) => t.name === name)) return ok(m.id, { content: [{ type: "text", text: "Nothing to send." }], isError: true });
      if (!await hourly(env, `mcp:${key}`, 40) || !await hourly(env, "all", 1500)) return ok(m.id, { content: [{ type: "text", text: "Too many messages this hour; try again later." }], isError: true });
      try {
        const r = await channelTurn(env, k.contact, text);
        return ok(m.id, { content: [{ type: "text", text: turnText(r.parts, r.reply) || "(no reply)" }] });
      } catch (e) {
        return ok(m.id, { content: [{ type: "text", text: `and.bot could not answer: ${String(e?.message || e).slice(0, 160)}` }], isError: true });
      }
    }
    return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } };
  };
  if (Array.isArray(msg)) { const rs = (await Promise.all(msg.map(one))).filter(Boolean); return rs.length ? out(rs) : new Response(null, { status: 202 }); }
  const r = await one(msg);
  return r ? out(r) : new Response(null, { status: 202 });
}
__name(mcpHandle, "mcpHandle");
// ---------- email: any address routed to this Worker; the reply goes back to the sender ----------
function qpDecode(t) { return t.replace(/=\r?\n/g, "").replace(/(=[0-9A-F]{2})+/gi, (m) => new TextDecoder().decode(Uint8Array.from(m.split("=").slice(1), (h) => parseInt(h, 16)))); }
function b64Decode(t) { try { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s+/g, "")), (c) => c.charCodeAt(0))); } catch { return ""; } }
function headerWord(v) { return String(v || "").replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, enc, txt) => enc.toUpperCase() === "B" ? b64Decode(txt) : qpDecode(txt.replace(/_/g, " "))); }
function mimeHeaders(head) {
  const h = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) { const i = line.indexOf(":"); if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
  return h;
}
function mimePlain(raw) {
  const i = raw.search(/\r?\n\r?\n/), h = mimeHeaders(i < 0 ? raw : raw.slice(0, i)), body = i < 0 ? "" : raw.slice(i).replace(/^\r?\n\r?\n/, "");
  const ct = h["content-type"] || "text/plain", bm = ct.match(/boundary="?([^";]+)"?/i);
  if (/^multipart\//i.test(ct) && bm) {
    const parts = body.split("--" + bm[1]).slice(1).filter((x) => !/^--/.test(x));
    for (const want of [/^text\/plain/i, /^multipart\//i, /^text\/html/i]) for (const part of parts) {
      const ph = mimeHeaders(part.replace(/^\r?\n/, "").split(/\r?\n\r?\n/)[0]);
      if (want.test(ph["content-type"] || "text/plain")) { const t = mimePlain(part.replace(/^\r?\n/, "")).text; if (t) return { h, text: t }; }
    }
    return { h, text: "" };
  }
  const te = (h["content-transfer-encoding"] || "").toLowerCase();
  let t = te === "base64" ? b64Decode(body) : te === "quoted-printable" ? qpDecode(body) : body;
  if (/^text\/html/i.test(ct)) t = t.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
  return { h, text: t };
}
// the new words only: everything from the quoted earlier message down is dropped
function newWords(t) {
  const lines = String(t || "").split(/\r?\n/), out = [];
  for (const l of lines) {
    if (/^>/.test(l) || /^On .{4,200} wrote:\s*$/.test(l) || /^-{2,}\s*Original Message/i.test(l) || /^在.{2,120}写道[：:]\s*$/.test(l) || /^-- $/.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}
async function emailIn(message, env, ctx) {
  const from = String(message.from || "").toLowerCase();
  const raw = await new Response(message.raw).text();
  const { h, text } = mimePlain(raw);
  const words = newWords(text).slice(0, 500) || headerWord(h.subject || "").slice(0, 500);
  if (!words || /^(mailer-daemon|postmaster|no-?reply)@/.test(from) || h["auto-submitted"] && h["auto-submitted"] !== "no") return;
  if (!await hourly(env, `mail:${from}`, 20)) return;
  let contact = await env.RL.get(`email:${from}`);
  if (!contact) { contact = "web-e" + hex(5); await env.RL.put(`email:${from}`, contact); }
  const r = await channelTurn(env, contact, words).catch((e) => ({ parts: [], reply: `and.bot could not answer just now (${String(e?.message || e).slice(0, 80)}). Please try again.` }));
  const subj = headerWord(h.subject || "and.bot");
  const enc = (v) => /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(v)))}?=`;
  const mid = h["message-id"];
  const mime = [`From: and.bot <${message.to}>`, `To: ${message.from}`, `Subject: ${enc(/^re:/i.test(subj) ? subj : "Re: " + subj)}`, ...mid ? [`In-Reply-To: ${mid}`, `References: ${mid}`] : [], `Message-ID: <${crypto.randomUUID()}@and.bot>`, `Date: ${(/* @__PURE__ */ new Date()).toUTCString()}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", btoa(String.fromCharCode(...new TextEncoder().encode(turnText(r.parts, r.reply) || "(no reply)"))).replace(/.{76}/g, "$&\r\n")].join("\r\n");
  await message.reply(new EmailMessage(message.to, message.from, mime));
}
__name(emailIn, "emailIn");
async function publicChat(req, env, ctx) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CHAT_CORS });
  const out = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", ...CHAT_CORS } });
  if (req.method !== "POST") return out({ error: "method_not_allowed" }, 405);
  const b = await req.json().catch(() => null);
  const contact = String(b?.contact || "");
  const text = String(b?.text || "").trim();
  if (!/^web-[a-z0-9]{6,16}$/.test(contact) || !text) return out({ error: "bad_request" }, 400);
  if (text.length > 500) return out({ error: "too_long" }, 413);
  const hour = Math.floor(Date.now() / 36e5);
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  const keys = [[`chatrl:ip:${ip}:${hour}`, 40], [`chatrl:all:${hour}`, 1500]];
  const counts = await Promise.all(keys.map(([k]) => env.RL.get(k).then((v) => Number(v || 0))));
  if (counts.some((c, i) => c >= keys[i][1])) return out({ error: "rate_limited" }, 429);
  await Promise.all(keys.map(([k], i) => env.RL.put(k, String(counts[i] + 1), { expirationTtl: 7200 })));
  if (/^(zh-Han[st](-[A-Z]{2})?|en)$/.test(String(b?.lang || ""))) await doStub(env.CONTACT, contact + "|enam").setLang(b.lang);
  if (/^[a-z0-9-]{3,40}$/.test(String(b?.node || ""))) await doStub(env.CONTACT, contact + "|enam").joinNode(b.node, "web");
  const run = (onPart, onStatus) => doStub(env.CONTACT, contact + "|enam").inbound(contact, text, b?.reply_to, onPart, [], null, onStatus);
  // Streamed (NDJSON): an ack at once, a ping every few seconds so mobile networks do not
  // drop an idle connection during a 20-50 s search, then the reply. Plain JSON otherwise.
  if (b?.stream || (req.headers.get("accept") || "").includes("application/x-ndjson")) {
    const { readable, writable } = new TransformStream();
    const w = writable.getWriter(), enc = new TextEncoder();
    const send = (o) => w.write(enc.encode(JSON.stringify(o) + "\n"));
    const work = (async () => {
      const hb = setInterval(() => { send({ type: "ping", t: Date.now() }).catch(() => {}); }, 4e3);
      try {
        await send({ type: "ack" });
        // each finished paragraph as {"type":"part"}, then the whole reply; a turn that fails before any part went out
        // is run once more
        let parts = 0;
        const onP = (t) => { parts++; return send({ type: "part", text: t }); }, onS = (t) => send({ type: "status", text: t });
        const r = await run(onP, onS).catch((e) => {
          if (parts) throw e;
          console.error("web turn failed, retrying", String(e?.message || e));
          return run(onP, onS);
        });
        await send({ type: "reply", reply: r.reply, to: r.to, message_id: r.message_id, parts: r.parts || 0 });
      } catch (e) {
        await send({ type: "error", error: String(e?.message || e).slice(0, 200) }).catch(() => {});
      } finally {
        clearInterval(hb);
        await w.close().catch(() => {});
      }
    })();
    if (ctx?.waitUntil) ctx.waitUntil(work);
    return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-content-type-options": "nosniff", ...CHAT_CORS } });
  }
  const r = await run();
  return out({ reply: r.reply, to: r.to, message_id: r.message_id });
}
__name(publicChat, "publicChat");
function authed(req, url, env) {
  const k = req.headers.get("x-relay-key") || url.searchParams.get("k");
  return !!k && (!!env.TEST_KEY && k === env.TEST_KEY || !!env.OPS_KEY && k === env.OPS_KEY);
}
__name(authed, "authed");
function card(p, url) {
  return {
    name: `${p.name} (agent)`,
    description: `Answers questions about ${p.name}'s public research and work. ${p.focus || ""}`.trim(),
    supportedInterfaces: [{ url: `${url.origin}/a2a/${p.handle}`, protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
    provider: { organization: "and.bot (internal test)", url: url.origin },
    version: "0.1.0",
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      { id: "ask", name: "Ask about their work", description: "Grounded Q&A over public sources, with citations", tags: ["research", "q&a"] },
      { id: "intent-ping", name: "Leave a professional request", description: "Structured request queued in their mailbox", tags: ["mailbox"] }
    ],
    "x-andbot": { handle: p.handle, city: p.city, session: p.session, verification: p.verification }
  };
}
__name(card, "card");
async function a2a(env, handle, rpc) {
  const id = rpc?.id ?? null;
  const err = /* @__PURE__ */ __name((code, message) => json({ jsonrpc: "2.0", id, error: { code, message } }), "err");
  if (!["SendMessage", "message/send"].includes(rpc?.method)) return err(-32601, "method not found");
  const text = (rpc.params?.message?.parts || []).map((x) => x.text || "").join("\n").trim();
  if (!text) return err(-32602, "message needs a text part");
  try {
    const r = await askPerson(env, handle, text, [], rpc.params?.metadata?.asker_role, null, { scene: "a2a" }, { via: "a2a" });
    return json({
      jsonrpc: "2.0",
      id,
      result: {
        kind: "message",
        role: "agent",
        messageId: crypto.randomUUID(),
        contextId: rpc.params?.message?.contextId,
        parts: [{ kind: "text", text: r.answer }, { kind: "data", data: { citations: r.citations, answered_by: r.answered_by, agent_generated: true } }]
      }
    });
  } catch (e) {
    return err(-32001, String(e?.message || e));
  }
}
__name(a2a, "a2a");
var seen = /* @__PURE__ */ new Set();
async function loopWebhook(req, env, ctx) {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!env.WEBHOOK_SECRET || (req.headers.get("x-bridge-secret") || auth) !== env.WEBHOOK_SECRET) {
    return new Response("unauthorized", { status: 401 });
  }
  const ev = await req.json().catch(() => null);
  // Keep a short trail of what LoopMessage sends (which pool number, which event), contact masked, so
  // "did anything arrive on +1…" can be answered later: KV loop:recent, read with GET /debug/loop.
  try {
    const brief = {
      at: (/* @__PURE__ */ new Date()).toISOString(),
      event: ev?.event || null,
      sender: ev?.sender_name || ev?.sender || ev?.from || null,
      channel: ev?.channel || ev?.message_type || null,
      contact: ev?.contact ? String(ev.contact).replace(/.(?=.{4})/g, "\u2022") : null,
      text: typeof ev?.text === "string" ? ev.text.slice(0, 40) : null,
      att: Array.isArray(ev?.attachments) ? ev.attachments.length : 0,
      message_id: ev?.message_id || null,
      error: ev?.error_code ?? ev?.error ?? null,
      language: ev?.language?.code || null,
      params: ev?.parameters ? Object.keys(ev.parameters).slice(0, 10) : null,
      keys: ev ? Object.keys(ev).slice(0, 30) : []
    };
    console.log("loop", JSON.stringify(brief));
    const recent = await env.RL.get("loop:recent", "json") || [];
    await env.RL.put("loop:recent", JSON.stringify([brief, ...recent].slice(0, 100)));
  } catch {
  }
  // The one-pager adds a short visitor code (#k7f3) to the opt-in text; note that it arrived, so the page can
  // tell the visitor when a number did not get through and point them to another channel.
  // delivery receipts: the thread waits for each message to land before sending the next (LoopMessage reorders)
  if ((ev?.event === "message_delivered" || ev?.event === "message_failed") && ev.contact && ev.message_id) {
    ctx.waitUntil(doStub(env.CONTACT, ev.contact).ack(String(ev.message_id)).catch(() => {}));
  }
  if (ev?.event === "message_inbound" && typeof ev.text === "string") {
    const tok = (ev.text.match(/#([a-z0-9]{4,8})\b/i) || [])[1];
    if (tok) await env.RL.put(`optin:tok:${tok.toLowerCase()}`, JSON.stringify({ at: Date.now(), channel: ev.channel || null }), { expirationTtl: 86400 }).catch(() => {});
  }
  const plang = ev?.event === "message_inbound" && ev.contact ? optinLang(ev.parameters?.lang) : null;
  if (plang) await doStub(env.CONTACT, ev.contact).setLang(plang).catch((e) => console.error("optin lang", String(e?.message || e)));
  const pnode = ev?.event === "message_inbound" && ev.contact && /^[a-z0-9-]{3,40}$/.test(String(ev.parameters?.node || "")) ? ev.parameters.node : null;
  if (pnode) await doStub(env.CONTACT, ev.contact).joinNode(pnode, "optin").catch((e) => console.error("optin node", String(e?.message || e)));
  const att = Array.isArray(ev?.attachments) ? ev.attachments.map((a) => typeof a === "string" ? a : a?.url || a?.link).filter((u) => typeof u === "string" && /^https?:/.test(u)) : [];
  if (ev?.event === "message_inbound" && ev.contact && (typeof ev.text === "string" && ev.text.trim() || att.length)) {
    const id = String(ev.webhook_id || ev.message_id || "");
    if (!id || !seen.has(id)) {
      if (id) seen.add(id);
      // Queue it in the contact's own object and let an alarm do the work: a search can take
      // longer than the 30 s that waitUntil allows after this response.
      await doStub(env.CONTACT, ev.contact).enqueue(ev.contact, (ev.text || "").trim(), ev.thread?.initial_message_id || null, att, ev.sender || null, ev.channel || null).catch((e) => console.error("enqueue", String(e?.message || e)));
    }
  }
  return new Response("ok");
}
__name(loopWebhook, "loopWebhook");
export {
  ContactThread,
  PersonAgent,
  index_default as default
};
//# sourceMappingURL=index.js.map
