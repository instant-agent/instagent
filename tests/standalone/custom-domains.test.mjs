import assert from 'node:assert/strict';
import test from 'node:test';
import site from '../../relink-onepager/neurips-site/worker.js';
import { matchAgentRoute } from '../../relink-relay/live/agent-http-routes.js';

test('configured HTTPS hosts serve personal cards through the same binding without changing localhost', async () => {
  const requests = [];
  const env = {
    PERSONAL_WEB_ORIGIN: 'https://people.example.org', PERSONAL_HANDLE_DOMAIN: 'agents.example.org',
    RELAY: { fetch(request) { requests.push(request.url); return Response.json({ card: true }); } },
  };
  const path = '/.well-known/agent-card.json';
  for (const origin of ['https://orchid.agents.example.org', 'http://orchid.localhost:8884']) {
    assert.equal((await site.fetch(new Request(origin + path), env, {})).status, 200);
    assert.equal(requests.at(-1), `${origin}/a/orchid${path}`);
  }
  for (const origin of ['https://orchid.agents.example.org.invalid', 'https://nested.orchid.agents.example.org', 'http://orchid.agents.example.org']) {
    assert.equal((await site.fetch(new Request(origin + path), env, {})).status, 404);
  }
  const wrongOrigin = new Request('https://people.example.org/api/identity/session', { method: 'POST', headers: { origin: 'https://orchid.agents.example.org' } });
  assert.equal((await site.fetch(wrongOrigin, env, {})).status, 403);
  assert.equal(requests.length, 2);
  const a2a = new Request('https://orchid.agents.example.org/', { method: 'POST' });
  assert.equal(matchAgentRoute(a2a, new URL(a2a.url), new Set(), false, env).params.handle, 'orchid');
});
