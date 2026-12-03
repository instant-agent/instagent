import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const settle = () => new Promise(resolve => setImmediate(resolve));
const me = { invited: true, person: { id: 'h:casey', handle: 'casey', name: 'Casey Fixture', institution: 'Example Lab' },
  facets: { interest: [{ name: 'Browser testing', quote: 'Retain an expanded source quote.' }] } };
const defaults = { mode: 'like', notify: 'now', when: ['count', 'breaks'], hide_co: false, take_direct: false,
  name: 'Casey Fixture', institution: 'Example Lab', venue: 'Paris', role: 'Researcher', scene_page: true };

function server() {
  const calls = [], saved = { ...defaults }, responses = [];
  return {
    calls, saved, responses,
    async fetch(url, options = {}) {
      if (url === '/me') return Response.json(structuredClone(me));
      if (url === '/api/identity/session' || url === '/api/sim') return Response.json({});
      assert.equal(url, '/api/self');
      const change = JSON.parse(options.body);
      if (!Object.keys(change).length) return Response.json(saved);
      if (change.share_list) return Response.json({ share: { items: [], requests: [] } });
      calls.push({ change, signal: options.signal });
      if (responses.length) return responses.shift()(change);
      const { accept, ...legacy } = change;
      Object.assign(saved, legacy);
      return Response.json(saved);
    },
  };
}

async function page(api, { embedded = false, storage = new Map() } = {}) {
  const events = {}, timers = new Map(), navigations = [], posted = [];
  const doc = { activeElement: null };
  const node = (attrs, textContent = '') => ({
    dataset: Object.fromEntries(Object.entries(attrs).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value])),
    id: attrs.id, value: attrs.value || '', textContent, disabled: 'disabled' in attrs, hidden: 'hidden' in attrs,
    setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k], hasAttribute: k => k in attrs,
    focus() { doc.activeElement = this; }, matches: () => false,
    querySelector: selector => selector === 'button' ? app.querySelector('[data-scenepage]') : null,
  });
  let nodes = [], timerId = 0, appMarkup = '';
  const app = {
    set innerHTML(markup) {
      appMarkup = markup;
      nodes = [...markup.matchAll(/<(input|button|span|div) ([^>]*(?:data-settings-status|data-settings-retry|data-next|data-pref=|data-setting-input=|data-venue=|data-hideco|data-scene-setting|data-scenepage|data-when)[^>]*)>([^<]*)/g)]
        .map(([, , attrs, content]) => node(Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, key, value]) => [key, value || ''])), content));
    },
    querySelectorAll(selector) { return nodes.filter(n => n.hasAttribute(selector.slice(1, -1))); },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
    addEventListener(type, handle) { (events[type] ||= []).push(handle); }, removeAttribute() {},
  };
  Object.assign(doc, {
    documentElement: { classList: { add() {} } },
    getElementById: id => id === 'app' ? app : nodes.find(n => n.id === id),
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
  });
  const origin = 'http://127.0.0.1';
  const location = { search: embedded ? '?in=1' : '', hash: '', origin, hostname: '127.0.0.1', replace: url => navigations.push(url), set href(url) { navigations.push(url); } };
  const store = values => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) });
  const window = vm.createContext({ document: doc, location, localStorage: store(storage), sessionStorage: store(new Map()), fetch: api.fetch,
    navigator: { userAgent: '' }, AbortController, addEventListener() {},
    setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId; }, clearTimeout: id => timers.delete(id),
  });
  window.window = window;
  window.parent = embedded ? { postMessage: value => posted.push(value.nr) } : window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  const fire = (type, target) => events[type].forEach(handle => handle({ target, preventDefault() {} }));
  const click = (attrs, target = node(attrs)) => fire('click', { closest: selector => selector === 'button' ? target : null, hasAttribute: () => false });
  return {
    storage, navigations, posted,
    onStep: () => appMarkup.match(/data-step="(\d+)" aria-current="step"/)?.[1],
    step: n => click({ 'data-step': String(n) }),
    pick: (key, value) => click({ 'data-pref': key, 'data-v': value }),
    confirm: () => click({}, app.querySelector('[data-next]')),
    back: () => click({ 'data-prev': '' }),
    quote: id => click({ 'data-q': id }),
    markup: () => appMarkup,
    scroll: y => { if (y !== undefined) app.scrollTop = y; return app.scrollTop; },
    blocked: () => app.querySelector('[data-next]').disabled,
    retry: () => click({}, app.querySelector('[data-settings-retry]')),
    retryHidden: () => app.querySelector('[data-settings-retry]').hidden,
    status: () => app.querySelector('[data-settings-status]').textContent,
    pressed: (key, value) => app.querySelectorAll('[data-pref]').find(n => n.dataset.pref === key && n.dataset.v === value)?.getAttribute('aria-pressed') === 'true',
    type(id, value) { const input = doc.getElementById(id); input.focus(); input.value = value; fire('input', input); },
    blur(id) { doc.activeElement = null; fire('focusout', doc.getElementById(id)); },
    input: id => doc.getElementById(id).value,
    timeout() { const [id, timer] = [...timers].find(([, value]) => value.delay === 10000); timers.delete(id); timer.fn(); },
  };
}

