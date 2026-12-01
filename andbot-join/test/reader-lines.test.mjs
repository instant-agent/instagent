// The reader's second line (11-04): group B's reader accounts (READER_COOKIES_B, _B_2, _B_3 and READER_STORAGE_B) read
// beside group A (READER_COOKIES, unchanged), each with its own browser, desk instance and per-site pace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSecret, parseStorage, activeLines, loginSites, lineSites, lineCookies, lineStorage, lineShape, linesShape, siteOfDomain, backupSites } from '../reader-lines.js';
import { runReader, cookieSites, cookieShape, readerSites } from '../reader-cf.js';
import { leaseJob, paceKey } from '../reader-queue.js';
import { primeStorage } from '../read-page.js';
import { SITE_GAP_MS } from '../sites.js';

const V = (n) => `fixture-${n}`;
const A = JSON.stringify({ linkedin: [{ name: 'li_at', value: V('a1'), domain: '.linkedin.com' }], x: [{ name: 'auth_token', value: V('a2') }] });
// three shards in three formats, merged by platform
const B1 = JSON.stringify({ linkedin: [{ name: 'li_at', value: V('b-old'), domain: '.linkedin.com' }, { name: 'JSESSIONID', value: V('b2') }], 'xiaohongshu': [{ name: 'web_session', value: V('b3') }] });
const B2 = JSON.stringify([
  { name: 'li_at', value: V('b-new'), domain: '.linkedin.com', path: '/' },
  { name: 'sessionid', value: V('b4'), domain: '.tiktok.com', expirationDate: 1790000000 },
  { name: 'sspai_jwt_token', value: V('b5'), domain: '.sspai.com' },
  { name: 'tracker', value: V('b6'), domain: '.example.org' },
]);
const B3 = JSON.stringify({ '.zhihu.com': { z_c0: V('b7'), d_c0: V('b8') }, '少数派': [{ name: 'x', value: V('b9') }] });
const SB = JSON.stringify({ 'https://web.okjike.com': { 'x-jike-access-token': V('s1'), 'x-jike-refresh-token': V('s2') }, sspai: { token: V('s3') } });
const env = { READER_COOKIES: A, READER_COOKIES_B: B1, READER_COOKIES_B_2: B2, READER_COOKIES_B_3: B3, READER_STORAGE_B: SB };
const VALUES = /fixture-/;

test('cookie domains, hosts and origins name their site', () => {
  assert.equal(siteOfDomain('.linkedin.com'), 'linkedin');
  assert.equal(siteOfDomain('www.xiaohongshu.com'), 'xiaohongshu');
  assert.equal(siteOfDomain('https://web.okjike.com'), 'jike');
  assert.equal(siteOfDomain('.bilibili.com'), 'bilibili');
  assert.equal(siteOfDomain('.example.org'), null);
  assert.equal(siteOfDomain('com'), null);
});

test('a secret in any of the usual export formats is read by platform', () => {
  assert.deepEqual(Object.keys(parseSecret(B1).jar).sort(), ['linkedin', 'xiaohongshu']);
  const list = parseSecret(B2);
  assert.equal(list.format, 'list');
  assert.deepEqual(Object.keys(list.jar).sort(), ['linkedin', 'sspai', 'tiktok']);
  assert.equal(list.other, 1, 'a cookie of no listed site is counted, not kept');
  assert.deepEqual(parseSecret(B3).jar.zhihu.map((c) => c.name), ['z_c0', 'd_c0']);
  const state = parseSecret(JSON.stringify({ cookies: [{ name: 'SUB', value: V('w'), domain: '.weibo.com' }], origins: [{ origin: 'https://web.okjike.com', localStorage: [{ name: 'k', value: V('k') }] }] }));
  assert.equal(state.format, 'storageState');
  assert.deepEqual(Object.keys(state.jar), ['weibo']);
  assert.equal(state.origins[0].origin, 'https://web.okjike.com');
  const txt = parseSecret(`# Netscape HTTP Cookie File\n.douban.com\tTRUE\t/\tTRUE\t1790000000\tdbcl2\t${V('d')}\n`);
  assert.equal(txt.format, 'cookies.txt');
  assert.deepEqual(txt.jar.douban.map((c) => c.name), ['dbcl2']);
  assert.equal(parseSecret('not json, not cookies').format, 'unreadable');
  assert.deepEqual(parseSecret(JSON.stringify({ x: 'auth_token=1; ct0=2' })).jar.x.map((c) => c.name), ['auth_token', 'ct0']);
  assert.deepEqual(parseStorage(JSON.stringify({ jike: { 'x-jike-access-token': V('t') } })).list.map((o) => [o.site, o.origin]), [['jike', 'https://web.okjike.com']]);
});

