import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// a tester's own contact made someone new in either environment (relink-relay/live/index.js, 11-04): forgetContact, used by
// the test environment's 新用户 and by /admin/forget behind the ops key
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const fn = src.slice(src.indexOf('async function forgetContact('), src.indexOf('__name(forgetContact, "forgetContact");'));
const run = async (contact, who) => {
  const deleted = [], forgot = [], reset = [];
  const env = { RL: { delete: async (k) => { deleted.push(k); } }, IDENTITY: {} };
  const doStub = (_ns, name) => ({ reset: async (setup) => { reset.push([name, setup]); } });
  const registry = () => ({ call: async (m, a) => { forgot.push([m, a.contact]); return { ok: true }; } });
  const f = new Function('doStub', 'registry', `${fn}; return forgetContact;`)(doStub, registry);
  const r = await f(env, contact, '', who);
  return { r, deleted, forgot, reset };
};

test('a number: thread, setup, draft, review and its owner bindings go', async () => {
  const { deleted, forgot, reset } = await run('web-l2dc11055cf1f29', '+16035550100');
  assert.deepEqual(reset, [['web-l2dc11055cf1f29|enam', true]]);
  for (const k of ['imdraft:web-l2dc11055cf1f29', 'obstart:web-l2dc11055cf1f29', 'review:web-l2dc11055cf1f29', 'owner:web-l2dc11055cf1f29', 'owner:16035550100', 'owner:6035550100', 'owner-exact:+16035550100']) assert.ok(deleted.includes(k), k);
  assert.deepEqual(forgot.map((x) => x[1]).sort(), ['+16035550100', 'web-l2dc11055cf1f29']);
});

test('a Feishu id: no number bindings, nothing preset is named', async () => {
  const { deleted } = await run('web-fcde28457e22f02', 'ou_abc');
  assert.ok(!deleted.some((k) => /^owner:\d|presets|pchar|talk/.test(k)));
});

// 11-23 (the user, for tom on tom.neu.rip: "发新用户…你至少是一串专门他用的码吧"): a reset code made for one person,
// sent in the web chat or a chat app of the test environment, makes that chat someone new, once; the page's vouch
// (agentof:<contact>) goes with the rest
test('a reset code of their own, in the web chat and the chat apps, used once', async () => {
  const { deleted } = await run('web-s67370b9bcd55', '');
  assert.ok(deleted.includes('agentof:web-s67370b9bcd55'));
  const at = src.indexOf('async function publicChat(');
  const blk = src.slice(at, src.indexOf('const hour = Math.floor(Date.now() / 36e5);', at));
  assert.match(blk, /if \(RESET_CODE\.test\(text\)\) \{ const r = await resetByCode\(env, contact, principal\?\.contact \|\| contact, text\);/);
  assert.doesNotMatch(blk, /TESTENV_NEW/);                                   // a plain 新用户 does nothing on the web
  assert.match(src, /if \(RESET_CODE\.test\(text\)\) \{ const r = await resetByCode\(env, contact, identity\?\.contact \|\| who, text, who\);/);
  // the code: test environment only, one person, deleted when used, 7 days
  const fn = src.slice(src.indexOf('async function resetByCode('), src.indexOf('__name(resetByCode'));
  const RESET_CODE = /^\s*reset[:：]\s*([A-Z2-9]{8})\s*$/i;
  const kv = new Map([['resetcode:AB23CD45', JSON.stringify({ handle: 'tom' })]]), forgot = [];
  const reset = new Function('RESET_CODE', 'forgetContact', 'pulse', `${fn}; return resetByCode;`)(RESET_CODE, async (...a) => forgot.push(a.slice(1)), async () => {});
  const env = { RELAY_ENV: 'staging', RL: { get: async (k) => JSON.parse(kv.get(k) || 'null'), delete: async (k) => kv.delete(k) } };
  assert.equal((await reset(env, 'web-s1', 'web-s1', 'reset:ab23cd45')).handle, 'tom');
  assert.deepEqual(forgot, [['web-s1', 'web-s1', '']]);
  assert.equal((await reset(env, 'web-s2', 'web-s2', 'reset:AB23CD45')).ok, false);   // used once
  kv.set('resetcode:ZZ23CD45', JSON.stringify({ handle: 'tom' }));
  assert.equal((await reset({ ...env, RELAY_ENV: 'production' }, 'web-s3', 'web-s3', 'reset:ZZ23CD45')).ok, false);
});
