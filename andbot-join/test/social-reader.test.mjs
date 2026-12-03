import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { runReader } from '../reader-cf.js';

const LINKEDIN = 'https://www.linkedin.com/in/fixture/';
const X = 'https://x.com/fixture';

// JSON snapshots describe nodes and their selector results. The browser evaluators still run against these nodes.
function element(snapshot = {}, parent = null) {
  const node = {
    ...snapshot.attrs,
    innerText: snapshot.text || '',
    childNodes: (snapshot.textNodes || []).map((textContent) => ({ nodeType: 3, textContent })),
    getClientRects: () => snapshot.hidden ? [] : [{}],
    getAttribute: (name) => snapshot.attrs?.[name] ?? null,
    closest: (selector) => snapshot.scope?.[selector] ? element(snapshot.scope[selector]) : snapshot.closest?.includes(selector) ? parent : null,
    querySelector: (selector) => node.querySelectorAll(selector)[0] || null,
    querySelectorAll: (selector) => (snapshot.nodes?.[selector] || []).map((child) => elementFor(child)),
  };
  const children = new Map();
  function elementFor(child) {
    if (!children.has(child)) children.set(child, element(child, node));
    return children.get(child);
  }
  return node;
}

class FixturePage extends EventEmitter {
  constructor(routes) { super(); this.routes = routes; this.visits = []; }
  async goto(url) {
    assert.ok(this.routes[url], `No navigation fixture for ${url}`);
    this.visits.push(url);
    this.address = this.routes[url].redirect || url;
    this.fixture = this.routes[url];
    for (const response of this.fixture.responses || []) this.emit('response', response);
    if (this.fixture.gotoError) throw this.fixture.gotoError;
    const status = this.fixture.status || 200;
    return { status: () => status, ok: () => status < 300, headers: () => ({}) };
  }
  url() { return this.address; }
  async setCookie() {}
  async close() {}
  async evaluate(fn, ...args) {
    if (typeof args[0] === 'string') return this.fixture.pictures || [];
    const document = { ...element(this.fixture.dom), title: this.fixture.title, body: element({ text: this.fixture.body }) };
    const window = { scrollBy() {} };
    // Puppeteer serializes callbacks into the browser context. Run the same JS with the fixture's globals.
    const run = Function('document', 'window', 'setTimeout', 'args', `return (${fn})(...args)`);
    return run(document, window, (done) => done(), args);
  }
}

test('Join challenges pause all active lines for LinkedIn and X', async () => {
  for (const [site, url, status] of [['linkedin', LINKEDIN, 999], ['x', X, 429]]) {
    const paused = [], jobs = [{ draft: 'fixture', iid: '1', site, url }];
    const queue = {
      giveUp: async () => [], lease: async ({ line }) => ({ job: line === 'a' ? jobs.shift() : null }),
      pause: async (...args) => paused.push(args), unlease: async () => {},
    };
    const cookies = JSON.stringify({ [site]: [{ name: 'fixture', value: 'offline' }] });
    const env = {
      BROWSER: {}, READER_COOKIES: cookies, READER_COOKIES_B: cookies,
      DRAFT: { idFromName: (name) => name, get: () => queue },
    };
    const out = await runReader(env, {
      lanes: 1, idleMs: 0, openBrowser: async () => ({
        newPage: async () => new FixturePage({ [url]: { status } }), close: async () => {},
      }),
    });
    assert.deepEqual(paused, [[site, 12 * 3600e3, ['a', 'b']]]);
    assert.equal(out.log[0].challenge, true);
  }
});
