import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { relayWithOwners } from './support/relay-owner.mjs';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { sayAims, aimsText, MAX_AIMS, reviewPrefs } from '../aims.js';
import { draftIdentityProof, handleIdentityProof, persistOwnerBinding, tokenDigest, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState, readBuildProvenance } from '../identity-proof.js';
import { webcrypto, randomUUID } from 'node:crypto';
import { handleBase } from '../handle-base.js';
import { keepPics, FIT, fits, isJpeg } from '../pics.js';
import * as quality from '../quality.js';
import { profileOf, SITES, SHORT } from '../sites.js';
import { enqueueJob } from '../reader-queue.js';
import { runReader, readerSites, cookieSites, cookieShape } from '../reader-cf.js';
import { localSites, linesShape } from '../reader-lines.js';

const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
const clone = value => value === undefined ? undefined : structuredClone(value);
class MemoryStorage {
  records = new Map(); alarm = null; tail = Promise.resolve();
  async get(key) { return Array.isArray(key) ? new Map(key.filter(k => this.records.has(k)).map(k => [k, clone(this.records.get(k))])) : clone(this.records.get(key)); }
  async put(key, value) { if (typeof key === 'object') { for (const [k, v] of Object.entries(key)) this.records.set(k, clone(v)); } else this.records.set(key, clone(value)); }
  async delete(key) { if (Array.isArray(key)) { for (const item of key) this.records.delete(item); return key.length; } return this.records.delete(key); }
  async list({ prefix = '', limit = Infinity } = {}) { return new Map([...this.records].filter(([key]) => key.startsWith(prefix)).slice(0, limit).map(([key, value]) => [key, clone(value)])); }
  async setAlarm(time) { this.alarm = time; }
  async deleteAlarm() { this.alarm = null; }
  async getAlarm() { return this.alarm; }
  async transaction(fn) { const run = this.tail.then(() => fn(this)); this.tail = run.catch(() => {}); return run; }
}
class Files {
  records = new Map();
  async put(key, value) { this.records.set(key, value instanceof Uint8Array ? value : String(value)); }
  async get(key) { const body = this.records.get(key); if (body === undefined) return null; const bin = body instanceof Uint8Array; return { text: async () => bin ? new TextDecoder().decode(body) : body, arrayBuffer: async () => bin ? body.slice().buffer : new TextEncoder().encode(body).buffer }; }
  async delete(key) { for (const entry of Array.isArray(key) ? key : [key]) this.records.delete(entry); }
}
// a stand-in for the browser that makes pictures fit (reader-cf.js shrinkPics): a test sets context.shrinkPics
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), keepPics, FIT, fits, isJpeg, btoa, atob, ...quality, shrinkPics: async (env, jobs) => jobs.map(() => null), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity,
  handleBase, sayAims, aimsText, MAX_AIMS, reviewPrefs, draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState, readBuildProvenance, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
  profileOf, SITES, SHORT, enqueueJob, feishuToken: value => String(value || '').match(/\/(?:wiki|docx)\/(\w+)/)?.[1], strFromU8: bytes => new TextDecoder().decode(bytes),
});
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
Object.assign(context, { runReader, readerSites, cookieSites, cookieShape, localSites, linesShape });
const { Draft, worker, reviewUrl } = loadJoinWorker(context, '{ Draft, worker, reviewUrl }');

async function setup() {
  const storage = new MemoryStorage(), FILES = new Files(), kv = new Map(), agents = new Map(), calls = [];
  let failCatalog = 0, failGeneric = 0;
  const RL = { get: async (key, type) => { const value = kv.get(key); return type === 'json' && typeof value === 'string' ? JSON.parse(value) : clone(value); }, put: async (key, value) => kv.set(key, value), delete: async key => kv.delete(key) };
  const env = {
    FILES, RL, CONFIRM_LIVE: '1', OPS_KEY: 'test-key', STEP_WAIT_MS: 0,
    RELAY: { fetch: async request => {
      const url = new URL(request.url); calls.push([request.method, url.pathname]);
      if (/^\/admin\/agent\/[^/]+\/build-provenance$/.test(url.pathname)) {
        const doc = agents.get(url.pathname.split('/')[3]);
        return doc ? Response.json({ handle: doc.handle, optIn: doc.verification.opt_in, operationId: doc.verification.operationId }) : Response.json({ error: 'build_provenance_missing' }, { status: 404 });
      }
      if (url.pathname.startsWith('/admin/agent/')) {
        const handle = url.pathname.split('/').at(-1);
        if (request.method === 'PUT') { agents.set(handle, await request.json()); await RL.put('dir', JSON.stringify([...agents.keys()].map(handle => ({ handle })))); return Response.json({ ok: true, handle, chunks: 1, embedded: 1 }); }
        return agents.has(handle) ? Response.json(agents.get(handle)) : new Response('', { status: 404 });
      }
      // the relay's answer to added material: how many sources it took (11-26)
      if (request.method === 'POST' && /^\/admin\/sources\/[^/]+$/.test(url.pathname)) return Response.json({ added: (await request.clone().json()).sources?.length || 0, chunks: 1 });
      if (url.pathname.startsWith('/admin/catalog/') && failCatalog > 0) { failCatalog--; return new Response('catalog failed once', { status: 500 }); }
      if (url.pathname.startsWith('/admin/generic/') && failGeneric > 0) { failGeneric--; return Response.json({ error: 'Unexpected non-whitespace character after JSON at position 242 (line 3 column 1)' }, { status: 500 }); }
      return Response.json({ items: [] });
    } },
    DRAFT: { idFromName: x => x, get: () => ({ missAdd: async () => ({}), bots: async () => [], botAdd: async () => ({ ok: true }) }) },
  };
  env.RELAY = relayWithOwners(env.RELAY.fetch);
  const draft = new Draft({ storage }, env);
  await draft.init({ id: '0123456789abcdef', name: 'Tester', lang: 'zh' }, 'hash');
  return { draft, storage, FILES, env, calls, failCatalog: (n = 9) => { failCatalog = n; }, failGeneric: (n = 9) => { failGeneric = n; } };
}
const op = () => ({ operationId: randomUUID() });
async function ready(draft) { await draft.addText('Material for a real bot'); await draft.alarm(); assert.equal((await draft.state()).phase, 'ready'); }

test('READER_PAUSE blocks cloud and desk reads while scheduled stale jobs still become misses', async () => {
  const pending = [], misses = [], stale = [];
  const draft = '0123456789abcdef';
  const q = {
    status: async () => ({ queued: 3 }),
    stale: async (age) => { stale.push(age); return [{ draft, iid: 'old', site: 'x' }]; },
    noteRun: async () => assert.fail('cloud reader ran while paused'),
  };
  const env = { READER_PAUSE: '1', READER_KEY: 'fixture-reader', CRAWL: {}, PRIV: {}, DRAFT: {
    idFromName: (x) => x,
    get: (id) => id === '_reader' ? q : { missFor: async (...args) => misses.push([id, ...args]) },
  } };
  assert.deepEqual(await runReader(env), { ran: false, paused: true });
  await worker.scheduled({ cron: '*/5 * * * *' }, env, { waitUntil: (job) => pending.push(job) });
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.deepEqual(stale, [24 * 3600e3]);
  assert.deepEqual(misses.map((row) => row.slice(0, 3)), [[draft, 'old', 'reader_stuck']]);
  const desk = new Request('https://worker.example/join/api/reader/desk', {
    method: 'POST', headers: { 'x-reader-key': env.READER_KEY }, body: JSON.stringify({ url: 'https://x.com/fixture' }),
  });
  assert.deepEqual(await (await worker.fetch(desk, env, {})).json(), { ran: false, paused: true });
  const request = new Request('https://worker.example/join/api/reader/status', { headers: { 'x-reader-key': env.READER_KEY } });
  const status = await (await worker.fetch(request, env, {})).json();
  assert.equal(status.paused, true);
  assert.equal(status.queued, 3);
  env.READER_PAUSE = 'true';
  assert.equal((await (await worker.fetch(request, env, {})).json()).paused, false);
});

test('a full reader queue persists a retryable material and a later retry really enqueues it', async () => {
  const { draft, env } = await setup(), storage = new MemoryStorage();
  const reader = new Draft({ storage }, env), get = env.DRAFT.get;
  env.DRAFT.get = id => id === '_reader' ? reader : get(id);
  env.READER_FAKE = '1';
  await storage.put('q', Array.from({ length: 3000 }, (_, i) => ({ draft: 'old', iid: String(i) })));
  await draft.addLinks(['https://x.com/tester']);
  await draft.alarm();
  const [item] = (await draft.state()).items;
  assert.equal(item.status, 'error');
  assert.match(item.note, /队列已满/);
  await storage.put('q', []);
  await draft.itemAction(item.iid, 'retry', {}, op());
  await draft.alarm();
  assert.equal((await draft.state()).items[0].status, 'waiting');
  assert.equal((await storage.get('q'))[0].version, 2);
});

test('backfill reports a full queue per item and admits the waiting item on rerun', async () => {
  const { draft, storage, env } = await setup(), q = new MemoryStorage(), reader = new Draft({ storage: q }, env);
  draft.liveHandle = () => 'live';
  env.RL.list = async () => ({ keys: [] });
  env.DRAFT.get = () => reader;
  await storage.put('items', [{ iid: 'w', kind: 'link', status: 'waiting', url: 'https://x.com/tester' }]);
  await q.put('q', Array.from({ length: 2960 }, (_, i) => ({ draft: 'old', iid: String(i) })));
  const full = await draft.picsBackfill({ dry: false });
  assert.equal(full.requeued, 0);
  assert.equal(full.retry[0].reason, 'queue_full');
  assert.equal(full.retry[0].iid, 'w');
  assert.match((await storage.get('items'))[0].note, /队列已满/);
  await q.put('q', []);
  assert.equal((await draft.picsBackfill({ dry: false })).requeued, 1);
  assert.equal((await q.get('q'))[0].bulk, true);
  assert.equal((await storage.get('items'))[0].note, '');
});

test('waiting and unknown state are represented without making confirmation available', async () => {
  const { draft, storage } = await setup();
  await draft.addLinks(['https://example.test']); draft.read = async () => ({ wait: { site: 'test' } });
  await draft.alarm();
  const state = await draft.state();
  assert.equal(state.phase, 'processing'); assert.equal(state.activity.waiting, 1); assert.equal(state.allowedActions.confirm, false);
  const items = await storage.get('items'); items[0].status = 'future-status'; await storage.put('items', items);
  assert.equal((await draft.state()).items[0].status, 'future-status');
});

test('a chat adds text and links while a batch is still being read', async () => {
  const { draft } = await setup();
  await draft.addLinks(['https://example.test']);
  assert.equal((await draft.addText('page text', '', op())).error, 'draft_busy');
  assert.ok((await draft.addText('I build retrieval tooling', 'From the chat', { ...op(), whileBusy: true })).iid);
  assert.equal((await draft.addLinks(['https://other.test'], { ...op(), whileBusy: true })).added.length, 1);
  assert.equal((await draft.state()).items.length, 3);
});

test('text retry is idempotent, distinct submission during reading is rejected', async () => {
  const { draft } = await setup(), options = op();
  const [a, b] = await Promise.all([draft.addText('one', '', options), draft.addText('one', '', options)]);
  assert.equal(a.iid, b.iid); assert.equal((await draft.state()).items.length, 1);
  assert.equal((await draft.addText('two', '', op())).error, 'draft_busy');
  assert.equal((await draft.addText('changed', '', options)).error, 'operation_conflict');
  assert.equal((await draft.operation(options.operationId)).status, 'done');
});

test('business rejection preserves source state and does not allocate a material', async () => {
  const { draft } = await setup();
  assert.equal((await draft.addText('x'.repeat(200001), '', op())).error, 'too_long');
  assert.equal((await draft.state()).items.length, 0);
});

