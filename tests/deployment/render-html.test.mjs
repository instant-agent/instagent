import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-25, the user ("Yes, build it"): a report given as HTML becomes one PNG, for the project hub's render_report_image.
// The worker imports the browser binding, so the method is run here from its own source over a page that records.
const src = readFileSync(new URL('../../card-render/index.js', import.meta.url), 'utf8');
const a = src.indexOf('\n  async html(html, o = {}, remoteLogContext = undefined) {'), b = src.indexOf('\n  }\n', a);
assert.ok(a > 0 && b > a);
const body = src.slice(src.indexOf('{\n', a) + 1, b);
const [, max, tall] = src.match(/const HTML_MAX = ([\d.e]+), HTML_TALL = (\d+);/);

for (const [method, args] of [['html', ['<p>fixture</p>']], ['sheet', ['abcdef1234']]]) {
  test(method + ' releases the reusable browser when a page cannot be allocated', async () => {
    const events = [], failure = new Error('page allocation failed');
    const browser = { async newPage() { throw failure; }, async disconnect() { events.push('disconnect'); } };
    const methods = src.slice(src.indexOf('export class Render'), src.indexOf('export default observeWorker')).replace('export class', 'class');
    const Render = new Function('WorkerEntrypoint', 'getBrowser', 'HTML_MAX', 'HTML_TALL', methods + '\nreturn Render;')(
      class { constructor(_ctx, env) { this.env = env; } }, async () => browser, +max, +tall);
    const render = new Render({}, { PUBLIC_ORIGIN: "https://fixture.example" });
    await assert.rejects(render[method](...args), e => e === failure);
    assert.deepEqual(events, ['disconnect']);
  });
}

function setup(fullHeight = 1234) {
  const log = [], requests = [];
  let onRequest = null;
  const page = {
    setJavaScriptEnabled: async (v) => log.push(['js', v]), setRequestInterception: async (v) => log.push(['intercept', v]),
    on: (ev, fn) => { if (ev === 'request') onRequest = fn; },
    setViewport: async (v) => log.push(['viewport', v]), setContent: async (h, o) => log.push(['content', h.length, o.timeout]),
    evaluate: async (fn) => String(fn).includes('scrollHeight') ? fullHeight : undefined,
    screenshot: async (o) => { log.push(['shot', o]); return new Uint8Array(10); }, close: async () => log.push(['close']),
  };
  const browser = { newPage: async () => page, disconnect: () => log.push(['disconnect']) };
  const run = new (async () => {}).constructor('getBrowser', 'HTML_MAX', 'HTML_TALL', 'html', 'o = {}', 'remoteLogContext = undefined', body).bind({ env: {} }, async () => browser, +max, +tall);
  const ask = (url, type) => new Promise((res) => onRequest({ url: () => url, resourceType: () => type, continue: async () => res('continue'), abort: async () => res('abort') }));
  return { run, log, ask, requests };
}

test('a report is drawn whole, scripts off, at the asked width; the size comes back with the bytes', async () => {
  const { run, log } = setup(1234);
  const r = await run('<h1>Report</h1>', { width: 640 });
  assert.deepEqual([r.width, r.height, r.css_width, r.css_height, r.bytes, r.cut], [1280, 2468, 640, 1234, 10, undefined]);
  assert.deepEqual(log[0], ['js', false]);
  assert.deepEqual(log.find((x) => x[0] === 'viewport')[1], { width: 640, height: 64, deviceScaleFactor: 2 });
  assert.deepEqual(log.find((x) => x[0] === 'shot')[1], { type: 'png', clip: { x: 0, y: 0, width: 640, height: 1234 } });
  assert.deepEqual(log.slice(-2), [['close'], ['disconnect']]);
});

test('limits: width 400 to 1200, at most 3000 px tall and said so, 200 KB of HTML, never empty', async () => {
  assert.equal((await setup().run('<p>x</p>', { width: 50 })).css_width, 400);
  assert.equal((await setup().run('<p>x</p>', { width: 5000, scale: 9 })).width, 2400);
  const long = await setup(9000).run('<p>x</p>');
  assert.deepEqual([long.css_height, long.cut, long.full_height, long.css_width], [3000, true, 9000, 800]);
  await assert.rejects(setup().run('x'.repeat(200001)), /html too large \(200 KB at most\)/);
  await assert.rejects(setup().run('   '), /no html/);
});

test('the page fetches pictures, fonts and style sheets over https and nothing else', async () => {
  const { run, ask } = setup();
  await run('<p>x</p>');
  assert.equal(await ask('https://example.org/a.png', 'image'), 'continue');
  assert.equal(await ask('https://fonts.example/f.woff2', 'font'), 'continue');
  assert.equal(await ask('data:image/png;base64,AAAA', 'image'), 'continue');
  for (const [u, t] of [['http://example.org/a.png', 'image'], ['https://example.org/x.js', 'script'], ['https://example.org/api', 'xhr'], ['https://example.org/', 'document'], ['http://169.254.169.254/latest', 'fetch'], ['file:///etc/passwd', 'image']]) assert.equal(await ask(u, t), 'abort', u);
});
