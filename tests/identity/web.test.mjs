import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createIdentityRestorer } from '../../andbot-join/site/join/identity.mjs';
import { handleIdentityRequest, webPrincipal, validIdentityWrite } from '../../relink-relay/live/identity-web.js';

const TOKEN = 'a'.repeat(64), NEW_TOKEN = 'b'.repeat(64);
const PRINCIPAL = { id: 'web:trusted-session', provider: 'web', contact: 'web-s123456789abc', label: '当前浏览器', handle: 'alice', userId: 'user-alice', expiresAt: Date.now() + 3600000 };

function fixture(overrides = {}) {
  const calls = [], proofs = [];
  const stub = { async call(op, input) {
    calls.push({ op, input });
    if (overrides[op]) return overrides[op](input);
    if (op === 'session') return input.token === TOKEN ? { ok: true, principal: PRINCIPAL } : { ok: false, error: 'session_required' };
    if (op === 'createSession') return { ok: true, token: TOKEN, principal: { ...PRINCIPAL, handle: null, userId: null } };
    if (op === 'status') return { ok: true, principal: PRINCIPAL, pending: null };
    if (op === 'begin') return { ok: true, code: 'BABCDEFGHJK', expiresAt: Date.now() + 300000, status: 'pending' };
    if (op === 'preview') return { ok: true, code: input.code, handle: 'alice', target: { provider: 'feishu', label: '飞书私聊' }, expiresAt: Date.now() + 300000 };
    if (op === 'confirm') return { ok: true, handle: 'alice', userId: 'user-alice', status: 'bound' };
    if (op === 'rotateSession') return { ok: true, token: NEW_TOKEN, principal: PRINCIPAL };
    if (op === 'rate' || op === 'unlink') return { ok: true };
    if (op === 'list') return { ok: true, bindings: [{ id: PRINCIPAL.id, label: '当前浏览器', provider: 'web', current: true }] };
    if (op === 'attachWebOwner') return { ok: true, principal: PRINCIPAL };
    if (op === 'onboardingDraft') return { ok: true, draftId: '1234567890abcdef' };
    throw new Error('Unexpected registry operation: ' + op);
  } };
  const env = {
    IDENTITY: { idFromName(name) { assert.equal(name, 'registry-v1'); return name; }, get() { return stub; } },
    JOIN_CLAIM_KEY: 'server-only-claim-key',
    JOIN: { async fetch(req) {
      proofs.push(req);
      if (overrides.proof) return overrides.proof(req);
      return Response.json({ ok: true, handle: 'alice', contact: 'web-ftrusted', proofId: '1234567890abcdef' });
    } },
  };
  return { calls, proofs, env };
}

