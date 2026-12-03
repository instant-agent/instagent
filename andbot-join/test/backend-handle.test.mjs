import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { loadJoinWorker } from './support/worker-vm.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import { sayAims, aimsText, MAX_AIMS } from '../aims.js';
import { handleBase } from '../handle-base.js';
import * as identity from '../identity-proof.js';

// the handle is the person's own (11-05, the user, after a speaker went live as a handle he never picked and wrote
// "我想改handle"): it can be set in the chat before the build (im/handle -> setHandleWish), a confirm said in the chat
// with none chosen asks for one instead of making one up, and nothing is guessed from an empty name.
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
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity, ...identity, sayAims, aimsText, MAX_AIMS, handleBase, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, profileOf: () => null, SITES: {}, strFromU8: bytes => new TextDecoder().decode(bytes) });
const state = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
context.ReliableDraft = vm.runInContext(`(() => { ${state.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const Draft = loadJoinWorker(context, 'Draft');

const plain = (o) => JSON.parse(JSON.stringify(o));
async function fixture(name = 'Mingke Luo', dir = []) {
  const storage = new Storage(), kv = new Map([['dir', dir]]), asked = [];
  const env = { RELAY: { fetch: async req => Response.json({ exists: dir.some(x => x.handle === new URL(req.url).pathname.split('/')[3]) }) }, RL: { put: async (k, v) => kv.set(k, v), get: async k => kv.get(k) }, BIO_LLM: { chat: async (b) => { asked.push(b); return { ok: true, text: 'tester' }; } } };
  const draft = new Draft({ storage }, env);
  await draft.init({ id: '0123456789abcdef', name, lang: 'zh', contact: 'web-lf6e296104ea269' }, 'original-hash');
  return { draft, storage, kv, asked };
}

test('a handle said in the chat is checked and kept for the build', async () => {
  const { draft, storage } = await fixture('Mingke Luo', [{ handle: 'taken-one' }]);
  assert.equal((await draft.setHandleWish('Mingke Luo')).error, 'bad_handle');
  assert.equal((await draft.setHandleWish('ab')).error, 'bad_handle');
  assert.equal((await draft.setHandleWish('test')).error, 'bad_handle', 'reserved');
  assert.equal((await draft.setHandleWish('taken-one')).error, 'handle_taken');
  const r = await draft.setHandleWish('@Mingke.and.bot');
  assert.deepEqual({ ok: r.ok, handle: r.handle }, { ok: true, handle: 'mingke' });
  assert.equal((await storage.get('meta')).handleWish, 'mingke');
  // changed again before the build, and the same one twice is fine
  assert.equal((await draft.setHandleWish('mingkeluo')).handle, 'mingkeluo');
  assert.equal((await draft.setHandleWish('mingkeluo')).ok, true);
  assert.equal((await storage.get('meta')).handleWish, 'mingkeluo');
});

test('a confirm already waiting on reading takes the new handle', async () => {
  const { draft, storage } = await fixture();
  const meta = await storage.get('meta'); meta.buildWanted = { at: 1, handle: 'old-one' }; await storage.put('meta', meta);
  await draft.setHandleWish('new-one');
  assert.equal((await storage.get('meta')).buildWanted.handle, 'new-one');
});

test('a bot being built or already built keeps its handle', async () => {
  const { draft, storage } = await fixture();
  const meta = await storage.get('meta');
  await storage.put('meta', { ...meta, build: { handle: 'tester', state: 'done' } });
  assert.deepEqual(plain(await draft.setHandleWish('mingke')), { error: 'live', handle: 'tester' });
  await storage.put('meta', { ...meta, build: { handle: 'tester', state: 'running' } });
  assert.deepEqual(plain(await draft.setHandleWish('mingke')), { error: 'building', handle: 'tester' });
  await storage.put('meta', { ...meta, role: { role: 'speaker', handle: 'prepared-bot' } });
  assert.equal((await draft.setHandleWish('mingke')).ok, true);
  // a failed build is picked again
  await storage.put('meta', { ...meta, build: { handle: 'tester', state: 'failed' } });
  assert.equal((await draft.setHandleWish('mingke')).ok, true);
});

test('a confirm in the chat with no handle chosen asks, with one made from their name', async () => {
  const { draft, storage } = await fixture('Mingke Luo');
  let called = null; draft.review = async (b) => { called = b; return { ok: true }; };
  const r = await draft.chatConfirm();
  assert.equal(r.error, 'need_handle');
  assert.equal(r.suggested, 'mingkeluo');
  assert.equal(called, null, 'nothing is built with a handle they never saw');
  await draft.setHandleWish('mingke');
  assert.equal((await draft.chatConfirm()).ok, true);
  assert.equal(called.handle, 'mingke');
  // A retired speaker claim cannot select a handle on this person's behalf.
  const meta = await storage.get('meta'); delete meta.handleWish; meta.role = { role: 'speaker', handle: 'prepared-bot' }; await storage.put('meta', meta);
  called = null;
  assert.equal((await draft.chatConfirm()).error, 'need_handle');
  assert.equal(called, null);
});

test('no name, no guessed handle: the model is not asked and nothing is suggested', async () => {
  const { draft, asked } = await fixture('');
  draft.review = async () => ({ ok: true });
  const r = await draft.chatConfirm();
  assert.equal(r.error, 'need_handle');
  assert.equal(r.suggested, undefined);
  assert.equal(asked.length, 0);
});

test('the build takes the handle they chose in the chat', async () => {
  const { draft, storage } = await fixture();
  await draft.setHandleWish('mingke');
  let started = null;
  draft.state = async () => ({ allowedActions: { confirm: true }, activity: {} });
  draft.chooseName = async () => ({ ok: true });
  draft.startBuild = async (o) => { started = o; return { ok: true, handle: o.handle }; };
  const meta = await storage.get('meta');
  await draft.imBuild({ contact: meta.contact });
  assert.equal(started.handle, 'mingke');
});

test('the endpoint and the review page read the same wish', async () => {
  const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
  assert.match(source, /p === "\/join\/api\/im\/handle" && req\.method === "POST"/);
  assert.match(source, /const r = await stub\.setHandleWish\(handle\);/);
  // a live bot is shown by the name it goes by now (the relay's handles.js), else as before
  assert.match(source, /handle: \(meta\.build\?\.handle && await shownOf\(this\.env, meta\.build\.handle\)\) \|\| meta\.handleWish \|\| ""/);
  assert.match(source, /if \(wish\) fresh\.handleWish = wish;/);
});
