import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const origin = process.env.JOIN_TEST_ORIGIN;
if (origin && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname)) throw new Error('Local identity tests require a loopback development Worker');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test('local chat homepage and authenticated streaming transport work without external model calls', { skip: !origin, timeout: 10000 }, async () => {
  const page = await fetch(origin + '/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /href="\/join\/"/);
  assert.match(html, /id="q"/);
  assert.match(html, /id="guidance-join"/);
  const guidance = await fetch(origin + '/home-guidance.mjs');
  assert.equal(guidance.status, 200);
  assert.match(guidance.headers.get('content-type'), /javascript/);
  assert.match(await guidance.text(), /createHomeGuidance/);
  assert.equal((await fetch(origin + '/manifest.webmanifest')).status, 200);
  assert.match((await fetch(origin + '/icon-192.png')).headers.get('content-type'), /image\/png/);
  const headers = { origin, 'content-type': 'application/json', 'x-andbot-request': '1' };
  const body = JSON.stringify({ contact: 'web-forged123', text: '测试本地聊天', stream: true });
  assert.equal((await fetch(origin + '/api/chat', { method: 'POST', headers, body })).status, 401);
  const session = await fetch(origin + '/api/identity/session', { method: 'POST', headers, body: '{}' });
  headers.cookie = session.headers.get('set-cookie').split(';')[0];
  const response = await fetch(origin + '/api/chat', { method: 'POST', headers, body });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /ndjson/);
  const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.ok(events.some(event => event.type === 'ack'));
  assert.ok(events.some(event => event.type === 'status'));
  assert.ok(events.some(event => event.type === 'reply' && /未调用真实 AI 模型/.test(event.reply)));
  const reply = events.find(event => event.type === 'reply');
  assert.equal(events.filter(event => event.type === 'part').length, reply.reply.split(/\n{2,}/).length);
  assert.equal((await fetch(origin + '/api/chat', { method: 'POST', headers: { ...headers, origin: 'https://untrusted.example' }, body })).status, 403);
});

