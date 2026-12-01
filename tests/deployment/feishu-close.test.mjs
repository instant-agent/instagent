import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handlesLoad } from '../../relink-relay/live/handles.js';
import { feishuStream } from '../../relink-relay/live/instant/feishu-cards.js';

// 11-26 (found in PR #69 by sakuralFA): a Feishu streaming card never left streaming mode after a failed turn: the
// turn threw before card.close(), and close() itself skipped the settings update once any card update was refused.
async function channel(t, reject = () => false) {
  const values = new Map([['feishu:tat', 'fixture-token'], ['handles', { shown: {} }]]);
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
  const card = await feishuStream(env, { chat: 'fixture-chat' }, false, {
    part: async (part) => fallback.push(part),
    flush: async () => fallback.push('FLUSH'),
  }, { programImage: /^unused-fixture-pattern$/, turnText: ([text]) => text });
  const settings = () => calls.filter((call) => call.path.endsWith('/settings'));
  return { calls, fallback, card, settings };
}

test('a card whose update was refused still leaves streaming mode, and its parts go to the outbox', async (t) => {
  const { card, fallback, settings } = await channel(t, ({ path }) => path.endsWith('/elements/t1/content'));
  await card.part('First');
  await card.close();
  assert.equal(settings().length, 1);
  assert.equal(JSON.parse(settings()[0].body.settings).config.streaming_mode, false);
  assert.deepEqual(fallback, ['First', 'FLUSH']);
  assert.equal(card.id(), null);
});

test('closing twice (turn end, then the finally) closes the card once', async (t) => {
  const { card, settings } = await channel(t);
  await card.part('Hello');
  await Promise.all([card.close(), card.close()]);
  await card.close();
  assert.equal(settings().length, 1);
  assert.equal(card.id(), 'fixture-message');
});

test('a turn that throws still closes its Feishu card in the finally', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const a = src.indexOf('    let card = null;\n    try {'), b = src.indexOf('await unreact();', a);
  assert.ok(a > 0 && b > a);
  const body = src.slice(a, b);
  assert.match(body, /\n      card = fs \? await feishuStream\(/);
  assert.match(body, /\} finally \{\n(?:\s*\/\/.*\n)?\s*if \(card\) await card\.close\(\)\.catch\(/);
});
