import test from 'node:test';
import assert from 'node:assert/strict';
import { runRoute, withHttpRouting, httpRouteFields } from '../../relink-relay/live/http-routing.js';
import { matchMcpRoute, mcpRouteGuards } from '../../relink-relay/live/mcp-http-routes.js';
import { handleIdentityRequest } from '../../relink-relay/live/identity-web.js';
const json = (value, status = 200) => Response.json(value, { status });
const request = (path, method = 'GET', body) => new Request('https://relay.and.bot' + path, { method, body });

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