test('local preview serves canonical binding UI and executes real draft proof / two-browser binding', { skip: !origin, timeout: 45000 }, async () => {
  for (const [path, file] of [['/bind/', 'index.html'], ['/bind/bind.css', 'bind.css'], ['/bind/bind.js', 'bind.js']]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), await readFile(new URL('../../relink-onepager/chat-site/site/bind/' + file, import.meta.url), 'utf8'));
  }
  const page = await (await fetch(origin + '/join/')).text();
  assert.doesNotMatch(page, /本地联调 ·|模拟手机确认|测试一次断网恢复/);
  const chat = await fetch(origin + '/');
  assert.equal(chat.status, 200);
  assert.match(await chat.text(), /id="q"/);
  async function request(path, { method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(origin + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { response, data: await response.json() };
  }
  function browser() {
    let cookie;
    const invoke = async (path, body, extraHeaders = {}) => {
      const result = await request('/api/identity/' + path, { method: body === undefined ? 'GET' : 'POST', body, headers: { origin, 'x-andbot-request': '1', ...(cookie ? { cookie } : {}), ...extraHeaders } });
      const setCookie = result.response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return result;
    };
    invoke.headers = () => cookie ? { cookie } : {};
    return invoke;
  }
  const owner = browser(), newcomer = browser();
  assert.equal((await owner('session', {})).data.ok, true);
  assert.equal((await newcomer('session', {})).data.ok, true);
  const rejected = await newcomer('begin', {}, { origin: 'https://untrusted.example' });
  assert.equal(rejected.response.status, 403);
  const { data: draft, response: created } = await request('/join/api/draft', { method: 'POST', body: { name: 'Identity preview', lang: 'zh' }, headers: { 'x-operation-id': randomUUID(), 'x-operator-key': 'local-fixture-only' } });
  assert.equal(created.status, 200, JSON.stringify(draft));
  assert.ok(draft.id && draft.token);
  const draftRequest = (suffix = '', body) => request('/join/api/draft/' + draft.id + suffix, { method: body === undefined ? 'GET' : 'POST', body, headers: { 'x-join-token': draft.token, 'x-operation-id': randomUUID() } });
  assert.equal((await draftRequest('/text', { text: 'This material verifies real local identity ownership after creation.' })).response.status, 200);
  async function until(predicate) {
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      const current = (await draftRequest()).data;
      if (predicate(current)) return current;
      await pause(200);
    }
    assert.fail('Timed out waiting for local draft');
  }
  await until(state => state.phase === 'ready');
  const handle = 'identity-' + randomUUID().slice(0, 8);
  const confirmation = await draftRequest('/confirm', { handle });
  assert.equal(confirmation.response.status, 200);
  const claimed = await request('/__local/claim', { method: 'POST', body: { code: confirmation.data.code } });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.data));
  await until(state => state.meta.build?.state === 'done');
  const restored = await owner('restore', { draftId: draft.id, token: draft.token });
  assert.equal(restored.response.status, 200, JSON.stringify(restored.data));
  assert.equal(restored.data.principal.handle, handle);
  const replay = await newcomer('restore', { draftId: draft.id, token: draft.token });
  assert.equal(replay.data.error, 'proof_used');
  const begun = await newcomer('begin', {});
  assert.match(begun.data.code, /^B[A-HJ-NP-Z2-9]{10}$/);
  const premature = await owner('confirm', { code: begun.data.code });
  assert.equal(premature.data.error, 'preview_required');
  assert.equal((await owner('preview', { code: begun.data.code })).data.ok, true);
  assert.equal((await owner('confirm', { code: begun.data.code })).data.ok, true);
  assert.equal((await newcomer('session')).data.principal.handle, handle);
  const bindings = await owner('bindings');
  assert.equal(bindings.data.bindings.length, 2);
  const restoredState = await newcomer('onboarding?handle=unrelated&draftId=ffffffffffffffff');
  assert.equal(restoredState.response.status, 200, JSON.stringify(restoredState.data));
  const state = restoredState.data.state;
  assert.equal(state.readOnly, true);
  assert.equal(state.meta.handle, handle);
  assert.equal(state.phase, 'completed');
  assert.ok(state.items[0].contentAvailable);
  assert.doesNotMatch(JSON.stringify(state), new RegExp(draft.token));
  assert.equal(Object.values(state.allowedActions).some(Boolean), false);
  const content = await newcomer('onboarding/content?iid=' + state.items[0].iid);
  assert.equal(content.response.status, 200);
  assert.match(content.data.content, /verifies real local identity ownership/);
  const unauthorized = await request('/join/api/owner-state?handle=' + handle);
  assert.equal(unauthorized.response.status, 403);
  const review = await newcomer('review', { handle: 'unrelated', draftId: 'ffffffffffffffff' });
  assert.equal(review.response.status, 200, JSON.stringify(review.data));
  assert.match(review.data.url, /^\/join\/review#[a-f0-9]{16}\.[a-f0-9]{32}$/);
  const [reviewDraft, reviewToken] = review.data.url.split('#')[1].split('.');
  assert.equal(reviewDraft, draft.id, 'the server resolves the bound owner despite forged body selectors');
  assert.notEqual(reviewToken, draft.token);
  const reviewPage = await fetch(origin + '/join/review');
  assert.equal(reviewPage.status, 200);
  assert.match(await reviewPage.text(), /review\.mjs/);
  const reviewState = await request('/join/api/draft/' + reviewDraft + '/review', { headers: { 'x-join-token': reviewToken, ...newcomer.headers() } });
  assert.equal(reviewState.response.status, 200);
  assert.equal(reviewState.data.build.handle, handle);
  assert.equal((await request('/join/api/draft/' + reviewDraft, { headers: { 'x-join-token': reviewToken, ...newcomer.headers() } })).response.status, 403, 'review capability never exposes the full original draft');
  const updatedGoals = await request('/join/api/draft/' + reviewDraft + '/aims', { method: 'PUT', body: { aims: [{ k: 'interest', t: '开发者工具' }] }, headers: { 'x-join-token': reviewToken, ...newcomer.headers() } });
  assert.equal(updatedGoals.response.status, 200);
  assert.equal(updatedGoals.data.aims[0].t, '开发者工具');
  assert.equal((await draftRequest()).response.status, 200, 'review access does not revoke the original draft credential');
  assert.equal((await request('/join/api/owner-review?handle=' + handle, { method: 'POST', body: {} })).response.status, 403);
  const newEntry = bindings.data.bindings.find(entry => !entry.current);
  assert.equal((await owner('unlink', { id: newEntry.id })).data.ok, true);
  assert.equal((await newcomer('onboarding')).response.status, 401);
  assert.equal((await newcomer('review', {})).response.status, 401);
  assert.equal((await request('/join/api/draft/' + reviewDraft + '/review', { headers: { 'x-join-token': reviewToken, ...newcomer.headers() } })).response.status, 403, 'a revoked owner session invalidates already-minted review access');
});
