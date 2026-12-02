// 11-28: www.neu.rip/context opened on its own (not as the chat page's panel) sends what was typed back to the chat at /.
// goHome() called itself there (87f77721 replaced every `location.href = '/'` with goHome(), its own body too), so
// Confirm with typed IDs, a link or a file ran into "Maximum call stack size exceeded" and the page stayed where it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
// the page's inline scripts, run in order as the browser does (the first asks for /me ahead of the stylesheet)
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

class Store {
  data = new Map();
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}
// a made-up invitee as /me gives one: a person and the facets the page is drawn from
const ME = {
  invited: true, sources: {},
  person: { id: 'p-test', name: 'Test Person', institution: 'Example Lab', handle: '' },
  facets: { intent: [{ en: 'Meet people building eval tools', zh: '认识做评测工具的人' }], interest: [], taste: [], skills: [], tools: [], repos: [] },
};

async function page({ embedded = false, postMessage } = {}) {
  const listeners = {}, navigations = [], posted = [];
  const app = {
    innerHTML: '', addEventListener: (type, fn) => { listeners[type] = fn; },
    removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
  };
  const location = {
    search: embedded ? '?in=1' : '', hash: '', origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context',
    replace: url => navigations.push(url),
  };
  Object.defineProperty(location, 'href', { get: () => 'https://www.neu.rip/context', set: url => navigations.push(url) });
  const document = {
    documentElement: { lang: '', classList: { add() {} } },
    getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false },
    createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const sessionStorage = new Store(), localStorage = new Store();
  const fetch = async url => ({ ok: true, status: 200, json: async () => (String(url).startsWith('/me') ? ME : {}) });
  // the page's global object is its window
  const window = vm.createContext({
    document, location, sessionStorage, localStorage, fetch, AbortController,
    matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
    addEventListener() {}, scrollTo() {}, scrollY: 0, setTimeout, clearTimeout, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window;
  window.parent = embedded ? { postMessage: postMessage || ((m, o) => posted.push([m, o])) } : window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  assert.match(app.innerHTML, /Test Person|Context/, 'the page is drawn from /me');
  const button = attrs => ({ dataset: attrs.dataset || {}, hasAttribute: n => n in (attrs.has || {}) });
  const click = b => listeners.click({ target: { hasAttribute: () => false, closest: sel => (sel === 'button' ? b : null) }, preventDefault() {} });
  return {
    navigations, posted, sessionStorage,
    // Enter in a site box: <input data-site="linkedin">
    enterId: (site, value) => listeners.keydown({ key: 'Enter', isComposing: false, metaKey: false, ctrlKey: false, target: { id: 'site-' + site, value, dataset: { site } }, preventDefault() {} }),
    // the last step, then its Confirm
    confirm: () => { click(button({ dataset: { step: '3' } })); click(button({ has: { 'data-next': 1 } })); },
  };
}

test('/context on its own: Confirm with a typed ID goes back to the chat at /, the link kept for its box', async () => {
  const p = await page();
  p.enterId('linkedin', 'someone-test');
  assert.deepEqual(p.navigations, []);
  assert.doesNotThrow(() => p.confirm());
  assert.deepEqual(p.navigations, ['/']);
  assert.equal(p.sessionStorage.getItem('nr-say'), 'https://linkedin.com/in/someone-test');
});

test('/context as the chat page panel: Confirm closes the panel, the page is not left', async () => {
  const p = await page({ embedded: true });
  p.enterId('github', 'someone-test');
  p.confirm();
  assert.equal(JSON.stringify(p.posted), JSON.stringify([[{ nr: 'close' }, 'https://www.neu.rip']]));
  assert.deepEqual(p.navigations, []);
  assert.equal(p.sessionStorage.getItem('nr-say'), 'https://github.com/someone-test');
});

test('/context as a panel whose parent cannot be told: Confirm goes back to / instead', async () => {
  const p = await page({ embedded: true, postMessage: () => { throw new Error('detached'); } });
  p.enterId('x', 'someone_test');
  assert.doesNotThrow(() => p.confirm());
  assert.deepEqual(p.navigations, ['/']);
});
