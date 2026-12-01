// Data step 3 (docs/PERSON-MASTER.md, STACK_PVEC, staging): people search recalls from Vectorize (PEOPLE_PVEC) and reads
// the light directory, so no directory vector is unpacked in memory; the old path unchanged with the flag off, and the
// old path again for one search whenever the index or the person master fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { stackRank } from '../../relink-relay/live/network/find-stack.js';
import { pvecOn, pvecSource, pvecTopicLift, namespacesOf, pvecPhrases, PVEC } from '../../relink-relay/live/network/find-pvec.js';
import { findPeople, ownLift } from '../../relink-relay/live/network/discovery.js';

const rd = (f) => readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8');
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / Math.sqrt(x * y); };

// twelve people, each with a work and a life vector (3 dims), pid p<i>
const withVecs = Array.from({ length: 12 }, (_, i) => ({ handle: `h${i}`, name: `N${i}`, blurb: i % 2 ? `work ${i} — Life: hiking ${i}` : `work ${i}`, vec: [1, 0.1 * i, 0.05 * (12 - i)], lvec: [0.1 * i, 1, 0.02 * i] }));
const light = withVecs.map(({ vec, lvec, ...e }) => e);
// the backfill's ids (personVecId): h:<40 hex of sha256(handle)>:<side>
const vid = (h, side) => `h:${createHash('sha256').update(h).digest('hex').slice(0, 40)}:${side}`;

function fakeIndex({ failQuery = false, failGet = false, metadata = true, extra = [], src = withVecs } = {}) {
  const rows = [...src.flatMap((e) => [{ id: vid(e.handle, 'work'), namespace: 'work', values: e.vec, handle: e.handle }, { id: vid(e.handle, 'life'), namespace: 'life', values: e.lvec, handle: e.handle }]), ...extra];
  const calls = { query: [], get: [] };
  return {
    calls,
    query: async (v, o) => {
      calls.query.push({ ns: o.namespace, topK: o.topK, meta: o.returnMetadata });
      if (failQuery) throw new Error('vectorize down');
      const ms = rows.filter((r) => r.namespace === o.namespace).map((r) => ({ id: r.id, score: cos(v, r.values), ...metadata ? { metadata: { handle: r.handle } } : {} })).sort((a, b) => b.score - a.score).slice(0, o.topK);
      return { matches: ms, count: ms.length };
    },
    getByIds: async (ids) => {
      calls.get.push(ids.length);
      if (failGet) throw new Error('vectorize down');
      return rows.filter((r) => ids.includes(r.id)).map((r) => ({ id: r.id, namespace: r.namespace, values: r.values }));
    },
  };
}
// a person master that must never be read (11-30: the vectors are keyed by handle; most handles have no pid)
function fakeMaster(extra = [], src = withVecs) {
  const rows = [...src.map((e) => ({ pid: `p:${e.handle}`, value: e.handle })), ...extra];
  const calls = [];
  return {
    calls,
    prepare: (sql) => ({ bind: (...vals) => ({ all: async () => {
      calls.push({ sql, n: vals.length });
      assert.ok(vals.length <= 100);
      const col = /AND (pid|value) IN/.exec(sql)[1];
      return { results: rows.filter((r) => vals.includes(r[col])) };
    } }) }),
  };
}
const strip = (r) => ({ ...r, trace: { ...r.trace, ms: 0, rerank_ms: r.trace.rerank_ms === null ? null : 0 } });
const opts = { embedQ: async (ts) => ts.map((t) => /hik/.test(t) ? [0.3, 1, 0.1] : [1, 0.5, 0.2]), kwHits: async () => [] };
const parts = [{ text: 'robot learning', dims: ['interest'], keywords: [], must: true }, { text: 'hiking after talks', side: 'life', dims: ['taste'], keywords: [], must: false }];

test('flag off: stackRank with no pvec is the old path, the fallback never read', async () => {
  let read = 0;
  const env = { AI: { run: async (_m, { contexts }) => ({ response: contexts.map((c, id) => ({ id, score: 0.5 })) }) } };
  for (const ps of [parts, [parts[1]]]) {
    const a = await stackRank(env, withVecs, ps, { ...opts, bgv: [0, 0, 1], tieVec: [1, 1, 0] });
    const b = await stackRank(env, withVecs, ps, { ...opts, bgv: [0, 0, 1], tieVec: [1, 1, 0], pvec: null, pvecFallback: async () => (read++, []), tieHandle: null });
    assert.deepEqual(strip(b), strip(a));
    assert.equal(a.trace.pvec, undefined);
  }
  assert.equal(read, 0);
});

