// The review page as a phone and a chat's link preview see it: the site's own title and preview tags in the HTML, and
// the page's address, digest choices, site order and dock. Fictional drafts throughout.
import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { profileOf, SITES, SHORT } from '../sites.js';
import { brandReviewHtml, pageBrand } from '../site/join/brand.mjs';
import { mountReview, profileOrder } from '../site/join/review.mjs';

const reviewHtml = await readFile(new URL('../site/join/review.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../site/join/review.css', import.meta.url), 'utf8');
const ogTitle = html => (html.match(/<meta property="og:title" content="([^"]*)">/) || [])[1];
const titleOf = html => (html.match(/<title>([^<]*)<\/title>/) || [])[1];

const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger('fixture', 'vm'), profileOf, SITES, SHORT, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Headers, Blob, AbortSignal, setTimeout, clearTimeout, btoa, atob, console,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } });
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { worker } = loadJoinWorker(context, '{ worker }');
// the static files as Cloudflare's asset binding sends them (immutable headers, an ETag of the plain file)
const assets = { fetch: async req => {
  const p = new URL(req.url).pathname;
  if (p === '/join/review') return new Response(reviewHtml, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"plain"' } });
  if (p === '/join/review.mjs') return new Response('export {}', { headers: { 'content-type': 'text/javascript' } });
  return new Response('not found', { status: 404 });
} };
const ENV = { ASSETS: assets, SITE_DOMAIN: 'agents.example', HANDLE_DOMAIN: 'bots.example' };
const page = (url, method = 'GET') => worker.fetch(new Request(url, { method }), ENV, { waitUntil() {} });

test('the review page sent on the personal-agent site names that site in its title and link preview', async () => {
  // what a chat's link preview fetches: the HTML of the review page, before any script runs
  const site = await page('https://www.agents.example/join/review');
  assert.equal(site.status, 200);
  const html = await site.text();
  assert.equal(titleOf(html), 'agents.example');
  assert.equal(ogTitle(html), 'agents.example', 'the preview card says the same as the tab');
  assert.match(html, /<meta property="og:site_name" content="agents\.example">/);
  assert.match(html, /<link rel="icon" href="\/icons\/a-network\.svg"><link rel="apple-touch-icon" href="\/icons\/a-network-180\.png">/);
  assert.match(html, /<html data-site-domain="agents\.example" data-handle-domain="bots\.example"/);
  assert.equal(site.headers.get('etag'), null, 'a rewritten page is never revalidated against the plain file');
  assert.match(site.headers.get('content-type'), /text\/html/);
  // a person's own address on the site is the same site
  assert.equal(titleOf(await (await page('https://ada.agents.example/join/review')).text()), 'agents.example');
  // the hosted join and any other host: no preview description
  const other = await (await page('https://join.example.org/join/review')).text();
  assert.equal(titleOf(other), 'and.bot'); assert.equal(ogTitle(other), undefined);
  // other files go out as they are
  assert.equal(await (await page('https://www.agents.example/join/review.mjs')).text(), 'export {}');
  assert.equal((await page('https://www.agents.example/join/nothing')).status, 404);
});

test('the brand by host, and the HTML rewrite on its own', () => {
  assert.equal(pageBrand('www.agents.example', 'agents.example').key, 'site'); assert.equal(pageBrand('agents.example.', 'agents.example').key, 'site');
  assert.equal(pageBrand('evil-agents.example', 'agents.example').key, 'andbot', 'only the site itself and its subdomains');
  assert.equal(pageBrand('www.agents.example').key, 'andbot', 'no site domain, no site brand');
  assert.equal(titleOf(brandReviewHtml(reviewHtml, 'localhost', { site: 'agents.example', personal: 'www.agents.example' })), 'agents.example', 'the personal edition shows its site anywhere');
});

// a mounted page on a host, its controller answering from a fictional draft
const draft = { id: '1234567890abcdef', token: 'a'.repeat(32) };
const hash = '#' + draft.id + '.' + draft.token;
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
async function mounted(hostname, { node = 'example-node', lang = 'en', prefs = { reach: 'active', notify: 'digest', when: ['count'], mode: 'intro' } } = {}) {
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
  const fav = { href: '/icon-192.png' };
  const doc = { getElementById: id => id === 'app' ? app : null, documentElement: { dataset: { siteDomain: 'agents.example', handleDomain: 'bots.example' } }, activeElement: null, title: 'review', querySelector: sel => sel === 'link[rel="icon"]' ? fav : null };
  const win = { location: { hostname, hash, search: '', origin: 'https://' + hostname, replace() {} }, fetch: fetchImpl, history: { replaceState() {} },
    navigator: { languages: [lang === 'en' ? 'en-US' : 'zh-CN'] }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  const controller = mountReview({ document: doc, window: win }); await flush();
  const stepTo = async i => { listeners.get('click')({ target: { closest: sel => sel === 'button' ? { disabled: false, dataset: { step: String(i) } } : null } }); await flush(); return app.innerHTML; };
  return { app, doc, fav, stepTo, controller };
}

test('on the site the page itself says the site (title, icon, header, the handle\'s address); elsewhere the handle domain', async () => {
  const site = await mounted('www.agents.example');
  assert.equal(site.doc.title, 'agents.example'); assert.equal(site.fav.href, '/icons/a-network.svg');
  assert.match(site.app.innerHTML, /<img class="logo" src="\/icons\/a-network\.svg" alt=""><span class="wordtext">agents\.example<\/span>/);
  assert.match(site.app.innerHTML, /<span class="sfx" aria-hidden="true">\.agents\.example<\/span>/, 'a bot there is <handle>.<site>');
  site.controller.destroy();
  const other = await mounted('join.example.org', { lang: 'zh' });
  assert.equal(other.doc.title, 'and.bot');
  assert.match(other.app.innerHTML, /<span class="sfx" aria-hidden="true">\.bots\.example<\/span>/);
  other.controller.destroy();
});

test('Mode names the bot\'s address in plain words, in both languages', async () => {
  for (const [lang, said] of [['en', /Your bot's address <b>ada\.agents\.example<\/b> · only you can open it/], ['zh', /你的 bot 地址 <b>ada\.agents\.example<\/b> · 只有你能打开/]]) {
    const m = await mounted('www.agents.example', { lang });
    const html = await m.stepTo(3);
    assert.match(html, said); assert.doesNotMatch(html, /A2A/);
    m.controller.destroy();
  }
  const src = await readFile(new URL('../site/join/review.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /A2A 节点|A2A node/, 'nowhere on the page');
});

test('a chosen digest condition is filled with a tick; one not chosen keeps its own mark, unfilled', async () => {
  const m = await mounted('www.agents.example', { prefs: { reach: 'active', notify: 'digest', when: ['count', 'breaks'], mode: 'intro' } });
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

test('Scholar, GitHub, X and LinkedIn lead the Context sites of a draft in a node, in either language', async () => {
  for (const lang of ['en', 'zh']) assert.deepEqual(profileOrder(lang, true).slice(0, 4).map(p => p.k), ['scholar', 'github', 'x', 'linkedin']);
  assert.equal(profileOrder('zh', true).length, profileOrder('zh').length, 'every site still listed');
  assert.equal(profileOrder('zh')[0].k, 'xiaohongshu'); assert.equal(profileOrder('en')[0].k, 'linkedin');
  const rows = html => [...html.matchAll(/data-site="([a-z]+)"/g)].map(x => x[1]);
  const site = await mounted('www.agents.example', { lang: 'zh' });
  assert.deepEqual(rows(await site.stepTo(2)).slice(0, 4), ['scholar', 'github', 'x', 'linkedin']);
  site.controller.destroy();
  const plain = await mounted('join.example.org', { node: '', lang: 'zh' });
  assert.deepEqual(rows(await plain.stepTo(2)), profileOrder('zh').map(p => p.k), 'no node, no site: the language order');
  plain.controller.destroy();
});

test('the dock is shorter with 46px buttons, and no button\'s words can be selected by a long press', () => {
  const dock = (css.match(/\.dock\{position:fixed;([^}]*)\}/) || [])[1] || '';
  assert.match(dock, /padding:14px 16px calc\(8px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(dock, /linear-gradient\(to bottom,transparent,var\(--bg\) 30%\)/);
  assert.match(css, /\.dock \.go\{flex:1;min-height:46px;/); assert.match(css, /\.dock \.back-btn\{flex:none;width:46px;min-height:46px;/);
  // the column leaves room for the dock and no more
  assert.match(css, /\.wrap\{max-width:720px;margin:0 auto;padding:12px 16px calc\(88px \+ env\(safe-area-inset-bottom\)\)/);
  const noSelect = (css.match(/button,\.btn,label\.btn,\.icon-btn\{([^}]*)\}/) || [])[1] || '';
  assert.match(noSelect, /-webkit-user-select:none/); assert.match(noSelect, /(^|;)user-select:none/); assert.match(noSelect, /-webkit-touch-callout:none/);
});

