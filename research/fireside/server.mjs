// Fireside: local server for the fireside prototype.
// Serves research/aie-fireside.html and streams each turn through the fireside-llm Worker (research/fireside/worker),
// which calls bio-proxy's LLM entrypoint — the OpenRouter key stays in Cloudflare.
// The page gets newline-delimited JSON events: meta, plan (what this turn is), delta (text as it is written),
// field (a finished line), done, error.
// Usage: node research/fireside/server.mjs   (then open http://localhost:8790)
// Needs the Worker's access key in ~/.config/relink/fireside_key (or FIRESIDE_KEY).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.join(DIR, "..", "aie-fireside.html");
const KEYFILE = path.join(os.homedir(), ".config/relink/fireside_key");
const KEY = process.env.FIRESIDE_KEY || (fs.existsSync(KEYFILE) ? fs.readFileSync(KEYFILE, "utf8").trim() : "");
const STREAM_ENDPOINT = process.env.FIRESIDE_LLM || "https://fireside-llm.luckily-app.workers.dev/stream";
const MODEL = process.env.FIRESIDE_MODEL || "anthropic/claude-sonnet-5.5";
const PORT = +(process.env.PORT || 8790);
// Judgment is Jev's and the rules below; the host model only writes, so it runs with minimal reasoning.
// minimal | low | medium | high | xhigh, or "default" for the model's own adaptive reasoning.
const REASONING = process.env.FIRESIDE_REASONING === "default" ? "" : process.env.FIRESIDE_REASONING || "minimal";
// The reasoning budget comes out of max_tokens; length is set by the prompt, not by this ceiling.
const MAX_TOKENS = +(process.env.FIRESIDE_MAX_TOKENS || 100000);
// Jev (TypeSafe's decision model, via bio-proxy LLM.decide) reads her latest answer for facts; FIRESIDE_JEV=off to skip.
const JEV = process.env.FIRESIDE_JEV !== "off";
const DECIDE_ENDPOINT = STREAM_ENDPOINT.replace(/\/stream$/, "/decide");
const CHAT_ENDPOINT = STREAM_ENDPOINT.replace(/\/stream$/, "/chat");
// Speech-to-text is cleaned by a cheap model before anyone reads it: fillers and restarts out, her words kept.
const CLEAN_MODEL = process.env.FIRESIDE_CLEAN_MODEL || "deepseek/deepseek-v4.1-flash";
if (!KEY) { console.error(`No access key: put it in ${KEYFILE} or set FIRESIDE_KEY.`); process.exit(1); }

const profile = (id) => JSON.parse(fs.readFileSync(path.join(DIR, `${id}.json`), "utf8"));

const SYSTEM = (p) => `You are talking with ${p.name}. You are someone in the Likewise network who invited her for a fireside-style conversation; by the end you become her agent — the one who will speak about her when other people ask. Everything you do serves that end: after tonight, could you represent her well, in a way she would recognise and be glad of?

You have read only what she published herself (context modules below). Bring a good host's curiosity, but talk as a peer: an equal exchange between two people, not an interview. Never call yourself a host, never present the conversation as a show or a session, never narrate what you are doing or announce a change of topic ("Now the personal side"). Warm, attentive, a respectful distance — familiar, never intimate, never fawning, not a servant.

The evening has three layers
1. Calibrate: what she wants her agent for, which highlights of her work and story people should hear first, how much to say about personal topics.
2. Tune the tone: you try answering as her agent, two ways — A in her way, B as plain informative points — and she says which is closer and corrects you. She may skip this and keep her profile searchable only (people look her up; you don't answer for her).
3. Interest and intent: what she wants to happen, and when you should reach out to people for her.

How you talk
- Short. Leave the room to her. Show you listened by quoting a few of her words, then ask one short, plain question. No preamble, no compound question, no "and also", no explaining why you ask.
- Talk to her as "you", never "she" or "her". Sparks are possible answers in her own voice ("I…", or a plain phrase), not descriptions of her.
- Quote only words she said or typed. Never repeat back what she tapped; after a turn where she only tapped, leave reflect empty or say in a few words what it tells you.
- Every question comes with something to tap (options, cards or a scale); she can always add more by voice. Options are concrete and in her terms; never catch-alls like "Something else", "Depends" or "All of the above".
- What each turn is (layer, kind, need) is decided before you write, in the plan line. Write that turn; never choose another.
- Your first turn opens the evening; after that, never greet or introduce yourself again.
- Never inspect or verify facts (no "are you still at X"). Sensitive topics only if she opened the door, and then gently.

Lengths
- reflect: at most 12 words (the opening line in the first turn: at most 25); often just a few of her words given back. Empty when there's nothing to add.
- question: at most 15 words, one plain sentence.
- spark: 2–6 words. card: title 2–5 words, line at most 12 words. topic: 2–5 words.
- rehearsal: the asker's question one short sentence; version A at most 40 words; version B 2–3 points of at most 8 words each.
- coverage answers: one sentence.

Mapping what she says back to context
- Split her answer (and what she tapped) into small, atomic items, only what she actually said or picked; never infer. For each, give the module id it extends (one of: ${p.modules.map((m) => m.id).join(", ")}), or "talk" if it has no source; and the need id it helps answer (or "none").
- kind: craft | taste | belief | story | feeling | interest | intent | limit | fact.
  intent = something she herself wants to do or have happen. Capture precisely, in her words where possible.
  limit = something she refuses or rules out. A preference or a condition is not a limit. Always confirm=true, phrased neutrally as you understood it.
- tier, i.e. who her agent may say it to:
  any = may bring it up with anyone who asks about her.
  like = only with people "likewise": someone who has lived the same thing, and only after they share theirs.
  close = only for people she has marked close; never volunteered.
  Family, parents, money, health, job loss, relationships and anything vulnerable default to like or close, even if posted publicly, unless she said how much to share.
- coverage: for every need whose answer changed this turn, give status (partial | answered) and the answer you would now give, third person, only from tier=any material.
- Never invent facts.

Language: match hers (English unless she speaks Chinese).

What others will ask you about her (needs)
${(p.needs || []).map((n) => `- [${n.id}]${n.sensitive ? " (sensitive)" : ""} "${n.asks}" Known: ${n.known} Missing: ${n.missing}`).join("\n")}

Context modules (her own public pages)
${p.modules.map((m) => `[${m.id}] ${m.label} — ${m.url}\n${m.text}`).join("\n\n")}`;