test('on: the lists are the index scores, read on the side namespaces, only for the people listed', async () => {
  const PEOPLE_PVEC = fakeIndex({ extra: [{ id: 'pz:work', namespace: 'work', values: [1, 0.5, 0.2], handle: 'outsider' }] }), PEOPLE_MASTER = fakeMaster();
  const pv = pvecSource({ PEOPLE_PVEC, PEOPLE_MASTER });
  const old = await stackRank({}, withVecs, parts, { ...opts, bgv: [0, 0, 1] });
  const neu = await stackRank({}, light, parts, { ...opts, bgv: [0, 0, 1], pvec: pv, pvecFallback: async () => assert.fail('no fallback') });
  assert.deepEqual(neu.ranked.map((x) => x.e.handle), old.ranked.map((x) => x.e.handle));
  assert.deepEqual(neu.ranked.map((x) => +x.s0.toFixed(9)), old.ranked.map((x) => +x.s0.toFixed(9)));
  assert.ok(!neu.ranked.some((x) => x.e.handle === 'outsider'));
  assert.ok(neu.ranked.every((x) => !x.e.vec));
  assert.equal(neu.trace.pvec, 'index');
  // the work part on "work", the life part on "life", the background once more on "work"; topK 100, no values
  assert.deepEqual(PEOPLE_PVEC.calls.query.map((c) => c.ns).sort(), ['life', 'work', 'work']);
  assert.ok(PEOPLE_PVEC.calls.query.every((c) => c.topK === PVEC.TOP_K && c.topK <= 100 && c.meta !== 'all'));
  assert.deepEqual(namespacesOf('both'), ['work', 'life']);
  // metadata carried the handle: the master is not asked
  assert.equal(PEOPLE_MASTER.calls.length, 0);
});

test('on: a both part takes the closer of work and life per person; recall all reads both namespaces', async () => {
  const PEOPLE_PVEC = fakeIndex(), pv = pvecSource({ PEOPLE_PVEC, PEOPLE_MASTER: fakeMaster() });
  const both = [{ text: 'robot learning', dims: [], keywords: [], must: false }];
  const old = await stackRank({}, withVecs, both, opts), neu = await stackRank({}, light, both, { ...opts, pvec: pv });
  assert.deepEqual(neu.ranked.map((x) => x.e.handle), old.ranked.map((x) => x.e.handle));
  assert.deepEqual(PEOPLE_PVEC.calls.query.map((c) => c.ns), ['work', 'life']);
  PEOPLE_PVEC.calls.query.length = 0;
  await stackRank({}, light, [parts[1]], { ...opts, pvec: pv, recallAll: true });
  assert.deepEqual(PEOPLE_PVEC.calls.query.map((c) => c.ns), ['work', 'life']);
});

test('on: the handle comes from the match\'s metadata and ids are built from handles; the master is never read', async () => {
  const PEOPLE_MASTER = fakeMaster(), PEOPLE_PVEC = fakeIndex(), pv = pvecSource({ PEOPLE_PVEC, PEOPLE_MASTER });
  const m = await pv.near([1, 0.5, 0.2], 'both');
  assert.equal(m.size, 12);
  assert.ok(Math.abs(m.get('h3') - Math.max(cos([1, 0.5, 0.2], withVecs[3].vec), cos([1, 0.5, 0.2], withVecs[3].lvec))) < 1e-9);
  const v = await pv.vectors(['h3', 'h5', 'nobody'], 'life');
  assert.deepEqual([...v.keys()].sort(), ['h3', 'h5']);
  assert.deepEqual(v.get('h3'), withVecs[3].lvec);
  assert.equal(PEOPLE_MASTER.calls.length, 0);
  // a match without its handle in metadata is left out (nothing to map it back to)
  assert.equal((await pvecSource({ PEOPLE_PVEC: fakeIndex({ metadata: false }) }).near([1, 0.5, 0.2], 'work')).size, 0);
  // a person with no pid (an unconfirmed prebuilt bot) is found like anyone else: only the index is bound
  assert.equal(pvecOn({ PEOPLE_PVEC: {}, STACK_PVEC: 'on' }), true);
});