test('parallel same-basename uploads have unique immutable keys and independent contents', async () => {
  const { draft, FILES } = await setup(), options = op();
  const files = [0, 1, 2].map(i => ({ clientId: `client-${i}`, path: `folder-${i}/cv.md`, size: 5, type: 'text/markdown' }));
  const batch = await draft.reserveBatch(files, options), repeated = await draft.reserveBatch(files, options);
  assert.equal(batch.batchId, repeated.batchId);
  const starts = await Promise.all(batch.files.map(f => draft.beginUpload(f.uploadId, batch.batchId)));
  assert.equal(new Set(starts.map(x => x.key)).size, 3);
  for (let i = 0; i < starts.length; i++) await FILES.put(starts[i].key, `TEXT${i}`);
  await Promise.all(starts.map((start, i) => draft.finishUpload(batch.files[i].uploadId, start.attemptId, start.key, 5)));
  assert.equal((await draft.state()).items.length, 3);
  for (let i = 0; i < 3; i++) assert.equal(await (await FILES.get(starts[i].key)).text(), `TEXT${i}`);
  const state = await draft.state(); await draft.removeItem(state.items[0].iid); await draft.cleanup();
  assert.equal(await FILES.get(starts[0].key), null); assert.ok(await FILES.get(starts[1].key));
});

test('quota reservations include in-progress files and only release once', async () => {
  const { draft, storage } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 10 }], op());
  assert.equal(await storage.get('bytes'), 10);
  const item = (await draft.state()).items[0], options = op();
  await draft.itemAction(item.iid, 'cancel', {}, options);
  await draft.itemAction(item.iid, 'cancel', {}, options);
  assert.equal(await storage.get('bytes'), 0); assert.ok(batch.files[0].uploadId);
});

test('failed upload retries same ID, successful replay does not create another item', async () => {
  const { draft } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const first = await draft.beginUpload(file.uploadId, batch.batchId);
  await draft.failUpload(file.uploadId, first.attemptId, first.key, 'temporary failure');
  assert.equal((await draft.operation(file.uploadId)).status, 'failed');
  const second = await draft.beginUpload(file.uploadId, batch.batchId);
  assert.notEqual(first.key, second.key);
  await draft.finishUpload(file.uploadId, second.attemptId, second.key, 3);
  assert.equal((await draft.beginUpload(file.uploadId, batch.batchId)).done, true);
  assert.equal((await draft.state()).items.length, 1);
});

test('cancelled upload late completion is rejected and its object is cleaned', async () => {
  const { draft, FILES } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const start = await draft.beginUpload(file.uploadId, batch.batchId);
  await draft.itemAction((await draft.state()).items[0].iid, 'cancel', {}, op());
  await draft.cleanup(); await FILES.put(start.key, 'LATE');
  assert.equal((await draft.finishUpload(file.uploadId, start.attemptId, start.key, 3)).error, 'cancelled');
  await draft.cleanup(); assert.equal(await FILES.get(start.key), null);
  assert.equal((await draft.state()).items[0].status, 'cancelled');
});

test('confirm and claim require all material ready, repeated confirmation reuses code', async () => {
  const { draft } = await setup();
  await draft.addText('one');
  assert.equal((await draft.confirm('valid-handle', op())).error, 'draft_busy');
  await draft.alarm();
  const [a, b] = await Promise.all([draft.confirm('valid-handle', op()), draft.confirm('valid-handle', op())]);
  assert.equal(a.code, b.code); assert.equal((await draft.state()).phase, 'confirming');
  assert.equal((await draft.addText('late', '', op())).error, 'confirmation_pending');
  await draft.claim(a.code, 'web-local-test', 'test');
  assert.equal((await draft.addText('later', '', op())).error, 'draft_frozen');
});

test('refresh state restores code and cancellation allows editing again', async () => {
  const { draft } = await setup(); await ready(draft);
  const result = await draft.confirm('valid-handle', op());
  assert.equal((await draft.state()).meta.confirm.code, result.code);
  assert.equal((await draft.state()).allowedActions.cancelConfirmation, true);
  await draft.cancelConfirmation(op()); assert.equal((await draft.state()).allowedActions.submit, true);
});

// 11-25, PR #70: the ingest step used to note "? 段" and go on whatever the relay answered; a relay that did not index
// every piece (or does not say) now leaves the build failed at ingest, and nothing after it runs
test('incomplete or missing ingest counts keep the build unfinished', async () => {
  for (const counts of [{ chunks: 2, embedded: 1 }, { chunks: 0, embedded: 0 }, { chunks: 1 }]) {
    const { draft, env } = await setup(); await ready(draft);
    const confirmed = await draft.confirm('valid-handle', op());
    await draft.claim(confirmed.code, 'web-local-test', 'test');
    env.RELAY.fetch = async () => Response.json({ ok: true, handle: 'valid-handle', ...counts });
    await draft.alarm();
    const { build } = (await draft.state()).meta;
    assert.equal(build.steps.ingest, 'error');
    assert.equal(build.steps.member, 'pending');
    assert.equal(build.state, 'failed');
  }
});

test('an ingest answered for another handle, or without ok, is not taken as done', async () => {
  for (const answer of [{ ok: true, handle: 'someone-else', chunks: 1, embedded: 1 }, { handle: 'valid-handle', chunks: 1, embedded: 1 }]) {
    const { draft, env } = await setup(); await ready(draft);
    const confirmed = await draft.confirm('valid-handle', op());
    await draft.claim(confirmed.code, 'web-local-test', 'test');
    env.RELAY.fetch = async () => Response.json(answer);
    await draft.alarm();
    assert.equal((await draft.state()).meta.build.steps.ingest, 'error');
  }
});

test('a failed ingest preserves an agent disconnect made while the import was running', async () => {
  const { draft, storage, env } = await setup();
  await ready(draft);
  const confirmed = await draft.confirm('valid-handle', op());
  await draft.claim(confirmed.code, 'web-local-test', 'test');
  const meta = await storage.get('meta');
  meta.agent = { url: 'https://agent.example/' };
  await storage.put('meta', meta);
  env.RELAY.fetch = async () => {
    await draft.setAgent(null);
    return Response.json({ ok: true, handle: 'valid-handle', chunks: 2, embedded: 1 });
  };
  await draft.alarm();
  const saved = await storage.get('meta');
  assert.equal(saved.build.steps.ingest, 'error');
  assert.equal(saved.status, 'build_failed');
  assert.equal(saved.agent, undefined);
});

// 11-06, the user: no confirming first; a bot built from what they said is listed at once, the review page only edits it
test('a bot built from a confirm code is listed at once; the review page is only for looking and changing', async () => {
  const { draft, env } = await setup(); await ready(draft);
  const urls = [], relay = env.RELAY.fetch;
  env.RELAY.fetch = async request => { urls.push(request.method + ' ' + new URL(request.url).pathname + new URL(request.url).search); return relay(request); };
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-local-test', 'test');
  for (let i = 0; i < 12; i++) await draft.alarm();
  assert.ok(urls.some(u => u.startsWith('PUT /admin/agent/valid-handle')));
  assert.ok(!urls.some(u => u.startsWith('PUT /admin/agent/valid-handle') && u.includes('listed=0')));
  assert.notEqual((await draft.state()).meta.build.unlisted, true);
});

// the build's steps (11-02 harness): the bot, its listing and its owner first; an extra that fails is kept as an error on
// it and the build goes on; a busy or broken service is tried again within the step
test('a catalogue that keeps failing is an error on that step: the person owns their bot, and a retry finishes it without importing it again', async () => {
  const { draft, calls, failCatalog } = await setup(); await ready(draft); failCatalog(2);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-local-test', 'test');
  for (let i = 0; i < 12; i++) await draft.alarm();
  const st = await draft.state();
  assert.equal(st.phase, 'completed_with_warnings');
  assert.equal(st.meta.build.steps.catalog, 'error'); assert.equal(st.meta.build.steps.owner, 'done');
  assert.equal(st.meta.build.notes.catalog, '/admin/catalog/valid-handle 500 catalog failed once（试了 2 次）');
  assert.equal(calls.filter(([m, p]) => m === 'POST' && p === '/admin/catalog/valid-handle').length, 2);
  assert.equal((await draft.retryBuild(op())).ok, true);
  for (let i = 0; i < 12; i++) await draft.alarm();
  assert.equal((await draft.state()).phase, 'completed');
  assert.equal(calls.filter(([method, path]) => method === 'PUT' && path === '/admin/agent/valid-handle').length, 1);
  assert.equal((await draft.state()).allowedActions.confirm, false);
});

// 100-arrival run, 11-02: about one build in ten ended "cards: error" and nothing said why (the relay's generic card
// had read a model reply holding two JSON objects); the person still owns their bot, the step's error is readable
// where the chat and the review page read the build, and a retry finishes it
test('a catalogue call that fails once is tried again within the step, and the build completes', async () => {
  const { draft, calls, failCatalog } = await setup(); await ready(draft); failCatalog(1);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-local-test', 'test');
  for (let i = 0; i < 12; i++) await draft.alarm();
  assert.equal((await draft.state()).phase, 'completed');
  assert.equal(calls.filter(([m, p]) => m === 'POST' && p === '/admin/catalog/valid-handle').length, 2);
});

test('the owner is bound right after the listing, before any extra', async () => {
  const { draft, calls } = await setup(); await ready(draft);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-local-test', 'test');
  await draft.alarm(); await draft.alarm(); await draft.alarm();
  const st = await draft.state();
  assert.equal(st.meta.build.steps.owner, 'done');
  assert.equal(st.meta.build.steps.catalog, 'pending');
  assert.ok(!calls.some(([, p]) => p.startsWith('/admin/catalog/')));
});

test('a picture-card error keeps the build going, names which card failed and why, and a retry finishes it', async () => {
  const { draft, calls, failGeneric } = await setup(); await ready(draft); failGeneric(2);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-local-test', 'test');
  for (let i = 0; i < 12; i++) await draft.alarm();
  const st = await draft.state();
  assert.equal(st.phase, 'completed_with_warnings');
  assert.equal(st.meta.build.steps.cards, 'error'); assert.equal(st.meta.build.steps.owner, 'done');
  assert.equal(st.meta.build.notes.cards, 'generic: 500 Unexpected non-whitespace character after JSON at position 242 (line 3 column 1)（试了 2 次）');
  // the two before it were made, once each: the second try asks only for the one that failed
  for (const k of ['pcard', 'personal']) assert.equal(calls.filter(([m, p]) => m === 'POST' && p === `/admin/${k}/valid-handle`).length, 1, k);
  assert.equal(calls.filter(([m, p]) => m === 'POST' && p === '/admin/generic/valid-handle').length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify((await draft.imStatus()).build.errors)), { cards: st.meta.build.notes.cards });
  assert.equal((await draft.retryBuild(op())).ok, true);
  for (let i = 0; i < 12; i++) await draft.alarm();
  assert.equal((await draft.state()).phase, 'completed');
  assert.deepEqual(JSON.parse(JSON.stringify((await draft.imStatus()).build.errors)), {});
});

test('cancelled reader result cannot resurrect an item or replace its material', async () => {
  const { draft } = await setup(); await draft.addLinks(['https://example.test']); draft.read = async () => ({ wait: { site: 'test' } }); await draft.alarm();
  const item = (await draft.state()).items[0]; await draft.itemAction(item.iid, 'cancel', {}, op());
  assert.equal((await draft.readerResult(item.iid, { version: 1, text: 'late result' })).stale, true);
  assert.equal((await draft.state()).items[0].status, 'cancelled');
});

test('creation retries return same credentials and init does not overwrite an existing draft', async () => {
  const { draft, storage } = await setup(), operationId = randomUUID();
  const [a, b] = await Promise.all([draft.creation(operationId, 'input', true), draft.creation(operationId, 'input', true)]);
  assert.equal(a.id, b.id); assert.equal(a.token, b.token);
  assert.equal((await draft.creation(operationId, 'other input', true)).error, 'operation_conflict');
  await draft.init({ id: 'other', name: 'overwrite' }, 'bad'); assert.equal((await storage.get('meta')).name, 'Tester');
});

test('expired upload lease resolves a pending operation to failed', async () => {
  const { draft, storage } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  await draft.beginUpload(file.uploadId, batch.batchId);
  const items = await storage.get('items'); items[0].uploadLeaseUntil = Date.now() - 1; await storage.put('items', items);
  await draft.alarm();
  assert.equal((await draft.operation(file.uploadId)).status, 'failed');
  assert.equal((await draft.state()).items[0].status, 'upload_error');
});

