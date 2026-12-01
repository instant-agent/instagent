// The find stack (FIND_STACK, 11-27): the judge's parts through vectors, the directory's words and the people index,
// fused per person and reranked; a rare title found by its words where the vector misses it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { partsOf, stackRank, stackOn, dirText, dirFtsRebuild, sideOf } from "../../relink-relay/live/network/find-stack.js";

test("a missing directory snapshot leaves the existing text index intact", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE people_dir_fts(handle, text); INSERT INTO people_dir_fts VALUES ('fixture', 'Prior entry')");
    const env = {
      PEOPLE_DB: { prepare: sql => db.prepare(sql), batch: async statements => statements.forEach(s => s.run()) },
      RL: { get: async () => null, put: async () => {} },
    };
    await assert.rejects(dirFtsRebuild(env), /directory/i);
    assert.equal(db.prepare("SELECT text FROM people_dir_fts WHERE handle = 'fixture'").get().text, "Prior entry");
  } finally {
    db.close();
  }
});

test("parts: capped, the need as one part when the judge gave none", () => {
  assert.deepEqual(partsOf(null, "memory for agents"), [{ text: "memory for agents", dims: [], keywords: [], must: false }]);
  const p = partsOf([{ keywords: ["FDE", "FDE", "forward deployed engineer"], must: true }, { text: "x" }, { text: "y" }, { text: "z" }, { text: "w" }]);
  assert.equal(p.length, 4);
  assert.deepEqual(p[0], { text: "FDE, forward deployed engineer", dims: [], keywords: ["FDE", "forward deployed engineer"], must: true });
});

const ppl = [
  ...Array.from({ length: 50 }, (_, i) => ({ handle: `mem${i}`, name: `M${i}`, blurb: "agent memory research", vec: [1, 0.01 * i] })),
  { handle: "mahima-td2485852", name: "Mahima", blurb: "Forward Deployed Engineer building voice agents", vec: [0.2, 0.2] },
];
test("a keyword hit lifts someone the vector ranks low, and the rerank order leads", async () => {
  const env = { AI: { run: async (_m, { contexts }) => ({ response: contexts.map((c, id) => ({ id, score: /Forward Deployed/.test(c.text) ? 0.9 : 0.1 })) }) } };
  const parts = partsOf([{ text: "forward deployed engineers", keywords: ["forward deployed engineer", "FDE"] }]);
  const { ranked, trace } = await stackRank(env, ppl, parts, { embedQ: async () => [[1, 0]], kwHits: async () => ["mahima-td2485852"] });
  assert.equal(ranked[0].e.handle, "mahima-td2485852");
  assert.equal(trace.parts[0].kw_hits, 1);
  assert.equal(trace.reranked, true);
  assert.equal(ranked.length, ppl.length);
});
test("flag: on everywhere (sims would be test accounts only); the directory line is what the words index reads", () => {
  assert.equal(stackOn({ FIND_STACK: "sims", QUIET_PREFIX: "qa-sim-" }, "qa-sim-yusen"), true);
  assert.equal(stackOn({ FIND_STACK: "sims", QUIET_PREFIX: "qa-sim-" }, "yusen"), false);
  assert.match(dirText({ name: "A", affiliation: "B", blurb: "C" }), /A · B · C/);
  // on for everyone since 11-27 (the user: "开"), the same on both
  for (const f of ["wrangler.staging.toml", "wrangler.toml"]) assert.match(fs.readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), "utf8"), /^FIND_STACK = "on"$/m);
});

import { dirKeywordHits } from "../../relink-relay/live/network/find-stack.js";
test("a keyword matching too much of the directory is left out; the rare ones are searched", async () => {
  const seen = [];
  const db = { prepare: (sql) => { const st = { a: [], bind: (...a) => (st.a = a, st), all: async () => (seen.push(st.a[0]), { results: [{ handle: "jax-person" }] }), sql }; return st; },
    batch: async (sts) => sts.map((s) => ({ results: [{ n: !s.a.length ? 886 : /machine learning/.test(s.a[0]) ? 64 : 3 }] })) };
  assert.deepEqual(await dirKeywordHits({ PEOPLE_DB: db }, ["JAX", "machine learning"]), ["jax-person"]);
  assert.equal(seen.at(-1), '"JAX"');
});