test('on: a failed index call reads everyone with vectors for this search, the same result as the old path', async () => {
  let read = 0;
  const pv = pvecSource({ PEOPLE_PVEC: fakeIndex({ failQuery: true }), PEOPLE_MASTER: fakeMaster() });
  const fb = async (ps) => (read++, ps.map((e) => ({ ...e, ...withVecs.find((x) => x.handle === e.handle) })));
  const old = await stackRank({}, withVecs, parts, opts);
  const neu = await stackRank({}, light, parts, { ...opts, pvec: pv, pvecFallback: fb });
  assert.equal(read, 1);
  assert.equal(neu.trace.pvec, 'fallback');
  assert.deepEqual(neu.ranked.map((x) => x.e.handle), old.ranked.map((x) => x.e.handle));
});

test('on: the life tie band reads only the band\'s work vectors (and the tie person\'s), 20 ids a call', async () => {
  const env = { AI: { run: async (_m, { contexts }) => ({ response: contexts.map((c, id) => ({ id, score: 0.5 })) }) } };
  const many = Array.from({ length: 50 }, (_, i) => ({ handle: `h${i}`, name: `N${i}`, blurb: `x — Life: hiking ${i}`, vec: [1, 0.02 * i, 0.5], lvec: [0.1, 1, 0.001 * i] }));
  const idx = fakeIndex({ src: many }), master = fakeMaster([], many);
  const pv = pvecSource({ PEOPLE_PVEC: idx, PEOPLE_MASTER: master });
  const lp = [parts[1]];
  const ppl = many.map(({ vec, lvec, ...e }) => e);
  // h40 is the tie person: the band follows closeness to their work vector, as the old path with tieVec = h40's vector
  const old = await stackRank(env, many, lp, { ...opts, tieVec: many[40].vec });
  const neu = await stackRank(env, ppl, lp, { ...opts, pvec: pv, tieHandle: 'h40' });
  assert.equal(neu.trace.reranked, true);
  assert.deepEqual(neu.ranked.slice(0, 50).map((x) => x.e.handle), old.ranked.slice(0, 50).map((x) => x.e.handle));
  assert.ok(idx.calls.get.length >= 3 && idx.calls.get.every((n) => n <= 20));
  assert.equal(idx.calls.get.reduce((a, b) => a + b, 0), 50, 'the band (all 50 tie at 0.5) and the tie person, once each');
  // a failed fetch orders the band from memory instead
  const idx2 = fakeIndex({ failGet: true, src: many });
  const fb = async (ps) => ps.map((e) => ({ ...e, vec: (many.find((x) => x.handle === e.handle) || {}).vec, lvec: (many.find((x) => x.handle === e.handle) || {}).lvec }));
  const fbRun = await stackRank(env, ppl, lp, { ...opts, pvec: pvecSource({ PEOPLE_PVEC: idx2, PEOPLE_MASTER: master }), pvecFallback: fb, tieHandle: 'h40' });
  assert.deepEqual(fbRun.ranked.slice(0, 50).map((x) => x.e.handle), old.ranked.slice(0, 50).map((x) => x.e.handle));
});

test("a tie person excluded from the shortlist still orders a life search if Vectorize fails", async () => {
  // Everyone is equally close on hiking. The gathering owner's work is closest to h2, who should be first.
  const people = [[1, 0], [0, 1], [1, 0]].map((vec, i) => ({
    handle: `h${i}`, name: `Attendee ${i}`, blurb: "Life: hiking", vec, lvec: [1, 0],
  }));
  const light = people.map(({ vec, lvec, ...e }) => e);
  const flags = { stack: true, shortlistOnly: true, tieHandle: "h0", parts: [parts[1]] };
  const deps = { presetsAll: async () => ({}) };
  for (const mode of ["off", "healthy", "recall fails", "tie lookup fails"]) {
    let fullReads = 0;
    const env = {
      PEOPLE_PVEC: fakeIndex({ src: people, failQuery: mode === "recall fails", failGet: mode === "tie lookup fails" }),
      PEOPLE_MASTER: fakeMaster([], people),
      RL: { get: async key => {
        if (key === "dir:full") { fullReads++; return people; }
        return key === "dir" ? light : null;
      } },
      AI: { run: async (_model, input) => input.queries
        ? { data: input.queries.map(() => [1, 0]) }
        : { response: input.contexts.map((_, id) => ({ id, score: 0.8 })) } },
    };
    const result = await findPeople(env, { query: "hiking", exclude: ["h0"], flags: { ...flags, pvec: mode !== "off" } }, deps);
    assert.deepEqual(result.shortlist, ["h2", "h1"], mode);
    assert.equal(fullReads, mode === "healthy" ? 0 : 1, mode);
  }
});

