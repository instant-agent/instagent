import test from 'node:test';
import assert from 'node:assert/strict';
import { draftIdentityProof, webEnrollmentProof, exactOwnerKey, handleIdentityProof, persistOwnerBinding, secretMatches, tokenDigest } from '../../andbot-join/identity-proof.js';

const DRAFT_ID = '1234567890abcdef';
const TOKEN = 'a'.repeat(32);
const CLAIM_KEY = 'test-only-claim-key';
const CREATED_AT = Date.parse('2026-10-31T10:00:00.000Z');
const botProvenance = () => ({ handle: 'alice', optIn: 'self-submitted on lab.and.bot/join; confirmed by code at 2026-10-31T10:00:01.000Z' });

async function fixture(overrides = {}) {
  const meta = {
    id: DRAFT_ID, handle: 'alice', status: 'built',
    build: {
      handle: 'alice', state: 'done', contact: '+8613812345678', by: 'code',
      started: CREATED_AT, done: CREATED_AT + 30_000,
      steps: { ingest: 'done', member: 'done', catalog: 'done', style: 'done', cards: 'done', avatar: 'done', owner: 'done' },
    },
  };
  const calls = [];
  const exactOwners = new Map();
  const stored = new Map([['tok', await tokenDigest(TOKEN)], ['meta', meta]]);
  const storage = { async get(keys) { return new Map(keys.map((key) => [key, structuredClone(stored.get(key))])); } };
  const env = {
    CLAIM_KEY, OPS_KEY: 'test-only-ops-key',
    RL: {
      async get(key) { calls.push(['owner', key]); return key.startsWith('owner-exact:') ? exactOwners.get(key) || null : 'alice'; },
      async put(key, value) { calls.push(['put', key, value]); exactOwners.set(key, value); },
    },
    RELAY: { async fetch(request) {
      calls.push(['bot', request.url, request.headers.get('x-relay-key')]);
      return Response.json(botProvenance());
    } },
    DRAFT: {
      idFromName(id) { assert.equal(id, DRAFT_ID); return id; },
      get(id) { assert.equal(id, DRAFT_ID); return { identityProof: (hash) => draftIdentityProof(storage, env, hash) }; },
    },
    ...overrides,
  };
  return { meta, stored, storage, env, calls, exactOwners };
}

function request(body = { draftId: DRAFT_ID, token: TOKEN }, options = {}) {
  return new Request('https://join/join/api/identity-proof', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-claim-key': CLAIM_KEY, ...options.headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...options,
  });
}

test('secret verification works for equal, different and missing secrets', async () => {
  assert.equal(await secretMatches('secret', 'secret'), true);
  assert.equal(await secretMatches('wrong', 'secret'), false);
  assert.equal(await secretMatches('secret-longer', 'secret'), false);
  assert.equal(await secretMatches('secret', ''), false);
  assert.equal(await secretMatches(null, 'secret'), false);
});

test('exact contact keys preserve all phone digits and normalize only formatting', () => {
  assert.equal(exactOwnerKey(' +86 (138) 1234-5678 '), 'owner-exact:+8613812345678');
  assert.equal(exactOwnerKey('8613812345678'), 'owner-exact:+8613812345678');
  assert.equal(exactOwnerKey('+113812345678'), 'owner-exact:+113812345678');
  assert.equal(exactOwnerKey(' Alice@Example.COM '), 'owner-exact:alice@example.com');
  assert.equal(exactOwnerKey('web-f1234567890'), 'owner-exact:web-f1234567890');
  assert.equal(exactOwnerKey('123'), null);
  assert.equal(exactOwnerKey('untrusted-contact'), null);
});

