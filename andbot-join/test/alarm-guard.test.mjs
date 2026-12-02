import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { sayAims, aimsText, MAX_AIMS } from '../aims.js';
import * as identity from '../identity-proof.js';

const clone = value => value === undefined ? undefined : structuredClone(value);
class Storage {
  records = new Map(); tail = Promise.resolve();
  async get(key) { return clone(this.records.get(key)); }
  async put(key, value) { this.writes += typeof key === 'object' ? Object.keys(key).length : 1; if (typeof key === 'object') for (const [k, v] of Object.entries(key)) this.records.set(k, clone(v)); else this.records.set(key, clone(value)); }
  async delete(key) { return this.records.delete(key); }
  async list({ prefix = '' } = {}) { return new Map([...this.records].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, clone(v)])); }
  writes = 0; alarms = 0;
  async setAlarm(at) { this.alarm = at; this.alarms++; }
  async getAlarm() { return this.alarm ?? null; }
  async deleteAlarm() { this.alarm = null; }
  async transaction(fn) { const task = this.tail.then(() => fn(this)); this.tail = task.catch(() => {}); return task; }
}
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity, ...identity, sayAims, aimsText, MAX_AIMS, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, profileOf: () => null, SITES: {}, strFromU8: bytes => new TextDecoder().decode(bytes) });
const state = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
context.ReliableDraft = vm.runInContext(`(() => { ${state.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const Draft = loadJoinWorker(context, 'Draft');
async function fixture() {
  const storage = new Storage(), kv = new Map();
  const env = { RL: { put: async (k, v) => kv.set(k, v), get: async k => kv.get(k) }, FILES: { get: async () => ({ text: async () => 'Real source material' }) } };
  const draft = new Draft({ storage }, env);
  await draft.init({ id: '0123456789abcdef', name: 'Tester', lang: 'zh', contact: 'web-tester123' }, 'original-hash');
  return { draft, storage, env, kv };
}

// 11-15: 385M Durable Object rows written in a month (~$386), ~4 rows per alarm while drafts looped. An alarm with nothing
// to do writes nothing, an unchanged alarm time is not set again, and a draft firing more than 60 alarms a minute backs off.
test('an idle alarm writes no rows and does not set the same alarm again', async () => {
  const { draft, storage } = await fixture();
  await draft.alarm();
  storage.writes = 0; storage.alarms = 0;
  await draft.alarm(); await draft.alarm();
  assert.equal(storage.writes, 0);
  assert.equal(storage.alarms, 0);
});

test('a queued item still gets claimed and written on its alarm', async () => {
  const { draft, storage } = await fixture();
  const items = [{ iid: '1', kind: 'text', status: 'queued', version: 1, sourceKey: 's' }];
  await storage.put('items', items);
  draft.read = async () => ({ text: 'hello there' });
  draft.env.FILES.put = async () => {}; draft.env.FILES.delete = async () => {};
  storage.writes = 0;
  await draft.alarm();
  assert.ok(storage.writes > 0);
  assert.notEqual((await storage.get('items'))[0].status, 'queued');
});

test('a draft looping on its alarm backs off: 5 s, then doubling per trip, at most 10 minutes', async () => {
  const { draft, storage } = await fixture();
  const t0 = Date.now();
  for (let i = 0; i < 61; i++) draft.loopCheck(t0 + i);
  assert.ok(draft.loopFloor >= t0 + 60 + 5e3);
  await draft.armAt(Date.now() + 25);
  assert.ok(storage.alarm >= t0 + 5e3);
  for (let i = 0; i < 61; i++) draft.loopCheck(t0 + 61e3 + i);
  assert.equal(draft.loopTrips, 2);
  assert.ok(draft.loopFloor >= t0 + 61e3 + 10e3);
  draft.loopCheck(t0 + 61e3 + 31 * 60e3);
  assert.equal(draft.loopFloor, 0);
});

test('ordinary alarms (under 60 a minute) are never held back', async () => {
  const { draft } = await fixture();
  const t0 = Date.now();
  for (let i = 0; i < 40; i++) draft.loopCheck(t0 + i * 1000);
  assert.equal(draft.loopFloor, 0);
});
