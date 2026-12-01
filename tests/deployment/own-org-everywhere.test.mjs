import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orgPairGate, dirAff } from '../../relink-relay/live/network/own-org.js';
import { mayShow, rankGathersByStack } from '../../relink-relay/live/network/gather-suggest.js';

// 11-28, main for the user: the two-way own-organisation setting wherever people are put in front of someone
const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const match = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
const env = (set) => ({ RL: { get: async () => set } });
const dir = [{ handle: 'a', affiliation: 'Alibaba' }, { handle: 'b', affiliation: 'Alibaba Group · Qwen' }, { handle: 'c', affiliation: 'MIT' }];

test('pair gate: either side on and the same organisation keeps them apart, both ways', async () => {
  const ok = await orgPairGate(env({ a: { at: 1 } }), dirAff(dir));
  assert.equal(ok('a', 'b'), false); assert.equal(ok('b', 'a'), false);
  assert.equal(ok('a', 'c'), true); assert.equal(ok('b', 'c'), true);
  const off = await orgPairGate(env({}), dirAff(dir));
  assert.equal(off('a', 'b'), true);
});

test('gathering suggestions: an owner with it on is not suggested to their colleagues, nor the other way', async () => {
  const ok = await orgPairGate(env({ a: { at: 1 } }), dirAff(dir)), e = { QUIET_SENDERS: '' };
  const g = { id: 'g1', owner: 'a', members: [], invited: [], skipped: [] };
  assert.equal(!!mayShow(e, g, 'b', Date.now(), ok), false);
  assert.equal(!!mayShow(e, g, 'c', Date.now(), ok), true);
  const g2 = { id: 'g2', owner: 'b', members: [], invited: [], skipped: [] };
  assert.equal(!!mayShow(e, g2, 'a', Date.now(), ok), false);
  assert.deepEqual(rankGathersByStack(e, [g], 'b', () => ['b'], Date.now(), ok), []);
});

test('proactive matching, viewed, Summon invites and Mutuals-first all hold it', () => {
  assert.match(match, /orgOk = await orgPairGate\(env, dirAff\(full\)\), off = \(a, b\) => offOne\(a, b\) \|\| offOne\(b, a\) \|\| !orgOk\(a, b\);/);
  assert.match(idx, /invitable: isQuiet\(env, r\.handle\) === qMe && orgOk\(h, r\.handle\)/);
  assert.match(idx, /mayReach: h => orgOk\(me\.pk, h\) && /);
  assert.match(idx, /\(await orgOkP\)\(me\.pk, it\.other\)/);
  assert.match(idx, /rankGathersByStack\(env, gs, h, \(g\) => cands\.get\(g\.id\), Date\.now\(\), orgOk\)/);
});
