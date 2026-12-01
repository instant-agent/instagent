// 11-30, the user's rule through testing: people already in someone's Mutual are shown in search with their state and are
// never pushed again as a pair (network/mutual-state.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { statesFrom, pairState, mutualOf, HARD } from '../../relink-relay/live/network/mutual-state.js';
import { discoveryFixture } from './support/discovery.mjs';

test('states from the connection log and the own log; the stronger one wins', () => {
  const items = [
    { handle: 'Con', state: 'open', dir: 'out' }, { handle: 'out', state: 'wait', dir: 'out' }, { handle: 'in', state: 'wait', dir: 'in' },
    { handle: 'lat', state: 'later', dir: 'in' }, { handle: 'no', state: 'declined', dir: 'in' }, { handle: 'gone', state: 'open', gone: true },
    { kind: 'gather', handle: 'g', state: 'wait', dir: 'in' }, { state: 'open' },
  ];
  const m = statesFrom(items, { asked_to_meet: ['k', 'con'], interested_in: [{ handle: 'v' }, { handle: 'out' }] });
  assert.deepEqual(Object.fromEntries(m), { con: 'connected', out: 'waiting', in: 'asked', lat: 'asked', no: 'declined', k: 'waiting', v: 'viewed' });
  assert.deepEqual([...HARD].sort(), ['asked', 'connected', 'declined', 'waiting']);
});

test('a pair\'s state is the shared one, from either side; "viewed" never counts for the pair', () => {
  assert.equal(pairState(new Map([['b', 'viewed']]), new Map(), 'a', 'b'), null);
  assert.equal(pairState(new Map(), new Map([['a', 'declined']]), 'a', 'b'), 'declined');
  assert.equal(pairState(new Map([['b', 'waiting']]), new Map([['a', 'asked']]), 'a', 'b'), 'asked');
});

test('a read that fails or is slow is an empty map', async () => {
  assert.equal((await mutualOf({}, 'a')).size, 0);
  const CONTACT = { idFromName: (n) => n, get: () => ({ cevRead: () => new Promise((r) => setTimeout(() => r({ items: [{ handle: 'b', state: 'open' }] }), 2000)) }) };
  const t0 = Date.now();
  assert.equal((await mutualOf({ CONTACT }, 'a', { ms: 50 })).size, 0);
  assert.ok(Date.now() - t0 < 1000);
  const broken = { idFromName: (n) => n, get: () => ({}) };
  assert.equal((await mutualOf({ CONTACT: broken }, 'a')).size, 0);
});

test('search: someone they asked to meet or are connected with is still found, and carries the state', async () => {
  const people = ['yan', 'con', 'met', 'plain'].map((handle) => ({ handle, name: handle, vec: [1, 0] }));
  const CONTACT = { idFromName: (n) => n, get: (id) => ({
    cevRead: async () => (id === 'cev|yan' ? { items: [{ handle: 'con', state: 'open', dir: 'out' }] } : { items: [] }),
    plogSignals: async () => ({ topics: [], interested_in: [], asked_to_meet: ['met'] }),
  }) };
  const reach = { asker: { self: 'yan', events: [] }, names: ['NeurIPS'], pool: people.filter((p) => p.handle !== 'yan'), grants: { con: { shared: [] }, met: { shared: [] }, plain: { shared: [] } } };
  const pick = JSON.stringify({ intro: 'Three.', matches: [{ handle: 'con', why: 'a' }, { handle: 'met', why: 'b' }, { handle: 'plain', why: 'c' }] });
  const { search } = discoveryFixture(people, { bindings: { PERSON_LOG: 'on', CONTACT }, stream: async () => pick });
  const r = await search({ query: 'q', flags: { reach } });
  assert.deepEqual(r.shortlist.map((x) => x.handle).sort(), ['con', 'met', 'plain']);
  assert.deepEqual(r.matches.map((m) => [m.handle, m.mutual || null]), [['con', 'connected'], ['met', 'waiting'], ['plain', null]]);
  assert.deepEqual(r.outcome.items.map((x) => x.attrs.mutual || null), ['connected', 'waiting', null]);
});

test('gatherings: the owner\'s are not suggested across a no between them; the gate reads the pair\'s log only', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('const orgOk = (o, v) => orgOk0(o, v) && pairState(mutMe, mutO.get(o), v, o) !== "declined";'));
  assert.ok(src.includes('[mutualOf(env, h), ...owners.map((o) => mutualOf(env, o))]'));
});