test('Web Chat enrollment requires the fresh marker, exact contact, and original completed build', async () => {
  const f = await fixture();
  const contact = 'web-s123456789abc';
  Object.assign(f.meta, { contact, channel: 'web' });
  Object.assign(f.meta.build, { contact, channel: 'web', by: 'im', id: 'original' });
  f.env.RELAY.fetch = async () => Response.json({ handle: 'alice', operationId: 'original', optIn: 'self-submitted in chat (web); built at the person\'s own request from that chat at 2026-10-31T10:00:01.000Z' });
  assert.equal((await webEnrollmentProof(f.storage, f.env, contact)).error, 'invalid_web_enrollment', 'legacy ownership does not enroll');
  f.stored.set('webEnrollmentContact', contact);
  assert.equal((await webEnrollmentProof(f.storage, f.env, 'web-sabcdef123456')).error, 'invalid_web_enrollment');
  assert.equal((await webEnrollmentProof(f.storage, f.env, contact)).error, 'owner_mismatch', 'compatibility indexes do not suffice');
  f.exactOwners.set(exactOwnerKey(contact), 'alice');
  f.meta.role = { handle: 'alice' };
  assert.equal((await webEnrollmentProof(f.storage, f.env, contact)).error, 'invalid_web_enrollment', 'a prebuilt account still needs its normal proof');
  delete f.meta.role;
  f.meta.build.steps.owner = 'running';
  assert.equal((await webEnrollmentProof(f.storage, f.env, contact)).error, 'bot_not_ready');
  f.meta.build.steps.owner = 'done';
  assert.deepEqual(await webEnrollmentProof(f.storage, f.env, contact), { ok: true, handle: 'alice', contact, proofId: DRAFT_ID });
  f.meta.build.steps.member = 'skipped';
  assert.equal((await webEnrollmentProof(f.storage, f.env, contact)).error, 'bot_not_ready');
  f.env.INTERCONTEXT_NETWORK = 'off';
  assert.deepEqual(await webEnrollmentProof(f.storage, f.env, contact), { ok: true, handle: 'alice', contact, proofId: DRAFT_ID });
  delete f.meta.build.id;
  assert.equal((await webEnrollmentProof(f.storage, f.env, contact)).error, 'bot_not_ready');
});

test('owner build step persists exact contact and the original compatibility key', async () => {
  for (const [contact, kind, exactKey, legacyKey] of [
    ['+86 (138) 1234-5678', 'phone', 'owner-exact:+8613812345678', 'owner:13812345678'],
    ['Alice@Example.COM', 'email', 'owner-exact:alice@example.com', 'owner:alice@example.com'],
    ['web-f1234567890', 'web', 'owner-exact:web-f1234567890', 'owner:web-f1234567890'],
  ]) {
    const values = new Map();
    const kv = { async get(key) { return values.get(key) || null; }, async put(key, value) { values.set(key, value); } };
    assert.equal(await persistOwnerBinding(kv, contact, 'alice'), kind);
    // a chat build is also where its owner is reached from the build on (ownerc, 11-11); a phone or email is not a chat
    assert.deepEqual(values, new Map([[exactKey, 'alice'], [legacyKey, 'alice'], ...kind === 'web' ? [['ownerc:alice', contact]] : []]));
  }
});

test('phone tail collisions retain two independent exact owner records', async () => {
  const values = new Map();
  const kv = { async get(key) { return values.get(key) || null; }, async put(key, value) { values.set(key, value); } };
  await persistOwnerBinding(kv, '+8613812345678', 'alice');
  await persistOwnerBinding(kv, '+113812345678', 'bob');
  assert.equal(values.get('owner:13812345678'), 'bob');
  assert.equal(values.get('owner-exact:+8613812345678'), 'alice');
  assert.equal(values.get('owner-exact:+113812345678'), 'bob');
});

test('conflicting exact ownership cannot be overwritten by another build', async () => {
  const values = new Map([['owner-exact:+8613812345678', 'bob']]);
  const kv = { async get(key) { return values.get(key) || null; }, async put(key, value) { values.set(key, value); } };
  await assert.rejects(persistOwnerBinding(kv, '+8613812345678', 'alice'), /owner_conflict/);
  assert.deepEqual(values, new Map([['owner-exact:+8613812345678', 'bob']]));
  assert.equal(await persistOwnerBinding(kv, '', 'alice'), null);
});

test('completed draft checks exact owner and the actual bot before producing proof', async () => {
  const f = await fixture();
  const proof = await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN));
  assert.deepEqual(proof, { ok: true, handle: 'alice', contact: '+8613812345678', proofId: DRAFT_ID });
  assert.deepEqual(f.calls, [
    ['owner', 'owner-exact:+8613812345678'],
    ['owner', 'owner:13812345678'],
    ['bot', 'https://relay/admin/agent/alice/build-provenance', 'test-only-ops-key'],
    ['owner', 'owner-exact:+8613812345678'],
    ['put', 'owner-exact:+8613812345678', 'alice'],
  ]);
});

test('wrong or missing draft token cannot read bot or owner details', async () => {
  const f = await fixture();
  for (const hash of [await tokenDigest('b'.repeat(32)), '', undefined]) {
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, hash), { ok: false, error: 'invalid_draft_credential' });
  }
  assert.deepEqual(f.calls, []);
});

test('missing draft or incomplete build fails closed', async () => {
  for (const mutate of [
    (meta) => { delete meta.build; },
    (meta) => { meta.status = 'building'; },
    (meta) => { meta.build.state = 'running'; },
    (meta) => { meta.build.state = 'failed'; },
    (meta) => { meta.handle = 'other'; },
  ]) {
    const f = await fixture(); mutate(f.meta);
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'bot_not_ready' });
    assert.deepEqual(f.calls, []);
  }
  const f = await fixture(); f.stored.delete('meta');
  assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'bot_not_ready' });
});

