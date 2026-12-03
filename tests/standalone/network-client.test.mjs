import assert from 'node:assert/strict';
import test from 'node:test';
import { createNetworkClient } from '../../relink-relay/live/network-client.js';

const origin = 'https://network.example.com';
const token = (generation = 1) => `nja_fixture-owner.${generation}.${'a'.repeat(64)}`;
const settings = () => ({ INTERCONTEXT_NETWORK: 'off', INTERCONTEXT_NETWORK_ORIGIN: origin, INTERCONTEXT_NETWORK_ACCESS_TOKEN: token() });
const owner = { ownerHandle: 'fixture-owner' };
const question = { ...owner, target: 'fixture-peer', question: 'What do you work on?' };
const session = (changes = {}) => Response.json({ ok: true, version: 1, status: 'active', handle: owner.ownerHandle, generation: 1, expires_at: Date.now() + 60_000, scopes: ['a2a:ask'], ...changes });

test('no outbound traffic for missing, unsafe, or unowned configuration', async () => {
  let calls = 0;
  const client = createNetworkClient({ fetcher: async () => { calls++; return session(); } });
  const env = settings();
  for (const incomplete of [{}, { ...env, INTERCONTEXT_NETWORK_ORIGIN: '' }, { ...env, INTERCONTEXT_NETWORK_ACCESS_TOKEN: '' }]) {
    assert.deepEqual(await client.getNetworkCapability(incomplete, owner), { available: false, reason: 'not_configured' });
    assert.equal((await client.askNetwork(incomplete, question)).error, 'not_configured');
  }
  for (const address of ['http://network.example.com', 'https://127.0.0.1', `${origin}/path`, 'https://user@network.example.com']) {
    assert.equal((await client.getNetworkCapability({ ...env, INTERCONTEXT_NETWORK_ORIGIN: address }, owner)).available, false);
  }
  for (const account of [{}, { ownerHandle: 'other-account' }]) {
    assert.equal((await client.getNetworkCapability(env, account)).reason, 'owner_required');
    assert.equal((await client.askNetwork(env, { target: question.target, question: question.question, ...account })).error, 'owner_required');
  }
  for (const target of ['@fixture-peer', 'other/one', '../admin', 'UPPER', 'fixture?peer']) {
    assert.equal((await client.askNetwork(env, { ...question, target })).error, 'invalid_request');
  }
  assert.equal((await client.askNetwork(env, { ...question, question: '字'.repeat(4000) })).error, 'invalid_request');
  assert.equal(calls, 0);
});

test('outbound capability works without changing the local Vault safety switch', async () => {
  const env = Object.freeze({ ...settings(), LOG_ENV: 'local' });
  const client = createNetworkClient({ fetcher: async () => session() });
  assert.equal((await client.getNetworkCapability(env, owner)).available, true);
  assert.equal(env.INTERCONTEXT_NETWORK, 'off');
  const { INTERCONTEXT_NETWORK, ...explicit } = env;
  assert.equal((await client.getNetworkCapability(explicit, owner)).available, true);
});

test('validates capability without caching and closes on revoked, expired, unknown or malformed replies', async () => {
  let next = () => session();
  const client = createNetworkClient({ fetcher: async (url, request) => {
    assert.equal(url, `${origin}/network/session`);
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.authorization, `Bearer ${token()}`);
    assert.deepEqual(JSON.parse(request.body), { version: 1 });
    return next();
  } });
  const env = settings();
  assert.equal((await client.getNetworkCapability(env, owner)).handle, owner.ownerHandle);
  for (const [status, reason] of [[401, 'invalid_token'], [404, 'network_join_disabled'], [503, 'temporarily_unavailable']]) {
    next = () => Response.json({ ok: false }, { status });
    assert.equal((await client.getNetworkCapability(env, owner)).reason, reason);
  }
  next = () => session({ expires_at: Date.now() - 1 });
  assert.equal((await client.getNetworkCapability(env, owner)).reason, 'invalid_token');
  for (const changes of [{ handle: 'other-account' }, { generation: 9 }, { scopes: [] }, { status: 'revoked' }, { oversized: 'x'.repeat(5000) }]) {
    next = () => session(changes);
    assert.equal((await client.getNetworkCapability(env, owner)).reason, 'invalid_response');
  }
  next = () => session();
  assert.equal((await client.getNetworkCapability(env, owner)).available, true);
  assert.equal(env.INTERCONTEXT_NETWORK_ACCESS_TOKEN, token());
});

test('does not follow redirects or send an old credential to a changed origin', async () => {
  const calls = [];
  const client = createNetworkClient({ fetcher: async (url, request) => {
    calls.push(url);
    assert.equal(request.redirect, 'manual');
    return Response.redirect('https://redirect.example.com/token-collector', 307);
  } });
  const env = settings();
  assert.equal((await client.getNetworkCapability(env, owner)).available, false);
  env.INTERCONTEXT_NETWORK_ORIGIN = 'https://replacement.example.com';
  assert.equal((await client.getNetworkCapability(env, owner)).reason, 'origin_changed');
  assert.equal((await client.getNetworkCapability({ ...env }, owner)).reason, 'origin_changed');
  assert.deepEqual(calls, [`${origin}/network/session`]);
});

test('late replies cannot override an origin switch or token rotation', async () => {
  for (const change of [{ INTERCONTEXT_NETWORK_ORIGIN: 'https://replacement.example.com' }, { INTERCONTEXT_NETWORK_ACCESS_TOKEN: token(2) }]) {
    let release;
    const client = createNetworkClient({ fetcher: async () => new Promise((resolve) => { release = resolve; }) });
    const env = settings();
    const pending = client.getNetworkCapability(env, owner);
    Object.assign(env, change);
    release(session());
    assert.equal((await pending).reason, 'configuration_changed');
  }
});

test('validates the JSON-RPC envelope and suppresses an in-flight answer after rotation', async () => {
  let replyMode = 'valid';
  let entered;
  let release;
  const client = createNetworkClient({ fetcher: async (url, request) => {
    if (url.endsWith('/session')) return session();
    assert.equal(url, `${origin}/network/a2a/fixture-peer`);
    const { id, jsonrpc, method, params } = JSON.parse(request.body);
    assert.equal(jsonrpc, '2.0');
    assert.equal(method, 'message/send');
    assert.deepEqual(params.message.parts, [{ kind: 'text', text: question.question }]);
    const answer = () => Response.json({ jsonrpc, id: replyMode === 'wrong-id' ? 'wrong' : id, result: { kind: 'message', role: 'agent', messageId: 'fixture', parts: [{ kind: 'text', text: 'Fixture answer.' }] } });
    if (replyMode === 'held') return new Promise((resolve) => { release = () => resolve(answer()); entered(); });
    return answer();
  } });
  const env = settings();
  assert.deepEqual(await client.askNetwork(env, question), { ok: true, answer: 'Fixture answer.' });
  replyMode = 'wrong-id';
  assert.equal((await client.askNetwork(env, question)).error, 'invalid_response');
  replyMode = 'held';
  const waiting = new Promise((resolve) => { entered = resolve; });
  const pending = client.askNetwork(env, question);
  await waiting;
  env.INTERCONTEXT_NETWORK_ACCESS_TOKEN = token(2);
  release();
  assert.equal((await pending).error, 'configuration_changed');
});
