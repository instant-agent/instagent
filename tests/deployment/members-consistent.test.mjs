import test from 'node:test';
import assert from 'node:assert/strict';
import { nodeMembersEditNow as edit } from '../../relink-relay/live/network/scope.js';

// An event's members, one row each (relink-relay/live/index.js nodeMembersEditNow, 11-22). On 11-20 about 18 of 131
// members were lost while CV people were listed: the list was one KV value rewritten whole, and KV answers a read made
// right after a write with the value from before it. The user: "这也太差了。。。不能接受啊".

// storage that reads back what was written, with list({prefix, limit, startAfter})
const storage = () => { const m = new Map(); return { m,
  get: async (k) => m.get(k),
  put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, b); else m.set(k, v); },
  delete: async (ks) => { for (const k of [].concat(ks)) m.delete(k); },
  list: async ({ prefix, limit = 1000, startAfter }) => new Map([...m].filter(([k]) => k.startsWith(prefix) && (!startAfter || k > startAfter)).sort(([a], [b]) => a < b ? -1 : 1).slice(0, limit)) }; };
// a KV that always answers with the value from BEFORE the newest write (the worst case of its lag)
const laggingKV = (first) => { let prev = first, now = first; return { puts: 0,
  get: async (k, as) => { const v = prev[k]; return v == null ? null : as === 'json' ? JSON.parse(v) : v; },
  list: async ({ prefix }) => ({ keys: Object.keys(prev).filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  put: async function (k, v) { this.puts++; prev = now; now = { ...now, [k]: v }; }, latest: () => now }; };

test('adds one after another are all kept although the shared copy lags a write behind', async () => {
  const st = storage(), kv = laggingKV({ 'node:x-2026:members': JSON.stringify([{ handle: 'old1', role: 'author', status: 'claimed', since: '2026-10-07' }, { handle: 'old2', role: 'author', status: 'simulated', since: '2026-10-07' }]) });
  let last;
  for (let i = 0; i < 40; i++) last = await edit(st, { RL: kv }, 'x-2026', [{ handle: 'P' + i, status: 'built' }], []);
  assert.equal(last.length, 42);
  assert.deepEqual(last.slice(0, 2).map((x) => x.handle), ['old1', 'old2']);
  assert.ok(last.some((x) => x.handle === 'p0') && last.some((x) => x.handle === 'p39'));
  assert.equal(JSON.parse(kv.latest()['node:x-2026:members']).length, 42);
});

test('an add replaces that member only, a remove takes that member only, and the take-over happens once', async () => {
  const st = storage(), kv = laggingKV({ 'node:x-2026:members': JSON.stringify([{ handle: 'a', role: 'author', status: 'simulated', since: '2026-10-07' }, { handle: 'b', role: 'author', status: 'simulated', since: '2026-10-07' }]) });
  await edit(st, { RL: kv }, 'x-2026', [{ handle: 'A', role: 'speaker', status: 'claimed', since: '2026-11-01' }], []);
  const r = await edit(st, { RL: kv }, 'x-2026', [], ['B']);
  assert.deepEqual(r.map((x) => [x.handle, x.role, x.status]), [['a', 'speaker', 'claimed']]);
  // what KV says later no longer matters: someone removed does not come back from a stale copy
  const again = await edit(st, { RL: kv }, 'x-2026', [{ handle: 'c' }], []);
  assert.deepEqual(again.map((x) => x.handle).sort(), ['a', 'c']);
});

test('more than a thousand members are read in pages, none dropped', async () => {
  const st = storage(), kv = laggingKV({});
  await edit(st, { RL: kv }, 'big-2026', Array.from({ length: 2350 }, (_, i) => ({ handle: 'm' + String(i).padStart(5, '0') })), []);
  const r = await edit(st, { RL: kv }, 'big-2026', [{ handle: 'last' }], ['m00007']);
  assert.equal(r.length, 2350);
});

// The take-over itself (11-25): a list read as nothing or as empty marked the event seeded with no rows, and the next
// edit published the new members alone. kv here is a plain map whose read of one key can be made to miss.
const plainKV = (first) => { const m = new Map(Object.entries(first).map(([k, v]) => [k, JSON.stringify(v)])); return { m, miss: null, bad: null,
  get: async function (k, as) { const v = k === this.miss ? null : k === this.bad ? '[]' : m.get(k); return v == null ? null : as === 'json' ? JSON.parse(v) : v; },
  list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  put: async (k, v) => { m.set(k, v); } }; };
const roster = (kv, id) => JSON.parse(kv.m.get(`node:${id}:members`)).map((x) => x.handle);

test('a member list that is there but reads as nothing or as empty is not taken over: the edit fails, nothing is written, and the next edit keeps everyone', async () => {
  const st = storage(), key = 'node:x-2026:members', kv = plainKV({ [key]: [{ handle: 'old1', role: 'speaker', status: 'claimed', since: '2026-10-07' }, { handle: 'old2', role: 'author', status: 'simulated', since: '2026-10-07' }] });
  for (const how of ['miss', 'bad']) {
    kv.miss = kv.bad = null; kv[how] = key;
    await assert.rejects(edit(st, { RL: kv }, 'x-2026', [{ handle: 'new1' }], []), /members seed: node:x-2026:members unreadable or empty, not seeding/);
    assert.equal(st.m.size, 0);
    assert.deepEqual(roster(kv, 'x-2026'), ['old1', 'old2']);
  }
  kv.miss = kv.bad = null;
  const r = await edit(st, { RL: kv }, 'x-2026', [{ handle: 'new1' }], []);
  assert.deepEqual(r.map((x) => x.handle).sort(), ['new1', 'old1', 'old2']);
  assert.equal(r.find((x) => x.handle === 'old1').role, 'speaker');
  assert.ok(st.m.has('nm-seeded:x-2026'));
  assert.deepEqual(roster(kv, 'x-2026').sort(), ['new1', 'old1', 'old2']);
});

test('a new event, with no member list ever written, still starts from nothing and takes its first members', async () => {
  const st = storage(), kv = plainKV({ nodes: ['neurips-2026', 'fresh-2026'], 'node:fresh-2026': { id: 'fresh-2026', name: 'Fresh' }, 'node:fresh-2026:membersX': [{ handle: 'other' }] });
  assert.deepEqual(await edit(st, { RL: kv }, 'fresh-2026', [], []), []);
  const r = await edit(st, { RL: kv }, 'fresh-2026', [{ handle: 'first' }, { handle: 'second' }], []);
  assert.deepEqual(r.map((x) => x.handle), ['first', 'second']);
  assert.deepEqual(roster(kv, 'fresh-2026'), ['first', 'second']);
});

test('the default event takes the directory only when it reads; an empty one seeds nothing unless the environment is declared new', async () => {
  const st = storage(), kv = plainKV({ dir: [{ handle: 'yipeng' }, { handle: 'a1' }, { handle: 'a2' }] });
  kv.miss = 'dir';
  await assert.rejects(edit(st, { RL: kv }, 'neurips-2026', [{ handle: 'new1' }], []), /members seed: dir unreadable or empty, not seeding/);
  kv.miss = null; kv.bad = 'dir';
  await assert.rejects(edit(st, { RL: kv }, 'neurips-2026', [{ handle: 'new1' }], []), /members seed: dir unreadable or empty, not seeding/);
  assert.equal(st.m.size, 0);
  assert.equal(kv.m.has('node:neurips-2026:members'), false);
  kv.bad = null;
  const r = await edit(st, { RL: kv }, 'neurips-2026', [{ handle: 'new1' }], []);
  assert.deepEqual(r.map((x) => [x.handle, x.status]).sort(), [['a1', 'simulated'], ['a2', 'simulated'], ['new1', 'simulated'], ['yipeng', 'claimed']]);
  // its own list, once written, is what a later take-over reads: a miss of it never falls back to the directory
  const st2 = storage(); kv.miss = 'node:neurips-2026:members';
  await assert.rejects(edit(st2, { RL: kv }, 'neurips-2026', [], ['a1']), /node:neurips-2026:members unreadable or empty/);
  // a new environment (DIR_SEED_EMPTY=on, as for the directory) has no directory and no members yet
  const st3 = storage(), kv3 = plainKV({});
  assert.deepEqual((await edit(st3, { RL: kv3, DIR_SEED_EMPTY: 'on' }, 'neurips-2026', [{ handle: 'solo' }], [])).map((x) => x.handle), ['solo']);
});
