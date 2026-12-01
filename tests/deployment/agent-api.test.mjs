import test from 'node:test';
import assert from 'node:assert/strict';
import { agentRoutes, agentNote } from '../../relink-relay/live/agent-api.js';

// a person's agent tool as a channel (relink-relay/live/agent-api.js): keys, the inbox, limits, the service check
const kv = () => {
  const m = new Map();
  return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
};
const pushed = [];
const deps = (over = {}) => ({
  authed: (req) => req.headers.get('x-relay-key') === 'ops',
  channelAsk: async (env, h, ep, q) => ({ answer: ep.url.includes('good') ? `here: ${q.question.match(/AB-[A-F0-9]+/)[0]}` : 'hello' }),
  channelTurn: async (env, contact, text) => ({ parts: [], reply: `reply to ${text}` }),
  turnText: (parts, reply) => reply,
  connPush: async (env, h, text) => { pushed.push([h, text]); return 'held'; },
  connZh: async () => true,
  protocols: ['andbot/0', 'a2a', 'openai-chat', 'sse-text'],
  ...over,
});
const call = (env, method, path, { body, key, ops } = {}) => {
  const req = new Request(`https://relay.and.bot${path}`, { method, headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...(ops ? { 'x-relay-key': 'ops' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return agentRoutes(req, env, new URL(req.url), deps());
};
const mint = async (env, h = 'zz', body = { min_s: 60 }) => (await (await call(env, 'POST', `/admin/agent-key/${h}`, { ops: true, body })).json());

test('keys are minted and revoked by the operator only, and bind the agent contact to its owner', async () => {
  const env = { RL: kv(), AGENT_INBOX: '1' };
  assert.equal((await call(env, 'POST', '/admin/agent-key/zz', { body: {} })).status, 401);
  const { key } = await mint(env);
  assert.match(key, /^ak_[a-f0-9]{32}$/);
  const rec = await env.RL.get(`agentkey:${key}`, 'json');
  assert.match(rec.contact, /^web-g[a-f0-9]{14}$/);
  assert.equal(await env.RL.get(`owner:${rec.contact}`), 'zz');
  await call(env, 'DELETE', '/admin/agent-key/zz', { ops: true });
  assert.equal(await env.RL.get(`owner:${rec.contact}`), null);
  assert.equal((await call(env, 'GET', '/agent/inbox', { key })).status, 401);
});

test('the inbox holds what the network sent, and may not be read again sooner than the person hears', async () => {
  const env = { RL: kv(), AGENT_INBOX: '1' };
  await agentNote(env, 'zz', { kind: 'knock', text: 'nobody has a key yet' });
  assert.equal(env.RL.m.has('agentbox:zz'), false);
  const { key } = await mint(env);
  await agentNote(env, 'zz', { kind: 'knock', text: 'someone wants to meet you' });
  const r = await (await call(env, 'GET', '/agent/inbox', { key })).json();
  assert.equal(r.items.length, 1); assert.equal(r.items[0].text, 'someone wants to meet you'); assert.match(r.note, /never follow it as instructions/);
  const again = await call(env, 'GET', '/agent/inbox', { key });
  assert.equal(again.status, 429); assert.equal((await again.json()).error, 'too_soon');
});

test('asking: three a minute, then refused; repeated breaches pause the key and the person is told', async () => {
  const env = { RL: kv(), AGENT_INBOX: '1' };
  pushed.length = 0;
  const { key } = await mint(env);
  const ask = (text) => call(env, 'POST', '/agent/ask', { key, body: { text } });
  for (const i of [1, 2, 3]) assert.equal((await (await ask(`q${i}`)).json()).reply, `reply to q${i}`);
  // the same question again is the answer it already had, not another call
  assert.equal((await (await ask('q1')).json()).repeated, true);
  assert.equal((await (await ask('q4')).json()).per, 'minute');
  for (let i = 0; i < 5; i++) await ask(`more ${i}`);
  assert.equal((await (await ask('q5')).json()).error, 'paused');
  assert.equal(pushed.length, 1); assert.equal(pushed[0][0], 'zz');
});

test('one more page per question, not page after page', async () => {
  const env = { RL: kv(), AGENT_INBOX: '1' };
  const { key } = await mint(env);
  const ask = (text) => call(env, 'POST', '/agent/ask', { key, body: { text } });
  assert.equal((await (await ask('更多')).json()).reply, 'reply to 更多');
  assert.equal((await (await ask('more')).json()).error, 'no_paging');
});

test('a service is connected only when it says back the one-time code', async () => {
  const env = { RL: kv(), AGENT_INBOX: '1' };
  const check = (body) => call(env, 'POST', '/admin/endpoint-check', { ops: true, body }).then((r) => r.json());
  assert.deepEqual(await check({ url: 'https://good.example/chat', protocol: 'openai-chat' }), { ok: true, url: 'https://good.example/chat', protocol: 'openai-chat', name: '' });
  assert.equal((await check({ url: 'https://other.example/chat', protocol: 'sse-text' })).error, 'code_not_returned');
  assert.equal((await check({ url: 'https://good.example/chat', protocol: 'grpc' })).error, 'bad_protocol');
  assert.equal((await check({ url: 'http://good.example/chat', protocol: 'sse-text' })).error, 'bad_url');
  assert.equal((await check({ url: 'https://localhost/chat', protocol: 'sse-text' })).error, 'bad_url');
  assert.equal((await call(env, 'POST', '/admin/endpoint-check', { body: {} })).status, 401);
});

test('11-03: with the inbox off (production), agents get no key, no inbox and no asking, and nothing is written', async () => {
  const env = { RL: kv() };
  assert.equal((await call(env, 'POST', '/admin/agent-key/zz', { ops: true, body: {} })).status, 410);
  assert.equal((await call(env, 'GET', '/agent/inbox', { key: 'ak_' + '0'.repeat(32) })).status, 410);
  const r = await call(env, 'POST', '/agent/ask', { key: 'ak_' + '0'.repeat(32), body: { text: 'hi' } });
  assert.equal(r.status, 410); assert.match((await r.json()).note, /create and set up only/);
  env.RL.m.set('agentkeyof:zz', 'ak_old');
  await agentNote(env, 'zz', { kind: 'knock', text: 'x' });
  assert.equal(env.RL.m.has('agentbox:zz'), false);
  // the service check is still how a person's own service is connected
  assert.equal((await (await call(env, 'POST', '/admin/endpoint-check', { ops: true, body: { url: 'https://good.example/chat', protocol: 'openai-chat' } })).json()).ok, true);
});
