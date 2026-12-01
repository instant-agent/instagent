import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { RPC_BODY_MAX } from '../../relink-relay/live/rpc-limits.js';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = { 'x-relay-key': 'fixture-admin-key' };

for (const environment of ['production', 'staging']) {
  test('real Relay routing: aliases, auth, old methods and failure attribution in ' + environment, async t => {
    const runtime = new Miniflare({
      modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
      modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      kvNamespaces: ['RL'], bindings: { OPS_KEY: 'fixture-admin-key', RELAY_ENV: environment },
      outboundService: () => { throw new Error('External calls must not happen'); },
    });
    t.after(() => runtime.dispose());
    const request = (path, options = {}) => runtime.dispatchFetch(new URL(path, 'https://relay.and.bot').href, options);
    const state = async () => (await request('/__fixture/state')).json();
    const recordsFor = async response => (await state()).records.filter(r => r.trace_id === response.headers.get('x-trace-id'));
    const ended = async response => (await recordsFor(response)).find(r => /^worker.fetch.(completed|rejected)$/.test(r.event));

    const denied = await request('/admin/srctext/fixture', { method: 'POST', body: 'malformed' });
    assert.equal(denied.status, 401);
    assert.equal((await state()).calls.length, 0);
    assert.equal((await ended(denied)).http_phase, 'authorization');
    assert.equal((await ended(denied)).route_id, 'sources.text.fill');
    const deniedAsk = await request('https://renamed.and.bot/ask', { method: 'POST', body: 'malformed' });
    assert.equal(deniedAsk.status, 401);
    assert.equal((await ended(deniedAsk)).route_id, 'agent.ask');
    assert.equal((await ended(deniedAsk)).http_phase, 'authorization');
    assert.equal((await state()).calls.length, 0);
    const write = await request('https://api.and.bot/relay/admin/srctext/oldname', {
      method: 'POST', headers: admin, body: '{"sources":[{"id":"S1","text":"Fixture source"}]}',
    });
    assert.equal(write.status, 200);
    assert.deepEqual(await write.json(), { kept: ['S1'] });
    const read = await request('/admin/sources/renamed', { headers: admin });
    assert.equal((await read.json()).sources[0].text, 'Fixture source');
    assert.equal((await state()).calls.at(-1).name, 'fixture');
    assert.equal((await ended(read)).route_id, 'sources.read');
    for (const path of ['/admin/sources/fixture/replace', '/admin/sources/fixture/', '/not-an-interface']) {
      assert.equal((await request(path)).status, 401);
      assert.equal((await request(path, { headers: admin })).status, 404);
    }

    for (const path of ['https://renamed.and.bot/card', 'https://oldname.and.bot/.well-known/agent-card.json', '/a/renamed/card', '/a/fixture/.well-known/agent-card.json']) {
      const response = await request(path);
      assert.equal(response.status, 200);
      assert.equal((await ended(response)).route_id, 'agent.card.public');
      assert.equal((await response.json())['x-andbot'].handle, 'renamed');
    }
    const legacyMethod = await request('https://renamed.and.bot/card', { method: 'DELETE', headers: admin });
    assert.equal(legacyMethod.status, 200);
    assert.equal((await ended(legacyMethod)).route_id, 'agent.card.admin');
    assert.equal((await request('/a/fixture/.well-known/agent-card.json', { headers: admin })).status, 404);

    for (const path of ['/a2a/renamed', 'https://oldname.and.bot/']) {
      const unauthorized = await request(path, { method: 'POST', body: '{"id":1,"method":"ping"}' });
      assert.equal(unauthorized.status, 401);
      assert.equal((await ended(unauthorized)).route_id, 'agent.rpc.public');
      for (const headers of [{}, admin]) {
        const large = await request(path, { method: 'POST', headers, body: 'x'.repeat(RPC_BODY_MAX + 1) });
        assert.equal(large.status, 413);
      }
      const accepted = await request(path, { method: 'POST', headers: admin, body: '{"id":1,"method":"ping"}' });
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).error.code, -32601);
      assert.equal((await ended(accepted)).route_id, 'agent.rpc.admin');
    }
    assert.equal((await request('/a2a/missing', { method: 'POST', body: 'x'.repeat(RPC_BODY_MAX + 1) })).status, 404);

    const sourceFailure = await request('/admin/sources/faulty', { headers: admin });
    assert.equal(sourceFailure.status, 500);
    const sourceLog = (await recordsFor(sourceFailure)).find(r => r.event === 'relay.http.5xx');
    assert.equal(sourceLog.route_id, 'sources.read');
    assert.equal(sourceLog.http_route, '/admin/sources/:handle');
    assert.equal(sourceLog.http_phase, 'handler');

    const keyFailure = await request('https://oldname.and.bot/', { method: 'POST',
      headers: { authorization: 'Bearer mk_' + 'a'.repeat(24), 'x-fixture-key-failure': '1' }, body: '{"id":1}' });
    assert.equal(keyFailure.status, 500);
    const keyLog = (await recordsFor(keyFailure)).find(r => r.event === 'relay.http.5xx');
    assert.equal(keyLog.route_id, 'agent.rpc.public');
    assert.equal(keyLog.http_route, '/a2a/:handle');
    assert.equal(keyLog.http_phase, 'authorization');
    assert.equal(keyLog.http_route_source, 'matched');
    assert.ok(!(await state()).records.some(r => JSON.stringify(r).includes('PRIVATE')));
  });
}
