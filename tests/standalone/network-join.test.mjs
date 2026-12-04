import assert from 'node:assert/strict';
import test from 'node:test';
import { matchRootHttpRoute } from "../../relink-relay/live/root-http-routes.js";
import { runRoute } from "../../relink-relay/live/http-routing.js";
import { askNetwork, joinNetwork, networkCaller, networkState } from '../../relink-relay/live/join-network.js';

const kv = () => { const m = new Map(); return { get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; };

test('without a join code the agent is standalone and no network call is made', async () => {
  const env = { RL: kv() };
  let called = 0;
  const fetcher = async () => { called++; return Response.json({}); };
  assert.deepEqual(await networkState(env), { joined: false });
  assert.deepEqual(await joinNetwork(env, 'alex', fetcher), { ok: false, error: 'no_join_code' });
  assert.deepEqual(await askNetwork(env, 'alex', 'hello', fetcher), { ok: false, error: 'not_joined' });
  assert.equal(await networkCaller(env, 'anything'), false);
  assert.equal(called, 0);
});

test('a join code registers the agent card, then questions go over A2A with the issued key', async () => {
  const env = { RL: kv(), NETWORK_VAULT_KEY: btoa("x".repeat(32)), NETWORK_JOIN_CODE: 'JOIN-1234', NETWORK_ORIGIN: 'https://network.example.com', RELAY_PUBLIC_URL: 'https://agent.example.com' };
  const seen = [];
  const fetcher = async (url, init) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    if (url.endsWith('/network/join')) {
      const { verification } = seen.at(-1).body;
      const probe = async (path, token) => {
        const req = new Request(path, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'x-network-challenge': 'nonce-123456' } });
        const route = matchRootHttpRoute(req, new URL(path), env);
        return runRoute(route, req, new URL(path), { env }, { 'public-handler': () => null });
      };
      assert.equal((await probe(verification.url, 'invalid')).status, 403);
      assert.equal((await probe(verification.url.replace('/alex', '/other'), verification.token)).status, 403);
      assert.deepEqual(await (await probe(verification.url, verification.token)).json(), { challenge: 'nonce-123456' });
      return Response.json({ ok: true, agent: 'hub', key: 'outbound-key', inbound_key: 'inbound-key' });
    }
    return Response.json({ jsonrpc: '2.0', id: 1, result: { kind: 'message', role: 'agent', parts: [{ kind: 'text', text: 'network answer' }] } });
  };
  assert.deepEqual(await joinNetwork(env, 'alex', fetcher), { ok: true, agent: 'hub' });
  assert.equal(seen[0].url, 'https://network.example.com/network/join');
  const { verification, ...registration } = seen[0].body;
  assert.equal(verification.url, "https://agent.example.com/network/verify/alex");
  assert.deepEqual(registration, { code: 'JOIN-1234', handle: 'alex', card_url: 'https://agent.example.com/a/alex/card' });
  assert.deepEqual(await networkState(env), { joined: true, origin: 'https://network.example.com', agent: 'hub' });
  assert.deepEqual(await askNetwork(env, 'alex', 'who works on agent memory?', fetcher), { ok: true, answer: 'network answer' });
  assert.equal(await networkCaller(env, 'inbound-key', 'other'), "wrong_handle");
  assert.deepEqual(await askNetwork(env, 'other', 'private question', fetcher), { ok: false, error: 'not_joined' });
  assert.deepEqual(await networkState(env, 'other'), { joined: false });
  assert.equal(seen.length, 2);
  const stored = await env.RL.get('network:join:handle:alex');
  for (const secret of ['JOIN-1234', 'inbound-key', 'outbound-key']) assert.ok(!stored.includes(secret));
  assert.deepEqual(await networkState({ ...env, NETWORK_ORIGIN: 'https://other.example' }), { joined: false });
  assert.equal(seen[1].url, 'https://network.example.com/a2a/hub');
  assert.equal(seen[1].init.headers.authorization, 'Bearer outbound-key');
  assert.equal(seen[1].body.method, 'message/send');
  assert.equal(await networkCaller(env, 'inbound-key', 'alex'), true);
  assert.equal(await networkCaller(env, 'outbound-key', 'alex'), false);
  const other = async () => Response.json({ ok: true, agent: 'hub', key: 'second-out', inbound_key: 'second-in' });
  await joinNetwork(env, 'blair', other);
  assert.equal(await networkCaller(env, 'inbound-key', 'alex'), true);
  assert.equal(await networkCaller(env, 'second-in', 'blair'), true);
  assert.equal(await networkCaller(env, 'second-in', 'alex'), "wrong_handle");
  assert.equal(await networkCaller(env, 'inbound-key', 'blair'), "wrong_handle");
});

test('a join the network refuses leaves the agent standalone', async () => {
  const env = { RL: kv(), NETWORK_VAULT_KEY: btoa("x".repeat(32)), NETWORK_JOIN_CODE: 'JOIN-1234', NETWORK_ORIGIN: 'https://network.example.com' };
  const r = await joinNetwork(env, 'alex', async () => Response.json({ ok: false, error: 'code_not_valid' }, { status: 403 }));
  assert.deepEqual(r, { ok: false, error: 'code_not_valid' });
  assert.deepEqual(await networkState(env), { joined: false });
});
