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
  const look = { template: 'orbit', palette: ['#9b5de5', '#00bbf9'], words: [] };
  const relay = { async fetch(req) {
    const path = new URL(req.url).pathname;
    paths.push(path);
    if (path === '/whoami') {
      assert.equal(req.headers.get('origin'), 'https://www.site.invalid');
      assert.equal(req.headers.get('cookie'), sessionCookie);
      return Response.json({ handle: 'fictional-local' });
    }
    assert.equal(path, '/a/fictional-local/profile');
    return Response.json({ name: 'Local Person', affiliation: 'Fictional Lab', look });
  } };
  const response = await request('/me', { RELAY: relay }, { headers: { cookie: sessionCookie } });
  assert.equal(response.status, 200);
  const me = await response.json();
  assert.equal(me.person.handle, 'fictional-local');
  assert.equal(me.person.name, 'Local Person');
  assert.equal(me.personal, true);
  assert.deepEqual(me.look, look);
  assert.equal(me.owner_url, 'http://fictional-local.localhost:8884/');
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(paths, ['/whoami', '/a/fictional-local/profile']);
});

test('a standalone owner gets the deployment’s configured channel links', async () => {
  const RELAY = { async fetch(req) {
    return new URL(req.url).pathname === '/whoami'
      ? Response.json({ handle: 'fictional-local' })
      : Response.json({ name: 'Local Person' });
  } };
  const response = await request('/me', {
    RELAY,
    PERSONAL_FEISHU_URL: 'https://feishu.example.invalid/agent',
    PERSONAL_DINGTALK_URL: 'https://dingtalk.example.invalid/agent',
    PERSONAL_LOOP_PHONE: '+12025550123',
    PERSONAL_WECHAT_URL: 'http://not-https.example.invalid/',
  }, { headers: { cookie: sessionCookie } });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).channels, {
    loop: true,
    feishu: 'https://feishu.example.invalid/agent',
    dingtalk: 'https://dingtalk.example.invalid/agent',
  });
});

test('opt-in returns only the configured public number without a relay admin call', async () => {
  for (const [value, phone] of [[undefined, null], ['invalid', null], ['+12025550123', '+12025550123']]) {
    const response = await request('/im/optin?channel=whatsapp', { PERSONAL_LOOP_PHONE: value });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { channel: 'whatsapp', phone });
  }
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
      return Response.json({ name: 'Local Person', look: { template: 'orbit' }, facets: { skills: ['Painting'], intent: ['private intent'] } });
    } };
    const response = await site.fetch(new Request('http://fictional-local.localhost:8884/me', {
      headers: { cookie: sessionCookie + '; nr_inv=hfictional-local.abcd' }
    }), { INTERCONTEXT_NETWORK: 'off', RELAY: relay }, context);
    const view = await response.json();
    assert.equal(view.visitor, true);
    assert.equal(view.person, undefined);
    assert.equal(view.look, undefined);
    assert.equal(view.owner.handle, 'fictional-local');
    assert.deepEqual(Object.keys(view.ownerFacets).sort(), ['interest', 'skills', 'tools']);
  }
});

test('an existing 30-character personal handle opens its own profile and scene', async () => {
  const handle = 'fictional-local-profile-ownerx';
  assert.equal(handle.length, 30);
  const domain = 'http://' + handle + '.localhost:8884';
  const profile = { handle, name: 'Fictional Profile', scene_page: true, look: {}, facets: { intent: ['owner only'] } };
  let viewer = handle;
  const RELAY = {
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === '/whoami') return Response.json({ handle: viewer });
      assert.equal(path, '/a/' + handle + '/profile');
      return Response.json(profile);
    },
  };
  const ASSETS = { fetch: async req => new Response('<html><head></head><body>' + new URL(req.url).pathname + '</body></html>') };
  const env = { INTERCONTEXT_NETWORK: 'off', RELAY, ASSETS };
  const load = path => site.fetch(new Request(domain + path, { headers: { cookie: sessionCookie } }), env, context);
  const owner = await (await load('/me')).json();
  assert.equal(owner.person.handle, handle);
  assert.equal(owner.personal, true);
  const ownerPage = await load('/');
  assert.equal(ownerPage.status, 200);
  assert.match(await ownerPage.text(), /src="\/scenes\/intro\.js"/);

  viewer = 'different-owner';
  const visitor = await (await load('/me')).json();
  assert.equal(visitor.visitor, true);
  assert.equal(visitor.owner.handle, handle);
  assert.equal(visitor.person, undefined);
  assert.equal(visitor.ownerFacets.intent, undefined);
  const visitorPage = await load('/');
  assert.equal(visitorPage.status, 200);
  assert.match(await visitorPage.text(), /<body>\/scenes\/visit<\/body>/);
  assert.equal((await load('/i/synthetic-invitation')).status, 404);
});

