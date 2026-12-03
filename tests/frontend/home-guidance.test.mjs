import test from 'node:test';
import assert from 'node:assert/strict';
import { createHomeGuidance, mountHomeGuidance } from '../../relink-onepager/chat-site/site/home-guidance.mjs';

const draft = { id: '1234567890abcdef', token: 'a'.repeat(32) };
const unbound = () => Response.json({ error: 'session_required' }, { status: 401 });
function setup({ saved, reply = () => unbound(), timeout } = {}) {
  const calls = [], views = [], values = new Map(saved ? [['andbot-join', JSON.stringify(saved)]] : []);
  const guide = createHomeGuidance({
    fetchImpl: async (url, options) => { calls.push({ url, options }); return reply(url, options); },
    storage: { getItem: key => values.get(key) || null }, onChange: view => views.push(view), timeout,
  });
  return { guide, calls, views, values };
}

test('new browser gets guidance only after a read-only identity check', async () => {
  const h = setup(); await h.guide.refresh();
  assert.deepEqual(h.views.map(view => view.state), ['loading', 'new']);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].url, '/api/identity/session');
  assert.equal(h.calls[0].options.credentials, 'same-origin');
  assert.equal(h.calls[0].options.method, undefined);
});

test('bound browser keeps chat and never inspects an unrelated stored draft', async () => {
  const h = setup({ saved: draft, reply: () => Response.json({ ok: true, principal: { handle: 'alice' } }) });
  await h.guide.refresh();
  assert.equal(h.views.at(-1).state, 'existing'); assert.equal(h.calls.length, 1);
  assert.deepEqual(JSON.parse(h.values.get('andbot-join')), draft);
});

test('entered and completed drafts retain chat; an empty draft gets the two entry actions', async () => {
  for (const state of [
    { meta: { name: '' }, items: [{ status: 'done' }], expected: 'existing' },
    { meta: { name: '' }, items: [], phase: 'completed', expected: 'existing' },
    { meta: { name: '', build: { state: 'warnings' } }, items: [], expected: 'existing' },
    { meta: { name: 'Alice' }, items: [], expected: 'existing' },
    { meta: { name: '' }, items: [], expected: 'new' },
  ]) {
    const h = setup({ saved: draft, reply: url => url.endsWith('/session') ? unbound() : Response.json(state) });
    await h.guide.refresh(); assert.equal(h.views.at(-1).state, state.expected);
    assert.equal(h.calls[1].options.headers['x-join-token'], draft.token);
    assert.equal(h.calls.some(call => call.options.method === 'POST'), false);
  }
});

test('uncertain identity or unreadable draft never misclassifies the user as new', async () => {
  for (const draftFailure of [false, true]) {
    const h = setup({ saved: draft, reply: url => draftFailure && url.endsWith('/session') ? unbound() : Response.json({ error: 'unavailable' }, { status: draftFailure ? 403 : 503 }) });
    await h.guide.refresh(); assert.equal(h.views.at(-1).state, 'error');
    assert.deepEqual(JSON.parse(h.values.get('andbot-join')), draft);
  }
});

test('refreshes serialize requests and discard a stale new-user result after binding changes', async () => {
  let release, requests = 0, active = 0, peak = 0;
  const h = setup({ reply: async () => {
    peak = Math.max(peak, ++active);
    const result = ++requests === 1 ? await new Promise(resolve => { release = resolve; }) : Response.json({ ok: true, principal: { handle: 'alice' } });
    active--; return result;
  } });
  const first = h.guide.refresh(); await Promise.resolve();
  h.guide.refresh(); h.guide.refresh();
  release(unbound()); await first;
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(peak, 1); assert.equal(requests, 2);
  assert.equal(h.views.some(view => view.state === 'new'), false);
  assert.equal(h.views.at(-1).state, 'existing');
});

test('timeouts report a recoverable error and a subsequent retry succeeds', async () => {
  let fail = true;
  const h = setup({ timeout: 5, reply: (_url, options) => fail ? new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('timeout')))) : unbound() });
  await h.guide.refresh(); assert.equal(h.views.at(-1).state, 'error');
  fail = false; await h.guide.refresh(); assert.equal(h.views.at(-1).state, 'new');
});

