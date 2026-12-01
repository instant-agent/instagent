// 11-29, seen in a real browser on staging: after a reset of the simulated layer, the same accounts asked again and
// Mutual said "Knock · 17 h ago" for requests two minutes old. An entry that was gone and comes back kept its first time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ConnectionLog, ConnectionPair, connectionView, NOTE_GUARD } from '../../relink-relay/live/network/connection.js';

const store = () => { const m = new Map(); return { get: async (k) => m.get(k), put: async (o, v) => { if (typeof o === 'string') m.set(o, v); else for (const [k, x] of Object.entries(o)) m.set(k, x); }, list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix))) }; };

test('a request that was taken away and comes again carries its own time; one that only changes keeps its first', async () => {
  const log = new ConnectionLog(store());
  const a = await log.put('ann|bo', { dir: 'in', state: 'wait', note: 'hi', at: '2026-11-28T12:00:00.000Z' });
  assert.equal(a.at, '2026-11-28T12:00:00.000Z');
  // accepted an hour later: the same thing going on, so its first time stays
  const b = await log.put('ann|bo', { dir: 'in', state: 'open', note: 'hi', at: '2026-11-28T13:00:00.000Z' });
  assert.equal(b.at, '2026-11-28T12:00:00.000Z');
  // taken away (a reset, a withdrawal), then asked again the next day: a new request, its own time
  await log.put('ann|bo', { dir: 'in', state: 'open', note: 'hi', gone: true, at: '2026-11-28T14:00:00.000Z' });
  const c = await log.put('ann|bo', { dir: 'in', state: 'wait', note: 'hi again', at: '2026-11-29T05:00:00.000Z' });
  assert.equal(c.at, '2026-11-29T05:00:00.000Z');
  assert.equal(c.seen, false);
});

// 11-29, the user on a note cut at 400 characters: "这东西能想多长多长啊…这不就是转个话过去吗"
test('what goes with a request to meet is kept and shown whole', async () => {
  const long = 'A sentence of the note. '.repeat(60).trim();   // about 1,400 characters
  assert.ok(long.length > 1200 && NOTE_GUARD >= 20000);
  const m = new Map(), pair = new ConnectionPair({ get: async (k) => m.get(k), put: async (k, v) => { if (typeof k === 'string') m.set(k, v); else for (const [a, b] of Object.entries(k)) m.set(a, b); }, delete: async (k) => m.delete(k) }, async () => {});
  await pair.knock('ann', 'bo', long, { name: 'Ann', handle: 'ann' }, null, 0, true);
  const c = await pair.get();
  assert.equal(c.note, long);
  assert.equal(connectionView(c, 'bo').note, long);
});

// 11-29, a browser walk: the first message written with a Knock reached the other side and showed nowhere on the sender's
test('the asker sees what they wrote with their own request; what the network wrote for them is not shown as theirs', async () => {
  const mk = async (note, own) => { const m = new Map(), pair = new ConnectionPair({ get: async (k) => m.get(k), put: async (k, v) => { if (typeof k === 'string') m.set(k, v); else for (const [a, b] of Object.entries(k)) m.set(a, b); }, delete: async (k) => m.delete(k) }, async () => {}); await pair.knock('ann', 'bo', note, { name: 'Ann', handle: 'ann' }, null, 0, own); return pair; };
  const mine = await (await mk('Could we compare notes at the poster session?', true)).get();
  assert.equal(connectionView(mine, 'ann').sent, 'Could we compare notes at the poster session?');
  assert.equal(connectionView(mine, 'ann').note, '');
  assert.equal(connectionView(mine, 'bo').note, 'Could we compare notes at the poster session?');
  assert.equal(connectionView(mine, 'bo').sent, undefined);
  // a request the network worded from their setup, then one line of their own added after it
  const p = await mk('Suggested by the network: agent safety', false);
  assert.equal(connectionView(await p.get(), 'ann').sent, undefined);
  await p.knock('ann', 'bo', 'And I have a question about your benchmark.', { name: 'Ann', handle: 'ann' }, null, 0, true);
  assert.equal(connectionView(await p.get(), 'ann').sent, 'And I have a question about your benchmark.');
  // the log takes the change, and the page's entry carries it
  const log = new ConnectionLog(store());
  await log.put('ann|bo', { dir: 'out', state: 'wait', note: '', at: 'x' });
  assert.equal((await log.put('ann|bo', { dir: 'out', state: 'wait', note: '', sent: 'my words', at: 'x' })).sent, 'my words');
});
