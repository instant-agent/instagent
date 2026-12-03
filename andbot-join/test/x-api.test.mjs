import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readXApiSource, xApiOn, xApiPosts, xHandle } from '../x-api.js';

const now = Date.parse('2026-11-30T12:00:00Z');
const user = { id: '42', username: 'Fixture_Person', name: 'Fixture Person', description: 'Studies robust systems.', location: 'Nowhere', profile_image_url: 'https://pbs.twimg.com/profile_images/1/face_normal.jpg' };
const tweet = (id, created_at, extra = {}) => ({ id, created_at, text: `post ${id}`, ...extra });
const env = { X_SOURCE: 'api', X_BEARER_TOKEN: 'fixture-token' };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function api(routes, calls = []) {
  return async (raw, opts) => {
    const url = new URL(raw);
    calls.push({ url, opts });
    const hit = Object.entries(routes).find(([path]) => url.pathname.startsWith(path));
    if (!hit) throw new Error(`no fixture for ${url.pathname}`);
    return typeof hit[1] === 'function' ? hit[1](url) : hit[1].clone();
  };
}

test('the API is used only when switched on with a token, and only for a profile address', () => {
  assert.equal(xApiOn(env), true);
  assert.equal(xApiOn({ X_SOURCE: 'api' }), false);
  assert.equal(xApiOn({ X_BEARER_TOKEN: 't' }), false);
  assert.equal(xHandle('https://twitter.com/Foo_Bar?lang=en'), 'Foo_Bar');
  assert.equal(xHandle('https://x.com/foo/status/1'), '');
});

test('posts keep the person’s own words: self threads and quote text kept, reposts, replies to others and old posts left out', () => {
  const posts = xApiPosts([
    tweet('1', '2026-11-29T10:00:00.000Z'),
    tweet('2', '2026-11-28T10:00:00.000Z', { referenced_tweets: [{ type: 'retweeted', id: '9' }], text: 'RT @other: hi' }),
    tweet('3', '2026-11-27T10:00:00.000Z', { in_reply_to_user_id: '7', referenced_tweets: [{ type: 'replied_to', id: '8' }] }),
    tweet('4', '2026-11-26T10:00:00.000Z', { in_reply_to_user_id: '42', referenced_tweets: [{ type: 'replied_to', id: '1' }] }),
    tweet('5', '2026-11-25T10:00:00.000Z', { text: 'My take https://t.co/q', referenced_tweets: [{ type: 'quoted', id: '777' }], entities: { urls: [{ url: 'https://t.co/q', expanded_url: 'https://x.com/other/status/777' }] } }),
    tweet('6', '2026-06-01T10:00:00.000Z'),
    tweet('7', '2026-11-24T10:00:00.000Z', { text: 'short', note_tweet: { text: 'the long version' } }),
  ], user, now);
  assert.deepEqual(posts.map((p) => p.url.split('/').pop()), ['1', '4', '5', '7']);
  assert.equal(posts[2].text, 'My take');
  assert.equal(posts[2].quoted_status_id_str, '777');
  assert.equal(posts[3].text, 'the long version');
  assert.equal(posts[0].url, 'https://x.com/Fixture_Person/status/1');
  assert.equal(posts[0].posted_at, '2026-11-29T10:00:00.000Z');
  const many = Array.from({ length: 30 }, (_, i) => tweet(String(100 + i), new Date(now - (i + 1) * 3600e3).toISOString()));
  assert.equal(xApiPosts(many, user, now).length, 20);
});

test('a read gives the profile, the posts and the larger avatar, with the token and a 90-day window', async () => {
  const calls = [];
  const fetcher = api({
    '/2/users/by/username/': json({ data: user }),
    '/2/users/42/tweets': json({ data: [tweet('1', '2026-11-29T10:00:00.000Z')] }),
  }, calls);
  const r = await readXApiSource(env, 'https://twitter.com/fixture_person', { now, fetcher });
  assert.equal(r.title, 'X · @Fixture_Person');
  assert.deepEqual(r.records.map((x) => x.kind), ['profile', 'post']);
  assert.match(r.records[0].text, /Fixture Person[\s\S]*Studies robust systems\.[\s\S]*Location: Nowhere/);
  assert.equal(r.avatar.src, 'https://pbs.twimg.com/profile_images/1/face_400x400.jpg');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer fixture-token');
  const timeline = calls[1].url;
  assert.equal(timeline.searchParams.get('exclude'), 'retweets');
  assert.equal(timeline.searchParams.get('max_results'), '40');
  assert.equal(timeline.searchParams.get('start_time'), '2026-09-01T12:00:00Z');
});

