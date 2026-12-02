import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readPublicPage } from '../public-page.js';

const URL_HOME = 'https://rowan.example/';
const TEXT = '林松的虚构个人主页。记录读书笔记、城市散步路线和开源地图工具。'.repeat(4);
const realSetTimeout = setTimeout;

function setup({ gotoError, waitError, finalUrl = URL_HOME, status = 200, html, launch } = {}) {
  const calls = [], frame = {}, handlers = {};
  let document = { body: { innerText: '' }, documentElement: { outerHTML: '<html><body><div id="root"></div></body></html>' } };
  const page = {
    async setRequestInterception(on) { calls.push(['intercept', on]); },
    async setBypassServiceWorker(on) { calls.push(['bypass-service-worker', on]); },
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
  const launchBrowser = async (binding, options) => { calls.push(['launch', binding, options]); return launch ? launch(browser) : browser; };
  function request(url, { method = 'GET', top = false, wait = false, headers = {} } = {}) {
    const outcome = [];
    const done = handlers.request({ url: () => url, method: () => method, headers: () => headers, isNavigationRequest: () => top, frame: () => frame,
      continue: async () => { outcome.push('continue'); }, abort: async reason => { outcome.push(reason); },
      respond: async response => { outcome.push(response); } });
    return wait ? done.then(() => outcome) : outcome;
  }
  return {
    readPublicPage: (env, url, options) => readPublicPage(env, url, { ...options, launchBrowser }),
    calls, request, browser, env: { BROWSER: 'fixture-browser' },
  };
}

test('public page returns JavaScript-rendered HTML and closes its isolated browser', async () => {
  const h = setup();
  const result = await h.readPublicPage(h.env, URL_HOME);
  assert.match(result.html, /开源地图工具/);
  assert.equal(result.url, URL_HOME);
  assert.deepEqual(h.calls.find(([kind]) => kind === 'intercept'), ['intercept', true]);
  assert.equal(h.calls.filter(([kind]) => kind === 'close').length, 1);
  assert.equal(h.calls.find(([kind]) => kind === 'goto')[2].timeout, 20000);
  assert.equal(h.calls.find(([kind]) => kind === 'wait')[1].timeout, 10000);
  const guardrails = h.calls.find(([kind]) => kind === 'launch')[2].guardrails;
  assert.deepEqual(Array.from(guardrails.allowedDomains), ['rowan.example']);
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
    ['http://rowan.example/script.js', {}], ['https://rowan.example/api', { method: 'POST' }],
    ['https://elsewhere.example/', { top: true }],
  ]) assert.deepEqual(h.request(url, options), ['blockedbyclient']);
  assert.deepEqual(h.request('https://rowan.example/assets/app.js'), ['continue']);
  assert.deepEqual(h.request('https://cdn.example/assets/app.js'), ['continue']);
  assert.deepEqual(h.request('https://rowan.example/about', { top: true }), ['continue']);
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

test('a browser launched after its deadline is still closed', async t => {
  let finishLaunch;
  t.mock.method(globalThis, 'setTimeout', fn => realSetTimeout(fn, 0));
  const h = setup({ launch: browser => new Promise(resolve => { finishLaunch = () => resolve(browser); }) });
  await assert.rejects(h.readPublicPage(h.env, URL_HOME), /public_page_launch_timeout/);
  finishLaunch();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.calls.filter(([kind]) => kind === 'close').length, 1);
});

test('the local browser fulfils public resources through the local egress service', async t => {
  const h = setup();
  const url = 'https://rowan.example/assets/app.js';
  const localOrigin = 'http://127.0.0.1:8090';
  const env = { ...h.env, LOCAL_PUBLIC_FETCH_URL: localOrigin, LOCAL_PUBLIC_FETCH_KEY: 'fixture-key' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(target, localOrigin + '/fetch');
    const request = JSON.parse(options.body);
    assert.equal(request.url, url);
    assert.equal(request.method, 'GET');
    assert.equal(new Headers(request.headers).has('cookie'), false);
    assert.equal(new Headers(request.headers).has('authorization'), false);
    return new Response('const message = "fixture";', { headers: { 'content-type': 'text/javascript', 'set-cookie': 'fixture=1' } });
  });
  await h.readPublicPage(env, URL_HOME);
  assert.deepEqual(h.calls.find(([kind]) => kind === 'bypass-service-worker'), ['bypass-service-worker', true]);
  const [asset] = await h.request(url, { wait: true, headers: { cookie: 'private=fixture', authorization: 'Bearer fixture' } });
  assert.equal(asset.status, 200);
  assert.equal(asset.headers['set-cookie'], undefined);
  assert.match(new TextDecoder().decode(asset.body), /fixture/);
  assert.equal(fetchMock.mock.callCount(), 1);
});
