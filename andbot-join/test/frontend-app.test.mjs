import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createJoinApp, filterFiles } from '../site/join/app.mjs';

class Element {
  constructor(id = '') { this.id = id; this.value = ''; this.children = []; this.listeners = {}; this.attributes = {}; this.hidden = false; this.disabled = false; this.files = []; this.classList = { add() {}, remove() {}, toggle() {} }; this.webkitdirectory = true; }
  append(...children) { this.children.push(...children); }
  get firstElementChild() { return this.children[0] || null; }
  insertBefore(child, reference) {
    this.children = this.children.filter(value => value !== child);
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
    return child;
  }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  focus() {} scrollIntoView() {} setSelectionRange() {} click() { for (const listener of this.listeners.click || []) listener({ target: this }); }
}
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
const readState = (status = 'done', meta = {}) => ({ meta: { name: 'Ming', ...meta }, items: [{ iid: 'a', kind: 'text', title: 'Example', status, chars: 20 }], sum: { chars: 20 }, revision: 1 });
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
function setup({ saved = true, draftId = '0123456789abcdef', state = readState(), respond, identityRespond, sessionStorage } = {}) {
  const nodes = new Map(); const el = id => { if (!nodes.has(id)) nodes.set(id, new Element(id)); return nodes.get(id); };
  const data = new Map(); if (saved) data.set('andbot-join', JSON.stringify({ id: draftId, token: 'local' }));
  el('join-content').append(el('entry'), el('confirm')); el('entry').open = true;
  el('h1').textContent = '把你放进 and.bot'; el('lede').textContent = '介绍与材料录入说明';
  const storage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const events = {}, requests = [], document = { getElementById: el, createElement: () => new Element(), documentElement: {}, addEventListener(type, listener) { events[type] = listener; }, hidden: false };
  const navigations = [];
  const window = { localStorage: storage, sessionStorage, crypto: { randomUUID }, location: { search: '', replace: url => navigations.push(url) }, addEventListener(type, listener) { events[type] = listener; } };
  let current = state;
  const context = { el, requests, document, window, storage, data, events, navigations, set state(next) { current = next; }, get state() { return current; } };
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options });
    if (url === '/api/identity/onboarding') return identityRespond ? identityRespond(url, options, context) : response({ error: 'owner_required' }, 401);
    if (respond) { const result = await respond(url, options, context); if (result !== undefined) return result; }
    if (url.includes('/api/optin')) return response({ phone: '+12025550123', body: 'local confirmation' });
    if (url.includes('/operation/')) return response({ error: 'not_found' }, 404);
    if (url === '/join/api/draft' && options.method === 'POST') return response({ id: '0123456789abcdef', token: 'local' });
    if (options.method) return response({ state: current });
    return response(current);
  };
  const app = createJoinApp({ document, window, navigator: { languages: ['zh-CN'], userAgent: 'test' }, storage, fetchImpl });
  return Object.assign(context, { app });
}

test('backend waiting renders safely, keeps Next disabled, and exposes cancellation', async t => {
  const h = setup({ state: readState('waiting') }); t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.el('next-btn').disabled, true);
  assert.match(h.el('activity').textContent, /等待补读 1/);
  assert.ok(h.el('items').children.length);
  assert.equal(h.el('confirm').hidden, true);
});

test('disabled actions explain missing prerequisites rather than inventing server activity', async t => {
  const h = setup({ saved: false }); t.after(() => h.app.destroy()); await h.app.start();
  assert.match(h.el('next-btn').title, /添加材料/);
  assert.equal(h.el('wipe').title, '还没有草稿');
  const ready = setup(); t.after(() => ready.app.destroy()); await ready.app.start();
  assert.equal(ready.el('confirm-btn').title, '请先填写用户名');
});

