import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { adminDefinitions, samplePath } from './remaining-route-fixture.mjs';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));

for (const environment of ['production', 'staging']) test('remaining HTTP routes keep auth, aliases and log attribution in ' + environment, async t => {
  const runtime = new Miniflare({ modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'],
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true } },
    bindings: { RELAY_ENV: environment, OPS_KEY: 'fixture-admin-key', STAGING: {}, SELF_ORIGIN: 'https://staging.fixture.example' }, outboundService: () => { throw new Error('No external traffic allowed'); },
  });
  t.after(() => runtime.dispose());
  const send = (path, options = {}) => runtime.dispatchFetch(new URL(path, 'https://fixture.example').href, options);
  const record = async response => (await (await send('/__fixture/state')).json()).records.find(r => r.trace_id === response.headers.get('x-trace-id') && /^worker.fetch.(completed|rejected)$/.test(r.event));
  for (const route of adminDefinitions) {
    const method = route.methods?.[0] || 'POST';
    const res = await send(samplePath(route), { method, ...(method === 'GET' || method === 'HEAD' ? {} : { body: 'unread' }) });
    assert.equal(res.status, 401, route.id);
    const log = await record(res);
    assert.equal(log.route_id, route.id); assert.equal(log.http_phase, 'authorization');
    assert.equal(log.http_route, route.path); assert.equal(log.http_route_source, 'matched');
  }
  const kv = await runtime.getKVNamespace('RL'), token = 'a'.repeat(12);
  await kv.put('doc:' + token, JSON.stringify({ title: 'Fixture', md: '# Fixture material' }));
  for (const path of ['/md/' + token + '.md', 'https://api.and.bot/relay/doc/' + token + '.md']) {
    const res = await send(path); assert.equal(res.status, 200); assert.equal(await res.text(), '# Fixture material');
    const log = await record(res); assert.equal(log.route_id, 'md.get'); assert.ok(!JSON.stringify(log).includes(token));
  }
  const rejected = await send('/admin/stash/fixture', { method: 'POST', body: 'unread' });
  assert.equal(rejected.status, 401); assert.equal((await record(rejected)).route_id, 'admin.stash.any');
  const grant = await send('/admin/grant/renamed', { method: 'PUT', headers: { 'x-relay-key': 'fixture-admin-key' }, body: '{"preset":"quiet"}' });
  assert.equal(grant.status, 200); assert.equal((await record(grant)).route_id, 'admin.grant.put');
  assert.deepEqual(await kv.get('grant:fixture','json'), { preset: 'quiet' });
  const codeHeaders = { 'x-relay-key': 'fixture-admin-key', 'Idempotency-Key': 'fixture-create-request-01' };
  if (environment === 'staging') {
    const photo = await send('/admin/photo/fixture', { headers: codeHeaders, method: 'POST', body: new Uint8Array(2_001).fill(17) });
    assert.equal(photo.status, 200);
    const url = new URL((await photo.json()).url);
    assert.equal(url.origin, 'https://staging.fixture.example');
    const served = await send(url);
    assert.equal(served.status, 200);
    assert.deepEqual(new Uint8Array(await served.arrayBuffer()), new Uint8Array(2_001).fill(17));
  }
  for (const path of ['/admin/people-joins', '/admin/testcodes', '/admin/judge-parts', '/admin/card-eval', '/admin/dir-fts', '/talk/fixture/vote', '/vcode/c/ABCD', '/d/m/abcd']) {
    assert.equal((await send(path, { method: 'POST', headers: codeHeaders })).status, 404, path);
  }
});

test('staging notices do not consult a legacy production binding', async t => {
  const number = '+15550100001', web = 'web-fixture';
  let outbound = 0;
  const reject = () => { outbound++; return new Response(null, { status: 500 }); };
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'],
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true } },
    bindings: { RELAY_ENV: 'staging', OPS_KEY: 'fixture-ops', TESTENV_KEY: 'retired' },
    serviceBindings: { PROD: reject }, outboundService: reject,
  });
  t.after(() => runtime.dispose());
  const ns = await runtime.getDurableObjectNamespace('CONTACT');
  const thread = ns.get(ns.idFromName(web + '|enam'));
  await thread.enqueueMark(web, { kind: 'loop', channel: 'imessage', chat: number });
  for (const contact of [number, web]) {
    const reply = await runtime.dispatchFetch('https://fixture.example/admin/notify', {
      method: 'POST', headers: { 'x-relay-key': 'fixture-ops' }, body: JSON.stringify({ contact, text: 'Fixture notice' }),
    });
    assert.equal(reply.status, 409);
  }
  assert.equal(await thread.personSend(web, 'Fixture queued reply'), 'queued');
  assert.equal(outbound, 0);
});
