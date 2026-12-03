import test from 'node:test';
import assert from 'node:assert/strict';
import { agentRoutes, agentToolRouteDefinitions } from '../../relink-relay/live/agent-api.js';
import { publicAgentRoutes, adminAgentRoutes } from '../../relink-relay/live/agent-http-routes.js';
const req = (path, method = 'POST', headers = {}, body = 'unread') => new Request(new URL(path, 'https://relay.and.bot'), { method, headers, ...(['GET', 'HEAD'].includes(method) ? {} : { body }) });
test('agent endpoint administration authenticates before reading the body', async () => {
  const ids = [...publicAgentRoutes, ...adminAgentRoutes, ...agentToolRouteDefinitions].map(route => route.id);
  assert.equal(new Set(ids).size, ids.length);
  const request = req('/admin/agent-key/Fixture');
  assert.equal((await agentRoutes(request, {}, new URL(request.url), { authed: () => false })).status, 401);
  assert.equal(request.bodyUsed, false);
  const unsupported = req('/admin/agent-key/Fixture', 'GET');
  assert.equal(await agentRoutes(unsupported, {}, new URL(unsupported.url), { authed: () => true }), null);
});
