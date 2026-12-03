import { agent as personAgent } from '../../tests/deployment/support/person-agent-harness.mjs';
import { personalTone } from '../../relink-relay/live/context/personal-tone.js';
import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { relayWithOwners } from './support/relay-owner.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import { sayAims, aimsText, MAX_AIMS, reviewPrefs } from '../aims.js';
import { draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState } from '../identity-proof.js';
import { handleBase } from '../handle-base.js';

// 11-26, the user: "现在neu rip 的mode还是不完整啊，aie的时候mode选项没放全吧": neu.rip's /context Mode goes through the
// relay's POST /self to im/prefs, which changes the draft (built from, or adopted) so its syncPrefs keeps it in prefs:<h>
const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
const clone = value => value === undefined ? undefined : structuredClone(value);
class MemoryStorage {
  records = new Map(); alarm = null; tail = Promise.resolve();
  async get(key) { return Array.isArray(key) ? new Map(key.filter(k => this.records.has(k)).map(k => [k, clone(this.records.get(k))])) : clone(this.records.get(key)); }
  async put(key, value) { if (typeof key === 'object') { for (const [k, v] of Object.entries(key)) this.records.set(k, clone(v)); } else this.records.set(key, clone(value)); }
  async delete(key) { if (Array.isArray(key)) { for (const item of key) this.records.delete(item); return key.length; } return this.records.delete(key); }
  async list({ prefix = '' } = {}) { return new Map([...this.records].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key, clone(value)])); }
  async setAlarm(time) { this.alarm = time; }
  async deleteAlarm() { this.alarm = null; }
  async getAlarm() { return this.alarm; }
  async transaction(fn) { const run = this.tail.then(() => fn(this)); this.tail = run.catch(() => {}); return run; }
}
class Files {
  records = new Map();
  async put(key, value) { this.records.set(key, value && typeof value.text === 'function' ? await value.text() : String(value)); }
  async get(key) { const body = this.records.get(key); return body === undefined ? null : { text: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer }; }
  async delete(key) { this.records.delete(key); }
}
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity,
  handleBase, sayAims, aimsText, MAX_AIMS, reviewPrefs, draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, URLSearchParams, Request, Response, Blob, FormData, File, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
  profileOf: () => null, feishuToken: () => null, SITES: {}, strFromU8: bytes => new TextDecoder().decode(bytes),
});
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { Draft, worker } = loadJoinWorker(context, '{ Draft, worker }');

