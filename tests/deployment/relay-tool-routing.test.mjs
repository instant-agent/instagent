import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTestenvRoute, testenvRouteGuards } from '../../relink-relay/live/testenv-http-routes.js';
import { agentRoutes, agentToolRouteDefinitions } from '../../relink-relay/live/agent-api.js';
import { publicAgentRoutes, adminAgentRoutes } from '../../relink-relay/live/agent-http-routes.js';
import { prepRoutes } from '../../relink-relay/live/roles.js';
import { runRoute, withHttpRouting, httpRouteFields } from '../../relink-relay/live/http-routing.js';
const json = (body, status = 200) => Response.json(body, { status });
const req = (path, method = 'POST', headers = {}, body = 'unread') => new Request(new URL(path, 'https://relay.and.bot'), { method, headers, ...(['GET', 'HEAD'].includes(method) ? {} : { body }) });
const dispatch = (request, env, extra = {}) => {
  const url = new URL(request.url), match = matchTestenvRoute(request, url, env);
  return match && runRoute(match, request, url, { env, json, ...extra }, testenvRouteGuards);
};

test('testenv internal host precedes secret, method and body; staging namespace precedes fallback', async () => {
  for (const path of ['/testenv/keys', '/testenv/bound']) for (const method of ['GET', 'POST', 'DELETE']) {
    await withHttpRouting(async () => {
      const request = req(path, method, { 'x-testenv-key': 'fixture-key' });
      const response = await dispatch(request, { TESTENV_KEY: 'fixture-key' });
      assert.equal(response.status, 404); assert.equal(request.bodyUsed, false);
      assert.equal(httpRouteFields().http_phase, 'authorization');
    });
  }
  const env = { RELAY_ENV: 'staging', TESTENV_CODE: 'fixture-forward' };
  for (const path of ['/testenv/unknown', '/testenv/person/Fixture', '/testenv/keys', '/testenv/hand']) {
    const denied = req(path);
    assert.equal((await dispatch(denied, env)).status, 403); assert.equal(denied.bodyUsed, false);
  }
  assert.equal(await dispatch(req('/testenv/unknown', 'GET', { 'x-testenv': 'fixture-forward' }), env), null);
  assert.equal(await dispatch(req('https://relay/testenv/keys', 'GET'), {}), null);
});

test('testenv credentials are filtered; hand lookup is read-only; person retains the original owner', async () => {
  const keys = await dispatch(req('https://relay/testenv/keys', 'POST', { 'x-testenv-key': 'fixture-key' }), { TESTENV_KEY: 'fixture-key', CHANNEL: 'fixture-channel', OTHER: 'omit' }, { TESTENV_KEYS: ['CHANNEL'] });
  assert.deepEqual(await keys.json(), { CHANNEL: 'fixture-channel' });
  const env = { RELAY_ENV: 'staging', TESTENV_CODE: 'fixture-forward', RL: { get: async key => key === 'hand:HABCDEFG' ? 'fixture' : null } };
  const headers = { 'x-testenv': 'fixture-forward' };
  const hand = await dispatch(req('/testenv/hand', 'POST', headers, '{"codes":["invalid","habcdefg"]}'), env);
  assert.deepEqual(await hand.json(), { found: true });
  let stored;
  await dispatch(req('/testenv/person/Fixture', 'POST', headers, '{"name":"Fixture"}'), env, { doStub: (_, handle) => ({ loadAll: async body => { assert.equal(handle, 'fixture'); stored = body; return { ok: true }; } }) });
  assert.deepEqual(stored, { name: 'Fixture' });
});

test('Agent feature, bearer and method ordering remain visible without consuming denied bodies', async () => {
  const ids = [...publicAgentRoutes, ...adminAgentRoutes, ...agentToolRouteDefinitions].map(route => route.id);
  assert.equal(new Set(ids).size, ids.length, 'tool and personal-agent interfaces must have distinct names');
  for (const path of ['/agent/ask', '/agent/inbox']) for (const method of ['POST', 'GET', 'DELETE']) {
    await withHttpRouting(async () => {
      const request = req(path, method), url = new URL(request.url);
      assert.equal((await agentRoutes(request, {}, url, {})).status, 410);
      assert.equal(httpRouteFields().route_id, 'agent-tool.' + path.split('/').at(-1));
      assert.equal((await agentRoutes(request, { AGENT_INBOX: 'on' }, url, {})).status, 401);
      assert.equal(request.bodyUsed, false);
    });
  }
  const request = req('/admin/agent-key/Fixture');
  assert.equal((await agentRoutes(request, {}, new URL(request.url), { authed: () => false })).status, 401);
  assert.equal(request.bodyUsed, false);
  const unsupported = req('/admin/agent-key/Fixture', 'GET');
  assert.equal(await agentRoutes(unsupported, {}, new URL(unsupported.url), { authed: () => true }), null);
  const key = 'ak_' + 'a'.repeat(32), allowed = req('/agent/ask', 'DELETE', { authorization: 'Bearer ' + key });
  const env = { AGENT_INBOX: 'on', RL: { get: async stored => { assert.equal(stored, 'agentkey:' + key); return { handle: 'fixture' }; } } };
  assert.equal((await agentRoutes(allowed, env, new URL(allowed.url), {})).status, 405);
  assert.equal(allowed.bodyUsed, false);
});

test('prep subpaths preserve read compatibility and deny destructive methods before touching stored records', async () => {
  const record = { name: 'Fixture' }, env = { RL: { get: async key => { assert.equal(key, 'prep:fixture'); return record; } } };
  for (const suffix of ['/read', '/collect', '/from-bot']) {
    await withHttpRouting(async () => {
      const read = req('/admin/prep/fixture' + suffix, 'GET');
      assert.deepEqual(await (await prepRoutes(read, env, new URL(read.url), { authed: () => true })).json(), record);
      assert.equal(httpRouteFields().route_id, 'prep.' + suffix.slice(1));
      for (const method of ['PUT', 'DELETE']) {
        const request = req('/admin/prep/fixture' + suffix, method);
        assert.equal((await prepRoutes(request, env, new URL(request.url), { authed: () => false })).status, 401);
        assert.equal((await prepRoutes(request, env, new URL(request.url), { authed: () => true })).status, 405);
        assert.equal(request.bodyUsed, false);
      }
    });
  }
});
