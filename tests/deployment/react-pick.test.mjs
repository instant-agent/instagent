import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reactPick, reactFallback, reactPut, reactTake, REACT_KINDS } from '../../relink-relay/live/instant/react-pick.js';

// The reaction on a message as it arrives follows what it means (11-30, the user: "im里回复的表情根据语义做一些多样性变化。不要都是一个眼睛").
const kv = () => { const m = new Map(); return { m, get: async (k, t) => m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };

test('the model names a kind; its face is one of that kind, warm kinds stay, working ones come off', async () => {
  const thanks = await reactPick({}, '谢谢你！', 'm1', { complete: async () => 'thanks' });
  assert.equal(thanks.kind, 'thanks'); assert.equal(thanks.working, false);
  assert.ok(REACT_KINDS.thanks.slice(2).some(([e]) => e === thanks.e));
  const ppl = await reactPick({}, 'who works on evals here?', 'm2', { complete: async () => 'People.' });
  assert.equal(ppl.kind, 'people'); assert.equal(ppl.working, true); assert.ok(ppl.fs);
  // the same kind, different messages: not one face every time
  const faces = new Set(); for (let i = 0; i < 30; i++) faces.add((await reactPick({}, 'hi', `id${i}`, { complete: async () => 'hello' })).e);
  assert.ok(faces.size > 1);
});

test('no answer, a slow one or nonsense: a working face, not always the eyes', async () => {
  const slow = await reactPick({}, 'hello', 'm3', { complete: () => new Promise((r) => setTimeout(() => r('hello'), 200)), ms: 20 });
  assert.equal(slow.working, true);
  assert.equal((await reactPick({}, 'x', 'm4', { complete: async () => 'banana' })).working, true);
  const fb = new Set(); for (let i = 0; i < 30; i++) fb.add(reactFallback(`f${i}`).e);
  assert.ok(fb.size > 2, [...fb].join(' '));
});

test('a turn that ends before the reaction lands takes it off when it lands', async () => {
  const env = { RL: kv() }; const off = [];
  assert.equal(await reactTake(env, 'loop', 'a'), null);
  await reactPut(env, 'loop', 'a', '🤔', async (v) => off.push(v));
  assert.deepEqual(off, ['🤔']);
  await reactPut(env, 'loop', 'b', '🫡', async (v) => off.push(v));
  assert.equal(await reactTake(env, 'loop', 'b'), '🫡');
  assert.equal(off.length, 1);
});

test('Loop and Feishu both react through the picker, off the webhook path', () => {
  const idx = fs.readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(idx, /ctx\.waitUntil\(\(async \(\) => \{\n\s+const p = await reactPick\(env, ev\.text, im\.msgId\);/);
  assert.doesNotMatch(idx, /LOOP_SEEN/);
  const fe = fs.readFileSync(new URL('../../relink-relay/live/instant/feishu.js', import.meta.url), 'utf8');
  assert.match(fe, /await reactPick\(env, text, im\.msg\)/);
});

test('DingTalk: the robot\'s emotion reply under the message, beside the turn, recalled when a working one is done', async () => {
  const { dingtalkReact, dingtalkUnreact } = await import('../../relink-relay/live/instant/dingtalk.js');
  const calls = []; const f0 = globalThis.fetch;
  globalThis.fetch = async (u, o) => { calls.push([String(u), o?.body ? JSON.parse(o.body) : null]); return new Response(JSON.stringify(String(u).includes('oauth2') ? { accessToken: 't', expireIn: 7200 } : { success: true }), { status: 200 }); };
  try {
    const kvs = new Map(); const env = { DINGTALK_APP_KEY: 'dingabc', DINGTALK_APP_SECRET: 's', RL: { get: async (k, t) => kvs.has(k) ? (t === 'json' ? JSON.parse(kvs.get(k)) : kvs.get(k)) : null, put: async (k, v) => { kvs.set(k, v); }, delete: async (k) => { kvs.delete(k); } } };
    await dingtalkReact(env, { msg: 'msgX', chat: 'cidY' }, '');
    const rep = calls.find(([u]) => u.endsWith('/v1.0/robot/emotion/reply'));
    assert.ok(rep, calls.map((c) => c[0]).join(' '));
    assert.equal(rep[1].robotCode, 'dingabc'); assert.equal(rep[1].openMsgId, 'msgX'); assert.equal(rep[1].openConversationId, 'cidY');
    assert.equal(rep[1].emotionType, 2); assert.equal(rep[1].textEmotion.text, rep[1].emotionName);
    assert.ok(await dingtalkUnreact(env, { msg: 'msgX', chat: 'cidY' }, rep[1].emotionName));
    assert.ok(calls.some(([u]) => u.endsWith('/v1.0/robot/emotion/recall')));
  } finally { globalThis.fetch = f0; }
  const idx = fs.readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(idx, /reactTake\(this\.env, "dingtalk", m\.im\.msg\)/);
});
