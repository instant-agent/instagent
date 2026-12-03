import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../../relink-onepager/chat-site/site/bind/bind.js', import.meta.url), 'utf8');
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
class Element {
  hidden = false; disabled = false; textContent = ''; className = ''; value = ''; children = []; listeners = new Map();
  addEventListener(type, callback) { this.listeners.set(type, callback); }
  append(...items) { this.children.push(...items); }
  appendChild(item) { this.children.push(item); return item; }
  replaceChildren(...items) { this.children = items; }
  focus() {}
  fire(type = 'click') { this.listeners.get(type)?.({ preventDefault() {} }); }
}
function fixture({ bound = false, saved = false, eligible = false, pending = null, search = '', respond } = {}) {
  const nodes = new Map(), events = new Map(), timers = new Map(), requests = [], navigations = [];
  const node = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  node('web-enrollment').hidden = true;
  let nextTimer = 1;
  const h = { bound, pending, requests, navigations, node, events, timers };
  const document = {
    hidden: false, getElementById: node, createElement: () => new Element(),
    querySelectorAll: () => node('bindings').children.flatMap(row => row.children.filter(child => child instanceof Element && child.textContent === '解除绑定')),
    addEventListener: (type, callback) => events.set(type, callback),
  };
  const window = {
    location: { search, replace: url => navigations.push(url) }, confirm: () => true,
    addEventListener: (type, callback) => events.set(type, callback),
  };
  const localStorage = { getItem: () => saved ? JSON.stringify({ id: '1234567890abcdef', token: 'a'.repeat(32) }) : null };
  const reply = (data, status = 200) => Response.json(data, { status });
  const fetch = async (url, options) => {
    const path = url.split('/').at(-1); requests.push({ path, options });
    if (respond) { const response = await respond(path, options, h); if (response !== undefined) return response; }
    if (path === 'session') return reply({ ok: true, principal: { handle: h.bound ? 'alice' : null }, pending: h.pending });
    if (path === 'bindings') return reply({ ok: true, bindings: [{ id: 'web:current', label: 'Web 浏览器', current: true }, { id: 'im:other', label: 'IM' }] });
    if (path === 'begin') return reply({ ok: true, code: 'BABCDEFGHJK', expiresAt: Date.now() + 300000 });
    if (path === 'preview') return reply({ ok: true, handle: 'alice', target: { label: 'Web 浏览器' }, expiresAt: Date.now() + 300000 });
    if (path === 'confirm') return reply({ ok: true, handle: 'alice' });
    if (path === 'restore') { h.bound = true; return reply({ ok: true, principal: { handle: 'alice' } }); }
    if (path === 'restore-web' && !options.method) return reply({ ok: true, eligible });
    if (path === 'restore-web') { h.bound = true; return reply({ ok: true, principal: { handle: 'alice' } }); }
    if (path === 'unlink') return reply({ ok: true });
    throw new Error('Unexpected request ' + path);
  };
  vm.runInNewContext(source, {
    document, window, localStorage, fetch, AbortController, URLSearchParams, console,
    setTimeout(callback, ms) { const id = nextTimer++; timers.set(id, { callback, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  h.runTimers = async ms => {
    const jobs = [...timers].filter(([, job]) => job.ms === ms);
    for (const [id, job] of jobs) { timers.delete(id); job.callback(); }
    await flush();
  };
  h.fire = async (id, type = 'click') => { node(id).fire(type); await flush(); };
  h.emit = async (type, payload = {}) => { events.get(type)?.(payload); await flush(); };
  return h;
}

test('opening an already bound page keeps binding management without an automatic redirect', async () => {
  const h = fixture({ bound: true }); await flush();
  assert.equal(h.node('identity').textContent, '已绑定 @alice');
  assert.equal(h.node('old-entry').hidden, false);
  assert.equal(h.node('bindings').children.length, 2);
  await h.runTimers(250); assert.deepEqual(h.navigations, []);
});

test('initial session failure stops loading and only an explicit status retry recovers', async () => {
  for (const bound of [false, true]) {
    let unavailable = true;
    const id = 'a429f615-de1c-4233-8846-2275cb5b59bd';
    const h = fixture({ bound, respond: path => path === 'session' && unavailable
      ? Response.json({ error: 'service_unavailable', request_id: id }, { status: 503 }) : undefined });
    await flush();
    assert.match(h.node('identity').textContent, /无法读取.*请重试/);
    assert.equal(h.node('retry-status').hidden, false);
    assert.equal(h.node('retry-status').disabled, false);
    assert.match(h.node('message').textContent, new RegExp(id));
    await h.runTimers(3000); await h.runTimers(5000);
    assert.equal(h.requests.length, 1, 'failed initialization must not automatically retry');
    unavailable = false;
    await h.fire('retry-status');
    assert.equal(h.node('identity').textContent, bound ? '已绑定 @alice' : '这个浏览器尚未绑定 bot。');
    assert.equal(h.node('retry-status').hidden, bound);
    assert.equal(h.node('message').textContent, '');
    assert.equal(h.requests.some(request => ['begin', 'confirm', 'restore'].includes(request.path)), false);
    assert.deepEqual(h.navigations, []);
  }
});

test('retrying a failed bindings read keeps the known identity and does not recreate the session', async () => {
  let unavailable = true;
  const h = fixture({ bound: true, respond: path => path === 'bindings' && unavailable
    ? Response.json({ error: 'service_unavailable' }, { status: 503 }) : undefined });
  await flush();
  assert.equal(h.node('identity').textContent, '已绑定 @alice');
  assert.equal(h.node('retry-status').hidden, false);
  unavailable = false;
  await h.fire('retry-status');
  assert.equal(h.node('bindings').children.length, 2);
  assert.equal(h.node('retry-status').hidden, true);
  assert.equal(h.requests.filter(request => request.path === 'session' && request.options.method === 'POST').length, 1);
});

test('confirmed binding verifies the current session, locks repeat actions and returns once', async () => {
  const h = fixture({ bound: true, search: '?c=EXAMPLE26&return=https://untrusted.example' }); await flush();
  h.node('code-input').value = 'BABCDEFGHJK'; await h.fire('preview-form', 'submit');
  assert.equal(h.node('approval').hidden, false);
  await h.fire('confirm'); await h.fire('confirm');
  assert.equal(h.requests.filter(request => request.path === 'confirm').length, 1);
  assert.match(h.node('message').textContent, /绑定成功.*正在返回首页/);
  assert.equal(h.node('confirm').disabled, true);
  await h.runTimers(250); await h.runTimers(250);
  assert.deepEqual(h.navigations, ['/?c=EXAMPLE26']);
});

test('new browser polling a successful binding returns home once without a second mutation', async () => {
  const h = fixture(); await flush(); await h.fire('begin');
  h.bound = true;
  await h.runTimers(3000); await h.emit('visibilitychange');
  assert.match(h.node('message').textContent, /正在返回首页/);
  await h.runTimers(250);
  assert.deepEqual(h.navigations, ['/']);
  assert.equal(h.requests.filter(request => request.path === 'begin').length, 1);
  assert.equal(h.requests.some(request => request.path === 'confirm'), false);
});

test('a reloaded pending request resumes polling on visibility even without a locally held challenge', async () => {
  const h = fixture({ pending: { state: 'pending', expiresAt: Date.now() + 300000 } }); await flush();
  h.bound = true;
  await h.emit('visibilitychange'); await h.runTimers(250);
  assert.deepEqual(h.navigations, ['/']);
});

test('failed code regeneration preserves and resumes polling for local and reloaded pending requests', async () => {
  for (const reloaded of [false, true]) {
    for (const network of [false, true]) {
      const h = fixture({
        pending: reloaded ? { state: 'pending', expiresAt: Date.now() + 300000 } : null,
        respond: (path, _options, context) => {
          if (path !== 'begin' || !context.failRegeneration) return;
          if (network) throw new Error('Network interrupted');
          return Response.json({ ok: false, error: 'rate_limited' }, { status: 429 });
        },
      });
      await flush();
      if (!reloaded) await h.fire('begin');
      h.failRegeneration = true;
      await h.fire('begin');
      assert.equal(h.node('message').className, 'error');
      assert.ok([...h.timers.values()].some(timer => timer.ms === 3000), 'existing pending request must keep polling after the write fails');
      if (!reloaded) assert.equal(h.node('binding-code').textContent, 'BABCDEFGHJK');
      h.bound = true;
      await h.runTimers(3000); await h.runTimers(250);
      assert.deepEqual(h.navigations, ['/']);
      assert.equal(h.requests.filter(request => request.path === 'begin').length, reloaded ? 1 : 2, 'resumption must only read session, never replay the failed write');
    }
  }
});

test('a failed write does not resume an expired pending binding', async () => {
  const h = fixture({
    pending: { state: 'pending', expiresAt: Date.now() - 1 },
    respond: path => path === 'begin' ? Response.json({ ok: false, error: 'rate_limited' }, { status: 429 }) : undefined,
  });
  await flush(); await h.fire('begin');
  assert.equal([...h.timers.values()].some(timer => timer.ms === 3000), false);
  await h.runTimers(3000);
  assert.equal(h.requests.filter(request => request.path === 'session').length, 1);
});

test('restoring an original draft verifies the new owner session before returning', async () => {
  const h = fixture({ saved: true }); await flush();
  await h.fire('restore'); await h.fire('restore');
  assert.equal(h.requests.filter(request => request.path === 'restore').length, 1);
  await h.runTimers(250); assert.deepEqual(h.navigations, ['/']);
});

test('first browser verification only appears with server eligibility and keeps the approval form after success', async () => {
  const guest = fixture(); await flush();
  assert.equal(guest.node('web-enrollment').hidden, true);
  assert.equal(guest.node('new-entry').hidden, false);
  await guest.fire('verify-web');
  assert.equal(guest.requests.some(request => request.path === 'restore-web' && request.options.method === 'POST'), false);

  const h = fixture({ eligible: true }); await flush();
  assert.equal(h.node('web-enrollment').hidden, false);
  assert.equal(h.node('restore-section').hidden, true);
  assert.equal(h.node('old-entry').hidden, true);
  await h.fire('verify-web'); await h.fire('verify-web');
  const attempts = h.requests.filter(request => request.path === 'restore-web' && request.options.method === 'POST');
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].options.body, '{}');
  assert.equal(h.node('identity').textContent, '已绑定 @alice');
  assert.equal(h.node('web-enrollment').hidden, true);
  assert.equal(h.node('old-entry').hidden, false);
  assert.match(h.node('message').textContent, /可以在本页为另一个入口确认绑定/);
  await h.runTimers(250);
  assert.deepEqual(h.navigations, []);
});

test('the original browser can recheck eligibility after a build finishes', async () => {
  let ready = false;
  const h = fixture({ respond: (path, options) => path === 'restore-web' && !options.method ? Response.json({ ok: true, eligible: ready }) : undefined });
  await flush();
  assert.equal(h.node('web-enrollment').hidden, true);
  assert.equal(h.node('retry-status').hidden, false);
  ready = true;
  await h.fire('retry-status');
  assert.equal(h.node('web-enrollment').hidden, false);
  assert.equal(h.requests.some(request => request.path === 'restore-web' && request.options.method === 'POST'), false);
});

test('preview, dismissal, expired code and unsuccessful confirmation never navigate', async () => {
  for (const mode of ['dismiss', 'expired', 'failure']) {
    const h = fixture({ bound: true, respond: path => {
      if (path === 'preview' && mode === 'expired') return Response.json({ ok: true, handle: 'alice', target: { label: 'Web' }, expiresAt: Date.now() - 1 });
      if (path === 'confirm' && mode === 'failure') return Response.json({ ok: false, error: 'code_invalid' }, { status: 400 });
    } });
    await flush(); h.node('code-input').value = 'BABCDEFGHJK'; await h.fire('preview-form', 'submit');
    await h.runTimers(250); assert.deepEqual(h.navigations, []);
    if (mode === 'dismiss') await h.fire('dismiss');
    await h.fire('confirm'); await h.runTimers(250);
    assert.deepEqual(h.navigations, []);
    if (mode === 'expired') assert.equal(h.requests.some(request => request.path === 'confirm'), false);
  }
});

test('a failed or mismatched session after confirmation stays on the page with actionable feedback', async () => {
  for (const failRead of [true, false]) {
    let confirmed = false;
    const h = fixture({ bound: true, respond: path => {
      if (path === 'confirm') { confirmed = true; return Response.json({ ok: true, handle: 'alice' }); }
      if (path === 'session' && confirmed) return failRead ? Response.json({ ok: false, error: 'temporarily_unavailable' }, { status: 503 }) : Response.json({ ok: true, principal: { handle: 'other' } });
    } });
    await flush(); h.node('code-input').value = 'BABCDEFGHJK'; await h.fire('preview-form', 'submit'); await h.fire('confirm');
    await h.runTimers(250); assert.deepEqual(h.navigations, []);
    assert.equal(h.node('message').className, 'error');
  }
});

test('polls are single flight and a later mutation invalidates a stale bound response', async () => {
  let release, hold = false;
  const h = fixture({ respond: (path, options) => path === 'session' && !options.method && hold ? new Promise(resolve => { release = resolve; }) : undefined });
  await flush(); await h.fire('begin'); hold = true;
  h.events.get('visibilitychange')(); await flush();
  h.events.get('visibilitychange')(); await flush();
  assert.equal(h.requests.filter(request => request.path === 'session').length, 2);
  hold = false; await h.fire('begin');
  release(Response.json({ ok: true, principal: { handle: 'alice' } })); await flush(); await h.runTimers(250);
  assert.deepEqual(h.navigations, []);
  assert.equal(h.node('identity').textContent, '这个浏览器尚未绑定 bot。');
});

test('request timeout releases busy state, reports feedback and never navigates', async () => {
  const h = fixture({ respond: (path, options) => path === 'begin' ? new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted')))) : undefined });
  await flush(); h.node('begin').fire(); await flush();
  assert.equal(h.node('begin').disabled, true);
  await h.runTimers(10000);
  assert.equal(h.node('begin').disabled, false);
  assert.match(h.node('message').textContent, /请求超时.*不要重复确认/);
  await h.runTimers(250); assert.deepEqual(h.navigations, []);
});

test('pagehide cancels delayed navigation and late requests without changing page feedback', async () => {
  const h = fixture({ saved: true }); await flush(); await h.fire('restore');
  const success = h.node('message').textContent;
  await h.emit('pagehide'); await h.runTimers(250);
  assert.deepEqual(h.navigations, []); assert.equal(h.node('message').textContent, success);

  let release;
  const late = fixture({ respond: path => path === 'session' ? new Promise(resolve => { release = resolve; }) : undefined });
  await flush(); await late.emit('pagehide'); release(Response.json({ ok: true, principal: { handle: 'alice' } })); await flush();
  assert.equal(late.node('identity').textContent, ''); assert.deepEqual(late.navigations, []);
});

const requestId = '123e4567-e89b-42d3-a456-426614174000';
const unsafeDetails = 'private-response https://private.example/path?token=secret-server-token';

test('binding requests show actionable fixed messages for status, parse and network failures and recover on user retry', async () => {
  const cases = [
    { response: () => Response.json({ ok: false, error: 'internal', message: unsafeDetails }, { status: 503 }), message: /服务暂时不可用.*重试/ },
    { response: () => new Response(unsafeDetails, { status: 502 }), message: /服务暂时不可用.*重试/ },
    { response: () => Response.json({ ok: false, error: 'unknown' }, { status: 429 }), message: /操作次数已达上限.*稍后再试/ },
    { response: () => Response.json({ ok: false, error: 'unknown' }, { status: 401 }), message: /凭证.*刷新页面.*重试/ },
    { response: () => Response.json({ ok: false, error: 'unknown' }, { status: 403 }), message: /凭证.*刷新页面.*重试/ },
    { response: () => new Response(unsafeDetails), message: /数据暂时无法读取.*核对绑定状态/ },
    { response: () => Response.json(null), message: /数据暂时无法读取/ },
    { response: () => { throw new Error(unsafeDetails); }, message: /网络连接失败.*检查网络后重试/ },
    { response: () => { throw null; }, message: /网络连接失败/ },
  ];
  for (const item of cases) {
    let failing = true;
    const h = fixture({ respond: path => path === 'begin' && failing ? item.response() : undefined });
    await flush(); await h.fire('begin');
    assert.equal(h.node('message').className, 'error');
    assert.match(h.node('message').textContent, item.message);
    assert.doesNotMatch(h.node('message').textContent, /private-response|private\.example|secret-server-token|SyntaxError|TypeError/);
    assert.equal(h.node('begin').disabled, false);
    assert.equal(h.requests.filter(request => request.path === 'begin').length, 1);
    assert.equal(h.requests.filter(request => request.path === 'session').length, 1, 'error recovery must not automatically create another identity');
    failing = false; await h.fire('begin');
    assert.equal(h.node('message').className, '');
    assert.equal(h.node('message').textContent, '');
    assert.equal(h.node('binding-code').textContent, 'BABCDEFGHJK');
    assert.deepEqual(h.navigations, []);
  }
});

test('binding errors display only valid UUID request IDs from headers or JSON and never raw details', async () => {
  for (const item of [
    { response: () => Response.json({ ok: false, error: 'code_expired', request_id: requestId }, { status: 400 }), expected: requestId },
    { response: () => new Response(unsafeDetails, { status: 503, headers: { 'x-request-id': requestId } }), expected: requestId },
    { response: () => Response.json({ ok: false, error: '__proto__', request_id: requestId }, { status: 503, headers: { 'x-request-id': 'bad-id' } }), expected: requestId },
    { response: () => Response.json({ ok: false, error: 'internal', request_id: unsafeDetails }, { status: 503 }), expected: '' },
    { response: () => Response.json({ ok: false, error: 'internal', request_id: '123e4567-e89b-42d3-1456-426614174000' }, { status: 503 }), expected: '' },
  ]) {
    const h = fixture({ respond: path => path === 'begin' ? item.response() : undefined });
    await flush(); await h.fire('begin');
    assert.equal(h.node('message').textContent.includes('错误编号：'), !!item.expected);
    if (item.expected) assert.ok(h.node('message').textContent.includes(item.expected));
    assert.doesNotMatch(h.node('message').textContent, /private-response|private\.example|secret-server-token/);
  }
});

test('a binding poll clears a recovered transport error without resubmitting any write', async () => {
  let failing = true;
  const h = fixture({ pending: { state: 'pending', expiresAt: Date.now() + 300000 }, respond: (path, options) => path === 'session' && !options.method && failing ? Response.json({ ok: false, error: 'internal', request_id: requestId }, { status: 503 }) : undefined });
  await flush(); await h.runTimers(3000);
  assert.equal(h.node('message').className, 'error');
  assert.ok(h.node('message').textContent.includes(requestId));
  failing = false; await h.runTimers(5000);
  assert.equal(h.node('message').className, '');
  assert.equal(h.node('message').textContent, '');
  assert.equal(h.node('identity').textContent, '这个浏览器尚未绑定 bot。');
  assert.equal(h.requests.filter(request => request.options.method === 'POST').length, 1, 'only the original session bootstrap writes');
  assert.deepEqual(h.navigations, []);
});

test('binding timeout after response headers keeps a valid error ID and permits an explicit retry', async () => {
  let failing = true;
  const h = fixture({ respond: (path, options) => path === 'begin' && failing ? {
    ok: true, status: 200, headers: new Headers({ 'x-request-id': requestId }),
    json: () => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error(unsafeDetails)))),
  } : undefined });
  await flush(); h.node('begin').fire(); await flush();
  await h.runTimers(10000);
  assert.equal(h.node('begin').disabled, false);
  assert.match(h.node('message').textContent, /请求超时.*不要重复确认.*错误编号/);
  assert.ok(h.node('message').textContent.includes(requestId));
  assert.doesNotMatch(h.node('message').textContent, /private-response|secret-server-token/);
  assert.equal(h.requests.filter(request => request.path === 'begin').length, 1);
  failing = false; await h.fire('begin');
  assert.equal(h.node('message').textContent, '');
  assert.equal(h.node('binding-code').textContent, 'BABCDEFGHJK');
});

test('malformed successful binding and session payloads show safe feedback with the response ID and recover on refresh', async () => {
  for (const item of [
    { path: 'bindings', data: { ok: true, bindings: null } },
    { path: 'bindings', data: { ok: true, bindings: [null] } },
    { path: 'bindings', data: { ok: true, bindings: [{ id: 'entry', label: { message: unsafeDetails } }] } },
    { path: 'session', data: { ok: true, principal: null } },
    { path: 'session', data: { ok: true, principal: { handle: { message: unsafeDetails } } } },
  ]) {
    let failing = true;
    const h = fixture({ bound: true, respond: path => path === item.path && failing ? Response.json(item.data, { headers: { 'x-request-id': requestId } }) : undefined });
    await flush();
    assert.equal(h.node('message').className, 'error');
    assert.match(h.node('message').textContent, /数据暂时无法读取.*核对绑定状态/);
    assert.ok(h.node('message').textContent.includes(requestId));
    assert.doesNotMatch(h.node('message').textContent, /private-response|private\.example|secret-server-token|TypeError|forEach|null|undefined/);
    failing = false; await h.emit('pageshow', { persisted: true });
    assert.equal(h.node('message').textContent, '');
    assert.equal(h.node('bindings').children.length, 2);
    assert.equal(h.node('identity').textContent, '已绑定 @alice');
    assert.equal(h.requests.filter(request => request.path === 'session' && request.options.method === 'POST').length, 1);
    assert.deepEqual(h.navigations, []);
  }
});

test('malformed successful preview and begin payloads do not install incomplete actions and allow user retry', async () => {
  for (const item of [
    { path: 'preview', data: { ok: true, handle: 'alice', target: null, expiresAt: Date.now() + 300000 } },
    { path: 'begin', data: { ok: true, code: 'BABCDEFGHJK', expiresAt: 'not-a-deadline' } },
  ]) {
    let failing = true;
    const h = fixture({ bound: item.path === 'preview', respond: path => path === item.path && failing ? Response.json({ ...item.data, request_id: requestId }) : undefined });
    await flush(); h.node('code-input').value = 'BABCDEFGHJK';
    const invoke = () => h.fire(item.path === 'preview' ? 'preview-form' : 'begin', item.path === 'preview' ? 'submit' : 'click');
    await invoke();
    assert.match(h.node('message').textContent, /数据暂时无法读取/);
    assert.ok(h.node('message').textContent.includes(requestId));
    assert.doesNotMatch(h.node('message').textContent, /TypeError|Cannot|undefined|null|private-response/);
    assert.equal(h.node('binding-code').textContent, '');
    assert.equal(h.node('approval-detail').textContent, '');
    assert.equal(h.requests.some(request => request.path === 'confirm'), false);
    failing = false; await invoke();
    assert.equal(h.node('message').className, '');
    assert.equal(h.node('message').textContent, '');
    if (item.path === 'preview') assert.equal(h.node('approval').hidden, false);
    else assert.equal(h.node('binding-code').textContent, 'BABCDEFGHJK');
  }
});

test('unexpected local rendering exceptions never expose their technical messages in perform or poll', async () => {
  const bound = fixture({ bound: true });
  bound.node('bindings').replaceChildren = () => { throw new TypeError(unsafeDetails); };
  await flush();
  assert.match(bound.node('message').textContent, /页面暂时无法完成.*刷新页面后重试/);
  assert.doesNotMatch(bound.node('message').textContent, /private-response|private\.example|secret-server-token|TypeError/);
  bound.node('bindings').replaceChildren = function (...items) { this.children = items; };
  await bound.emit('pageshow', { persisted: true });
  assert.equal(bound.node('message').textContent, '');
  assert.equal(bound.node('bindings').children.length, 2);

  const pending = fixture({ pending: { state: 'pending', expiresAt: Date.now() + 300000 } });
  await flush();
  let failing = true, identityText = pending.node('identity').textContent;
  Object.defineProperty(pending.node('identity'), 'textContent', {
    get() { return identityText; },
    set(value) { if (failing) throw new TypeError(unsafeDetails); identityText = value; },
  });
  await pending.runTimers(3000);
  assert.match(pending.node('message').textContent, /暂时无法读取绑定状态.*稍后重试/);
  assert.doesNotMatch(pending.node('message').textContent, /private-response|private\.example|secret-server-token|TypeError/);
  failing = false; await pending.runTimers(5000);
  assert.equal(pending.node('message').textContent, '');
  assert.equal(pending.node('identity').textContent, '这个浏览器尚未绑定 bot。');
  assert.equal(pending.requests.filter(request => request.options.method === 'POST').length, 1);
});

test('binding error codes matching Object prototype names use the controlled fallback', async () => {
  for (const code of ['constructor', 'toString', '__proto__']) {
    const h = fixture({ respond: path => path === 'begin' ? Response.json({ ok: false, error: code, message: unsafeDetails, request_id: requestId }, { status: 400 }) : undefined });
    await flush(); await h.fire('begin');
    assert.match(h.node('message').textContent, /这次操作未完成.*稍后重试/);
    assert.ok(h.node('message').textContent.includes(requestId));
    assert.doesNotMatch(h.node('message').textContent, /function|native code|private-response|secret-server-token/);
  }
});
