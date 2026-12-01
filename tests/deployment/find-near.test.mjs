import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { conditionsOf } from '../../relink-relay/live/network/discovery.js';
import { orgsOf, sameOrg, ownOrgGate, setNoOrg, noOrgSet, NOORG_KEY } from '../../relink-relay/live/network/own-org.js';
import { mergeFilters, needOf, standingOf, underStanding, normFilters } from '../../relink-relay/live/ctx-judge.js';

// 11-28 walk 2.2: "Hand-drip coffee — anyone else?" found 0 of the coffee lovers the stack ranked first
const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
const judge = readFileSync(new URL('../../relink-relay/live/ctx-judge.js', import.meta.url), 'utf8');
const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a soft ask is never a check after ranking: no topic line, whatever else is in force', () => {
  assert.deepEqual(conditionsOf({ topic: 'hand-drip coffee', exclude: ['recruiters'] }, { noCity: true }), ['is not recruiters']);
  assert.deepEqual(conditionsOf({ topic: 'hand-drip coffee', no_own_org: true }, { noCity: true }), []);
  assert.ok(!/their own work is about: \$\{/.test(disc));
});

test('own organisation in a search\'s filters is carried as a field, never as words; the judge never writes it (it is the account setting)', () => {
  const f = mergeFilters({ topic: 'coffee' }, { add: { no_own_org: true } });
  assert.equal(f.no_own_org, true);
  assert.match(needOf(f), /not people of your own organisation/);
  assert.ok(standingOf({ no_own_org: true }));
  assert.equal(underStanding({ topic: 'coffee' }, { no_own_org: true }).no_own_org, true);
  assert.equal(mergeFilters(f, { drop: ['no_own_org'] }).no_own_org, undefined);
  assert.deepEqual(normFilters({ no_own_org: true }).other, []);
  assert.match(judge, /leaving out people of their own organisation is never a condition of the search: it is their account setting \(set_own_org\)/);
});

test('same organisation from the affiliation field', () => {
  assert.deepEqual(orgsOf('Alibaba · Qwen'), ['alibaba', 'qwen']);
  assert.ok(sameOrg('Alibaba · Qwen', 'Qwen, Alibaba Group'));
  assert.ok(sameOrg('Google', 'Google DeepMind'));
  assert.ok(!sameOrg('University of Oxford', 'University of Cambridge'));
  assert.ok(!sameOrg('', 'Alibaba'));
});

const people = [{ handle: 'b', affiliation: 'Alibaba Group' }, { handle: 'c', affiliation: 'MIT CSAIL' }];
test('two-way, asker side: A has it on, A does not see B of the same organisation', () => {
  const ok = ownOrgGate({ asker: 'a', askerAff: 'Alibaba', set: { a: { at: 1 } } });
  assert.deepEqual(people.filter(ok).map((x) => x.handle), ['c']);
  const once = ownOrgGate({ asker: 'a', askerAff: 'Alibaba', askerOn: true, set: {} });
  assert.deepEqual(people.filter(once).map((x) => x.handle), ['c']);
});
test('two-way, other side: A has it on, B searching does not see A', () => {
  const ok = ownOrgGate({ asker: 'b', askerAff: 'Alibaba Group', set: { a: { at: 1 } } });
  assert.deepEqual([{ handle: 'a', affiliation: 'Alibaba' }, { handle: 'c', affiliation: 'MIT' }].filter(ok).map((x) => x.handle), ['c']);
  const off = ownOrgGate({ asker: 'b', askerAff: 'Alibaba Group', set: {} });
  assert.equal([{ handle: 'a', affiliation: 'Alibaba' }].filter(off).length, 1);
});

test('the setting is kept by handle and lifted', async () => {
  const kv = new Map(), env = { RL: { get: async (k) => JSON.parse(kv.get(k) || 'null'), put: async (k, v) => kv.set(k, v) } };
  await setNoOrg(env, 'A', true, 'not people from my company');
  assert.equal((await noOrgSet(env)).a.words, 'not people from my company');
  await setNoOrg(env, 'a', false);
  assert.deepEqual(await noOrgSet(env), {});
  assert.equal(NOORG_KEY, 'dir:noorg');
});

test('retrieval holds it before ranking, and the set_own_org tool sets it (11-29, the user: 在库内查表的条件, not a prompt condition)', () => {
  assert.match(disc, /&& orgOk\(e\)\)/);
  assert.match(disc, /askerOn: flags\.filters\?\.no_own_org === true, set: await noOrgSet\(env\)/);
  assert.match(idx, /- set_own_org \{on: true\|false\} \(a setting on their account/);
  assert.match(idx, /case "set_own_org": \{[\s\S]{0,600}await setNoOrg\(env, own, on,/);
  assert.match(idx, /\|set_reach\|set_own_org\|welcome\|/);
  assert.match(idx, /if \(me && \(await noOrgSet\(env\)\)\[me\]\) lines\.push\("Their setting: people of their own organisation are left out/);
  assert.ok(!/judge0\?\.standing\) try \{\s*const sa = judge0\.standing\.add/.test(idx));
});

test('a kept condition is named with its words, never "your rules"', () => {
  assert.match(judge, /never "your rules" or "the rules you set" without saying which/);
});
