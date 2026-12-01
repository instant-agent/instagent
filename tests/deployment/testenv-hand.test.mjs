import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEST_CODES_OBJECT, individualTestCodeAllowed } from '../../relink-relay/live/instant/test-codes.js';

// 11-23: neu.rip's chat runs on the test environment, so its way out into Feishu, DingTalk, WeChat or iMessage hands a
// code the test environment made; production asks there and, when it is that environment's, sends the contact on
// (the relay bundle's own code, run with stand-ins)
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const kv = () => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; };
const secretEqual = async (a, b) => a === b;
const pieces = cut('var TESTENV_ON = ', 'var TESTENV_NEW = ') + cut('var testBadLine = ', 'function testFwd(');
const M = new Function('secretEqual', '__name', 'doStub', 'TEST_CODES_OBJECT', 'individualTestCodeAllowed', `${pieces}\nreturn { testEnv };`)(secretEqual, f => f, () => ({ hasTestCode: async () => false }), TEST_CODES_OBJECT, individualTestCodeAllowed);

// a stand-in test environment holding the given hand codes; records what production asked
const staging = (codes) => {
  const asked = [];
  return { asked, fetch: async (req) => {
    assert.equal(new URL(req.url).pathname, '/testenv/hand');
    assert.equal(req.headers.get('x-testenv'), 'TSHARED1');
    const b = await req.json(); asked.push(b.codes);
    return new Response(JSON.stringify({ found: b.codes.some((c) => codes.includes(c)) }), { headers: { 'content-type': 'application/json' } });
  } };
};
const env = (codes) => ({ STAGING: staging(codes), TESTENV_CODE: 'TSHARED1', RL: kv() });

test("a hand code the test environment made sends the contact there, marked as for test:<code>, the message as it came", async () => {
  const e = env(['HABCDEF2']);
  assert.deepEqual(await M.testEnv(e, 'feishu', 'ou_1', 'From the web HABCDEF2'), { on: true });
  assert.equal(e.RL.m.get('testenv:feishu:ou_1'), '1');
  // later messages go on without asking again
  assert.deepEqual(await M.testEnv(e, 'feishu', 'ou_1', 'hello'), { on: true });
  assert.equal(e.STAGING.asked.length, 1);
  // a WeChat QR's scene_param arrives as test:<hand code>
  const w = env(['HJKLMNP3']);
  assert.deepEqual(await M.testEnv(w, 'wxkf', 'wm_1', 'test:HJKLMNP3'), { on: true });
  assert.equal(w.RL.m.get('testenv:wxkf:wm_1'), '1');
});

test("neu.rip's iMessage opt-in, the hand code after Loop's own code, sends the number there (11-28)", async () => {
  const e = env(['HABCDEF2']);
  assert.deepEqual(await M.testEnv(e, 'loop', '+15550100', 'I\'m in!\n\n"#jFFm-!gwSa" From the web HABCDEF2'), { on: true });
  assert.equal(e.RL.m.get('testenv:loop:+15550100'), '1');
  // the same text without it, as the page sent before, stays in production as someone new
  const p = env(['HABCDEF2']);
  assert.deepEqual(await M.testEnv(p, 'loop', '+15550100', 'I\'m in!\n\n"#jFFm-!gwSa"'), {});
  assert.equal(p.RL.m.has('testenv:loop:+15550100'), false);
});

test("production's own hand codes, unknown codes and plain messages stay in production", async () => {
  const e = env(['HABCDEF2']);
  e.RL.m.set('hand:HQRSTUV4', JSON.stringify({ web: 'web-x' }));
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'From the web HQRSTUV4'), {});
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'From the web HWXYZAB5'), {});
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'hello there'), {});
  assert.equal(e.RL.m.has('testenv:loop:+1555'), false);
  // only the unknown code was asked about; production's own and plain text never reach the test environment
  assert.deepEqual(e.STAGING.asked, [['HWXYZAB5']]);
  // a wrong test code alone is still answered as one
  assert.deepEqual(await M.testEnv(e, 'loop', '+1555', 'test:TNOTREAL9'), { bad: true });
});

// Forwarding gates and read-only hand lookup are exercised through the shared
// route definitions and real Worker in relay-tool-routing*.test.mjs.
