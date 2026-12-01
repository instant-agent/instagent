// 11-23 (the three-round attribution, A; the user: "用通用机制修，不要一个个加正则"): a people search's conditions are
// checked person by person by one model call, against attributes made once from each profile; no code per condition
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAttrs, conditionsOf, findVerify } from '../../relink-relay/live/network/discovery.js';
import { discoveryFixture } from './support/discovery.mjs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const env = (kv = new Map()) => ({ RL: { get: async (k, t) => (t === 'json' ? JSON.parse(kv.get(k) || 'null') : kv.get(k)), put: async (k, v) => kv.set(k, v) } });

test('every hard condition the judge holds becomes a line; the topic is never one (11-28 walk 2.2)', () => {
  assert.deepEqual(conditionsOf({ topic: 'agent memory', city: 'Sydney', seniority: 'leads a team', exclude: ['students'], other: ['status: job seeking'] }),
    ['attends or presents at NeurIPS 2026 in Sydney', 'seniority: leads a team', 'is not students', 'status: job seeking']);
  assert.deepEqual(conditionsOf({ topic: 'robot RL' }), []);
  assert.deepEqual(conditionsOf({ topic: 'RL', city: '亚特兰大', seniority: 'PhD student' }, { noCity: true }), ['seniority: PhD student']);
  assert.deepEqual(conditionsOf({ topic: 'RL', city: '悉尼', other: ['based_in: US'] }), ['attends or presents at NeurIPS 2026 in Sydney', 'lives or works in US (where they are based, not where they attend NeurIPS)']);
  assert.deepEqual(conditionsOf(null), []);
});

test('each person is checked against each condition, with their attributes and the phrase that says them', async () => {
  const seen = [];
  const verify = async (e, msgs) => { seen.push(msgs[1].content); return { people: [{ handle: '@ann', v: ['yes', 'yes'] }, { handle: 'bo', v: ['no', 'yes'] }, { handle: 'cy', v: ['yes', 'unknown'] }] }; };
  const kv = new Map([['attr:ann', JSON.stringify({ city: 'Sydney', city_ev: 'presents in Sydney', stage: 'industry', stage_ev: 'research engineer at X' })]]);
  const v = await findVerify(env(kv), [{ handle: 'ann', name: 'Ann' }, { handle: 'bo', name: 'Bo', city: 'Atlanta' }, { handle: 'cy', name: 'Cy' }], ['attends or presents at NeurIPS 2026 in Sydney', 'is not students'], verify);
  assert.deepEqual([...v.entries()], [['ann', ['yes', 'yes']], ['bo', ['no', 'yes']], ['cy', ['yes', 'unknown']]]);
  assert.match(seen[0], /1\. attends or presents at NeurIPS 2026 in Sydney\n2\. is not students/);
  assert.match(seen[0], /@ann \| Ann .*attributes: city=Sydney \("presents in Sydney"\); stage=industry/);
  assert.match(seen[0], /@bo \| Bo .*conference city \(directory\): Atlanta/);
});

test('a narrow city search continues past the first forty and only returns verified people', async () => {
  const people = Array.from({ length: 42 }, (_, i) => ({ handle: 'p' + i, city: 'Sydney', vec: [1] }));
  people.push({ handle: 'other-city', city: 'Paris' }, { handle: 'unsure-city' });
  const checked = [];
  const { search, retrieved } = discoveryFixture(people, { llmJSON: async (_, messages) => {
    const handles = [...messages[1].content.matchAll(/^@(\S+) /gm)].map((match) => match[1]);
    checked.push(...handles);
    return { people: handles.map((handle) => ({ handle, v: [handle === 'p41' || handle === 'unsure-city' ? 'yes' : 'no'] })) };
  } });
  const result = await search({ query: 'systems', flags: { filters: { city: 'Sydney', seniority: 'lead' } } });
  assert.deepEqual(retrieved.map(({ h }) => h), ['p41']);
  assert.equal(checked.length, 43);
  assert.equal(result.outcome.meet_all, 1);
  assert.equal(result.outcome.cannot_tell, 1);
});

test('attributes are made once per profile and kept until it changes', async () => {
  let calls = 0;
  const extract = async () => { calls++; return { people: [{ handle: 'ann', city: 'Sydney', city_ev: 'in Sydney', stage: 'student', stage_ev: 'PhD student', seeking: '', offering: '', location: '', location_ev: '' }] }; };
  const kv = new Map(), e = env(kv);
  assert.deepEqual(await buildAttrs(e, [{ handle: 'ann', name: 'Ann', blurb: 'PhD student, presents in Sydney' }], false, extract), { made: 1, kept: 0, failed: 0 });
  assert.equal(JSON.parse(kv.get('attr:ann')).stage, 'student');
  assert.deepEqual(await buildAttrs(e, [{ handle: 'ann', name: 'Ann', blurb: 'PhD student, presents in Sydney' }], false, extract), { made: 0, kept: 1, failed: 0 });
  assert.equal(calls, 1);
});

test('background widens the ranking and reaches the picker without becoming a condition', async () => {
  const people = [{ handle: 'nearer', vec: [1, 0] }, { handle: 'by-background', vec: [0.9, 0.4] }];
  const { search, prompts } = discoveryFixture(people, { embed: (text) => text === 'background' ? [0, 1] : [1, 0] });
  const trace = {};
  const options = { query: 'main query', flags: { background: 'background', trace } };
  assert.equal((await search({ query: options.query })).shortlist[0].handle, 'nearer');
  assert.equal((await search(options)).shortlist[0].handle, 'by-background');
  assert.match(prompts[1][1].content, /not a condition, never quote or mention it\): background/);
  assert.deepEqual(trace.find.conditions, []);
  assert.ok(trace.find.background);
});

test('a student condition uses their own recorded stage; missing stage stays uncertain', async () => {
  const people = ['student', 'lead', 'unknown'].map((handle) => ({ handle }));
  const values = { 'attr:student': { stage: 'student' }, 'attr:lead': { stage: 'industry' } };
  const { search, retrieved } = discoveryFixture(people, { values });
  const trace = {};
  const result = await search({ query: 'RL', flags: { filters: { student: 'no' }, trace } });
  assert.deepEqual(retrieved.map(({ h }) => h), ['lead']);
  assert.equal(result.outcome.cannot_tell, 1);
  assert.equal(trace.find.student, 'no');
  assert.deepEqual(trace.find.filter_keys, ['student']);
  assert.equal(trace.find.checked.of, 3);
  assert.equal(trace.find.checked.meet_all, 1);
  assert.deepEqual(conditionsOf({ topic: 'RL', student: 'no' }, { noCity: true }), []);
  assert.deepEqual(conditionsOf({ topic: 'RL', student: 'no' }), ['is not a student now']);
});