test('top-level done cannot hide failed ingest, membership or owner steps', async () => {
  for (const step of ['ingest', 'member', 'owner']) {
    const f = await fixture(); f.meta.build.steps[step] = 'error';
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'bot_not_ready' });
    assert.deepEqual(f.calls, []);
  }
});

test('optional presentation failures do not invalidate an established bot and owner', async () => {
  const f = await fixture(); f.meta.build.steps.cards = 'error';
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).ok, true);
});

test('completed warnings allow a proof only with all ownership steps and final status intact', async () => {
  const f = await fixture();
  f.meta.build.state = 'warnings'; f.meta.build.steps.avatar = 'error';
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).ok, true);
  for (const step of ['ingest', 'member', 'owner']) {
    const broken = await fixture();
    broken.meta.build.state = 'warnings'; broken.meta.build.steps[step] = 'error';
    assert.equal((await draftIdentityProof(broken.storage, broken.env, await tokenDigest(TOKEN))).error, 'bot_not_ready');
  }
  f.meta.status = 'building';
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).error, 'bot_not_ready');
});

test('unowned operator builds and invalid contacts cannot bootstrap ownership', async () => {
  for (const contact of ['', 'not-an-account', '123', '+12' + '3'.repeat(30)]) {
    const f = await fixture(); f.meta.build.contact = contact; f.meta.build.by = 'operator';
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'owner_unverified' });
    assert.deepEqual(f.calls, []);
  }
});

test('exact web contact owner is supported without using digits inside its ID', async () => {
  const f = await fixture(); f.meta.build.contact = 'web-f1234567890';
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).ok, true);
  assert.deepEqual(f.calls[0], ['owner', 'owner-exact:web-f1234567890']);
});

test('missing or different current owner rejects otherwise completed draft', async () => {
  for (const owner of [null, 'bob']) {
    const f = await fixture({ RL: { async get() { return owner; } } });
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'owner_mismatch' });
    assert.equal(f.calls.some(([kind]) => kind === 'bot'), false);
  }
});

test('exact ownership remains valid when a different full number overwrote the legacy tail index', async () => {
  const values = new Map([['owner-exact:+8613812345678', 'alice'], ['owner:13812345678', 'bob']]);
  const f = await fixture({ RL: {
    async get(key) { return values.get(key) || null; },
    async put() { assert.fail('existing exact owner must not be rewritten'); },
  } });
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).ok, true);
});

test('matching legacy tail alone cannot override a conflicting full contact owner', async () => {
  const values = new Map([['owner-exact:+8613812345678', 'bob'], ['owner:13812345678', 'alice']]);
  const f = await fixture({ RL: {
    async get(key) { return values.get(key) || null; },
    async put() { assert.fail('conflicting exact ownership must not be rewritten'); },
  } });
  assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'owner_mismatch' });
  assert.deepEqual(f.calls, []);
});

test('failed bot provenance never backfills an exact owner from a legacy tail key', async () => {
  const f = await fixture({ RELAY: { async fetch() { return Response.json({ handle: 'alice', optIn: 'not a build' }); } } });
  assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'bot_unavailable' });
  assert.equal(f.exactOwners.size, 0);
  assert.equal(f.calls.some(([kind]) => kind === 'put'), false);
});

test('deleted bot, unavailable older Relay and malformed provenance fail closed', async () => {
  for (const [response, error] of [
    [Response.json({ error: 'build_provenance_missing' }, { status: 404 }), 'bot_unavailable'],
    [new Response('not found', { status: 404 }), 'proof_unavailable'],
    [Response.json({}, { status: 503 }), 'proof_unavailable'],
    [Response.json({}), 'proof_unavailable'],
    [Response.json({ ...botProvenance(), handle: 'bob' }), 'proof_unavailable'],
  ]) {
    const f = await fixture({ RELAY: { async fetch() { return response; } } });
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error });
  }
});

test('a completed source with a different operation cannot prove the same handle in the same time window', async () => {
  const f = await fixture();
  f.env.RELAY.fetch = async () => Response.json({ ...botProvenance(), operationId: 'original' });
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).error, 'bot_unavailable');
  for (const operationId of [0, '', null]) {
    f.env.RELAY.fetch = async () => Response.json({ ...botProvenance(), operationId });
    assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).error, 'proof_unavailable');
  }
  f.meta.build.id = 'original';
  for (const operationId of ['different', undefined, 'original']) {
    f.env.RELAY.fetch = async () => Response.json({ ...botProvenance(), operationId });
    assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).ok, operationId === 'original');
  }
});