test('the asker\'s topic lift: from each topic\'s top 100 when people carry no vectors; unchanged when they do', async () => {
  const pv = pvecSource({ PEOPLE_PVEC: fakeIndex(), PEOPLE_MASTER: fakeMaster() });
  const own = { topics: [{ text: 't', w: 1 }], cities: new Map(), opened: new Set(), met: new Set() }, tv = [[1, 0.5, 0.2]];
  const tl = await pvecTopicLift(pv, own, tv);
  for (const i of [0, 5, 11]) assert.ok(Math.abs(ownLift(own, tv, light[i], tl) - ownLift(own, tv, withVecs[i])) < 1e-9);
  assert.equal(ownLift(own, tv, withVecs[3], new Map([['h3', 99]])), ownLift(own, tv, withVecs[3]));
  assert.equal(await pvecTopicLift(pvecSource({ PEOPLE_PVEC: fakeIndex({ failQuery: true }), PEOPLE_MASTER: fakeMaster() }), own, tv), null);
});

test('the flag: STACK_PVEC = "on" with both bindings; the compare\'s pvec true|false decides one search', () => {
  const b = { PEOPLE_PVEC: {}, PEOPLE_MASTER: {} };
  assert.equal(pvecOn({ ...b, STACK_PVEC: 'on' }), true);
  assert.equal(pvecOn({ ...b }), false);
  assert.equal(pvecOn({ STACK_PVEC: 'on', PEOPLE_MASTER: {} }), false);
  assert.equal(pvecOn({ ...b, STACK_PVEC: 'on' }, { pvec: false }), false);
  assert.equal(pvecOn({ ...b }, { pvec: true }), true);
  assert.equal(pvecOn({ PEOPLE_PVEC: {} }, { pvec: true }), true, 'the master is not needed');
  assert.equal(pvecOn({}, { pvec: true }), false);
});

test('staging only: the binding and the flag are in wrangler.staging.toml, in no other config', () => {
  const st = rd('wrangler.staging.toml');
  // off until the user sees the old-vs-new eval; the compare reads the index without the flag
  assert.match(st, /^STACK_PVEC = "off"$/m);
  assert.match(st, /\[\[vectorize\]\]\nbinding = "PEOPLE_PVEC"\nindex_name = "people-persons-staging"/);
  for (const f of ['wrangler.toml', 'wrangler.harness.toml', 'wrangler.test.toml']) {
    let s = '';
    try { s = rd(f); } catch { continue; }
    assert.doesNotMatch(s, /STACK_PVEC|PEOPLE_PVEC|people-persons/, f);
  }
});

test('find: the light directory only with the stack and the flag on; the full one otherwise and when dir is unreadable', () => {
  const disc = rd('network/discovery.js'), admin = rd('admin-tools-http-routes.js');
  assert.match(disc, /const pv = \(flags\.stack === true \|\| stackOn\(env, self\)\) && pvecOn\(env, flags\) \? pvecSource\(env\) : null;/);
  assert.match(disc, /const pvDir = pv \? await env\.RL\.get\("dir", "json"\)/);
  assert.match(disc, /const dirAll = pvDir \|\| await dirFullRead\(env\), askerName/);
  assert.match(disc, /\.\.\.pvDir \? \{ pvecSrc: pv, pvecFallback \} : \{\}/);
  // the compare takes pvec on staging only
  assert.match(admin, /\.\.\.env\.RELAY_ENV === "staging" && typeof b\.pvec === "boolean" \? \{ pvec: b\.pvec \} : \{\}/);
});