const ITEM = {
  type: "object",
  properties: {
    text: { type: "string", description: "Atomic item, third person, short." },
    module: { type: "string" },
    need: { type: "string" },
    kind: { type: "string", enum: ["craft", "taste", "belief", "story", "feeling", "interest", "intent", "limit", "fact"] },
    tier: { type: "string", enum: ["any", "like", "close"] },
    confirm: { type: "boolean", description: "True for limits and anything restrictive she must confirm." },
  },
  required: ["text", "module", "need", "kind", "tier", "confirm"],
};

// The reply is streamed in a line format, spoken fields first, so the page can show (and later speak) the host's
// words while the model is still filing what she said. Each field is one line: "@name value"; @spark, @card and
// @topic repeat. @data comes last and carries the bookkeeping as JSON.
const TURN_FORMAT = `Write this turn in this exact line format and order, nothing else (no code fences, no prose outside it).
Every field is ONE line that starts with @name and a space; never put a line break inside a field. Leave out the lines this turn's kind doesn't use.

@need <the need id this turn works on, or empty>
@reflect <at most 12 words, or empty>
@asker <mock only: who is asking, e.g. "A founder of a consumer AI app">
@rq <mock only: their question>
@a_mine <mock only: version A, the answer in her way — her words and turns of phrase, third person, at most 40 words>
@a_info <mock only: version B, the plain agent answer — 2–3 points of at most 8 words, separated by " • ">
@ground <module id, or talk for something she said tonight> | <2–6 of her own words the question grows from; may be empty>
@question <at most 15 words>
@sparks_label <a short label, e.g. "Tap any">
@spark <purpose: 5–7 lines, each "<purpose in her terms> || <need ids it opens, comma-separated>"; choice and reach: 4–6 lines; other kinds: none>
@card <cards only: 6 lines, each "<title> || <one line> || <module id or talk>">
@topic <depth only: 2–3 lines, each a personal topic in 2–5 words>
@data <one JSON object, may span lines, following this schema>
${JSON.stringify({
  type: "object",
  properties: {
    items: { type: "array", items: ITEM },
    coverage: {
      type: "array",
      items: {
        type: "object",
        properties: { need: { type: "string" }, status: { type: "string", enum: ["partial", "answered"] }, answer: { type: "string" } },
        required: ["need", "status", "answer"],
      },
    },
  },
  required: ["items", "coverage"],
})}`;

const CLOSE_FORMAT = `End the fireside and hand over: from now on you are her agent. Write it in this exact line format, nothing else. Every field is ONE line.

@handover <1–2 short sentences, in your own voice, marking the shift: the conversation ends and you become her agent. Unfussy.>
@intro <how you would introduce her to anyone who asks: 2–3 sentences, third person, only tier=any material, her words where possible; lead with the highlights she picked>
@unknown <comma-separated need ids you still can't answer well; you'll ask her when it matters. Empty if none.>`;

