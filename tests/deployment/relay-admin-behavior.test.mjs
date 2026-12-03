import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke, kvFixture } from './remaining-route-fixture.mjs';

test('personal material writes require a draft and finish the digest only after ingest succeeds', async () => {
  const calls = [], fixture = kvFixture();
  let result = { ok: false, chunks: 0 };
  const deps = { ...fixture, doStub: () => ({
    ingest: async doc => { calls.push(doc.standaloneDraft); return result; },
    digest: async () => { calls.push('digest'); },
  }) };
  const write = body => invoke('/admin/agent/fixture', 'PUT', body, deps);
  assert.equal((await write({})).status, 400);
  assert.equal((await write({ draft: 'abcdef12' })).status, 422);
  result = { ok: false, chunks: 2 };
  assert.equal((await write({ draft: 'abcdef12' })).status, 503);
  result = { ok: true, chunks: 2 };
  assert.equal((await write({ draft: 'abcdef12' })).status, 200);
  assert.deepEqual(calls, ['abcdef12', 'abcdef12', 'abcdef12', 'digest']);
  assert.deepEqual(fixture.writes, []);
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

test('an operator can retry keeping material submitted by a known personal contact', async () => {
  const deps = { ...kvFixture(), doStub: (_, name) => ({ rekeepOwn: async contact => ({ name, contact }) }) };
  const response = await invoke('/admin/rekeep', 'POST', { contact: 'web-fixture' }, deps);
  assert.deepEqual(await response.json(), { name: 'web-fixture|enam', contact: 'web-fixture' });
});

test('link issuance requires identity storage and returns the issued code', async () => {
  const fixture = kvFixture({ 'tgwant:fixture': ['web-fixture'] });
  assert.equal((await invoke('/admin/link','POST',{handle:'fixture'},fixture)).status,409);
  fixture.env.IDENTITY = {};
  const linked = await invoke('/admin/link','POST',{handle:'FIXTURE'},{...fixture,registry:()=>({call:async(op,args)=>{assert.equal(op,'offer'); assert.deepEqual(args,{handle:'fixture'}); return {ok:true,code:'fixture-code',expiresAt:0};}})});
  assert.equal((await linked.json()).code,'fixture-code');
});