// 11-30, networking's eval: for "PyTorch Geometric" the one person who fits was 2nd in memory and outside the 70 with the
// index, his keyword hits the same: the index's top 100 per namespace had cut his vector score
test('on: a keyword hit outside the index\'s top 100 keeps its exact vector score, fetched by id', async () => {
  const crowd = Array.from({ length: 100 }, (_, i) => ({ handle: `c${i}`, name: `C${i}`, blurb: `graph work ${i}`, vec: [1, 0.001 * i, 0], lvec: [0, 1, 0] }));
  const pyg = { handle: 'pyg', name: 'L', blurb: 'PyTorch Geometric maintainer', vec: [1, 0.2, 0.05], lvec: [0, 1, 0.1] };
  const all = [...crowd, pyg], src = all.map((e, i) => ({ ...e, handle: e.handle }));
  const idx = fakeIndex({ src }), master = fakeMaster([], src);
  const kwHits = async () => ['pyg', 'c5'];
  const part = [{ text: 'PyTorch Geometric', dims: ['interest'], keywords: ['PyTorch Geometric'], must: true }];
  const o = { embedQ: async () => [[1, 0, 0]], kwHits, bgv: [0, 0, 1] };
  const old = await stackRank({}, all, part, o);
  const at = (r) => r.ranked.findIndex((x) => x.e.handle === 'pyg');
  // the index alone never returns him: 100 people are closer on "work"
  const top = (await idx.query([1, 0, 0], { topK: 100, namespace: 'work' })).matches.map((m) => m.metadata.handle);
  assert.ok(!top.includes('pyg'));
  idx.calls.query.length = 0;
  const neu = await stackRank({}, all.map(({ vec, lvec, ...e }) => e), part, { ...o, pvec: pvecSource({ PEOPLE_PVEC: idx, PEOPLE_MASTER: master }), pvecFallback: async () => assert.fail('no fallback') });
  assert.equal(at(neu), at(old));
  assert.ok(Math.abs(neu.ranked[at(neu)].s0 - old.ranked[at(old)].s0) < 1e-12);
  assert.equal(neu.trace.pvec_kw_fetched, 1, 'c5 came back from the index; only pyg is fetched');
  assert.deepEqual(idx.calls.get, [1]);
  // a failed fetch: the in-memory path for this search, the same order
  const fb = async (ps) => ps.map((e) => ({ ...e, ...all.find((x) => x.handle === e.handle) }));
  const bad = await stackRank({}, all.map(({ vec, lvec, ...e }) => e), part, { ...o, pvec: pvecSource({ PEOPLE_PVEC: fakeIndex({ src, failGet: true }), PEOPLE_MASTER: master }), pvecFallback: fb });
  assert.equal(bad.trace.pvec, 'fallback');
  assert.deepEqual(bad.ranked.map((x) => x.e.handle), old.ranked.map((x) => x.e.handle));
});

test('on: the keyword hits fetched are capped at PVEC.KW_N a search, best keyword rank first', async () => {
  const many = Array.from({ length: 320 }, (_, i) => ({ handle: `k${i}`, name: `K${i}`, blurb: 'x', vec: [1, 0.001 * i, 0], lvec: [0, 1, 0] }));
  const idx = fakeIndex({ src: many }), master = fakeMaster([], many);
  const hits = many.slice(100).map((e) => e.handle).reverse();
  const r = await stackRank({}, many.map(({ vec, lvec, ...e }) => e), [{ text: 'x', dims: ['interest'], keywords: ['x'], must: false }], { embedQ: async () => [[1, 0, 0]], kwHits: async () => hits, pvec: pvecSource({ PEOPLE_PVEC: idx, PEOPLE_MASTER: master }) });
  assert.equal(r.trace.pvec_kw_fetched, PVEC.KW_N);
  assert.ok(idx.calls.get.every((n) => n <= 20));
  assert.equal(idx.calls.get.reduce((a, b) => a + b, 0), PVEC.KW_N);
});

// 11-30, networking's re-check after #315: the PyTorch Geometric miss was by meaning alone (no keyword hit, about rank
// 100-200 on the part's vector); each part is also read from its phrases' vectors, all queries at once
function semanticFixture() {
  const crowd = Array.from({ length: 100 }, (_, i) => ({ handle: `s${i}`, name: `S${i}`, blurb: 'graphs', vec: [1, 0.001 * i, 0], lvec: [0, 0, 1] }));
  const geo = { handle: 'geo', name: 'G', blurb: 'geometric deep learning on graphs', vec: [0.6, 0.8, 0], lvec: [0, 0, 1] };
  return { all: [...crowd, geo], src: [...crowd, geo] };
}
const geoPart = [{ text: 'PyTorch Geometric', dims: ['interest'], keywords: ['geometric deep learning'], must: true }];
const geoEmbed = (seen) => async (ts) => (seen.push(ts), ts.map((t) => /deep learning/.test(t) ? [0, 1, 0] : [1, 0, 0]));