test('group B: the three shards merged by platform, a later shard\'s same cookie wins, 少数派 left out', () => {
  assert.deepEqual(activeLines(env), ['a', 'b']);
  assert.deepEqual(loginSites(env, 'b'), ['linkedin', 'xiaohongshu', 'zhihu', 'tiktok', 'jike']);
  const li = lineCookies(env, 'linkedin', 'b');
  assert.deepEqual(li.map((c) => c.name).sort(), ['JSESSIONID', 'li_at']);
  assert.equal(li.find((c) => c.name === 'li_at').value, V('b-new'));
  assert.equal(li.find((c) => c.name === 'JSESSIONID').domain, '.linkedin.com', 'the site\'s domain when the cookie names none');
  assert.equal(lineCookies(env, 'tiktok', 'b')[0].expires, 1790000000);
  assert.deepEqual(lineCookies(env, 'sspai', 'b'), []);
  assert.deepEqual(lineStorage(env, 'sspai', 'b'), []);
  assert.deepEqual(lineStorage(env, 'jike', 'b'), [{ origin: 'https://web.okjike.com', items: { 'x-jike-access-token': V('s1'), 'x-jike-refresh-token': V('s2') } }]);
});

test('group A stays as it was: READER_COOKIES alone, the same sites and cookies', () => {
  assert.deepEqual(cookieSites(env), ['linkedin', 'x']);
  assert.deepEqual(lineCookies(env, 'linkedin', 'a').map((c) => c.value), [V('a1')]);
  assert.deepEqual(lineStorage(env, 'jike', 'a'), []);
  assert.deepEqual(activeLines({ READER_COOKIES: A }), ['a']);
  assert.deepEqual(cookieShape(env).keys, ['linkedin', 'x']);
});

test('each line reads its own logged-in sites; visitor sites stay on line a unless line b is logged in there', () => {
  const a = lineSites(env, 'a'), b = lineSites(env, 'b');
  // LinkedIn is the Mac's alone (11-06): no cloud line opens it; READER_LOCAL_SITES "-" gives it back
  assert.ok(!a.includes('linkedin') && !b.includes('linkedin') && !readerSites(env).includes('linkedin'));
  assert.ok(lineSites({ ...env, READER_LOCAL_SITES: '-' }, 'a').includes('linkedin') && lineSites({ ...env, READER_LOCAL_SITES: '-' }, 'b').includes('linkedin'));
  assert.ok(a.includes('x') && a.includes('weibo') && a.includes('sspai'));
  assert.ok(!a.includes('zhihu') && !a.includes('tiktok') && !a.includes('jike'), 'read logged in on line b instead of as a visitor on a');
  assert.deepEqual(b, ['xiaohongshu', 'zhihu', 'tiktok', 'jike']);
  assert.ok(readerSites(env).includes('zhihu') && readerSites(env).includes('weibo'));
});

test('the status shape names secrets, sites, cookie names and storage keys, never a value', () => {
  const all = linesShape(env);
  assert.deepEqual(Object.keys(all), ['a', 'b']);
  const b = lineShape(env, 'b');
  assert.deepEqual(b.secrets.map((s) => [s.secret, s.set, s.format]), [['READER_COOKIES_B', true, 'bySite'], ['READER_COOKIES_B_2', true, 'list'], ['READER_COOKIES_B_3', true, 'bySite'], ['READER_STORAGE_B', true, 'bySite']]);
  assert.deepEqual(b.perSite.jike.storage, [{ origin: 'https://web.okjike.com', keys: ['x-jike-access-token', 'x-jike-refresh-token'] }]);
  assert.deepEqual(b.perSite.linkedin.filled.sort(), ['JSESSIONID', 'li_at']);
  assert.equal(b.desk, 'reader-b');
  assert.deepEqual(b.skips, ['sspai']);
  assert.doesNotMatch(JSON.stringify(all), VALUES);
});