test('cancel tombstone survives cleanup and restart until late upload is reconciled', async () => {
  const { draft, storage, FILES, env } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const started = await draft.beginUpload(file.uploadId, batch.batchId);
  await draft.itemAction((await draft.state()).items[0].iid, 'cancel', {}, op()); await draft.cleanup();
  assert.ok((await storage.list({ prefix: 'gc:' })).size);
  await FILES.put(started.key, 'late');
  const items = await storage.get('items'); items[0].uploadLeaseUntil = Date.now() - 1; await storage.put('items', items);
  for (const [key, record] of await storage.list({ prefix: 'gc:' })) await storage.put(key, { ...record, at: 0 });
  const restarted = new Draft({ storage }, env); await restarted.alarm();
  assert.equal(await FILES.get(started.key), null);
  assert.equal((await restarted.operation(file.uploadId)).status, 'failed');
});

test('persistent garbage deletion failure does not block reading and retains retry alarm', async () => {
  const { draft, storage, FILES } = await setup();
  await draft.queueCleanup('garbage'); FILES.delete = async () => { throw new Error('R2 unavailable'); };
  await draft.addText('read despite garbage'); await draft.alarm();
  assert.equal((await draft.state()).phase, 'ready');
  const records = await storage.list({ prefix: 'gc:' });
  assert.ok([...records.values()].some(record => record.key === 'garbage' && record.attempts === 1));
  assert.ok(storage.alarm > Date.now());
});

test('failed confirmation publishing preserves same code without exposing a ready confirmation', async () => {
  const { draft, env } = await setup(); await ready(draft);
  const original = env.RL.put, options = op(); let fail = true;
  env.RL.put = async (key, value) => { if (key.startsWith('code:') && fail) { fail = false; throw new Error('KV down'); } return original(key, value); };
  assert.equal((await draft.confirm('valid-handle', options)).error, 'confirmation_unavailable');
  const failed = await draft.state(), code = failed.meta.confirm.code;
  assert.equal(failed.phase, 'ready'); assert.equal(failed.meta.confirm.ready, false); assert.equal(failed.allowedActions.confirm, true);
  const result = await draft.confirm('valid-handle', options);
  assert.equal(result.code, code); assert.equal((await draft.state()).meta.confirm.ready, true);
});

test('late derived document cannot resurrect a cancelled parent and cannot overwrite replacement', async () => {
  const { draft, FILES } = await setup();
  await draft.addLinks(['https://docs.feishu.cn/docx/parent']); draft.read = async () => ({ wait: { site: 'feishu' } }); await draft.alarm();
  const parent = (await draft.state()).items[0]; await draft.startReader(parent.iid, 1);
  let release, entered;
  const wait = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const put = FILES.put.bind(FILES);
  FILES.put = async (key, body) => { if (key.includes('/text/2-v1')) { entered(); await wait; } return put(key, body); };
  const saving = draft.addReadDoc({ parentIid: parent.iid, parentVersion: 1, via: parent.url, url: 'https://docs.feishu.cn/docx/child', text: 'late document', title: 'child' });
  await started;
  await draft.itemAction(parent.iid, 'replace', { text: 'replacement' }, op());
  release(); assert.equal((await saving).stale, true); await draft.cleanup();
  const state = await draft.state();
  assert.ok(state.items.some(item => item.replacementOf === parent.iid));
  assert.ok(!state.items.some(item => item.url === 'https://docs.feishu.cn/docx/child'));
  assert.equal((await draft.addOuter(['https://example.test/new'], parent.url, { parentIid: parent.iid, parentVersion: 1 })).stale, true);
});

test('wipe cleanup finalization removes content and operation receipts', async () => {
  const { draft, storage } = await setup(); await ready(draft);
  await draft.wipe(op()); await draft.alarm();
  assert.deepEqual(await storage.get('items'), []);
  const meta = await storage.get('meta'); assert.equal(meta.finalized, true); assert.equal(meta.name, undefined);
  assert.ok([...(await storage.list({ prefix: 'op:' })).values()].every(record => record.kind === 'wipe' && record.result?.ok === true));
});

test('uncertain import recovery verifies stored build provenance and never imports twice', async () => {
  const { draft, storage, calls } = await setup(); await ready(draft);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-test', 'test');
  await draft.alarm();
  const meta = await storage.get('meta'); meta.build.steps.ingest = 'running'; await storage.put('meta', meta);
  await draft.alarm(); assert.equal((await draft.state()).meta.build.uncertain, 'ingest');
  assert.equal((await draft.retryBuild(op())).ok, true);
  assert.equal((await draft.state()).meta.build.steps.ingest, 'done');
  for (let i = 0; i < 12; i++) await draft.alarm();
  assert.equal((await draft.state()).phase, 'completed');
  assert.equal(calls.filter(([method, path]) => method === 'PUT' && path === '/admin/agent/valid-handle').length, 1);
  assert.ok(calls.some(([method, path]) => method === 'POST' && path === '/admin/redigest/valid-handle'));
});

test('missing provenance never authorizes repeating an uncertain import', async () => {
  const { draft, storage, calls } = await setup(); await ready(draft);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-test', 'test');
  const meta = await storage.get('meta'); meta.build.steps.ingest = 'error'; meta.build.state = 'failed'; meta.build.uncertain = 'ingest'; await storage.put('meta', meta);
  assert.equal((await draft.retryBuild(op())).error, 'build_result_unknown');
  assert.equal(calls.filter(([method]) => method === 'PUT').length, 0);
});

test('cleanup intent survives failure after cancellation transaction commits', async () => {
  const { draft, storage, FILES, env } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const started = await draft.beginUpload(file.uploadId, batch.batchId);
  await FILES.put(started.key, 'old'); await draft.finishUpload(file.uploadId, started.attemptId, started.key, 3);
  const item = (await draft.state()).items[0];
  draft.queueCleanup = async () => { throw new Error('request interrupted after committed mutation'); };
  await assert.rejects(draft.removeItem(item.iid, op()));
  const restarted = new Draft({ storage }, env); await restarted.cleanup();
  assert.equal(await FILES.get(started.key), null);
  assert.equal((await restarted.state()).items.length, 0);
});

test('accepted large text stays out of the bounded DO metadata value', async () => {
  const { draft, storage, FILES } = await setup(); const text = '汉'.repeat(150000);
  const result = await draft.addText(text, '', op()); assert.ok(result.iid);
  const [item] = await storage.get('items'); assert.equal(item.text, undefined); assert.ok(item.sourceKey);
  assert.equal(await (await FILES.get(item.sourceKey)).text(), text);
  await draft.alarm(); assert.equal((await draft.state()).items[0].chars, 150000);
});

test('late completion after expired lease and ignore cannot reactivate ignored material', async () => {
  const { draft, storage, FILES } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'private-name.txt', size: 3 }], op()), file = batch.files[0];
  const started = await draft.beginUpload(file.uploadId, batch.batchId);
  let items = await storage.get('items'); items[0].uploadLeaseUntil = Date.now() - 1; await storage.put('items', items);
  await draft.alarm(); assert.equal((await draft.state()).items[0].status, 'upload_error');
  await draft.itemAction(items[0].iid, 'ignore', {}, op());
  const ignoredVersion = (await draft.state()).items[0].version;
  await FILES.put(started.key, 'old');
  assert.equal((await draft.finishUpload(file.uploadId, started.attemptId, started.key, 3)).error, 'cancelled');
  assert.equal((await draft.state()).items[0].status, 'ignored');
  assert.equal((await draft.state()).items[0].version, ignoredVersion);
  assert.equal(await storage.get('bytes'), 0);
  assert.equal((await draft.operation(file.uploadId)).status, 'failed');
  assert.equal((await draft.beginUpload(file.uploadId, batch.batchId)).error, 'cancelled');
});

test('unsettled cancelled producer remains a GC responsibility beyond lease and restart', async () => {
  const { draft, storage, FILES, env } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const started = await draft.beginUpload(file.uploadId, batch.batchId);
  await draft.itemAction((await draft.state()).items[0].iid, 'cancel', {}, op()); await draft.cleanup();
  let items = await storage.get('items'); items[0].uploadLeaseUntil = Date.now() - 1; await storage.put('items', items);
  for (const [key, record] of await storage.list({ prefix: 'gc:' })) await storage.put(key, { ...record, at: 0 });
  const restarted = new Draft({ storage }, env); await restarted.alarm();
  assert.ok((await storage.list({ prefix: 'gc:' })).size);
  assert.equal((await storage.get('attempt:' + started.attemptId)).producerSettled, false);
  // The old R2 writer finishes after its lease and after the first cleanup. No finish callback arrives.
  await FILES.put(started.key, 'late');
  for (const [key, record] of await storage.list({ prefix: 'gc:' })) await storage.put(key, { ...record, at: 0 });
  await new Draft({ storage }, env).alarm();
  assert.equal(await FILES.get(started.key), null);
  assert.ok((await storage.list({ prefix: 'gc:' })).size);
  assert.ok(storage.alarm > Date.now());
  // Only a known-settled producer lets the tombstone retire.
  await restarted.failUpload(file.uploadId, started.attemptId, started.key, 'writer ended'); await restarted.cleanup();
  assert.equal((await storage.list({ prefix: 'gc:' })).size, 0);
});

test('wipe scrubs personal fields while retaining an unsettled producer tombstone', async () => {
  const { draft, storage, FILES, env } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'private-cv.txt', size: 3 }], op()), file = batch.files[0];
  const started = await draft.beginUpload(file.uploadId, batch.batchId);
  await draft.wipe(op()); await draft.alarm();
  assert.equal((await storage.get('meta')).name, undefined);
  for (const item of await storage.get('items')) { assert.equal(item.label, undefined); assert.equal(item.path, undefined); assert.equal(item.preview, undefined); }
  assert.ok((await storage.list({ prefix: 'attempt:' })).size);
  await FILES.put(started.key, 'late');
  for (const [key, record] of await storage.list({ prefix: 'gc:' })) await storage.put(key, { ...record, at: 0 });
  await new Draft({ storage }, env).alarm(); assert.equal(await FILES.get(started.key), null);
  assert.ok((await storage.list({ prefix: 'gc:' })).size);
  await draft.finishUpload(file.uploadId, started.attemptId, started.key, 3);
  const items = await storage.get('items'); items[0].uploadLeaseUntil = 0; await storage.put('items', items);
  await draft.alarm(); assert.equal((await storage.get('meta')).finalized, true);
});

test('failure callback after a successful upload commit preserves success and adopted object', async () => {
  const { draft, FILES } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const started = await draft.beginUpload(file.uploadId, batch.batchId);
  await FILES.put(started.key, 'one');
  await draft.finishUpload(file.uploadId, started.attemptId, started.key, 3);
  const failedReceipt = await draft.failUpload(file.uploadId, started.attemptId, started.key, 'commit receipt was lost');
  assert.equal(failedReceipt.committed, true);
  assert.equal(failedReceipt.result.uploadState, 'committed');
  assert.equal((await draft.state()).items[0].status, 'queued');
  assert.equal((await draft.operation(file.uploadId)).status, 'done');
  await draft.cleanup(); assert.equal(await (await FILES.get(started.key)).text(), 'one');
});

test('failure callback for an old attempt cannot change a newer successful upload', async () => {
  const { draft, FILES } = await setup();
  const batch = await draft.reserveBatch([{ clientId: 'a', path: 'a.txt', size: 3 }], op()), file = batch.files[0];
  const old = await draft.beginUpload(file.uploadId, batch.batchId);
  await draft.failUpload(file.uploadId, old.attemptId, old.key, 'first attempt failed');
  const current = await draft.beginUpload(file.uploadId, batch.batchId);
  await FILES.put(current.key, 'new');
  await draft.finishUpload(file.uploadId, current.attemptId, current.key, 3);
  await draft.failUpload(file.uploadId, old.attemptId, old.key, 'late old callback');
  await draft.cleanup();
  assert.equal((await draft.state()).items[0].status, 'queued');
  assert.equal((await draft.operation(file.uploadId)).status, 'done');
  assert.equal(await (await FILES.get(current.key)).text(), 'new');
});

