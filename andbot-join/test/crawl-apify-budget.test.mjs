import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { withCrawl } from '../crawl.js';

const now = Date.UTC(2026, 11, 1);
const json = (body, status = 200) => Response.json(body, { status });
const linkedin = (id) => `https://www.linkedin.com/in/fixture-${id}/`;
const profileRun = (id) => `crawl-apify-run:${id}`;
const postsRun = (id) => `crawl-apify-posts:${id}`;
const profileJob = (id) => `crawl-job:profiles-fixture:p${id}:linkedin`;

async function crawlFixture(t, people, { afterWrite, onApifyCall, startStatus = 200 } = {}) {
  t.mock.timers.enable({ apis: ['Date'], now });
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(await readFile(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  db.exec('CREATE TABLE author_contact (author_id TEXT, name TEXT, homepage TEXT, linkedin TEXT)');
  const insert = db.prepare('INSERT INTO author_contact VALUES (?, ?, ?, ?)');
  for (let id = 1; id <= people; id++) {
    insert.run(String(id), `Fixture Person ${id}`, `https://p${id}.example.test/ [verified:fixture]`, `${linkedin(id)} [verified:fixture]`);
  }
  const PRIV = {
    prepare: (sql) => ({ bind: (...vals) => ({
      sql, vals, first: async () => db.prepare(sql).get(...vals),
      all: async () => ({ results: db.prepare(sql).all(...vals) }),
    }) }),
    async batch(list) { for (const { sql, vals } of list) db.prepare(sql).run(...vals); },
  };
  const data = new Map();
  const storage = {
    async get(key) { return data.get(key); },
    async delete(key) { return data.delete(key); },
    async put(key, value) {
      if (typeof key === 'object') for (const [k, v] of Object.entries(key)) data.set(k, v);
      else data.set(key, value);
    },
    async list({ prefix, limit }) {
      return new Map([...data].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit));
    },
    async transaction(fn) { return fn(this); },
  };
  const writes = new Map(), bodies = new Map(), batches = new Map(), calls = [];
  const env = {
    PRIV, CRAWL_PLATFORMS: 'homepage', LINKEDIN_SOURCE: 'apify:profiles-fixture',
    LINKEDIN_POSTS_RUNS: 'posts-fixture', APIFY_TOKEN: 'apify_api_fixture',
    READER_PACE: JSON.stringify({ 'linkedin-apify': { gap: 0 } }),
    CRAWL: {
      async put(key, bytes) {
        bodies.set(key, new TextDecoder().decode(bytes));
        writes.set(key, (writes.get(key) || 0) + 1);
        afterWrite?.(key);
      },
      async head() { return null; },
    },
  };
  let status = 'SUCCEEDED';
  t.mock.method(globalThis, 'fetch', async (raw, opts) => {
    const url = new URL(raw);
    calls.push(url);
    if (url.hostname.endsWith('.example.test')) {
      if (url.pathname !== '/') return new Response(null, { status: 404 });
      const name = `Fixture Person ${url.hostname.match(/^p(\d+)/)[1]}`;
      return new Response(`<title>${name}</title><main><h1>${name}</h1><p>${`${name} studies fictional systems. `.repeat(12)}</p></main>`,
        { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    assert.equal(url.hostname, 'api.apify.com');
    onApifyCall?.(url);
    if (url.pathname.endsWith('/runs')) {
      if (startStatus !== 200) return json({ error: { type: 'not-enough-usage' } }, startStatus);
      const { queries, targetUrls } = JSON.parse(opts.body);
      const id = `batch${batches.size + 1}`;
      batches.set(id, { urls: queries || targetUrls, posts: !!targetUrls });
      return json({ data: { id } });
    }
    if (url.pathname.startsWith('/v2/actor-runs/')) {
      const id = url.pathname.split('/').at(-1);
      assert.ok(batches.has(id));
      return json({ data: { status, defaultDatasetId: id } });
    }
    const dataset = /^\/v2\/datasets\/([^/]+)\/items$/.exec(url.pathname);
    assert.ok(dataset, `unexpected Apify request ${url.pathname}`);
    const { urls, posts } = batches.get(dataset[1]);
    return json(urls.map((profile) => posts ? {
      type: 'post', author: { linkedinUrl: profile }, content: 'A fictional update about research.',
      postedAt: { date: new Date(now).toISOString() },
    } : { linkedinUrl: profile, firstName: 'Fixture', headline: 'Fictional research' }));
  });
  const Queue = withCrawl(class {
    constructor() { this.ctx = { storage }; this.env = env; }
  }, () => ({ async read() { assert.fail('unexpected browser read'); }, async close() {} }));
  const queue = new Queue();
  const enqueue = (run, ids) => queue.crawlEnqueue(run, ids.map((id) => `p${id}`));
  return { queue, db, data, bodies, writes, batches, calls, enqueue, setStatus(value) { status = value; } };
}

test('Apify can collect 450 people and the same round still reads and saves public homepages', async (t) => {
  const f = await crawlFixture(t, 450);
  await f.enqueue('posts-fixture', Array.from({ length: 450 }, (_, i) => i + 1));
  assert.deepEqual(await f.queue.crawlRun(), { processed: 0, failed: 0, pending: 450 });
  assert.deepEqual([...f.batches.values()].map(({ urls }) => urls.length), [100, 100, 100, 100, 50]);
  await f.enqueue('public-fixture', [1, 2, 3]);

  assert.deepEqual(await f.queue.crawlRun(), { processed: 453, failed: 0, pending: 0 });
  const homepages = f.db.prepare("SELECT state, text, text_ref FROM person_social_status JOIN person_social_text USING (person_id, platform, run_id) WHERE platform='homepage'").all();
  assert.equal(homepages.length, 3);
  for (const { state, text, text_ref } of homepages) {
    assert.equal(state, 'ok');
    assert.match(text, /studies fictional systems/);
    assert.match(f.bodies.get(text_ref), /studies fictional systems/);
  }
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM person_social_status WHERE platform='linkedin_posts' AND state='ok'").get().n, 450);
  assert.deepEqual(f.calls.filter((url) => url.hostname.endsWith('.example.test') && url.pathname === '/').map((url) => url.hostname).sort(),
    ['p1.example.test', 'p2.example.test', 'p3.example.test']);
});

test('the shared collection deadline preserves an unfinished batch and starts new batches as before', async (t) => {
  let slow = true;
  const f = await crawlFixture(t, 5, { afterWrite(key) {
    if (slow && key.startsWith('text/profiles-fixture/')) t.mock.timers.tick(30_000);
  } });
  await f.enqueue('profiles-fixture', [1, 2, 3]);
  await f.enqueue('posts-fixture', [4]);
  await f.queue.crawlRun();
  const originalRun = f.data.get(profileRun('batch1'));
  await f.enqueue('profiles-fixture', [5]);
  await f.enqueue('public-fixture', [1]);

  assert.deepEqual(await f.queue.crawlRun(), { processed: 3, failed: 0, pending: 3 });
  assert.equal(Date.now(), now + 60_000);
  assert.deepEqual(f.data.get(profileRun('batch1')), originalRun);
  assert.equal(f.data.has(profileJob(1)), false);
  assert.equal(f.data.has(profileJob(2)), false);
  assert.equal(f.data.get(profileJob(3)).apifyRun, 'batch1');
  assert.equal(f.data.has(postsRun('batch2')), true);
  assert.equal(f.calls.some((url) => url.pathname === '/v2/actor-runs/batch2'), false);
  assert.equal(f.data.get(profileJob(5)).apifyRun, 'batch3');
  assert.equal(f.db.prepare("SELECT state FROM person_social_status WHERE platform='homepage'").get().state, 'ok');

  slow = false;
  assert.deepEqual(await f.queue.crawlRun(), { processed: 3, failed: 0, pending: 0 });
  for (const key of [profileRun('batch1'), postsRun('batch2'), profileRun('batch3')]) assert.equal(f.data.has(key), false);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM person_social_status WHERE state='ok'").get().n, 6);
  assert.equal(f.writes.size, 6);
  assert.ok([...f.writes.values()].every((count) => count === 1));
});

test('a status request that uses up the budget leaves the dataset for the next round', async (t) => {
  let slow = true;
  const f = await crawlFixture(t, 1, { onApifyCall(url) {
    if (slow && url.pathname === '/v2/actor-runs/batch1') t.mock.timers.tick(60_000);
  } });
  await f.enqueue('profiles-fixture', [1]);
  await f.queue.crawlRun();

  assert.deepEqual(await f.queue.crawlRun(), { processed: 0, failed: 0, pending: 1 });
  assert.equal(f.calls.some((url) => url.pathname === '/v2/datasets/batch1/items'), false);
  assert.equal(f.data.get(profileJob(1)).apifyRun, 'batch1');
  assert.equal(f.data.has(profileRun('batch1')), true);

  slow = false;
  assert.deepEqual(await f.queue.crawlRun(), { processed: 1, failed: 0, pending: 0 });
  assert.equal(f.data.has(profileRun('batch1')), false);
});

test('a failed batch is requeued once and then counted as failed', async (t) => {
  const f = await crawlFixture(t, 1);
  f.setStatus('FAILED');
  await f.enqueue('profiles-fixture', [1]);
  assert.deepEqual(await f.queue.crawlRun(), { processed: 0, failed: 0, pending: 1 });
  assert.deepEqual(await f.queue.crawlRun(), { processed: 0, failed: 0, pending: 1 });
  assert.equal(f.data.get(profileJob(1)).apifyTries, 1);
  assert.equal(f.data.get(profileJob(1)).apifyRun, 'batch2');
  assert.equal(f.data.has(profileRun('batch1')), false);
  assert.deepEqual(await f.queue.crawlRun(), { processed: 1, failed: 1, pending: 0 });
  assert.deepEqual(Object.values(f.db.prepare('SELECT state, reason FROM person_social_status').get()), ['failed', 'other']);
  assert.equal(f.batches.size, 2);
  assert.equal(f.data.has(profileRun('batch2')), false);
});

test('a 402 on batch start leaves jobs pending and pauses starts for one hour', async (t) => {
  const f = await crawlFixture(t, 1, { startStatus: 402 });
  await f.enqueue('profiles-fixture', [1]);
  assert.deepEqual(await f.queue.crawlRun(), { processed: 0, failed: 0, pending: 1 });
  assert.equal(f.data.get('crawl-pace:linkedin-apify').next, now + 3600e3);
  assert.equal(f.data.get(profileJob(1)).apifyRun, undefined);
  t.mock.timers.tick(3600e3 - 1);
  await f.queue.crawlRun();
  assert.equal(f.calls.length, 1);
  t.mock.timers.tick(1);
  await f.queue.crawlRun();
  assert.equal(f.calls.length, 2);
});
