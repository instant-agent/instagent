// 11-26 (testing, simdaniel: "Sydney, hiking or climbing after talks" showed table tennis, astronomy, skating and cycling;
// of 53 Sydney people whose own line says hiking or climbing, the best ranked 148th and Kai Yun 1031st, the closest 70
// read): the life line after "Life:" gets a vector of its own and a search reads each person by the closer of the two
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lifeOf, lifeKey, lifeVecOf, entryPacked, dirLifeNow } from '../../relink-relay/live/dir-store.js';
import { discoveryFixture } from './support/discovery.mjs';

const kai = { handle: 'kai', name: 'Kai', blurb: 'PhD student, safe RL for humanoids. — safe RL, CBF — Life: Kendo, scuba diving, rock climbing.' };

test('life line: read from the line, packed with a key of its text, dropped once the line changes', () => {
  assert.equal(lifeOf(kai), 'Kendo, scuba diving, rock climbing.');
  assert.equal(lifeOf({ blurb: 'no life here' }), '');
  const lv = Array.from({ length: 8 }, (_, i) => i / 8);
  const e = entryPacked(kai, [1, 0, 0, 0, 0, 0, 0, 0], lv);
  assert.ok(e.l8 && e.ls && e.lk === lifeKey(lifeOf(kai)));
  assert.ok(Math.abs(lifeVecOf(e)[7] - 7 / 8) < 0.01);
  // kept through an edit that leaves the line, dropped by one that changes it
  assert.equal(entryPacked({ ...e, name: 'Kai Y' }).l8, e.l8);
  const changed = entryPacked({ ...e, blurb: 'PhD student — Life: chess.' });
  assert.equal(changed.l8, undefined);
  assert.equal(lifeVecOf({ ...e, blurb: 'PhD student — Life: chess.' }), null);
  assert.equal(entryPacked({ handle: 'x', blurb: 'work only' }, [1], [1]).l8, undefined, 'no life line, no life vector');
});

test('a hobby search reaches the person whose life line says it; a work search keeps its order', async () => {
  // work vectors all near the work query; only the climber's life vector is near the hobby query
  const people = [
    { handle: 'w1', vec: [1, 0.05, 0] }, { handle: 'w2', vec: [1, 0.04, 0] }, { handle: 'w3', vec: [1, 0.03, 0] },
    { handle: 'kai', vec: [1, 0.3, 0.05], lvec: [0, 0, 1] },
  ];
  const embed = (t) => /climb/.test(t) ? [0, 0, 1] : [1, 0, 0];
  const { search } = discoveryFixture(people, { embed });
  assert.equal((await search({ query: 'hiking or climbing in Sydney' })).shortlist[0].handle, 'kai');
  assert.deepEqual((await search({ query: 'safe RL' })).shortlist.map((x) => x.handle), ['w3', 'w2', 'w1', 'kai']);
});

test('life vectors for rows already there: one publish, a row whose line changed meanwhile left alone', async () => {
  const rows = new Map([['dr:kai', entryPacked(kai, [1, 0])], ['dr:bo', entryPacked({ handle: 'bo', blurb: 'x — Life: chess' }, [0, 1])]]);
  const st = { get: async (k) => rows.get(k), put: async (k, v) => (typeof k === 'string' ? rows.set(k, v) : Object.entries(k).forEach(([a, b]) => rows.set(a, b))), list: async ({ prefix }) => new Map([...rows].filter(([k]) => k.startsWith(prefix))), delete: async (k) => rows.delete(k) };
  rows.set('dr-seeded', 'x'); rows.set('dr-order', ['kai', 'bo']);
  const kv = new Map([['dir', '[1,2]']]), env = { RL: { get: async (k, t) => (t === 'json' ? JSON.parse(kv.get(k) || 'null') : kv.get(k)), put: async (k, v) => kv.set(k, v) } };
  const n = await dirLifeNow(env, [{ handle: 'kai', lk: lifeKey(lifeOf(kai)), lvec: [0, 1] }, { handle: 'bo', lk: 'stale', lvec: [1, 0] }], st);
  assert.equal(n, 1);
  assert.ok(rows.get('dr:kai').l8);
  assert.equal(rows.get('dr:bo').l8, undefined);
  const pub = JSON.parse(kv.get('dir:full'));
  assert.ok(pub.find((e) => e.handle === 'kai').l8);
  assert.equal(JSON.parse(kv.get('dir')).find((e) => e.handle === 'kai').l8, undefined, 'the light directory carries no vectors');
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('const [vec, lvec] = await embedDocs(env, life ? [summary, life] : [summary]);'));
});