test('empty display name uses evidence from read material and confirmation replay does not rerun the model', async () => {
  const { draft, env } = await setup();
  await draft.patch({ name: '' }, op());
  await draft.addText('我叫李明，正在开发个人 AI 产品。'); await draft.alarm();
  let calls = 0;
  env.BIO_LLM = { chat: async () => { calls++; return { ok: true, text: JSON.stringify({ name: '李明', evidence: '我叫李明' }) }; } };
  const options = op(), first = await draft.confirm('liming', options), again = await draft.confirm('liming', options);
  assert.ok(first.code); assert.equal(again.code, first.code); assert.equal(calls, 1);
  assert.equal((await draft.state()).meta.name, '李明'); assert.equal((await draft.state()).meta.nameSource, 'suggested');
});

test('unsupported invented names and failed name inference fall back to the selected handle', async () => {
  for (const result of [{ ok: true, text: JSON.stringify({ name: 'Alice', evidence: 'I am Alice.' }) }, { ok: false }, { ok: true, text: 'not JSON' }]) {
    const { draft, env } = await setup(); await draft.patch({ name: '' }, op()); await ready(draft);
    env.BIO_LLM = { chat: async () => result };
    assert.ok((await draft.confirm('my-personal-bot', op())).code);
    const meta = (await draft.state()).meta;
    assert.equal(meta.name, 'my-personal-bot'); assert.equal(meta.nameSource, 'handle');
  }
});

test('explicit names bypass inference and a manual edit wins over an in-flight suggestion', async () => {
  const { draft, env } = await setup(); await ready(draft);
  env.BIO_LLM = { chat: async () => { throw new Error('Manual names must not invoke the model'); } };
  assert.ok((await draft.confirm('manual-name', op())).code);
  await draft.cancelConfirmation(op()); await draft.patch({ name: '' }, op());
  let release; env.BIO_LLM = { chat: () => new Promise(resolve => { release = resolve; }) };
  const suggestion = draft.chooseName('manual-name');
  while (!release) await new Promise(resolve => setImmediate(resolve));
  await draft.patch({ name: 'My preferred name' }, op());
  release({ ok: true, text: JSON.stringify({ name: 'Material', evidence: 'Material for a real bot' }) });
  await suggestion;
  const meta = (await draft.state()).meta;
  assert.equal(meta.name, 'My preferred name'); assert.equal(meta.nameSource, 'manual');
});

test('material changes invalidate a late name suggestion and concurrent requests share one inference', async () => {
  const { draft, env } = await setup(); await ready(draft); await draft.patch({ name: '' }, op());
  let release, calls = 0;
  env.BIO_LLM = { chat: () => { calls++; return new Promise(resolve => { release = resolve; }); } };
  const first = draft.chooseName('my-bot'), second = draft.chooseName('my-bot');
  while (!release) await new Promise(resolve => setImmediate(resolve));
  await draft.addLinks(['https://example.test/new-material'], op());
  release({ ok: true, text: JSON.stringify({ name: 'Material', evidence: 'Material for a real bot' }) });
  const results = await Promise.all([first, second]);
  assert.equal(calls, 1); assert.ok(results.every(result => ['draft_busy', 'revision_conflict'].includes(result.error)));
  assert.equal((await draft.state()).meta.name, '');
});

test('name inference timeout uses the handle and ignores a late model result', async () => {
  const { draft, env } = await setup(); await ready(draft); await draft.patch({ name: '' }, op());
  let release; env.BIO_LLM = { chat: () => new Promise(resolve => { release = resolve; }) };
  const originalTimer = context.setTimeout;
  context.setTimeout = (callback, ms) => setTimeout(callback, ms === 12000 ? 5 : ms);
  try {
    assert.ok((await draft.confirm('timeout-name', op())).code);
    release({ ok: true, text: JSON.stringify({ name: 'Material', evidence: 'Material for a real bot' }) });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal((await draft.state()).meta.name, 'timeout-name');
    assert.equal((await draft.state()).meta.nameSource, 'handle');
  } finally { context.setTimeout = originalTimer; }
});

test('IM status includes uploads and waiting work without exposing material bodies', async () => {
  const { draft, storage } = await setup();
  await draft.reserveBatch([{ clientId: 'im-upload', path: 'private.txt', size: 3 }], op());
  let status = await draft.imStatus();
  assert.equal(status.items_pending, 1); assert.equal(status.items_done, 0);
  assert.equal(status.allowedActions.confirm, false);
  const items = await storage.get('items'); items[0].status = 'waiting'; items[0].waiting = true;
  await storage.put('items', items);
  status = await draft.imStatus(); assert.equal(status.items_pending, 1);
  assert.equal(Object.hasOwn(status, 'items'), false);
});

test('IM build waits for pending material; a link that failed to read is left out, not a reason to stop', async () => {
  const { draft, storage } = await setup(); await ready(draft);
  const items = await storage.get('items');
  items.push({ iid: 'pending-im', version: 1, status: 'waiting' }); await storage.put('items', items);
  assert.equal((await draft.imBuild({ handle: 'im-tester', contact: 'web-abcdef' })).error, 'still_reading');
  assert.equal((await draft.state()).meta.build, undefined);
  // 30-user test, 11-02: one unreadable docs page gave 409 materials_failed with no way forward on the page
  items[1].status = 'error'; await storage.put('items', items);
  assert.equal((await draft.state()).allowedActions.confirm, true);
  assert.notEqual((await draft.imBuild({ handle: 'im-tester', contact: 'web-abcdef' })).error, 'materials_failed');
});

test('someone who only said what they want can still confirm (nothing to read, but goals in the chat)', async () => {
  const { draft, storage } = await setup();
  assert.equal((await draft.state()).allowedActions.confirm, false);
  await storage.put('aims', [{ id: 'a1', k: 'intent', t: '找推荐算法方向的工作', q: '找工作', src: 'chat', at: 1 }]);
  assert.equal((await draft.state()).allowedActions.confirm, true);
});

test('IM name fills once during processing, preserves explicit names and freezes after confirmation', async () => {
  const { draft } = await setup(); await draft.patch({ name: '' }, op());
  await draft.addText('My personal material');
  assert.equal((await draft.nameIfEmpty('Alice')).name, 'Alice');
  assert.equal((await draft.nameIfEmpty('Overwrite')).name, 'Alice');
  await draft.alarm(); await draft.confirm('im-alice', op());
  assert.equal((await draft.nameIfEmpty('Other')).name, 'Alice');
  const { draft: unnamed } = await setup(); await unnamed.patch({ name: '' }, op()); await ready(unnamed);
  await unnamed.confirm('fallback-name', op());
  assert.equal((await unnamed.state()).meta.name, 'fallback-name');
});

test('the current role said in the chat fills meta.current_role, is replaced by a later chat one, never over a page edit', async () => {
  const { draft } = await setup();
  assert.equal((await draft.currentRoleFromChat('  后端工程师 ')).current_role, '后端工程师');
  assert.equal((await draft.currentRoleFromChat('Founder & CEO, DatusAI')).current_role, 'Founder & CEO, DatusAI');
  assert.equal((await draft.currentRoleFromChat('')).current_role, '');
  assert.equal((await draft.state()).meta.current_role, 'Founder & CEO, DatusAI');
  const { draft: edited } = await setup();
  await edited.patch({ name: 'Bo' }, op());
  const st = await edited.state(); st.meta.current_role = '投资人'; st.meta.currentRoleSource = undefined;
  await edited.ctx.storage.put('meta', st.meta);
  assert.equal((await edited.currentRoleFromChat('在读博士')).current_role, '投资人');
});

test('concurrent IM builds freeze one immutable build and cannot switch its owner', async () => {
  const { draft } = await setup(); await ready(draft);
  const options = { handle: 'im-tester', contact: 'web-abcdef', channel: 'web' };
  const results = await Promise.all([draft.imBuild(options), draft.imBuild(options)]);
  assert.ok(results.every(result => result.ok));
  const build = (await draft.state()).meta.build;
  assert.equal(build.contact, options.contact); assert.equal(build.by, 'im');
  assert.equal((await draft.imBuild({ ...options, contact: 'web-ghijkl' })).error, 'forbidden');
  assert.equal((await draft.startBuild({ ...options, contact: 'web-ghijkl', by: 'im' })).error, 'forbidden');
  assert.equal((await draft.imBuild(options)).error, 'building');
  assert.equal((await draft.state()).meta.build.id, build.id);
});

test('IM build keeps optional names and confirmation ownership protections', async () => {
  const { draft } = await setup(); await draft.patch({ name: '' }, op()); await ready(draft);
  const result = await draft.imBuild({ handle: 'im-fallback', contact: 'web-abcdef', channel: 'web' });
  assert.equal(result.ok, true); assert.equal((await draft.state()).meta.name, 'im-fallback');
  const { draft: pending } = await setup(); await ready(pending); await pending.confirm('web-pending', op());
  assert.ok((await pending.imBuild({ handle: 'im-other', contact: 'web-abcdef' })).error);
  assert.equal((await pending.state()).meta.build, undefined);
});

test('IM automatic handle generation uses a free suffix and bounds romanization latency', async () => {
  const { draft, env } = await setup();
  await env.RL.put('dir', JSON.stringify([{ handle: 'alice' }]));
  assert.equal(await draft.freeHandle('Alice'), 'alice2');
  // a Chinese name is written by the pinyin library, without the model (11-03)
  let asked = 0;
  env.BIO_LLM = { chat: () => { asked++; return new Promise(() => {}); } };
  assert.equal(await draft.freeHandle('小明'), 'xiaoming');
  assert.equal(asked, 0);
  // a script the library cannot write goes to the model, which is waited on for 12 seconds at most
  const original = context.setTimeout;
  context.setTimeout = (callback, delay) => original(callback, delay === 12000 ? 1 : delay);
  try { assert.match(await draft.freeHandle('김민수'), /^p[a-f0-9]{6}$/); }
  finally { context.setTimeout = original; }
  assert.equal(asked, 1);
});

test('IM completed builds preserve import receipt, exact owner, proof provenance and one notification', async () => {
  const { draft, storage, env, calls } = await setup(); await ready(draft);
  const token = 'a'.repeat(32), contact = 'web-abcdef';
  await storage.put('tok', await tokenDigest(token));
  await draft.imBuild({ handle: 'im-proof', contact, channel: 'web' });
  assert.equal((await draft.identityProof(await tokenDigest(token))).ok, false);
  for (let i = 0; i < 12; i++) await draft.alarm();
  const meta = (await draft.state()).meta;
  assert.equal(meta.build.state, 'done'); assert.equal(meta.status, 'built');
  assert.equal(await env.RL.get('owner-exact:' + contact), 'im-proof');
  // the chat it was built from is where the relay reaches its owner, from the build on (11-11)
  assert.equal(await env.RL.get('ownerc:im-proof'), contact);
  const doc = await draft.composeDoc(meta);
  assert.equal(doc.verification.operationId, meta.build.id);
  assert.match(doc.verification.opt_in, /^self-submitted in chat \(web\); built at the person's own request from that chat at /);
  assert.equal((await draft.identityProof(await tokenDigest(token))).handle, 'im-proof');
  assert.equal((await draft.identityProof('wrong-token')).ok, false);
  const result = await draft.imBuild({ handle: 'im-proof', contact, channel: 'web' });
  assert.equal(result.already, true);
  await draft.alarm();
  assert.equal(calls.filter(([method, path]) => method === 'PUT' && path === '/admin/agent/im-proof').length, 1);
  assert.equal(calls.filter(([, path]) => path === '/admin/notify').length, 1);
});

test('IM ownership is rechecked atomically after handle availability I/O', async () => {
  const { draft, storage } = await setup(); await ready(draft);
  let resume;
  draft.isHandleFree = () => new Promise(resolve => { resume = resolve; });
  const building = draft.startBuild({ handle: 'im-race', contact: 'web-abcdef', by: 'im' });
  while (!resume) await new Promise(resolve => setTimeout(resolve, 0));
  const meta = await storage.get('meta'); meta.contact = 'web-ghijkl'; await storage.put('meta', meta);
  resume(true);
  assert.equal((await building).error, 'forbidden');
  assert.equal((await draft.state()).meta.build, undefined);
});

test('merged worker routes identity proof through the authenticated proof endpoint', async () => {
  const { draft, env } = await setup();
  env.CLAIM_KEY = 'internal-test-key';
  env.DRAFT.get = () => draft;
  const body = JSON.stringify({ draftId: '0123456789abcdef', token: 'a'.repeat(32) });
  const response = await worker.fetch(new Request('https://join/join/api/identity-proof', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-claim-key': env.CLAIM_KEY }, body,
  }), env);
  assert.equal(response.status, 403); // A valid gateway secret still requires the draft token and completed proof.
  const forbidden = await worker.fetch(new Request('https://join/join/api/identity-proof', { method: 'POST', body }), env);
  assert.equal(forbidden.status, 403);
});