test("each part ranks on its own side: a run is decided by life lines, never by research (11-27, the user)", async () => {
  assert.equal(sideOf({ dims: ["taste"] }), "life"); assert.equal(sideOf({ dims: ["interest", "paper"] }), "work");
  assert.equal(sideOf({ dims: ["taste", "interest"] }), "both"); assert.equal(sideOf({ side: "life", dims: ["interest"] }), "life");
  const ppl = [
    { handle: "researcher", name: "R", blurb: "runs large RL experiments on running robots", vec: [1, 0] },
    { handle: "runner", name: "U", blurb: "Works on databases. Life: runs along the beach every morning", vec: [0, 1], lvec: [1, 0] },
  ];
  const parts = partsOf([{ text: "morning beach run", dims: ["taste"], side: "life", keywords: ["run"] }]);
  const seen = [];
  const env = { AI: { run: async (_m, { contexts }) => { seen.push(...contexts.map((c) => c.text)); return { response: contexts.map((c, id) => ({ id, score: /beach/.test(c.text) ? 0.9 : 0.1 })) }; } } };
  const { ranked, trace } = await stackRank(env, ppl, parts, { embedQ: async () => [[1, 0]], kwHits: async (_k, col) => (assert.equal(col, "life"), ["runner"]) });
  assert.equal(ranked[0].e.handle, "runner");
  assert.equal(trace.parts[0].side, "life");
  assert.ok(seen.every((t) => !/databases/.test(t)), "the rerank reads the life line, not the work");
});
test("a meal that names a food leaves out whoever wrote a conflicting need of their own", async () => {
  const ppl = [{ handle: "a", name: "A", blurb: "x. Life: halal food, loves hiking", vec: [1, 0], lvec: [1, 0] }, { handle: "b", name: "B", blurb: "y. Life: ramen and tonkatsu", vec: [1, 0], lvec: [0.9, 0.1] }];
  let asked = null;
  const { ranked, trace } = await stackRank({}, ppl, partsOf([{ text: "Japanese dinner", side: "life" }]), { meal: "炸猪排 tonkatsu", embedQ: async (t) => t.map(() => [1, 0]), kwHits: async () => [], clash: async (plan, people) => { asked = { plan, people }; return new Set(["a"]); } });
  assert.deepEqual(ranked.map((x) => x.e.handle), ["b"]);
  assert.equal(trace.clash_out, 1);
  assert.match(asked.people.find((p) => p.handle === "a").own, /halal/);
});
test("close on the life ask, research near the asker breaks the tie; it never lifts someone outside the band", async () => {
  const ppl = [
    { handle: "far-research", name: "F", blurb: "x. Life: likes hiking", vec: [0, 1], lvec: [1, 0] },
    { handle: "near-research", name: "N", blurb: "y. Life: likes hiking", vec: [1, 0], lvec: [1, 0] },
    { handle: "no-hike", name: "Z", blurb: "z. Life: chess", vec: [1, 0], lvec: [0, 1] },
  ];
  const env = { AI: { run: async (_m, { contexts }) => ({ response: contexts.map((c, id) => ({ id, score: /hiking/.test(c.text) ? 0.9 : 0.05 })) }) } };
  const { ranked } = await stackRank(env, ppl, partsOf([{ text: "hiking", side: "life" }]), { embedQ: async () => [[1, 0]], kwHits: async () => [], tieVec: [1, 0] });
  assert.deepEqual(ranked.map((x) => x.e.handle), ["near-research", "far-research", "no-hike"]);
});

