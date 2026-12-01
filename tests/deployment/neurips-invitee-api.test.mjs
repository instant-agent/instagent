import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteeApi, inviteeForMe, inviteeOn, seedNow } from '../../relink-onepager/neurips-site/invitee.js';

// fictional invitee p11 with a bot of its own; the contacts service and the relays are stand-ins
function envOf(extra = {}) {
  const calls = [], relay = [];
  const CONTACTS = new Proxy({}, { get: (_t, op) => async (...args) => {
    calls.push([op, ...args]);
    if (op === 'candidatesFor') return { invitee: { id: 'p11', status: 'opened', accepted: false, seeded: false }, items: [{ ref: 'r1', kind: 'email', masked: 'a•••@x.example' }] };
    if (op === 'reveal') return args[1] === 'r1' ? { ref: 'r1', kind: 'email', value: 'ada@x.example' } : null;
    if (op === 'decide') return { ref: args[1], decision: args[2] ? 'confirmed' : 'rejected' };
    if (op === 'accept') return { changed: true };
    if (op === 'seedFor') return { items: [{ kind: 'email', value: 'ada@x.example', origin: 'crawl', status: 'confirmed', primary: true }], rejected: [{ kind: 'email', value: 'old@x.example' }] };
    if (op === 'bindHandle' || op === 'seeded') return { ok: true };
    return null;
  } });
  const svc = (name) => ({ fetch: async (req) => { relay.push({ name, url: req.url, headers: Object.fromEntries(req.headers), body: await req.json() }); return new Response('{}', { status: 200 }); } });
  return { calls, relay, env: { CONTACTS, INVITEE_CONTACTS: 'sims', INVITEE_TEST_IDS: 'p11, a000000000001', AGENT_VOUCH_KEY: 'vouch', RELAY: svc('prod'), STAGING: svc('staging'), TESTENV_CODE: 'T3ST', ...extra } };
}
const json = (d, extra = {}, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', ...extra } });
const deps = (inv) => ({ invited: async () => inv, botOf: async () => 'ada-example', json });
const req = (op, body, headers = {}) => new Request(`https://www.neu.rip/api/invitee/${op}`, { method: 'POST', body: JSON.stringify(body || {}),
  headers: { origin: 'https://www.neu.rip', 'x-andbot-request': '1', 'content-type': 'application/json', ...headers } });
const call = (env, r, inv = { kind: 'p', id: '11' }) => inviteeApi(r, env, { waitUntil() {} }, new URL(r.url), deps(inv));

test('off unless switched on, for everyone or only the listed test invitees', () => {
  assert.equal(inviteeOn({ CONTACTS: {} }, 'p11'), false);
  assert.equal(inviteeOn({ CONTACTS: {}, INVITEE_CONTACTS: 'sims', INVITEE_TEST_IDS: 'p11' }, 'p11'), true);
  assert.equal(inviteeOn({ CONTACTS: {}, INVITEE_CONTACTS: 'sims', INVITEE_TEST_IDS: 'p11' }, 'p12'), false);
  assert.equal(inviteeOn({ CONTACTS: {}, INVITEE_CONTACTS: 'on' }, 'p12'), true);
  assert.equal(inviteeOn({ INVITEE_CONTACTS: 'on' }, 'p12'), false, 'no binding, nothing');
});

test('only the invited person\'s own page, and only their own invitee', async () => {
  const { env, calls } = envOf();
  assert.equal((await call(env, req('reveal', { ref: 'r1' }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await call(env, req('reveal', { ref: 'r1' }, { 'x-andbot-request': '' }))).status, 403);
  assert.equal((await call(env, req('reveal', { ref: 'r1' }), null)).status, 403, 'no invitation');
  assert.equal((await call(env, req('reveal', { ref: 'r1' }), { kind: 'p', id: '12' })).status, 403, 'not on the test list');
  assert.equal(calls.length, 0, 'the service is not asked before all of that holds');
  const ok = await call(env, req('reveal', { ref: 'r1' }));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ref: 'r1', kind: 'email', value: 'ada@x.example' });
  assert.equal(ok.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(calls.at(-1), ['reveal', 'p11', 'r1']);
  assert.equal((await call(env, req('decide', { ref: 'r1', yes: 'yes' }))).status, 400);
  assert.equal((await call(env, req('nothing'))).status, 404);
});

test('accepting gives their candidates to their own agent, on the site\'s word, in the relay their browser uses', async () => {
  const { env, relay, calls } = envOf();
  const res = await call(env, req('accept'));
  assert.deepEqual(await res.json(), { invitee: { status: 'accepted', accepted: true, seeded: true }, seed: 'done' });
  assert.equal(relay.length, 1);
  assert.equal(relay[0].name, 'prod');
  assert.equal(relay[0].url, 'https://relink-relay.luckily-app.workers.dev/contact-seed/ada-example');
  assert.equal(relay[0].headers['x-agent-key'], 'vouch');
  assert.equal(relay[0].headers['x-agent-handle'], 'ada-example');
  assert.deepEqual(relay[0].body.items.map((x) => [x.value, x.origin, x.status]), [['ada@x.example', 'invite', 'confirmed'], ['old@x.example', 'crawl', 'rejected']]);
  assert.deepEqual(calls.at(-1), ['seeded', 'p11', 'ada-example']);
  // a browser on the test relay seeds the test relay's agent
  const t = envOf({ NR_DEFAULT_ENV: 'test' });
  await seedNow(t.env, 'p11', 'ada-example', true);
  assert.equal(t.relay[0].name, 'staging');
  assert.equal(t.relay[0].headers['x-testenv'], 'T3ST');
});

test('confirmation hands Join the canonical invitee id for an existing bot or a credentialed draft', async () => {
  const delivered = [], waits = [];
  const { env } = envOf({ NR_DEFAULT_ENV: 'test', ADOPT_KEY: 'fixture-adopt', STAGING_JOIN: { async fetch(request) {
    delivered.push({ path: new URL(request.url).pathname, body: await request.json(), authenticated: request.headers.get('x-adopt-key') === 'fixture-adopt', hasDraftCredential: !!request.headers.get('x-join-token') });
    return new Response(null, { status: 202 });
  } } });
  const current = env.CONTACTS;
  env.CONTACTS = { accept: async () => ({ invitee: { id: 'p22' } }), seedFor: current.seedFor, bindHandle: current.bindHandle, seeded: current.seeded };
  const send = (r, handle) => inviteeApi(r, env, { waitUntil: (p) => waits.push(p) }, new URL(r.url), { ...deps({ kind: 'p', id: '11' }), botOf: async () => handle });
  assert.equal((await send(req('accept', {}, { origin: 'https://other.example' }), 'ada-example')).status, 403);
  assert.deepEqual(delivered, []);
  assert.equal((await send(req('accept'), 'ada-example')).status, 200);
  await Promise.all(waits);
  assert.equal((await send(req('accept', { draft: 'a'.repeat(16) }, { 'x-join-token': 'b'.repeat(32) }), '')).status, 200);
  await Promise.all(waits);
  assert.deepEqual(delivered, [
    { path: '/join/api/adopt', body: { handle: 'ada-example', node: 'neurips-2026', person_id: 'p22', merge_only: true }, authenticated: true, hasDraftCredential: false },
    { path: '/join/api/adopt', body: { draft: 'a'.repeat(16), person_id: 'p22', merge_only: true }, authenticated: true, hasDraftCredential: true },
  ]);
});

test('staging adoption requires the browser’s test environment and is throttled across /me requests', async () => {
  const delivered = [], waits = [];
  const { env, calls } = envOf({ ADOPT_KEY: 'fixture-adopt', STAGING_JOIN: { async fetch(request) {
    delivered.push(await request.json());
    return new Response(null, { status: 202 });
  } } });
  const current = env.CONTACTS;
  env.CONTACTS = { accept: current.accept, candidatesFor: async () => ({ invitee: { id: 'p33', accepted: true, seeded: true }, items: [] }) };
  const inv = { kind: 'p', id: '11' }, ctx = { waitUntil: (promise) => waits.push(promise) };
  const me = (request, context = ctx) => inviteeForMe(env, context, inv, 'other-fixture', request);
  const prod = new Request('https://www.neu.rip/me');
  const staging = new Request(prod.url, { headers: { cookie: 'nr_env=test' } });
  await me(prod);
  await me(staging, {});
  const draftAccept = req('accept', { draft: 'a'.repeat(16) }, { 'x-join-token': 'b'.repeat(32) });
  const accept = await inviteeApi(draftAccept, env, ctx, new URL(draftAccept.url), { ...deps(inv), botOf: async () => '' });
  assert.equal((await accept.json()).invitee.accepted, true);
  assert.deepEqual(calls.at(-1), ['accept', 'p11']);
  assert.deepEqual(delivered, []);
  await me(staging);
  await me(staging);
  await Promise.all(waits);
  assert.deepEqual(delivered.map(row => row.person_id), ['p33']);
});

test('/me carries the masked candidates and counts the first look as opened', async () => {
  const { env, calls } = envOf();
  const waits = [];
  const got = await inviteeForMe(env, { waitUntil: (p) => waits.push(p) }, { kind: 'p', id: '11' }, 'ada-example', new Request('https://www.neu.rip/me'));
  await Promise.all(waits);
  assert.deepEqual(got, { status: 'opened', accepted: false, seeded: false, items: [{ ref: 'r1', kind: 'email', masked: 'a•••@x.example' }] });
  assert.equal(calls.some(([op]) => op === 'opened'), false, 'already opened');
  assert.equal(await inviteeForMe(env, {}, { kind: 'h', handle: 'x' }, '', new Request('https://www.neu.rip/me')), null, 'not on the test list');
  const own = await inviteeForMe({ ...env, INVITEE_TEST_IDS: 'hada' }, {}, { kind: 'h', handle: 'ada' }, 'ada', new Request('https://www.neu.rip/me'));
  assert.equal(own.items.length, 1, 'an own address is an invitation too');
  assert.ok(calls.some(([op, id]) => op === 'candidatesFor' && id === 'hada'));
  // switched off, the bot is not even looked up
  let looked = 0;
  assert.equal(await inviteeForMe({ ...env, INVITEE_CONTACTS: '' }, {}, { kind: 'p', id: '11' }, async () => { looked++; return 'ada-example'; }, new Request('https://www.neu.rip/me')), null);
  assert.equal(looked, 0);
});
