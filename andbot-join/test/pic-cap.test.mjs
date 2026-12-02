import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { PER_PERSON, okMime } from '../vision.js';
import { profileOf, SITES, SHORT } from '../sites.js';

// ported from PR #5 by QiShaoXuan: the picture allowance (PER_PERSON) holds for screenshots too, and the check and the
// count are one storage transaction, so parallel uploads or site reads cannot pass it
const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
const clone = value => value === undefined ? undefined : structuredClone(value);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
class MemoryStorage {
  records = new Map(); tail = Promise.resolve();
  // every read yields first, as a real storage call would, so an unguarded check-then-put can interleave
  async get(key) { await tick(); return clone(this.records.get(key)); }
  async put(key, value) { await tick(); this.records.set(key, clone(value)); }
  async delete(key) { return this.records.delete(key); }
  async list() { return new Map(); }
  async setAlarm() {} async deleteAlarm() {} async getAlarm() { return null; }
  async transaction(fn) { const run = this.tail.then(() => fn(this)); this.tail = run.catch(() => {}); return run; }
}
const described = [];
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), PER_PERSON, okMime, profileOf, SITES, SHORT, describe: async (env, { ctx }) => { described.push(ctx.doc); await tick(); return { what: 'a picture', text: '', keep: true }; },
  crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout, btoa, atob,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
});
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { Draft } = loadJoinWorker(context, '{ Draft }');

function draftWith(used, files = {}) {
  const storage = new MemoryStorage();
  storage.records.set('pics', used);
  const FILES = { get: async key => files[key] ? { arrayBuffer: async () => files[key].slice().buffer } : null };
  return { draft: new Draft({ storage }, { FILES }), storage };
}

test('picTake: parallel takes never grant past PER_PERSON, and picBack returns unused slots', async () => {
  const { draft, storage } = draftWith(PER_PERSON - 3);
  const got = await Promise.all(Array.from({ length: 10 }, () => draft.picTake(1)));
  assert.equal(got.reduce((a, b) => a + b, 0), 3);
  assert.equal(storage.records.get('pics'), PER_PERSON);
  assert.equal(await draft.picTake(20), 0);
  assert.equal(await draft.picBack(5), 5);
  assert.equal(await draft.picTake(20), 5);
  assert.equal(await draft.picBack(PER_PERSON * 2), PER_PERSON);
  assert.equal(storage.records.get('pics'), 0);
});

test('a screenshot counts toward the allowance: shot=1 from the uploader no longer bypasses it', async () => {
  const img = new Uint8Array(20 * 1024);
  const { draft, storage } = draftWith(PER_PERSON, { 'k/shot.png': img });
  const r = await draft.read({ kind: 'file', path: 'shot.png', key: 'k/shot.png', shot: true });
  assert.ok(r.skip && r.skip.includes(String(PER_PERSON)), JSON.stringify(r));
  assert.equal(storage.records.get('pics'), PER_PERSON);
});

test('parallel picture uploads one slot short of the limit: exactly one is looked at', async () => {
  described.length = 0;
  const files = {}; for (let i = 0; i < 6; i++) files[`k/${i}.png`] = new Uint8Array(20 * 1024);
  const { draft, storage } = draftWith(PER_PERSON - 1, files);
  const out = await Promise.all(Object.keys(files).map((key, i) => draft.read({ kind: 'file', path: `${i}.png`, key, shot: i % 2 === 0 })));
  assert.equal(out.filter(r => r.text).length, 1, JSON.stringify(out));
  assert.equal(out.filter(r => r.skip).length, 5);
  assert.equal(described.length, 1);
  assert.equal(storage.records.get('pics'), PER_PERSON);
});