test('disposed guidance never updates the page after a late response', async () => {
  let release;
  const h = setup({ reply: () => new Promise(resolve => { release = resolve; }) });
  const pending = h.guide.refresh(); await Promise.resolve();
  h.guide.destroy(); release(unbound()); await pending;
  assert.deepEqual(h.views.map(view => view.state), ['loading']);
});

test('mounted guidance preserves event context and refreshes a cached homepage after binding', async () => {
  const nodes = new Map(), listeners = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { hidden: false, textContent: '', attributes: {}, setAttribute(key, value) { this.attributes[key] = value; }, addEventListener() {} });
    return nodes.get(id);
  };
  let bound = false;
  const win = { location: { search: '?c=EXAMPLE26' }, localStorage: { getItem: () => null }, fetch: async () => bound ? Response.json({ ok: true, principal: { handle: 'alice' } }) : unbound(), addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener() {} };
  const guide = mountHomeGuidance({ document: { getElementById: node, hidden: false, addEventListener() {}, removeEventListener() {} }, window: win, navigator: { language: 'zh-CN' } });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(node('home-guidance').hidden, false);
  assert.equal(node('guidance-new').hidden, false);
  assert.equal(node('guidance-join').href, '/join/?c=EXAMPLE26');
  assert.equal(node('guidance-bind').href, '/bind/?c=EXAMPLE26');
  assert.equal(node('review-profile-link').href, '/join/review?c=EXAMPLE26');
  assert.equal(node('guidance-bind').textContent, '绑定已有 bot');
  assert.equal(nodes.has('q'), false); assert.equal(nodes.has('send'), false);
  bound = true;
  listeners.get('pagehide')({ persisted: true });
  listeners.get('pageshow')({ persisted: true });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(node('home-guidance').hidden, true);
  assert.equal(nodes.has('q'), false); assert.equal(nodes.has('send'), false);
  guide.destroy();
});

const requestId = '123e4567-e89b-42d3-a456-426614174000';
const unsafeDetails = 'private-response https://private.example/path?token=secret-server-token';

test('guidance classifies transport, response and authorization failures without exposing server details', async () => {
  const cases = [
    { kind: 'service', reply: () => Response.json({ error: 'internal', message: unsafeDetails, stack: unsafeDetails }, { status: 503 }) },
    { kind: 'service', reply: () => new Response(unsafeDetails, { status: 502 }) },
    { kind: 'rate_limited', reply: () => Response.json({ error: 'unknown' }, { status: 429 }) },
    { kind: 'authorization', reply: () => Response.json({ error: 'revoked' }, { status: 401 }) },
    { kind: 'authorization', reply: () => Response.json({ error: 'forbidden' }, { status: 403 }) },
    { kind: 'invalid_response', reply: () => new Response(unsafeDetails) },
    { kind: 'invalid_response', reply: () => Response.json(null) },
    { kind: 'network', reply: () => { throw new Error(unsafeDetails); } },
  ];
  for (const item of cases) {
    let fail = true;
    const h = setup({ reply: (...args) => fail ? item.reply(...args) : unbound() });
    await h.guide.refresh();
    assert.equal(h.views.at(-1).state, 'error');
    assert.equal(h.views.at(-1).error_kind, item.kind);
    assert.doesNotMatch(JSON.stringify(h.views), /private-response|private\.example|secret-server-token/);
    fail = false; await h.guide.refresh();
    assert.equal(h.views.at(-1).state, 'new');
    assert.equal(h.views.at(-1).error_kind, undefined);
    assert.equal(h.calls.some(call => call.options.method === 'POST'), false);
    h.guide.destroy();
  }
});