test("the rewrite reaches the search in a live turn: the hand-off carries parts and meal, each find call passes them", () => {
  const ix = fs.readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
  assert.match(ix, /Array\.isArray\(a\.parts\) && a\.parts\.length \? \{ parts: a\.parts\.slice\(0, 4\) \}/);
  assert.match(ix, /a\.meal \? \{ meal: String\(a\.meal\)\.slice\(0, 200\) \}/);
  assert.equal((ix.match(/parts: d\.parts, meal: d\.meal, cuisine: d\.cuisine \}/g) || []).length, 3);
});
test("no meal named: nobody is checked or left out", async () => {
  let called = false;
  const ppl = [{ handle: "a", name: "A", blurb: "x. Life: halal food", vec: [1, 0], lvec: [1, 0] }];
  const { ranked } = await stackRank({}, ppl, partsOf([{ text: "beach run", side: "life" }]), { embedQ: async () => [[1, 0]], kwHits: async () => [], clash: async () => { called = true; return new Set(["a"]); } });
  assert.equal(called, false); assert.equal(ranked.length, 1);
});
test("the picker is told the meal is the plan's, never a condition on people; find's trace says whether the stack ran", () => {
  const src = fs.readFileSync(new URL("../../relink-relay/live/network/discovery.js", import.meta.url), "utf8");
  assert.match(src, /is what the plan eats or drinks, never a condition on the people/);
  assert.match(src, /A soft wish in the request .* is said as met only for the people whose line shows it/);
  assert.match(src, /flags\.trace\.find\.stack = stackTrace \? \{ \.\.\.stackTrace, meal:/);
});

test("with a meal, the picker's request line says what people are judged on, beside the asker's words", () => {
  const src = fs.readFileSync(new URL("../../relink-relay/live/network/discovery.js", import.meta.url), "utf8");
  assert.match(src, /Request: \$\{shownQuery\}\$\{mealNote\}/);
  assert.match(src, /const shownQuery = !flags\.meal \? query : partsText \|\| mealWords\.reduce/);
});

import { sideDims } from "../../relink-relay/live/network/discovery.js";
test("index facets keep to the part's side; a life part never searches place or research", () => {
  assert.deepEqual(sideDims({ side: "life", dims: ["interest", "affinity", "place"] }), ["affinity"]);
  assert.deepEqual(sideDims({ side: "life", dims: ["interest", "place"] }), ["taste", "affinity"]);
  assert.deepEqual(sideDims({ side: "work", dims: ["interest", "taste"] }), ["interest"]);
});
test("a life ask: people who say nothing about their life follow those who do; a common part counts little", async () => {
  const ppl = [
    { handle: "silent", name: "S", blurb: "Works in Sydney on vision.", vec: [1, 0] },
    { handle: "runner", name: "R", blurb: "x. Life: runs marathons", vec: [0, 1], lvec: [0.6, 0.8] },
  ];
  const env = { AI: { run: async (_m, { contexts }) => ({ response: contexts.map((c, id) => ({ id, score: /S/.test(c.text) ? 0.9 : 0.5 })) }) } };
  const { ranked } = await stackRank(env, ppl, partsOf([{ text: "beach run in Sydney", side: "life" }]), { embedQ: async () => [[1, 0]], kwHits: async () => ["silent"] });
  assert.deepEqual(ranked.map((x) => x.e.handle), ["runner", "silent"]);
  const common = Object.assign(["silent"], { common: true });
  const r2 = await stackRank({}, ppl, partsOf([{ text: "PhD student", side: "work", must: true, keywords: ["PhD student"] }]), { embedQ: async () => [[1, 0]], kwHits: async () => common });
  assert.equal(r2.trace.parts[0].common, true);
});

test("a dinner's food ranks those who enjoy it first among those who fit, without becoming a condition", async () => {
  const ppl = [
    { handle: "plain", name: "P", blurb: "x. Life: lives in Sydney, likes films", vec: [1, 0], lvec: [1, 0] },
    { handle: "katsu", name: "K", blurb: "y. Life: loves tonkatsu and ramen", vec: [1, 0], lvec: [0.7, 0.7] },
  ];
  const env = { AI: { run: async (_m, { query, contexts }) => (assert.match(query, /enjoys 炸猪排 tonkatsu/), { response: contexts.map((c, id) => ({ id, score: /tonkatsu/.test(c.text) ? 0.8 : 0.4 })) }) } };
  const { ranked, trace } = await stackRank(env, ppl, partsOf([{ text: "free Friday evening in Sydney for dinner", side: "life" }]), { meal: "炸猪排 tonkatsu", cuisine: "炸猪排 tonkatsu", embedQ: async (t) => t.map(() => [1, 0]), kwHits: async () => [] });
  assert.deepEqual(ranked.map((x) => x.e.handle), ["katsu", "plain"]);
  assert.equal(trace.parts.length, 2);
  const r2 = await stackRank({}, ppl, partsOf([{ text: "robot learning", side: "work" }]), { meal: "tonkatsu", cuisine: "tonkatsu", embedQ: async (t) => t.map(() => [1, 0]), kwHits: async () => [] });
  assert.equal(r2.trace.parts.length, 1, "a work ask gets no taste part");
});

test("a dietary need alone (halal, vegetarian) adds no taste part: compatible people are equal", async () => {
  const ppl = [{ handle: "a", name: "A", blurb: "x. Life: eats halal", vec: [1, 0], lvec: [1, 0] }];
  const { trace } = await stackRank({}, ppl, partsOf([{ text: "dinner on Friday", side: "life" }]), { meal: "清真餐 halal", cuisine: "", embedQ: async (t) => t.map(() => [1, 0]), kwHits: async () => [] });
  assert.equal(trace.parts.length, 1);
});

// 11-29, the user said 要 to the JAX case: a word few people have, matched exactly, weighs more in the fusion
test('rare words: their people weigh RARE_W more, so they reach the rerank', async () => {
  const { stackRank, STACK } = await import('../../relink-relay/live/network/find-stack.js');
  const people = Array.from({ length: 80 }, (_, i) => ({ handle: `p${i}`, vec: [1 - i / 100, i / 100], blurb: 'x' }));
  const kw = Object.assign(['p79'], {}); Object.defineProperty(kw, 'rare', { value: ['p79'] }); Object.defineProperty(kw, 'rare_words', { value: ['JAX'] });
  const parts = [{ side: 'work', text: 'writes training code in JAX', dims: [], keywords: ['JAX'], must: false }];
  const off = await stackRank({}, people, parts, { embedQ: async () => [[1, 0]], kwHits: async () => kw });
  assert.equal(off.trace.parts[0].rare, undefined);
  const r = await stackRank({}, people, parts, { embedQ: async () => [[1, 0]], kwHits: async () => kw, rareBoost: true });
  const at = r.ranked.findIndex((x) => x.e.handle === 'p79');
  assert.ok(at < STACK.RERANK_N, `p79 at ${at}`); assert.equal(r.trace.parts[0].rare, 1); assert.deepEqual(r.trace.parts[0].rare_words, ['JAX']);
  assert.equal(STACK.RARE_N, 30); assert.equal(STACK.RARE_W, 3);
  const disc = (await import('node:fs')).readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
  assert.match(disc, /String\(env\.STACK_RARE \|\| ""\)\.trim\(\)\.toLowerCase\(\) === "on"/);
});

// 11-29: "会说粤语的人" offered someone who only wrote "From Guangzhou" (Jev 0.05 against 0.4–0.5 for those who state it);
// a stated condition drops whoever the probability reranker says does not fit; an interest ask is never cut
test('unfit cut: a language condition drops the reranker\'s non-fits; interests and the flag off keep everyone', async () => {
  const { stackRank } = await import('../../relink-relay/live/network/find-stack.js');
  const people = ['fit1', 'fit2', 'origin'].map((h, i) => ({ handle: h, vec: [1 - i / 10, i / 10], lvec: [1 - i / 10, i / 10], blurb: `Life: ${h}` }));
  const scores = { fit1: 0.52, fit2: 0.42, origin: 0.05 };
  const mk = () => Object.assign(async (_q, t) => t.map((x) => scores[x.match(/fit1|fit2|origin/)[0]]), { mode: 'jev-live:life', prob: true });
  const run = (parts, unfitCut) => stackRank({ AI: {} }, people, parts, { embedQ: async () => [[1, 0]], kwHits: async () => [], rerankWith: mk(), unfitCut });
  const lang = [{ side: 'life', text: 'speaks Cantonese', dims: ['language', 'affinity'], keywords: [], must: true }];
  const on = await run(lang, true);
  assert.deepEqual(on.ranked.map((x) => x.e.handle), ['fit1', 'fit2']); assert.equal(on.trace.unfit_out, 1);
  assert.equal((await run(lang, false)).ranked.length, 3);
  // nobody unread refills behind the kept ones: 70 people, the top 60 read, all but two cut -> exactly those two
  const many = Array.from({ length: 70 }, (_, i) => ({ handle: i < 2 ? `fit${i + 1}` : `p${i}`, vec: [1 - i / 100, i / 100], lvec: [1 - i / 100, i / 100], blurb: `Life: x${i}` }));
  const rw = Object.assign(async (_q, t) => t.map((_, i) => i < 2 ? 0.5 : 0.02), { mode: 'jev-live:life', prob: true });
  const big = await stackRank({ AI: {} }, many, lang, { embedQ: async () => [[1, 0]], kwHits: async () => [], rerankWith: rw, unfitCut: true });
  assert.deepEqual(big.ranked.map((x) => x.e.handle), ['fit1', 'fit2']); assert.equal(big.trace.unfit_out, 58);
  const hobby = [{ side: 'life', text: 'plays badminton', dims: ['interest', 'taste'], keywords: [], must: true }];
  assert.equal((await run(hobby, true)).ranked.length, 3);
});

// 11-29, the user: "go ahead" after round 6 of the eval: the language-condition cut is on in both environments
test('STACK_UNFIT is on in both environments', async () => {
  const fs = await import('node:fs');
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(fs.readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /\nSTACK_UNFIT = "on"\n/);
});
