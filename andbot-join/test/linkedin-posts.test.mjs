import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { linkedinPostsRun, postOwnerUrl, postsResult } from '../linkedin-apify.js';
import { pauseMs } from '../reader-cf.js';
import { withCrawl } from '../crawl.js';

// Fictional people only.
const on = { APIFY_TOKEN: 'apify_api_fixture', LINKEDIN_POSTS_RUNS: 'lip-fixture' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const day = 86400e3;
const post = (vanity, id, daysAgo, content = `Post ${id} about fictional systems.`, extra = {}) => ({
  type: 'post', id, linkedinUrl: `https://www.linkedin.com/posts/${vanity}_${id}`, content,
  author: { publicIdentifier: vanity, linkedinUrl: `https://www.linkedin.com/in/${vanity}` },
  postedAt: { date: new Date(Date.now() - daysAgo * day).toISOString() }, ...extra,
});

test('posts: the person\'s own posts of the last 30 days, newest first; none is a result, not a failure', () => {
  const url = 'https://www.linkedin.com/in/fx-one/';
  const r = postsResult([post('fx-one', '1', 3), post('fx-one', '2', 1), post('someone-else', '3', 1), post('fx-one', '4', 40), post('fx-one', '5', 2, '')], url);
  assert.deepEqual(r.records.map((x) => x.url.split('_').pop()), ['2', '1']);
  assert.equal(r.records[0].kind, 'post');
  assert.match(r.records[0].posted_at, /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual(postsResult([post('someone-else', '3', 1)], url), { records: [], okEmpty: true, reason: 'no_recent_posts' });
  assert.equal(postOwnerUrl(post('FX-One', '9', 1)), 'https://www.linkedin.com/in/fx-one/');
  assert.equal(linkedinPostsRun(on, 'lip-fixture'), true);
  assert.equal(linkedinPostsRun(on, 'other'), false);
  assert.equal(linkedinPostsRun({ LINKEDIN_POSTS_RUNS: 'lip-fixture' }, 'lip-fixture'), false);
});

async function crawlFixture(t, people, apify, extra = {}) {
  const db = new DatabaseSync(':memory:'), data = new Map();
  db.exec(await readFile(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  db.exec('CREATE TABLE invitee (invitee_id TEXT, author_ids TEXT); CREATE TABLE author_contact (author_id TEXT, name TEXT, homepage TEXT, linkedin TEXT);');
  for (let i = 1; i <= people; i++) db.prepare('INSERT INTO author_contact VALUES (?, ?, ?, ?)').run(String(i), `Fixture ${i}`, `https://p${i}.example.test/ [verified:fixture]`, `https://www.linkedin.com/in/fx-${i}/ [verified:fixture]`);
  const PRIV = { prepare: (sql) => ({ bind: (...vals) => ({ sql, vals, first: async () => db.prepare(sql).get(...vals), all: async () => ({ results: db.prepare(sql).all(...vals) }) }) }), async batch(list) { for (const { sql, vals } of list) db.prepare(sql).run(...vals); } };
  const storage = {
    async get(key) { return data.get(key); }, async delete(key) { return data.delete(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) data.set(k, v); else data.set(key, value); },
    async list({ prefix, limit }) { return new Map([...data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit)); },
    async transaction(fn) { return fn(this); },
  };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (raw, opts) => { const url = new URL(raw); calls.push({ url, body: opts?.body && JSON.parse(opts.body) }); return apify(url, opts); });
  const env = { PRIV, CRAWL: { put: async () => {}, head: async () => null }, CRAWL_PLATFORMS: 'homepage', ...on, ...extra };
  const Queue = withCrawl(class { constructor() { this.ctx = { storage }; this.env = env; } }, () => ({ async read() { return null; }, async close() {} }));
  const queue = new Queue();
  const enq = await queue.crawlEnqueue('lip-fixture', Array.from({ length: people }, (_, i) => `p${i + 1}`));
  return { queue, db, data, calls, enq };
}

test('crawl: a LINKEDIN_POSTS_RUNS run enqueues the LinkedIn posts alone, starts the posts actor for 30 days, saves own posts', async (t) => {
  let status = 'RUNNING';
  const f = await crawlFixture(t, 3, (url) => {
    if (url.pathname.endsWith('/runs')) return json({ data: { id: 'run1' } });
    if (url.pathname === '/v2/actor-runs/run1') return json({ data: { status, defaultDatasetId: 'ds1' } });
    if (url.pathname === '/v2/datasets/ds1/items') return json([post('fx-1', '11', 2), post('fx-1', '12', 5), post('fx-2', '21', 50), post('fx-9', '91', 1)]);
    throw new Error(`no fixture for ${url.pathname}`);
  });
  assert.equal(f.enq.queued, 3);
  assert.ok([...f.data.keys()].filter((k) => k.startsWith('crawl-job:')).every((k) => k.endsWith(':linkedin_posts')));
  await f.queue.crawlRun();
  const start = f.calls.find((c) => c.url.pathname.endsWith('/runs'));
  assert.match(start.url.pathname, /harvestapi~linkedin-profile-posts\/runs$/);
  assert.equal(start.body.postedLimit, 'month');
  assert.equal(start.body.includeReposts, false);
  assert.equal(start.body.targetUrls.length, 3);
  status = 'SUCCEEDED';
  await f.queue.crawlRun();
  const rows = f.db.prepare("SELECT person_id, state, reason, chars FROM person_social_status WHERE platform='linkedin_posts' ORDER BY person_id").all();
  assert.deepEqual(rows.map((r) => [r.person_id, r.state, r.reason]), [['p1', 'ok', null], ['p2', 'ok', 'no_recent_posts'], ['p3', 'ok', 'no_recent_posts']]);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM person_social_text WHERE platform='linkedin_posts' AND kind='post'").get().n, 2);
});

test('crawl: a round starts several Apify batches when many people wait', async (t) => {
  let n = 0;
  const f = await crawlFixture(t, 230, (url) => url.pathname.endsWith('/runs') ? json({ data: { id: `run${++n}` } }) : json({ data: { status: 'RUNNING' } }));
  await f.queue.crawlRun();
  const starts = f.calls.filter((c) => c.url.pathname.endsWith('/runs')).map((c) => c.body.targetUrls.length);
  assert.deepEqual(starts, [100, 100, 30]);
  assert.equal(f.data.get('crawl-pace:linkedin-posts-apify').daily, 230);
});

test('reader pause: READER_PAUSE_HOURS sets the rest, within 15 minutes to 24 hours', () => {
  assert.equal(pauseMs({}), 12 * 3600e3);
  assert.equal(pauseMs({ READER_PAUSE_HOURS: '2' }), 2 * 3600e3);
  assert.equal(pauseMs({ READER_PAUSE_HOURS: '0.1' }), 12 * 3600e3);
  assert.equal(pauseMs({ READER_PAUSE_HOURS: '48' }), 12 * 3600e3);
});

test('reader unpause: an operator ends a site\'s rest on one line or every line; status shows each site\'s rest', async () => {
  const vm = await import('node:vm');
  const logging = await import('../../relink-relay/live/observability.js');
  const sites = await import('../sites.js');
  const { loadJoinWorker } = await import('./support/worker-vm.mjs');
  const queueMod = await import('../reader-queue.js'), linesMod = await import('../reader-lines.js');
  const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger('fixture', 'vm'), ...sites, ...queueMod, ...linesMod,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout, fetch: (...a) => globalThis.fetch(...a),
    DurableObject: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } }, Container: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } } });
  const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
  context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
  const { Draft } = loadJoinWorker(context, '{ Draft }');
  const records = new Map();
  const storage = { get: async (k) => records.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) records.set(a, b); else records.set(k, v); }, delete: async (k) => records.delete(k), list: async () => new Map(), transaction: async (fn) => fn(storage) };
  const q = new Draft({ storage }, { READER_COOKIES_B: '{}' });
  await q.pause('x', 3600e3, ['a', 'b']);
  const before = await q.status();
  assert.deepEqual(Object.keys(before.paused).sort(), ['b:x', 'x']);
  const one = await q.unpause('x', 'b');
  assert.deepEqual(Object.keys(one.cleared), ['b:x']);
  assert.ok(records.has('pause:x') && !records.has('pause:b:x'));
  const all = await q.unpause('x', null);
  assert.deepEqual(Object.keys(all.cleared), ['x']);
  assert.equal(records.has('pause:x'), false);
});
