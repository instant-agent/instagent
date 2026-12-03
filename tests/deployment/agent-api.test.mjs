import test from 'node:test';
import assert from 'node:assert/strict';
import { agentRoutes } from '../../relink-relay/live/agent-api.js';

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

test('retired agent credentials can be revoked but cannot be minted', async () => {
  const env = { RL: kv() };
  assert.equal((await call(env, 'POST', '/admin/agent-key/zz', { ops: true, body: {} })).status, 410);
  env.RL.m.set('agentkeyof:zz', 'old-key');
  env.RL.m.set('agentkey:old-key', JSON.stringify({ contact: 'test-contact' }));
  env.RL.m.set('owner:test-contact', 'zz');
  assert.equal((await call(env, 'DELETE', '/admin/agent-key/zz', { ops: true })).status, 200);
  assert.equal(env.RL.m.size, 0);
});
