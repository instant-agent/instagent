// 11-30, the user: "移动端中点击后会打开新的标签页…体验不友好"; "谷歌连接成功后，当前无法返回页面"; "connector 连接成功后，对应开关一直
// 处在闪烁状态…是 loading 还是打开". The /context page's own scripts, run as in context-mcp-toggle.test.mjs: a phone goes to the
// sign-in in this tab with the way back to /context?conn=<row>; a computer keeps the small window, also told the way back;
// a row being connected is not drawn as on; coming back reads the status and the row ends connected or off, not busy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async (n = 60) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

class Store {
  data = new Map();
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}
// a made-up invitee, as /me gives one
const ME = {
  invited: true, sources: {},
  person: { id: 'p-test', name: 'Test Person', institution: 'Example Lab', handle: '' },
  facets: { intent: [], interest: [], taste: [], skills: [], tools: [], repos: [] },
};
const SIGN_IN = 'https://connect.example/c/abcdefghjkmn';

async function page({ ua, search = '', hash = '', connected = [] }) {
  const listeners = {}, docListeners = {}, winListeners = {}, asked = [], opened = [];
  let drawn = '', href = `https://www.neu.rip/context${search}${hash}`, replaced = null;
  const app = { addEventListener: (type, fn) => { listeners[type] = fn; }, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [] };
  Object.defineProperty(app, 'innerHTML', { get: () => drawn, set: (v) => { drawn = String(v); } });
  const location = { search, hash, origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context', replace() {} };
  Object.defineProperty(location, 'href', { get: () => href, set: (v) => { href = String(v); } });
  const document = {
    documentElement: { lang: '', classList: { add() {} } }, visibilityState: 'visible',
    getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false },
    createElement: () => ({ getContext: () => null }), addEventListener: (type, fn) => { docListeners[type] = fn; },
  };
  const state = { connected: [...connected] };
  const fetch = async (url, opt = {}) => {
    const body = String(opt.body || '');
    if (String(url) === '/api/connect') asked.push(JSON.parse(body));
    const out = String(url).startsWith('/me') ? ME
      : String(url) === '/api/connect' && /"op":"status"/.test(body) ? { connections: state.connected.map(provider => ({ provider, ok: true })) }
      : String(url) === '/api/connect' && /"op":"link"/.test(body) ? { url: SIGN_IN }
      : {};
    return { ok: true, status: 200, json: async () => out };
  };
  const popup = { closed: false, close() { this.closed = true; }, location: { set href(v) { popup.url = v; } } };
  const window = vm.createContext({
    document, location, sessionStorage: new Store(), localStorage: new Store(), fetch,
    history: { replaceState: (_, __, url) => { replaced = url; } },
    matchMedia: () => ({ matches: false }), navigator: { userAgent: ua },
    open: (...a) => { opened.push(a); return popup; },
    addEventListener: (type, fn) => { winListeners[type] = fn; }, scrollTo() {}, scrollY: 0,
    // the sign-in window's 2 s poll is kept, not run: each test drives the return itself
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window; window.parent = window; window.top = window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  const row = (k) => (drawn.match(new RegExp(`<button[^>]*data-mcpgo="${k}"[^>]*>[\\s\\S]*?</button>`)) || [''])[0];
  return {
    state, asked, opened, popup, row, drawn: () => drawn, href: () => href, replaced: () => replaced,
    tap: async (k) => { listeners.click({ target: { closest: (sel) => (sel === 'button' ? { dataset: { mcpgo: k }, hasAttribute: () => false } : null), hasAttribute: () => false, classList: { contains: () => false } } }); await settle(); },
    pageshow: async (persisted) => { winListeners.pageshow({ persisted }); await settle(); },
    back: async () => { docListeners.visibilitychange(); await settle(); },
  };
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

test('back from the sign-in at /context?conn=google: connected, not busy, and the address loses ?conn', async () => {
  const p = await page({ ua: IPHONE, search: '?conn=google', hash: '#context', connected: ['google'] });
  assert.doesNotMatch(p.row('google'), /data-busy/);
  assert.match(p.row('google'), /aria-pressed="true"/);
  assert.equal(p.replaced(), '/context#context');
});

test('back without connecting (cancelled): the row is off, not left busy', async () => {
  const p = await page({ ua: IPHONE, search: '?conn=google', hash: '#context' });
  assert.doesNotMatch(p.row('google'), /data-busy/);
  assert.match(p.row('google'), /aria-pressed="false"/);
});

test('a Luma link pasted under Apple Calendar: back on the page, Luma is on and the page says so', async () => {
  const p = await page({ ua: IPHONE, search: '?conn=ics', hash: '#context', connected: ['luma_ics'] });
  assert.doesNotMatch(p.row('ics'), /data-busy/);
  assert.match(p.row('ics'), /aria-pressed="false"/);
  assert.match(p.row('luma'), /aria-pressed="true"/);
  assert.match(p.drawn(), /Luma 的日历|Luma calendar/);
});

test('a calendar link under Apple Calendar: Apple Calendar is on, no word about Luma', async () => {
  const p = await page({ ua: IPHONE, search: '?conn=ics', hash: '#context', connected: ['ics'] });
  assert.match(p.row('ics'), /aria-pressed="true"/);
  assert.match(p.row('luma'), /aria-pressed="false"/);
  assert.doesNotMatch(p.drawn(), /Luma 的日历|Luma calendar/);
});

test('Luma on from a pasted link alone: switching it off asks to disconnect Luma, which takes the link too', async () => {
  const p = await page({ ua: IPHONE, search: '?conn=ics', hash: '#context', connected: ['luma_ics'] });
  p.state.connected = [];
  await p.tap('luma');
  assert.ok(p.asked.some((b) => b.op === 'off' && b.what === 'luma'));
  assert.match(p.row('luma'), /aria-pressed="false"/);
});

test('a switch on this page signs in nowhere: the row says its setup link comes in the chat (12-01)', async () => {
  for (const ua of [IPHONE, MAC]) {
    const p = await page({ ua, hash: '#context' });
    await p.tap('google');
    assert.equal(p.opened.length, 0, 'no window');
    assert.doesNotMatch(String(p.href() || ''), /connect|oauth|accounts\./, 'the page is not left for a sign-in');
    assert.match(p.row('google'), /aria-pressed="true"/);
    assert.match(p.row('google'), /setup link comes in the chat|配置链接会在对话中发出/);
    await p.tap('google');
    assert.match(p.row('google'), /aria-pressed="false"/);
  }
});
