import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jevScores, sonnetScores } from '../../relink-relay/live/network/rerank-alt.js';
import { stackRank } from '../../relink-relay/live/network/find-stack.js';

// 11-29: bge vs batched Jev vs Sonnet on the same texts, for the comparison only (find-compare, staging)
const routes = readFileSync(new URL('../../relink-relay/live/admin-tools-http-routes.js', import.meta.url), 'utf8');

test('Jev: one typed yes/no per person, 20 a call, in parallel; its probability is the score', async () => {
  const calls = [];
  const env = { BIO_LLM: { decide: async (b) => { calls.push(b); return { ok: true, answers: Object.fromEntries(Object.keys(b.questions).map((k) => [k, { noul: k.endsWith('p3') ? 0.9 : 0.1 }])) }; } } };
  const sc = await jevScores(env, 'pour-over coffee', Array.from({ length: 45 }, (_, i) => `person ${i}`));
  assert.equal(calls.length, 3); assert.equal(Object.keys(calls[0].questions).length, 20);
  assert.equal(calls[0].model, 'typesafe/jev-1.13'); assert.equal(calls[0].state.people.p3, 'person 3');
  assert.equal(sc.length, 45); assert.equal(sc[3], 0.9); assert.equal(sc[4], 0.1);
  assert.equal(await jevScores({}, 'q', ['a']), null);
});

test('Sonnet: the list in parts of 30, a 0–10 score each', async () => {
  let n = 0;
  const llm = async (_e, msgs) => { n++; const ids = [...msgs[1].content.matchAll(/\[(p\d+)\]/g)].map((m) => m[1]); return { scores: Object.fromEntries(ids.map((id) => [id, id === 'p40' ? 9 : 2])) }; };
  const sc = await sonnetScores({ TEXT_MODEL: 'x' }, 'q', Array.from({ length: 45 }, (_, i) => `t${i}`), llm);
  assert.equal(n, 2); assert.equal(sc[40], 9); assert.equal(sc[0], 2);
});

