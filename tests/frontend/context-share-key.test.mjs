// The settings page keeps its per-source share choices under its own localStorage key (nr-share-items), apart from
// the chat page's location switch (nr-share).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
class Store { data = new Map(); getItem(k) { return this.data.has(k) ? this.data.get(k) : null; } setItem(k, v) { this.data.set(k, String(v)); } removeItem(k) { this.data.delete(k); } }

const meOf = () => ({
  personal: true, sources: {},
  person: { id: 'p-test', name: 'Test Person', institution: 'Example Lab', handle: '' },
  facets: { intent: [], interest: [], taste: [], skills: [], tools: [], repos: [] },
});

async function page({ local = {}, facets = null } = {}) {
  const listeners = {};
  const app = { innerHTML: '', addEventListener: (type, fn) => { listeners[type] = fn; }, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [] };
  const location = { search: '', hash: '', origin: 'https://www.example.com', hostname: 'www.example.com', port: '', protocol: 'https:', pathname: '/context', replace() {} };
  Object.defineProperty(location, 'href', { get: () => 'https://www.example.com/context', set() {} });
  const document = {
    documentElement: { lang: '', classList: { add() {} } }, getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false }, createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const ME = meOf();
  if (facets) ME.facets = facets;
  const localStorage = new Store();
  for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
  const fetch = async (url, init = {}) => {
    const u = String(url), body = init.body ? JSON.parse(init.body) : {};
    const d = u.startsWith('/me') ? ME : u === '/api/self' && body.share_list ? { share: { items: [], requests: [] } } : {};
    return { ok: true, status: 200, json: async () => d };
  };
  const window = vm.createContext({
    document, location, sessionStorage: new Store(), localStorage, fetch, AbortController,
    matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
    addEventListener() {}, scrollTo() {}, scrollY: 0, setTimeout, clearTimeout, setInterval, clearInterval, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window; window.parent = window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  const button = attrs => ({ dataset: attrs.dataset || {}, hasAttribute: n => n in (attrs.has || {}) });
  const click = async b => { listeners.click({ target: { hasAttribute: () => false, closest: sel => (sel === 'button' ? b : null), classList: { contains: () => false } }, preventDefault() {} }); await settle(); };
  return { app, click, button, localStorage };
}

test('the page keeps its own choices under its own key, apart from the chat page\'s location switch', async () => {
  const facets = { intent: [], interest: [{ en: 'Agents', zh: '智能体', from: 'Homepage', u: 'https://ann.example/' }], taste: [], skills: [], tools: [], repos: [] };
  // a map an older page wrote over nr-share moves to its own key
  const p = await page({ local: { 'nr-share': '{"https://ann.example/":"ask"}' }, facets });
  await p.click(p.button({ dataset: { step: '1' } }));
  assert.equal(p.localStorage.getItem('nr-share'), null);
  assert.equal(p.localStorage.getItem('nr-share-items'), '{"https://ann.example/":"ask"}');
  // the chat page's own value stays as it is
  const q = await page({ local: { 'nr-share': 'on' }, facets });
  await q.click(q.button({ dataset: { step: '1' } }));
  await q.click(q.button({ dataset: { share: 'https://ann.example/', v: 'ask' } }));
  assert.equal(q.localStorage.getItem('nr-share'), 'on');
  assert.equal(JSON.parse(q.localStorage.getItem('nr-share-items'))['https://ann.example/'], 'ask');
});
