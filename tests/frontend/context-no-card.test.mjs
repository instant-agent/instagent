// 11-30 (the user on "新用户进不了设置页": 修复直接开): someone we know with no card prepared yet (a bot built here, or an
// invitee with no draft) opens www.neu.rip/context and gets the page, empty, to add to, instead of being sent back to /.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
class Store {
  data = new Map();
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}

async function open(me, { self = {}, local = {} } = {}) {
  const navigations = [];
  const avatar = { dataset: {}, set outerHTML(value) { app.innerHTML = app.innerHTML.replace(/<(label|button) [^>]*class="avwrap"[\s\S]*?<\/\1>/, value); } };
  const app = { innerHTML: '', addEventListener() {}, removeAttribute() {}, querySelector: selector => selector === '.who-top .avwrap' ? avatar : null, querySelectorAll: () => [] };
  const location = { search: '', hash: '', origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context', replace: url => navigations.push(url) };
  Object.defineProperty(location, 'href', { get: () => 'https://www.neu.rip/context', set: url => navigations.push(url) });
  const document = {
    documentElement: { lang: '', classList: { add() {} } }, getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false },
    createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const fetch = async url => ({ ok: true, status: 200, json: async () => (String(url).startsWith('/me') ? me : String(url) === '/api/self' ? self : {}) });
  const localStorage = new Store();
  for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
  const window = vm.createContext({
    document, location, sessionStorage: new Store(), localStorage, fetch, AbortController,
    matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
    addEventListener() {}, scrollTo() {}, scrollY: 0, setTimeout, clearTimeout, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window;
  window.parent = window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  return { app, navigations };
}

test('a person with no card yet gets the page, not a trip back home', async () => {
  const { app, navigations } = await open({ invited: true, person: { id: 'h:webbuilt', handle: 'webbuilt', name: 'Web Built', institution: '' }, sources: {} });
  assert.deepEqual(navigations, []);
  assert.match(app.innerHTML, /webbuilt|Web Built/);
});

test('no person at all still goes home', async () => {
  const { navigations } = await open({ gate: false });
  assert.deepEqual(navigations, ['/']);
});

// 11-30: a picture kept in this browser hid the one on their account (saved from another device, or saved again)
test('the picture on their account shows, not an older copy kept in this browser', async () => {
  const person = { id: 'h:webbuilt', handle: 'webbuilt', name: 'Web Built', institution: '' };
  const { app } = await open({ invited: true, person, sources: {} }, {
    self: { photo: '/api/avatar/tok-new.jpg' }, local: { 'nr-photo': 'data:image/jpeg;base64,T0xE' },
  });
  assert.match(app.innerHTML, /\/api\/avatar\/tok-new\.jpg/);
  assert.doesNotMatch(app.innerHTML, /T0xE/);
});
