import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { dingtalkSign, dingtalkApi, dingtalkMsg, dingtalkPush, dingtalkOutbox } from '../../relink-relay/live/instant/dingtalk.js';
import { handlesLoad } from '../../relink-relay/live/handles.js';

function localRobot(t, respond = () => Response.json({})) {
  const values = new Map([['dingtalk:token', 'fixture-token'],
    ['handles', { shown: { tester: 'display-name' }, byShown: { 'display-name': 'tester' } }]]);
  const env = { DINGTALK_APP_KEY: 'fixture-app', RL: {
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => values.set(key, value),
  } };
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    sent.push({ url, body });
    return respond(url);
  });
  return { env, sent, values };
}

test('an active hook gets a reply with the display name; robot API selects the group or staff recipient', async (t) => {
  const { env, sent } = localRobot(t);
  await handlesLoad(env, true);
  const hook = 'https://fixture.dingtalk.com/reply';
  await dingtalkMsg(env, { hook, hookUntil: Date.now() + 3600000 }, 'text', { content: 'Hi @tester' });
  assert.equal(sent[0].url, hook);
  assert.deepEqual(sent[0].body, { msgtype: 'text', text: { content: 'Hi @display-name' } });
  await dingtalkApi(env, { p2p: true, staff: 'fixture-user' }, 'sampleText', { content: 'Hi @tester' });
  assert.ok(sent[1].url.endsWith('/oToMessages/batchSend'));
  assert.deepEqual(sent[1].body.userIds, ['fixture-user']);
  assert.equal(JSON.parse(sent[1].body.msgParam).content, 'Hi @display-name');
  await dingtalkMsg(env, { chat: 'fixture-room' }, 'actionCard', { title: 'A', text: 'B',
    btns: [{ title: 'Yes', actionURL: 'fixture-yes' }, { title: 'No', actionURL: 'fixture-no' }] });
  assert.equal(sent[2].body.msgKey, 'sampleActionCard2');
  assert.equal(sent[2].body.openConversationId, 'fixture-room');
  assert.deepEqual(JSON.parse(sent[2].body.msgParam), { title: 'A', text: 'B',
    actionTitle1: 'Yes', actionURL1: 'fixture-yes', actionTitle2: 'No', actionURL2: 'fixture-no' });
});

test('a rejected hook falls back to the robot, a failed robot send propagates the failure', async (t) => {
  const hook = 'https://fixture.dingtalk.com/reply';
  const { env, sent } = localRobot(t, (url) => url === hook
    ? Response.json({ errcode: 1 }) : new Response('unavailable', { status: 503 }));
  await assert.rejects(dingtalkMsg(env, { chat: 'fixture-room', hook, hookUntil: Date.now() + 3600000 },
    'text', { content: 'hello' }), /dingtalk send 503/);
  await assert.rejects(dingtalkPush(env, 'unknown', 'hello'), /unknown chat/);
  assert.deepEqual(sent.map((row) => row.url), [hook, 'https://api.dingtalk.com/v1.0/robot/groupMessages/send']);
});

test('flushing a buffered answer sends its paragraphs before its image and consumes both once', async (t) => {
  const { env, sent, values } = localRobot(t);
  values.set('dingtalk:media:deckimg:abcdef1234:c1:jpg', 'fixture-image');
  const outbox = dingtalkOutbox(env, { chat: 'fixture-room' }, {
    programImage: /never-a-program-image/, turnText: ([text]) => text,
  });
  await outbox.part('First paragraph');
  await outbox.part('[[img:/api/d/abcdef1234/c1.jpg]] Second paragraph');
  await outbox.flush();
  await outbox.flush();
  assert.deepEqual(sent.map((item) => item.body.msgKey), ['sampleMarkdown', 'sampleImageMsg']);
  assert.deepEqual(sent.map((item) => JSON.parse(item.body.msgParam)), [
    { title: 'First paragraph', text: 'First paragraph\n\nSecond paragraph' }, { photoURL: 'fixture-image' },
  ]);
});

test('the signature is DingTalk\'s: base64 HMAC-SHA256 of "timestamp\\nsecret" keyed by the secret', async () => {
  const ts = '1793610000000', secret = 'test-secret';
  assert.equal(await dingtalkSign(secret, ts), createHmac('sha256', secret).update(`${ts}\n${secret}`).digest('base64'));
});
