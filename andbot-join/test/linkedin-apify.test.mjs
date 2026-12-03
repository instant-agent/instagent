import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { apifyResult, itemUrl, linkedinJoinOn, linkedinUrl, readLinkedInApify } from '../linkedin-apify.js';

// Fictional people only.
const on = { APIFY_TOKEN: 'apify_api_fixture' };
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

test('Join reads only for an enabled draft with a configured token', () => {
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
    const e = { APIFY_TOKEN: 'apify_api_fixture', READER_KEY: 'fixture', READER_LOCAL_SITES: 'linkedin', ...envExtra, DRAFT: { idFromName: (n) => n, get: () => ({ enqueue: async (job) => { queued.push(job); return { ok: true }; } }) } };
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
