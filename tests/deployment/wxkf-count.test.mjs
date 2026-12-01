import test from 'node:test';
import assert from 'node:assert/strict';
import { wxkfLeft, wxkfOpenWindow, wxkfSendMsg } from '../../relink-relay/live/instant/wxkf.js';
import { localWxkf } from './support/wxkf.mjs';

test('replayed incoming messages preserve consumed slots; newer messages reopen the window', async (t) => {
  const { env, data, chat, who } = await localWxkf(t);
  const key = 'wxkf:q:' + who;
  const seconds = Math.floor(Date.now() / 1000) - 60;
  const previous = { n: 4, at: seconds * 1000 };
  data.set(key, JSON.stringify(previous));
  for (const time of [seconds - 10, seconds]) {
    await wxkfOpenWindow(env, who, time);
    assert.deepEqual(JSON.parse(data.get(key)), previous);
  }
  await wxkfOpenWindow(env, who, seconds + 1);
  assert.deepEqual(JSON.parse(data.get(key)), { n: 0, at: (seconds + 1) * 1000 });
  assert.equal(await wxkfLeft(env, chat), 5);
  data.set(key, JSON.stringify({ n: 0, at: Date.now() - 48 * 3600000 }));
  assert.equal(await wxkfLeft(env, chat), 0);
});

test('provider error 95001 exhausts the window and preserves the failed result', async (t) => {
  const { env, data, calls, chat, who } = await localWxkf(t, () => ({ errcode: 95001, errmsg: 'fixture limit' }));
  const at = Date.now();
  data.set('wxkf:q:' + who, JSON.stringify({ n: 2, at }));
  await assert.rejects(wxkfSendMsg(env, chat, 'text', { content: 'Test' }), /95001/);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(data.get('wxkf:q:' + who)), { n: 5, at });
  assert.equal(await wxkfLeft(env, chat), 0);
});

test('a pending conversation is assigned and retried; a human-owned conversation is ended without redelivery', async (t) => {
  const { env, calls, chat } = await localWxkf(t, ({ path }) => {
    if (path === 'kf/service_state/get') return { service_state: state };
    if (path === 'kf/send_msg' && rejected) { rejected = false; return { errcode: 95018, errmsg: 'fixture state' }; }
    return {};
  });
  let state = 0, rejected = true;
  const send = () => wxkfSendMsg(env, chat, 'text', { content: 'Hello' });
  await send();
  assert.deepEqual(calls.map(({ path }) => path), ['kf/send_msg', 'kf/service_state/get', 'kf/service_state/trans', 'kf/send_msg']);
  assert.equal(calls[2].body.service_state, 1);
  assert.deepEqual(calls[0].body, calls[3].body);
  state = 3; rejected = true; calls.length = 0;
  await assert.rejects(send(), /95018/);
  assert.deepEqual(calls.map(({ path }) => path), ['kf/send_msg', 'kf/service_state/get', 'kf/service_state/trans']);
  assert.equal(calls[2].body.service_state, 4);
});
