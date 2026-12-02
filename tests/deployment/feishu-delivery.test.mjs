import test from 'node:test';
import assert from 'node:assert/strict';
import { handlesLoad } from '../../relink-relay/live/handles.js';
import { feishuOutbox, feishuStream } from '../../relink-relay/live/instant/feishu-cards.js';
import { feishuText } from '../../relink-relay/live/instant/feishu.js';

async function channel(t, reject = () => false) {
  const values = new Map([['feishu:tat', 'fixture-token'], ['handles', { shown: { tester: 'display-name' } }]]);
  const env = { FEISHU_BASE: 'https://fixture.test', RL: { get: async (key) => values.get(key) } };
  await handlesLoad(env, true);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname } = new URL(url);
    const call = { path: pathname.slice('/open-apis'.length), method: options.method, body: JSON.parse(options.body) };
    calls.push(call);
    if (reject(call)) return Response.json({ code: 1, msg: 'fixture rejection' }, { status: 503 });
    if (call.path === '/cardkit/v1/cards') return Response.json({ data: { card_id: 'fixture-card' } });
    if (call.path === '/im/v1/messages') return Response.json({ data: { message_id: 'fixture-message' } });
    return Response.json({ data: {} });
  });
  const fallback = [];
  const stream = () => feishuStream(env, { chat: 'fixture-chat' }, false, {
    part: async (part) => fallback.push(part),
    flush: async () => fallback.push('FLUSH'),
  }, { programImage: /^unused-fixture-pattern$/, turnText: ([text]) => text });
  return { env, calls, fallback, stream };
}

test('streaming preserves the sent message ID, display names and ordered updates across concurrent parts', async (t) => {
  const { calls, fallback, stream } = await channel(t);
  const card = await stream();
  await Promise.all([card.part('Hello @tester'), card.part('Second paragraph')]);
  await card.close();
  assert.equal(card.id(), 'fixture-message');
  assert.deepEqual(fallback, []);
  assert.equal(calls[1].body.receive_id, 'fixture-chat');
  assert.deepEqual(JSON.parse(calls[1].body.content), { type: 'card', data: { card_id: 'fixture-card' } });
  const updates = calls.slice(2);
  assert.deepEqual(updates.map((call) => call.body.sequence), [1, 2, 3, 4, 5]);
  assert.equal(updates[2].body.content, 'Hello @display-name\n\nSecond paragraph');
  assert.equal(updates[3].method, 'DELETE');
  assert.equal(JSON.parse(updates[4].body.settings).config.streaming_mode, false);
});

test('a failed update passes the failed part and later parts once to the ordinary outbox', async (t) => {
  const { fallback, stream } = await channel(t, ({ path }) => path.endsWith('/elements/t1/content'));
  const card = await stream();
  await Promise.all([card.part('First'), card.part('Second')]);
  await card.close();
  assert.deepEqual(fallback, ['First', 'Second', 'FLUSH']);
  assert.equal(card.id(), null);
});

test('a refused link card falls back to the whole message with its original URL and display name', async (t) => {
  const { env, calls } = await channel(t, ({ body }) => body.msg_type === 'interactive');
  await feishuText(env, { chat: 'fixture-chat' }, 'Hi @tester https://aie.and.bot/review');
  assert.deepEqual(calls.map(({ body }) => body.msg_type), ['interactive', 'text']);
  assert.equal(JSON.parse(calls[0].body.content).elements[1].actions[0].url, 'https://aie.and.bot/review');
  assert.deepEqual(JSON.parse(calls[1].body.content), { text: 'Hi @display-name https://aie.and.bot/review' });
});

test('bio link destinations keep URL punctuation inside their rendered links', async (t) => {
  const { env, calls } = await channel(t);
  const url = 'https://example.org/bio';
  const box = feishuOutbox(env, { chat: 'fixture-chat' }, null, {
    linkKey: (href) => href,
    stripLinks: (text) => text,
    bioRead: async () => ({
      url, name: 'Fixture', host: 'example.org', links: [
        { title: 'Paper', url: 'https://example.org/paper(v2).pdf#part (draft)' },
        { title: 'Home', url: 'https://example.org/?a=1&b=2' },
        { title: 'Invalid', url: 'https://example.org/line\nbreak' },
        { title: 'Non-web', url: 'mailto:fixture@example.org' },
      ],
    }),
  });
  await box.bio(url, 'Profile links');
  const card = JSON.parse(calls[0].body.content);
  assert.equal(card.elements[1].content, [
    '[Paper](https://example.org/paper%28v2%29.pdf#part%20%28draft%29)',
    '[Home](https://example.org/?a=1&b=2)',
  ].join('\n'));
  assert.equal(card.elements[2].actions[0].url, url);
});
