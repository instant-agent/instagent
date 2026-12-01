import test from 'node:test';
import assert from 'node:assert/strict';
import { adminDefinitions, definitions, request, samplePath, invoke, kvFixture, matched } from './remaining-route-fixture.mjs';
import { resolveRoute, runRoute } from '../../relink-relay/live/http-routing.js';

test('every remaining admin/debug definition denies before body, state or business access', async () => {
  assert.equal(new Set(definitions.map(r => r.id)).size, definitions.length);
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
  const wanted = await invoke('/d/m/abcd', 'GET');
  assert.equal(wanted.headers.get('location'), 'https://aie.and.bot/s/ABCD?m');
});

test('public avatar visibility, photo HEAD and connection cards retain their original readers', async () => {
  const fixture = kvFixture({ dir: [{ handle: 'fixture' }], 'avatar:fixture': new Uint8Array([1]), 'photo:tok:aaaaaaaaaaaaaaaa': 'fixture', 'photo:fixture': new Uint8Array([2]), ['deck:' + 'a'.repeat(12)]: { kind: 'conn', conn: { me: { handle: 'fixture' }, other: { handle: 'other' } } } });
  const deps = { ...fixture, AV_DIR: {}, resolveHandle: h => h, b64: () => 'AA==', connCardPage: (d, avatars) => { assert.equal(d.kind, 'conn'); assert.match(avatars.me, /^data:/); return '<p>Fixture</p>'; } };
  assert.equal((await invoke('/avatar/fixture.jpg', 'GET', undefined, deps)).status, 200);
  assert.equal((await invoke('/avatar/private.jpg', 'GET', undefined, deps)).status, 404);
  const head = await invoke('/p/aaaaaaaaaaaaaaaa.jpg', 'HEAD', undefined, deps);
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.equal(await (await invoke('/d/' + 'a'.repeat(12), 'GET', undefined, deps)).text(), '<p>Fixture</p>');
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

test('voucher token and PIN reject before redemption; wrong PIN is counted', async () => {
  const fixture = kvFixture({ 'voucher:staff': 'a'.repeat(16), 'voucher:pin': '123456' });
  const deps = { ...fixture, secretEqual: async (a,b) => a === b, doStub: () => assert.fail('must not redeem') };
  assert.equal((await invoke('/d/v/' + 'b'.repeat(16) + '/c/ABCD', 'POST', undefined, deps)).status, 404);
  assert.equal((await invoke('/vcode/c/ABCD', 'POST', undefined, deps)).status, 401);
  assert.equal(fixture.writes.length, 1); assert.match(fixture.writes[0][1], /^vpinbad:/);
});

test('talk votes replay through the same state owner; read, calendar, missing and OPTIONS keep protocol order', async () => {
  const votes = new Map(), fixture = kvFixture({ 'node:fixture': { venue: 'Fixture Hall' } }), pending = [];
  const talk = { id: 'fixture', node: 'fixture', poll: { options: ['A','B'] } };
  const state = () => ({ ver: votes.size, votes: [...votes.values()] });
  const room = { talkState: async () => state(), talkVote: async (contact, option, channel) => { assert.equal(channel, 'web'); votes.set(contact, option); return state(); } };
  const deps = { ...fixture, ctx: { waitUntil: p => pending.push(p) }, talkGet: async (_, id) => id === 'fixture' ? talk : null, talkRoom: (_, id) => { assert.equal(id, 'fixture'); return room; }, talkPublicState: (t,s) => s, talkRefresh: async () => {}, talkIcs: (t,v) => 'calendar:' + v };
  for (let i=0;i<2;i++) assert.deepEqual((await (await invoke('/talk/fixture/vote', 'POST', { contact: 'web-fixture', o: 1 }, deps)).json()).votes, [1]);
  assert.equal(votes.size, 1); await Promise.all(pending);
  assert.equal((await invoke('/talk/fixture/vote', 'GET', undefined, deps)).status, 405);
  assert.equal((await invoke('/talk/missing/vote', 'GET', undefined, deps)).status, 404);
  assert.equal((await invoke('/talk/invalid/path', 'OPTIONS', undefined, deps)).status, 204);
  assert.equal(await (await invoke('/talk/fixture.ics', 'POST', undefined, deps)).text(), 'calendar:Fixture Hall');
  assert.deepEqual((await (await invoke('/talk/fixture', 'GET', undefined, deps)).json()).votes, [1]);
});

test('debug reset clears conversations through the original object names without touching ownership', async () => {
  const fixture = kvFixture({ 'ownerc:fixture': 'web-first', 'agentc:fixture': 'web-second' }), resets = [];
  const response = await invoke('/debug/convreset', 'POST', { handle: 'fixture', contacts: ['web-first|enam', 'web-third'] }, { ...fixture, resolveHandle: h => h, doStub: (_, name) => ({ reset: async setup => resets.push([name,setup]) }) });
  assert.equal(response.status, 200); assert.deepEqual(resets, [['web-first|enam',false],['web-second|enam',false],['web-third|enam',false]]);
  assert.deepEqual(fixture.writes, []);
});

test('admin grant, extraction and read limits enforce behavior rather than source placement', async () => {
  const fixture = kvFixture();
  await invoke('/admin/grant/FIXTURE', 'PUT', { preset: 'quiet' }, fixture);
  assert.deepEqual(JSON.parse(fixture.state.get('grant:fixture')), { preset: 'quiet' });
  assert.equal((await invoke('/admin/grant/fixture', 'PUT', { preset: 'bad' }, fixture)).status, 400);
  const over = await invoke('/admin/index-check', 'POST', { handles: Array.from({length:51},(_,i)=>'fixture'+i) }, fixture);
  assert.equal(over.status, 400);
  assert.equal((await invoke('/admin/resetcode/fixture', 'POST', {}, fixture)).status, 403);
  assert.equal((await invoke('/admin/jev', 'POST', {}, fixture)).status, 400);
  const denied = await invoke('/admin/extract-items', 'POST', 'unread', {}, false);
  assert.equal(denied.status, 401);
});
