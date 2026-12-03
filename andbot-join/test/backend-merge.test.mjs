import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { sayAims, aimsText, reviewPrefs, MAX_AIMS } from '../aims.js';
import * as identity from '../identity-proof.js';

const clone = value => value === undefined ? undefined : structuredClone(value);
class Storage {
  records = new Map(); tail = Promise.resolve();
  async get(key) { return clone(this.records.get(key)); }
  async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) this.records.set(k, clone(v)); else this.records.set(key, clone(value)); }
  async delete(key) { return this.records.delete(key); }
  async list({ prefix = '' } = {}) { return new Map([...this.records].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, clone(v)])); }
  async setAlarm(at) { this.alarm = at; }
  async getAlarm() { return this.alarm ?? null; }
  async deleteAlarm() { this.alarm = null; }
  async transaction(fn) { const task = this.tail.then(() => fn(this)); this.tail = task.catch(() => {}); return task; }
}
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity, ...identity, sayAims, aimsText, reviewPrefs, MAX_AIMS, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, profileOf: () => null, SITES: {}, strFromU8: bytes => new TextDecoder().decode(bytes) });
const state = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
context.ReliableDraft = vm.runInContext(`(() => { ${state.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const Draft = loadJoinWorker(context, 'Draft');
async function fixture() {
  const storage = new Storage(), kv = new Map();
  const env = { RELAY: { fetch: async () => Response.json({ exists: false }) }, RL: { put: async (k, v) => kv.set(k, v), get: async k => kv.get(k) }, FILES: { get: async () => ({ text: async () => 'Real source material' }) } };
  const draft = new Draft({ storage }, env);
  await draft.init({ id: '0123456789abcdef', name: 'Tester', lang: 'zh', contact: 'web-tester123' }, 'original-hash');
  return { draft, storage, env, kv };
}
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('review access tokens extend draft access without replacing the original token and expire', async () => {
  const { draft, storage } = await fixture();
  const token = await draft.reviewToken();
  assert.ok(token.token);
  const receipt = await storage.get('rtok');
  assert.equal(await draft.check(receipt.h), true);
  assert.equal(await draft.check('original-hash'), true);
  receipt.until = Date.now() - 1; await storage.put('rtok', receipt);
  assert.equal(await draft.check(receipt.h), false);
});

test('compose keeps versioned material and build provenance while merging lanes, aims and preferences', async () => {
  const { draft, storage } = await fixture();
  await storage.put('items', [{ iid: '1', kind: 'text', status: 'done', version: 2, textKey: 'one' }, { iid: '2', kind: 'text', status: 'done', textKey: 'two', removed: true }]);
  await draft.aimsSet([{ t: '寻找合作伙伴', k: 'intent' }]);
  await storage.put({ lanes: { '1': 'all' }, prefs: { mode: 'intro' } });
  const meta = await storage.get('meta'); meta.build = { id: 'build-proof', handle: 'tester', by: 'im', sourceItems: [{ iid: '1', version: 2 }] };
  const doc = await draft.composeDoc(meta);
  assert.equal(doc.verification.operationId, 'build-proof');
  assert.equal(doc.sources.length, 2);
  assert.equal(doc.sources[0].open, 'all');
  assert.match(doc.sources[1].text, /寻找合作伙伴/);
  assert.equal(doc.prefs.mode, 'intro');
  assert.equal((await draft.tiles()).some(item => item.id === '2'), false);
});

test('late aims model result cannot overwrite newer page edits', async () => {
  const { draft, env, storage } = await fixture();
  const started = deferred(), result = deferred();
  env.BIO_LLM = { chat: async () => { started.resolve(); return result.promise; } };
  const pending = draft.aimsSay('交流技术', 'chat'); await started.promise;
  await draft.aimsSet([{ t: '认识新朋友', k: 'intent' }]);
  result.resolve({ ok: true, text: JSON.stringify({ ops: [{ op: 'add', k: 'interest', t: '交流技术', q: '交流技术' }] }) });
  assert.equal((await pending).error, 'revision_conflict');
  assert.equal((await storage.get('aims'))[0].t, '认识新朋友');
});

test('late aims model result cannot revive a deleted draft and building freezes goals', async () => {
  const { draft, env, storage } = await fixture();
  const started = deferred(), result = deferred();
  env.BIO_LLM = { chat: async () => { started.resolve(); return result.promise; } };
  const pending = draft.aimsSay('交流技术', 'chat'); await started.promise;
  const meta = await storage.get('meta'); meta.deleted = true; await storage.put('meta', meta);
  result.resolve({ ok: true, text: '{"ops":[]}' });
  assert.equal((await pending).error, 'not_found');
  assert.equal(await storage.get('aims'), undefined);
  delete meta.deleted; meta.build = { state: 'running' }; await storage.put('meta', meta);
  assert.equal((await draft.aimsSet([{ t: '新内容' }])).error, 'draft_frozen');
});

test('duplicate review returns busy while one build starts, preserving its operation identity', async () => {
  const { draft, storage } = await fixture();
  const started = deferred(), finish = deferred(); let builds = 0;
  draft.imBuild = async () => {
    builds++; started.resolve(); await finish.promise;
    const meta = await storage.get('meta'); meta.build = { state: 'running', handle: 'tester', id: 'preserved-build-id' }; await storage.put('meta', meta);
    return { ok: true, handle: 'tester' };
  };
  const pending = draft.review({ mode: 'intro', name: 'Tester' }); await started.promise;
  assert.equal((await draft.review({ mode: 'like', name: 'Other' })).error, 'draft_busy');
  finish.resolve();
  assert.equal((await pending).ok, true);
  assert.equal(builds, 1);
  assert.equal((await storage.get('meta')).build.id, 'preserved-build-id');
  assert.ok((await storage.get('meta')).reviewed);
});

test('hung aims model releases the lock at the deadline and a late reply never writes', async () => {
  const { draft, env, storage } = await fixture();
  const result = deferred();
  env.BIO_LLM = { chat: () => result.promise };
  const originalTimer = context.setTimeout;
  context.setTimeout = (fn, ms) => originalTimer(fn, ms === 12000 ? 1 : ms);
  try {
    assert.equal((await draft.aimsSay('旧请求', 'chat')).error, 'model_timeout');
    assert.equal(draft._aimTask, null);
    // the lock is released: the review answers for itself instead of draft_busy (the tone defaults to intro since 11-01)
    assert.notEqual((await draft.review({})).error, 'draft_busy');
    await draft.aimsSet([{ t: '超时后手动保存的目标', k: 'intent' }]);
    result.resolve({ ok: true, text: '{"ops":[{"op":"add","k":"interest","t":"旧请求","q":"旧请求"}]}' });
    await new Promise(resolve => originalTimer(resolve, 0));
    assert.equal((await storage.get('aims')).length, 1);
    assert.equal((await storage.get('aims'))[0].t, '超时后手动保存的目标');
  } finally { context.setTimeout = originalTimer; }
});

test('hung introduction returns a retryable timeout and a late answer never populates cache', async () => {
  const { draft, env, storage } = await fixture();
  await draft.aimsSet([{ t: '测试介绍', k: 'intent' }]);
  const result = deferred(); env.BIO_LLM = { chat: () => result.promise };
  const originalTimer = context.setTimeout;
  context.setTimeout = (fn, ms) => originalTimer(fn, ms === 12000 ? 1 : ms);
  try {
    assert.equal((await draft.intro()).error, 'model_timeout');
    result.resolve({ ok: true, text: '迟到的介绍' });
    await new Promise(resolve => originalTimer(resolve, 0));
    assert.equal(await storage.get('intro'), undefined);
  } finally { context.setTimeout = originalTimer; }
});

test('opening another review preserves the prior page token while tokens cannot authorize draft operations', async () => {
  const { draft } = await fixture();
  const first = await draft.reviewToken(), second = await draft.reviewToken();
  assert.equal(await draft.check(await identity.tokenDigest(first.token), true), true);
  assert.equal(await draft.check(await identity.tokenDigest(second.token), true), true);
  assert.equal(await draft.check(await identity.tokenDigest(first.token), false), false);
  assert.equal(await draft.check('original-hash', false), true);
});

test('completed Web drafts can update goals while their former confirmation code remains valid', async () => {
  for (const state of ['done', 'warnings']) {
    const { draft, storage, env } = await fixture();
    const meta = await storage.get('meta');
    meta.confirm = { until: new Date(Date.now() + 60000).toISOString(), ready: true };
    meta.status = 'built'; meta.handle = 'tester';
    meta.build = { state, handle: 'tester', steps: { ingest: 'done', member: 'done', owner: 'done' } };
    await storage.put('meta', meta);
    assert.equal((await draft.aimsSet([{ k: 'intent', t: '完成后保存的目标' }])).error, undefined);
    env.BIO_LLM = { chat: async () => ({ ok: true, text: '{"ops":[{"op":"add","k":"interest","t":"骑行","q":"骑行"}]}' }) };
    assert.equal((await draft.aimsSay('骑行', 'web')).error, undefined);
    assert.equal((await storage.get('aims')).length, 2);
    assert.equal((await storage.get('meta')).confirm.until, meta.confirm.until, 'completion does not clear or rewrite confirmation metadata');
    // a live bot gets the changed list as its source (11-02: it kept the build-time passage), a few seconds later
    const due = await storage.get('aimsDue');
    assert.ok(due && storage.alarm && storage.alarm <= due.at, 'the push is scheduled');
    const sent = [];
    env.RELAY = { fetch: async (req) => { sent.push({ url: req.url, body: await req.json() }); return new Response('{"ok":true}'); } };
    await draft.pushAims();
    assert.equal(sent.length, 0, 'not before it is due');
    await storage.put('aimsDue', { ...due, at: Date.now() - 1 });
    await draft.pushAims();
    assert.equal(sent.length, 1);
    assert.match(sent[0].url, /\/admin\/sources\/tester\/replace$/);
    assert.equal(sent[0].body.source.label, '这次想达成和兴趣（本人在聊天里说的）');
    assert.match(sent[0].body.source.text, /完成后保存的目标/);
    assert.match(sent[0].body.source.text, /骑行/);
    assert.equal(await storage.get('aimsDue'), undefined);
    assert.equal(await storage.get('aimsPushed'), sent[0].body.source.text);
  }
});

test('pending confirmation and incomplete or failed builds continue to freeze goal changes', async () => {
  for (const build of [null, { state: 'running' }, { state: 'failed' }, { state: 'warnings', steps: { ingest: 'done', member: 'done', owner: 'failed' } }]) {
    const { draft, storage, env } = await fixture();
    const meta = await storage.get('meta');
    meta.confirm = { until: new Date(Date.now() + 60000).toISOString() };
    meta.status = 'built'; if (build) meta.build = build;
    await storage.put('meta', meta);
    env.BIO_LLM = { chat: async () => { throw new Error('frozen drafts must not invoke a model'); } };
    assert.equal((await draft.aimsSet([{ t: '不应写入' }])).error, 'draft_frozen');
    assert.equal((await draft.aimsSay('不应写入', 'web')).error, 'draft_frozen');
    assert.equal(await storage.get('aims'), undefined);
  }
});

test('confirming while material is still being read is kept, jumps the reader queue, and builds once read (11-03)', async () => {
  const { draft, storage, env, kv } = await fixture();
  let prio = 0, builds = 0;
  env.DRAFT = { idFromName: () => 'reader', get: () => ({ prioritize: async () => { prio++; return { n: 1 }; } }) };
  await storage.put('items', [{ iid: 'a', kind: 'link', url: 'https://x.test/a', status: 'reading', version: 1 }, { iid: 'b', kind: 'link', url: 'https://x.test/b', status: 'done', version: 1 }]);
  draft.imBuild = async (o) => {
    builds++;
    const meta = await storage.get('meta'); meta.build = { state: 'running', handle: o.handle || 'tester', contact: o.contact }; await storage.put('meta', meta);
    return { ok: true, handle: meta.build.handle };
  };
  const r = await draft.review({ name: 'Tester', handle: 'tester-x' });
  assert.equal(r.ok, true); assert.equal(r.reading, 1); assert.equal(builds, 0); assert.equal(prio, 1);
  const meta = await storage.get('meta');
  assert.ok(meta.reviewed); assert.ok(meta.buildWanted); assert.equal(meta.buildWanted.handle, 'tester-x');
  assert.equal(JSON.parse(kv.get('review:web-tester123')).reading, 1);
  await draft.buildWhenRead(); assert.equal(builds, 0);
  const items = await storage.get('items'); items[0].status = 'done'; await storage.put('items', items);
  await draft.buildWhenRead();
  assert.equal(builds, 1);
  const after = await storage.get('meta');
  assert.equal(after.buildWanted, undefined); assert.equal(after.build.handle, 'tester-x');
  assert.equal(JSON.parse(kv.get('review:web-tester123')).reading, undefined);
});

test('a quiet wait that can no longer notify is dropped and never re-arms the alarm every 25 ms (11-09 alarm loop)', async () => {
  const { draft, storage } = await fixture();
  const meta = await storage.get('meta'); meta.build = { state: 'done', handle: 'tester', steps: {} }; await storage.put('meta', meta);
  await storage.put('items', [{ iid: '1', kind: 'text', status: 'done', textKey: 'one' }]);
  await storage.put('imQuiet', { sig: '1:1', due: Date.now() - 60000 });
  storage.alarm = null; await draft.schedule();
  assert.ok(storage.alarm >= Date.now() + 4000, 'a past due wait is retried in seconds, not milliseconds');
  await draft.imReadyNotice();
  assert.equal(await storage.get('imQuiet'), undefined, 'a built draft drops the wait');
});
