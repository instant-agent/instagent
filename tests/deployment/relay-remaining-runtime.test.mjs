import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { TEST_CODES_OBJECT } from '../../relink-relay/live/instant/test-codes.js';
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
  const codesPath = '/admin/testcodes';
  if (environment === 'production') await kv.put('testcodes', JSON.stringify(['LEGACY-AAAA']));
  const madeCode = await send(codesPath, { method: 'POST', headers: codeHeaders, body: '{"label":"Fixture tester"}' });
  assert.equal(madeCode.status, environment === 'staging' ? 409 : 201);
  assert.equal((await record(madeCode)).route_id, 'admin.testcodes.any');
  if (environment === 'staging') {
    assert.equal(await kv.get('testcodes'), null);
  } else {
    const made = await madeCode.json(), { code } = made;
    const retry = await send(codesPath, { method: 'POST', headers: codeHeaders, body: '{"label":"Fixture tester"}' });
    assert.equal(retry.status, 201);
    assert.deepEqual(await retry.json(), made);
    const post = { method: 'POST', headers: { ...codeHeaders, 'Idempotency-Key': 'fixture-create-request-02' }, body: '{"label":"Another fixture"}' };
    const remove = { method: 'DELETE', headers: codeHeaders };
    const [added, removed] = await Promise.all([send(codesPath, post), send(codesPath + '/LEGACY-AAAA', remove)]);
    assert.equal(added.status, 201);
    assert.equal(removed.status, 200);
    const { code: another } = await added.json();
    const list = await send(codesPath, { headers: codeHeaders });
    assert.deepEqual((await list.json()).codes.map(x => x.code), [code, another]);
    const ns = await runtime.getDurableObjectNamespace('CONTACT');
    const registry = ns.get(ns.idFromName(TEST_CODES_OBJECT));
    assert.equal(await registry.hasTestCode('LEGACY-AAAA'), false);
    assert.equal(await registry.hasTestCode(another), true);
    const oldList = await kv.get('testcodes', 'json');
    assert.deepEqual(oldList.map(x => x.code), [code, another]);
    const unsupported = await send(codesPath, { method: 'PUT', headers: codeHeaders });
    assert.equal(unsupported.status, 405);
  }
  if (environment === 'staging') {
    const photo = await send('/admin/photo/fixture', { headers: codeHeaders, method: 'POST', body: new Uint8Array(2_001).fill(17) });
    assert.equal(photo.status, 200);
    const url = new URL((await photo.json()).url);
    assert.equal(url.origin, 'https://staging.fixture.example');
    const served = await send(url);
    assert.equal(served.status, 200);
    assert.deepEqual(new Uint8Array(await served.arrayBuffer()), new Uint8Array(2_001).fill(17));
  }
  const joins = await send('/admin/people-joins', { method: 'POST', headers: { 'x-relay-key': 'fixture-admin-key' } });
  assert.deepEqual(await joins.json(), { skipped: 'people index not bound' });
  assert.equal((await record(joins)).route_id, 'admin.people-joins.post');
  for (const name of ['judge-parts', 'card-eval']) {
    const evaluated = await send('/admin/' + name, { method: 'POST', headers: { 'x-relay-key': 'fixture-admin-key' }, body: '{}' });
    assert.equal(evaluated.status, environment === 'staging' ? 400 : 403);
    assert.equal((await record(evaluated)).route_id, 'admin.' + name + '.post');
    assert.equal((await record(evaluated)).http_phase, 'handler');
  }
  const keywordIndex = await send('/admin/dir-fts', { method: 'POST', headers: { 'x-relay-key': 'fixture-admin-key' } });
  assert.deepEqual(await keywordIndex.json(), { skipped: 'people index not bound' });
  assert.equal((await record(keywordIndex)).route_id, 'admin.dir-fts.post');
  const preflight = await send('/talk/fixture/unknown', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204); assert.equal((await record(preflight)).route_id, 'talk.preflight');
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
});

