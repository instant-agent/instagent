// 11-29 (docs/INVITEE-CONTEXT.md §6): an invited person's /context shows the contacts we found for them masked, in full
// only on their tap, asks "mine / not mine", and Confirm on the first step is their yes to the invitation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
class Store { data = new Map(); getItem(k) { return this.data.has(k) ? this.data.get(k) : null; } setItem(k, v) { this.data.set(k, String(v)); } removeItem(k) { this.data.delete(k); } }

// fictional invitee: one address the invitation went to, one found on their homepage
const meOf = () => ({
  invited: true, sources: {},
  person: { id: 'p-test', name: 'Test Person', institution: 'Example Lab', handle: '' },
  facets: { intent: [], interest: [], taste: [], skills: [], tools: [], repos: [] },
  invitee: { status: 'opened', accepted: false, seeded: false, items: [
    { ref: 'r1', kind: 'email', masked: 't•••@lab.example', sources: ['portal'], invite: true, decision: '' },
    { ref: 'r2', kind: 'email', masked: 't•••@home.example', sources: ['homepage'], invite: false, decision: '' },
  ] },
});

async function page({ local = {}, facets = null } = {}) {
  const listeners = {}, calls = [];
  const app = { innerHTML: '', addEventListener: (type, fn) => { listeners[type] = fn; }, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [] };
  const location = { search: '', hash: '', origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context', replace() {} };
  Object.defineProperty(location, 'href', { get: () => 'https://www.neu.rip/context', set() {} });
  const document = {
    documentElement: { lang: '', classList: { add() {} } }, getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false }, createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const ME = meOf();
  if (facets) ME.facets = facets;
  let seeded = false;   // the relay holds the contacts only once they were given to their agent
  const answers = {
    '/api/invitee/reveal': b => ({ ref: b.ref, kind: 'email', value: b.ref === 'r1' ? 'test@lab.example' : 'test@home.example' }),
    '/api/invitee/decide': b => ({ ref: b.ref, decision: b.yes ? 'confirmed' : 'rejected' }),
    '/api/invitee/accept': () => (seeded = true, { invitee: { status: 'accepted', accepted: true, seeded: true }, seed: 'done' }),
    '/api/self': b => (b.share_list ? { share: { items: !seeded ? [] : [{ key: 'contact:email:test@lab.example', title: 'test@lab.example', kind: 'contact', contact: 'email', in: ['given: invite'], mode: 'ask', seed: { origin: 'invite', status: 'candidate', primary: true } }], requests: [] } } : {}),
  };
  const localStorage = new Store();
  for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
  const fetch = async (url, init = {}) => {
    const u = String(url), body = init.body ? JSON.parse(init.body) : {};
    calls.push([u, body]);
    const d = u.startsWith('/me') ? ME : answers[u] ? answers[u](body) : {};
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
  return { app, calls, ME, click, button, localStorage };
}

test('the contacts found for them stay masked until they tap, and their answer goes back', async () => {
  const p = await page();
  await p.click(p.button({ dataset: { step: '1' } }));
  assert.match(p.app.innerHTML, /t•••@lab\.example/);
  assert.match(p.app.innerHTML, /<section class="card docs one contacts">(?:<div class="shsub">)?<h2 class="sub">(联系方式|Contact)<\/h2>[^]*t•••@lab\.example/, 'contacts are a group of their own');
  assert.doesNotMatch(p.app.innerHTML, /test@lab\.example/);
  assert.match(p.app.innerHTML, /data-crev="r1"/);
  await p.click(p.button({ dataset: { crev: 'r1' } }));
  assert.match(p.app.innerHTML, /test@lab\.example/);
  assert.doesNotMatch(p.app.innerHTML, /test@home\.example/, 'only the one they asked for');
  await p.click(p.button({ dataset: { cdec: 'r2', yes: '0' } }));
  assert.deepEqual(p.calls.find(([u]) => u === '/api/invitee/decide')[1], { ref: 'r2', yes: false });
  assert.doesNotMatch(p.app.innerHTML, /t•••@home\.example/, 'a "not mine" leaves the list');
});

test('Confirm on the first step accepts the invitation once; the seeded contacts then come from their agent', async () => {
  const p = await page({ local: { 'nr-terms': '1' } });
  await p.click(p.button({ has: { 'data-next': 1 } }));
  await p.click(p.button({ dataset: { step: '0' } }));
  await p.click(p.button({ has: { 'data-next': 1 } }));
  assert.equal(p.calls.filter(([u]) => u === '/api/invitee/accept').length, 1);
  assert.ok(p.calls.some(([u, b]) => u === '/api/self' && b.share_list === true), 'their agent\'s list is read again');
  await p.click(p.button({ dataset: { step: '1' } }));
  assert.match(p.app.innerHTML, /test@lab\.example/);
  assert.match(p.app.innerHTML, /data-cconf="contact:email:test@lab\.example"/, 'still asked whether it is theirs');
  // where it came from, in words, never the relay's own label (11-29 staging walk: "given: invite" was shown as it is)
  assert.doesNotMatch(p.app.innerHTML, /given: invite/);
  assert.match(p.app.innerHTML, /(来自你的邀请|From your invitation)/);
});

test('the page keeps its own choices under its own key, apart from the chat page\'s location switch', async () => {
  const facets = { intent: [], interest: [{ en: 'Agents', zh: '智能体', from: 'Homepage', u: 'https://ann.example/' }], taste: [], skills: [], tools: [], repos: [] };
  // a map this page once wrote over nr-share moves to its own key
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