function request(path, body, headers = {}) {
  return new Request('https://relay.and.bot/identity/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { cookie: `__Host-andbot_session=${TOKEN}`, ...(body === undefined ? {} : { origin: 'https://lab.and.bot', 'content-type': 'application/json', 'x-andbot-request': '1' }), 'cf-connecting-ip': '192.0.2.4', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('unrelated URLs are left to the relay and unknown identity routes fail closed', async () => {
  const { env } = fixture();
  assert.equal(await handleIdentityRequest(new Request('https://relay.and.bot/chat'), env), null);
  const response = await handleIdentityRequest(request('unknown'), env);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('session reads never create credentials and a supplied contact is not authentication', async () => {
  const { env, calls } = fixture();
  const req = request('session', undefined, { cookie: '' });
  const response = await handleIdentityRequest(req, env);
  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
  assert.equal(await webPrincipal(new Request('https://relay.and.bot/chat', { method: 'POST', body: JSON.stringify({ contact: PRINCIPAL.contact }) }), env), null);
  assert.equal(await webPrincipal(request('session', undefined, { cookie: `__Host-andbot_session=${TOKEN}; __Host-andbot_session=${NEW_TOKEN}` }), env), null);
});

test('valid cookie resolves only the stored principal', async () => {
  const { env } = fixture();
  assert.deepEqual(await webPrincipal(request('session'), env), PRINCIPAL);
  assert.equal(await webPrincipal(request('session', undefined, { cookie: `__Host-andbot_session=${NEW_TOKEN}` }), env), null);
});

test('mutation requires exact allowed origin, custom header, and JSON before any registry call', async () => {
  for (const [headers, status] of [
    [{ origin: '' }, 403],
    [{ origin: 'https://evil.and.bot' }, 403],
    [{ origin: 'https://lab.and.bot.evil.example' }, 403],
    [{ 'x-andbot-request': '' }, 403],
    [{ 'content-type': 'text/plain' }, 415],
  ]) {
    const { env, calls } = fixture();
    const response = await handleIdentityRequest(request('begin', {}, headers), env);
    assert.equal(response.status, status);
    assert.equal(calls.length, 0);
  }
  const evil = new Request('https://evil.example/identity/session', { headers: { origin: 'https://evil.example', 'x-andbot-request': '1' } });
  assert.equal(validIdentityWrite(evil), false);
  assert.equal(validIdentityWrite(new Request('http://localhost:8787/identity/session', { headers: { origin: 'http://localhost:8787', 'x-andbot-request': '1' } })), true);
  assert.equal(validIdentityWrite(new Request('http://localhost:8787/identity/session', { headers: { origin: 'http://localhost:3000', 'x-andbot-request': '1' } })), false);
});

test('new session sets a host-only HttpOnly cookie and never returns its bearer token in JSON', async () => {
  const { env, calls } = fixture();
  const response = await handleIdentityRequest(request('session', {}, { cookie: '' }), env);
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, new RegExp(`^__Host-andbot_session=${TOKEN};`));
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=2592000']) assert.ok(cookie.includes(flag));
  assert.doesNotMatch(cookie, /Domain=/i);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal(calls[0].op, 'createSession');
  assert.match(calls[0].input.rateKey, /^[a-f0-9]{64}$/);
  const data = await response.json();
  assert.equal(data.principal.handle, null);
  assert.equal(data.token, undefined);
  assert.doesNotMatch(JSON.stringify(data), new RegExp(TOKEN));
});

test('existing session is reused and current binding status is queried', async () => {
  const { env, calls } = fixture();
  const response = await handleIdentityRequest(request('session', {}), env);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal((await response.json()).principal.handle, 'alice');
  assert.deepEqual(calls.map(x => x.op), ['session', 'status']);
});

test('begin and preview use cookie identity, ignoring client supplied owner and contact', async () => {
  const { env, calls } = fixture();
  const begin = await handleIdentityRequest(request('begin', { identity: { id: 'attacker' }, contact: 'web-victim', handle: 'victim' }), env);
  assert.equal(begin.status, 200);
  assert.deepEqual(calls.find(x => x.op === 'begin').input.identity, PRINCIPAL);
  assert.match(calls.find(x => x.op === 'begin').input.rateKey, /^[a-f0-9]{64}$/);
  const preview = await handleIdentityRequest(request('preview', { code: ' babcdefghjk ', handle: 'victim' }), env);
  assert.equal(preview.status, 200);
  assert.deepEqual(calls.find(x => x.op === 'preview').input, { identity: PRINCIPAL, code: 'BABCDEFGHJK' });
  assert.equal(calls.some(x => x.op === 'confirm'), false);
});

test('confirm remains a distinct action and rotates the authorizer cookie after commit', async () => {
  const { env, calls } = fixture();
  const response = await handleIdentityRequest(request('confirm', { code: 'BABCDEFGHJK' }), env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), new RegExp(NEW_TOKEN));
  assert.deepEqual(calls.map(x => x.op), ['session', 'confirm', 'rotateSession']);
  assert.equal((await response.json()).token, undefined);
  const denied = fixture({ confirm: () => ({ ok: false, error: 'preview_required' }) });
  const fail = await handleIdentityRequest(request('confirm', { code: 'BABCDEFGHJK' }), denied.env);
  assert.equal(fail.status, 400);
  assert.equal(denied.calls.some(x => x.op === 'rotateSession'), false);
});

test('only the shared B plus ten-character binding code format reaches the registry', async () => {
  for (const code of ['BABCDEFGH', 'BABCDEFGHIJ', 'B0123456789', 'BABCDEFGHJKX']) {
    const { env, calls } = fixture();
    const response = await handleIdentityRequest(request('preview', { code }), env);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'bad_code');
    assert.equal(calls.some(x => x.op === 'preview'), false);
  }
});