// the queue alone, storage in memory
function store() {
  const m = new Map();
  return { m, storage: {
    get: async (key) => structuredClone(m.get(key)),
    put: async (key, value) => { m.set(key, structuredClone(value)); },
    transaction(fn) { return fn(this); },
  } };
}
const qenv = { DRAFT: { idFromName: (n) => n, get: () => ({ startReader: async () => ({ ok: true }) }) } };

test('each line keeps its own pace per site: line b is not held by line a\'s 20 seconds, its hour or its pause', async () => {
  const { m, storage } = store();
  m.set('q', [{ draft: 'a', iid: '1', site: 'linkedin' }, { draft: 'b', iid: '1', site: 'linkedin' }, { draft: 'c', iid: '1', site: 'linkedin' }]);
  const lease = (line) => leaseJob(storage, qenv, { sites: ['linkedin'], line }, async () => {});
  assert.equal((await lease('a')).job.draft, 'a');
  assert.equal((await lease('a')).job, null, 'line a waits its gap');
  assert.equal((await lease('b')).job.draft, 'b', 'line b reads the same site at once');
  assert.equal((await lease('b')).job, null, 'and then waits its own gap');
  assert.ok(m.has('last:linkedin') && m.has('last:b:linkedin'));
  assert.equal(paceKey('a', 'x'), 'x');
  assert.equal(paceKey(undefined, 'x'), 'x');
  assert.equal(paceKey('b', 'x'), 'b:x');
  m.set('last:linkedin', Date.now() - SITE_GAP_MS - 60e3);
  m.set('pause:b:linkedin', Date.now() + 3600e3);
  m.set('last:b:linkedin', 0);
  assert.equal((await lease('b')).job, null, 'a wall on line b\'s account rests line b only');
  assert.equal((await lease('a')).job.draft, 'c');
});

test('a visitor site line b took over comes back to line a while line b rests on it (an expired login)', async () => {
  assert.deepEqual(backupSites(env, 'a'), { zhihu: ['b'], tiktok: ['b'], jike: ['b'] });
  assert.deepEqual(backupSites(env, 'b'), {});
  const { m, storage } = store();
  m.set('q', [{ draft: 'a', iid: '1', site: 'zhihu' }]);
  const lease = () => leaseJob(storage, qenv, { sites: lineSites(env, 'a'), line: 'a', backup: backupSites(env, 'a') }, async () => {});
  assert.equal((await lease()).job, null, 'line b reads zhihu while it can');
  m.set('pause:b:zhihu', Date.now() + 3600e3);
  assert.equal((await lease()).job.draft, 'a', 'line a reads it as a visitor while line b rests');
});

function fakeDesk() {
  const calls = [];
  return { calls, getByName: (name) => ({ wake: async () => { calls.push(['wake', name]); return {}; }, fetch: async (request) => { calls.push(['fetch', name, await request.json()]); return new Response(JSON.stringify({ text: 'a profile, '.repeat(30), title: 't', works: [] })); } }) };
}

