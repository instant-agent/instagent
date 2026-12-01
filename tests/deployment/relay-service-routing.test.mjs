import test from 'node:test';
import assert from 'node:assert/strict';
import { runRoute, withHttpRouting, httpRouteFields } from '../../relink-relay/live/http-routing.js';
import { matchMcpRoute, mcpRouteGuards } from '../../relink-relay/live/mcp-http-routes.js';
import { matchOpsRoute, matchOpsAdminRoute, opsRouteGuards } from '../../relink-relay/live/ops-http-routes.js';
import { matchEventRoomRoute, eventRoomRoutes } from '../../relink-relay/live/network/event-room-routes.js';
import { handleIdentityRequest } from '../../relink-relay/live/identity-web.js';
import { matchNetworkAdminRoute } from '../../relink-relay/live/network/admin-http-routes.js';
const json = (value, status = 200) => Response.json(value, { status });
const request = (path, method = 'GET', body) => new Request('https://relay.and.bot' + path, { method, body });

test('network writes retain the state owner, stored keys and legacy method acceptance', async () => {
  const saved = new Map(), env = { RL: { put: async (key, value) => saved.set(key, JSON.parse(value)), get: async key => saved.get(key) } };
  const execute = async (path, method, body, dependencies = {}) => {
    const req = request(path, method, body), url = new URL(req.url), match = matchNetworkAdminRoute(req, url);
    assert.ok(match);
    const denied = await runRoute(match, req, url, { env, json, ...dependencies }, { admin: () => json({}, 401) });
    assert.equal(denied.status, 401); assert.equal(req.bodyUsed, false);
    return runRoute(match, req, url, { env, json, ...dependencies }, { admin: () => null });
  };
  await execute('/admin/code/abcd', 'PUT', '{"node":"fixture-node"}');
  assert.deepEqual(saved.get('code:ABCD'), { node: 'fixture-node' });
  await execute('/admin/node/fixture-node', 'PUT', '{"name":"Fixture","id":"wrong"}', {
    NODE_DEFAULT: 'default-node', nodeState: async (received, refresh) => {
      assert.equal(received, env); assert.equal(refresh, true);
      return { desc: { 'fixture-node': saved.get('node:fixture-node') }, members: {}, layers: {}, ids: saved.get('nodes') };
    },
  });
  assert.deepEqual(saved.get('node:fixture-node'), { name: 'Fixture', id: 'fixture-node' });
  assert.deepEqual(saved.get('nodes'), ['default-node', 'fixture-node']);
  await execute('/admin/node/fixture-node/members', 'POST', '{"add":[{"handle":"fixture"}]}', {
    nodeMembersEdit: async (received, node, add, remove) => {
      assert.equal(received, env); assert.equal(node, 'fixture-node'); assert.deepEqual(remove, []);
      saved.set('members', add); return add;
    },
  });
  assert.deepEqual(saved.get('members'), [{ handle: 'fixture' }]);
  const get = request('/admin/node/fixture-node', 'DELETE');
  assert.equal(matchNetworkAdminRoute(get, new URL(get.url)).route.id, 'network.node');
  const bad = request('/admin/node/fixture-node/members', 'GET');
  assert.equal(matchNetworkAdminRoute(bad, new URL(bad.url)), null);
});

test('ops feed passes pagination and filters; links use the active event', async () => {
  const env = { IM_NODE: 'fixture-node', RL: { get: async () => [{ role: 'speaker', status: 'built' }] },
    BIO_LLM: { usage: async since => { assert.equal(since, 123); return { from: 456, tokens: 12 }; } } };
  const req = request('/ops/api/pulse?offset=3&before=9&only=conn,msg&limit=999'), url = new URL(req.url);
  const response = await runRoute(matchOpsRoute(req, url), req, url, { env, json, PULSE_START: 123, withTimeout: promise => promise, opsOk: async () => true, doStub: () => ({
    pulseRead: async options => { assert.equal(options.costFrom, 456); assert.equal(options.offset, 3); assert.equal(options.before, 9); assert.equal(options.limit, 500); assert.deepEqual(options.only, ['conn', 'msg']); return { rows: [{ kind: 'conn' }] }; },
  }) }, opsRouteGuards);
  const feed = await response.json();
  assert.deepEqual(feed.members, { total: 1, role: { speaker: 1 }, status: { built: 1 } });
  assert.deepEqual(feed.rows, [{ kind: 'conn' }]);
  assert.deepEqual(feed.usage, { from: 456, tokens: 12 });
  const links = request('/ops/api/links'), linksUrl = new URL(links.url);
  const result = await runRoute(matchOpsRoute(links, linksUrl), links, linksUrl, { env, json, opsOk: async () => true,
    opsLinks: async (received, node) => { assert.equal(received, env); assert.equal(node, 'fixture-node'); return { pairs_both_yes: 2 }; },
  }, opsRouteGuards);
  assert.deepEqual(await result.json(), { pairs_both_yes: 2 });
});