test('disabled directory, recommendation and group paths reach no service', async () => {
  for (const path of ['/pc/person/100', '/peer?id=100', '/api/conn', '/api/conn/act', '/api/hf/near', '/api/gathers']) {
    assert.equal((await request(path, {})).status, 404, path);
  }
});

test('a www-only session opens the matching personal workspace while explicit previews stay public', async () => {
  const handle = 'example-owner', main = 'https://www.example.test', personal = 'https://example-owner.example.test';
  let viewer = handle;
  const env = { SITE_DOMAIN: 'example.test',
    ASSETS: { fetch: async () => new Response('<head></head><body></body>') },
    RELAY: { fetch: async req => {
      const path = new URL(req.url).pathname;
      if (path === '/whoami') {
        assert.equal(req.headers.get('cookie'), sessionCookie);
        return Response.json({ handle: viewer });
      }
      assert.equal(path, '/a/' + handle + '/profile');
      return Response.json({ handle, name: 'Example Owner', scene_page: true, look: {} });
    } },
  };
  const get = (url, cookie = '') => site.fetch(new Request(url, { headers: { cookie } }), env, context);
  assert.equal((await (await get(main + '/me', sessionCookie)).json()).owner_url, personal + '/');
  assert.match(await (await get(personal)).text(), /www\.example\.test\/owner-home\/example-owner/);
  assert.doesNotMatch(await (await get(personal + '/?view=visitor', sessionCookie)).text(), /owner-home|scenes\/intro/);
  assert.equal((await (await get(personal + '/me?view=visitor', sessionCookie)).json()).visitor, true);
  const frame = main + '/owner-home/' + handle;
  assert.equal((await get(frame)).status, 204);
  const owner = await get(frame, sessionCookie);
  assert.equal(owner.status, 200);
  assert.match(owner.headers.get('cache-control'), /no-store/);
  assert.equal(owner.headers.get('content-security-policy'), 'frame-ancestors ' + personal);
  assert.match(await owner.text(), /scenes\/intro\.js/);
  viewer = 'another-person';
  assert.equal((await get(frame, sessionCookie)).status, 204);
});

test('saving a background refreshes the visitor scene cached by the same worker', async () => {
  const handle = 'picker-cache-owner', origin = 'https://' + handle + '.example.test';
  let look = { template: 'orbit' }, reads = 0;
  const env = { INTERCONTEXT_NETWORK: 'off', SITE_DOMAIN: 'example.test', RELAY: { fetch: async req => {
    const path = new URL(req.url).pathname;
    if (path === '/scene-pick/use') {
      assert.equal(req.headers.get('x-agent-handle'), null);
      look = { template: 'grid' };
      return Response.json({ ok: true, handle, look });
    }
    assert.equal(path, '/a/' + handle + '/profile');
    reads++;
    return Response.json({ handle, name: 'Picker Owner', scene_page: true, look });
  } } };
  const load = path => site.fetch(new Request(origin + path), env, context);
  assert.equal((await (await load('/api/scene')).json()).look.template, 'orbit');
  await load('/api/scene'); assert.equal(reads, 1);
  const saved = await site.fetch(new Request(origin + '/api/scene-pick/use', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-andbot-request': '1', 'x-agent-handle': 'forged' },
    body: JSON.stringify({ template: 'grid', id: 'preview-id' }),
  }), env, context);
  assert.equal(saved.status, 200);
  assert.equal((await (await load('/api/scene')).json()).look.template, 'grid');
  assert.equal(reads, 2);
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
  assert.equal(requests[0].headers.get('origin'), 'https://www.site.invalid');
});
