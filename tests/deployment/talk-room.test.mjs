import assert from 'node:assert/strict';
import test from 'node:test';
import { TalkRoom } from '../../relink-relay/live/network/talk-room.js';

function memoryStorage() {
  const rows = new Map();
  return {
    get(key) {
      if (!Array.isArray(key)) return structuredClone(rows.get(key));
      return new Map(key.filter(k => rows.has(k)).map(k => [k, structuredClone(rows.get(k))]));
    },
    put(key, value) {
      const entries = typeof key === 'string' ? [[key, value]] : Object.entries(key);
      for (const [k, v] of entries) rows.set(k, structuredClone(v));
    },
    list({ prefix }) {
      return new Map([...rows.keys()].filter(k => k.startsWith(prefix)).sort().map(k => [k, structuredClone(rows.get(k))]));
    },
  };
}

test('replaying a vote and changing it from a different channel keep one vote per voter', async () => {
  const storage = memoryStorage();
  const room = new TalkRoom(storage);
  const first = await room.vote('guest-a', 0, 'web');
  assert.equal(first.mine, 0);
  assert.deepEqual(first.tally, { '0|web': 1 });
  assert.deepEqual(await room.vote('guest-a', 0, 'web'), first);
  await room.vote('guest-b', 0, 'web');
  const changed = await room.vote('guest-a', 1, 'feishu');
  assert.equal(changed.mine, 1);
  const saved = await new TalkRoom(storage).state();
  assert.deepEqual(saved.tally, { '0|web': 1, '1|feishu': 1 });
  assert.equal(saved.ver, 3);
});

test('comment cooldown applies to the voter across channels and the recent summary omits voter IDs', async (t) => {
  let now = Date.UTC(2030, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const room = new TalkRoom(memoryStorage());
  const first = { label: 'Guest', text: 'First comment', ch: 'web', at: now };
  const saved = await room.comment('guest-a', first.label, first.text, first.ch);
  assert.deepEqual(saved.recent, [first]);
  now += 7999;
  assert.deepEqual(await room.comment('guest-a', 'Guest', 'Too soon', 'feishu'), { slow: true });
  assert.deepEqual(await room.state(), saved);
  now++;
  const second = { label: 'Guest', text: 'Second comment', ch: 'feishu', at: now };
  const updated = await room.comment('guest-a', second.label, second.text, second.ch);
  assert.deepEqual(updated.recent, [first, second]);
  assert.equal(updated.nc, 2);
  assert.equal(updated.ver, 2);
  assert.deepEqual(await room.comments(), [first, second].map(c => ({ ...c, voter: 'guest-a' })));
});

test('push and refresh timestamps survive reopening and card receipts retain the last 2000 in order', async (t) => {
  let now = Date.UTC(2030, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const storage = memoryStorage();
  const room = new TalkRoom(storage);
  assert.equal(await room.markPushed(false), true);
  now += 1000;
  assert.equal(await room.markPushed(false), false);
  assert.equal((await room.state()).pushed, now - 1000);
  assert.equal(await room.markPushed(true), true);
  const cards = Array.from({ length: 2001 }, (_, i) => ({ chat: 'fixture-chat', msg: String(i) }));
  await room.sent(cards.slice(0, 1999));
  await room.sent(cards.slice(1999));
  now += 1000;
  await room.refreshed();
  const saved = await new TalkRoom(storage).state();
  assert.equal(saved.pushed, now - 1000);
  assert.equal(saved.refreshed, now);
  assert.deepEqual(saved.cards, cards.slice(1));
});