test('merged IM status/build routes require the relay key and retain reliable state', async () => {
  const { draft, env } = await setup(); await ready(draft);
  env.CLAIM_KEY = 'internal-test-key'; env.DRAFT.get = () => draft;
  await env.RL.put('imdraft:web-abcdef', '0123456789abcdef');
  const headers = { 'content-type': 'application/json', 'x-claim-key': env.CLAIM_KEY };
  const status = await worker.fetch(new Request('https://join/join/api/im/draft?contact=web-abcdef', { headers }), env);
  assert.equal((await status.json()).phase, 'ready');
  const build = await worker.fetch(new Request('https://join/join/api/im/build', {
    method: 'POST', headers, body: JSON.stringify({ contact: 'web-abcdef', handle: 'route-im' }),
  }), env);
  assert.equal((await build.json()).ok, true);
  const denied = await worker.fetch(new Request('https://join/join/api/im/build', {
    method: 'POST', body: JSON.stringify({ contact: 'web-abcdef' }),
  }), env);
  assert.equal(denied.status, 403);
  assert.equal((await draft.state()).phase, 'building');
});

test('IM build replay treats optional-step warnings as completed and retains warning details', async () => {
  const { draft, storage, calls } = await setup(); await ready(draft);
  const options = { handle: 'im-warnings', contact: 'web-abcdef', channel: 'web' };
  await draft.imBuild(options);
  for (let i = 0; i < 12; i++) await draft.alarm();
  const meta = await storage.get('meta');
  meta.build.state = 'warnings'; meta.build.steps.avatar = 'error'; meta.build.notes.avatar = 'Avatar unavailable';
  await storage.put('meta', meta);
  const requestCount = calls.length;
  const replay = await draft.imBuild(options);
  assert.equal(replay.ok, true); assert.equal(replay.already, true);
  assert.equal(replay.state, 'warnings'); assert.equal(replay.handle, 'im-warnings');
  assert.equal(replay.steps.avatar, 'error'); assert.equal(replay.notes.avatar, 'Avatar unavailable');
  assert.equal(calls.length, requestCount);
  assert.equal((await draft.state()).meta.build.id, meta.build.id);
  assert.equal((await draft.state()).phase, 'completed_with_warnings');
  assert.equal((await draft.imBuild({ ...options, contact: 'web-ghijkl' })).error, 'forbidden');
  meta.build.state = 'failed'; await storage.put('meta', meta);
  assert.equal((await draft.imBuild(options)).error, 'build_failed');
});

async function builtOwner() {
  const h = await setup();
  await ready(h.draft);
  await h.draft.startBuild({ handle: 'owner-demo', contact: 'web-owner123', by: 'operator' });
  for (let i = 0; i < 12 && (await h.draft.state()).meta.build.state === 'running'; i++) await h.draft.alarm();
  assert.equal((await h.draft.state()).phase, 'completed');
  h.env.CLAIM_KEY = 'owner-internal-key';
  h.env.DRAFT.get = id => id === '0123456789abcdef' ? h.draft : { ownerState: async () => ({ ok: false, error: 'owner_state_not_found' }) };
  return h;
}
function ownerRequest(path = '/join/api/owner-state?handle=owner-demo', headers = { 'x-claim-key': 'owner-internal-key' }) {
  return new Request('https://join' + path, { headers });
}

test('completed bot owner index recovers safe read-only material state and full content without a draft token', async () => {
  const h = await builtOwner();
  const index = await h.env.RL.get('onboarding:owner-demo', 'json');
  assert.equal(index.draftId, '0123456789abcdef');
  const response = await worker.fetch(ownerRequest(), h.env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { state } = await response.json();
  assert.equal(state.readOnly, true);
  assert.equal(state.phase, 'completed');
  assert.match(state.meta.id, /^bot:owner-demo:/);
  assert.equal(state.meta.handle, 'owner-demo');
  assert.equal(state.meta.name, 'Tester');
  assert.equal(state.items[0].contentAvailable, true);
  assert.ok(Object.values(state.allowedActions).every(value => value === false));
  const encoded = JSON.stringify(state);
  assert.equal(state.meta.confirm, undefined);
  assert.doesNotMatch(encoded, /"(?:token|tok|contact|key|sourceKey|textKey|uploadKey|capabilities|operationId)":/);
  assert.doesNotMatch(encoded, /web-owner123|0123456789abcdef/);
  const content = await worker.fetch(ownerRequest('/join/api/owner-content?handle=owner-demo&iid=' + state.items[0].iid), h.env);
  assert.equal(content.status, 200);
  assert.equal((await content.json()).content, 'Material for a real bot');
});

test('owner state endpoints reject unauthenticated, malformed and mismatched owner requests', async () => {
  const h = await builtOwner();
  for (const path of ['/join/api/owner-state?handle=owner-demo', '/join/api/owner-content?handle=owner-demo&iid=1']) {
    assert.equal((await worker.fetch(ownerRequest(path, {}), h.env)).status, 403);
    assert.equal((await worker.fetch(new Request('https://join' + path, { method: 'POST', headers: { 'x-claim-key': 'owner-internal-key' } }), h.env)).status, 405);
  }
  assert.equal((await worker.fetch(ownerRequest('/join/api/owner-state?handle=../other'), h.env)).status, 400);
  assert.equal((await worker.fetch(ownerRequest('/join/api/owner-state?handle=owner-demo&draftId=bad'), h.env)).status, 400);
  const mismatch = await worker.fetch(ownerRequest('/join/api/owner-state?handle=other-owner&draftId=0123456789abcdef'), h.env);
  assert.equal(mismatch.status, 404);
  assert.equal((await mismatch.json()).error, 'owner_state_not_found');
});

test('validated legacy proof receipt hint backfills the index without weakening owner checks', async () => {
  const h = await builtOwner();
  await h.env.RL.delete('onboarding:owner-demo');
  assert.equal((await worker.fetch(ownerRequest(), h.env)).status, 404);
  const restored = await worker.fetch(ownerRequest('/join/api/owner-state?handle=owner-demo&draftId=0123456789abcdef'), h.env);
  assert.equal(restored.status, 200);
  assert.equal((await h.env.RL.get('onboarding:owner-demo', 'json')).draftId, '0123456789abcdef');
  await h.env.RL.delete('onboarding:owner-demo');
  await h.env.RL.put('owner-exact:web-owner123', 'other-owner');
  const rejected = await worker.fetch(ownerRequest('/join/api/owner-state?handle=owner-demo&draftId=0123456789abcdef'), h.env);
  assert.equal(rejected.status, 403);
  assert.equal((await rejected.json()).error, 'owner_mismatch');
  assert.equal(await h.env.RL.get('onboarding:owner-demo'), undefined);
});

test('stale build indexes and recreated bot provenance cannot expose previous material', async () => {
  const h = await builtOwner();
  const index = await h.env.RL.get('onboarding:owner-demo', 'json');
  await h.env.RL.put('onboarding:owner-demo', JSON.stringify({ ...index, buildId: randomUUID() }));
  assert.equal((await worker.fetch(ownerRequest(), h.env)).status, 404);
  await h.env.RL.put('onboarding:owner-demo', JSON.stringify(index));
  h.env.RELAY.fetch = async () => Response.json({ handle: 'owner-demo', operationId: randomUUID(),
    optIn: 'self-submitted on lab.and.bot/join; confirmed by operator at 2099-01-01T00:00:00.000Z' });
  const rejected = await worker.fetch(ownerRequest('/join/api/owner-content?handle=owner-demo&iid=1'), h.env);
  assert.equal(rejected.status, 403);
  assert.equal((await rejected.json()).error, 'bot_unavailable');
});

test('built material survives the unconfirmed seven-day retention window and remains owner readable', async () => {
  const h = await builtOwner();
  const meta = await h.storage.get('meta');
  meta.created = Date.now() - 30 * 86400_000;
  await h.storage.put('meta', meta);
  await h.draft.alarm();
  const response = await worker.fetch(ownerRequest('/join/api/owner-content?handle=owner-demo&iid=1'), h.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).content, 'Material for a real bot');
});

test('owner content never reads another material or a removed original and hides internal failures', async () => {
  const h = await builtOwner();
  const absent = await worker.fetch(ownerRequest('/join/api/owner-content?handle=owner-demo&iid=unknown'), h.env);
  assert.equal(absent.status, 404);
  const items = await h.storage.get('items'); items[0].removed = true; await h.storage.put('items', items);
  assert.equal((await worker.fetch(ownerRequest('/join/api/owner-content?handle=owner-demo&iid=1'), h.env)).status, 404);
  h.env.RL.get = async () => { throw new Error('private storage credential'); };
  const failed = await worker.fetch(ownerRequest(), h.env);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ok: false, error: 'owner_state_unavailable' });
});

