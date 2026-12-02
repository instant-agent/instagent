import * as logging from '../../relink-relay/live/observability.js';
import { publicHttpUrl } from '../../relink-relay/live/public-fetch.js';
import test from 'node:test';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public-page.js', import.meta.url), 'utf8');
const URL_HOME = 'https://qishaoxuan.github.io/';
const TEXT = '齐少轩的个人简历。前端研发、AI 应用、复杂 B 端平台建设、开源项目与工程实践。'.repeat(4);

function setup({ gotoError, waitError, finalUrl = URL_HOME, status = 200, html, launch, timers = {} } = {}) {
  const calls = [], frame = {}, handlers = {};
  let document = { body: { innerText: '' }, documentElement: { outerHTML: '<html><body><div id="root"></div></body></html>' } };
  const page = {
    async setRequestInterception(on) { calls.push(['intercept', on]); },
    on(event, fn) { handlers[event] = fn; },
    mainFrame: () => frame,
    async goto(url, options) {
      calls.push(['goto', url, options]);
      if (gotoError) throw gotoError;
      // The browser executes the site's script after receiving its empty initial document.
      document = { body: { innerText: TEXT }, documentElement: { outerHTML: html || `<html><body><main>${TEXT}</main></body></html>` } };
      return { status: () => status };
    },
    async waitForFunction(fn, options) {
      calls.push(['wait', options]);
      if (waitError) throw waitError;
      assert.equal(vm.runInNewContext(`(${fn})()`, { document }), true);
    },
    url: () => finalUrl,
    async evaluate(fn) { return vm.runInNewContext(`(${fn})()`, { document }); },
    async content() { calls.push(['content']); return document.documentElement.outerHTML; },
  };
  const browser = { async newPage() { calls.push(['page']); return page; }, async close() { calls.push(['close']); } };
  const puppeteer = { async launch(binding, options) { calls.push(['launch', binding, options]); return launch ? launch(browser) : browser; } };
  const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity, puppeteer, publicHttpUrl, URL, setTimeout: timers.setTimeout || setTimeout, clearTimeout: timers.clearTimeout || clearTimeout });
  const readPublicPage = vm.runInContext(`(() => { ${source.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return readPublicPage; })()`, context);
  function request(url, { method = 'GET', top = false } = {}) {
    const outcome = [];
    handlers.request({ url: () => url, method: () => method, isNavigationRequest: () => top, frame: () => frame,
      continue: async () => { outcome.push('continue'); }, abort: async reason => { outcome.push(reason); } });
    return outcome;
  }
  return { readPublicPage, calls, request, browser, env: { BROWSER: 'fixture-browser' } };
}

test('public page returns JavaScript-rendered HTML and closes its isolated browser', async () => {
  const h = setup();
  const result = await h.readPublicPage(h.env, URL_HOME);
  assert.match(result.html, /复杂 B 端平台建设/);
  assert.equal(result.url, URL_HOME);
  assert.deepEqual(h.calls.find(([kind]) => kind === 'intercept'), ['intercept', true]);
  assert.equal(h.calls.filter(([kind]) => kind === 'close').length, 1);
  assert.equal(h.calls.find(([kind]) => kind === 'goto')[2].timeout, 20000);
  assert.equal(h.calls.find(([kind]) => kind === 'wait')[1].timeout, 10000);
  const guardrails = h.calls.find(([kind]) => kind === 'launch')[2].guardrails;
  assert.deepEqual(Array.from(guardrails.allowedDomains), ['qishaoxuan.github.io']);
  assert.deepEqual(Array.from(guardrails.allowedDomainSets), ['common-cdns']);
});

test('unsafe targets and missing browser fail before a browser is launched', async () => {
  for (const url of ['http://example.com', 'https://user:pass@example.com', 'https://localhost/', 'https://localhost./', 'https://localhost.localdomain/', 'https://printer.local/',
    'https://127.0.0.1/', 'https://2130706433/', 'https://0x7f000001/', 'https://192.168.1.3/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://example.com:8443/']) {
    const h = setup();
    await assert.rejects(h.readPublicPage(h.env, url), /public_page_bad_url/);
    assert.equal(h.calls.length, 0);
  }
  const h = setup();
  await assert.rejects(h.readPublicPage({}, URL_HOME), /public_page_no_browser/);
  assert.equal(h.calls.length, 0);
});

test('navigation failures, body timeouts and oversized documents always close the browser', async () => {
  for (const options of [{ gotoError: new Error('navigation timeout') }, { waitError: new Error('body timeout') },
    { status: 403 }, { html: 'x'.repeat(2 * 1024 * 1024 + 1) }, { finalUrl: 'https://elsewhere.example/' }]) {
    const h = setup(options);
    await assert.rejects(h.readPublicPage(h.env, URL_HOME));
    assert.equal(h.calls.filter(([kind]) => kind === 'close').length, 1);
    assert.equal(h.calls.filter(([kind]) => kind === 'content').length, 0);
  }
});

test('request interception blocks private resources, writes and cross-origin top-level redirects', async () => {
  const h = setup();
  await h.readPublicPage(h.env, URL_HOME);
  for (const [url, options] of [
    ['https://127.0.0.1/admin', {}], ['https://metadata.internal/', {}], ['file:///etc/passwd', {}],
    ['http://qishaoxuan.github.io/script.js', {}], ['https://qishaoxuan.github.io/api', { method: 'POST' }],
    ['https://elsewhere.example/', { top: true }],
  ]) assert.deepEqual(h.request(url, options), ['blockedbyclient']);
  assert.deepEqual(h.request('https://qishaoxuan.github.io/assets/app.js'), ['continue']);
  assert.deepEqual(h.request('https://cdn.example/assets/app.js'), ['continue']);
  assert.deepEqual(h.request('https://qishaoxuan.github.io/about', { top: true }), ['continue']);
});

test('request interception applies the caller’s path scope to same-host navigation', async () => {
  const home = new URL('/~alice/', URL_HOME).href;
  const h = setup({ finalUrl: home });
  await h.readPublicPage(h.env, home, { validate(url) {
    if (!url.pathname.startsWith('/~alice/')) throw new Error('outside verified path');
  } });
  assert.deepEqual(h.request(new URL('/~bob/about', home).href, { top: true }), ['blockedbyclient']);
  assert.deepEqual(h.request(new URL('about', home).href, { top: true }), ['continue']);
});

test('a browser launched after its deadline is still closed', async () => {
  let finishLaunch;
  const h = setup({ launch: browser => new Promise(resolve => { finishLaunch = () => resolve(browser); }),
    timers: { setTimeout: fn => setTimeout(fn, 0), clearTimeout } });
  await assert.rejects(h.readPublicPage(h.env, URL_HOME), /public_page_launch_timeout/);
  finishLaunch();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.calls.filter(([kind]) => kind === 'close').length, 1);
});