test('a protected account gives its profile only; a missing one is account_missing; a default avatar is not kept', async () => {
  const calls = [];
  const locked = await readXApiSource(env, 'https://x.com/fixture_person', { now, fetcher: api({ '/2/users/by/username/': json({ data: { ...user, protected: true, profile_image_url: 'https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png' } }) }, calls) });
  assert.equal(calls.length, 1);
  assert.deepEqual(locked.records.map((x) => x.kind), ['profile']);
  assert.equal(locked.avatarReason, 'default_avatar');
  await assert.rejects(readXApiSource(env, 'https://x.com/nobody', { now, fetcher: api({ '/2/users/by/username/': json({ errors: [{ title: 'Not Found Error', type: 'https://api.twitter.com/2/problems/resource-not-found' }] }) }) }), { reason: 'account_missing' });
});

test('credits, usage cap, token and server errors fall back to the browser; a rate window says when to come back', async () => {
  const cases = [
    [json({ title: 'CreditsDepleted', type: 'https://api.twitter.com/2/problems/credits' }, 402), 'credits'],
    [json({ title: 'Too Many Requests', type: 'https://api.x.com/2/problems/usage-capped' }, 429), 'usage_capped'],
    [json({ title: 'Unauthorized' }, 401), 'unauthorized'],
    [json({ title: 'Forbidden' }, 403), 'forbidden'],
    [new Response('down', { status: 503 }), 'server'],
  ];
  for (const [response, code] of cases) {
    await assert.rejects(readXApiSource(env, 'https://x.com/a', { now, fetcher: api({ '/2/users/by/username/': response }) }), (e) => e.fallback === true && e.code === code);
  }
  const reset = Math.floor(Date.now() / 1000) + 600;
  await assert.rejects(readXApiSource(env, 'https://x.com/a', { now, fetcher: api({ '/2/users/by/username/': json({ title: 'Too Many Requests', type: 'https://api.x.com/2/problems/rate-limit-exceeded' }, 429, { 'x-rate-limit-reset': String(reset) }) }) }),
    (e) => e.reason === 'rate_limited' && !e.fallback && e.retryAt === reset * 1000);
});

test('Join reads a person’s own X link through the API at once, and queues it for the browser when the API is down', async (t) => {
  const vm = await import('node:vm');
  const logging = await import('../../relink-relay/live/observability.js');
  const sites = await import('../sites.js');
  const { loadJoinWorker } = await import('./support/worker-vm.mjs');
  const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger('fixture', 'vm'), ...sites,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout, fetch: (...a) => globalThis.fetch(...a),
    DurableObject: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } }, Container: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } } });
  const { readFile: read } = await import('node:fs/promises');
  const stateSource = await read(new URL('../draft-state.js', import.meta.url), 'utf8');
  context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
  const { Draft } = loadJoinWorker(context, '{ Draft }');
  const records = new Map(), queued = [];
  const storage = { get: async (k) => records.get(k), put: async (k, v) => records.set(k, v), delete: async (k) => records.delete(k), transaction: async (fn) => fn(storage) };
  records.set('meta', { id: '0123456789abcdef' });
  records.set('items', []);
  const e = { ...env, READER_KEY: 'fixture', READER_LOCAL_SITES: 'x', DRAFT: { idFromName: (n) => n, get: () => ({ enqueue: async (job) => { queued.push(job); return { ok: true }; } }) } };
  const draft = new Draft({ storage }, e);
  t.mock.method(globalThis, 'fetch', api({
    '/2/users/by/username/': json({ data: { ...user, profile_image_url: undefined } }),
    '/2/users/42/tweets': json({ data: [tweet('1', new Date(Date.now() - 86400e3).toISOString(), { text: 'Shipped the fixture today.' })] }),
  }));
  const r = await draft.read({ kind: 'link', url: 'https://twitter.com/fixture_person', iid: 'i1' });
  assert.equal(queued.length, 0);
  assert.equal(r.title, 'X · @Fixture_Person');
  assert.match(r.text, /Studies robust systems\.[\s\S]*Shipped the fixture today\./);

  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async (raw) => String(raw).startsWith('https://api.x.com/') ? json({ title: 'CreditsDepleted' }, 402) : new Response('', { status: 404 }));
  const waiting = await draft.read({ kind: 'link', url: 'https://x.com/fixture_person', iid: 'i2' });
  assert.equal(JSON.stringify(waiting.wait), JSON.stringify({ site: 'x', url: 'https://x.com/fixture_person' }));
  assert.equal(queued[0].site, 'x');
});
