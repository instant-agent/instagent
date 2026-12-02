// 12-01 (neu.rip /context, the user: "添加后还是会在来源列表中显示，但是需要在模块中也同步，表示已经绑定过了"; then "一起都修了"): a
// site whose own page was given stays in Add links as bound (its ID, Linked / Reading / no result), a tap takes it to its rows
// above; only a profile link binds; a link not read keeps its ID with why and Enter tries again; several sources on one site
// are one row in the list with one Agent | Me for all; other links are counted. Fictional person; the relay is a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };
class Store {
  data = new Map();
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}
const line = (u, from) => ({ en: from, zh: from, q: 'quote', from, u });
const meOf = (taste = [], sources = {}) => ({ invited: true, sources, person: { id: 'h:ada-example', handle: 'ada-example', name: 'Ada Example', institution: '' },
  facets: { intent: [], interest: [], taste, skills: [], tools: [] } });

// result: what links_add answers for each link (default: read and given); hold: links_add never answers (still reading);
// share: the relay's share_list
async function page({ me = meOf(), result, hold = false, rows, share } = {}) {
  const listeners = {}, posts = [];
  const app = { innerHTML: '', addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [], appendChild() {} };
  const location = { search: '', hash: '#context', origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context', replace() {} };
  Object.defineProperty(location, 'href', { get: () => 'https://www.neu.rip/context', set() {} });
  const document = {
    documentElement: { lang: '', classList: { add() {} } }, getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => false },
    createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const fetch = async (url, init = {}) => {
    const u = String(url), body = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (u.startsWith('/me')) return { ok: true, status: 200, json: async () => me };
    if (u === '/api/self') {
      posts.push(body);
      if (body?.links_add) {
        if (hold) return new Promise(() => {});
        return { ok: true, status: 200, json: async () => ({ links: body.links_add.map((url) => ({ url, ...(result || { status: 'done' }) })) }) };
      }
      if (body?.items_status) return { ok: true, status: 200, json: async () => ({ items: [] }) };
      if (body?.share) return { ok: true, status: 200, json: async () => ({ share: { items: share.items.map((it) => ({ ...it, mode: body.share[it.key] || it.mode })), requests: [] } }) };
      return { ok: true, status: 200, json: async () => ({ reach: 'active', mode: 'like', notify: 'now', ...(body?.share_list && share ? { share } : {}) }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const localStorage = new Store(), sessionStorage = new Store();
  if (rows) localStorage.setItem('nr-pendl', JSON.stringify(rows));
  const window = vm.createContext({
    document, location, sessionStorage, localStorage, fetch, AbortController,
    matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
    addEventListener() {}, scrollTo() {}, scrollY: 0, setTimeout: (fn, ms) => (ms >= 1600 ? 0 : setTimeout(fn, ms)), clearTimeout, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window;
  window.parent = window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
  // a tap on a button carrying these data attributes (data-x-y as dataset.xY)
  const tap = async (data, attrs = []) => {
    const btn = { dataset: data, hasAttribute: (n) => attrs.includes(n) || Object.keys(data).some((k) => n === 'data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())) };
    fire('click', { target: { closest: (sel) => (sel === 'button' ? btn : null), hasAttribute: () => false, classList: { contains: () => false } }, preventDefault() {} });
    await settle();
  };
  return {
    app, posts, tap,
    enterId: async (site, value) => { fire('keydown', { key: 'Enter', isComposing: false, metaKey: false, ctrlKey: false, target: { id: 'site-' + site, value, dataset: { site } }, preventDefault() {} }); await settle(); },
  };
}
const block = (h) => h.slice(h.indexOf('data-blk="links"'), h.indexOf('data-blk="mcp"'));
const list = (h) => h.slice(0, h.indexOf('data-blk="links"'));
const boundRow = (h, k) => (block(h).match(new RegExp('<button type="button" class="srow bound" data-srcgo="' + k + '"[\\s\\S]*?</button>')) || [])[0] || '';
const openRow = (h, k) => (block(h).match(new RegExp('<div class="srow[^"]*">(?:(?!<div class="srow)[\\s\\S])*?id="site-' + k + '"[\\s\\S]*?</div>')) || [])[0] || '';

test('their own page on a site binds it in Add links; a tap brings its rows above into view, opened', async () => {
  const me = meOf([line('https://github.com/Ada-Example', 'Her GitHub bio'), line('https://github.com/Ada-Example/wavejs', 'Her repo wavejs')],
    { 'https://github.com/Ada-Example/wavejs': { title: 'wavejs', site: 'GitHub' }, 'https://github.com/Ada-Example': { title: 'Ada-Example', site: 'GitHub' } });
  const p = await page({ me });
  const row = boundRow(p.app.innerHTML, 'github');
  assert.match(row, /class="bid">Ada-Example</);
  assert.match(row, /class="st ok"/);
  assert.doesNotMatch(block(p.app.innerHTML), /id="site-github"/);
  assert.match(block(p.app.innerHTML), /class="cnt">1</);
  // the two GitHub sources are one row above, closed
  assert.match(list(p.app.innerHTML), /class="docrow grp" data-site="github"[\s\S]*?GitHub · Ada-Example[\s\S]*?2 items/);
  assert.doesNotMatch(list(p.app.innerHTML), /class="dt">wavejs</);
  await p.tap({ srcgo: 'github' });
  assert.match(list(p.app.innerHTML), /class="docrow grp open"/);
  assert.match(list(p.app.innerHTML), /class="docrow kid" data-site="github"[\s\S]*?class="dt">wavejs</);
});

test('a repo of someone else names no ID: the site stays open, its links counted', async () => {
  const me = meOf([line('https://github.com/example-org/editor', 'Her résumé, Example Org')]);
  const p = await page({ me });
  assert.equal(boundRow(p.app.innerHTML, 'github'), '');
  assert.match(openRow(p.app.innerHTML, 'github'), /1 link here/);
  assert.doesNotMatch(block(p.app.innerHTML), /class="cnt"/);
});

test('a typed ID turns the site bound at once: Reading while on its way, Linked once given', async () => {
  const reading = await page({ hold: true });
  await reading.enterId('linkedin', 'ada-example');
  const r = boundRow(reading.app.innerHTML, 'linkedin');
  assert.match(r, /class="bid">ada-example</);
  assert.match(r, /class="st reading"/);
  assert.doesNotMatch(reading.app.innerHTML, /id="site-linkedin"/);

  const done = await page();
  await done.enterId('linkedin', 'ada-example');
  assert.match(boundRow(done.app.innerHTML, 'linkedin'), /class="st ok"/);
});

test('a link that was not read keeps its ID with why, and Enter tries it again', async () => {
  const p = await page({ result: { status: 'error', note: 'login needed' } });
  await p.enterId('x', 'ada_example');
  assert.equal(boundRow(p.app.innerHTML, 'x'), '');
  const row = openRow(p.app.innerHTML, 'x');
  assert.match(row, /value="ada_example"/);
  assert.match(row, /class="st bad"[^>]*>Not read: login needed; Enter to retry</);
  await p.enterId('x', 'ada_example');
  assert.equal(p.posts.filter((b) => b && b.links_add).length, 2);
});

test('a link with no answer where one was due says so instead of Reading for ever', async () => {
  const rows = [{ u: 'https://www.linkedin.com/in/ada-example', st: 'adding', sent: 1, at: Date.now() - 2 * 3600e3 }];
  const p = await page({ rows });
  assert.match(boundRow(p.app.innerHTML, 'linkedin'), /class="st stale"[^>]*>No result; remove it above and add it again</);
});

test('the ID is read only from a profile address, as each site writes it', async () => {
  const rows = [
    { u: 'https://scholar.google.com/citations?user=AbCdEf123456&hl=en', st: 'ok', sent: 1 },
    { u: 'https://www.linkedin.com/in/ada-example/', st: 'ok', sent: 1 },
    { u: 'https://weibo.com/1234567890', st: 'ok', sent: 1 },
    { u: 'https://x.com/i/status/123', st: 'ok', sent: 1 },
    { u: 'https://x.com/home', st: 'ok', sent: 1 },
    { u: 'https://www.zhihu.com/question/42', st: 'ok', sent: 1 },
  ];
  const { app } = await page({ rows });
  assert.match(boundRow(app.innerHTML, 'scholar'), /class="bid">AbCdEf123456</);
  assert.match(boundRow(app.innerHTML, 'linkedin'), /class="bid">ada-example</);
  assert.match(boundRow(app.innerHTML, 'weibo'), /class="bid">1234567890</);
  assert.equal(boundRow(app.innerHTML, 'x'), '');
  assert.match(openRow(app.innerHTML, 'x'), /2 links here/);
  assert.equal(boundRow(app.innerHTML, 'zhihu'), '');
});

test('a site row sets every source it stands for; set differently, neither side is lit', async () => {
  const a = 'https://github.com/Ada-Example', b = 'https://github.com/Ada-Example/wavejs';
  const me = meOf([line(a, 'Her GitHub bio'), line(b, 'Her repo wavejs')]);
  const share = { items: [{ key: 's1', url: a, title: 'Ada-Example', mode: 'agent' }, { key: 's2', url: b, title: 'wavejs', mode: 'ask' }], requests: [] };
  const p = await page({ me, share });
  const grp = (list(p.app.innerHTML).match(/<div class="docrow grp"[\s\S]*?<\/div>/) || [])[0];
  assert.match(grp, /data-share="s1\ns2"/);
  assert.doesNotMatch(grp, /class="seg on"/);
  await p.tap({ share: 's1\ns2', v: 'agent' }, ['data-mixed']);
  assert.deepEqual(p.posts.filter((x) => x && x.share).at(-1).share, { s1: 'agent', s2: 'agent' });
  const after = (list(p.app.innerHTML).match(/<div class="docrow grp"[\s\S]*?<\/div>/) || [])[0];
  assert.match(after, /class="seg on" data-share="s1\ns2" data-v="agent"/);
});

test('other links are counted beside their box', async () => {
  const me = meOf([line('https://ada.example.dev/', 'Her homepage')], { 'https://ada.example.dev/': { title: 'Homepage', site: 'ada.example.dev' } });
  const { app } = await page({ me });
  assert.match(block(app.innerHTML), /id="c-other"[\s\S]*?class="st">1 link</);
  assert.match(list(app.innerHTML), /class="dt">Homepage</);
});
