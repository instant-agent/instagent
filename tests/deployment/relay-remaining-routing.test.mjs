import test from 'node:test';
import assert from 'node:assert/strict';
import { adminDefinitions, request, samplePath, invoke, kvFixture } from './remaining-route-fixture.mjs';
import { resolveRoute, runRoute } from '../../relink-relay/live/http-routing.js';

test('every remaining admin/debug definition denies before body, state or business access', async () => {
  assert.equal(new Set(adminDefinitions.map(r => r.id)).size, adminDefinitions.length);
  for (const route of adminDefinitions) {
    const method = route.methods?.[0] || 'POST', req = request(samplePath(route), method, method === 'GET' || method === 'HEAD' ? undefined : 'unread');
    const match = resolveRoute([route], req, new URL(req.url), { env: { STAGING: {} } });
    assert.ok(match, route.id + ': ' + req.url);
    const response = await runRoute(match, req, new URL(req.url), {}, { admin: () => Response.json({}, { status: 401 }) });
    assert.equal(response.status, 401, route.id); assert.equal(req.bodyUsed, false, route.id);
  }
});

test('documents, media and aliases preserve content and failure behavior', async () => {
  const token = 'a'.repeat(12), fixture = kvFixture({ ['doc:' + token]: { title: 'Fixture', md: '# Fixture' }, ['deckimg:' + token + ':sheet0']: new Uint8Array([1,2]), ['deckimg:' + token + ':c0:jpg']: new Uint8Array([255,2]) });
  for (const prefix of ['/doc/', '/md/']) {
    const res = await invoke(prefix + token + '.md', 'GET', undefined, fixture);
    assert.equal(await res.text(), '# Fixture'); assert.match(res.headers.get('content-disposition'), /Fixture.md/);
  }
  assert.equal((await invoke('/md/' + 'b'.repeat(12), 'GET', undefined, fixture)).status, 404);
  const sheet = await invoke('/d/' + token + '/sheet0.png', 'GET', undefined, fixture);
  assert.deepEqual(new Uint8Array(await sheet.arrayBuffer()), new Uint8Array([1,2]));
  const thumb = await invoke('/d/' + token + '/t0.jpg', 'GET', undefined, fixture);
  assert.deepEqual(new Uint8Array(await thumb.arrayBuffer()), new Uint8Array([255,2]));
});

test('only public avatars and photos are served; old connection cards are absent', async () => {
  const fixture = kvFixture({ 'photo:private': new Uint8Array([3]), 'avatar:fixture': new Uint8Array([1]), 'photo:tok:aaaaaaaaaaaaaaaa': 'fixture', 'photo:fixture': new Uint8Array([2]), ['deck:' + 'a'.repeat(12)]: { kind: 'conn' } });
  const deps = { ...fixture, doStub: (_, h) => ({ personalPageActive: async () => h === 'fixture' }), resolveHandle: h => h };
  assert.equal((await invoke('/avatar/fixture.jpg', 'GET', undefined, deps)).status, 200);
  assert.equal((await invoke('/avatar/private.jpg', 'GET', undefined, deps)).status, 404);
  const head = await invoke('/p/aaaaaaaaaaaaaaaa.jpg', 'HEAD', undefined, deps);
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.equal((await invoke('/d/' + 'a'.repeat(12), 'GET', undefined, deps)).status, 404);
});
test('thumbnail generation stores the smaller image and reuses it', async () => {
  const token='a'.repeat(12), fixture=kvFixture({['deckimg:'+token+':c0:jpg']:new Uint8Array([1,2,3])}), pending=[];
  fixture.env.IMAGES={input:()=>({transform:opts=>{assert.deepEqual(opts,{width:400});return {output:async format=>{assert.deepEqual(format,{format:'image/jpeg',quality:75});return {response:()=>new Response(new Uint8Array([1]))};}};}})};
  const deps={...fixture,ctx:{waitUntil:p=>pending.push(p)}};
  assert.deepEqual(new Uint8Array(await (await invoke('/d/'+token+'/t0.jpg','GET',undefined,deps)).arrayBuffer()),new Uint8Array([1]));
  await Promise.all(pending);assert.equal(fixture.writes[0][1],'deckimg:'+token+':t0:jpg');
  fixture.env.IMAGES.input=()=>assert.fail('cached thumbnail');
  assert.equal((await invoke('/d/'+token+'/t0.jpg','GET',undefined,deps)).status,200);
});

test('admin grants validate presets and staging protects code reset', async () => {
  const fixture = kvFixture();
  await invoke('/admin/grant/FIXTURE', 'PUT', { preset: 'quiet' }, fixture);
  assert.deepEqual(JSON.parse(fixture.state.get('grant:fixture')), { preset: 'quiet' });
  assert.equal((await invoke('/admin/grant/fixture', 'PUT', { preset: 'bad' }, fixture)).status, 400);
  assert.equal((await invoke('/admin/resetcode/fixture', 'POST', {}, fixture)).status, 403);
});

test('debug reset clears conversations through the original object names without touching ownership', async () => {
  const fixture = kvFixture({ 'ownerc:fixture': 'web-first', 'agentc:fixture': 'web-second' }), resets = [];
  const response = await invoke('/debug/convreset', 'POST', { handle: 'fixture', contacts: ['web-first|enam', 'web-third'] }, { ...fixture, resolveHandle: h => h, doStub: (_, name) => ({ reset: async setup => resets.push([name,setup]) }) });
  assert.equal(response.status, 200); assert.deepEqual(resets, [['web-first|enam',false],['web-second|enam',false],['web-third|enam',false]]);
  assert.deepEqual(fixture.writes, []);
});
