import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = { 'x-relay-key': 'fixture-admin-key' }, forwarded = { 'x-testenv': 'fixture-forward' };

for (const environment of ['production', 'staging']) {
  test('real Relay service routes preserve gates, snapshot state and error attribution in ' + environment, async t => {
    const runtime = new Miniflare({
      modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
      modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'],
      bindings: { RELAY_ENV: environment, OPS_KEY: 'fixture-admin-key', TESTENV_CODE: 'fixture-forward' },
      outboundService: () => { throw new Error('No real model or delivery is allowed'); },
    });
    t.after(() => runtime.dispose());
    const send = (path, options = {}) => runtime.dispatchFetch(new URL(path, 'https://relay.and.bot').href, options);
    const records = async response => (await (await send('/__fixture/state')).json()).records.filter(r => r.trace_id === response.headers.get('x-trace-id'));
    const end = async response => (await records(response)).find(r => /^worker.fetch.(completed|rejected)$/.test(r.event));
    for (const [path, id, method] of [['/identity/session', 'identity.session', 'GET'], ['/identity/onboarding/content', 'identity.onboarding.content', 'GET'], ['/identity/review', 'identity.review', 'POST']]) {
      const res = await send(path, { method });
      assert.equal(res.status, environment === 'staging' ? 403 : 503);
      assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal((await end(res)).route_id, id);
      const allowed = await send('https://api.and.bot/relay' + path, { method, headers: forwarded });
      assert.equal(allowed.status, 503);
      assert.equal((await end(allowed)).route_id, id);
      assert.equal((await records(allowed)).find(r => r.event === 'relay.http.5xx').http_route_source, 'matched');
    }
    assert.equal((await send('/identity/session', { method: 'DELETE', headers: forwarded })).status, 405);
    assert.equal((await send('/identity/nope', { headers: forwarded })).status, 404);
    const key = await send('/mcp-key');
    assert.equal((await end(key)).route_id, 'mcp.key');
    if (environment === 'staging') { assert.equal(key.status, 403); assert.equal((await end(key)).http_phase, 'authorization'); }
    const mcp = '/mcp/mk_' + 'a'.repeat(24), upload = '/mcp-upload/mu_' + 'b'.repeat(32);
    for (const [path, id, status] of [[mcp, 'mcp.rpc', 404], [upload, 'mcp.upload', 410]]) {
      const res = await send(path, { method: 'POST', body: 'unread' });
      assert.equal(res.status, status);
      assert.equal((await end(res)).route_id, id);
      assert.ok(!JSON.stringify(await end(res)).includes(path));
    }
    const failed = await send(mcp, { headers: { 'x-fixture-key-failure': '1' } });
    assert.equal(failed.status, 500);
    const alarm = (await records(failed)).find(r => r.event === 'relay.http.5xx');
    assert.equal(alarm.route_id, 'mcp.rpc');
    assert.equal(alarm.http_route, '/mcp/:key');
    for (const path of ['/admin/ops-context', '/ops/api/broadcasts', '/ops/wanted', '/admin/eroom/arrive/fixture', '/admin/node/fixture/members']) {
      assert.equal((await send(path, { method: 'POST', headers: { ...admin, ...forwarded } })).status, 404, path);
    }
  });
}
