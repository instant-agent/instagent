import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { RULES } from '../../relink-onepager/neurips-site/site/ui-map.js';

const source = readFileSync(new URL('../../relink-onepager/neurips-site/site/ui.js', import.meta.url), 'utf8')
  .replace('import { RULES } from "/ui-map.js";', '');
const storage = () => {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
};

function boot({ page = 'home', localStorage = storage(), sessionStorage = storage(), clock = { now: 1000 }, reply = new Response(null, { status: 204 }) } = {}) {
  const documentHandlers = new Map(), windowHandlers = new Map();
  const document = {
    documentElement: { dataset: { uiPage: page }, lang: 'en' },
    addEventListener: (name, listener, capture) => documentHandlers.set(name, { listener, capture }),
  };
  const window = { localStorage, sessionStorage, addEventListener: (name, listener) => windowHandlers.set(name, listener) };
  const requests = [];
  let timer;
  runInNewContext(source, {
    RULES, window, document, crypto: { randomUUID }, Blob, Date: { now: () => clock.now },
    setTimeout: (callback, delay) => { timer = { callback, delay }; return timer; },
    clearTimeout: () => { timer = undefined; },
    fetch: async (path, options) => {
      requests.push({ path, transport: 'fetch', keepalive: options.keepalive, body: JSON.parse(options.body) });
      return reply;
    },
    navigator: { sendBeacon(path, blob) { requests.push({ path, transport: 'beacon', blob }); return true; } },
  });
  return {
    report: window.nrUi, requests, documentHandlers,
    flush: windowHandlers.get('pagehide'),
    dispatch: (name, event) => documentHandlers.get(name).listener(event),
    timer: () => timer,
  };
}

test('the collector probes once, discards queued events on off, and stays off', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const ui = boot({ reply: promise });
  ui.report('fixture.unknown', { text: 'Private fixture note' });
  assert.equal(ui.timer(), undefined);
  for (let i = 0; i < 20; i++) ui.report('visit.downloads_close', { via: 'esc', text: 'Private fixture note' });
  assert.equal(ui.requests.length, 1);
  assert.deepEqual(ui.requests[0].body.ev.map(({ e, k, p }) => [e, k, p]), Array.from({ length: 20 }, () => ['visit.downloads_close', 'click', { via: 'esc' }]));
  assert.equal(ui.requests[0].path, '/api/ui');
  assert.equal(ui.requests[0].transport, 'fetch');
  assert.equal(ui.requests[0].keepalive, true);
  ui.report('settings.frame_open');
  ui.flush();
  resolve(new Response(null, { status: 204, headers: { 'x-ui': 'off' } }));
  await setImmediate();
  for (let i = 0; i < 25; i++) ui.report('settings.frame_close');
  ui.flush();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.timer(), undefined);
});

test('active pages share a sequence, flush on the timer, and renew an idle session', async () => {
  const localStorage = storage(), sessionStorage = storage(), clock = { now: 1000 };
  localStorage.setItem('nr-web', 'web-fixture');
  const home = boot({ localStorage, sessionStorage, clock });
  const context = boot({ page: 'context', localStorage, sessionStorage, clock });
  for (const event of ['click', 'submit', 'change', 'toggle']) assert.equal(home.documentHandlers.get(event).capture, true);
  home.report('settings.frame_open');
  assert.equal(home.timer().delay, 5000);
  home.timer().callback();
  context.report('context.link_sheet_cancel', { via: 'esc' });
  context.flush();
  await setImmediate();
  const first = home.requests[0].body, second = context.requests[0].body;
  assert.equal(first.vid, 'web-fixture');
  assert.equal(first.ver, 'dev');
  assert.equal(second.page, 'context');
  assert.equal(second.sid, first.sid);
  assert.equal(second.ev[0].s, first.ev[0].s + 1);

  clock.now += 30 * 60 * 1000;
  home.report('visit.downloads_close', { via: 'esc', text: 'Private name' });
  home.flush();
  assert.equal(home.requests[1].transport, 'beacon');
  assert.equal(home.requests[1].blob.type, 'text/plain');
  const last = JSON.parse(await home.requests[1].blob.text());
  assert.notEqual(last.sid, first.sid);
  assert.equal(last.ev[0].s, 1);
  assert.deepEqual(last.ev[0].p, { via: 'esc' });
});

test('the collector keeps in-memory IDs and sequence when storage is unavailable', async () => {
  const disabled = {
    getItem() { throw new Error('storage unavailable'); },
    setItem() { throw new Error('storage unavailable'); },
  };
  const ui = boot({ localStorage: disabled, sessionStorage: disabled });
  const area = { localName: 'section', id: 'fixture-region', closest: () => area };
  const button = {
    localName: 'button', parentElement: area,
    closest: (selector) => selector.startsWith('a,button,summary') ? button : null,
    getAttributeNames: () => ['type', 'data-fixture-private', 'title'],
    matches: () => false,
    getAttribute() { throw new Error('unregistered values are private'); },
  };
  ui.dispatch('click', { target: button });
  ui.report('settings.frame_open');
  ui.flush();
  assert.equal(ui.requests.length, 1);
  const { vid, sid, ev } = ui.requests[0].body;
  assert.match(vid, /^v-[a-f0-9]{12}$/);
  assert.match(sid, /^[a-f0-9-]{36}$/);
  assert.deepEqual(ev.map(({ e, s, p }) => [e, s, p]), [
    ['ui.unmapped', 1, { tag: 'button', attrs: 'data-fixture-private,type', region: 'fixture-region' }],
    ['settings.frame_open', 2, {}],
  ]);
});
