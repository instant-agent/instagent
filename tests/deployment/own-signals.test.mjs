// 11-25 (the user: "基于人的持续行为做更好的networking 推荐？换设备的应该按用户归一"): a people search reads the asker's own
// person log (ownSignals) for the asker's own list only: topics and cities they kept asking about lift people a little,
// someone already opened goes a little down, someone they already asked to meet is left out. Nothing in anyone's log
// changes what anyone else is shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownWeights, ownLift, OWN } from '../../relink-relay/live/network/discovery.js';
import { discoveryFixture } from './support/discovery.mjs';

const T = Date.parse('2026-11-25T12:00:00Z'), DAY = 864e5;

test('own weights: fade from when each was last searched, the largest counts 1, cities and people read as handles', () => {
  const w = ownWeights({
    topics: [{ value: 'agent memory', weight: 4, last: T }, { value: 'robot RL', weight: 4, last: T - 3 * DAY }, { value: 'old thing', weight: 4, last: T - 30 * DAY }],
    conditions: [{ value: 'city:Sydney', weight: 2, last: T }, { value: 'student:no', weight: 2, last: T }],
    interested_in: [{ handle: 'Bob', opens: 2 }], asked_to_meet: ['Cat'],
  }, T);
  assert.deepEqual(w.topics.map((t) => [t.text, +t.w.toFixed(2)]), [['agent memory', 1], ['robot RL', 0.5]], 'a 30-day-old topic is gone, 3 days is half');
  assert.deepEqual([...w.cities], [['sydney', 1]]);
  assert.deepEqual([...w.opened], ['bob']);
  assert.deepEqual([...w.met], ['cat']);
  assert.equal(ownWeights(null), null);
  assert.equal(ownLift(null, [], { handle: 'x' }), 0);
});

test('own signals: a kept topic and city lift someone, the opened go down, someone asked to meet is left out', async () => {
  const people = [
    { handle: 'plain', vec: [1, 0, 0] },
    { handle: 'topic', vec: [0.98, 0.2, 0] },
    { handle: 'opened', vec: [1, 0, 0] },
    { handle: 'met', vec: [1, 0, 0] },
  ];
  const embed = (t) => t === 'agent memory' ? [0, 1, 0] : [1, 0, 0];
  const { search } = discoveryFixture(people, { embed });
  const base = (await search({ query: 'q' })).shortlist.map((x) => x.handle);
  assert.ok(base.includes('met'));
  const own = ownWeights({ topics: [{ value: 'agent memory', weight: 1, last: Date.now() }], interested_in: [{ handle: 'opened' }], asked_to_meet: ['met'] });
  const trace = {};
  const got = (await search({ query: 'q', flags: { own, trace } })).shortlist.map((x) => x.handle);
  assert.equal(got[0], 'topic');
  // someone they already asked to meet is still found (11-30, the user's rule through testing: a hit in a new context is
  // still a hit); their state goes with the result
  assert.ok(got.includes('met'));
  assert.ok(got.indexOf('opened') > got.indexOf('plain'));
  const { order, ...counts } = trace.find.own;
  assert.deepEqual(counts, { topics: 1, cities: 0, opened: 1, met: 1 });
  // the trace shows where the lift moved people: rank before and after it, the opened one marked
  const at = Object.fromEntries(order.map((r) => [r.h, r]));
  assert.equal(at.topic.after, 1);
  assert.ok(at.topic.before > 1 && at.topic.lift > 0);
  assert.ok(at.opened.opened && at.opened.lift < 0 && at.opened.after > at.opened.before);
  assert.ok(at.met);
  assert.ok(OWN.TOPIC < 0.2, 'a nudge, never above what the query itself says');
});

// the one rule: the asker's log only, and the same asker gets the same list whatever anyone else did
test('own signals: only the asker\'s log is read, and Y\'s list does not change with what X opened or asked', async () => {
  const people = ['xian', 'yan', 'p1', 'p2', 'p3'].map((handle, i) => ({ handle, vec: [1, i / 10] }));
  const logs = new Map([['yan', { topics: [], interested_in: [] }]]), read = [];
  const CONTACT = { idFromName: (n) => n, get: (id) => ({ plogSignals: async (h) => { read.push([id, h]); return logs.get(h) || null; } }) };
  const reach = (self) => ({ asker: { self, events: [] }, names: ['NeurIPS'], pool: people.filter((p) => p.handle !== self).map((p) => ({ ...p })), grants: Object.fromEntries(people.map((p) => [p.handle, { shared: [] }])) });
  const { search } = discoveryFixture(people, { bindings: { PERSON_LOG: 'on', CONTACT } });
  const run = async () => (await search({ query: 'q', flags: { reach: reach('yan') } })).shortlist.map((x) => x.handle);
  const before = await run();
  // X opens p3 again and again, asks to meet p2, keeps searching a topic: nothing of it reaches Y's list
  logs.set('xian', { topics: [{ value: 'something', weight: 9, last: Date.now() }], interested_in: [{ handle: 'p3', opens: 40 }, { handle: 'yan', opens: 9 }], asked_to_meet: ['p2', 'yan'] });
  const after = await run();
  assert.deepEqual(after, before);
  assert.deepEqual([...new Set(read.map(([id]) => id))], ['self|yan'], 'only the asker\'s own log');
  assert.ok(read.every(([, h]) => h === 'yan'));
  // flag off: no log read at all
  read.length = 0;
  const off = discoveryFixture(people, { bindings: { CONTACT } });
  await off.search({ query: 'q', flags: { reach: reach('yan') } });
  assert.deepEqual(read, []);
});

test('own signals: a slow log gives no lift and never holds the search past its wait', async () => {
  const people = [{ handle: 'yan', vec: [1, 0] }, { handle: 'a', vec: [1, 0] }, { handle: 'b', vec: [0.9, 0.1] }];
  const CONTACT = { idFromName: (n) => n, get: () => ({ plogSignals: () => new Promise((r) => setTimeout(() => r({ asked_to_meet: ['a'] }), 5000)) }) };
  const reach = { asker: { self: 'yan', events: [] }, names: ['NeurIPS'], pool: people.filter((p) => p.handle !== 'yan'), grants: { a: { shared: [] }, b: { shared: [] } } };
  const { search } = discoveryFixture(people, { bindings: { PERSON_LOG: 'on', CONTACT } });
  const t0 = Date.now(), trace = {};
  const got = (await search({ query: 'q', flags: { reach, trace } })).shortlist.map((x) => x.handle);
  assert.ok(Date.now() - t0 < OWN.WAIT_MS + 400, 'waited no longer than the cap');
  assert.ok(got.includes('a'), 'no signals, nothing left out');
  assert.equal(trace.find.own, undefined);
});
