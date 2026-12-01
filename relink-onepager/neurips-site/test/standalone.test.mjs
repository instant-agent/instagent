import test from 'node:test';
import assert from 'node:assert/strict';
import site from '../worker.js';

const local = 'http://localhost:8884';
const context = { waitUntil() {} };
const sessionCookie = '__Host-andbot_session=' + '1'.repeat(64);
function request(path, env, options) {
  return site.fetch(new Request(local + path, options), { INTERCONTEXT_NETWORK: 'off', ...env }, context);
}

test('network-free site reads only the profile of the account returned by the local relay', async () => {
  const paths = [];
  const relay = { async fetch(req) {
    const path = new URL(req.url).pathname;
    paths.push(path);
    if (path === '/whoami') {
      assert.equal(req.headers.get('origin'), 'https://www.neu.rip');
      assert.equal(req.headers.get('cookie'), sessionCookie);
      return Response.json({ handle: 'fictional-local' });
    }
    assert.equal(path, '/a/fictional-local/profile');
    return Response.json({ name: 'Local Person', affiliation: 'Fictional Lab' });
  } };
  const response = await request('/me', { RELAY: relay }, { headers: { cookie: sessionCookie } });
  assert.equal(response.status, 200);
  const me = await response.json();
  assert.equal(me.person.handle, 'fictional-local');
  assert.equal(me.person.name, 'Local Person');
  assert.equal(me.personal, true);
  assert.deepEqual(paths, ['/whoami', '/a/fictional-local/profile']);
});

test('identity outage leaves the account unavailable', async () => {
  const response = await request('/me', { RELAY: { fetch: async () => new Response(null, { status: 503 }) } },
    { headers: { cookie: sessionCookie } });
  assert.equal(response.status, 503);
});

test('personal address and an old invitation never identify two unrelated visitors as its owner', async () => {
  for (const handle of [null, 'other-person']) {
    const relay = { async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === '/whoami') return Response.json({ handle });
      assert.equal(path, '/a/fictional-local/profile');
      return Response.json({ name: 'Local Person', facets: { skills: ['Painting'], intent: ['private intent'] } });
    } };
    const response = await site.fetch(new Request('http://fictional-local.localhost:8884/me', {
      headers: { cookie: sessionCookie + '; nr_inv=hfictional-local.abcd' }
    }), { INTERCONTEXT_NETWORK: 'off', RELAY: relay }, context);
    const view = await response.json();
    assert.equal(view.visitor, true);
    assert.equal(view.person, undefined);
    assert.equal(view.owner.handle, 'fictional-local');
    assert.deepEqual(Object.keys(view.ownerFacets).sort(), ['interest', 'skills', 'tools']);
  }
});

test('disabled directory, recommendation and group paths reach no service', async () => {
  for (const path of ['/pc/person/100', '/peer?id=100', '/api/conn', '/api/conn/act', '/api/hf/near', '/api/gathers']) {
    assert.equal((await request(path, {})).status, 404, path);
  }
});

test('local proxy refuses cross-site writes before origin translation', async () => {
  const response = await request('/api/self', {}, { method: 'POST', headers: { origin: 'https://example.invalid' } });
  assert.equal(response.status, 403);
});

test('browser identity writes keep the local origin requirement and reach the bound Relay', async () => {
  const requests = [];
  const relay = { async fetch(req) { requests.push(req); return Response.json({ ok: true }); } };
  for (const origin of [undefined, 'https://example.invalid', local]) {
    const headers = { 'content-type': 'application/json', 'x-andbot-request': '1' };
    if (origin) headers.origin = origin;
    const response = await request('/api/identity/session', { RELAY: relay }, { method: 'POST', headers, body: '{}' });
    assert.equal(response.status, origin === local ? 200 : 403);
  }
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0].url).pathname, '/identity/session');
  assert.equal(requests[0].headers.get('origin'), 'https://www.neu.rip');
});