test('staging operator HTTP sends cannot use recently forwarded history as authorization', async t => {
  const number = '+15550100001', web = 'web-fixture';
  const runtime = new Miniflare({ workers: [{
    name: 'relay', modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/relay-routing-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'],
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true } },
    bindings: { RELAY_ENV: 'staging', OPS_KEY: 'fixture-ops', TESTENV_KEY: 'fixture-forward', LOOP_API_KEY: 'fixture-loop', FEISHU_APP_ID: 'fixture-feishu' },
    serviceBindings: { PROD: 'prod' }, outboundService: 'prod',
  }, {
    name: 'prod', modules: true, kvNamespaces: ['FIXTURE'], script: `export default {
      async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname === '/testenv/bound') {
          const { kind, who } = await request.json();
          if (kind === 'feishu' || kind === 'dingtalk') return Response.json({ bound: true });
          if (kind !== 'loop' || who !== '${number}') return Response.json({ bound: false });
          const answer = await env.FIXTURE.get('answer');
          return answer ? new Response(answer, { headers: { 'content-type': 'application/json' } }) : new Response(null, { status: 503 });
        }
        if (url.hostname === 'open.feishu.cn' && url.pathname === '/open-apis/im/v1/messages') {
          await env.FIXTURE.put('feishu-delivery', JSON.stringify(await request.json()));
          return Response.json({ code: 0, data: { message_id: 'fixture-feishu-delivery' } });
        }
        if (url.hostname === 'api.dingtalk.com' && url.pathname === '/v1.0/robot/oToMessages/batchSend') {
          await env.FIXTURE.put('dingtalk-delivery', JSON.stringify(await request.json()));
          return Response.json({});
        }
        if (url.hostname !== 'a.loopmessage.com') return new Response(null, { status: 400 });
        await env.FIXTURE.put('delivery', JSON.stringify(await request.json()));
        return Response.json({ message_id: 'fixture-delivery' });
      }
    }`,
  }] });
  t.after(() => runtime.dispose());
  const ns = await runtime.getDurableObjectNamespace('CONTACT', 'relay');
  const prod = await runtime.getKVNamespace('FIXTURE', 'prod');
  const thread = name => ns.get(ns.idFromName(name));
  await thread(number).enqueueMark(number, { kind: 'loop', channel: 'imessage', chat: number });
  const webThread = thread(web + '|enam');
  await webThread.enqueueMark(web, { kind: 'loop', channel: 'imessage', chat: number });
  assert.equal(await webThread.testBound(web), true, 'regular forwarding retains its existing fallback');
  const post = (path, body) => runtime.dispatchFetch('https://fixture.example' + path, {
    method: 'POST', headers: { 'x-relay-key': 'fixture-ops' }, body: JSON.stringify(body),
  });
  for (const answer of [null, { bound: false }, { bound: 'true' }]) {
    if (answer) await prod.put('answer', JSON.stringify(answer));
    assert.equal((await post('/admin/notify', { contact: number, text: 'Fixture notice' })).status, 409);
    assert.equal((await post('/admin/sendtest', { contact: number, text: 'Fixture check' })).status, 409);
    assert.equal((await post('/admin/matchpics/' + web, { send: true })).status, 409);
    assert.equal((await post('/admin/notify', { contact: web, text: 'Fixture held notice' })).status, 409);
    assert.equal((await webThread.operatorLoopMedia(['https://fixture.example/p.jpg'])).error, 'not in test');
    assert.equal(await webThread.testBound(web, { strict: true, requireLoop: true }), false);
    assert.equal((await webThread.loopMedia(['https://fixture.example/p.jpg'], { strictTest: true })).error, 'not in test');
    const legacyNotice = await post('/__fixture/legacy-notice', { contact: web, text: 'Fixture migrated notice' });
    assert.equal(legacyNotice.status, 503);
    assert.equal((await legacyNotice.json()).error, 'test notice not sent');
  }
  assert.equal(await prod.get('delivery'), null);
  await prod.put('answer', JSON.stringify({ bound: true }));
  assert.equal(await webThread.operatorLoopMediaAllowed(), true);
  await webThread.enqueueMark(web, { kind: 'loop', channel: 'imessage', chat: '+15550100002' });
  assert.equal((await webThread.operatorLoopMedia(['https://fixture.example/p.jpg'])).error, 'not in test');
  const rl = await runtime.getKVNamespace('RL', 'relay');
  await rl.put('dingtalk:to:fixture-group', JSON.stringify({ p2p: false, staff: 'fixture-member' }));
  for (const kind of ['feishu', 'dingtalk']) {
    const group = 'web-group-' + kind, groupThread = thread(group + '|enam');
    await groupThread.enqueueMark(group, { kind, chat: 'fixture-group', who: { kind, id: 'fixture-member' } });
    assert.equal(await groupThread.testBound(group), true, 'the individual sender is enrolled');
    assert.equal((await post('/admin/notify', { contact: group, text: 'Fixture group notice' })).status, 409);
  }
  assert.equal(await prod.get('delivery'), null);
  const sent = await post('/admin/sendtest', { contact: number, text: 'Fixture check' });
  assert.equal(sent.status, 200);
  assert.equal((await sent.json()).message_id, 'fixture-delivery');
  assert.equal((await prod.get('delivery', 'json')).contact, number);
  await rl.put('feishu:tat', 'fixture-feishu-token');
  await rl.put('dingtalk:token', 'fixture-dingtalk-token');
  await rl.put('dingtalk:to:fixture-private', JSON.stringify({ p2p: true, staff: 'fixture-member' }));
  for (const kind of ['feishu', 'dingtalk']) {
    assert.equal(await prod.get(kind + '-delivery'), null);
    const dm = 'web-dm-' + kind, dmThread = thread(dm + '|enam');
    const im = { kind, chat: 'fixture-private', who: { kind, id: 'fixture-member' }, ...(kind === 'feishu' ? { privateUser: 'fixture-member' } : {}) };
    await dmThread.enqueueMark(dm, im);
    if (kind === 'feishu') await dmThread.enqueueMark(dm, { ...im, privateUser: undefined });
    const notice = await post('/admin/notify', { contact: dm, text: 'Fixture private notice' });
    assert.equal(notice.status, 200);
    assert.deepEqual(await notice.json(), { ok: true, via: kind });
    const delivery = await prod.get(kind + '-delivery', 'json');
    if (kind === 'feishu') assert.equal(delivery.receive_id, 'fixture-private');
    else assert.deepEqual(delivery.userIds, ['fixture-member']);
  }
});
