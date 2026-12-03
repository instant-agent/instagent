import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const settle = () => new Promise(resolve => setImmediate(resolve));
const me = { personal: true, network: { joined: true }, person: { id: 'h:casey', handle: 'casey', name: 'Casey Fixture', institution: 'Example Lab' },
  facets: { interest: [{ name: 'Browser testing', quote: 'Retain an expanded source quote.' }] } };
const defaults = { reach: 'quiet', mode: 'like', notify: 'now', when: ['count', 'breaks'], take_direct: false,
  name: 'Casey Fixture', institution: 'Example Lab', role: 'Researcher', scene_page: true };

function server(profile = me) {
  const calls = [], saved = { ...defaults }, responses = [];
  return {
    calls, saved, responses,
    async fetch(url, options = {}) {
      if (url === '/me') return Response.json(structuredClone(profile));
      if (url === '/api/identity/session') return Response.json({});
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
      nodes = [...markup.matchAll(/<(input|button|span|div) ([^>]*(?:data-settings-status|data-settings-retry|data-next|data-pref=|data-setting-input=|data-scene-setting|data-scenepage|data-when)[^>]*)>([^<]*)/g)]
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
  const location = { search: embedded ? '?in=1' : '', hash: '', origin, hostname: '127.0.0.1', port: '', protocol: 'http:', replace: url => navigations.push(url), set href(url) { navigations.push(url); } };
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

test('the domain opens the personal home and the eye opens its visitor preview', async () => {
  const view = await page(server());
  assert.match(view.markup(), /href="http:\/\/casey\.localhost\/">casey\.localhost<\/a>/);
  assert.match(view.markup(), /href="http:\/\/casey\.localhost\/\?view=visitor" aria-label="Visitor preview"/);
});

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

test('returning from Mode keeps the Context scroll position', async () => {
  const view = await page(server());
  view.step(1);
  view.scroll(160);
  view.confirm();
  assert.equal(view.onStep(), '2');
  assert.equal(view.scroll(), 0);
  view.back();
  assert.equal(view.onStep(), '1');
  assert.equal(view.scroll(), 160);
});

test('network settings appear in Mode only when the agent has joined a network', async () => {
  const solo = await page(server({ ...me, network: { joined: false } }));
  solo.step(2);
  assert.doesNotMatch(solo.markup(), /data-pref="(reach|accept|notify)"/);
  assert.match(solo.markup(), /data-pref="mode"/);
  const joined = await page(server());
  joined.step(2);
  assert.match(joined.markup(), /data-pref="reach"/);
  assert.match(joined.markup(), /data-pref="accept"/);
  assert.match(joined.markup(), /data-pref="notify"/);
});

for (const embedded of [false, true]) test(`Mode waits for confirmed retry and reloads it (${embedded ? 'iframe' : 'standalone'})`, async () => {
  const api = server(), view = await page(api, { embedded });
  view.step(2);
  assert.equal(view.pressed('reach', 'quiet'), true);
  api.responses.push(() => Response.json({ error: 'unavailable' }, { status: 503 }));
  view.pick('reach', 'active');
  assert.equal(view.blocked(), true);
  assert.match(view.status(), /Saving settings/);
  await settle();
  assert.match(view.status(), /Save not confirmed for Finding people/);
  assert.equal(view.pressed('reach', 'active'), true);
  assert.equal(view.storage.get('nr-mode'), 'quiet');
  assert.equal(view.retryHidden(), false);
  view.confirm();
  assert.deepEqual([view.navigations, view.posted], [[], []]);
  view.retry();
  await settle();
  assert.equal(view.blocked(), false);
  assert.equal(view.retryHidden(), true);
  assert.equal(view.storage.get('nr-mode'), 'active');
  view.confirm();
  assert.deepEqual(embedded ? view.posted : view.navigations, embedded ? ['close'] : ['/']);
  const reloaded = await page(api, { storage: new Map([['nr-mode', 'quiet']]) });
  reloaded.step(2);
  assert.equal(reloaded.pressed('reach', 'active'), true);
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
  let finishReach, finishMode;
  api.responses.push(() => new Promise(resolve => { finishReach = resolve; }), () => new Promise(resolve => { finishMode = resolve; }));
  view.pick('reach', 'active');
  await settle();
  view.pick('mode', 'intro');
  view.pick('reach', 'quiet');
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ reach: 'active' }]);
  finishReach(Response.json({ reach: 'active', mode: 'intro' }));
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ reach: 'active' }, { mode: 'intro' }]);
  assert.equal(view.storage.get('nr-tone'), 'like');
  finishMode(Response.json({ mode: 'intro', reach: 'active' }));
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ reach: 'active' }, { mode: 'intro' }, { reach: 'quiet' }]);
  assert.equal(view.pressed('mode', 'intro'), true);
  assert.equal(view.pressed('reach', 'quiet'), true);
  view.pick('accept', 'agent');
  await settle();
  assert.deepEqual(api.calls.at(-1).change, { accept: 'agent', take_direct: true });
  assert.equal(view.storage.get('nr-accept'), 'agent');
  assert.equal(view.blocked(), false);
  const reloaded = await page(api);
  reloaded.step(2);
  assert.equal(reloaded.pressed('accept', 'agent'), true);
});

test('a response arriving after the deadline cannot undo a newer save', async () => {
  const api = server(), view = await page(api);
  view.step(2);
  let late;
  api.responses.push(() => new Promise(resolve => { late = resolve; }));
  view.pick('reach', 'active');
  await settle();
  view.timeout();
  await settle();
  view.pick('reach', 'quiet');
  await settle();
  late(Response.json({ reach: 'active' }));
  await settle();
  assert.deepEqual(api.calls.map(x => x.change), [{ reach: 'active' }, { reach: 'quiet' }]);
  assert.equal(view.blocked(), false);
  assert.equal(view.storage.get('nr-mode'), 'quiet');
  assert.equal(view.pressed('reach', 'quiet'), true);
});

for (const [label, fail] of [
  ['transport error', () => { throw new TypeError('Failed to fetch'); }],
  ['invalid JSON', () => new Response('not JSON')],
  ['missing field', () => Response.json({ notify: 'now' })],
  ['mismatched field', () => Response.json({ reach: 'quiet' })],
  ['request deadline', () => new Promise(() => {})],
]) test(`settings keep the draft when a write gets ${label}`, async () => {
  const api = server(), view = await page(api);
  view.step(2);
  api.responses.push(fail);
  view.pick('reach', 'active');
  await settle();
  if (label === 'request deadline') {
    view.timeout();
    assert.equal(api.calls[0].signal.aborted, true);
    await settle();
  }
  assert.equal(view.pressed('reach', 'active'), true);
  assert.equal(view.blocked(), true);
  assert.equal(view.storage.get('nr-mode'), 'quiet');
  assert.equal(view.retryHidden(), false);
  view.retry();
  await settle();
  assert.equal(view.blocked(), false);
  assert.equal(view.storage.get('nr-mode'), 'active');
});
