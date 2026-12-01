// Other rerankers for the stack, for the comparison only (11-29, the user: "Jev 不也可以批量打吗？…分两三次，然后并行";
// "这个测评不要只做6个做30个"): POST /admin/find-compare {rerank: "jev"|"sonnet"} on the test environment. Each gets
// exactly what bge gets: the request (the parts joined) and one text per person (their matched items of the asked side,
// then that side's line, at most STACK.RERANK_CHARS). -> scores[i] for texts[i], higher is a better fit; null on failure.
import { textModel } from "../model-client.js";

const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Jev (TypeSafe's decision model, bio-proxy LLM.decide): one typed question per person, n people a call, the calls in
// parallel. kind "noul": yes/no, its probability is the score; "grade" (11-29, the user: "输出是不是不应该用是否而是一种
// 概率数值？"): four levels, the score their expected value. meta (optional): each call's ms and cost, for the comparison
const GRADE = { none: 0, near: 1 / 3, partial: 2 / 3, clear: 1 };
// (11-29, a standing rule of the user: never inferred from origin or a name; the bad cases had "speaks Cantonese" taken
// from "grew up in Hong Kong")
const NOT_INFERRED = "stated by them in their own words, never inferred from where they grew up, studied or work, or from their name (\"grew up in Hong Kong\" is not \"speaks Cantonese\")";
const FIT = `for a request about life outside work: the activity, food, language or interest itself, ${NOT_INFERRED}; research alone never counts`;
// kind "side" (11-29, the user: "那个需求就应该是原始的搜索，或者被改写的那个东西"): the ask itself is written into each
// question, and the rule is the ask's own side (a work ask is never told "research alone never counts")
const SIDE = {
  work: { true: "Their own work (a paper, project, system or tool they name) is on this, or directly about it.", false: "Their work is on something else, even in the same broad field." },
  life: { true: `Their own text states this activity, food, language or interest of theirs, ${NOT_INFERRED}; their research never counts.`, false: "Their text does not state it, only something near it, or it would have to be inferred from where they are from or their name." },
  both: { true: `Their own text shows both what the ask wants of their work and what it wants of their life (the life part ${NOT_INFERRED}).`, false: "One of the two is not shown, or the life part would have to be inferred from where they are from or their name." },
};
// keepGaps: a person whose call failed twice stays null (the live reranker scores them with Sonnet), else 0
export async function jevScores(env, q, texts, n = 20, kind = "noul", meta = null, side = "work", keepGaps = false) {
  if (!env.BIO_LLM) return null;
  const out = new Array(texts.length).fill(null);
  await Promise.all(chunks(texts.map((t, i) => [i, t]), Math.max(1, n)).map(async (part) => {
    const people = Object.fromEntries(part.map(([i, t]) => [`p${i}`, t]));
    const questions = Object.fromEntries(part.map(([i]) => [`fit_p${i}`, kind === "side"
      ? { type: "noul", instructions: `The ask: "${String(q).slice(0, 300)}". Does person p${i} (state.people.p${i}) fit it, from what their own text says?`, criteria: SIDE[side] || SIDE.work }
      : kind === "grade"
      ? { type: "choice", instructions: `How well does person p${i} (state.people.p${i}) fit the request, from what their own text says (${FIT})?`, criteria: { clear: "Their own text plainly shows what the request asks for.", partial: "It shows part of it, or something very close.", near: "Only something related.", none: "Nothing of it." } }
      : { type: "noul", instructions: `Does person p${i} (state.people.p${i}) fit the request, from what their own text says?`, criteria: { true: `Their own text shows what the request asks for (${FIT}).`, false: "It does not show it, or only something near it." } }]));
    // (4 s at most a call; a failed or slow call is asked once more, 11-29, the user: "Jev 的 API 不是只能调一次")
    const call = () => Promise.race([env.BIO_LLM.decide({ model: "typesafe/jev-1.13", state: kind === "side" ? { people } : { request: q, people }, questions }).catch(() => null), new Promise((res) => setTimeout(() => res(null), 4000))]);
    let t0 = Date.now(), r = await call();
    if (meta) meta.push({ n: part.length, ms: Date.now() - t0, cost: r?.usage?.cost ?? null, in: r?.usage?.prompt_tokens ?? null, ok: !!r?.ok });
    if (!r?.ok) { t0 = Date.now(); r = await call(); if (meta) meta.push({ n: part.length, ms: Date.now() - t0, cost: r?.usage?.cost ?? null, in: r?.usage?.prompt_tokens ?? null, ok: !!r?.ok, retry: true }); }
    if (r?.ok) for (const [i] of part) { const a = r.answers?.[`fit_p${i}`]; out[i] = kind === "grade" ? Object.entries(a?.probabilities || {}).reduce((s, [k, p]) => s + (GRADE[k] ?? 0) * +p, 0) : +(a?.noul ?? 0); }
  }));
  return out.every((x) => x === null) ? null : keepGaps ? out : out.map((x) => x ?? 0);
}

// Sonnet: the whole list read at once in parts of 30, a score 0–10 for each, the parts in parallel
export async function sonnetScores(env, q, texts, llmJSON, n = 30, meta = null) {
  const out = new Array(texts.length).fill(null);
  await Promise.all(chunks(texts.map((t, i) => [i, t]), n).map(async (part) => {
    const t0 = Date.now(), chars = q.length + part.reduce((s, [, t]) => s + t.length + 6, 0);
    const j = await llmJSON(env, [
      { role: "system", content: 'You rank people for a request, from what each person\'s own text says. Give each a score from 0 to 10: 10 = their text plainly shows what the request asks for; 0 = nothing of it. For a request about life outside work (food, sport, a hobby, a place, a language), only their stated life counts, stated by them in their own words, never inferred from where they grew up, studied or work, or from their name; their research never does. Output ONLY JSON {"scores": {"<id>": <number>}} with every id.' },
      { role: "user", content: `Request: ${q}\n\nPeople:\n${part.map(([i, t]) => `[p${i}] ${t}`).join("\n")}` },
    ], { tag: "rerank-sonnet", max: 900, model: textModel(env), tries: 2 }).catch(() => null);
    if (meta) meta.push({ n: part.length, ms: Date.now() - t0, in_chars: chars, ok: !!j });
    const sc = j?.scores && typeof j.scores === "object" ? j.scores : {};
    for (const [i] of part) { const v = +(sc[`p${i}`] ?? sc[i]); out[i] = Number.isFinite(v) ? v : null; }
  }));
  return out.every((x) => x === null) ? null : out.map((x) => x ?? 0);
}