test('on: someone outside the part vector\'s top 100 but inside a phrase vector\'s top 100 is recalled, no keyword hit', async () => {
  const { all, src } = semanticFixture(), idx = fakeIndex({ src }), seen = [];
  assert.ok(!(await idx.query([1, 0, 0], { topK: 100, namespace: 'work' })).matches.some((m) => m.metadata.handle === 'geo'));
  idx.calls.query.length = 0;
  const r = await stackRank({}, all.map(({ vec, lvec, ...e }) => e), geoPart, { embedQ: geoEmbed(seen), kwHits: async () => [], pvec: pvecSource({ PEOPLE_PVEC: idx, PEOPLE_MASTER: fakeMaster([], src) }), pvecFallback: async () => assert.fail('no fallback') });
  const g = r.ranked.find((x) => x.e.handle === 'geo');
  assert.ok(g.s0 > 0, 'in the vector list, not only in the rest');
  assert.deepEqual(seen, [['PyTorch Geometric', 'geometric deep learning']], 'parts and phrases embedded in one call');
  assert.equal(r.trace.pvec_queries, 2);
  assert.equal(idx.calls.query.length, 2);
  assert.equal(r.trace.pvec_recall, 101);
  assert.equal(r.trace.pvec_kw_fetched, 0);
  assert.deepEqual(idx.calls.get, []);
});

test('on: a keyword hit the phrase recall already has is not fetched again', async () => {
  const { all, src } = semanticFixture(), idx = fakeIndex({ src });
  const r = await stackRank({}, all.map(({ vec, lvec, ...e }) => e), geoPart, { embedQ: geoEmbed([]), kwHits: async () => ['geo'], pvec: pvecSource({ PEOPLE_PVEC: idx, PEOPLE_MASTER: fakeMaster([], src) }) });
  assert.equal(r.trace.pvec_kw_fetched, 0);
  assert.deepEqual(idx.calls.get, []);
});

test('caps: at most PVEC.EXTRA_Q phrases, taken from the parts in turn, none equal to a part or to each other; KW_N is 60', () => {
  assert.equal(PVEC.EXTRA_Q, 6);
  assert.equal(PVEC.KW_N, 60);
  const ps = [{ text: 'a b', keywords: ['k1', 'k2', 'k3', 'A B'] }, { text: 'c', keywords: ['K1', 'm1', 'm2', 'm3'] }, { text: 'd', keywords: ['n1', 'n2'] }];
  assert.deepEqual(pvecPhrases(ps), [{ part: 0, text: 'k1' }, { part: 2, text: 'n1' }, { part: 0, text: 'k2' }, { part: 1, text: 'm1' }, { part: 2, text: 'n2' }, { part: 0, text: 'k3' }]);
  assert.deepEqual(pvecPhrases([{ text: 'x', keywords: [] }]), []);
});

test('on: every index query of a search is in flight at once; a failed phrase query falls back', async () => {
  const { all, src } = semanticFixture(), base = fakeIndex({ src });
  let open = 0, most = 0;
  const idx = { ...base, query: async (v, o) => { open++; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 5)); open--; return base.query(v, o); } };
  const ps = [{ ...geoPart[0] }, { text: 'hiking', side: 'life', dims: ['taste'], keywords: ['trail running'], must: false }];
  const r = await stackRank({}, all.map(({ vec, lvec, ...e }) => e), ps, { embedQ: async (ts) => ts.map(() => [1, 0.5, 0.2]), kwHits: async () => [], bgv: [0, 0, 1], pvec: pvecSource({ PEOPLE_PVEC: idx, PEOPLE_MASTER: fakeMaster([], src) }) });
  // two parts (work, life), two phrases (work, life), the background (work)
  assert.equal(r.trace.pvec_queries, 5);
  assert.equal(most, 5);
  const bad = { ...base, query: async (v, o) => { if (v[1] === 1) throw new Error('vectorize down'); return base.query(v, o); } };
  let read = 0;
  const fb = async (ps2) => (read++, ps2.map((e) => ({ ...e, ...all.find((x) => x.handle === e.handle) })));
  const f = await stackRank({}, all.map(({ vec, lvec, ...e }) => e), geoPart, { embedQ: geoEmbed([]), kwHits: async () => [], pvec: pvecSource({ PEOPLE_PVEC: bad, PEOPLE_MASTER: fakeMaster([], src) }), pvecFallback: fb });
  assert.equal(f.trace.pvec, 'fallback');
  assert.equal(read, 1);
  const old = await stackRank({}, all, geoPart, { embedQ: geoEmbed([]), kwHits: async () => [] });
  assert.deepEqual(f.ranked.map((x) => x.e.handle), old.ranked.map((x) => x.e.handle));
});
