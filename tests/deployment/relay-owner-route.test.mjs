import test from 'node:test';
import assert from 'node:assert/strict';
import { runRoute } from '../../relink-relay/live/http-routing.js';
import { matchAdminHttpRoute } from '../../relink-relay/live/admin-http-routes.js';
import { contactOwner, buildOwnerCheck } from '../../andbot-join/contact-owner.js';

// 11-30 (NeurIPS phone test, B1): andbot-join asks the relay which bot a chat contact owns before it builds one or opens
// "my page" (GET /admin/owner, the relay's ownerOf). Contacts and handles are made up.
const json = (value, status = 200) => Response.json(value, { status });

test('standalone Agent write distinguishes a rejected handle from unavailable identity', async () => {
  const env = { IDENTITY: {}, PERSON: {}, INTERCONTEXT_NETWORK: 'off' };
  const write = async (identity) => {
    const req = new Request('https://relay/admin/agent/fixture-bot', {
      method: 'PUT', body: JSON.stringify({ draft: 'decafbad' }),
    });
    const url = new URL(req.url);
    return runRoute(matchAdminHttpRoute(req, url, env), req, url, {
      env, json, registry: () => ({ call: async () => identity }),
      doStub: () => ({
        async ingest(doc) {
          assert.equal(doc.standaloneDraft, 'decafbad');
          return { ok: true };
        },
        async digest() {},
      }),
    }, { admin: () => null });
  };
  const invalid = await write({ ok: false, error: 'invalid_handle' });
  assert.deepEqual([invalid.status, await invalid.json()], [400, { error: 'invalid_handle' }]);
  const unavailable = await write({ ok: false, error: 'registry_unavailable' });
  assert.deepEqual([unavailable.status, await unavailable.json()], [503, { error: 'identity_unavailable' }]);
  const success = await write({ ok: true });
  assert.deepEqual([success.status, await success.json()], [200, { ok: true, handle: 'fixture-bot', listed: false }]);
});

const call = async (path, ownerOf, { admin = true, method = 'GET' } = {}) => {
  const req = new Request('https://relay' + path, { method }), url = new URL(req.url), match = matchAdminHttpRoute(req, url, {});
  if (!match) return null;
  let asked = 0;
  const res = await runRoute(match, req, url, { env: {}, json, ownerOf: async (env, c) => { asked++; return ownerOf(c); } }, { admin: () => admin ? null : json({ error: 'unauthorized' }, 401) });
  return { id: match.route.id, status: res.status, body: await res.json(), asked };
};

test('GET /admin/owner answers who owns a contact, by ownerOf, behind the admin key', async () => {
  const owners = { 'web-fixture0b1a': 'presetbot' };
  const r = await call('/admin/owner?contact=WEB-fixture0b1a', (c) => owners[c.toLowerCase()] || null);
  assert.equal(r.id, 'admin.owner.get');
  assert.deepEqual([r.status, r.body], [200, { contact: 'web-fixture0b1a', handle: 'presetbot' }]);
  assert.deepEqual((await call('/admin/owner?contact=web-nobody01', () => null)).body, { contact: 'web-nobody01', handle: null });
  // refused before anything is read
  const denied = await call('/admin/owner?contact=web-fixture0b1a', () => 'presetbot', { admin: false });
  assert.equal(denied.status, 401); assert.equal(denied.asked, 0);
  assert.equal((await call('/admin/owner', () => null)).status, 400);
  assert.equal((await call('/admin/owner?contact=' + 'a'.repeat(80), () => null)).status, 200);
  const tooLong = await call('/admin/owner?contact=' + 'a'.repeat(81), () => null);
  assert.deepEqual([tooLong.status, tooLong.body, tooLong.asked], [400, { error: 'bad_contact' }, 0]);
  const expandsOnLowercase = await call('/admin/owner?contact=' + encodeURIComponent('İ'.repeat(41)), () => null);
  assert.deepEqual([expandsOnLowercase.status, expandsOnLowercase.asked], [400, 0]);
  // a registry that cannot be read is 503, never "nobody"
  const down = await call('/admin/owner?contact=web-fixture0b1a', () => { throw new Error('identity lookup unavailable'); });
  assert.deepEqual([down.status, down.body], [503, { error: 'identity_unavailable' }]);
  // GET only
  assert.equal(await call('/admin/owner?contact=x', () => null, { method: 'POST' }), null);
});