test('a blank preferred name blocks Confirm and clicking a later step until corrected', async () => {
  const api = server();
  const view = await page(api, { storage: new Map([['nr-terms', '1']]) });
  view.type('c-name', '   ');
  view.blur('c-name');
  assert.equal(view.blocked(), true);
  assert.match(view.status(), /Enter a preferred name/);
  view.confirm();
  view.step(1);
  assert.equal(view.onStep(), '0');
  view.type('c-name', 'Casey Corrected');
  view.blur('c-name');
  await settle();
  assert.equal(view.blocked(), false);
  view.confirm();
  assert.equal(view.onStep(), '1');
  assert.equal(api.saved.name, 'Casey Corrected');
});

for (const embedded of [false, true]) test(`Mode waits for confirmed retry and reloads it (${embedded ? 'iframe' : 'standalone'})`, async () => {
  const api = server(), view = await page(api, { embedded });
  view.step(2);
  assert.equal(view.pressed('notify', 'now'), true);
  api.responses.push(() => Response.json({ error: 'unavailable' }, { status: 503 }));
  view.pick('notify', 'digest');
  assert.equal(view.blocked(), true);
  assert.match(view.status(), /Saving settings/);
  await settle();
  assert.match(view.status(), /Save not confirmed for Notifications/);
  assert.equal(view.pressed('notify', 'digest'), true);
  assert.equal(view.storage.get('nr-notify'), 'now');
  assert.equal(view.retryHidden(), false);
  view.confirm();
  assert.deepEqual([view.navigations, view.posted], [[], []]);
  view.retry();
  await settle();
  assert.equal(view.blocked(), false);
  assert.equal(view.retryHidden(), true);
  assert.equal(view.storage.get('nr-notify'), 'digest');
  view.confirm();
  assert.deepEqual(embedded ? view.posted : view.navigations, embedded ? ['close'] : ['/']);
  const reloaded = await page(api, { storage: new Map([['nr-notify', 'now']]) });
  reloaded.step(2);
  assert.equal(reloaded.pressed('notify', 'digest'), true);
});

test('a failed name can be re-submitted unchanged on blur, and an older response preserves ongoing edits', async () => {
  const api = server(), view = await page(api);
  api.responses.push(() => Response.json({}, { status: 503 }));
  view.type('c-name', 'First draft');
  view.blur('c-name');
  await settle();
  assert.equal(view.input('c-name'), 'First draft');
  assert.equal(view.storage.get('nr-own-name'), defaults.name);
  assert.match(view.status(), /Preferred name/);
  let finish;
  api.responses.push(() => new Promise(resolve => { finish = resolve; }));
  view.blur('c-name');
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ name: 'First draft' }, { name: 'First draft' }]);
  view.type('c-name', 'Newer draft');
  finish(Response.json({ name: 'First draft' }));
  await settle();
  assert.equal(view.input('c-name'), 'Newer draft');
  view.blur('c-name');
  await settle();
  assert.equal(api.saved.name, 'Newer draft');
  assert.equal((await page(api)).input('c-name'), 'Newer draft');
});

test('saves across fields run in order and response snapshots confirm only the requested field', async () => {
  const api = server(), view = await page(api);
  view.step(2);
  let finishNotify, finishMode;
  api.responses.push(() => new Promise(resolve => { finishNotify = resolve; }), () => new Promise(resolve => { finishMode = resolve; }));
  view.pick('notify', 'digest');
  await settle();
  view.pick('mode', 'intro');
  view.pick('notify', 'now');
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ notify: 'digest' }]);
  finishNotify(Response.json({ notify: 'digest', mode: 'intro' }));
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ notify: 'digest' }, { mode: 'intro' }]);
  assert.equal(view.storage.get('nr-tone'), 'like');
  finishMode(Response.json({ mode: 'intro', notify: 'digest' }));
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ notify: 'digest' }, { mode: 'intro' }, { notify: 'now' }]);
  assert.equal(view.pressed('mode', 'intro'), true);
  assert.equal(view.pressed('notify', 'now'), true);
});

test('a response arriving after the deadline cannot undo a newer save', async () => {
  const api = server(), view = await page(api);
  view.step(2);
  let late;
  api.responses.push(() => new Promise(resolve => { late = resolve; }));
  view.pick('notify', 'digest');
  await settle();
  view.timeout();
  await settle();
  view.pick('notify', 'now');
  await settle();
  late(Response.json({ notify: 'digest' }));
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ notify: 'digest' }, { notify: 'now' }]);
  assert.equal(view.blocked(), false);
  assert.equal(view.storage.get('nr-notify'), 'now');
  assert.equal(view.pressed('notify', 'now'), true);
});

for (const [label, fail] of [
  ['transport error', () => { throw new TypeError('Failed to fetch'); }],
  ['invalid JSON', () => new Response('not JSON')],
  ['missing field', () => Response.json({ mode: 'like' })],
  ['mismatched field', () => Response.json({ notify: 'now' })],
  ['request deadline', () => new Promise(() => {})],
]) test(`settings keep the draft when a write gets ${label}`, async () => {
  const api = server(), view = await page(api);
  view.step(2);
  api.responses.push(fail);
  view.pick('notify', 'digest');
  await settle();
  if (label === 'request deadline') {
    view.timeout();
    assert.equal(api.calls[0].signal.aborted, true);
    await settle();
  }
  assert.equal(view.pressed('notify', 'digest'), true);
  assert.equal(view.blocked(), true);
  assert.equal(view.storage.get('nr-notify'), 'now');
  assert.equal(view.retryHidden(), false);
  view.retry();
  await settle();
  assert.equal(view.blocked(), false);
  assert.equal(view.storage.get('nr-notify'), 'digest');
});
