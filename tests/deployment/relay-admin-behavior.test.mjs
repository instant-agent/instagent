import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke, kvFixture } from './remaining-route-fixture.mjs';

test('find comparison keeps the stack and legacy options behind one admin route; keyword rebuild delegates to its owner', async () => {
  const calls = [], env = { FIND_STACK: 'sims', FIND_INDEX: 'sims' };
  const deps = { env, indexOn: () => true, find: async (e, args) => { calls.push({ env: e, ...args }); return { handles: ['fixture'] }; } };
  const parts = [{ text: 'Fixture', dims: ['interest'] }];
  const denied = await invoke('/admin/find-compare', 'POST', 'unread', deps, false);
  assert.equal(denied.status, 401); assert.deepEqual(calls, []);
  const stack = await invoke('/admin/find-compare', 'POST', { query: 'Fixture', stack: true, parts, all: false }, deps);
  assert.deepEqual((await stack.json()).new.handles, ['fixture']);
  assert.equal(calls[0].env.FIND_STACK, ''); assert.equal(calls[0].env.FIND_INDEX, '');
  assert.equal(calls[1].env, env); assert.deepEqual(calls[1].flags, { filters: null, shortlistOnly: true, stack: true, parts, indexAll: false });
  calls.length = 0;
  await invoke('/admin/find-compare', 'POST', { query: 'Fixture', facets: ['role'], keywords: ['fixture'] }, deps);
  assert.equal(calls[0].env.FIND_STACK, ''); assert.equal(calls[1].env.FIND_STACK, ''); assert.equal(calls[1].env.FIND_INDEX, 'on');
  assert.deepEqual(calls[1].flags.facets, ['role']); assert.equal(calls[1].flags.stack, undefined);
  const rebuilt = await invoke('/admin/dir-fts', 'POST', {}, { env, dirFtsRebuild: async e => { assert.equal(e, env); return { rows: 2 }; } });
  assert.deepEqual(await rebuilt.json(), { rows: 2 });
});

test('failed material imports stop before digest, directory and room writes; unlisted builds carry draft and entry', async () => {
  const fixture = kvFixture(), calls = [];
  const deps = { ...fixture, NODE_DEFAULT: 'fixture-node', doStub: (_, h) => ({
    ingest: async doc => { assert.equal(h, 'fixture'); assert.equal(doc.draft, undefined); return { ok: true, chunks: 2 }; },
    digest: async () => ({ blurb: 'Fixture work', summary: 'Fixture summary' }),
  }), pulse: async (_, e) => calls.push(['pulse', e]), nodeMembersEdit: async (_, n, members) => calls.push(['members', n, members]), eroomEvent: async (_, n, e) => calls.push(['arrival', n, e]), upsertDirectory: () => assert.fail('unlisted build must not publish') };
  for (const chunks of [0, 2]) {
    const res = await invoke('/admin/agent/FIXTURE?listed=0', 'PUT', {}, { ...deps, doStub: () => ({ ingest: async () => ({ ok: false, chunks }) }) });
    assert.equal(res.status, chunks ? 503 : 422); assert.deepEqual(calls, []); assert.deepEqual(fixture.writes, []);
  }
  const res = await invoke('/admin/agent/FIXTURE?listed=0', 'PUT', { name: 'Fixture', draft: 'abcdef12' }, deps);
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(fixture.state.get('unlisted:fixture')).entry.name, 'Fixture');
  assert.equal(calls.find(c => c[0] === 'members')[2][0].status, 'built');
  assert.deepEqual(calls.find(c => c[0] === 'arrival')[2], { kind: 'arrive', h: 'fixture', entry: { handle: 'fixture', name: 'Fixture', affiliation: undefined, city: undefined, focus: undefined, blurb: 'Fixture work' }, draft: 'abcdef12' });
});

test('listing flushes held requests even for an already listed bot', async () => {
  const fixture = kvFixture({ presets: { fixture: { node: 'fixture-node' } } }), flushed = [];
  const res = await invoke('/admin/list/fixture', 'POST', { contact: 'web-fixture' }, { ...fixture, presetCache: {}, connHeldFlush: async (_, h, c) => { flushed.push([h,c]); return 2; } });
  assert.deepEqual(await res.json(), { ok: true, handle: 'fixture', already: true, held: 2 });
  assert.deepEqual(flushed, [['fixture', 'web-fixture']]); assert.deepEqual(JSON.parse(fixture.state.get('presets')), {});
});