test('restore throttles before invoking the trusted JOIN proof endpoint and rotates on success', async () => {
  const { env, calls, proofs } = fixture();
  const proof = { draftId: '1234567890abcdef', token: '1'.repeat(32) };
  const response = await handleIdentityRequest(request('restore', { ...proof, handle: 'victim' }), env);
  assert.equal(response.status, 200);
  assert.equal(proofs.length, 1);
  assert.equal(proofs[0].url, 'https://join/join/api/identity-proof');
  assert.equal(proofs[0].headers.get('x-claim-key'), env.JOIN_CLAIM_KEY);
  assert.deepEqual(await proofs[0].json(), proof);
  assert.deepEqual(calls.map(x => x.op), ['session', 'rate', 'attachWebOwner', 'rotateSession']);
  assert.deepEqual(calls.find(x => x.op === 'attachWebOwner').input, { token: TOKEN, handle: 'alice', proofId: proof.draftId });
  assert.match(response.headers.get('set-cookie'), new RegExp(NEW_TOKEN));
});

test('unproven, mismatched, failed, or rate limited restoration never grants bot ownership', async () => {
  const proof = { draftId: '1234567890abcdef', token: '1'.repeat(32) };
  for (const result of [
    { ok: false, handle: 'alice', proofId: proof.draftId },
    { ok: true, handle: 'alice', proofId: 'other-draft' },
    { ok: true, handle: 'not a valid handle', proofId: proof.draftId },
  ]) {
    const { env, calls } = fixture({ proof: () => Response.json(result) });
    const response = await handleIdentityRequest(request('restore', proof), env);
    assert.equal(response.status, 403);
    assert.equal(calls.some(x => x.op === 'attachWebOwner'), false);
  }
  const denied = fixture({ rate: () => ({ ok: false, error: 'rate_limited' }) });
  assert.equal((await handleIdentityRequest(request('restore', proof), denied.env)).status, 429);
  assert.equal(denied.proofs.length, 0);
  const missing = fixture(); delete missing.env.JOIN;
  assert.equal((await handleIdentityRequest(request('restore', proof), missing.env)).status, 503);
  assert.equal(missing.calls.some(x => x.op === 'attachWebOwner'), false);
});

test('a previously exchanged draft proof returns a conflict without rotating or granting a session', async () => {
  const { env, calls } = fixture({ attachWebOwner: () => ({ ok: false, error: 'proof_used' }) });
  const response = await handleIdentityRequest(request('restore', { draftId: '1234567890abcdef', token: '1'.repeat(32) }), env);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { ok: false, error: 'proof_used' });
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(calls.some(x => x.op === 'rotateSession'), false);
});

test('join page stops automatic proof requests after proof_used, including after a reload', async () => {
  const html = await readFile(new URL('../../andbot-join/site/join/index.html', import.meta.url), 'utf8');
  assert.match(html, /href="\/bind\/" id="binding-link"/);
  const values = new Map(), calls = [], indicator = { textContent: '' };
  const draft = { id: '1234567890abcdef', token: '1'.repeat(32) };
  const meta = { build: { state: 'done', handle: 'alice' } };
  function browser() {
    return createIdentityRestorer({
      storage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
      onStatus(message) { indicator.textContent = message; },
      async fetchImpl(url, options) {
        calls.push(url);
        assert.equal(options.credentials, 'same-origin');
        assert.equal(options.headers['x-andbot-request'], '1');
        return url.endsWith('/restore') ? Response.json({ ok: false, error: 'proof_used' }, { status: 409 }) : Response.json({ ok: true });
      },
    });
  }
  const first = browser();
  await first.restore(draft, meta);
  assert.deepEqual(calls, ['/api/identity/session', '/api/identity/restore']);
  assert.match(indicator.textContent, /原网页凭证已使用/);
  await Promise.all([first.restore(draft, meta), first.restore(draft, meta)]);
  await browser().restore(draft, meta);
  assert.equal(calls.length, 2, 'subsequent render and reload must not retry an already consumed proof');
  assert.match(indicator.textContent, /其他已绑定入口/);
});

