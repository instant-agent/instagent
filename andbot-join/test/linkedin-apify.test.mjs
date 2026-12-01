import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { apifyResult, itemUrl, linkedinApifyOn, linkedinApifyRun, linkedinJoinOn, linkedinOnlyRun, linkedinUrl, readLinkedInApify } from '../linkedin-apify.js';
import { withCrawl } from '../crawl.js';

// Fictional people only.
const on = { LINKEDIN_SOURCE: 'apify', APIFY_TOKEN: 'apify_api_fixture' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const item = (vanity, extra = {}) => ({
  originalQuery: { query: `https://www.linkedin.com/in/${vanity}` }, linkedinUrl: `https://www.linkedin.com/in/${vanity}`,
  firstName: 'Fixture', lastName: vanity, headline: 'Research scientist', about: 'Works on fictional systems.',
  location: { linkedinText: 'Nowhere City' }, registeredAt: '2010-01-01', premium: true, emails: ['someone@example.invalid'],
  experience: [{ position: 'Scientist', companyName: 'Fixture Lab', startDate: { text: 'Jan 2024' }, endDate: { text: 'Present' }, description: 'Leads the fixture team.' },
    { position: 'Intern', companyName: 'Other Co', startDate: { text: '2022' }, endDate: { text: '2023' } }],
  education: [{ schoolName: 'Fixture University', degree: 'PhD', fieldOfStudy: 'Computer Science', period: '2018 - 2023' }],
  publications: [{ title: 'A Fictional Paper', publishedAt: '2025' }], honorsAndAwards: [{ title: 'Best Fixture Award', issuedBy: 'Fixture Society' }],
  ...extra,
});

test('switches: the crawl needs LINKEDIN_SOURCE=apify, the Join page LINKEDIN_JOIN, both a token', () => {
  assert.equal(linkedinApifyOn(on), true);
  assert.equal(linkedinApifyOn({ LINKEDIN_SOURCE: 'apify' }), false);
  assert.equal(linkedinApifyRun(on, 'any-run'), true);
  const scoped = { ...on, LINKEDIN_SOURCE: 'apify:li-trial, other-trial' };
  assert.deepEqual([linkedinApifyOn(scoped), linkedinApifyRun(scoped, 'li-trial'), linkedinApifyRun(scoped, 'other-trial'), linkedinApifyRun(scoped, 'invitees-pub')], [true, true, true, false]);
  assert.equal(linkedinApifyRun({ ...on, LINKEDIN_SOURCE: 'apifyx' }, 'li-trial'), false);
  assert.deepEqual([linkedinOnlyRun(scoped, 'li-trial'), linkedinOnlyRun(scoped, 'invitees-pub'), linkedinOnlyRun(on, 'li-trial')], [true, false, false]);
  assert.equal(linkedinJoinOn({ ...on }, 'a@example.invalid'), false);
  assert.equal(linkedinJoinOn({ ...on, LINKEDIN_JOIN: 'on' }, ''), true);
  assert.equal(linkedinJoinOn({ ...on, LINKEDIN_JOIN: 'tester@example.invalid, +10000000000' }, 'Tester@example.invalid'), true);
  assert.equal(linkedinJoinOn({ ...on, LINKEDIN_JOIN: 'tester@example.invalid' }, 'other@example.invalid'), false);
  assert.equal(linkedinJoinOn({ LINKEDIN_JOIN: 'on' }, ''), false);
  assert.equal(linkedinUrl('https://linkedin.com/in/Fixture-One?trk=x'), 'https://www.linkedin.com/in/fixture-one/');
  assert.equal(linkedinUrl('https://www.linkedin.com/company/acme/'), '');
  assert.equal(itemUrl({ originalQuery: { query: 'https://www.linkedin.com/in/old-name' }, linkedinUrl: 'https://www.linkedin.com/in/new-name' }), 'https://www.linkedin.com/in/old-name/');
});

test('an item becomes the profile, experience, education and accomplishments; sign-up date, premium and e-mails are not kept', () => {
  const url = 'https://www.linkedin.com/in/fx/';
  const r = apifyResult(item('fx', { photo: 'https://media.licdn.com/dms/image/fixture.jpg' }), url);
  assert.deepEqual(r.records.map((x) => [x.kind, x.url]), [['profile', url], ['page', `${url}#experience`], ['page', `${url}#education`], ['page', `${url}#accomplishments`]]);
  assert.match(r.records[0].text, /Fixture fx[\s\S]*Research scientist[\s\S]*Location: Nowhere City[\s\S]*fictional systems/);
  assert.match(r.records[1].text, /Scientist · Fixture Lab · Jan 2024 – Present\n\nLeads the fixture team\.[\s\S]*Intern · Other Co · 2022 – 2023/);
  assert.match(r.records[2].text, /Fixture University · PhD, Computer Science · 2018 - 2023/);
  assert.match(r.records[3].text, /A Fictional Paper[\s\S]*Best Fixture Award/);
  const all = JSON.stringify(r);
  assert.doesNotMatch(all, /example\.invalid|2010-01-01|premium/);
  assert.deepEqual(r.avatar, { src: 'https://media.licdn.com/dms/image/fixture.jpg', how: 'api', avatar: true });
  assert.equal(apifyResult({ status: 404, error: 'Profile not found' }, url).reason, 'account_missing');
  assert.equal(apifyResult(undefined, url).reason, 'other');
});

test('the Join read runs one profile synchronously and says when it is gone', async () => {
  const calls = [];
  const fetcher = async (raw, opts) => { calls.push({ url: new URL(raw), opts }); return json([item('fx')]); };
  const r = await readLinkedInApify(on, 'https://www.linkedin.com/in/FX/', { fetcher });
  assert.equal(r.title, 'LinkedIn · Fixture fx');
  assert.match(calls[0].url.pathname, /harvestapi~linkedin-profile-scraper\/run-sync-get-dataset-items$/);
  assert.equal(calls[0].opts.headers.authorization, 'Bearer apify_api_fixture');
  assert.deepEqual(JSON.parse(calls[0].opts.body).queries, ['https://www.linkedin.com/in/fx/']);
  await assert.rejects(readLinkedInApify(on, 'https://www.linkedin.com/in/gone/', { fetcher: async () => json([{ status: 404, error: 'not found', originalQuery: { query: 'https://www.linkedin.com/in/gone' } }]) }), { reason: 'account_missing' });
  await assert.rejects(readLinkedInApify(on, 'https://www.linkedin.com/in/fx/', { fetcher: async () => json({ error: { type: 'not-enough-usage' } }, 402) }), (e) => e.account === true && e.code === 'payment');
});

async function crawlFixture(t, apify, extra = {}) {
  const db = new DatabaseSync(':memory:'), data = new Map(), reads = [];
  db.exec(await readFile(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  db.exec(`CREATE TABLE invitee (invitee_id TEXT, author_ids TEXT);
    CREATE TABLE author_contact (author_id TEXT, name TEXT, homepage TEXT, linkedin TEXT);
    INSERT INTO author_contact VALUES ('1','Fixture One','','https://www.linkedin.com/in/fx-one/ [verified:fixture]'),
      ('2','Fixture Two','','https://www.linkedin.com/in/FX-Two [verified:fixture]'), ('3','Fixture Three','','https://www.linkedin.com/company/fx-co/ [verified:fixture]'),
      ('4','Fixture Four','','');`);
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
  const env = { PRIV, CRAWL: { put: async () => {}, head: async () => null }, CRAWL_PLATFORMS: 'homepage', ...on, ...extra };
  const Queue = withCrawl(class { constructor() { this.ctx = { storage }; this.env = env; } }, () => ({ async read(site, url) { reads.push([site, url]); return { reason: 'other' }; }, async close() {} }));
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (raw, opts) => { const url = new URL(raw); calls.push({ url, opts }); return apify(url, opts); });
  const queue = new Queue();
  const enq = await queue.crawlEnqueue('li-fixture', ['p1', 'p2', 'p3', 'p4']);
  return { queue, db, data, reads, calls, enq };
}

test('crawl: LINKEDIN_SOURCE alone adds LinkedIn, starts one Apify batch, and saves each person when the run is done', async (t) => {
  let status = 'RUNNING';
  const f = await crawlFixture(t, (url) => {
    if (url.pathname.endsWith('/runs')) return json({ data: { id: 'run1' } });
    if (url.pathname === '/v2/actor-runs/run1') return json({ data: { status, defaultDatasetId: 'ds1' } });
    if (url.pathname === '/v2/datasets/ds1/items') return json([item('fx-one'), { ...item('fx-two'), originalQuery: { query: 'https://www.linkedin.com/in/FX-Two' }, linkedinUrl: 'https://www.linkedin.com/in/fx-renamed' }]);
    throw new Error(`no fixture for ${url.pathname}`);
  });
  // 4 people × (homepage + linkedin)
  assert.equal(f.enq.queued, 8);
  await f.queue.crawlRun();
  const start = f.calls.find((c) => c.url.pathname.endsWith('/runs'));
  assert.match(start.url.pathname, /harvestapi~linkedin-profile-scraper\/runs$/);
  assert.deepEqual(JSON.parse(start.opts.body).queries.sort(), ['https://www.linkedin.com/in/fx-one/', 'https://www.linkedin.com/in/fx-two/']);
  assert.equal(f.reads.length, 0);
  assert.equal(f.data.get('crawl-job:li-fixture:p1:linkedin').apifyRun, 'run1');
  // the company page is not a profile
  assert.deepEqual(Object.values(f.db.prepare("SELECT state, reason FROM person_social_status WHERE person_id='p3' AND platform='linkedin'").get()), ['failed', 'unrecognized']);
  // still running: nothing saved yet
  await f.queue.crawlRun();
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM person_social_status WHERE platform='linkedin' AND state='ok'").get().n, 0);
  status = 'SUCCEEDED';
  await f.queue.crawlRun();
  const ok = f.db.prepare("SELECT person_id, chars FROM person_social_status WHERE platform='linkedin' AND state='ok' ORDER BY person_id").all();
  assert.deepEqual(ok.map((r) => r.person_id), ['p1', 'p2']);
  const kinds = f.db.prepare("SELECT kind, url FROM person_social_text WHERE person_id='p2' AND platform='linkedin' ORDER BY url").all();
  assert.deepEqual(kinds.map((r) => r.url), ['https://www.linkedin.com/in/FX-Two', 'https://www.linkedin.com/in/FX-Two#accomplishments', 'https://www.linkedin.com/in/FX-Two#education', 'https://www.linkedin.com/in/FX-Two#experience']);
  assert.equal(f.data.has('crawl-apify-run:run1'), false);
  assert.equal([...f.data.keys()].some((k) => k.endsWith(':linkedin')), false);
});

test('crawl: a failed Apify run puts its people back once, then marks them failed; an account problem pauses starts', async (t) => {
  let n = 0;
  const f = await crawlFixture(t, (url) => {
    if (url.pathname.endsWith('/runs')) return json({ data: { id: `run${++n}` } });
    if (url.pathname.startsWith('/v2/actor-runs/')) return json({ data: { status: 'FAILED' } });
    throw new Error(`no fixture for ${url.pathname}`);
  }, { READER_PACE: JSON.stringify({ 'linkedin-apify': { gap: 0 } }) });
  await f.queue.crawlRun();
  await f.queue.crawlRun();
  assert.equal(f.data.get('crawl-job:li-fixture:p1:linkedin').apifyTries, 1);
  assert.equal(f.data.get('crawl-job:li-fixture:p1:linkedin').apifyRun, 'run2');
  await f.queue.crawlRun();
  assert.deepEqual(Object.values(f.db.prepare("SELECT state, reason FROM person_social_status WHERE person_id='p1' AND platform='linkedin'").get()), ['failed', 'other']);

  t.mock.restoreAll();
  const g = await crawlFixture(t, (url) => url.pathname.endsWith('/runs') ? json({ error: { type: 'not-enough-usage' } }, 402) : json({}));
  await g.queue.crawlRun();
  assert.ok(g.data.get('crawl-pace:linkedin-apify').next > Date.now() + 50 * 60e3);
  assert.equal(g.data.get('crawl-job:li-fixture:p1:linkedin').apifyRun, undefined);
});

test('crawl: without LINKEDIN_SOURCE nothing reaches Apify and LinkedIn is not added', async (t) => {
  const f = await crawlFixture(t, () => { throw new Error('Apify called'); }, { LINKEDIN_SOURCE: '' });
  assert.equal(f.enq.queued, 4);
  await f.queue.crawlRun();
  assert.equal(f.calls.filter((c) => c.url.hostname === 'api.apify.com').length, 0);
});

test('Join reads a person’s own LinkedIn link through Apify when it is on for the draft, and queues it otherwise', async (t) => {
  const vm = await import('node:vm');
  const logging = await import('../../relink-relay/live/observability.js');
  const sites = await import('../sites.js');
  const { loadJoinWorker } = await import('./support/worker-vm.mjs');
  const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger('fixture', 'vm'), ...sites,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout, fetch: (...a) => globalThis.fetch(...a),
    DurableObject: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } }, Container: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } } });
  const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
  context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
  const { Draft } = loadJoinWorker(context, '{ Draft }');
  const make = (envExtra) => {
    const records = new Map([['meta', { id: '0123456789abcdef', contact: 'tester@example.invalid' }], ['items', []]]), queued = [];
    const storage = { get: async (k) => records.get(k), put: async (k, v) => records.set(k, v), delete: async (k) => records.delete(k), transaction: async (fn) => fn(storage) };
    const e = { APIFY_TOKEN: 'apify_api_fixture', READER_KEY: 'fixture', ...envExtra, DRAFT: { idFromName: (n) => n, get: () => ({ enqueue: async (job) => { queued.push(job); return { ok: true }; } }) } };
    return { draft: new Draft({ storage }, e), queued };
  };
  t.mock.method(globalThis, 'fetch', async (raw) => String(raw).startsWith('https://api.apify.com/') ? json([item('fx')]) : new Response('', { status: 404 }));
  const a = make({ LINKEDIN_JOIN: 'tester@example.invalid' });
  const r = await a.draft.read({ kind: 'link', url: 'https://www.linkedin.com/in/fx/', iid: 'i1' });
  assert.equal(a.queued.length, 0);
  assert.match(r.text, /Research scientist[\s\S]*Scientist · Fixture Lab/);
  const b = make({ LINKEDIN_JOIN: 'someone-else@example.invalid' });
  const waiting = await b.draft.read({ kind: 'link', url: 'https://www.linkedin.com/in/fx/', iid: 'i2' });
  assert.equal(JSON.stringify(waiting.wait), JSON.stringify({ site: 'linkedin', url: 'https://www.linkedin.com/in/fx/' }));
  assert.equal(b.queued[0].site, 'linkedin');
});