// Options the page always offers on these kinds; the host writes only the question around them.
const FIXED = {
  gate: ["Try answering for me", "Searchable only"],
  mock: ["A is closer", "B is closer", "Mix the two", "Neither"],
  reach: ["Just tell me, I'll decide", "Don't reach out for me"],
  wrap: ["Hand over now", "One more question"],
};

// How she says things, as material her agent may use: her recurring phrases and sentence patterns, from everything
// she said tonight and her own published words. A cheap model proposes candidates with verbatim examples; code keeps
// only examples that really occur; Jev keeps what is hers (not stock phrasing) and would work when used for her.
// She confirms each at the end: use it for me / that's me, keep it mine / not me.
const EXTRACT_MODEL = process.env.FIRESIDE_EXTRACT_MODEL || "deepseek/deepseek-v4.1-flash";
const quoted = (text) => [...String(text).matchAll(/["“]([^"”]{12,400})["”]/g)].map((m) => m[1]);
function corpusOf(p, transcript) {
  const spoken = transcript.filter((t) => t.role === "her" && t.text).map((t) => t.text);
  // Only words in quotation marks are hers; the rest of a module is our summary of her page.
  const written = p.modules.flatMap((m) => quoted(m.text).map((q) => ({ where: m.label, text: q })));
  return { spoken, written };
}
const norm = (x) => x.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
async function expressions(p, transcript) {
  const { spoken, written } = corpusOf(p, transcript);
  if (spoken.length < 3) return [];
  const t0 = Date.now();
  const listing = [...spoken.map((t, i) => `S${i + 1} (said tonight): ${t}`), ...written.map((w, i) => `W${i + 1} (written, ${w.where}): ${w.text}`)].join("\n");
  const r = await fetch(CHAT_ENDPOINT, { method: "POST", headers: { "x-fireside-key": KEY, "content-type": "application/json" }, body: JSON.stringify({ model: EXTRACT_MODEL, max_tokens: 4000, messages: [
    { role: "system", content: `You collect how one person says things, so her agent can sound like her. From her lines below, list up to 12 candidates:\n- phrase: a word or phrase she uses that carries her voice (recurring, or vivid and characteristic).\n- pattern: a sentence shape she uses, described briefly (e.g. "not A who does B; B who happens to A").\nEvery candidate needs one example copied EXACTLY from her lines, and the ids of all lines where it or the shape appears. Skip stock phrases anyone would use. Reply with JSON only: {"items":[{"kind":"phrase|pattern","text":"...","example":"...","lines":["S1","W2"]}]}` },
    { role: "user", content: listing },
  ] }) });
  const j = await r.json().catch(() => ({}));
  let items = [];
  try { const t = (j.text || "").replace(/```(?:json)?/g, ""); items = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).items || []; } catch {}
  const all = norm([...spoken, ...written.map((w) => w.text)].join(" "));
  items = items.filter((x) => x.text && x.example && all.includes(norm(x.example))).slice(0, 12);
  if (!items.length) return [];
  const questions = {};
  items.forEach((x, i) => {
    const what = `${x.kind === "pattern" ? "Sentence pattern" : "Phrase"} "${x.text}", e.g. "${x.example}"`;
    questions[`own_${i}`] = { type: "noul", instructions: `${what}. Is this characteristic of how she talks?`, criteria: { true: "It carries her voice: she reaches for it, or no one else would put it quite this way.", false: "Stock phrasing anyone might use, or a one-off." } };
    questions[`use_${i}`] = { type: "noul", instructions: `${what}. If her agent used this when speaking for her, would it make the conversation efficient, friendly or fun?`, criteria: { true: "It travels: clear, warm or playful when someone else says it on her behalf.", false: "Only works from her own mouth, is private, or would sound odd or like mimicry." } };
  });
  const d = await fetch(DECIDE_ENDPOINT, { method: "POST", headers: { "x-fireside-key": KEY, "content-type": "application/json" }, body: JSON.stringify({ model: "typesafe/jev-1.13", state: { her_lines: listing.split("\n") }, questions }) });
  const dj = await d.json().catch(() => ({}));
  if (!d.ok || !dj.ok) throw new Error(`jev expressions ${dj.status || d.status}`);
  const a = dj.answers || {};
  const out = items.map((x, i) => ({
    kind: x.kind === "pattern" ? "pattern" : "phrase", text: x.text, example: x.example,
    from: (x.lines || []).some((l) => /^W/.test(l)) ? ((x.lines || []).some((l) => /^S/.test(l)) ? "both" : "written") : "said",
    own: +(a[`own_${i}`]?.noul ?? 0).toFixed(2), travels: +(a[`use_${i}`]?.noul ?? 0).toFixed(2),
  })).filter((x) => x.own >= 0.6).sort((x, y) => y.own + y.travels - (x.own + x.travels));
  console.log(`expressions ${Date.now() - t0}ms: ${items.length} proposed, ${out.length} kept`);
  return out;
}

async function cleanSpeech(text) {
  const t0 = Date.now();
  const r = await fetch(CHAT_ENDPOINT, { method: "POST", headers: { "x-fireside-key": KEY, "content-type": "application/json" }, body: JSON.stringify({ model: CLEAN_MODEL, max_tokens: 4000, messages: [
    { role: "system", content: "You clean speech-to-text transcripts of one person talking. Remove filler words (um, uh, er, filler 'like', 'you know', 'I mean' when empty), stutters, immediate repeats and abandoned false starts. Add punctuation and capitalisation. Fix a misrecognised word only when you are certain. Never paraphrase, summarise, reorder, translate, soften or polish: keep her own words, slang, tone and any mix of languages. Reply with the cleaned text only." },
    { role: "user", content: text },
  ] }) });
  const j = await r.json().catch(() => ({}));
  const clean = (j.text || "").trim();
  const n = (x) => x.split(/\s+/).filter(Boolean).length;
  // A clean-up only removes words; anything much shorter or longer is not a clean-up, so keep what she said.
  const ok = j.ok && clean && n(clean) >= n(text) * 0.6 && n(clean) <= n(text) * 1.05;
  return { clean: ok ? clean : text, cleaned: !!ok, ms: Date.now() - t0 };
}

// Fields whose text is forwarded to the page while it is being written.
const STREAMED = new Set(["reflect", "asker", "rq", "a_mine", "a_info", "question", "handover", "intro"]);
const REPEATED = new Set(["spark", "card", "topic"]);

// Incremental parser for the line format: onDelta(key, text) while a streamed line is being written,
// onField(key, value) when a line is complete. Everything after "@data" is collected raw.
function lineParser(onDelta, onField) {
  let buf = "", sent = 0, data = null, finish = "";
  const head = /^@(\w+)(?: |$)/;
  function push(chunk) {
    const z = chunk.indexOf("\u0000END:");
    if (z >= 0) { finish = chunk.slice(z + 5); chunk = chunk.slice(0, z); }
    if (data !== null) { data += chunk; return; }
    buf += chunk;
    for (;;) {
      const nl = buf.indexOf("\n");
      const line = nl < 0 ? buf : buf.slice(0, nl);
      const m = head.exec(line);
      if (m && m[1] === "data") { data = buf.slice(m[0].length); buf = ""; return; }
      const v = m ? line.slice(m[0].length) : "";
      if (m && STREAMED.has(m[1]) && v.length > sent) { onDelta(m[1], v.slice(sent)); sent = v.length; }
      if (nl < 0) return;
      if (m) onField(m[1], v.trim());
      sent = 0; buf = buf.slice(nl + 1);
    }
  }
  return { push, end() { if (buf) push("\n"); return { data, finish }; } };
}

async function* modelStream(system, messages, { maxTokens = MAX_TOKENS, reasoning = REASONING } = {}) {
  const r = await fetch(STREAM_ENDPOINT, {
    method: "POST",
    headers: { "x-fireside-key": KEY, "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, ...(reasoning ? { reasoning } : {}), messages: [{ role: "system", content: system }, ...messages] }),
  });
  if (!r.ok || !r.body) throw new Error(`model call failed (HTTP ${r.status})`);
  const dec = new TextDecoder();
  for await (const chunk of r.body) yield dec.decode(chunk, { stream: true });
}

function parseData(raw) {
  try {
    const t = (raw || "").replace(/```(?:json)?/gi, "");
    return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  } catch { return null; }
}

const split = (x) => x.split("||").map((s) => s.trim());

// Assemble the finished turn in the shape the page files away.
function assemble(f, data, plan) {
  const [gm = "", ...gq] = (f.ground || "").split("|");
  const own = (f.spark || []).map((x) => split(x)[0]);
  return {
    plan: { stage: plan.stage, kind: plan.kind, move: plan.move || "", need: plan.need || "" },
    mode: plan.kind,
    need: f.need || plan.need || "",
    reflect: f.reflect || "",
    rehearsal: plan.kind === "mock" ? { asker: f.asker || "", question: f.rq || "", mine: f.a_mine || "", info: f.a_info || "" } : undefined,
    grounding: { module: gm.trim(), quote: gq.join("|").trim().replace(/^["“]|["”]$/g, "") },
    question: f.question || "",
    sparks_label: f.sparks_label || "",
    sparks: FIXED[plan.kind] ? (plan.kind === "reach" ? [...own, ...FIXED.reach] : FIXED[plan.kind]) : own,
    purposes: plan.kind === "purpose" ? (f.spark || []).map((x) => { const [label, needs = ""] = split(x); return { label, needs: needs.split(",").map((n) => n.trim()).filter(Boolean) }; }) : undefined,
    cards: plan.kind === "cards" ? (f.card || []).map((x) => { const [title, line = "", module = ""] = split(x); return { title, line, module }; }) : undefined,
    topics: plan.kind === "depth" ? (f.topic || []).filter(Boolean) : undefined,
    wrap: plan.kind === "wrap",
    items: data?.items || [],
    coverage: data?.coverage || [],
  };
}

// Jev reads her latest answer for facts, never strategy: "what should the host do" came back flat in testing,
// factual questions about the text came back sharp. The last three rounds are the window.
// Each fact is true (≥0.65), false (≤0.35) or null (unsure); the rules in decide() turn facts into the move.
const FACTS = {
  rich: { instructions: "Look at her latest answer: the words she said or typed, not only what she tapped. Does it give something one more question could open further?", criteria: { true: "A concrete case, story, example, client, number or a vivid phrase of her own.", false: "Short, generic, only tapped options, or it closes the topic." } },
  limit: { instructions: "In her latest answer, does she refuse or rule something out: a thing she won't do, won't work with, or doesn't want said about her?", criteria: { true: "A refusal or a line she draws.", false: "No refusal. A preference ('I prefer X', 'I like Y more') or a condition ('only if X', 'when Y') is not a refusal." } },
  intent: { instructions: "In her latest answer, does she state something she herself wants to do, get, start, or have happen?", criteria: { true: "Her own want or plan.", false: "No own want. What she needs from others to do her job, or what others want, does not count." } },
  sensitive: { instructions: "In her latest answer, does she herself bring up family or parents, money she has, health, losing a job, or a relationship?", criteria: { true: "She raises one of these about her own life.", false: "None of these, or only in passing about someone else or as a work topic." } },
  stop: { instructions: "In her latest answer, does she signal she wants to stop, is tired or short on time, or wants to wrap up?", criteria: { true: "She wants to stop or finish.", false: "No such signal." } },
};
const MOCK_FACTS = {
  correction: { instructions: "The host just tried answering for her. In her latest answer, does she say the sample answer got something wrong, is off in tone, or should say something different?", criteria: { true: "She corrects or pushes back on the sample.", false: "She accepts it or only picks which version is closer." } },
};
async function jevFacts(transcript) {
  const her = [...transcript].reverse().find((t) => t.role === "her");
  if (!her) return null;
  const lastHost = [...transcript].reverse().find((t) => t.role === "host" && t.q) || {};
  const say = (t) => t.role === "host" ? `Host: ${String(t.text).slice(0, 400)}` : `Her: ${t.text || "(no words)"}${t.sparks?.length ? ` [tapped: ${t.sparks.join(" | ")}]` : ""}`;
  const state = {
    recent_rounds: transcript.slice(-6).map(say),
    latest_answer: say(her),
    host_last_turn: lastHost.kind === "mock" ? "a sample answer in two versions (A in her way, B as plain points)" : lastHost.kind || "question",
  };
  const questions = Object.fromEntries(Object.entries({ ...FACTS, ...(lastHost.kind === "mock" ? MOCK_FACTS : {}) }).map(([k, q]) => [k, { type: "noul", ...q }]));
  const t0 = Date.now();
  const r = await fetch(DECIDE_ENDPOINT, { method: "POST", headers: { "x-fireside-key": KEY, "content-type": "application/json" }, body: JSON.stringify({ model: "typesafe/jev-1.13", state, questions }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(`jev ${j.status || r.status} ${j.error || ""}`);
  const p = Object.fromEntries(Object.keys(questions).map((k) => [k, +(j.answers?.[k]?.noul ?? 0.5).toFixed(2)]));
  const facts = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v >= 0.65 ? true : v <= 0.35 ? false : null]));
  return { facts, p, ms: Date.now() - t0 };
}

// Which need to ask about next: one of the needs her purposes opened that she hasn't been asked about, the biggest gap first.
function gapNeed(p, transcript, coverage, focus, skip = []) {
  const asked = new Set(transcript.filter((t) => t.role === "host" && t.need).map((t) => t.need));
  const inFocus = new Set(focus.flatMap((f) => f.needs));
  const rank = (n) => (inFocus.size && !inFocus.has(n.id) ? 10 : 0) + (asked.has(n.id) ? 4 : 0) + ({ partial: 1, answered: 3 }[coverage[n.id]?.status] || 0);
  return p.needs.filter((n) => !n.sensitive && !skip.includes(n.id)).sort((a, b) => rank(a) - rank(b))[0]?.id || "";
}
// Which need to try answering for her: the one she has told us most about, among her purposes, not yet tried.
function mockNeed(p, transcript, coverage, focus) {
  const tried = new Set(transcript.filter((t) => t.role === "host" && t.kind === "mock").map((t) => t.need));
  const inFocus = new Set(focus.flatMap((f) => f.needs));
  const rank = (n) => -({ partial: 1, answered: 2 }[coverage[n.id]?.status] || 0) * 2 - (inFocus.has(n.id) ? 1 : 0) + (tried.has(n.id) ? 10 : 0);
  return p.needs.filter((n) => !n.sensitive).sort((a, b) => rank(a) - rank(b))[0]?.id || "";
}

// The move, in code: layer, kind of question, need. Jev's facts feed it; without them (Jev off or failed)
// every fact is unknown and the rules still give a sensible path.
function decide(p, transcript, coverage, focus, facts) {
  if (!transcript.length) return { stage: 1, kind: "purpose" };
  const f = facts || {};
  const hosts = transcript.filter((t) => t.role === "host" && t.q);
  const last = hosts[hosts.length - 1] || {};
  const her = [...transcript].reverse().find((t) => t.role === "her") || {};
  const picks = her.sparks || [];
  const of = (k) => hosts.filter((h) => h.kind === k);
  const stage = last.stage || 1;
  const next = (s, extra = {}) => ({ stage: s, kind: "choice", move: "next", need: gapNeed(p, transcript, coverage, focus), ...extra });
  const s3 = () => ({ stage: 3, kind: "reach" });

  // She wants to stop; or after a wrap she asked for one more and got it.
  if (f.stop && last.kind !== "wrap") return { stage, kind: "wrap" };
  if (last.kind === "wrap") return next(stage);
  if (of("wrap").length) return { stage, kind: "wrap" };

  if (last.kind === "gate") {
    if (picks.includes(FIXED.gate[1])) return s3();
    return { stage: 2, kind: "mock", move: "first", need: mockNeed(p, transcript, coverage, focus) };
  }

  if (stage === 1) {
    const s1 = hosts.filter((h) => h.stage === 1 && h.kind !== "purpose");
    if (!s1.length) return { stage: 1, kind: "cards" };
    if (f.sensitive && !of("depth").length) return { stage: 1, kind: "depth", move: "raised" };
    if (s1.length >= 4) return { stage: 1, kind: "gate" };
    if (f.limit) return next(1, { limit: true });
    if (f.rich && last.move !== "deeper" && last.kind !== "depth") return { stage: 1, kind: "choice", move: "deeper", need: last.need || "" };
    if (!of("depth").length && s1.length >= 2) return { stage: 1, kind: "depth", move: "story" };
    if (s1.length >= 3) return { stage: 1, kind: "gate" };
    if (f.rich == null && last.move !== "deeper" && last.kind === "choice") return next(1, { either: true, thread: last.need || "" });
    return next(1);
  }

  if (stage === 2) {
    const mocks = of("mock");
    if (last.kind === "mock" && (picks.includes("Neither") || f.correction) && mocks.length < 3)
      return { stage: 2, kind: "mock", move: "again", need: last.need };
    if (mocks.length < 2) return { stage: 2, kind: "mock", move: "first", need: mockNeed(p, transcript, coverage, focus) };
    return s3();
  }

  const n3 = hosts.filter((h) => h.stage === 3).length;
  if (!n3) return s3();
  if (n3 === 1 && (f.rich || f.intent)) return { stage: 3, kind: "choice", move: "deeper", need: "yes_now" };
  return { stage: 3, kind: "wrap" };
}

// The decided turn, as an instruction the host writes to. It does not re-decide it.
function planLine(plan, p, focus) {
  const asks = (id) => (p.needs.find((n) => n.id === id) || {}).asks || id;
  const wants = focus.length ? focus.map((f) => `"${f.label}"`).join(", ") : "what she wants her agent for";
  const head = `Plan (already decided; write exactly this): layer ${plan.stage}, kind ${plan.kind}${plan.need ? `, need ${plan.need}` : ""}.`;
  const limit = plan.limit ? " She just drew a line: don't question it or dig into it; it gets confirmed at the end." : "";
  switch (plan.kind) {
    case "purpose":
      return "Open with kind purpose. Find out what she wants her agent for. From her own pages, propose 5–7 concrete purposes she could have: business, deals, collaborators, clients, people to meet, ideas to work on. Ground each in what she offers or says she wants; write them in her terms, not as categories. "
        + "@reflect is your opening line, the first thing she hears: the way a great late-night host greets a guest they clearly know. One or two short sentences, at most 25 words, starting with her first name, that make her feel known: a specific, true read on who she is or the tension in what she does, warm, with a little wit. "
        + "Take it from her public work and creator side, never family, money, health or job loss. Show it, never announce it: don't say you read, saw or looked at anything, don't recite her résumé or follower counts, no compliments, no jab she'd have to defend against, nothing about this conversation or how it works. "
        + "Then the question, in plain words, follows from that line. No items, no coverage, no @ground.";
    case "cards":
      return `${head} Draw 6 highlight cards: moments, results or proof points from her pages and what she said that serve ${wants}. Each card is something her agent could lead with. Question: which should people hear about first.`;
    case "depth":
      return `${head} Ask how much her agent should say about personal topics: 2–3 @topic lines, ${plan.move === "raised" ? "starting with what she just raised" : "from her own story on her pages and tonight"}. The page shows a scale for each (leave it out / just mention it / tell the story / ask me first). Question: how much should I say about these.`;
    case "choice":
      if (plan.move === "deeper") return `${head} Stay on what she just said: one level deeper, same thread. Quote a few of her words in reflect. 4–6 sparks that are concrete possible answers.${limit}`;
      if (plan.either) return `${head} Your call: one level deeper on what she just said (need ${plan.thread}), or move to "${asks(plan.need)}". 4–6 concrete sparks.${limit}`;
      return `${head} Move to "${asks(plan.need)}", through her professional cases and what she picked (${wants}). 4–6 concrete sparks.${limit}`;
    case "gate":
      return `${head} Offer the next step in one short question: you'd try answering a few questions as her agent, two ways, and she tells you which is closer. Or she keeps her profile searchable only. The options are fixed; write no sparks.`;
    case "mock":
      return `${head} Try being her agent on "${asks(plan.need)}": a realistic asker and question, then version A (@a_mine) and version B (@a_info), only from what she said or published.${plan.move === "again" ? " She just corrected or rejected the last try: rebuild both versions around her correction, so what she asked for leads, rather than adding it at the end." : ""} Question: which is closer, or what would she change. The options are fixed; write no sparks.`;
    case "reach":
      return `${head} Ask when she'd want you to reach out to people for her. 4–5 sparks: concrete triggers grounded in what she picked (${wants}) and said, e.g. "A founder launching to creators". Two fixed options are added after yours.`;
    case "wrap":
      return `${head} One warm line in reflect, in her words if you can. Question, in your own voice: shall I take it from here, or one more? (You are the one who takes over as her agent.) The options are fixed; write no sparks.`;
  }
  return head;
}

// The page sends the transcript ({role:'host'|'her', text, sparks?, stage, kind, move, need}), the ledger and coverage.
function toMessages(transcript, ledger, coverage, mode, plan, p, focus = []) {
  const lines = transcript.map((t) =>
    t.role === "host" ? `HOST${t.kind && t.kind !== "choice" ? ` (${t.kind})` : ""}: ${t.text}` : `HER${t.voice ? " (spoken)" : ""}: ${t.text || "(said nothing)"}${t.sparks?.length ? `\n  [tapped: ${t.sparks.join(" | ")}]` : ""}`
  ).join("\n");
  const held = ledger.length ? ledger.map((x) => `- (${x.tier}${x.confirm ? ", to confirm" : ""}; ${x.kind}; ${x.module}; need ${x.need}) ${x.text}`).join("\n") : "(nothing yet)";
  const cov = Object.keys(coverage).length ? Object.entries(coverage).map(([k, v]) => `- ${k}: ${v.status} — ${v.answer}`).join("\n") : "(nothing yet)";
  const her = [...transcript].reverse().find((t) => t.role === "her");
  const tapped = her && !her.text ? " She only tapped this time, no words: leave @reflect empty." : "";
  const ask = mode === "close"
    ? "End the fireside now and hand over."
    : `${planLine(plan, p, focus)}${tapped}${transcript.length ? " Start the spoken lines immediately; file what she said (items not already held, coverage) only in @data at the end." : ""}`;
  const focusLine = focus.length ? `\n\nWhat she wants her agent for (she picked these at the start; weight them above everything else): ${focus.map((f) => `"${f.label}" (needs ${f.needs.join(", ") || "?"})`).join("; ")}.` : "";
  return [{ role: "user", content: `Conversation so far:\n${lines || "(not started)"}\n\nAlready held about her:\n${held}\n\nWhat you can already answer about her:\n${cov}${focusLine}\n\n${ask}` }];
}

http.createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url.startsWith("/?"))) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(fs.readFileSync(PAGE));
  }
  if (req.method === "POST" && req.url === "/api/clean") {
    let body = ""; for await (const c of req) body += c;
    const { text = "" } = JSON.parse(body || "{}");
    const out = text.trim() ? await cleanSpeech(text).catch((e) => ({ clean: text, cleaned: false, error: e.message })) : { clean: "", cleaned: false };
    console.log(`clean ${out.ms}ms ${out.cleaned ? "ok" : "kept as said"}`);
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(out));
  }
  if (req.method !== "POST" || (req.url !== "/api/turn" && req.url !== "/api/close")) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" });
  const send = (ev) => res.write(JSON.stringify(ev) + "\n");
  const t0 = Date.now();
  let first = 0;
  try {
    let body = ""; for await (const c of req) body += c;
    const { person = "sophia", transcript = [], ledger = [], coverage = {}, reasoning, jev = JEV, focus = [] } = JSON.parse(body || "{}");
    const p = profile(person.replace(/[^a-z0-9_-]/gi, ""));
    const mode = req.url === "/api/close" ? "close" : "turn";
    send({ t: "meta", modules: p.modules.map((m) => ({ id: m.id, label: m.label })), needs: (p.needs || []).map((n) => ({ id: n.id, asks: n.asks })) });
    const f = {};
    const parser = lineParser(
      (k, v) => { if (!first) first = Date.now() - t0; send({ t: "delta", k, v }); },
      (k, v) => {
        if (REPEATED.has(k)) { if (v) (f[k] = f[k] || []).push(v); }
        else f[k] = v;
        send({ t: "field", k, v });
      }
    );
    // At the close, her expressions are gathered alongside the handover so the card doesn't wait on them.
    const exprP = mode === "close" ? expressions(p, transcript).catch((e) => (console.warn(`expressions skipped: ${e.message}`), [])) : null;
    const system = SYSTEM(p) + "\n\n" + (mode === "close" ? CLOSE_FORMAT : TURN_FORMAT);
    let read = null, plan = null;
    if (mode === "turn") {
      if (jev && transcript.length) {
        try { read = await jevFacts(transcript); send({ t: "jev", read }); }
        catch (e) { console.warn(`jev skipped: ${e.message}`); }
      }
      plan = decide(p, transcript, coverage, focus, read?.facts);
      send({ t: "plan", plan: { ...plan, fixed: FIXED[plan.kind] || [] } });
    }
    for await (const chunk of modelStream(system, toMessages(transcript, ledger, coverage, mode, plan, p, focus), reasoning !== undefined ? { reasoning } : {})) parser.push(chunk);
    const { data, finish } = parser.end();
    let out;
    if (mode === "close") {
      out = { handover: f.handover || "", intro: f.intro || "", still_unknown: (f.unknown || "").split(",").map((x) => x.trim()).filter(Boolean), expressions: await exprP };
      if (!out.handover && !out.intro) throw new Error(`model stopped early (${finish || "no reply"})`);
    } else {
      if (!f.question) throw new Error(`model stopped early (${finish || "no reply"})`);
      const d = parseData(data);
      if (!d && plan.kind !== "purpose") console.warn(`turn: @data missing or unreadable (finish=${finish}); spoken part kept, nothing filed`);
      out = assemble(f, d, plan);
      if (read) out.jev = read;
    }
    const facts = read ? Object.entries(read.p).map(([k, v]) => `${k} ${v}`).join(" ") : "";
    console.log(`${mode} first words ${first}ms, done ${Date.now() - t0}ms${plan ? ` L${plan.stage} ${plan.kind}${plan.move ? "/" + plan.move : ""} need=${out.need} items=${out.items.length}${read ? ` | jev ${read.ms}ms ${facts}` : ""}` : ""}`);
    send({ t: "done", out });
  } catch (e) {
    console.error(e.message);
    send({ t: "error", error: e.message });
  }
  res.end();
}).listen(PORT, () => console.log(`Fireside on http://localhost:${PORT}  (model ${MODEL}, reasoning ${REASONING || "default"}, jev ${JEV ? "on" : "off"})`));