test('pair inspection is read-only and capped; staging wipe clears both logs and batches each sender list', async () => {
  const fixture = kvFixture({ 'connout:alice': [{ to: 'bob' }, { to: 'carol' }, { to: 'other' }] }), calls = [];
  const deps = { ...fixture, connPair: (a,b) => [a,b].sort().join('|'), doStub: (_, n) => ({
    connGet: async () => ({ state: 'knock', from: 'alice' }), connWipe: async () => calls.push(['wipe', n]),
    cevDrop: async p => calls.push(['drop', n, p]), connSet: async (from, act) => { calls.push([act,n,from]); return { c: { state: 'withdrawn' } }; },
  }) };
  const read = await (await invoke('/admin/pairs', 'POST', { pairs: Array.from({length:2001}, () => ['ALICE','BOB']) }, deps)).json();
  assert.equal(read.n, 2000); assert.deepEqual(read.tally, { knock: 2000 }); assert.deepEqual(calls, []); assert.deepEqual(fixture.writes, []);
  const pairs = [{ from: 'alice', to: 'bob' }, { from: 'alice', to: 'carol' }];
  await invoke('/admin/conn/withdraw', 'POST', { pairs, wipe: true }, deps);
  assert.equal(calls.filter(c => c[0] === 'withdraw').length, 2); assert.equal(calls.filter(c => c[0] === 'wipe').length, 0);
  calls.length = 0; fixture.writes.length = 0; deps.env.RELAY_ENV = 'staging';
  await invoke('/admin/conn/withdraw', 'POST', { pairs, wipe: true }, deps);
  assert.equal(calls.filter(c => c[0] === 'wipe').length, 2); assert.equal(calls.filter(c => c[0] === 'drop').length, 4);
  assert.deepEqual(JSON.parse(fixture.state.get('connout:alice')), [{ to: 'other' }]);
  assert.equal(fixture.writes.filter(c => c[0] === 'put').length, 1);
});

test('forget lookup matches exact recent messages, dry account lookup does not delete, invalid contacts are refused', async () => {
  const fixture = kvFixture({ 'wxkf:one': 'web-first1', 'wxkf:two': 'web-second', 'wxkf:old': 'web-oldone' }), deleted = [];
  const deps = { ...fixture, doStub: (_, name) => ({ lastSaid: async () => ({ text: name.startsWith('web-second') ? 'fixture extra' : 'fixture', at: Date.now() - (name.startsWith('web-oldone') ? 3 : 0) * 3600000 }) }), forgetContact: async (_, c) => { deleted.push(c); return { contact: c }; }, registry: () => ({ call: async (op, args) => { assert.equal(op, 'bindingsOf'); assert.equal(args.handle, 'fixture'); return { bindings: [{ contact: 'web-first1', provider: 'fixture' }] }; } }) };
  const found = await (await invoke('/admin/forget', 'POST', { find: { text: 'fixture', hours: 2 } }, deps)).json();
  assert.deepEqual(found.found.map(x => x.contact), ['web-first1']);
  deps.env.IDENTITY = {};
  const dry = await (await invoke('/admin/forget', 'POST', { handle: 'fixture', dry: true }, deps)).json();
  assert.deepEqual(dry.contacts, [{ contact: 'web-first1', provider: 'fixture' }]); assert.deepEqual(deleted, []); assert.deepEqual(fixture.writes, []);
  const invalid = await (await invoke('/admin/forget', 'POST', { contacts: [{ contact: 'invalid' }] }, deps)).json();
  assert.equal(invalid.done[0].error, 'bad_contact'); assert.deepEqual(deleted, []);
});

test('chat material forwarding uses the claim key and returns no private contact', async () => {
  const fixture = kvFixture({ 'roomc:c_fixture': 'web-privatefixture' });
  fixture.env.JOIN_CLAIM_KEY = 'fixture-claim'; fixture.env.JOIN = { fetch: async req => {
    assert.equal(new URL(req.url).searchParams.get('contact'), 'web-privatefixture');
    assert.equal(req.headers.get('x-claim-key'), 'fixture-claim'); return Response.json({ draft: 'fixture', sources: [] });
  } };
  const res = await invoke('/admin/chat-material/c_fixture', 'GET', undefined, fixture);
  assert.deepEqual(await res.json(), { key: 'c_fixture', same: true, draft: 'fixture', sources: [] });
});

test('Jev keeps its typed model, caps state and converts model failure to 502', async () => {
  const questions = { answer: { type: 'boolean' } }, calls = [];
  const deps = { env: { BIO_LLM: { decide: async args => { calls.push(args); return { ok: true }; } } }, withTimeout: p => p };
  assert.equal((await invoke('/admin/jev', 'POST', { state: 'a'.repeat(120001), questions }, deps)).status, 200);
  assert.deepEqual(calls, [{ model: 'typesafe/jev-1.13', state: 'a'.repeat(120000), questions }]);
  deps.env.BIO_LLM.decide = async () => { throw new Error('fixture failure'); };
  assert.equal((await invoke('/admin/jev', 'POST', { state: '', questions }, deps)).status, 502);
});

