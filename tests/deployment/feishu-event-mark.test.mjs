import test from 'node:test';
import assert from 'node:assert/strict';
import { feishuWebhook } from '../../relink-relay/live/instant/feishu-webhook.js';

// A Feishu message event counts as taken only once the message is in the person's queue (11-25, from PR #70: the mark
// was written before a background queue write, so a failed write made Feishu's retry look already seen).
function setup(enqueue) {
  const kv = new Map(), ttl = new Map(), waits = [], queued = [];
  const env = { RL: { get: async (k) => kv.get(k) ?? null, put: async (k, v, o) => { kv.set(k, v); ttl.set(k, o?.expirationTtl); }, delete: async (k) => { kv.delete(k); } } };
  const ctx = { waitUntil: (p) => waits.push(Promise.resolve(p).catch(() => null)) };
  const deps = { json: (d, status = 200) => new Response(JSON.stringify(d), { status }), imSend: async () => null, imEnqueue: async (e, kind, who, text) => { await enqueue(); queued.push(text); }, staging: {} };
  const send = (id, body = { text: 'hello' }, type = 'text') => feishuWebhook(new Request('https://relay.and.bot/feishu', { method: 'POST', body: JSON.stringify({
    header: { event_type: 'im.message.receive_v1', event_id: id },
    event: { sender: { sender_type: 'user', sender_id: { open_id: 'ou_x' } }, message: { chat_id: 'c1', message_id: 'm' + id, message_type: type, content: JSON.stringify(body) } } }) }), env, ctx, deps);
  return { kv, ttl, waits, queued, send };
}

test('a queued message marks its event for a day; the same event again is answered without a second turn', async () => {
  const { kv, ttl, queued, send } = setup(async () => {});
  assert.equal((await send('e1')).status, 200);
  assert.deepEqual(queued, ['hello']);
  assert.equal(kv.get('feishu:ev:e1'), '1');
  assert.equal(ttl.get('feishu:ev:e1'), 86400);
  assert.equal((await send('e1')).status, 200);
  assert.deepEqual(queued, ['hello']);
});

test('a queue write that fails is answered 503 with no mark left, and the retry is queued', async () => {
  let fail = true;
  const { kv, queued, send } = setup(async () => { if (fail) throw new Error('queue write failed'); });
  const r = await send('e2');
  assert.equal(r.status, 503);
  assert.equal(kv.has('feishu:ev:e2'), false);
  assert.deepEqual(queued, []);
  fail = false;
  assert.equal((await send('e2')).status, 200);
  assert.deepEqual(queued, ['hello']);
});

test('a retry in flight is retryable until the original queue write commits', async () => {
  let release, started;
  const entered = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const s = setup(async () => { started(); await gate; });
  const first = s.send('e3');
  await entered;
  assert.equal((await s.send('e3')).status, 503);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await s.send('e3')).status, 200);
  assert.deepEqual(s.queued, ['hello']);
});

test('a message with nothing to queue (not text) is still taken once', async () => {
  const { kv, ttl, waits, queued, send } = setup(async () => {});
  assert.equal((await send('e4', {}, 'image')).status, 200);
  await Promise.all(waits);
  assert.equal(ttl.get('feishu:ev:e4'), 86400);
  assert.deepEqual(queued, []);
  assert.equal(kv.get('feishu:ev:e4'), '1');
});
