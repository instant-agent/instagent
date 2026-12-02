import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const forwarded = { 'x-testenv': 'fixture-forward' };
const admin = { 'x-relay-key': 'fixture-admin-key' };

test('the local DingTalk status route never opens a connection and withholds operator fields', async t => {
  const outbound = [];
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true } },
    kvNamespaces: ['RL'],
    bindings: { INTERCONTEXT_NETWORK: 'off', OPS_KEY: 'fixture-admin-key',
      DINGTALK_APP_KEY: 'fixture-dingtalk-app', DINGTALK_APP_SECRET: 'fixture-dingtalk-secret' },
    outboundService: request => {
      outbound.push(request.url);
      throw new Error('Fixture has no external connection');
    },
  });
  t.after(() => runtime.dispose());
  const send = headers => runtime.dispatchFetch('http://localhost/dingtalk/status', { headers });
  for (const headers of [{}, { 'x-relay-key': 'fixture-invalid' }]) {
    assert.deepEqual(await (await send(headers)).json(), { connected: false });
  }
  const status = await (await send(admin)).json();
  assert.equal(status.connected, false);
  assert.equal(status.frames, 0);
  assert.equal(status.last_error, null);
  assert.deepEqual(outbound, []);
});

for (const environment of ['production', 'staging']) {
  test('real Relay web/channel routes preserve protocol and forwarding gates in ' + environment, async t => {
    const runtime = new Miniflare({
      modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
      modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      kvNamespaces: ['RL'], bindings: { RELAY_ENV: environment, OPS_KEY: 'fixture-admin-key',
        TESTENV_CODE: 'fixture-forward', FEISHU_VERIFY_TOKEN: 'fixture-feishu-token',
        WEBHOOK_SECRET: 'fixture-loop-secret', DINGTALK_APP_KEY: 'fixture-dingtalk-app', DINGTALK_APP_SECRET: 'fixture-dingtalk-secret' },
      outboundService: () => { throw new Error('No real model or delivery is allowed'); },
    });
    t.after(() => runtime.dispose());
    const send = (path, options = {}) => runtime.dispatchFetch(new URL(path, 'https://relay.and.bot').href, options);
    const recordsFor = async response => {
      const state = await (await send('/__fixture/state')).json();
      return state.records.filter(r => r.trace_id === response.headers.get('x-trace-id'));
    };
    const end = async response => (await recordsFor(response)).find(r => /^worker.fetch.(completed|rejected)$/.test(r.event));
    const web = [['/chat', 'web.chat'], ['/handoff', 'web.handoff'], ['/held', 'web.held'],
      ['/conn', 'web.connections'], ['/conn/act', 'web.connections.act'], ['/conn/seen', 'web.connections.seen'], ['/conn/thread', 'web.connections.thread'],
      ['/viewed', 'web.viewed'], ['/self', 'web.self'], ['/connect', 'web.connect']];
    for (const [path, id] of web) {
      const initial = await send(path, { method: 'OPTIONS' });
      assert.equal(initial.status, environment === 'staging' ? 403 : 204, path);
      assert.equal((await end(initial)).route_id, id);
      assert.equal((await end(initial)).http_phase, environment === 'staging' ? 'authorization' : 'handler');
      const allowed = await send('https://api.and.bot/relay' + path, { method: 'OPTIONS', headers: forwarded });
      assert.equal(allowed.status, 204);
      assert.equal(allowed.headers.get('access-control-allow-origin'), '*');
      assert.equal((await end(allowed)).http_route, path);
    }
    for (const path of ['/demo/chat', '/settings', '/pulse']) {
      assert.equal((await send(path, { method: 'OPTIONS' })).status, 204);
    }
    assert.equal((await send('/chat', { headers: forwarded })).status, 405);
    const noSession = await send('/chat', { method: 'POST', headers: { ...forwarded,
      origin: 'https://lab.and.bot', 'x-andbot-request': '1', 'content-type': 'application/json' }, body: '{}' });
    assert.equal(noSession.status, 401);
    assert.equal((await noSession.json()).error, 'session_required');

    for (const [path, id] of [['/loop', 'channel.loop'], ['/feishu', 'channel.feishu'], ['/dingtalk', 'channel.dingtalk'], ['/wxkf', 'channel.wxkf']]) {
      if (environment === 'staging') {
        const denied = await send(path, { method: 'POST', headers: admin, body: 'malformed' });
        assert.equal(denied.status, 403);
        assert.deepEqual(await denied.json(), { error: 'test_only' });
        assert.equal((await end(denied)).route_id, id);
        assert.equal((await end(denied)).http_phase, 'authorization');
      }
    }
    const loop = await send('/loop', { method: 'POST', headers: forwarded, body: '{}' });
    assert.equal(loop.status, 401);
    assert.equal(await loop.text(), 'unauthorized');
    assert.equal((await end(loop)).route_id, 'channel.loop');
    const invalidFeishu = await send('/feishu', { method: 'POST', headers: forwarded, body: '{"type":"url_verification","token":"wrong"}' });
    assert.equal(invalidFeishu.status, 401);
    const feishu = await send('https://api.and.bot/relay/feishu', { method: 'POST', headers: forwarded,
      body: '{"type":"url_verification","token":"fixture-feishu-token","challenge":"fixture-challenge"}' });
    assert.equal(feishu.status, 200);
    assert.deepEqual(await feishu.json(), { challenge: 'fixture-challenge' });
    assert.equal((await end(feishu)).route_id, 'channel.feishu');
    for (const method of ['GET', 'HEAD', 'POST']) {
      const dingtalk = await send('/dingtalk', { method, headers: method === 'POST' ? forwarded : {} });
      assert.equal(dingtalk.status, 200);
      assert.equal((await end(dingtalk)).route_id, 'channel.dingtalk');
    }
    if (environment === 'staging') {
      const status = await send('/dingtalk/status');
      assert.deepEqual(await status.json(), { connected: false, staging: true });
      assert.equal((await end(status)).route_id, 'channel.dingtalk.status');
    }
    for (const method of ['GET', 'POST']) {
      const wxkf = await send('/wxkf', { method, headers: forwarded });
      assert.equal(wxkf.status, 503);
      assert.equal(await wxkf.text(), 'wxkf not configured');
      const warning = (await recordsFor(wxkf)).find(r => r.event === 'relay.http.5xx');
      assert.equal(warning.route_id, 'channel.wxkf');
      assert.equal(warning.http_route, '/wxkf');
      assert.equal(warning.http_route_source, 'matched');
    }
    // Exact matching must not broaden the old paths/methods or lose the
    // namespace-level staging restriction on unknown conn subpaths.
    for (const [path, method] of [['/chat/', 'POST'], ['/feishu', 'GET'], ['/dingtalk', 'DELETE'], ['/wxkf', 'HEAD'], ['/dingtalk/status', 'POST']]) {
      assert.equal((await send(path, { method })).status, 401);
      assert.equal((await send(path, { method, headers: admin })).status, 404);
    }
    assert.equal((await send('/conn/unknown')).status, environment === 'staging' ? 403 : 401);
    assert.equal((await send('/conn/unknown', { headers: { ...admin, ...forwarded } })).status, 404);
  });
}