test('contact tools preserve object names, Join operations, prep persistence and notice ordering', async () => {
  const calls = [], deps = { env: {}, wxkfJoinCall: async (_, op, args) => { calls.push([op,args]); return { url: 'https://fixture.example/review' }; }, doStub: (_, name) => ({
    rewantOwn: async c => ({ name, c }), rekeepOwn: async c => ({ name,c }), sourcesWhole: async () => [{ label: 'Fixture source' }],
    prepOfferSet: async data => calls.push(['prep',name,data]), nudgeArm: async c => calls.push(['nudge',c]), connDeliver: async (c,text) => { calls.push(['deliver',c,text]); return 'fixture-sent'; },
  }) };
  for (const path of ['/admin/rewant','/admin/rekeep']) assert.deepEqual(await (await invoke(path,'POST',{contact:'web-fixture'},deps)).json(), { name: 'web-fixture|enam', c: 'web-fixture' });
  await invoke('/admin/autobuild','POST',{contact:'web-fixture'},deps);
  assert.deepEqual(calls.pop(), ['im/confirm',{contact:'web-fixture',auto:true}]);
  await invoke('/admin/prep-offer','POST',{contact:'web-fixture',prep:'fixture',text:'Fixture offer'},deps);
  assert.deepEqual(calls[0].slice(0,2), ['prep','web-fixture|enam']); assert.deepEqual(calls[0][2].labels,['Fixture source']); assert.equal(calls[1][0],'deliver');
  calls.length=0;
  await invoke('/admin/notify','POST',{contact:'web-fixture',text:'Fixture notice',review:true},deps);
  assert.deepEqual(calls.map(c=>c[0]), ['im/review','nudge','deliver']); assert.equal(calls[2][2],'Fixture notice\nhttps://fixture.example/review');
});

test('link and transcript admin routes preserve unavailable, waiting and delivery responses', async () => {
  const fixture = kvFixture({ 'tgwant:fixture': ['web-fixture'] });
  assert.equal((await invoke('/admin/link','POST',{handle:'fixture'},fixture)).status,409);
  fixture.env.IDENTITY = {};
  const linked = await invoke('/admin/link','POST',{handle:'FIXTURE'},{...fixture,registry:()=>({call:async(op,args)=>{assert.equal(op,'offer'); assert.deepEqual(args,{handle:'fixture'}); return {ok:true,code:'fixture-code',expiresAt:0};}})});
  assert.equal((await linked.json()).code,'fixture-code');
  const deps = {...fixture,TG_BASE:'https://fixture.example/',TG_TALKS:[{id:'fixture'}],tgSendWaiting:async()=>({up:false})};
  assert.equal((await invoke('/admin/tgsend','POST',{talk:'fixture'},deps)).status,409);
  assert.equal((await (await invoke('/admin/tgsend','POST',{talk:'fixture',dry:true},deps)).json()).waiting,1);
});

test('attribute remake selects at most 120 requested people and strips stored vectors', async () => {
  const people = Array.from({length:121},(_,i)=>({handle:'fixture'+i,vec:[1,2],name:'Fixture'}));
  const fixture=kvFixture({'dir:full':people}), made=[];
  const res=await invoke('/admin/attrs','POST',{handles:people.map(p=>p.handle.toUpperCase()),force:true},{...fixture,buildAttrs:async(_,entries,force)=>{assert.equal(force,true);made.push(...entries);return {made:entries.length};}});
  assert.equal((await res.json()).made,120);assert.ok(made.every(p=>!('vec' in p)));assert.deepEqual(fixture.writes,[]);
});

test('extraction defaults to Sonnet and keeps explicit Flash comparison; pulse preserves filters', async () => {
  const calls=[], deps={env:{},FLASH_MODEL:'fixture-flash',extractionRevision:async()=>1,doStub:()=>({profile:async()=>({name:'Fixture'}),sourcesWhole:async()=>[]}),
    extractItems:async(_,sources,ask)=>{await ask([{role:'user',content:'Fixture material'}]);return {items:[]};},llmJSON:async()=>calls.push('sonnet'),bioJSON:async(_,opts)=>{assert.equal(opts.model,'fixture-flash');calls.push('flash');}};
  for(const model of [undefined,'flash'])assert.equal((await invoke('/admin/extract-items','POST',{handles:['fixture'],model},deps)).status,200);
  assert.deepEqual(calls,['sonnet','flash']);
  const pulse=await invoke('/admin/pulse?start=12&who=fixture&limit=999&only=msg,bad1','GET',undefined,{env:{},doStub:(_,name)=>({pulseRead:async args=>{assert.equal(name,'_pulse');assert.deepEqual(args,{since:0,limit:500,before:0,only:['msg'],start:12,who:'fixture'});return {rows:[]};}})});
  assert.deepEqual((await pulse.json()).rows,[]);
});

test('knock forwards either the bot owner or a botless contact; rebundle respects remaining message slots', async () => {
  const calls=[],deps={env:{},connContactOf:async()=> 'web-kfixture',connZh:async()=>true,connThread:()=>({connKnockAdmin:async(...args)=>{calls.push(args);return 'fixture';},wxRoom:async()=>1,wxOne:async()=>{calls.push('one');return 1;},wxBacklog:()=>assert.fail('requires two slots')})};
  await invoke('/admin/knock','POST',{from:'alice',to:'bob',note:'Fixture'},deps);
  await invoke('/admin/knock','POST',{contact:'web-first1',to:'bob'},deps);
  assert.deepEqual(calls.slice(0,2),[['web-kfixture','alice','bob','Fixture',true],['web-first1',null,'bob','',true]]);
  await invoke('/admin/wxrebundle','POST',{handles:['alice']},deps);assert.equal(calls.length,2);
  await invoke('/admin/wxrebundle','POST',{handles:['alice'],one:true},deps);assert.equal(calls[2],'one');
});
