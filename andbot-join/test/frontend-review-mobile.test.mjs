// 11-30, the user's iPhone test of NeurIPS (neu.rip and the iMessage bot): the review page a NeurIPS bot sends carried
// AIE Shanghai's name in its link preview (B7), and five things on a phone (O5-O9). Fictional drafts throughout.
import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { profileOf, SITES, SHORT } from '../sites.js';
import { brandReviewHtml, pageBrand, NEURIPS_TITLE } from '../site/join/brand.mjs';
import { mountReview, profileOrder } from '../site/join/review.mjs';

const reviewHtml = await readFile(new URL('../site/join/review.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../site/join/review.css', import.meta.url), 'utf8');
const ogTitle = html => (html.match(/<meta property="og:title" content="([^"]*)">/) || [])[1];
const titleOf = html => (html.match(/<title>([^<]*)<\/title>/) || [])[1];

const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger('fixture', 'vm'), profileOf, SITES, SHORT, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Headers, Blob, AbortSignal, setTimeout, clearTimeout, btoa, atob, console,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } });
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { worker } = loadJoinWorker(context, '{ worker }');
// the static files as Cloudflare's asset binding sends them (immutable headers, an ETag of the plain file)
const assets = { fetch: async req => {
  const p = new URL(req.url).pathname;
  if (p === '/join/review') return new Response(reviewHtml, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"plain"' } });
  if (p === '/join/review.mjs') return new Response('export {}', { headers: { 'content-type': 'text/javascript' } });
  return new Response('not found', { status: 404 });
} };
const page = (url, method = 'GET') => worker.fetch(new Request(url, { method }), { ASSETS: assets }, { waitUntil() {} });

test('B7: the review page sent on neu.rip names NeurIPS in its title and link preview; AIE Shanghai\'s page is sent as it was', async () => {
  // what iMessage's preview fetches: the HTML of www.neu.rip/join/review (neu.rip passes it on from the Join worker)
  const nr = await page('https://www.neu.rip/join/review');
  assert.equal(nr.status, 200);
  const html = await nr.text();
  assert.equal(titleOf(html), NEURIPS_TITLE);
  assert.equal(ogTitle(html), NEURIPS_TITLE, 'the preview card says the same as the tab');
  assert.match(html, /<meta property="og:site_name" content="neu\.rip">/);
  assert.match(html, /<meta property="og:description" content="[^"]*NeurIPS 2026[^"]*">/);
  assert.match(html, /<link rel="icon" href="\/icons\/a-network\.svg"><link rel="apple-touch-icon" href="\/icons\/a-network-180\.png">/);
  assert.doesNotMatch(html, /aie\.sh|a-network-black/);
  assert.equal(nr.headers.get('etag'), null, 'a rewritten page is never revalidated against the plain file');
  assert.match(nr.headers.get('content-type'), /text\/html/);
  // a person's own address on neu.rip is the same site
  assert.equal(titleOf(await (await page('https://ada.neu.rip/join/review')).text()), NEURIPS_TITLE);
  // aie.and.bot (production's and the test environment's review) is untouched, byte for byte
  const aie = await page('https://aie.and.bot/join/review');
  assert.equal(await aie.text(), reviewHtml);
  assert.equal(aie.headers.get('etag'), '"plain"');
  // lab.and.bot: and.bot's own, as the page's script has said since 11-03
  const lab = await (await page('https://lab.and.bot/join/review')).text();
  assert.equal(titleOf(lab), 'and.bot'); assert.equal(ogTitle(lab), undefined);
  // other files go out as they are
  assert.equal(await (await page('https://www.neu.rip/join/review.mjs')).text(), 'export {}');
  assert.equal((await page('https://www.neu.rip/join/nothing')).status, 404);
});

test('B7: the brand by host, and the HTML rewrite on its own', () => {
  assert.equal(pageBrand('www.neu.rip').key, 'neurips'); assert.equal(pageBrand('neu.rip.').key, 'neurips');
  assert.equal(pageBrand('evil-neu.rip').key, 'andbot', 'only neu.rip itself and its subdomains');
  assert.equal(pageBrand('aie.and.bot').key, 'aie'); assert.equal(pageBrand('localhost').key, 'aie');
  assert.equal(pageBrand('lab.and.bot').key, 'andbot');
  assert.equal(brandReviewHtml(reviewHtml, 'aie.and.bot'), reviewHtml);
});

const productionConfigURL = new URL('../wrangler.toml', import.meta.url);
const stagingConfigURL = new URL('../wrangler.staging.toml', import.meta.url);
test('B7: production runs the worker for the review page, so lab.and.bot gets its title before any script runs', {
  skip: !existsSync(productionConfigURL) && !existsSync(stagingConfigURL) && 'Standalone excludes both deployment configs',
}, async () => {
  const toml = await readFile(productionConfigURL, 'utf8');
  const first = JSON.parse((toml.match(/^run_worker_first = (\[.*\])$/m) || [])[1] || '[]');
  for (const path of ['/join/api/*', '/join/review', '/join/review/', '/join/review.html']) assert.ok(first.includes(path), path);
  const staging = await readFile(stagingConfigURL, 'utf8');
  assert.match(staging, /^run_worker_first = true$/m, 'staging (neu.rip) runs the worker for every path');
});

// a mounted page on a host, its controller answering from a fictional draft
const draft = { id: '1234567890abcdef', token: 'a'.repeat(32) };
const hash = '#' + draft.id + '.' + draft.token;
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
async function mounted(hostname, { node = 'neurips-2026', lang = 'en', prefs = { reach: 'active', notify: 'digest', when: ['count'], mode: 'intro' } } = {}) {
  const data = { name: 'Ada Example', lang, node, aims: [], tiles: [], docs: [], prefs, items_done: 0, items_pending: 0, handle: 'ada', build: null };
  const fetchImpl = async (url, options = {}) => {
    if (url === '/api/identity/session') return Response.json({ error: 'session_required' }, { status: 401 });
    if (url.endsWith('/taste')) return Response.json({ aims: null });
    if (url.endsWith('/intro')) return Response.json({ intro: '' });
    if (url.endsWith('/review') && (options.method || 'GET') === 'GET') return Response.json(data);
    if (url.endsWith('/handle')) return Response.json({ ok: true, free: true });
    return Response.json({});
  };
  const listeners = new Map();
  const app = { innerHTML: '', setAttribute() {}, addEventListener: (name, fn) => listeners.set(name, fn), querySelector: () => null, querySelectorAll: () => [], scrollTo() {} };
  const fav = { href: '/join/icons/a-network-black.svg' };
  const doc = { getElementById: id => id === 'app' ? app : null, documentElement: {}, activeElement: null, title: 'a network@aie.sh', querySelector: sel => sel === 'link[rel="icon"]' ? fav : null };
  const win = { location: { hostname, hash, search: '', origin: 'https://' + hostname, replace() {} }, fetch: fetchImpl, history: { replaceState() {} },
    navigator: { languages: [lang === 'en' ? 'en-US' : 'zh-CN'] }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  const controller = mountReview({ document: doc, window: win }); await flush();
  const stepTo = async i => { listeners.get('click')({ target: { closest: sel => sel === 'button' ? { disabled: false, dataset: { step: String(i) } } : null } }); await flush(); return app.innerHTML; };
  return { app, doc, fav, stepTo, controller };
}

test('B7: on neu.rip the page itself says neu.rip (title, icon, header, the handle\'s address); on aie.and.bot it stays AIE\'s', async () => {
  const nr = await mounted('www.neu.rip');
  assert.equal(nr.doc.title, NEURIPS_TITLE); assert.equal(nr.fav.href, '/icons/a-network.svg');
  assert.match(nr.app.innerHTML, /<img class="logo" src="\/icons\/a-network\.svg" alt=""><span class="wordtext">neu\.rip<\/span>/);
  assert.match(nr.app.innerHTML, /<span class="sfx" aria-hidden="true">\.neu\.rip<\/span>/, 'a bot there is <handle>.neu.rip, not .and.bot');
  assert.doesNotMatch(nr.app.innerHTML, /and\.bot|aie\.sh/);
  nr.controller.destroy();
  const aie = await mounted('aie.and.bot', { node: 'aie-shanghai-2026', lang: 'zh' });
  assert.equal(aie.doc.title, 'a network@aie.sh'); assert.equal(aie.fav.href, '/join/icons/a-network-black.svg');
  assert.match(aie.app.innerHTML, /a-network-black\.svg/); assert.match(aie.app.innerHTML, /<span class="sfx" aria-hidden="true">\.and\.bot<\/span>/);
  aie.controller.destroy();
});

test('O5: Mode names the bot\'s address in plain words, in both languages', async () => {
  for (const [lang, said] of [['en', /Your bot's address <b>ada\.neu\.rip<\/b> · only you can open it/], ['zh', /你的 bot 地址 <b>ada\.neu\.rip<\/b> · 只有你能打开/]]) {
    const m = await mounted('www.neu.rip', { lang });
    const html = await m.stepTo(3);
    assert.match(html, said); assert.doesNotMatch(html, /A2A/);
    m.controller.destroy();
  }
  const src = await readFile(new URL('../site/join/review.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /A2A 节点|A2A node/, 'nowhere on the page');
});

test('O6: a chosen digest condition is filled with a tick; one not chosen keeps its own mark, unfilled', async () => {
  const m = await mounted('www.neu.rip', { prefs: { reach: 'active', notify: 'digest', when: ['count', 'breaks'], mode: 'intro' } });
  const html = await m.stepTo(3);
  const cond = k => (html.match(new RegExp(`<button type="button" class="cond" data-when="${k}" aria-pressed="(true|false)">(<svg[^]*?</svg>)`)) || []).slice(1);
  const [hourOn, hourMark] = cond('hour'), [countOn, countMark] = cond('count'), [breaksOn, breaksMark] = cond('breaks');
  assert.deepEqual([hourOn, countOn, breaksOn], ['false', 'true', 'true']);
  const tick = 'm5 12.5 4.5 4.5L19 7.5';
  assert.ok(countMark.includes(tick) && breaksMark.includes(tick), 'the chosen ones carry a tick');
  assert.ok(!hourMark.includes(tick), 'the other keeps its clock');
  // and more than a shade: the chosen one is filled in ink, its words the ink's opposite
  const on = (css.match(/\.cond\[aria-pressed="true"\]\{([^}]*)\}/) || [])[1] || '';
  assert.match(on, /background:var\(--ink\)/); assert.match(on, /color:var\(--ink-fg\)/);
  m.controller.destroy();
});

test('O7: at NeurIPS Scholar, GitHub, X and LinkedIn lead the Context sites in either language; AIE\'s order is as it was', async () => {
  for (const lang of ['en', 'zh']) assert.deepEqual(profileOrder(lang, true).slice(0, 4).map(p => p.k), ['scholar', 'github', 'x', 'linkedin']);
  assert.equal(profileOrder('zh', true).length, profileOrder('zh').length, 'every site still listed');
  assert.equal(profileOrder('zh')[0].k, 'xiaohongshu'); assert.equal(profileOrder('en')[0].k, 'linkedin');
  const rows = html => [...html.matchAll(/data-site="([a-z]+)"/g)].map(x => x[1]);
  const nr = await mounted('www.neu.rip', { lang: 'zh' });
  assert.deepEqual(rows(await nr.stepTo(2)).slice(0, 4), ['scholar', 'github', 'x', 'linkedin'], 'a Chinese page on neu.rip too');
  nr.controller.destroy();
  // a NeurIPS draft opened on lab.and.bot is NeurIPS's as well
  const lab = await mounted('lab.and.bot', { lang: 'zh' });
  assert.equal(rows(await lab.stepTo(2))[0], 'scholar');
  lab.controller.destroy();
  const aie = await mounted('aie.and.bot', { node: 'aie-shanghai-2026', lang: 'zh' });
  assert.deepEqual(rows(await aie.stepTo(2)), profileOrder('zh').map(p => p.k));
  aie.controller.destroy();
});

test('O8 and O9: the dock is shorter with 46px buttons, and no button\'s words can be selected by a long press', () => {
  const dock = (css.match(/\.dock\{position:fixed;([^}]*)\}/) || [])[1] || '';
  assert.match(dock, /padding:14px 16px calc\(8px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(dock, /linear-gradient\(to bottom,transparent,var\(--bg\) 30%\)/);
  assert.match(css, /\.dock \.go\{flex:1;min-height:46px;/); assert.match(css, /\.dock \.back-btn\{flex:none;width:46px;min-height:46px;/);
  // the column leaves room for the dock and no more
  assert.match(css, /\.wrap\{max-width:720px;margin:0 auto;padding:12px 16px calc\(88px \+ env\(safe-area-inset-bottom\)\)/);
  const noSelect = (css.match(/button,\.btn,label\.btn,\.icon-btn\{([^}]*)\}/) || [])[1] || '';
  assert.match(noSelect, /-webkit-user-select:none/); assert.match(noSelect, /(^|;)user-select:none/); assert.match(noSelect, /-webkit-touch-callout:none/);
});