const OWNER_SESSION = { identityId: 'web:owner-session', userId: 'user-owner', handle: 'owner-demo' };
function ownerSession(h) {
  const state = { active: true, principal: { id: OWNER_SESSION.identityId, userId: OWNER_SESSION.userId, handle: OWNER_SESSION.handle } };
  const original = h.env.RELAY.fetch;
  h.env.RELAY.fetch = async request => {
    if (new URL(request.url).pathname === '/identity/session') return state.active && request.headers.get('cookie') === 'owner-cookie'
      ? Response.json({ ok: true, principal: state.principal }) : Response.json({ ok: false, error: 'session_required' }, { status: 401 });
    return original(request);
  };
  return state;
}
const OWNER_QUERY = '&identityId=web:owner-session&userId=user-owner';
test('owner review mints a narrow page credential only after completed exact ownership proof', async () => {
  const h = await builtOwner();
  const response = await worker.fetch(new Request('https://join/join/api/owner-review?handle=owner-demo' + OWNER_QUERY, { method: 'POST', headers: { 'x-claim-key': 'owner-internal-key' } }), h.env);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(result.handle, 'owner-demo');
  assert.equal(result.draftId, '0123456789abcdef');
  assert.match(result.token, /^[a-f0-9]{32}$/);
  ownerSession(h);
  assert.equal(await h.draft.check(await tokenDigest(result.token), true, 'owner-cookie'), true);
  assert.equal(result.state, undefined);
  assert.equal(result.contact, undefined);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('owner review fails closed for method, key, crossbot, stale provenance and deleted drafts', async () => {
  const h = await builtOwner();
  const make = (handle = 'owner-demo', headers = { 'x-claim-key': 'owner-internal-key' }) => new Request('https://join/join/api/owner-review?handle=' + handle + '&draftId=0123456789abcdef' + OWNER_QUERY, { method: 'POST', headers });
  assert.equal((await worker.fetch(new Request('https://join/join/api/owner-review?handle=owner-demo'), h.env)).status, 405);
  assert.equal((await worker.fetch(make('owner-demo', {}), h.env)).status, 403);
  assert.equal((await worker.fetch(make('other-owner'), h.env)).status, 404);
  const meta = await h.storage.get('meta');
  assert.equal((await h.draft.ownerReview('owner-demo', { buildId: 'wrong', started: meta.build.started }, OWNER_SESSION)).error, 'owner_state_not_found');
  meta.deleted = true; await h.storage.put('meta', meta);
  const response = await worker.fetch(make(), h.env);
  assert.notEqual(response.status, 200);
  assert.equal(await h.storage.get('rtok'), undefined);
});

test('owner review refuses a token if the proven build changes before credential minting', async () => {
  const h = await builtOwner();
  const original = h.draft.ownerState.bind(h.draft);
  h.draft.ownerState = async (...args) => {
    const result = await original(...args);
    const meta = await h.storage.get('meta'); meta.build.id = 'changed-after-proof'; await h.storage.put('meta', meta);
    return result;
  };
  const result = await h.draft.ownerReview('owner-demo', null, OWNER_SESSION);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'owner_state_not_found');
  assert.equal(await h.storage.get('rtok'), undefined);
});

test('bound review credential can review preferences but cannot access raw draft state or mutation routes', async () => {
  const h = await builtOwner();
  ownerSession(h);
  const result = await h.draft.ownerReview('owner-demo', null, OWNER_SESSION);
  const request = (rest, method = 'GET', body) => new Request('https://join/join/api/draft/0123456789abcdef' + rest, { method, headers: { 'x-join-token': result.token, 'content-type': 'application/json', cookie: 'owner-cookie' }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.equal((await worker.fetch(request('/review'), h.env)).status, 200);
  for (const [rest, method, body] of [['', 'GET'], ['', 'PATCH', { name: 'Changed' }], ['/wipe', 'POST', {}], ['/confirm', 'POST', { handle: 'victim' }], ['/text', 'POST', { text: 'mutate' }]]) {
    assert.equal((await worker.fetch(request(rest, method, body), h.env)).status, 403);
  }
});

test('owner review link is unusable without its originating live browser identity and after unlink', async () => {
  const h = await builtOwner(), session = ownerSession(h);
  const result = await h.draft.ownerReview('owner-demo', null, OWNER_SESSION);
  const hash = await tokenDigest(result.token);
  assert.equal(await h.draft.check(hash, true), false);
  assert.equal(await h.draft.check(hash, true, 'another-cookie'), false);
  assert.equal(await h.draft.check(hash, true, 'owner-cookie'), true);
  session.principal = { ...session.principal, id: 'web:rotated-session' };
  assert.equal(await h.draft.check(hash, true, 'owner-cookie'), false);
  session.principal = { ...session.principal, id: OWNER_SESSION.identityId };
  session.active = false;
  const req = new Request('https://join/join/api/draft/0123456789abcdef/aims', { method: 'PUT', headers: { 'x-join-token': result.token, cookie: 'owner-cookie', 'content-type': 'application/json' }, body: JSON.stringify({ aims: [{ t: 'revoked mutation' }] }) });
  assert.equal((await worker.fetch(req, h.env)).status, 403);
  assert.equal(await h.storage.get('aims'), undefined);
});

test('a model response arriving after browser unlink cannot change goals or introduction', async () => {
  for (const operation of ['aims', 'intro']) {
    const h = await builtOwner(), session = ownerSession(h);
    const result = await h.draft.ownerReview('owner-demo', null, OWNER_SESSION);
    const auth = { hash: await tokenDigest(result.token), cookie: 'owner-cookie' };
    let resolve, started;
    const signal = new Promise(r => { started = r; });
    h.env.BIO_LLM = { chat: () => { started(); return new Promise(r => { resolve = r; }); } };
    const pending = operation === 'aims' ? h.draft.aimsSay('迟到内容', 'web', auth) : h.draft.intro(auth);
    await signal;
    session.active = false;
    resolve({ ok: true, text: operation === 'aims' ? '{"ops":[{"op":"add","k":"intent","t":"迟到内容","q":"迟到内容"}]}' : '迟到的介绍' });
    assert.equal((await pending).error, 'forbidden');
    assert.equal(await h.storage.get(operation === 'aims' ? 'aims' : 'intro'), undefined);
  }
});

test('slow review reads withhold material when the browser identity is revoked before return', async () => {
  const h = await builtOwner(), session = ownerSession(h);
  const result = await h.draft.ownerReview('owner-demo', null, OWNER_SESSION);
  const original = h.draft.tiles.bind(h.draft);
  h.draft.tiles = async () => { const value = await original(); session.active = false; return value; };
  const response = await worker.fetch(new Request('https://join/join/api/draft/0123456789abcdef/review', { headers: { 'x-join-token': result.token, cookie: 'owner-cookie' } }), h.env);
  assert.equal(response.status, 403);
  assert.doesNotMatch(await response.text(), /Material|owner-demo|owner-session/);
});

test('crawl adoption refuses another invitee’s review link but queues the matching owner', async () => {
  const { env } = await setup();
  const waits = [], drafts = new Map(), stores = new Map();
  env.ADOPT_KEY = 'fixture-adopt';
  env.CRAWL = {};
  env.PRIV = { prepare: () => ({ bind: () => ({ first: async () => ({ handle: null }) }) }) };
  env.DRAFT.get = (id) => {
    if (!drafts.has(id)) {
      const storage = new MemoryStorage();
      stores.set(id, storage);
      drafts.set(id, new Draft({ storage, waitUntil: (promise) => waits.push(promise) }, env));
    }
    return drafts.get(id);
  };
  const post = (path, body, headers) => worker.fetch(new Request('https://join/join/api/' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }), env, {});
  const signed = { 'x-adopt-key': env.ADOPT_KEY, 'x-join-invitee': 'p11' };
  const create = async (headers) => {
    const response = await post('draft', { node: 'neurips-2026' }, { origin: 'https://join', ...headers });
    assert.equal(response.status, 200);
    return response.json();
  };
  const own = await create(signed);
  const unscoped = await create({ 'x-join-invitee': 'p11' });
  const review = await drafts.get(own.id).reviewToken();
  const attach = (draft, token, person_id) => post('adopt', { draft, person_id, merge_only: true }, { 'x-adopt-key': env.ADOPT_KEY, 'x-join-token': token });
  assert.equal((await attach(own.id, review.token, 'p22')).status, 403);
  assert.equal((await attach(unscoped.id, unscoped.token, 'p11')).status, 403);
  assert.equal(await stores.get(own.id).get('crawlInvite'), undefined);
  assert.equal(await stores.get(unscoped.id).get('crawlInvite'), undefined);
  assert.equal(waits.length, 0);
  assert.equal((await attach(own.id, review.token, 'p11')).status, 202);
  await Promise.all(waits);
  assert.deepEqual(await stores.get(own.id).get('crawlInvite'), { personId: 'p11' });
});

test('crawl operators need acceptance unless forcing, and adopt rejects conflicting handles', async () => {
  const { env } = await setup();
  const waits = [], handles = new Map(), drafts = new Map();
  const accepted = new Map([['p11', '2026-11-29T00:00:00Z'], ['p22', '2026-11-29T00:00:00Z']]);
  env.ADOPT_KEY = 'fixture-adopt';
  env.CRAWL = {};
  env.PRIV = {
    prepare: (query) => ({ bind: (first, id) => ({ first: async () => ({ accepted_at: accepted.get(first) }), run: async () => {
      if ((handles.has(id) && handles.get(id) !== first) || [...handles].some(([other, handle]) => handle === first && other !== id)) return { meta: { changes: 0 } };
      handles.set(id, first);
      return { meta: { changes: 1 } };
    } }) }),
    batch: async () => [{ results: [] }, { results: [] }, { results: [{ run_id: 'fixture' }] }],
  };
  env.DRAFT.get = (id) => {
    if (!drafts.has(id)) drafts.set(id, new Draft({ storage: new MemoryStorage() }, env));
    return drafts.get(id);
  };
  const post = (path, body, headers) => worker.fetch(new Request('https://join/join/api/' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }), env, { waitUntil: (promise) => waits.push(promise) });
  const manual = { handle: 'manual-fixture', person_id: 'p33' }, ops = { 'x-relay-key': env.OPS_KEY };
  assert.equal((await post('crawl/merge', manual, { 'x-relay-key': 'wrongkey' })).status, 403);
  const denied = await post('crawl/merge', { ...manual, force: 'true' }, ops);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { skipped: 'not_accepted', forced: false });
  assert.equal(handles.size, 0);
  const forced = await post('crawl/merge', { ...manual, force: true }, ops);
  assert.equal(forced.status, 200);
  assert.equal((await forced.json()).forced, true);
  assert.equal(handles.get('p33'), manual.handle);
  assert.equal((await post('crawl/merge', manual, ops)).status, 403);
  const adopt = (handle, person_id) => post('adopt', { handle, person_id, node: 'neurips-2026', merge_only: true }, { 'x-adopt-key': env.ADOPT_KEY });
  assert.equal((await adopt('first-fixture', 'p11')).status, 202);
  await Promise.all(waits);
  for (const [handle, id] of [['second-fixture', 'p11'], ['first-fixture', 'p22']]) {
    const conflict = await adopt(handle, id);
    assert.equal(conflict.status, 409);
    assert.deepEqual(await conflict.json(), { error: 'person_conflict' });
  }
  assert.equal(waits.length, 1);
});

