import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = { 'x-relay-key': 'fixture-admin-key' };
const formerInternalHeaders = { ...admin, 'x-testenv': 'fixture-forward', 'x-testenv-key': 'fixture-service' };
const removedPaths = [
  '/debug/sim', '/debug/loop', '/debug/timing', '/debug/history', '/debug/thread', '/debug/channel', '/debug/testlog',
  '/debug/recover', '/debug/outbox', '/debug/imdrafts', '/debug/convreset', '/debug/reset',
  '/testenv/keys', '/testenv/bound', '/testenv/hand', '/testenv/dingtalk', '/testenv/wxkf', '/testenv/person/fixture',
  '/admin/sendtest', '/admin/streamtest', '/admin/grep/fixture', '/admin/llmprobe', '/admin/harness',
  '/admin/resume', '/admin/points/fixture', '/admin/figpick/fixture',
];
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
    for (const path of removedPaths) {
      for (const method of ['GET', 'POST']) {
        const response = await send(path, { method, headers: formerInternalHeaders, ...(method === 'POST' ? { body: '{' } : {}) });
        assert.equal(response.status, 404, `${method} ${path}`);
        assert.deepEqual(await response.json(), { error: 'not found' });
      }
    }
    const endpoint = await send('/admin/endpoint-check', { method: 'POST', body: '{' });
    for (const path of ['/agent/ask', '/agent/inbox', '/admin/prep/fixture/read', '/admin/prep/fixture/collect', '/admin/prep-read']) {
      assert.equal((await send(path, { method: 'POST', headers: admin })).status, 404, path);
    }
    assert.equal(endpoint.status, 401); assert.equal((await end(endpoint)).route_id, 'agent-tool.endpoint-check');
    const fallback = await send('/admin/agent-key/fixture', { headers: admin });
    assert.equal(fallback.status, 404); assert.equal((await end(fallback)).route_id, 'agent-tool.key');
  });
}