test('double clicking Add text sends only one POST and preserves text after business rejection', async t => {
  let calls = 0;
  const h = setup({ respond: async (url, options) => { if (url.endsWith('/text')) { calls++; return response({ error: 'too_long' }); } } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('text').value = 'Keep my text';
  await Promise.all([h.app.submit('text'), h.app.submit('text')]);
  assert.equal(calls, 1); assert.equal(h.el('text').value, 'Keep my text');
  assert.match(h.el('feedback-text').textContent, /原文已保留/);
});

test('server failures show a safe reference and retain input without automatically submitting again', async t => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  let fail = true, submissions = 0;
  const h = setup({ respond: (url, options) => {
    if (url.endsWith('/text')) {
      submissions++;
      if (fail) return Response.json({ error: 'constructor', message: 'secret upstream stack' }, { status: 503, headers: { 'x-request-id': requestId } });
    }
  } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('text').value = 'Preserve this text';
  await h.app.submit('text');
  assert.equal(submissions, 1); assert.equal(h.el('text').value, 'Preserve this text');
  assert.match(h.el('feedback-text').textContent, /服务暂时不可用/);
  assert.match(h.el('feedback-text').textContent, new RegExp(requestId));
  assert.doesNotMatch(h.el('feedback-text').textContent, /secret|private-error|stack/);
  assert.equal(h.el('feedback').attributes.role, 'alert');
  fail = false; await h.app.submit('text');
  assert.equal(submissions, 2); assert.equal(h.el('text').value, '');
  assert.doesNotMatch(h.el('feedback-text').textContent, new RegExp(requestId));
  assert.equal(h.el('feedback').attributes.role, 'status');
});

test('successful submission does not erase edits typed while its request was pending', async t => {
  let release;
  const h = setup({ respond: (url, options, context) => {
    if (url.endsWith('/text')) return new Promise(resolve => { release = () => { context.state = readState('reading'); resolve(response({ state: context.state })); }; });
  } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('text').value = 'Submitted text';
  const submitted = h.app.submit('text'); await flush(); assert.equal(typeof release, 'function');
  h.el('text').value = 'New text typed while waiting'; release(); await submitted;
  assert.equal(h.el('text').value, 'New text typed while waiting');
});

test('refresh restores the code and sending links without issuing a new confirmation', async t => {
  const h = setup({ state: { ...readState('done', { handle: 'ming', confirm: { code: 'JABCDEF', until: new Date(Date.now() + 60000).toISOString() } }), phase: 'confirming' } });
  t.after(() => h.app.destroy()); await h.app.start(); await flush();
  assert.equal(h.el('confirm-out').hidden, false); assert.equal(h.el('confirm-code').textContent, 'JABCDEF');
  assert.match(h.el('c-wa').href, /^https:\/\/wa.me\//);
  assert.equal(h.el('next-btn').hidden, true);
  assert.equal(h.requests.filter(request => request.url.endsWith('/confirm')).length, 0);
});

test('refresh restores an open local confirmation step and rechecks the edited handle', async t => {
  const values = new Map();
  const sessionStorage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const h = setup({ sessionStorage }); t.after(() => h.app.destroy());
  await h.app.start(); h.el('next-btn').click(); await flush();
  assert.equal(h.el('confirm').hidden, false);
  h.el('handle').value = 'edited-handle';
  h.el('handle').listeners.input[0](); await flush();
  h.app.destroy();

  let checked;
  const reload = setup({ sessionStorage, respond: async url => {
    if (url.includes('/handle/')) { checked = url.split('/').at(-1); return response({ free: false }); }
  } });
  t.after(() => reload.app.destroy());
  await reload.app.start();
  assert.equal(reload.el('confirm').hidden, false);
  assert.equal(reload.el('name').value, 'Ming');
  assert.equal(reload.el('handle').value, 'edited-handle');
  assert.match(reload.el('h-status').textContent, /正在检查用户名/);
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(checked, 'edited-handle');
  assert.equal(reload.el('confirm-btn').disabled, true, 'a previously entered handle must still be available');
  assert.equal(reload.requests.filter(request => request.url.endsWith('/confirm')).length, 0);

  const other = setup({ sessionStorage, draftId: '9999999999999999' });
  t.after(() => other.app.destroy()); await other.app.start();
  assert.equal(other.el('confirm').hidden, true);
  assert.equal(other.el('handle').value, '');
});

test('an unpublished confirmation code stays hidden and offers confirmation retry instead of sending links', async t => {
  const h = setup({ state: { ...readState('done', { handle: 'ming', confirm: { code: 'JSECRET', until: new Date(Date.now() + 60000).toISOString(), ready: false } }), phase: 'ready' } });
  t.after(() => h.app.destroy()); await h.app.start(); await flush();
  assert.equal(h.el('confirm-code').textContent, '');
  assert.equal(h.el('reach').hidden, true);
  assert.equal(h.el('pick').hidden, false);
  assert.equal(h.el('confirm-btn').textContent, '重试确认');
  assert.match(h.el('confirm-message').textContent, /确认信息未保存/);
  assert.equal(h.requests.filter(request => request.url.includes('/api/optin')).length, 0);
});

test('completed build shows result and hides Next rather than returning to identity confirmation', async t => {
  const h = setup({ state: { ...readState('done', { build: { state: 'done', handle: 'ming', steps: {} }, confirm: { code: 'JABCDEF', until: '2030-01-01T00:00:00Z', ready: true } }), phase: 'completed' } });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.el('next-btn').hidden, true); assert.equal(h.el('add-text').disabled, true);
  assert.match(h.el('build').children[0].textContent, /建好了/);
  assert.match(h.el('t-confirm').textContent, /已创建/);
  assert.equal(h.el('confirm-out').hidden, true, 'completed builds must not ask the user to verify again');
  assert.equal(h.requests.filter(request => request.url.includes('/api/optin')).length, 0);
});

test('completed materials collapse once and remain open when the user reopens them', async t => {
  const h = setup({ state: { ...readState(), phase: 'completed', meta: { build: { state: 'done', steps: {} } } } });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.el('materials').open, false);
  h.el('materials').open = true;
  await h.app.refresh();
  assert.equal(h.el('materials').open, true, 'polling must respect a user reopening the completed material card');
});

test('unfinished phases keep entry first, expanded, and preserve the current processing panel', async t => {
  for (const phase of ['collecting', 'processing', 'ready', 'confirming', 'building', 'failed']) {
    const meta = ['building', 'failed'].includes(phase) ? { build: { state: phase === 'failed' ? 'failed' : 'running', steps: {} } } : {};
    const h = setup({ state: { ...readState(phase === 'processing' ? 'waiting' : 'done', meta), phase } });
    t.after(() => h.app.destroy()); await h.app.start();
    assert.equal(h.el('join-content').firstElementChild, h.el('entry'), phase);
    assert.equal(h.el('entry').open, true, phase);
    assert.equal(h.el('entry-summary').hidden, true, phase);
    assert.equal(h.el('confirm').hidden, !['confirming', 'building', 'failed'].includes(phase), phase);
    assert.equal(h.el('h1').textContent, '把你放进 and.bot');
  }
});

test('completion and warning results come before a closed entry card with an expand control', async t => {
  for (const phase of ['completed', 'completed_with_warnings']) {
    const h = setup({ state: { ...readState('done', { build: { state: phase === 'completed' ? 'done' : 'warnings', handle: 'ming', steps: {} } }), phase } });
    t.after(() => h.app.destroy()); await h.app.start();
    assert.equal(h.el('join-content').firstElementChild, h.el('confirm'));
    assert.equal(h.el('entry').open, false); assert.equal(h.el('entry-summary').hidden, false);
    assert.equal(h.el('confirm').hidden, false); assert.equal(h.el('h1').textContent, 'HI，ming');
    assert.match(h.el('lede').textContent, /绑定.*IM.*检索/);
    h.el('entry').open = true; await h.app.refresh();
    assert.equal(h.el('entry').open, true, 'polling must not collapse information the user reopened');
    assert.equal(h.el('join-content').children.length, 2, 'reordering must not duplicate modules');
    assert.equal(h.el('next-btn').hidden, true);
    h.state = { ...h.state, meta: { ...h.state.meta, build: { ...h.state.meta.build, handle: 'updated-name' } } }; await h.app.refresh();
    assert.equal(h.el('h1').textContent, 'HI，updated-name');
    assert.equal(h.el('entry').open, true);
  }
});

test('phase transitions move existing modules without clearing inputs and restore entry for a new draft', async t => {
  const h = setup({ state: { ...readState('done', { id: 'one', build: { state: 'running', steps: {} } }), phase: 'building' } });
  t.after(() => h.app.destroy()); await h.app.start();
  const entry = h.el('entry'), result = h.el('confirm'); h.el('text').value = 'Retained text';
  h.state = { ...readState('done', { id: 'one', build: { state: 'done', steps: {} } }), phase: 'completed' }; await h.app.refresh();
  assert.deepEqual(h.el('join-content').children, [result, entry]); assert.equal(entry.open, false);
  assert.equal(h.el('text').value, 'Retained text');
  h.state = { ...readState('done', { id: 'two' }), phase: 'ready' }; await h.app.refresh();
  assert.deepEqual(h.el('join-content').children, [entry, result]); assert.equal(entry.open, true);
  assert.equal(h.el('entry-summary').hidden, true); assert.equal(h.el('h1').textContent, '把你放进 and.bot');
});

test('an empty optional name can advance to handle confirmation', async t => {
  const h = setup({ state: readState('done', { name: '' }) });
  t.after(() => h.app.destroy()); await h.app.start();
  h.el('name').value = ''; h.el('next-btn').click();
  await new Promise(resolve => setImmediate(resolve)); await flush();
  assert.equal(h.el('confirm').hidden, false);
  assert.doesNotMatch(h.el('feedback-text').textContent || '', /填写名字/);
});

test('dismissed task messages stay dismissed until actual progress changes', async t => {
  const h = setup({ state: readState('waiting') });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.el('activity-message').hidden, false);
  h.el('dismiss-activity').click(); await flush();
  assert.equal(h.el('activity-message').hidden, true);
  await h.app.refresh(); assert.equal(h.el('activity-message').hidden, true);
  h.state = readState('done'); await h.app.refresh();
  assert.equal(h.el('activity-message').hidden, false);
  assert.match(h.el('activity').textContent, /读取完成/);
});

test('a suggested name is synchronized without overwriting newer user input', async t => {
  const h = setup({ state: readState('done', { name: '' }) });
  t.after(() => h.app.destroy()); await h.app.start();
  h.state = readState('done', { name: 'Ming', nameSource: 'suggested' }); await h.app.refresh();
  assert.equal(h.el('name').value, 'Ming'); assert.match(h.el('name-status').textContent, /AI/);
  h.el('name').value = 'My chosen name';
  for (const listener of h.el('name').listeners.input) listener();
  h.state = readState('done', { name: 'Another suggestion', nameSource: 'suggested' }); await h.app.refresh();
  assert.equal(h.el('name').value, 'My chosen name');
});

test('typing then clearing a name releases the dirty flag when continuing', async t => {
  const h = setup({ state: readState('done', { name: '' }) });
  t.after(() => h.app.destroy()); await h.app.start();
  h.el('name').value = 'Temporary';
  for (const listener of h.el('name').listeners.input) listener();
  h.el('name').value = '';
  for (const listener of h.el('name').listeners.input) listener();
  h.el('next-btn').click(); await new Promise(resolve => setImmediate(resolve)); await flush();
  h.state = readState('done', { name: 'AI name', nameSource: 'suggested' }); await h.app.refresh();
  assert.equal(h.el('name').value, 'AI name'); assert.match(h.el('name-status').textContent, /AI/);
});

test('completed profile sources render linked icons and checks only after import', async t => {
  const item = { iid: 'github', kind: 'link', url: 'https://github.com/ming', status: 'done', role: 'self' };
  const h = setup({ state: { phase: 'completed', items: [item], meta: { build: { state: 'done', steps: { ingest: 'done' } } } } });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.el('linked-accounts').hidden, false);
  const badge = h.el('linked-accounts-list').children[0];
  assert.equal(badge.href, 'https://github.com/ming');
  assert.equal(badge.children[0].children[0].src, './icons/github.svg');
  assert.equal(badge.children[0].children[1].textContent, '✓');
  h.state = { ...h.state, items: [{ ...item, status: 'waiting' }] }; await h.app.refresh();
  assert.equal(h.el('linked-accounts').hidden, true);
});

test('row actions recover after a temporary page action finishes', async t => {
  const h = setup(); t.after(() => h.app.destroy()); await h.app.start();
  h.el('next-btn').click(); await new Promise(resolve => setImmediate(resolve)); await flush();
  const row = h.el('items').children[0], removeButton = row.children[2].children[0];
  assert.equal(removeButton.disabled, false, 'completed actions must release row button locks even when polling stops');
});

test('successful synchronization replaces the connection error and hides its retry button', async t => {
  let fail = true;
  const h = setup({ respond: async (url, options) => { if (!options.method && fail) return response({ error: 'unavailable' }, 503); } });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.match(h.el('feedback-text').textContent, /同步暂时失败/); assert.equal(h.el('retry-action').hidden, false);
  fail = false; await h.app.refresh();
  assert.equal(h.el('feedback-text').textContent, '连接已恢复，已同步最新状态。'); assert.equal(h.el('retry-action').hidden, true);
});

test('429 feedback is localized instead of exposing a raw rate-limit error code', async t => {
  const h = setup({ respond: async (url, options) => { if (!options.method) return response({ error: 'too_many' }, 429); } });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.match(h.el('feedback-text').textContent, /请求过于频繁，请稍后重试/);
  assert.doesNotMatch(h.el('feedback-text').textContent, /too_many/);
});

test('connection recovery does not overwrite a newer business failure message', async t => {
  let failNextRead = false, release;
  const h = setup({ respond: (url, options) => {
    if (url.endsWith('/text')) return new Promise(resolve => { release = () => resolve(response({ error: 'too_long' }, 400)); });
    if (!options.method && failNextRead) { failNextRead = false; return response({ error: 'unavailable' }, 503); }
  } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('text').value = 'Preserved';
  const submitted = h.app.submit('text'); await flush();
  failNextRead = true; await h.app.refresh(); release(); await submitted;
  assert.match(h.el('feedback-text').textContent, /原文已保留/);
  assert.doesNotMatch(h.el('feedback-text').textContent, /连接已恢复/);
});

test('same-revision progress cannot move backwards while another draft may have a lower sequence', async t => {
  let next = { ...readState('reading', { id: 'draft-a' }), revision: 3, stateSeq: 9 };
  const h = setup({ respond: async (url, options) => { if (!options.method) return response(next); } });
  t.after(() => h.app.destroy()); await h.app.start();
  next = { ...readState('queued', { id: 'draft-a' }), revision: 3, stateSeq: 8 };
  await h.app.refresh();
  assert.equal(h.app.state.stateSeq, 9); assert.equal(h.app.state.items[0].status, 'reading');
  next = { ...readState('done', { id: 'draft-a' }), revision: 3, stateSeq: 10 };
  await h.app.refresh(); assert.equal(h.app.state.stateSeq, 10); assert.equal(h.app.state.items[0].status, 'done');
  next = { ...readState('done', { id: 'draft-b' }), revision: 1, stateSeq: 0 };
  await h.app.refresh(); assert.equal(h.app.state.meta.id, 'draft-b'); assert.equal(h.app.state.stateSeq, 0);
});

test('uncertain text submission keeps its lock until the existing operation result is recovered', async t => {
  let resolved = false, posts = 0;
  const h = setup({ respond: async (url, options) => {
    if (url.endsWith('/text')) { posts++; throw new Error('connection lost after send'); }
    if (url.includes('/operation/')) return response(resolved ? { status: 'done', result: {} } : { status: 'pending' });
  } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('text').value = 'Sent once';
  await h.app.submit('text');
  assert.equal(h.el('add-text').disabled, true); assert.equal(h.el('text').value, 'Sent once');
  resolved = true; await h.app.refresh();
  assert.equal(h.el('text').value, ''); assert.equal(posts, 1);
});

test('a lost batch response can resume its original files from the operation result', async t => {
  let resolved = false, manifest, batchPosts = 0, uploads = 0;
  const h = setup({ state: { meta: { name: 'Ming' }, items: [], sum: { chars: 0 }, revision: 1 }, respond: async (url, options) => {
    if (url.endsWith('/batch')) { batchPosts++; manifest = JSON.parse(options.body).files; throw new Error('lost batch response'); }
    if (url.includes('/operation/')) return response(resolved ? { status: 'done', result: { batchId: 'original-batch', files: manifest.map(file => ({ ...file, uploadId: 'original-' + file.clientId })) } } : { status: 'pending' });
    if (options.method === 'PUT') { uploads++; assert.match(url, /batchId=original-batch/); return response({}); }
  } });
  t.after(() => h.app.destroy()); await h.app.start(); await h.app.upload([{ path: 'cv.pdf', file: { name: 'cv.pdf', size: 123, type: 'application/pdf' } }]);
  assert.equal(h.app.jobs[0].status, 'checking');
  resolved = true; await h.app.refresh(); await new Promise(resolve => setTimeout(resolve, 5)); await flush();
  assert.equal(batchPosts, 1); assert.equal(uploads, 1); assert.equal(h.app.jobs[0].status, 'done');
});

test('HTTP 500 upload is a failed job with its file retained for retry', async t => {
  const h = setup({ state: { meta: { name: 'Ming' }, items: [], sum: { chars: 0 }, revision: 1 }, respond: async (url, options) => {
    if (url.endsWith('/batch')) { const body = JSON.parse(options.body); return response({ batchId: 'batch-1', files: body.files.map(file => ({ clientId: file.clientId, uploadId: 'upload-' + file.clientId, path: file.path })) }); }
    if (options.method === 'PUT') return response({ error: 'server' }, 500);
  } });
  t.after(() => h.app.destroy()); await h.app.start();
  const file = { name: 'cv.pdf', size: 123, type: 'application/pdf' };
  await h.app.upload([{ file, path: 'cv.pdf' }]);
  assert.equal(h.app.jobs[0].status, 'failed'); assert.equal(h.app.jobs[0].file, file);
  assert.match(h.el('up-status').textContent, /成功 0 · 失败 1/);
  assert.equal(h.el('upload-list').children[0].children[1].textContent, '上传失败');
});

test('a file already read by the backend no longer says it is waiting for the reading result', async t => {
  let uploadId;
  const h = setup({ state: { meta: { name: 'Ming' }, items: [], sum: { chars: 0 }, revision: 1 }, respond: async (url, options, context) => {
    if (url.endsWith('/batch')) {
      const body = JSON.parse(options.body); uploadId = 'upload-' + body.files[0].clientId;
      return response({ batchId: 'batch-1', files: body.files.map(file => ({ clientId: file.clientId, uploadId, path: file.path })) });
    }
    if (options.method === 'PUT') {
      context.state = { meta: { name: 'Ming' }, items: [{ iid: 'f', kind: 'file', path: 'cv.md', uploadId, uploadState: 'committed', status: 'done' }], sum: { chars: 12 }, revision: 2 };
      return response({});
    }
  } });
  t.after(() => h.app.destroy()); await h.app.start();
  await h.app.upload([{ path: 'cv.md', file: { name: 'cv.md', size: 12, type: 'text/markdown' } }]);
  assert.equal(h.el('upload-list').children[0].children[1].textContent, '上传并读取完成');
});

test('authoritative upload_error releases an uncertain upload even if its operation record is stale pending', async t => {
  let uploadId;
  const h = setup({ state: { meta: { name: 'Ming' }, items: [], sum: { chars: 0 }, revision: 1 }, respond: async (url, options, context) => {
    if (url.endsWith('/batch')) {
      const body = JSON.parse(options.body); uploadId = 'upload-' + body.files[0].clientId;
      return response({ batchId: 'batch-1', files: body.files.map(file => ({ clientId: file.clientId, uploadId, path: file.path })) });
    }
    if (options.method === 'PUT') {
      context.state = { meta: { name: 'Ming' }, items: [{ iid: 'f', kind: 'file', uploadId, uploadState: 'failed', status: 'upload_error', note: '上传租约已过期' }], sum: { chars: 0 }, revision: 2 };
      throw new Error('network lost');
    }
    if (url.includes('/operation/')) return response({ status: 'pending' });
  } });
  t.after(() => h.app.destroy()); await h.app.start();
  const file = { name: 'cv.pdf', size: 123, type: 'application/pdf' };
  await h.app.upload([{ path: 'cv.pdf', file }]);
  assert.equal(h.app.jobs[0].status, 'failed'); assert.equal(h.app.jobs[0].file, file);
  assert.match(h.el('up-status').textContent, /失败 1/);
});

test('draft creation retries reuse the same operation ID after a lost response', async t => {
  let attempts = 0; const ids = [];
  const h = setup({ saved: false, state: { meta: {}, items: [], sum: { chars: 0 } }, respond: async (url, options) => {
    if (url === '/join/api/draft' && options.method === 'POST') { ids.push(options.headers['x-operation-id']); if (++attempts === 1) throw new Error('offline'); }
  } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('text').value = 'Intro';
  await h.app.submit('text'); await h.app.submit('text');
  assert.equal(ids.length, 2); assert.equal(ids[0], ids[1]);
});

test('draft creation replays the original request body if the name changes after a lost response', async t => {
  let attempts = 0; const bodies = [];
  const h = setup({ saved: false, state: { meta: {}, items: [], sum: { chars: 0 } }, respond: async (url, options) => {
    if (url === '/join/api/draft' && options.method === 'POST') { bodies.push(options.body); if (++attempts === 1) throw new Error('offline'); }
  } });
  t.after(() => h.app.destroy()); await h.app.start(); h.el('name').value = 'Original'; h.el('text').value = 'Intro';
  await h.app.submit('text'); h.el('name').value = 'Edited'; await h.app.submit('text');
  assert.equal(bodies.length, 2); assert.equal(bodies[0], bodies[1]);
  assert.ok(h.requests.some(request => request.options.method === 'PATCH' && JSON.parse(request.options.body).name === 'Edited'));
});

test('an expired draft can be explicitly disconnected without clearing typed material', async t => {
  const h = setup({ respond: async (url, options) => { if (!options.method && !url.includes('/operation/')) return response({ error: 'forbidden' }, 403); } });
  t.after(() => h.app.destroy()); h.el('text').value = 'Preserved input'; await h.app.start();
  assert.equal(h.el('reset-local').hidden, false);
  h.el('reset-local').click(); await flush(); h.el('reset-local').click(); await flush();
  assert.equal(h.data.has('andbot-join'), false); assert.equal(h.el('text').value, 'Preserved input');
  assert.equal(h.el('add-text').disabled, false);
});

test('directory filtering preserves full paths and skips unsupported files', () => {
  const file = name => ({ name, size: 100, type: 'text/plain' });
  const selected = filterFiles([{ path: 'a/resume.md', file: file('resume.md') }, { path: 'b/resume.md', file: file('resume.md') }, { path: 'node_modules/x.md', file: file('x.md') }]);
  assert.deepEqual(selected.files.map(item => item.path), ['a/resume.md', 'b/resume.md']); assert.equal(selected.skipped, 1);
});

const ownerState = (handle = 'bound-user', extra = {}) => ({
  ...readState('done', { id: 'bot:' + handle, name: 'Owner ' + handle, handle, build: { id: 'build-' + handle, state: 'done', handle, steps: {} } }),
  phase: 'completed', readOnly: true, ...extra,
});

const onboardingState = (phase, state = 'running') => ({ ...readState('done', {
  id: '0123456789abcdef', handle: 'new-bot',
  ...(phase === 'confirming' ? { confirm: { code: 'JABCDEF', until: '2030-01-01T00:00:00Z' } } : {}),
  ...(['building', 'completed', 'completed_with_warnings'].includes(phase) ? { build: { id: 'new-build', state, handle: 'new-bot', steps: {} } } : {}),
}), phase });

test('only an actual onboarding completion with verified identity returns home once and preserves the event', async t => {
  let releaseRestore;
  const h = setup({ state: onboardingState('collecting'), respond: url => {
    if (url.startsWith('/api/code/')) return response({ node: 'example-event', name_cn: '活动' });
    if (url === '/api/identity/session') return response({ ok: true, principal: { handle: null } });
    if (url === '/api/identity/restore') return new Promise(resolve => { releaseRestore = resolve; });
  } });
  h.window.location.search = '?c=example26';
  t.after(() => h.app.destroy()); await h.app.start();
  for (const phase of ['ready', 'confirming', 'building']) {
    h.state = onboardingState(phase); await h.app.refresh(); await flush();
    assert.deepEqual(h.navigations, []);
  }
  h.state = onboardingState('completed', 'done'); await h.app.refresh(); await flush();
  assert.equal(typeof releaseRestore, 'function'); assert.deepEqual(h.navigations, []);
  releaseRestore(response({ ok: true, principal: { handle: 'new-bot' } })); await flush();
  assert.deepEqual(h.navigations, ['/?c=EXAMPLE26']);
  assert.match(h.el('next-msg').textContent, /正在返回首页/);
  assert.equal(h.el('add-text').disabled, true);
  const requests = h.requests.length; await h.app.refresh();
  assert.equal(h.requests.length, requests); assert.equal(h.navigations.length, 1);
});

test('opening an already completed draft never redirects away from its result or material', async t => {
  for (const phase of ['completed', 'completed_with_warnings']) {
    const h = setup({ state: onboardingState(phase, phase === 'completed' ? 'done' : 'warnings'), respond: url => {
      if (url === '/api/identity/session') return response({ ok: true, principal: { handle: 'new-bot' } });
    } });
    t.after(() => h.app.destroy()); await h.app.start(); await flush();
    assert.deepEqual(h.navigations, []);
    assert.equal(h.el('h1').textContent, 'HI，new-bot');
    assert.equal(h.el('entry-summary').hidden, false);
  }
});

test('a lost identity exchange response stays on join and an explicit retry checks the session before exchanging again', async t => {
  let bound = false, exchanges = 0;
  const h = setup({ state: onboardingState('building'), respond: url => {
    if (url === '/api/identity/session') return response({ ok: true, principal: { handle: bound ? 'new-bot' : null } });
    if (url === '/api/identity/restore') { exchanges++; bound = true; return response({ error: 'temporarily_unavailable' }, 503); }
  } });
  t.after(() => h.app.destroy()); await h.app.start();
  h.state = onboardingState('completed_with_warnings', 'warnings'); await h.app.refresh(); await flush();
  assert.deepEqual(h.navigations, []); assert.equal(exchanges, 1);
  assert.match(h.el('feedback-text').textContent, /浏览器身份核验未完成/);
  assert.equal(h.el('retry-action').hidden, false);
  h.el('retry-action').click(); h.el('retry-action').click(); await flush();
  assert.deepEqual(h.navigations, ['/']); assert.equal(exchanges, 1);
});

test('revocation or disposal cancels a pending completion redirect even if the identity exchange later returns success', async t => {
  for (const dispose of [false, true]) {
    let invalid = false, release;
    const h = setup({ state: onboardingState('building'), identityRespond: () => response({ error: invalid ? 'forbidden' : 'owner_required' }, invalid ? 403 : 401), respond: url => {
      if (url === '/api/identity/session') return response({ ok: true, principal: { handle: null } });
      if (url === '/api/identity/restore') return new Promise(resolve => { release = resolve; });
    } });
    t.after(() => h.app.destroy()); await h.app.start();
    h.state = onboardingState('completed', 'done'); await h.app.refresh(); await flush();
    if (dispose) h.app.destroy(); else { invalid = true; await h.app.refresh(); }
    release(response({ ok: true, principal: { handle: 'new-bot' } })); await flush();
    assert.deepEqual(h.navigations, []);
  }
});

test('a new bound browser loads its existing bot before creating anything and retains the current completed layout', async t => {
  const state = ownerState();
  const h = setup({ saved: false, identityRespond: () => response({ ok: true, state }) });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.app.state.meta.handle, 'bound-user');
  assert.equal(h.el('h1').textContent, 'HI，bound-user');
  assert.equal(h.el('join-content').firstElementChild.id, 'confirm');
  assert.equal(h.el('entry').open, false); assert.equal(h.el('entry-summary').hidden, false);
  assert.equal(h.el('name').value, 'Owner bound-user'); assert.equal(h.el('name').disabled, true);
  assert.equal(h.el('next-btn').hidden, true); assert.equal(h.el('add-text').disabled, true);
  assert.equal(h.el('wipe').title, '已按绑定身份加载资料，当前只读展示');
  h.el('text').value = 'Do not create a second bot'; await h.app.submit('text');
  assert.equal(h.requests.filter(({ options }) => options.method).length, 0);
  assert.equal(h.data.has('andbot-join'), false);
  assert.equal(h.requests[0].options.credentials, 'same-origin');
});

test('bound identity takes display priority without replacing unrelated local credentials or upload records', async t => {
  const h = setup({ identityRespond: () => response({ ok: true, state: ownerState() }) });
  t.after(() => h.app.destroy());
  const original = h.data.get('andbot-join');
  h.data.set('andbot-join-uploads', 'preserved upload metadata');
  await h.app.start();
  assert.equal(h.data.get('andbot-join'), original);
  assert.equal(h.data.get('andbot-join-uploads'), 'preserved upload metadata');
  assert.equal(h.requests.some(({ url }) => url.startsWith('/join/api/draft/')), false);
});

test('identity startup and repeated refreshes are single flight and block duplicate creation', async t => {
  let release;
  const h = setup({ saved: false, identityRespond: () => new Promise(resolve => { release = resolve; }) });
  t.after(() => h.app.destroy());
  const started = h.app.start(), refreshed = h.app.refresh();
  h.el('text').value = 'Preserve while identity loads'; await h.app.submit('text');
  assert.equal(h.el('add-text').disabled, true); assert.equal(h.el('join-content').hidden, true);
  assert.equal(h.requests.length, 1);
  release(response({ ok: true, state: ownerState() })); await Promise.all([started, refreshed]);
  assert.equal(h.el('h1').textContent, 'HI，bound-user');
});

test('an unavailable or missing bound snapshot blocks new drafts and offers a real retry', async t => {
  for (const status of [404, 503]) {
    let failed = true;
    const h = setup({ identityRespond: () => failed ? response({ error: status === 404 ? 'owner_state_not_found' : 'owner_state_unavailable' }, status) : response({ ok: true, state: ownerState() }) });
    t.after(() => h.app.destroy()); await h.app.start();
    assert.equal(h.el('join-content').hidden, true); assert.equal(h.el('add-text').disabled, true);
    assert.match(h.el('feedback-text').textContent, /不会创建新的 bot/);
    assert.equal(h.requests.some(({ url }) => url.startsWith('/join/api/draft/')), false);
    h.el('text').value = 'Do not submit'; await h.app.submit('text');
    failed = false; h.el('retry-action').click(); await flush();
    assert.equal(h.el('h1').textContent, 'HI，bound-user');
    assert.equal(h.el('feedback').hidden, true);
  }
});

test('revocation hides owner content and does not fall back to a stale local draft', async t => {
  let revoked = false;
  const h = setup({ identityRespond: () => revoked ? response({ error: 'session_required' }, 401) : response({ ok: true, state: ownerState() }) });
  t.after(() => h.app.destroy()); await h.app.start();
  revoked = true; await h.app.refresh();
  assert.equal(h.app.state, null); assert.equal(h.el('join-content').hidden, true);
  assert.equal(h.el('name').value, ''); assert.doesNotMatch(h.el('h1').textContent, /bound-user/);
  assert.match(h.el('feedback-text').textContent, /绑定身份已失效/);
  assert.equal(h.el('add-text').disabled, true);
  assert.equal(h.requests.some(({ url }) => url.startsWith('/join/api/draft/')), false);
});

test('owner material content loads on expansion once and renders HTML-like source as text', async t => {
  let contentCalls = 0;
  const state = ownerState('bound-user', { items: [{ iid: 'source-1', kind: 'text', status: 'done', title: 'My writing', contentAvailable: true }] });
  const h = setup({ saved: false, identityRespond: () => response({ ok: true, state }), respond: url => {
    if (url.includes('/onboarding/content')) { contentCalls++; return response({ ok: true, iid: 'source-1', content: '<img src=x onerror=alert(1)> Original text' }); }
  } });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(contentCalls, 0);
  const details = h.el('items').children[0].children[1].children[3];
  details.open = true; details.listeners.toggle[0](); details.listeners.toggle[0](); await flush();
  assert.equal(contentCalls, 1);
  assert.equal(details.children[2].textContent, '<img src=x onerror=alert(1)> Original text');
  await h.app.refresh();
  const restoredDetails = h.el('items').children[0].children[1].children[3];
  assert.equal(restoredDetails.open, true); assert.equal(contentCalls, 1);
});

test('a late material response cannot reveal a previous bot after the bound identity changes', async t => {
  let current = ownerState('first', { items: [{ iid: 'one', kind: 'text', status: 'done', contentAvailable: true }] }), release;
  const h = setup({ saved: false, identityRespond: () => response({ ok: true, state: current }), respond: url => {
    if (url.includes('/onboarding/content')) return new Promise(resolve => { release = resolve; });
  } });
  t.after(() => h.app.destroy()); await h.app.start();
  const details = h.el('items').children[0].children[1].children[3];
  details.open = true; details.listeners.toggle[0]();
  current = ownerState('second'); await h.app.refresh();
  release(response({ ok: true, iid: 'one', content: 'Private first bot text' })); await flush();
  assert.equal(h.el('h1').textContent, 'HI，second');
  assert.equal(details.children[2].textContent, undefined);
});

test('returning to the join tab discovers a newly bound identity without replaying a local operation', async t => {
  let bound = false;
  const h = setup({ saved: false, identityRespond: () => bound ? response({ ok: true, state: ownerState() }) : response({ error: 'owner_required' }, 401) });
  t.after(() => h.app.destroy()); await h.app.start();
  assert.equal(h.el('add-text').disabled, false);
  bound = true; h.events.visibilitychange(); h.events.visibilitychange(); await flush();
  assert.equal(h.el('h1').textContent, 'HI，bound-user');
  assert.equal(h.requests.filter(({ url }) => url === '/api/identity/onboarding').length, 2);
});

test('hidden is enforced in CSS and browser entry is the tested module', () => {
  const html = readFileSync(new URL('../site/join/index.html', import.meta.url), 'utf8');
  assert.match(html, /\[hidden\]\{display:none!important\}/);
  assert.match(html, /<section class="panel" id="confirm" hidden>/);
  assert.match(html, /<script type="module" src="\.\/app.mjs"><\/script>/);
});
