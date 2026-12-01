import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = { 'x-relay-key': 'fixture-admin-key' }, forwarded = { 'x-testenv': 'fixture-forward' };
const token = scope => ({ 'x-ops-token': createHmac('sha256', 'fixture-admin-key').update('ops-page:' + scope).digest('base64url').slice(0, 32) });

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

    for (const path of ['/admin/ops-context', '/admin/ops-page/context']) {
      const denied = await send(path, { method: 'PUT', body: '<p>Fixture</p>' });
      assert.equal(denied.status, 401);
      assert.equal((await end(denied)).route_id, 'ops.snapshot.write');
      assert.equal((await end(denied)).http_phase, 'authorization');
      const written = await send(path, { method: 'PUT', headers: admin, body: '<p>Fixture</p>' });
      assert.deepEqual(await written.json(), { ok: true, bytes: 14 });
    }
    for (const wrong of ['view', 'send', 'report']) assert.equal((await send('/ops/api/context', { headers: token(wrong) })).status, 401);
    const snapshot = await send('/ops/api/context', { headers: token('context') });
    assert.equal(await snapshot.text(), '<p>Fixture</p>');
    assert.equal((await end(snapshot)).route_id, 'ops.snapshot');
    assert.equal((await send('/ops/api/context', { method: 'DELETE', headers: token('context') })).status, 404);
    assert.equal((await send('/ops/api/unknown', { headers: token('send') })).status, 404);
    assert.equal((await send('/ops/api/unknown', { headers: token('view') })).status, 401);
    for (const path of ['/ops/wanted', '/ops/pulse', '/livehouse', '/ops/send', '/ops/context', '/ops/report']) {
      const shell = await send(path);
      assert.equal(shell.status, 200);
      assert.equal((await end(shell)).http_auth, 'public-shell');
    }
    const broadcasts = await send('/ops/api/broadcasts', { headers: token('send') });
    assert.deepEqual((await broadcasts.json()).sends, []);
    // Invalid broadcast input is safe: exercise nested dispatch, never send anything.
    const broadcast = await send('/ops/api/broadcast', { method: 'POST', headers: token('send'), body: '{}' });
    assert.equal(broadcast.status, 400);
    assert.equal((await end(broadcast)).route_id, 'ops.broadcast');
    assert.equal((await end(broadcast)).http_phase, 'handler');

    const room = await send('/admin/eroom/chatpass', { method: 'POST', body: '{' });
    assert.equal(room.status, 401);
    assert.equal((await end(room)).route_id, 'event-room.chatpass');
    assert.equal((await end(room)).http_phase, 'authorization');
    const off = await send('/admin/eroom/chatpass', { method: 'POST', headers: admin, body: '{}' });
    assert.deepEqual(await off.json(), { off: true });
    const code = await send('/admin/code/FIXTURE', { method: 'PUT', headers: admin, body: '{"node":"fixture-node"}' });
    assert.equal(code.status, 200);
    assert.equal((await end(code)).route_id, 'network.code');
    const kv = await runtime.getKVNamespace('RL');
    assert.deepEqual(await kv.get('code:FIXTURE', 'json'), { node: 'fixture-node' });
    const membersDenied = await send('/admin/node/fixture-node/members', { method: 'POST', body: '{' });
    assert.equal(membersDenied.status, 401);
    assert.equal((await end(membersDenied)).route_id, 'network.node.members');
    for (const path of ['/admin/eroom/nope', '/mcp/mk_invalid']) {
      assert.equal((await send(path)).status, 401);
      assert.equal((await send(path, { headers: admin })).status, 404);
    }
  });
}
