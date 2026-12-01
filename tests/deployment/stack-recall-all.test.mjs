import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stackRank } from '../../relink-relay/live/network/find-stack.js';

// 11-28, the user: "突然整片只要有的就应该去碰呀": recall from the whole person, ranking still by the asked side
const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
const people = [{ handle: 'w', vec: [1, 0], blurb: 'coffee-cooling demo' }, { handle: 'l', vec: [0, 1], lvec: [0.9, 0.1], blurb: 'x — Life: coffee' }];
const part = [{ side: 'life', text: 'pour-over coffee', dims: ['taste'], keywords: [], must: true }];
const opts = { embedQ: async () => [[1, 0]], kwHits: async () => [] };

test('side recall: a life part reads the life vector only', async () => {
  const r = await stackRank({}, people, part, opts);
  assert.deepEqual(r.trace.parts[0].side, 'life');
  assert.equal(r.trace.recall, undefined);
  assert.equal(r.ranked[0].e.handle, 'l');
  assert.equal(r.ranked[1].s0, 0);
});

test('recall all: the same life part also reaches someone through their work vector', async () => {
  let col = null;
  const r = await stackRank({}, people, [{ ...part[0], keywords: ['coffee'] }], { ...opts, kwHits: async (_k, c) => (col = c, []), recallAll: true });
  assert.equal(r.trace.recall, 'all');
  assert.equal(col, '');
  assert.ok(r.ranked.find((x) => x.e.handle === 'w').s0 > 0);
});

test('the switch: STACK_RECALL=all or recall "all" from the compare; the index gets every dimension but the quiet ones', () => {
  assert.match(disc, /flags\.recall === "all" \|\| \(flags\.recall !== "side" && String\(env\.STACK_RECALL \|\| ""\)\.trim\(\)\.toLowerCase\(\) === "all"\)/);
  assert.match(disc, /dims: recallAll \? RECALL_DIMS : sideDims\(p\)/);
  assert.match(disc, /const RECALL_DIMS = INDEX_DIMS\.filter\(\(d\) => !QUIET_DIMS\.includes\(d\) && !QUERY_ONLY_DIMS\.includes\(d\)\)/);
});