test('guidance retains only valid UUID error IDs and uses the header when JSON cannot be read', async () => {
  for (const item of [
    { response: () => Response.json({ error: 'internal', request_id: requestId }, { status: 503 }), expected: requestId },
    { response: () => new Response(unsafeDetails, { status: 503, headers: { 'x-request-id': requestId } }), expected: requestId },
    { response: () => Response.json({ error: 'internal', request_id: requestId }, { status: 503, headers: { 'x-request-id': 'bad-id' } }), expected: requestId },
    { response: () => Response.json({ error: 'internal', request_id: unsafeDetails }, { status: 503 }), expected: '' },
    { response: () => Response.json({ error: 'internal', request_id: '123e4567-e89b-42d3-1456-426614174000' }, { status: 503 }), expected: '' },
  ]) {
    const h = setup({ reply: item.response }); await h.guide.refresh();
    assert.equal(h.views.at(-1).request_id, item.expected);
    assert.doesNotMatch(JSON.stringify(h.views), /private-response|private\.example|secret-server-token/);
    h.guide.destroy();
  }
});

test('guidance draft authorization and malformed local credentials stay recoverable and read-only', async () => {
  const h = setup({ saved: draft, reply: url => url.endsWith('/session') ? unbound() : Response.json({ error: 'forbidden', request_id: requestId }, { status: 403 }) });
  await h.guide.refresh();
  assert.equal(h.views.at(-1).error_kind, 'authorization');
  assert.equal(h.views.at(-1).request_id, requestId);
  h.values.set('andbot-join', '{invalid private-response');
  await h.guide.refresh();
  assert.equal(h.views.at(-1).error_kind, 'draft_unavailable');
  assert.doesNotMatch(JSON.stringify(h.views), /private-response/);
  assert.equal(h.calls.some(call => call.options.method === 'POST'), false);
  assert.equal(h.values.get('andbot-join'), '{invalid private-response');
});

test('mounted guidance shows actionable localized feedback and error ID, then clears it on retry', async () => {
  for (const language of ['zh-CN', 'en-US']) {
    const nodes = new Map();
    const node = id => {
      if (!nodes.has(id)) nodes.set(id, { hidden: false, textContent: '', attributes: {}, listeners: new Map(), setAttribute(key, value) { this.attributes[key] = value; }, addEventListener(name, callback) { this.listeners.set(name, callback); } });
      return nodes.get(id);
    };
    let failing = true;
    const win = { location: { search: '' }, localStorage: { getItem: () => null }, fetch: async () => failing ? Response.json({ error: 'internal', message: unsafeDetails }, { status: 503, headers: { 'x-request-id': requestId } }) : unbound(), addEventListener() {}, removeEventListener() {} };
    const guide = mountHomeGuidance({ document: { getElementById: node, hidden: false, addEventListener() {}, removeEventListener() {} }, window: win, navigator: { language } });
    for (let i = 0; i < 60; i++) await Promise.resolve();
    assert.equal(node('guidance-retry').hidden, false);
    assert.match(node('guidance-status').textContent, language === 'zh-CN' ? /服务暂时不可用.*重新检查.*错误编号/ : /temporarily unavailable.*Check again.*Error ID/);
    assert.ok(node('guidance-status').textContent.includes(requestId));
    assert.doesNotMatch(node('guidance-status').textContent, /private-response|private\.example|secret-server-token/);
    failing = false; await node('guidance-retry').listeners.get('click')();
    assert.equal(node('guidance-status').textContent, '');
    assert.equal(node('guidance-retry').hidden, true);
    assert.equal(node('guidance-new').hidden, false);
    guide.destroy();
  }
});

test('guidance timeout while reading JSON keeps the response error ID and a later retry clears it', async () => {
  let failing = true;
  const h = setup({ timeout: 5, reply: (_url, options) => failing ? {
    ok: true, status: 200, headers: new Headers({ 'x-request-id': requestId }),
    json: () => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error(unsafeDetails)))),
  } : unbound() });
  await h.guide.refresh();
  assert.equal(h.views.at(-1).state, 'error');
  assert.equal(h.views.at(-1).error_kind, 'timeout');
  assert.equal(h.views.at(-1).request_id, requestId);
  assert.doesNotMatch(JSON.stringify(h.views), /private-response|secret-server-token/);
  failing = false; await h.guide.refresh();
  assert.equal(h.views.at(-1).state, 'new');
  assert.equal(h.views.at(-1).request_id, undefined);
  h.guide.destroy();
});