test('a run reads both lines side by side, each on its own desk instance with its own cookies and storage', async () => {
  const jobs = { a: [], b: [{ draft: 'd2', iid: 'i2', version: 1, site: 'tiktok', url: 'https://www.tiktok.com/@two' }] };
  const asked = [];
  const queue = { async giveUp() { return []; }, async finish() {}, async unlease() {}, async pause() {}, async readerResult() { return { ok: true }; },
    async lease({ sites, line }) { asked.push([line, sites.includes('tiktok')]); return { job: jobs[line].shift() || null }; } };
  const envA = { READER_COOKIES: JSON.stringify({ tiktok: [{ name: 'sessionid', value: V('ta') }] }) };
  jobs.a.push({ draft: 'd1', iid: 'i1', version: 1, site: 'tiktok', url: 'https://www.tiktok.com/@one' });
  const DESK = fakeDesk();
  const out = await runReader({ ...env, ...envA, DESK, DRAFT: { idFromName: (n) => n, get: () => queue }, BROWSER: null }, { lanes: 1, idleMs: 0 });
  assert.deepEqual(out.lines, ['a', 'b']);
  assert.deepEqual(DESK.calls.filter((c) => c[0] === 'wake').map((c) => c[1]).sort(), ['reader', 'reader-b']);
  const sent = Object.fromEntries(DESK.calls.filter((c) => c[0] === 'fetch').map((c) => [c[1], c[2]]));
  assert.deepEqual(sent.reader.cookies.map((c) => c.value), [V('ta')]);
  assert.deepEqual(sent['reader-b'].cookies.map((c) => c.value), [V('b4')]);
  assert.equal(sent.reader.storage, undefined);
  assert.deepEqual(out.log.map((l) => [l.site, l.line || 'a', l.ok]).sort(), [['tiktok', 'a', true], ['tiktok', 'b', true]]);
  assert.ok(asked.some(([l]) => l === 'b'), 'line b leases with its own name');
});

test('即刻 on line b: its storage goes to the desk, and the page gets it for its own origin only, never over what is there', async () => {
  const queue = { n: 0, async giveUp() { return []; }, async finish() {}, async unlease() {}, async pause() {}, async readerResult() { return { ok: true }; },
    async lease({ line }) { return line === 'b' && !this.n++ ? { job: { draft: 'd', iid: 'i', version: 1, site: 'jike', url: 'https://web.okjike.com/u/someone', tries: 2 } } : { job: null }; } };
  const DESK = fakeDesk();
  await runReader({ ...env, DESK, DRAFT: { idFromName: (n) => n, get: () => queue }, BROWSER: null }, { lanes: 1, idleMs: 0 });
  const body = DESK.calls.find((c) => c[0] === 'fetch' && c[1] === 'reader-b')[2];
  assert.deepEqual(body.storage, [{ origin: 'https://web.okjike.com', items: { 'x-jike-access-token': V('s1'), 'x-jike-refresh-token': V('s2') } }]);
  // the script put in before the page's own
  let script, arg;
  const page = { evaluateOnNewDocument: async (fn, a) => { script = fn; arg = a; } };
  assert.equal(await primeStorage(page, body.storage), 1);
  assert.equal(await primeStorage(page, []), 0);
  const run = (origin, before = {}) => {
    const box = { ...before };
    globalThis.location = { origin };
    globalThis.localStorage = { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = v; } };
    try { script(arg); } finally { delete globalThis.location; delete globalThis.localStorage; }
    return box;
  };
  assert.deepEqual(Object.keys(run('https://web.okjike.com')).sort(), ['x-jike-access-token', 'x-jike-refresh-token']);
  assert.deepEqual(run('https://evil.example'), {}, 'another origin gets nothing');
  assert.equal(run('https://web.okjike.com', { 'x-jike-access-token': 'renewed' })['x-jike-access-token'], 'renewed');
});

test('the load test reader: line b runs too, opens nothing and sends no cookie', async () => {
  let opened = 0;
  const queue = { n: 0, async giveUp() { return []; }, async finish() {}, async unlease() {}, async pause() {}, async readerResult() { return { ok: true }; },
    async lease({ line }) { return line === 'b' && !this.n++ ? { job: { draft: 'a', iid: '1', site: 'zhihu', url: 'https://www.zhihu.com/people/lt' } } : { job: null }; } };
  const fenv = { ...env, READER_FAKE: '1', DESK: { getByName: () => { opened++; return {}; } }, BROWSER: { launch() { opened++; } }, DRAFT: { idFromName: (n) => n, get: () => queue } };
  assert.deepEqual(lineCookies(fenv, 'linkedin', 'b'), []);
  const out = await runReader(fenv, { lanes: 1, idleMs: 0 });
  assert.equal(opened, 0);
  assert.deepEqual(out.log.map((l) => l.line), ['b']);
});