test('a chat draft is told once when reading is done, 90 s after the last item, with the review link', async () => {
  const { draft, storage, env } = await setup();
  const sent = [], relay = env.RELAY.fetch;
  env.RELAY.fetch = async (request) => { if (new URL(request.url).pathname === '/admin/notify') { sent.push(await request.json()); return Response.json({ ok: true }); } return relay(request); };
  // a chat draft is in the event its chat is for (the relay's channels default to AIE Shanghai); with no name and no
  // handle it cannot go live by itself (autoConfirm, 11-05), so the review link goes out as before
  const meta = await storage.get('meta'); meta.contact = 'web-ktest00001'; meta.node = 'aie-shanghai-2026'; meta.name = ''; await storage.put('meta', meta);
  await draft.addText('What I work on: voice agents for call centres');
  await draft.alarm();
  assert.equal(sent.length, 0, 'not at once');
  const q = await storage.get('imQuiet'); assert.ok(q && q.due > Date.now() + 80e3 && storage.alarm <= q.due);
  q.due = Date.now() - 1; await storage.put('imQuiet', q);
  await draft.alarm();
  assert.equal(sent.length, 1); assert.equal(sent[0].contact, 'web-ktest00001');
  assert.match(sent[0].text, /1 样东西/); assert.match(sent[0].text, /aie\.and\.bot\/review#0123456789abcdef\./);
  await draft.alarm(); await draft.alarm();
  assert.equal(sent.length, 1, 'once per batch');
  // a draft from the web join page (no chat contact) is never told
  const other = await setup(); await other.draft.addText('x'.repeat(40)); await other.draft.alarm();
  assert.equal(await other.storage.get('imQuiet'), undefined);
});

// 11-02, the user: the handle is needed and the name is not; the role comes from the link they joined by, and the
// review page cannot change it
test('a review without a name is called by its handle, and the role it sends is not taken', async () => {
  const { draft, storage } = await setup(); await ready(draft);
  const confirmed = await draft.confirm('valid-handle', op()); await draft.claim(confirmed.code, 'web-local-test', 'test');
  for (let i = 0; i < 12; i++) await draft.alarm();
  const meta = await storage.get('meta'); meta.name = ''; await storage.put('meta', meta);
  const r = await draft.review({ role: 'speaker', mode: 'intro' }, null);
  assert.equal(r.error, undefined, JSON.stringify(r));
  const after = await storage.get('meta');
  assert.equal(after.name, 'valid-handle');
  assert.equal((await storage.get('prefs')).role, 'participant');
});

test('the review link goes to the event\'s own site (11-03): AIE drafts (and those without an event) to aie.and.bot, NeurIPS to lab.and.bot; the test environment keeps its own', () => {
  for (const node of ['aie-shanghai-2026', '', undefined]) assert.equal(reviewUrl({}, node), 'https://aie.and.bot/review', 'no event is built into AIE Shanghai');
  assert.equal(reviewUrl({}, 'neurips-2026'), 'https://lab.and.bot/join/review');
  assert.equal(reviewUrl({ REVIEW_URL: 'https://aie.and.bot/review?env=test' }, ''), 'https://aie.and.bot/review?env=test');
});

const stagingConfigURL = new URL('../wrangler.staging.toml', import.meta.url);
const productionConfigURL = new URL('../wrangler.toml', import.meta.url);
const privateDeployConfigExcluded = !existsSync(stagingConfigURL) && !existsSync(productionConfigURL);
const needsPrivateDeployConfig = { skip: privateDeployConfigExcluded && 'Standalone excludes the production and staging deployment configs' };

test('staging uses each event’s configured review page', needsPrivateDeployConfig, async () => {
  // the staging config as deployed: REVIEW_URL for AIE and drafts without an event, REVIEW_URLS for the events with a site of their own
  const toml = await readFile(stagingConfigURL, 'utf8');
  const v = (k) => (toml.match(new RegExp(`^${k} = '([^']*)'|^${k} = "([^"]*)"`, 'm')) || []).slice(1).find((x) => x != null);
  const staging = { REVIEW_URL: v('REVIEW_URL'), REVIEW_URLS: v('REVIEW_URLS') };
  assert.equal(reviewUrl(staging, 'neurips-2026'), 'https://www.neu.rip/join/review');
  assert.equal(reviewUrl(staging, 'aie-shanghai-2026'), 'https://aie.and.bot/review?env=test');
  assert.equal(reviewUrl(staging, ''), 'https://aie.and.bot/review?env=test');
  assert.equal(reviewUrl(staging, 'other-test-node'), 'https://aie.and.bot/review?env=test', 'an event without its own site keeps REVIEW_URL');
});

test('review links accept an event map and fall back safely if it is invalid', () => {
  // production sets neither: its links are as before; a map that does not parse is no map
  assert.equal(reviewUrl({}, 'neurips-2026'), 'https://lab.and.bot/join/review');
  assert.equal(reviewUrl({ REVIEW_URLS: '{not json', REVIEW_URL: 'https://x.test/r' }, 'neurips-2026'), 'https://x.test/r');
  assert.equal(reviewUrl({ REVIEW_URLS: { 'neurips-2026': 'https://www.neu.rip/join/review' } }, 'neurips-2026'), 'https://www.neu.rip/join/review');
});

test('staging reads real pages: the load test\'s fake reader is off, said in the file so keep_vars cannot keep the old "1" (11-29)', needsPrivateDeployConfig, async () => {
  const toml = await readFile(stagingConfigURL, 'utf8');
  assert.match(toml, /^READER_FAKE = "0"$/m);
  assert.doesNotMatch(await readFile(productionConfigURL, 'utf8'), /^READER_FAKE = "1"/m);
});

test('what they said in the chat is never shared on its own (11-03), whatever lane it was given; Notification starts at Immediate', async () => {
  const { draft, storage } = await setup();
  await draft.addText('想认识做评测的人，也在看 RAG', '聊天里说的'); await draft.alarm();
  const items = await storage.get('items'), it = items.find((x) => x.label === '聊天里说的');
  await storage.put('lanes', { [it.iid]: 'all' });
  const tile = (await draft.tiles()).find((t) => t.id === it.iid);
  assert.equal(tile.lane, 'ask'); assert.equal(tile.chat, true);
  await storage.put('lanes', { [it.iid]: 'off' });
  assert.equal((await draft.tiles()).find((t) => t.id === it.iid).lane, 'off', 'set aside stays set aside');
});

// 11-03, the user: confirming is "可以是本人在里面点了 confirm，也可以是在对话框里表述了，反正就会有一个状态的激活"
test('a confirm said in the chat confirms what the review page holds, as pressing it there does', async () => {
  const { draft, storage, env } = await setup(); await ready(draft);
  const meta = await storage.get('meta'); meta.contact = 'web-abcdef'; meta.channel = 'web'; meta.current_role = 'PM'; await storage.put('meta', meta);
  await storage.put('prefs', { reach: 'active', notify: 'now', when: ['hour'], mode: 'like' });
  // no handle chosen yet: the chat asks for one first (11-05), nothing is built with one they never saw
  assert.equal((await draft.chatConfirm()).error, 'need_handle');
  assert.equal((await draft.setHandleWish('tester-pm')).ok, true);
  const r = await draft.chatConfirm();
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.via, 'chat');
  const after = await storage.get('meta');
  assert.ok(after.reviewed); assert.equal(after.name, 'Tester'); assert.equal(after.current_role, 'PM');
  const prefs = await storage.get('prefs');
  assert.equal(prefs.reach, 'active'); assert.equal(prefs.notify, 'now'); assert.deepEqual(prefs.when, ['hour']); assert.equal(prefs.mode, 'like');
  assert.ok(await env.RL.get('review:web-abcdef'));
});

// 11-05, the user: "好多人的介绍画面其实都没有头像…我们拿到的东西是不是非常稳，就是真的拿到这些要件了吧？" — of 39 bots built in the
// chat none had a picture from its pages: startBuild had no "figs" step, a photo over 200 KB was skipped, the reader would
// not open a page once its draft was built, and every failure was swallowed
const jpegBytes = (n) => { const u8 = new Uint8Array(n).fill(7); u8[0] = 0xff; u8[1] = 0xd8; return u8; };
async function withPics(h, pics) {
  await ready(h.draft);
  for (const [i, n] of pics.entries()) await h.FILES.put(`drafts/0123456789abcdef/pics/p1-v1-${i}.jpg`, jpegBytes(n));
  const items = await h.storage.get('items');
  items.push({ iid: 'p1', version: 1, kind: 'link', url: 'https://x.com/tester', site: 'x', status: 'done', title: 'X · Tester', pics: pics.map((n, i) => ({ key: `drafts/0123456789abcdef/pics/p1-v1-${i}.jpg`, avatar: i === 0, alt: i ? 'talk' : 'me', w: 400, h: 400, bytes: n })) });
  await h.storage.put('items', items);
}
function bodies(h) {
  const sent = [], inner = h.env.RELAY.fetch;
  h.env.RELAY.fetch = async (request) => { const url = new URL(request.url); if (request.method === 'POST' && /^\/admin\/(avatar|photo|figlib)\//.test(url.pathname)) sent.push([url.pathname.split('/')[2], (await request.clone().arrayBuffer()).byteLength]); return inner(request); };
  return sent;
}
test('a build gives the pictures read from their pages: the profile photo as avatar and photo, each picture to the figure library', async () => {
  const h = await setup(); await withPics(h, [3000, 6000]); const sent = bodies(h);
  await h.draft.imBuild({ handle: 'pic-tester', contact: 'web-abcdef', channel: 'web' });
  for (let i = 0; i < 12; i++) await h.draft.alarm();
  const b = (await h.draft.state()).meta.build;
  assert.equal(b.state, 'done'); assert.equal(b.steps.figs, 'done');
  assert.deepEqual(sent.map(([k]) => k), ['avatar', 'photo', 'figlib', 'figlib']);
  assert.match(b.notes.figs, /图库收下 2 张，头像用了/); assert.match(b.notes.avatar, /头像/);
});
test('a profile photo over 200 KB is made to fit; failures are logged without personal identifiers', async () => {
  const h = await setup(); await withPics(h, [250000]); const sent = bodies(h);
  const jobs = []; context.shrinkPics = async (env, list) => { jobs.push(...list); return list.map((j) => ({ jpg: Buffer.from(jpegBytes(j.side === 400 ? 4000 : 9000)).toString('base64'), w: j.side, h: j.side })); };
  try {
    await h.draft.imBuild({ handle: 'pic-big', contact: 'web-abcdef', channel: 'web' });
    for (let i = 0; i < 12; i++) await h.draft.alarm();
  } finally { context.shrinkPics = async (env, list) => list.map(() => null); }
  assert.deepEqual(jobs.map((j) => j.side), [400]);
  assert.deepEqual(sent.slice(0, 2), [['avatar', 4000], ['photo', 250000]]); assert.equal(sent[2][0], 'figlib'); assert.equal(sent.length, 3);
  // The saved step explains the failure; operational logs omit handles and file names.
  const h2 = await setup(); await withPics(h2, [250000, 3e6]); const sent2 = bodies(h2), logged = [], err = console.error;
  console.error = (record) => logged.push(record);
  try { await h2.draft.imBuild({ handle: 'pic-nobrowser', contact: 'web-abcdef', channel: 'web' }); for (let i = 0; i < 12; i++) await h2.draft.alarm(); } finally { console.error = err; }
  const b2 = (await h2.draft.state()).meta.build;
  assert.deepEqual(sent2.map(([k]) => k), ['figlib']);
  assert.match(b2.notes.figs, /2 张没给上：avatar .*no browser to make it fit/);
  assert.ok(logged.filter((l) => l.event === 'givePics').length >= 2);
  assert.ok(logged.every((l) => l.schema_version === 1 && l.trace_id));
  assert.doesNotMatch(JSON.stringify(logged), /pic-nobrowser|p1-v1-1\.jpg|web-abcdef/);
});
test('a running build keeps waiting reader work eligible for the live bot', async () => {
  const h = await setup();
  await ready(h.draft);
  const items = await h.storage.get('items');
  const item = { iid: 'w1', version: 1, kind: 'link', site: 'x', url: 'https://x.com/tester', status: 'waiting', waiting: true };
  await h.storage.put('items', [...items, item]);
  await h.draft.imBuild({ handle: 'pending-live', contact: 'web-abcdef', channel: 'web', late: true });
  assert.equal((await h.draft.startReader('w1', 1)).busy, true);
  const r = await h.draft.readerResult('w1', { version: 1, text: 'Fictional public profile. '.repeat(10) });
  assert.equal(r.retryable, true);
  assert.equal((await h.storage.get('items')).find(x => x.iid === 'w1').status, 'waiting');
  for (let i = 0; i < 12 && (await h.draft.state()).meta.build.state === 'running'; i++) await h.draft.alarm();
  assert.equal((await h.draft.startReader('w1', 1)).ok, true);
});

test('a reader replay after a partial R2 write keeps the public text and appends the browser text once', async () => {
  const h = await setup();
  const oldKey = 'drafts/0123456789abcdef/text/w1-v1.md';
  const first = 'An original public profile about a fictional garden study. '.repeat(3);
  const extra = 'Browser evidence about collecting sample rainfall measurements. '.repeat(3);
  await h.FILES.put(oldKey, first);
  await h.storage.put('items', [{ iid: 'w1', version: 1, kind: 'link', site: 'weibo', url: 'https://example.test/p', status: 'waiting', waiting: true, textKey: oldKey }]);
  const put = h.FILES.put.bind(h.FILES);
  h.FILES.put = async (...args) => { await put(...args); throw new Error('interrupted after writing the object'); };
  await assert.rejects(h.draft.readerResult('w1', { version: 1, text: extra }), /interrupted/);
  h.FILES.put = put;
  assert.equal(await (await h.FILES.get(oldKey)).text(), first);
  const saved = await h.draft.readerResult('w1', { version: 1, text: extra });
  assert.equal(saved.status, 'done');
  const item = (await h.storage.get('items'))[0];
  assert.equal(await (await h.FILES.get(item.textKey)).text(), first + '\n\n' + extra.trim());
  await h.draft.cleanup();
  assert.equal(await h.FILES.get(oldKey), null);
  assert.ok(await h.FILES.get(item.textKey));
});

test('a crashed browser reader can be reclaimed without invalidating the queued version', async () => {
  const h = await setup();
  await h.storage.put('items', [{ iid: 'w1', version: 2, kind: 'link', url: 'https://example.test/p', site: 'x', status: 'waiting', waiting: true }]);
  assert.equal((await h.draft.startReader('w1', 2)).ok, true);
  const items = await h.storage.get('items');
  items[0].readStarted -= 16 * 60000;
  await h.storage.put('items', items);
  await h.draft.alarm();
  const recovered = (await h.storage.get('items'))[0];
  assert.equal(recovered.status, 'waiting');
  assert.equal(recovered.version, 2);
  assert.equal((await h.draft.startReader('w1', 2)).ok, true);
  assert.equal((await h.draft.readerResult('w1', { version: 2, text: 'A sample biography about the garden study. '.repeat(4) })).status, 'done');
});

test('an expired public read with an old waiting flag still invalidates its version', async () => {
  const h = await setup();
  await h.storage.put('items', [{ iid: 'w1', version: 3, kind: 'link', status: 'reading', waiting: true, readStarted: Date.now() - 130000, readLeaseMs: 120000 }]);
  await h.draft.alarm();
  const item = (await h.storage.get('items'))[0];
  assert.equal(item.status, 'error');
  assert.equal(item.version, 4);
});

test('a page still waiting on the logged-in reader at the build is read after it, and its pictures reach the live bot', async () => {
  const h = await setup(); await ready(h.draft); const sent = bodies(h);
  const items = await h.storage.get('items');
  items.push({ iid: 'w1', version: 1, kind: 'link', url: 'https://x.com/tester', site: 'x', status: 'waiting', waiting: true }); await h.storage.put('items', items);
  await h.draft.imBuild({ handle: 'pic-late', contact: 'web-abcdef', channel: 'web', late: true });
  for (let i = 0; i < 12; i++) await h.draft.alarm();
  assert.equal((await h.draft.state()).meta.build.state, 'done');
  const started = await h.draft.startReader('w1', 1);
  assert.equal(started.ok, true); assert.equal(started.late, true);
  const r = await h.draft.readerResult('w1', { version: 1, text: 'X profile of Tester, read by the logged-in browser. '.repeat(8), pics: [{ jpg: Buffer.from(jpegBytes(3000)).toString('base64'), avatar: true, alt: 'me', w: 266, h: 268 }] });
  assert.equal(r.late, true);
  assert.deepEqual(sent.map(([k]) => k), ['avatar', 'photo', 'figlib']);
  const w1 = (await h.storage.get('items')).find((x) => x.iid === 'w1');
  assert.equal(w1.status, 'done'); assert.equal(w1.pics.length, 1);
  // a bot that has an avatar keeps it when a later page brings another
  await h.env.RL.put('avatar:pic-late', new Uint8Array(3000)); sent.length = 0;
  await h.draft.givePics('pic-late', [w1], { keepFace: true });
  assert.deepEqual(sent.map(([k]) => k), ['figlib']);
  // a page done, or of another version, is not read again
  assert.equal((await h.draft.startReader('w1', 1)).stale, true);
});
test('the backfill says per bot what it would set, sends nothing while dry, and sets it when asked', async () => {
  const h = await setup(); await withPics(h, [3000, 6000]);
  await h.draft.imBuild({ handle: 'pic-back', contact: 'web-abcdef', channel: 'web' });
  // a bot built before the fix: its figs step never ran
  for (let i = 0; i < 12; i++) await h.draft.alarm();
  const sent = bodies(h);
  const dry = await h.draft.picsBackfill({});
  assert.equal(dry.live, 'pic-back'); assert.equal(dry.items, 1); assert.equal(dry.pics, 2); assert.equal(sent.length, 0);
  assert.equal(dry.would.avatar, 'drafts/0123456789abcdef/pics/p1-v1-0.jpg'); assert.equal(dry.would.figs, 2); assert.equal(dry.would.shrink, 0);
  const done = await h.draft.picsBackfill({ dry: false });
  assert.equal(done.set.figs, 2); assert.equal(done.set.errors.length, 0);
  assert.deepEqual(sent.map(([k]) => k), ['avatar', 'photo', 'figlib', 'figlib']);
  // with an avatar there, it is kept unless replace
  await h.env.RL.put('avatar:pic-back', new Uint8Array(3000));
  assert.equal((await h.draft.picsBackfill({})).would.avatar, null);
  assert.equal((await h.draft.picsBackfill({ replace: true })).would.avatar, 'drafts/0123456789abcdef/pics/p1-v1-0.jpg');
});

test('POST /join/api/im/pics-backfill: behind the claim key, one handle or every built bot (sims left out), dry by default', async () => {
  const seen = [], kv = new Map([['onboarding:tim', JSON.stringify({ draftId: 'c3aae64e4539256d' })], ['onboarding:sim7', JSON.stringify({ draftId: 'aaaaaaaaaaaaaaaa' })], ['onboarding:max', JSON.stringify({ draftId: 'e5242915a5349d74' })]]);
  const env = { CLAIM_KEY: 'ck', RL: { get: async (k, t) => (t === 'json' && kv.has(k) ? JSON.parse(kv.get(k)) : kv.get(k) ?? null), list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) },
    DRAFT: { idFromName: (x) => x, get: (id) => ({ picsBackfill: async (o) => { seen.push([id, o.dry, o.replace]); return { live: id, items: 1, pics: 5 }; } }) } };
  const call = (body, key = 'ck') => worker.fetch(new Request('https://join/join/api/im/pics-backfill', { method: 'POST', headers: { 'content-type': 'application/json', 'x-claim-key': key }, body: JSON.stringify(body) }), env);
  assert.equal((await call({ handle: 'tim' }, 'nope')).status, 403);
  const one = await (await call({ handle: 'tim' })).json();
  assert.equal(one.dry, true); assert.equal(one.handles[0].draft, 'c3aae64e4539256d'); assert.equal(one.withPics, 1);
  const all = await (await call({ all: true, dry: false })).json();
  assert.deepEqual(all.handles.map((x) => x.handle), ['tim', 'max']);
  assert.deepEqual(seen, [['c3aae64e4539256d', true, false], ['c3aae64e4539256d', false, false], ['e5242915a5349d74', false, false]]);
  assert.equal((await (await call({ handle: 'nobody' })).json()).handles[0].error, 'no_draft');
  assert.equal((await call({})).status, 400);
});

test('owner binding: a chat build is reached in that chat at once, an existing chat is kept, phones and guests are not', async () => {
  const kv = new Map(), RL = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } };
  assert.equal(await persistOwnerBinding(RL, 'web-sb8af28c', 'eloise'), 'web');
  assert.equal(kv.get('ownerc:eloise'), 'web-sb8af28c');
  kv.set('ownerc:sonic', 'web-kexisting1');
  await persistOwnerBinding(RL, 'web-snewone12', 'sonic');
  assert.equal(kv.get('ownerc:sonic'), 'web-kexisting1');
  await persistOwnerBinding(RL, '+86 138 0000 0000', 'phoneonly');
  assert.equal(kv.get('ownerc:phoneonly'), undefined);
  await persistOwnerBinding(RL, 'web-gguest123', 'guestbuilt');
  assert.equal(kv.get('ownerc:guestbuilt'), undefined);
});

