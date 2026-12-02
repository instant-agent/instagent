// 11-29: a /context tab left open with "Add connectors" (the mcp block) expanded asked /api/connect {"op":"status"} every
// ~2 s for over half an hour. Opening the block asks for the status and repaints; the repaint draws the block open again,
// and a browser fires `toggle` for a <details open> put into the page, so the handler asked again, round after round.
// The page's own scripts, run as in context-go-home.test.mjs; the stand-in app fires `toggle` the way a browser does
// when what is drawn puts the mcp block in open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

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
  facets: { intent: [{ en: 'Meet people building eval tools', zh: '认识做评测工具的人' }], interest: [], taste: [], skills: [], tools: [], repos: [] },
};
const MCP_OPEN = /<details[^>]*data-blk="mcp"[^>]* open/;

async function page() {
  const listeners = {}, status = [];
  let drawn = '';
  const app = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
  };
  // a browser queues `toggle` for a <details open> that a repaint puts into the page
  Object.defineProperty(app, 'innerHTML', {
    get: () => drawn,
    set: (v) => { drawn = String(v); if (MCP_OPEN.test(drawn) && listeners.toggle) setImmediate(() => listeners.toggle({ target: { dataset: { blk: 'mcp' }, open: true } })); },
  });
  const location = { search: '', hash: '', origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context', replace() {} };
  Object.defineProperty(location, 'href', { get: () => 'https://www.neu.rip/context', set() {} });
  const document = {
    documentElement: { lang: '', classList: { add() {} } },
    getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false },
    createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const fetch = async (url, opt = {}) => {
    if (String(url) === '/api/connect' && /"op":"status"/.test(String(opt.body || ''))) status.push(Date.now());
    return { ok: true, status: 200, json: async () => (String(url).startsWith('/me') ? ME : String(url) === '/api/connect' ? { connections: [] } : {}) };
  };
  const window = vm.createContext({
    document, location, sessionStorage: new Store(), localStorage: new Store(), fetch, AbortController,
    matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
    addEventListener() {}, scrollTo() {}, scrollY: 0, setTimeout, clearTimeout, setInterval, clearInterval, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window;
  window.parent = window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  assert.ok(listeners.toggle, 'the page listens for toggle');
  return {
    status, drawn: () => drawn,
    // the person taps the block's summary: the browser flips it and fires toggle
    toggle: (open) => listeners.toggle({ target: { dataset: { blk: 'mcp' }, open } }),
  };
}

test('opening "Add connectors" asks for the status once, however often the page repaints', async () => {
  const p = await page();
  const before = p.status.length;
  p.toggle(true);
  await settle(200);
  assert.equal(p.status.length - before, 1, 'one status request, not one per repaint');
  assert.match(p.drawn(), MCP_OPEN, 'the block stays open after the repaint');
});

test('closing it asks nothing; opening it again asks once more', async () => {
  const p = await page();
  p.toggle(true);
  await settle(200);
  const opened = p.status.length;
  p.toggle(false);
  await settle(50);
  // the browser closes the block itself; the page only notes it, so nothing is asked or repainted
  assert.equal(p.status.length, opened, 'closing does not ask');
  p.toggle(true);
  await settle(200);
  assert.equal(p.status.length, opened + 1);
});