test('body limits apply even when Content-Length is absent and errors hide internal credentials', async () => {
  const { env, calls } = fixture();
  const response = await handleIdentityRequest(request('begin', { junk: 'x'.repeat(3000) }), env);
  assert.equal(response.status, 413);
  assert.equal(calls.length, 0);
  const broken = fixture({ begin() { throw new Error('database secret ' + TOKEN); } });
  const fail = await handleIdentityRequest(request('begin', {}), broken.env);
  assert.equal(fail.status, 503);
  assert.deepEqual(await fail.json(), { ok: false, error: 'temporarily_unavailable' });
});

test('list and unlink scope requests to the authenticated identity', async () => {
  const { env, calls } = fixture();
  const response = await handleIdentityRequest(request('bindings'), env);
  assert.equal(response.status, 200);
  assert.deepEqual(calls.find(x => x.op === 'list').input, { identity: PRINCIPAL });
  const unlink = await handleIdentityRequest(request('unlink', { id: 'im:target', identity: { handle: 'victim' } }), env);
  assert.equal(unlink.status, 200);
  assert.deepEqual(calls.find(x => x.op === 'unlink').input, { identity: PRINCIPAL, id: 'im:target' });
});

test('owner onboarding selects handle and legacy draft only from authenticated server state', async () => {
  const { env } = fixture();
  const forwarded = [];
  env.JOIN.fetch = async req => {
    forwarded.push(req);
    return Response.json({ ok: true, state: { readOnly: true, meta: { handle: 'alice' }, items: [] } });
  };
  const response = await handleIdentityRequest(request('onboarding?handle=victim&draftId=ffffffffffffffff'), env);
  assert.equal(response.status, 200);
  const target = new URL(forwarded[0].url);
  assert.equal(target.pathname, '/join/api/owner-state');
  assert.equal(target.searchParams.get('handle'), 'alice');
  assert.equal(target.searchParams.get('draftId'), '1234567890abcdef');
  assert.equal(forwarded[0].headers.get('x-claim-key'), 'server-only-claim-key');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await response.text(), /server-only|cookie|token/);
});

test('unbound and anonymous onboarding reads never call the material backend', async () => {
  for (const anonymous of [true, false]) {
    const f = fixture({ session: () => anonymous ? { ok: false, error: 'session_required' } : { ok: true, principal: { ...PRINCIPAL, handle: null } } });
    const response = await handleIdentityRequest(request('onboarding'), f.env);
    assert.equal(response.status, 401);
    assert.equal(f.proofs.length, 0);
  }
});

test('owner content validates the item and withholds results after a mid-request revocation', async () => {
  let sessions = 0;
  const { env } = fixture({ session: () => ++sessions === 1 ? { ok: true, principal: PRINCIPAL } : { ok: false, error: 'session_required' } });
  env.JOIN.fetch = async () => Response.json({ ok: true, iid: 'item1', content: 'private material' });
  assert.equal((await handleIdentityRequest(request('onboarding/content?iid=../secrets'), env)).status, 400);
  sessions = 0;
  const revoked = await handleIdentityRequest(request('onboarding/content?iid=item1'), env);
  assert.equal(revoked.status, 401);
  assert.doesNotMatch(await revoked.text(), /private material/);
});

test('owner content and missing state preserve explicit failure states without granting write credentials', async () => {
  const { env } = fixture();
  env.JOIN.fetch = async req => {
    const url = new URL(req.url);
    if (url.pathname.endsWith('owner-content')) return Response.json({ ok: true, iid: url.searchParams.get('iid'), content: 'Original source text' });
    return Response.json({ ok: false, error: 'owner_state_not_found' }, { status: 404 });
  };
  const content = await handleIdentityRequest(request('onboarding/content?iid=item1'), env);
  assert.deepEqual(await content.json(), { ok: true, iid: 'item1', content: 'Original source text' });
  assert.equal((await handleIdentityRequest(request('onboarding'), env)).status, 404);
});