test('old draft and stale owner key cannot claim a recreated handle', async () => {
  for (const opt_in of [
    'self-submitted on lab.and.bot/join; confirmed by code at 2026-10-31T11:00:00.000Z',
    'self-submitted on lab.and.bot/join; confirmed by code at 2026-10-30T10:00:00.000Z',
    'self-submitted in chat; built at the person\'s own request from that chat at 2026-10-31T10:00:01.000Z',
    'manually imported',
  ]) {
    const f = await fixture({ RELAY: { async fetch() { return Response.json({ ...botProvenance(), optIn: opt_in }); } } });
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'bot_unavailable' });
  }
});

test('IM build proof uses its exact channel and creation interval', async () => {
  const optIn = 'self-submitted in chat (feishu); built at the person\'s own request from that chat at 2026-10-31T10:00:01.000Z';
  const f = await fixture({ RELAY: { async fetch() { return Response.json({ ...botProvenance(), optIn }); } } });
  f.meta.build.by = 'im'; f.meta.build.channel = 'feishu'; f.meta.build.contact = 'web-f1234567890';
  assert.equal((await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN))).ok, true);
});

test('missing internal bindings or bot API credential cannot produce proof', async () => {
  for (const key of ['RL', 'RELAY', 'OPS_KEY']) {
    const f = await fixture({ [key]: undefined });
    assert.deepEqual(await draftIdentityProof(f.storage, f.env, await tokenDigest(TOKEN)), { ok: false, error: 'proof_unavailable' });
  }
});

test('internal HTTP endpoint returns only the validated proof with no caching', async () => {
  const f = await fixture();
  const response = await handleIdentityProof(request(), f.env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true, handle: 'alice', contact: '+8613812345678', proofId: DRAFT_ID });
});

test('internal HTTP endpoint requires configured secret and matching authentication', async () => {
  for (const [secret, supplied] of [[undefined, CLAIM_KEY], ['', CLAIM_KEY], [CLAIM_KEY, 'wrong'], [CLAIM_KEY, null]]) {
    const f = await fixture({ CLAIM_KEY: secret });
    const req = request();
    if (supplied === null) req.headers.delete('x-claim-key'); else req.headers.set('x-claim-key', supplied);
    const response = await handleIdentityProof(req, f.env);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { ok: false, error: 'forbidden' });
    assert.deepEqual(f.calls, []);
  }
});

test('internal HTTP endpoint validates method, JSON, field formats and actual body size', async () => {
  const f = await fixture();
  assert.equal((await handleIdentityProof(new Request('https://join/join/api/identity-proof'), f.env)).status, 405);
  for (const body of [null, [], {}, { draftId: '../alice', token: TOKEN }, { draftId: 1234567890123456, token: TOKEN }, { draftId: DRAFT_ID, token: 'wrong' }, '{bad', ' '.repeat(1025)]) {
    assert.equal((await handleIdentityProof(request(body), f.env)).status, 400);
  }
  const noType = request(); noType.headers.delete('content-type');
  assert.equal((await handleIdentityProof(noType, f.env)).status, 400);
  const oversized = request(); oversized.headers.set('content-length', '1025');
  assert.equal((await handleIdentityProof(oversized, f.env)).status, 400);
  assert.deepEqual(f.calls, []);
});

test('chunked body size is bounded even when content-length is absent', async () => {
  const f = await fixture();
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(new TextEncoder().encode('{"extra":"' + 'x'.repeat(600)));
    controller.enqueue(new TextEncoder().encode('x'.repeat(600) + '"}'));
    controller.close();
  } });
  const req = new Request('https://join/join/api/identity-proof', {
    method: 'POST', body: stream, duplex: 'half',
    headers: { 'content-type': 'application/json', 'x-claim-key': CLAIM_KEY },
  });
  assert.equal((await handleIdentityProof(req, f.env)).status, 400);
  assert.deepEqual(f.calls, []);
});

test('malformed proof and internal failures do not leak credentials or raw errors', async () => {
  const f = await fixture();
  f.env.DRAFT.get = () => ({ async identityProof() { return { ok: true, handle: 'alice', proofId: 'other', contact: '+8613812345678' }; } });
  assert.equal((await handleIdentityProof(request(), f.env)).status, 503);
  f.env.DRAFT.get = () => ({ async identityProof() { throw new Error(`secret ${CLAIM_KEY} ${TOKEN}`); } });
  const response = await handleIdentityProof(request(), f.env);
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.doesNotMatch(text, new RegExp(`${CLAIM_KEY}|${TOKEN}`));
  assert.deepEqual(JSON.parse(text), { ok: false, error: 'proof_unavailable' });
});