// 11-26 (found in PR #69): a selected text gone from FILES, or over the size caps, fails the build with a clear error
// instead of building without it (or cut); nothing goes to the relay, and the build is not left "uncertain"
test('a selected text missing from storage, or too long, fails the build before anything is sent', async () => {
  const cases = [
    { n: 1, change: (files, keys) => files.records.delete(keys[0]), note: /找不到「.*」的原文/ },
    { n: 1, change: (files, keys) => files.records.set(keys[0], 'x'.repeat(1800001)), note: /超过单份材料上限/ },
    { n: 10, change: (files, keys) => keys.forEach((k) => files.records.set(k, 'y'.repeat(1700000))), note: /总量超过构建上限/ },
  ];
  for (const { n, change, note } of cases) {
    const { draft, storage, FILES, calls } = await setup();
    for (let i = 0; i < n; i++) { await draft.addText(`Material ${i} for a real bot`); await draft.alarm(); }
    assert.equal((await draft.state()).phase, 'ready');
    const confirmed = await draft.confirm('valid-handle', op());
    await draft.claim(confirmed.code, 'web-local-test', 'test');
    change(FILES, (await storage.get('items')).map((it) => it.textKey));
    await draft.alarm();
    const { build } = (await draft.state()).meta;
    assert.equal(build.steps.ingest, 'error');
    assert.equal(build.state, 'failed');
    assert.match(build.notes.ingest, note);
    assert.equal(build.uncertain, undefined);
    assert.ok(!calls.some(([method, path]) => method === 'PUT' && path.startsWith('/admin/agent/')));
  }
});

test('texts within the caps still build', async () => {
  const { draft, storage, FILES, calls } = await setup(); await ready(draft);
  const confirmed = await draft.confirm('valid-handle', op());
  await draft.claim(confirmed.code, 'web-local-test', 'test');
  FILES.records.set((await storage.get('items'))[0].textKey, 'z'.repeat(1700000));
  await draft.alarm();
  assert.equal((await draft.state()).meta.build.steps.ingest, 'done');
  assert.ok(calls.some(([method, path]) => method === 'PUT' && path === '/admin/agent/valid-handle'));
});

test('organizer preparation can reread an expired record without reviving its deleted draft', async () => {
  const { env } = await setup();
  const drafts = new Map();
  env.CLAIM_KEY = 'fixture-prep';
  env.DRAFT.get = id => {
    if (!drafts.has(id)) drafts.set(id, new Draft({ storage: new MemoryStorage() }, env));
    return drafts.get(id);
  };
  const post = (action, fields = {}) => worker.fetch(new Request('https://join/join/api/prep/' + action, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-claim-key': env.CLAIM_KEY },
    body: JSON.stringify({ key: 'fixture-prep', ...fields }),
  }), env);
  const initial = await (await post('read')).json();
  const old = drafts.get(initial.draft), meta = await old.ctx.storage.get('meta');
  await old.ctx.storage.put('meta', { ...meta, created: Date.now() - 8 * 86400e3 });
  await old.alarm();
  assert.equal(await old.inUse(), false);
  const texts = await post('texts');
  assert.equal(texts.status, 404);
  assert.deepEqual(await texts.json(), { error: 'not_read' });
  assert.equal(await env.RL.get('prepdraft:fixture-prep'), initial.draft);
  const again = await (await post('read', { links: ['https://example.test/fixture'] })).json();
  assert.notEqual(again.draft, initial.draft);
  assert.equal(again.added.length, 1);
  assert.equal((await (await post('texts')).json()).draft, again.draft);
  assert.equal((await (await post('read')).json()).draft, again.draft);
  assert.equal(await old.inUse(), false);
});

// 11-28: an unbuilt chat draft is wiped at created + 7 days but keeps a scrubbed meta, so it still "exists". The
// contact's next message must start a new draft, not keep landing on the deleted one (draft_deleted on every message).
test('a chat contact whose draft expired gets a new draft on the next message', async () => {
  const { env } = await setup();
  const drafts = new Map();
  env.CLAIM_KEY = 'internal-test-key';
  env.DRAFT.get = id => { if (!drafts.has(id)) drafts.set(id, new Draft({ storage: new MemoryStorage() }, env)); return drafts.get(id); };
  const headers = { 'content-type': 'application/json', 'x-claim-key': env.CLAIM_KEY };
  const post = async (path, body) => (await worker.fetch(new Request('https://join/join/api/' + path, { method: 'POST', headers, body: JSON.stringify(body) }), env)).json();

  const first = await post('im/text', { contact: 'web-expired1', text: 'I work on retrieval for lab notebooks' });
  assert.equal(first.fresh, true);
  const old = drafts.get(first.draft), meta = await old.ctx.storage.get('meta');
  await old.ctx.storage.put('meta', { ...meta, created: Date.now() - 8 * 86400e3 });
  await old.alarm();
  assert.ok((await old.ctx.storage.get('meta')).deleted, 'the expired draft is wiped');

  // whom a contact with no live draft wants to meet makes no draft
  assert.deepEqual(await post('im/say', { contact: 'web-expired1', text: 'I want to meet people who run evals', existing: true }), { none: true });

  const again = await post('im/text', { contact: 'web-expired1', text: 'I also maintain an open dataset' });
  assert.equal(again.error, undefined);
  assert.equal(again.fresh, true);
  assert.notEqual(again.draft, first.draft);
  assert.equal(await env.RL.get('imdraft:web-expired1'), again.draft);
  assert.equal((await drafts.get(again.draft).state()).items.length, 1);
});

// the relay's roomAsk says whom someone wants to meet with existing: true: kept on a draft they have, none made for it
test('im/say for a contact without a draft in use makes none', async () => {
  const { env } = await setup();
  const drafts = new Map();
  env.CLAIM_KEY = 'internal-test-key';
  env.DRAFT.get = id => { if (!drafts.has(id)) drafts.set(id, new Draft({ storage: new MemoryStorage() }, env)); return drafts.get(id); };
  const say = async contact => (await worker.fetch(new Request('https://join/join/api/im/say', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-claim-key': env.CLAIM_KEY },
    body: JSON.stringify({ contact, text: 'I want to meet people who run evals', existing: true }),
  }), env)).json();
  // never had one
  assert.deepEqual(await say('web-nodraft1'), { none: true });
  assert.equal(await env.RL.get('imdraft:web-nodraft1'), undefined);
  // the key outlived its draft
  await env.RL.put('imdraft:web-gone1', 'abcdefabcdefabcd');
  assert.deepEqual(await say('web-gone1'), { none: true });
  assert.equal(await drafts.get('abcdefabcdefabcd').ctx.storage.get('meta'), undefined);
});