const hash = async (s) => [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
const ids = n => n.toString(16).padStart(16, '0');
function network() {
  const objects = new Map(), kv = new Map();
  const RL = { get: async (key, type) => { const v = kv.get(key); return type === 'json' && typeof v === 'string' ? JSON.parse(v) : clone(v); }, put: async (key, value) => kv.set(key, value), delete: async key => kv.delete(key) };
  const env = {
    FILES: new Files(), RL, CONFIRM_LIVE: '1', OPS_KEY: 'k', STEP_WAIT_MS: 0, CLAIM_KEY: 'claim',
    RELAY: { fetch: async request => { const u = new URL(request.url); if (/^\/admin\/sources\/[^/]+$/.test(u.pathname)) { const b = await request.json(); return Response.json({ added: b.sources.length, chunks: 1 }); } return Response.json({ items: [], chunks: 1 }); } },
    DRAFT: { idFromName: x => x, get: name => { if (!objects.has(name)) objects.set(name, new Draft({ storage: new MemoryStorage() }, env)); return objects.get(name); } },
  };
  env.RELAY = relayWithOwners(env.RELAY.fetch);
  return { env, kv, objects };
}
async function liveBot(env, kv, n, handle) {
  const d = env.DRAFT.get(ids(n));
  await d.init({ id: ids(n), name: 'Tester', lang: 'en', node: 'aie-shanghai-2026' }, 'hash');
  await d.addText('Material for a real bot'); await d.alarm();
  await d.ctx.storage.put('tok', await hash('tok'));
  await d.startBuild({ handle, contact: `+86138000000${n}`, by: 'code' });
  const meta = (await d.state()).meta; meta.build.state = 'done'; await d.ctx.storage.put('meta', meta);
  kv.set(`onboarding:${handle}`, JSON.stringify({ draftId: ids(n), buildId: meta.build.id || null, started: meta.build.started }));
  return d;
}
const prefs = (env, body, key = 'claim') => worker.fetch(new Request('https://join/join/api/im/prefs', { method: 'POST', headers: { 'x-claim-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env).then(async (r) => [r.status, await r.json()]);

test('a live bot by handle: the draft changes, prefs:<h> follows from it, every other setting kept', async () => {
  const { env, kv } = network();
  const d = await liveBot(env, kv, 1, 'tester');
  await d.ctx.storage.put('prefs', { reach: 'active', notify: 'digest', when: ['hour'], mode: 'intro', contact: 'email', role: 'speaker' });
  const [st, r] = await prefs(env, { handle: 'tester', mode: 'like', when: [], hide_co: true });
  assert.equal(st, 200);
  assert.deepEqual(r.prefs, { mode: 'like', contact: 'email' });
  assert.deepEqual(await d.ctx.storage.get('prefs'), { mode: 'like', contact: 'email', toneChosen: true });
  const kvp = JSON.parse(kv.get('prefs:tester'));
  assert.equal(kvp.mode, 'like'); assert.equal(kvp.contact, 'email'); assert.ok(Array.isArray(kvp.aims) && 'lanes' in kvp, 'syncPrefs wrote the whole record');
  // a later syncPrefs (a confirm, an aims change) writes the same, from the draft
  await d.syncPrefs(await d.ctx.storage.get('meta'));
  assert.equal(JSON.parse(kv.get('prefs:tester')).mode, 'like');
});

test('existing 30-character Relay handles can save preferences and aims', async () => {
  const { env, kv } = network();
  const handle = 'a'.repeat(30);
  const id = (await hash('adopt:' + handle)).slice(0, 16);
  const draft = env.DRAFT.get(id);
  await draft.adopt({ id, handle, node: 'neurips-2026', name: 'Example', lang: 'en', aims: [] });
  assert.equal((await prefs(env, { handle, mode: 'like' }))[0], 200);
  assert.equal((await draft.ctx.storage.get('prefs')).mode, 'like');
  const response = await worker.fetch(new Request('https://join/join/api/im/aims', {
    method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json' },
    body: JSON.stringify({ handle, add: 'Meet researchers' }),
  }), env);
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(kv.get('prefs:' + handle)).aims[0].t, 'Meet researchers');
  assert.deepEqual(await prefs(env, { handle: handle + 'a', mode: 'like' }), [400, { error: 'bad_handle' }]);
});

test('an adopted neu.rip draft is found by handle; none is made for a handle without one', async () => {
  const { env, kv, objects } = network();
  const id = (await hash('adopt:prebuilt')).slice(0, 16);
  await env.DRAFT.get(id).adopt({ id, handle: 'prebuilt', node: 'neurips-2026', name: 'P', lang: 'en', aims: [] });
  const [st, r] = await prefs(env, { handle: 'prebuilt', mode: 'like' });
  assert.equal(st, 200);
  assert.deepEqual(r.prefs, { mode: 'like' });
  assert.equal(JSON.parse(kv.get('prefs:prebuilt')).mode, 'like');
  const made = () => [...objects.values()].filter((o) => o.ctx.storage.records.has('meta')).length, before = made();
  assert.deepEqual(await prefs(env, { handle: 'nobody', reach: 'quiet' }), [404, { error: 'no_draft' }]);
  assert.ok(!kv.has('prefs:nobody'));
  assert.equal(made(), before, 'no draft made');
});

test('invalid values are refused naming the field, nothing written; the chat can change the personal tone', async () => {
  const { env, kv } = network();
  const d = await liveBot(env, kv, 2, 'other');
  kv.set('imdraft:+8613800000002', ids(2));
  const was = await d.ctx.storage.get('prefs');
  for (const [field, v] of [['mode', 'x']]) {
    assert.deepEqual(await prefs(env, { handle: 'other', mode: 'like', [field]: v }), [400, { error: `bad_${field}`, field }]);
  }
  assert.deepEqual(await d.ctx.storage.get('prefs'), was);
  assert.equal((await prefs(env, { handle: 'other' }, 'nope'))[0], 403);
  const [st, r] = await prefs(env, { contact: '+8613800000002', mode: 'like' });
  assert.equal(st, 200); assert.equal(r.ok, true); assert.equal(r.prefs.mode, 'like'); assert.equal(r.handle, 'other');
});

test('a bare read by handle answers from the draft and writes nothing', async () => {
  const { env, kv } = network();
  const d = await liveBot(env, kv, 1, 'tester');
  await d.ctx.storage.put('prefs', { reach: 'quiet', notify: 'digest', when: ['hour'], mode: 'like', hide_co: true });
  kv.delete('prefs:tester');
  const [st, r] = await prefs(env, { handle: 'tester' });
  assert.equal(st, 200);
  assert.deepEqual(r.prefs, { mode: 'like' });
  assert.ok(!kv.has('prefs:tester'), 'a read does not rewrite prefs:<h>');
});

test('a saved voice is read from the rebuilt draft and used by the personal agent after restart', async (t) => {
  const { env, kv, objects } = network();
  const handle = 'example-voice';
  const draft = await liveBot(env, kv, 3, handle);
  const relay = { RL: env.RL, JOIN_CLAIM_KEY: 'claim', JOIN: { fetch: req => worker.fetch(req, env) } };
  kv.set('tone:' + handle, 'like');
  await draft.ctx.storage.put('prefs', { mode: 'intro' });
  assert.equal(await personalTone(relay, handle), 'like', 'the old explicit preference wins over an implicit draft default');

  const saved = await draft.review({ handle, mode: 'intro', name: 'Tester' }, null);
  assert.equal(saved.ok, true);
  objects.set(ids(3), new Draft({ storage: draft.ctx.storage }, env));
  const { a, kv: profile } = await personAgent(t, { env: relay });
  profile.put('profile', { handle, name: 'Tester', sourceIndex: [] });
  profile.put('style:v5', 'Fixture voice');
  profile.put('persona:v2', {});
  profile.put('digest:v2', { summary: 'Fixture.' });
  assert.equal((await a.selfPrompt()).tone, 'intro');

  assert.equal(await personalTone(relay, handle, 'like'), 'like');
  assert.equal((await a.selfPrompt()).tone, 'like', 'a change in settings refreshes the prior cached prompt');
  const unreachable = { ...relay, JOIN: { fetch: async () => Response.json({ error: 'unavailable' }, { status: 503 }) } };
  await assert.rejects(personalTone(unreachable, handle, 'intro'));
  assert.equal(kv.get('tone:' + handle), 'like', 'a failed lookup never writes around the draft');
});
