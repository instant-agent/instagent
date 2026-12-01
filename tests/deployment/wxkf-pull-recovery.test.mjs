import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WxkfPull } from '../../relink-relay/live/instant/wxkf-webhook.js';

test('an initial multi-page sync skips old history even after a failed page and a restart', async t => {
  const state = new Map(), kv = new Map([['wxkf:at', 'fixture']]);
  let alarm = null;
  const storage = {
    get: async key => state.get(key), put: async (key, value) => state.set(key, value),
    delete: async keys => [].concat(keys).forEach(key => state.delete(key)),
    getAlarm: async () => alarm, setAlarm: async when => { alarm = when; },
    deleteAlarm: async () => { alarm = null; }, transaction: fn => fn(storage),
  };
  const env = { RL: { get: async k => kv.get(k), put: async (k, v) => kv.set(k, v) } };
  const now = Math.floor(Date.now() / 1000);
  const message = (msgid, secondsAgo) => ({ msgid, send_time: now - secondsAgo, msgtype: 'text', origin: 3, text: { content: 'fixture' } });
  const pages = {
    '': { next_cursor: 'a', has_more: 1, msg_list: [message('first-old', 3600), message('first', 4)] },
    a: { next_cursor: 'b', has_more: 1, msg_list: [message('second-old', 3600), message('second', 2)] },
    b: { next_cursor: 'c', has_more: 0, msg_list: [message('third-old', 3600), message('third', 1)] },
  };
  t.mock.method(globalThis, 'fetch', async (_url, options) => Response.json(pages[JSON.parse(options.body).cursor]));
  const handled = [];
  let fail = true;
  const receiver = () => new WxkfPull(storage, env, async (_env, m) => {
    if (m.msgid === 'second' && fail) { fail = false; throw Error('temporarily unavailable'); }
    handled.push(m.msgid);
  });
  const first = receiver();
  await first.wake('fixture', 'fixture');
  await first.drain();
  assert.deepEqual(handled, ['first']);
  assert.equal(state.get('wxkf:cursor'), 'a');
  assert.ok(alarm > Date.now());
  await receiver().drain();
  assert.deepEqual(handled, ['first', 'second', 'third']);
  assert.equal(state.get('wxkf:cursor'), 'c');
  assert.equal(state.has('wxkf:firstHook'), false);
  assert.equal(state.has('wxkf:pull'), false);
  assert.equal(alarm, null);
});
