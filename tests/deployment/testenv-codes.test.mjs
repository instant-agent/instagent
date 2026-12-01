import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TESTENV_KEYS } from '../../relink-relay/live/instant/test-env-keys.js';
import { TEST_CODES_OBJECT, TestCodes, individualTestCodeAllowed } from '../../relink-relay/live/instant/test-codes.js';
import { dingtalkIn } from '../../relink-relay/live/instant/dingtalk-webhook.js';

// 11-03: tester codes (KV testcodes) enter the test environment from every chat app, DingTalk included; a code that is
// no one's gets a plain answer instead of a model turn (the relay bundle's own code, run with stand-ins)
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const kv = () => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; };
const secretEqual = async (a, b) => a === b;
const pieces = cut('var TESTENV_ON = ', 'var TESTENV_NEW = ') + cut('var testBadLine = ', 'function testFwd(');
const M = new Function('secretEqual', '__name', 'doStub', 'TEST_CODES_OBJECT', 'individualTestCodeAllowed', `${pieces}\nreturn { testEnv, testBadLine };`)(secretEqual, (f) => f, (namespace, name) => namespace.get(name), TEST_CODES_OBJECT, individualTestCodeAllowed);
const env = () => {
  const e = { STAGING: {}, TESTENV_CODE: 'TSHARED1', RL: kv() };
  e.RL.m.set('testcodes', JSON.stringify([{ code: 'TB2236C69', label: 'tester 01' }]));
  const store = new TestCodes(new Map(), e.RL);
  e.CONTACT = { get: name => {
    assert.equal(name, TEST_CODES_OBJECT);
    return { hasTestCode: code => store.has(code) };
  } };
  return e;
};

test('a tester code enters, the shared code still does, a wrong code alone is answered, and nothing else changes', async () => {
  const e = env();
  assert.deepEqual(await M.testEnv(e, 'dingtalk', 'staff1', 'test:tb2236c69'), { on: true, entered: true, rest: '' });
  assert.equal(e.RL.m.get('testenv:dingtalk:staff1'), '1');
  assert.deepEqual(await M.testEnv(e, 'dingtalk', 'staff1', '你好'), { on: true });
  assert.deepEqual(await M.testEnv(e, 'dingtalk', 'staff1', '退出测试'), { left: true });
  assert.equal((await M.testEnv(e, 'feishu', 'ou_1', 'test：TSHARED1')).entered, true);
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'test:TNOTREAL9'), { bad: true });
  assert.equal(e.RL.m.has('testenv:loop:+1555'), false);
  // the code beside other words is not "a wrong code": it goes on as an ordinary message
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'test:TNOTREAL9 Habcdefg'), {});
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'hello'), {});
  assert.match(M.testBadLine(true), /测试码不对/);
});

test('DingTalk forwards a tester to staging once, answers them and keeps them out of the production queue', async () => {
  const e = env();
  const forwarded = [], replies = [];
  const frame = { msgId: 'fixture-event', msgtype: 'text', senderStaffId: 'fixture-member',
    conversationType: '1', conversationId: 'fixture-chat', text: { content: 'test:TB2236C69' } };
  const deps = {
    imSend: async (_env, im, text) => replies.push([im.chat, text]),
    imEnqueue: async () => assert.fail('marked contacts belong in staging'),
    staging: { select: M.testEnv, language: async () => true, statusLine: () => 'entered',
      forward: async (_env, path, body) => { forwarded.push([path, JSON.parse(body)]); return Response.json({}); } },
  };
  await dingtalkIn(e, frame, deps);
  await dingtalkIn(e, frame, deps);
  assert.deepEqual(replies, [['fixture-chat', 'entered']]);
  assert.deepEqual(forwarded, [['/testenv/dingtalk', { ...frame, text: { content: '新用户' } }]]);
});

test('staging borrows DingTalk credentials and has no Stream of its own', () => {
  assert.ok(['DINGTALK_APP_KEY', 'DINGTALK_APP_SECRET'].every(key => TESTENV_KEYS.includes(key)));
  // The real status response and absence of a Stream call are tested in relay-instant-routing*.test.mjs.
  // a WeChat QR's scene_param that is not a test code is not answered as a wrong one
  assert.match(cut('async function wxkfOne(', '__name(wxkfOne'), /if \(te\.bad && !scene\)/);
});