test('the stack reranks with another reranker on the same texts, and says which', async () => {
  const people = [{ handle: 'a', vec: [1, 0], blurb: 'a' }, { handle: 'b', vec: [0.9, 0.1], blurb: 'b' }];
  const seen = [];
  const rerankWith = Object.assign(async (q, texts) => (seen.push(texts), texts.map((t) => (t.includes('b') ? 1 : 0))), { mode: 'jev' });
  const r = await stackRank({ AI: {} }, people, [{ side: 'work', text: 'x', dims: [], keywords: [], must: true }], { embedQ: async () => [[1, 0]], kwHits: async () => [], rerankWith });
  assert.equal(r.trace.rerank, 'jev'); assert.deepEqual(r.trace.rerank_scores, [0, 1]); assert.equal(r.ranked[0].e.handle, 'b'); assert.equal(seen[0].length, 2);
  assert.match(routes, /env\.RELAY_ENV === "staging" && \(b\.rerank === "jev" \|\| b\.rerank === "sonnet" \|\| b\.rerank === "bge"\) \? \{ rerank: b\.rerank, /);
});

test('Jev in batches of any size, yes/no or graded; each call timed and costed', async () => {
  const calls = [], meta = [];
  const env = { BIO_LLM: { decide: async (b) => { calls.push(b); const k = Object.keys(b.questions); return { ok: true, usage: { cost: 0.001 }, answers: Object.fromEntries(k.map((x) => [x, { probabilities: { clear: 0.5, partial: 0.5 } }])) }; } } };
  const sc = await jevScores(env, 'q', Array.from({ length: 12 }, (_, i) => `t${i}`), 5, 'grade', meta);
  assert.equal(calls.length, 3); assert.equal(calls[0].questions.fit_p0.type, 'choice');
  assert.ok(Math.abs(sc[0] - (0.5 + 0.5 * 2 / 3)) < 1e-9);
  assert.equal(meta.length, 3); assert.equal(meta[0].cost, 0.001); assert.equal(meta[2].n, 2);
  assert.match(routes, /jev_n >= 1 && \+b\.jev_n <= 30/);
});

// 11-29, the user: the ask in each question is the raw search or its rewrite; the rule is the ask's own side
test('Jev "side": the ask written into each question, the rule by side, no life rule on a work ask', async () => {
  const calls = [];
  const env = { BIO_LLM: { decide: async (b) => { calls.push(b); return { ok: true, answers: {} }; } } };
  await jevScores(env, '用 JAX 写训练代码的人', ['a', 'b'], 20, 'side', null, 'work');
  const q = calls[0].questions.fit_p0;
  assert.match(q.instructions, /The ask: "用 JAX 写训练代码的人"/);
  assert.ok(!/research alone never counts|their research never counts/.test(JSON.stringify(q.criteria)));
  assert.equal(calls[0].state.request, undefined);
  await jevScores(env, 'badminton', ['a'], 20, 'side', null, 'life');
  assert.match(calls[1].questions.fit_p0.criteria.true, /their research never counts/);
  assert.match(routes, /b\.jev_ask === "raw" \? \{ jevAsk: "raw" \}/);
});

// 11-29, the user: "切吧"; "Jev 的 API 不是只能调一次，也不要退回 BGE 了。Jev 不行就到 Sonnet"
test('live: STACK_RERANK=jev in both environments; a failed call is asked again; whoever is still unscored goes to Sonnet', async () => {
  const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /\nSTACK_RERANK = "jev"\n/);
  assert.match(disc, /const jevLive = !flags\.rerank && String\(env\.STACK_RERANK \|\| ""\)\.trim\(\)\.toLowerCase\(\) === "jev";/);
  assert.match(disc, /jevScores\(env, ask, t, 20, jSide === "life" \? "noul" : "side", rmeta, jSide, true\)/);
  assert.match(disc, /const ss = await sonnetScores\(env, ask, gaps\.map\(\(i\) => t\[i\]\), llmJSON, 30, rmeta\)/);
  assert.ok(!/bge \(jev failed\)/.test(disc));
  let n = 0;
  const env = { BIO_LLM: { decide: async (b) => { n++; if (n === 1) return { ok: false }; return { ok: true, answers: Object.fromEntries(Object.keys(b.questions).map((k) => [k, { noul: 0.7 }])) }; } } };
  const meta = [], xs = await jevScores(env, 'q', ['a', 'b'], 20, 'side', meta, 'work', true);
  assert.equal(n, 2); assert.deepEqual(xs, [0.7, 0.7]); assert.equal(meta[1].retry, true);
  const bad = { BIO_LLM: { decide: async () => ({ ok: false }) } };
  assert.equal(await jevScores(bad, 'q', ['a'], 20, 'side', null, 'work', true), null);
  assert.match(routes, /b\.rerank === "bge"\) \? \{ rerank: b\.rerank,/);
});

// 11-29, the user's standing rule (never inferred from origin or a name): the bad cases took "speaks Cantonese" from
// "grew up in Hong Kong"; every life question says it must be stated by them
test('life and mixed questions: stated by them, never inferred from where they grew up or their name', async () => {
  const calls = [], env = { BIO_LLM: { decide: async (b) => { calls.push(b); return { ok: true, answers: {} }; } } };
  await jevScores(env, '会说粤语的人', ['a'], 20, 'noul');
  await jevScores(env, '会说粤语的人', ['a'], 20, 'side', null, 'life');
  await jevScores(env, 'AI safety and board games', ['a'], 20, 'side', null, 'both');
  for (const c of calls) assert.match(JSON.stringify(c.questions.fit_p0.criteria), /never inferred from where they grew up, studied or work, or from their name/);
  const llmMsgs = []; await sonnetScores({}, 'q', ['a'], async (_e, m) => (llmMsgs.push(m[0].content), { scores: { p0: 1 } }));
  assert.match(llmMsgs[0], /never inferred from where they grew up, studied or work, or from their name/);
});