test('andbot-join reads the route, and holds a build when it cannot', async () => {
  const relay = (answer) => ({ OPS_KEY: 'k', RL: { get: async () => null }, RELAY: { fetch: async (req) => {
    assert.equal(new URL(req.url).pathname, '/admin/owner'); assert.equal(req.headers.get('x-relay-key'), 'k');
    const r = await call(new URL(req.url).pathname + new URL(req.url).search, answer);
    return json(r.body, r.status);
  } } });
  assert.deepEqual(await contactOwner(relay(() => 'presetbot'), 'web-fixture0b1a'), { handle: 'presetbot' });
  assert.deepEqual(await contactOwner(relay(() => null), 'web-fixture0b1a'), { handle: null });
  assert.deepEqual(await contactOwner(relay(() => { throw new Error('down'); }), 'web-fixture0b1a'), { error: 'identity_unavailable' });
  // a relay from before the route: told apart from a failed lookup
  const old = { RELAY: { fetch: async () => json({ error: 'not found' }, 404) } };
  assert.deepEqual(await contactOwner(old, 'web-fixture0b1a'), { legacy: true, handle: null });
  assert.equal((await buildOwnerCheck(old, 'web-fixture0b1a', 'secondbot')).error, 'identity_unavailable');
  assert.equal((await buildOwnerCheck(relay(() => 'presetbot'), 'web-fixture0b1a', 'secondbot')).handle, 'presetbot');
  assert.equal(await buildOwnerCheck(relay(() => 'presetbot'), 'web-fixture0b1a', 'presetbot'), null);
  assert.equal(await buildOwnerCheck(relay(() => null), 'web-fixture0b1a', 'firstbot'), null);
  // an operator build with no contact binds no one
  assert.equal(await buildOwnerCheck({}, '', 'opsbot'), null);
});

test('build provenance requires admin authorization and returns only the stored proof', async () => {
  const path = '/admin/agent/fixture-bot/build-provenance';
  let reads = 0;
  const request = async (profile, { allowed = true, method = 'GET' } = {}) => {
    const req = new Request('https://relay' + path, { method });
    const url = new URL(req.url), env = { PERSON: {} };
    const match = matchAdminHttpRoute(req, url, env);
    if (!match) return null;
    return runRoute(match, req, url, {
      env, json, doStub(binding, handle) {
        assert.equal(binding, env.PERSON);
        assert.equal(handle, 'fixture-bot');
        return { async profile() { reads++; return profile(); } };
      },
    }, { admin: () => allowed ? null : json({ error: 'unauthorized' }, 401) });
  };
  const profile = () => ({ handle: 'fixture-bot', name: 'Fictional person',
    verification: { opt_in: 'Fictional opt-in proof', operationId: 'fixture-operation', extra: 'not returned' } });
  assert.equal((await request(profile, { allowed: false })).status, 401);
  assert.equal(reads, 0);
  assert.equal(await request(profile, { method: 'POST' }), null);
  const current = await request(profile);
  assert.equal(current.status, 200);
  assert.equal(current.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await current.json(), { handle: 'fixture-bot', optIn: 'Fictional opt-in proof', operationId: 'fixture-operation' });
  const legacy = await request(() => ({ handle: 'fixture-bot', verification: { opt_in: 'Legacy fixture' } }));
  assert.deepEqual(await legacy.json(), { handle: 'fixture-bot', optIn: 'Legacy fixture' });
  const missing = await request(() => { throw new Error('agent not ingested'); });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'build_provenance_missing' });
  const unavailable = await request(() => { throw new Error('test storage failure'); });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: 'profile_check_unavailable' });
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
});