test('MCP exact credentials are passed only to handlers, never route log fields', async () => {
  for (const [path, id, field] of [['/mcp/mk_' + 'a'.repeat(24), 'mcp.rpc', 'key'], ['/mcp-upload/mu_' + 'b'.repeat(32), 'mcp.upload', 'token']]) {
    for (const method of ['GET', 'POST', 'DELETE', 'OPTIONS']) {
      await withHttpRouting(async () => {
        const req = request(path, method), url = new URL(req.url), match = matchMcpRoute(req, url);
        const handler = (received, env, value) => { assert.equal(received, req); assert.equal(value, match.params[field]); return json({ ok: true }); };
        assert.equal((await runRoute(match, req, url, { mcpHandle: handler, mcpUpload: handler }, mcpRouteGuards)).status, 200);
        assert.equal(httpRouteFields().route_id, id);
        assert.ok(!JSON.stringify(httpRouteFields()).includes(match.params[field]));
      });
    }
    for (const bad of [path + '/', path.toUpperCase(), path.slice(0, -1)]) assert.equal(matchMcpRoute(request(bad), new URL(request(bad).url)), null);
  }
  const req = request('/mcp-key', 'POST', 'unread');
  const response = await runRoute(matchMcpRoute(req, new URL(req.url)), req, new URL(req.url), { env: { RELAY_ENV: 'staging', TESTENV_CODE: 'fixture' }, json, mcpKey: () => assert.fail('denied') }, mcpRouteGuards);
  assert.equal(response.status, 403);
  assert.equal(req.bodyUsed, false);
});

test('ops scopes apply before method rejection; unknown paths keep send authorization', async () => {
  for (const [path, scope] of [['links', 'view'], ['pulse', 'view'], ['groups', 'view'], ['wanted', 'wanted'], ['context', 'context'], ['report', 'report'], ['broadcast', 'send'], ['broadcasts', 'send'], ['unknown', 'send']]) {
    const req = request('/ops/api/' + path, 'DELETE', 'unread'), url = new URL(req.url), match = matchOpsRoute(req, url);
    for (const allow of [false, true]) {
      const res = await runRoute(match, req, url, { env: {}, json, opsOk: async (r, env, actual) => { assert.equal(actual, scope); return allow; } }, opsRouteGuards);
      assert.equal(res.status, allow ? 404 : 401);
      assert.equal(req.bodyUsed, false);
    }
  }
});

test('ops snapshot aliases write the same state and each read checks its own scope', async () => {
  const saved = new Map(), env = { RL: { put: async (key, value) => saved.set(key, value), get: async key => saved.get(key) } };
  for (const path of ['/admin/ops-context', '/admin/ops-page/context']) {
    const req = request(path, 'PUT', '<p>Fixture</p>'), url = new URL(req.url), match = matchOpsAdminRoute(req, url);
    assert.equal((await runRoute(match, req, url, { env, json }, { admin: () => json({}, 401) })).status, 401);
    assert.equal(req.bodyUsed, false);
    assert.equal((await runRoute(match, req, url, { env, json }, { admin: () => null })).status, 200);
  }
  const req = request('/ops/api/context'), url = new URL(req.url), match = matchOpsRoute(req, url);
  const res = await runRoute(match, req, url, { env, json, opsOk: async (_, __, scope) => scope === 'context' }, opsRouteGuards);
  assert.equal(await res.text(), '<p>Fixture</p>');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual([...saved.keys()], ['ops:context:page']);
});

test('event room admin refusal precedes body reads; event args and feature-off behavior survive', async () => {
  const req = request('/admin/eroom/ownerpass', 'POST', '{"node":"fixture-node"}'), url = new URL(req.url);
  assert.equal((await eventRoomRoutes(req, {}, url, { json }, { admin: () => json({}, 401) })).status, 401);
  assert.equal(req.bodyUsed, false);
  assert.deepEqual(await (await eventRoomRoutes(req, {}, url, { json }, { admin: () => null })).json(), { off: true });
  const arrive = request('/admin/eroom/arrive/Fixture?node=fixture-node&force=1', 'POST');
  const res = await eventRoomRoutes(arrive, {}, new URL(arrive.url), { json, eroomEvent: async (env, node, event) => {
    assert.equal(node, 'fixture-node'); assert.deepEqual(event, { kind: 'arrive', h: 'fixture', force: true }); return { queued: 1 };
  } }, { admin: () => null });
  assert.deepEqual(await res.json(), { queued: 1 });
  assert.equal(matchEventRoomRoute(request('/admin/eroom/ownerpass', 'DELETE'), new URL('https://relay.and.bot/admin/eroom/ownerpass')), null);
  await assert.rejects(eventRoomRoutes(request('/admin/eroom'), {}, new URL('https://relay.and.bot/admin/eroom'), { json }), /Missing HTTP route guard/);
});

test('identity keeps namespace, method and configuration rejection order', async () => {
  assert.equal(await handleIdentityRequest(request('/elsewhere'), {}), null);
  for (const [path, method, status, id] of [['/identity/session', 'DELETE', 405, 'identity.session'], ['/identity/unknown', 'POST', 404, 'identity.not-found'], ['/identity/bindings', 'GET', 503, 'identity.bindings']]) {
    await withHttpRouting(async () => {
      assert.equal((await handleIdentityRequest(request(path, method), {})).status, status);
      assert.equal(httpRouteFields().route_id, id);
      assert.equal((await handleIdentityRequest(request(path, method), { RELAY_ENV: 'staging', TESTENV_CODE: 'fixture' })).status, 403);
      assert.equal(httpRouteFields().http_phase, 'authorization');
    });
  }
});