const reviewResult = () => ({ ok: true, handle: 'alice', draftId: '1234567890abcdef', token: 'c'.repeat(32), until: Date.now() + 60000 });
test('review entry requires an explicit authenticated write and uses only the stored owner', async () => {
  const { env, proofs, calls } = fixture({ proof: () => Response.json(reviewResult()) });
  assert.equal((await handleIdentityRequest(request('review'), env)).status, 405);
  assert.equal((await handleIdentityRequest(request('review', {}, { origin: '' }), env)).status, 403);
  const response = await handleIdentityRequest(request('review?handle=victim&draftId=ffffffffffffffff', { handle: 'victim', draftId: 'ffffffffffffffff' }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, url: '/join/review#1234567890abcdef.' + 'c'.repeat(32) });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(proofs[0].method, 'POST');
  const target = new URL(proofs[0].url);
  assert.equal(target.pathname, '/join/api/owner-review');
  assert.equal(target.searchParams.get('handle'), 'alice');
  assert.equal(target.searchParams.get('draftId'), '1234567890abcdef');
  assert.equal(proofs[0].headers.get('x-claim-key'), env.JOIN_CLAIM_KEY);
  assert.deepEqual(calls.find(call => call.op === 'onboardingDraft').input.identity, PRINCIPAL);
  assert.equal(calls.find(call => call.op === 'rate').input.action, 'review');
});

test('review entry rejects unbound and revoked sessions before exposing a credential', async () => {
  for (const principal of [null, { ...PRINCIPAL, handle: null }]) {
    const f = fixture({ session: () => principal ? { ok: true, principal } : { ok: false, error: 'session_required' } });
    assert.equal((await handleIdentityRequest(request('review', {}), f.env)).status, 401);
    assert.equal(f.proofs.length, 0);
  }
  for (const changed of [null, { ...PRINCIPAL, handle: 'victim' }, { ...PRINCIPAL, userId: 'another-user' }]) {
    let calls = 0;
    const f = fixture({ session: () => ++calls === 1 ? { ok: true, principal: PRINCIPAL } : changed ? { ok: true, principal: changed } : { ok: false, error: 'session_required' }, proof: () => Response.json(reviewResult()) });
    const response = await handleIdentityRequest(request('review', {}), f.env);
    assert.equal(response.status, 401);
    assert.doesNotMatch(await response.text(), /cccccccc|1234567890abcdef/);
  }
});

test('review entry rejects wrong bot, malformed credentials, failures and rate limits', async () => {
  for (const change of [{ handle: 'victim' }, { token: 'bad' }, { draftId: '../bad' }, { until: 1 }, { ok: false }]) {
    const f = fixture({ proof: () => Response.json({ ...reviewResult(), ...change }) });
    const response = await handleIdentityRequest(request('review', {}), f.env);
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /cccccccc|victim/);
  }
  const missing = fixture({ proof: () => Response.json({ ok: false, error: 'owner_state_not_found' }, { status: 404 }) });
  assert.equal((await handleIdentityRequest(request('review', {}), missing.env)).status, 404);
  const limited = fixture({ rate: () => ({ ok: false, error: 'rate_limited' }) });
  assert.equal((await handleIdentityRequest(request('review', {}), limited.env)).status, 429);
  assert.equal(limited.proofs.length, 0);
});

// 11-30, the user: "想设置下我" gave a bare peng.neu.rip/context that opened as a visitor
test('a one-time owner link from the chat binds this browser once, then is spent', async () => {
  const kv = new Map([['ownlink:' + 'c'.repeat(24), JSON.stringify({ h: 'alice', contact: '+15550001' })]]);
  const { calls, env } = fixture({ attachOwnerLink: (i) => (assert.equal(i.handle, 'alice'), { ok: true, principal: PRINCIPAL }) });
  env.RL = { async get(k, t) { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async delete(k) { kv.delete(k); } };
  const first = await handleIdentityRequest(request('ownlink', { code: 'c'.repeat(24) }), env);
  assert.equal(first.status, 200);
  assert.match(first.headers.get('set-cookie') || '', /__Host-andbot_session=b{64}/);
  assert.ok(calls.some((c) => c.op === 'attachOwnerLink' && c.input.linkId === 'c'.repeat(24)));
  assert.ok(calls.findIndex((c) => c.op === 'rate') < calls.findIndex((c) => c.op === 'attachOwnerLink'));
  const again = await handleIdentityRequest(request('ownlink', { code: 'c'.repeat(24) }), env);
  assert.equal(again.status, 403);
  assert.equal((await handleIdentityRequest(request('ownlink', { code: 'nope' }), env)).status, 400);
});
