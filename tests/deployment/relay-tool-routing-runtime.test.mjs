import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = { 'x-relay-key': 'fixture-admin-key' }, forwarded = { 'x-testenv': 'fixture-forward' };
for (const environment of ['production', 'staging']) {
  test('personal endpoint checks and unavailable network tools in ' + environment, async t => {
    const runtime = new Miniflare({ modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
      modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      kvNamespaces: ['RL'], bindings: { RELAY_ENV: environment, OPS_KEY: 'fixture-admin-key', TESTENV_CODE: 'fixture-forward', TESTENV_KEY: 'fixture-service', DINGTALK_APP_KEY: 'fixture-channel' },
      outboundService: () => { throw new Error('No real service or delivery allowed'); },
    });
    t.after(() => runtime.dispose());
    const send = (path, options = {}) => runtime.dispatchFetch(new URL(path, 'https://relay.and.bot').href, options);
    const end = async response => (await (await send('/__fixture/state')).json()).records.find(r => r.trace_id === response.headers.get('x-trace-id') && /^worker.fetch.(completed|rejected)$/.test(r.event));
    const kv = await runtime.getKVNamespace('RL');
    await kv.put('testenv:dingtalk:fixture', '1');
    await kv.put('hand:HABCDEFG', 'fixture');
    if (environment === 'production') {
      for (const method of ['POST', 'GET']) {
        const denied = await send('/testenv/keys', { method, headers: { 'x-testenv-key': 'fixture-service' } });
        assert.equal(denied.status, 404); assert.equal((await end(denied)).route_id, 'testenv.keys');
      }
      const keys = await send('https://relay/testenv/keys', { method: 'POST', headers: { 'x-testenv-key': 'fixture-service' } });
      assert.equal(keys.status, 200); assert.equal((await keys.json()).DINGTALK_APP_KEY, 'fixture-channel');
      assert.ok(!JSON.stringify(await end(keys)).includes('fixture-channel'));
      const bound = await send('https://relay/testenv/bound', { method: 'POST', headers: { 'x-testenv-key': 'fixture-service' }, body: '{"kind":"dingtalk","who":"fixture"}' });
      assert.deepEqual(await bound.json(), { bound: true });
      assert.equal((await end(bound)).route_id, 'testenv.bound');
    } else {
      const hand = await send('/testenv/hand', { method: 'POST', headers: forwarded, body: '{"codes":["habcdefg"]}' });
      assert.deepEqual(await hand.json(), { found: true });
      assert.equal(await kv.get('hand:HABCDEFG'), 'fixture');
      assert.equal((await end(hand)).route_id, 'testenv.hand');
      assert.equal((await send('/testenv/unknown')).status, 403);
      assert.equal((await send('/testenv/unknown', { headers: forwarded })).status, 401);
      assert.equal((await send('/testenv/unknown', { headers: { ...forwarded, ...admin } })).status, 404);
    }
    const endpoint = await send('/admin/endpoint-check', { method: 'POST', body: '{' });
    for (const path of ['/agent/ask', '/agent/inbox', '/admin/prep/fixture/read', '/admin/prep/fixture/collect', '/admin/prep-read', '/testenv/person/fixture']) {
      assert.equal((await send(path, { method: 'POST', headers: { ...admin, ...forwarded } })).status, 404, path);
    }
    assert.equal(endpoint.status, 401); assert.equal((await end(endpoint)).route_id, 'agent-tool.endpoint-check');
    const fallback = await send('/admin/agent-key/fixture', { headers: admin });
    assert.equal(fallback.status, 404); assert.equal((await end(fallback)).route_id, 'agent-tool.key');
  });
}