test('crawl: a run named in LINKEDIN_SOURCE=apify:<run> crawls LinkedIn alone; other runs take none', async (t) => {
  const f = await crawlFixture(t, (url) => url.pathname.endsWith('/runs') ? json({ data: { id: 'run1' } }) : json({ data: { status: 'RUNNING' } }), { LINKEDIN_SOURCE: 'apify:li-fixture' });
  assert.equal(f.enq.queued, 4);
  assert.equal([...f.data.keys()].filter((k) => k.startsWith('crawl-job:li-fixture:')).every((k) => k.endsWith(':linkedin')), true);
  const other = await f.queue.crawlEnqueue('invitees-fixture', ['p1', 'p2']);
  assert.equal(other.queued, 2);
  assert.equal([...f.data.keys()].filter((k) => k.startsWith('crawl-job:invitees-fixture:')).every((k) => k.endsWith(':homepage')), true);
});

test('crawl: LINKEDIN_APIFY_DAILY sets the day\'s cap of people started through Apify', async (t) => {
  const starts = [];
  const f = await crawlFixture(t, (url, opts) => {
    if (url.pathname.endsWith('/runs')) { starts.push(JSON.parse(opts.body).queries.length); return json({ data: { id: `run${starts.length}` } }); }
    return json({ data: { status: 'RUNNING' } });
  }, { LINKEDIN_APIFY_DAILY: '1' });
  await f.queue.crawlRun();
  assert.deepEqual(starts, [1]);
  t.mock.restoreAll();
  const g = await crawlFixture(t, (url) => url.pathname.endsWith('/runs') ? json({ data: { id: 'run1' } }) : json({ data: { status: 'RUNNING' } }), { LINKEDIN_APIFY_DAILY: 'x' });
  await g.queue.crawlRun();
  assert.equal(g.data.get('crawl-pace:linkedin-apify').daily, 2);
});
