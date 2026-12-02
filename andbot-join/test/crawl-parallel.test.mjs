import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { withCrawl } from '../crawl.js';

// Fictional people and hosts only.
const page = (name) => `<!doctype html><html><head><title>${name}</title></head><body><main><h1>${name}</h1><p>${`${name} studies fictional systems and writes about them. `.repeat(12)}</p></main></body></html>`;

async function fixture(t, homepages, extra = {}) {
  const db = new DatabaseSync(':memory:'), data = new Map();
  db.exec(await readFile(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  db.exec('CREATE TABLE invitee (invitee_id TEXT, author_ids TEXT); CREATE TABLE author_contact (author_id TEXT, name TEXT, homepage TEXT);');
  homepages.forEach((url, i) => db.prepare('INSERT INTO author_contact VALUES (?, ?, ?)').run(String(i + 1), `Fixture Person ${i + 1}`, `${url} [verified:fixture]`));
  const PRIV = {
    prepare: (sql) => ({ bind: (...vals) => ({ sql, vals, first: async () => db.prepare(sql).get(...vals), all: async () => ({ results: db.prepare(sql).all(...vals) }) }) }),
    async batch(list) { for (const { sql, vals } of list) db.prepare(sql).run(...vals); },
  };
  const storage = {
    async get(key) { return data.get(key); }, async delete(key) { return data.delete(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) data.set(k, v); else data.set(key, value); },
    async list({ prefix, limit }) { return new Map([...data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit)); },
    async transaction(fn) { return fn(this); },
  };
  let active = 0, peak = 0;
  const hostsActive = new Map(), hostPeak = new Map();
  t.mock.method(globalThis, 'fetch', async (raw) => {
    const url = new URL(raw);
    active++; peak = Math.max(peak, active);
    const h = (hostsActive.get(url.host) || 0) + 1; hostsActive.set(url.host, h); hostPeak.set(url.host, Math.max(hostPeak.get(url.host) || 0, h));
    await new Promise((r) => setTimeout(r, 30));
    active--; hostsActive.set(url.host, hostsActive.get(url.host) - 1);
    if (url.pathname !== '/') return new Response('not found', { status: 404 });
    const n = url.host.match(/p(\d+)/)?.[1] || '0';
    return new Response(page(`Fixture Person ${n}`), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
  const env = { PRIV, CRAWL: { put: async () => {}, head: async () => null }, CRAWL_PLATFORMS: 'homepage', ...extra };
  const Queue = withCrawl(class { constructor() { this.ctx = { storage }; this.env = env; } }, () => ({ async read() { return null; }, async close() {} }));
  const queue = new Queue();
  await queue.crawlEnqueue('par-fixture', homepages.map((_, i) => `p${i + 1}`));
  return { queue, db, data, peak: () => peak, hostPeak };
}

test('a round reads homepages on different hosts several at a time, at most CRAWL_PARALLEL (default 4)', async (t) => {
  const f = await fixture(t, Array.from({ length: 10 }, (_, i) => `https://p${i + 1}.example.test/`));
  const r = await f.queue.crawlRun();
  assert.equal(r.processed, 10);
  assert.ok(f.peak() >= 2 && f.peak() <= 4, `peak ${f.peak()}`);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM person_social_status WHERE state='ok'").get().n, 10);
});

test('CRAWL_PARALLEL=1 reads one at a time; two people on one host never read together', async (t) => {
  const one = await fixture(t, Array.from({ length: 5 }, (_, i) => `https://p${i + 1}.example.test/`), { CRAWL_PARALLEL: '1' });
  await one.queue.crawlRun();
  assert.equal(one.peak(), 1);
  t.mock.restoreAll();
  const shared = await fixture(t, ['https://p1.example.test/', 'https://p1.example.test/~second/', 'https://p3.example.test/']);
  const r = await shared.queue.crawlRun();
  // the host's 20-second pace lets one of the two through this round; the other waits in the queue
  assert.equal(r.processed, 2);
  assert.equal(shared.hostPeak.get('p1.example.test'), 1);
  assert.equal([...shared.data.keys()].filter((k) => k.startsWith('crawl-job:')).length, 1);
});

test('a round starts at most 60 reads; the rest wait for the next round', async (t) => {
  const f = await fixture(t, Array.from({ length: 70 }, (_, i) => `https://p${i + 1}.example.test/`), { CRAWL_PARALLEL: '16' });
  const r = await f.queue.crawlRun();
  assert.equal(r.processed, 60);
  assert.equal(r.pending, 10);
  assert.ok(f.peak() <= 16);
  const again = await f.queue.crawlRun();
  assert.equal(again.processed, 10);
});

const ghJson = (body, headers = {}, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '4000', ...headers } });

test('GitHub: below the reserve, or at GitHub\'s own limit, the read stops until the window resets', async () => {
  const { readGitHubSource } = await import('../sources-api.js');
  const reset = Math.floor(Date.now() / 1000) + 1200;
  const low = async () => ghJson({ login: 'fx' }, { 'x-ratelimit-remaining': '120', 'x-ratelimit-reset': String(reset) });
  await assert.rejects(readGitHubSource({ GITHUB_TOKEN: 't' }, 'fx', { fetcher: low, reserve: 300 }), (e) => e.reason === 'rate_limited' && e.retryAt === reset * 1000);
  const limited = async () => ghJson({ message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }, 403);
  await assert.rejects(readGitHubSource({ GITHUB_TOKEN: 't' }, 'fx', { fetcher: limited }), (e) => e.reason === 'rate_limited' && e.retryAt === reset * 1000);
  // without a reserve (Join) the low count is not a stop
  const calls = [];
  const ok = async (raw) => { const u = new URL(raw); calls.push(u.pathname); if (u.pathname === '/users/fx') return ghJson({ login: 'fx', name: 'Fixture' }, { 'x-ratelimit-remaining': '120' }); if (u.pathname.endsWith('/fx/fx')) return new Response('{}', { status: 404 }); return ghJson([], { 'x-ratelimit-remaining': '119' }); };
  const r = await readGitHubSource({ GITHUB_TOKEN: 't' }, 'fx', { fetcher: ok });
  assert.equal(r.title, 'GitHub · fx');
});

test('crawl: a GitHub read stopped by the hourly window stays queued and the platform waits for the reset', async (t) => {
  const db = new DatabaseSync(':memory:'), data = new Map();
  db.exec(await readFile(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  db.exec("CREATE TABLE invitee (invitee_id TEXT, author_ids TEXT); CREATE TABLE author_contact (author_id TEXT, name TEXT, github TEXT); INSERT INTO author_contact VALUES ('1','Fixture One','https://github.com/fx-one [verified:fixture]'), ('2','Fixture Two','https://github.com/fx-two [verified:fixture]');");
  const PRIV = { prepare: (sql) => ({ bind: (...vals) => ({ sql, vals, first: async () => db.prepare(sql).get(...vals), all: async () => ({ results: db.prepare(sql).all(...vals) }) }) }), async batch(list) { for (const { sql, vals } of list) db.prepare(sql).run(...vals); } };
  const storage = {
    async get(key) { return data.get(key); }, async delete(key) { return data.delete(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) data.set(k, v); else data.set(key, value); },
    async list({ prefix, limit }) { return new Map([...data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit)); },
    async transaction(fn) { return fn(this); },
  };
  const reset = Math.floor(Date.now() / 1000) + 1800;
  t.mock.method(globalThis, 'fetch', async () => ghJson({ login: 'x' }, { 'x-ratelimit-remaining': '50', 'x-ratelimit-reset': String(reset) }));
  const env = { PRIV, CRAWL: { put: async () => {}, head: async () => null }, CRAWL_PLATFORMS: 'github', GITHUB_TOKEN: 't' };
  const Queue = withCrawl(class { constructor() { this.ctx = { storage }; this.env = env; } }, () => ({ async read() { return null; }, async close() {} }));
  const queue = new Queue();
  await queue.crawlEnqueue('gh-fixture', ['p1', 'p2']);
  const r = await queue.crawlRun();
  assert.equal(r.processed, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM person_social_status').get().n, 0);
  assert.equal(data.get('crawl-pace:github').next, reset * 1000);
  assert.equal([...data.keys()].filter((k) => k.startsWith('crawl-job:')).length, 2);
});
