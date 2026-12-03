import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { relayWithOwners } from './support/relay-owner.mjs';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { sayAims, aimsText, MAX_AIMS, reviewPrefs } from '../aims.js';
import { draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState } from '../identity-proof.js';
import { webcrypto } from 'node:crypto';
import { handleBase } from '../handle-base.js';

// BYO agents (11-03): an agent creates and sets up only; one bot per chat account in an event; one agent on one device
// makes 3 drafts a day and builds at most 3 bots; after the build it may still add material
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
  async put(key, value) { this.records.set(key, String(value)); }
  async get(key) { const body = this.records.get(key); return body === undefined ? null : { text: async () => body }; }
  async delete() {}
}
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity,
  handleBase, sayAims, aimsText, MAX_AIMS, reviewPrefs, draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
  profileOf: () => null, feishuToken: () => null, SITES: {}, strFromU8: bytes => new TextDecoder().decode(bytes),
});
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { Draft, worker, agentDevice } = loadJoinWorker(context, '{ Draft, worker, agentDevice }');

// every draft object by its name, as Cloudflare would keep them
function network() {
  const objects = new Map(), kv = new Map(), sources = [];
  const RL = { get: async (key, type) => { const v = kv.get(key); return type === 'json' && typeof v === 'string' ? JSON.parse(v) : clone(v); }, put: async (key, value) => kv.set(key, value), delete: async key => kv.delete(key) };
  const env = {
    FILES: new Files(), RL, CONFIRM_LIVE: '1', OPS_KEY: 'k', STEP_WAIT_MS: 0,
    RELAY: { fetch: async request => { const u = new URL(request.url); if (/^\/admin\/sources\//.test(u.pathname)) { const b = await request.json(); sources.push(b); if (b.sources) return Response.json({ added: b.sources.length, chunks: 1 }); } return Response.json({ items: [], chunks: 1 }); } },
    DRAFT: { idFromName: x => x, get: name => { if (!objects.has(name)) objects.set(name, new Draft({ storage: new MemoryStorage() }, env)); return objects.get(name); } },
  };
  env.RELAY = relayWithOwners(env.RELAY.fetch);
  return { env, objects, sources };
}
async function readyDraft(env, id, meta = {}) {
  const d = env.DRAFT.get(id);
  await d.init({ id, name: 'Tester', lang: 'en', node: 'aie', ...meta }, 'hash');
  await d.addText('Material for a real bot'); await d.alarm();
  return d;
}
const ids = n => n.toString(16).padStart(16, '0');

test('one personal bot per chat account: a second draft claimed by the same contact is refused with the first handle', async () => {
  const { env } = network();
  const a = await readyDraft(env, ids(1)), b = await readyDraft(env, ids(2)), c = await readyDraft(env, ids(3), { node: 'other-event' });
  assert.equal((await a.startBuild({ handle: 'first-one', contact: '+8613800000000', channel: 'im', by: 'code' })).ok, true);
  const second = await b.startBuild({ handle: 'second-one', contact: '+8613800000000', channel: 'im', by: 'code' });
  assert.equal(second.error, 'contact_has_bot'); assert.equal(second.handle, 'first-one');
  assert.equal((await b.state()).meta.build, undefined);
  // Legacy node values do not reset the contact limit.
  assert.equal((await c.startBuild({ handle: 'third-one', contact: '+8613800000000', channel: 'im', by: 'code' })).error, 'contact_has_bot');
  assert.equal((await b.startBuild({ handle: 'second-one', contact: '+8613800000000', by: 'operator' })).ok, true);
});

test('one agent on one device builds at most 3 bots', async () => {
  const { env } = network();
  for (const n of [1, 2, 3]) assert.equal((await (await readyDraft(env, ids(n), { device: 'dev1' })).startBuild({ handle: `dev-${n}`, contact: `+861380000000${n}`, by: 'code' })).ok, true);
  const fourth = await readyDraft(env, ids(4), { device: 'dev1' });
  assert.equal((await fourth.startBuild({ handle: 'dev-4', contact: '+8613800000004', by: 'code' })).error, 'device_full');
  // building the same draft again is not a new bot
  assert.equal((await env.DRAFT.get(ids(1)).startBuild({ handle: 'dev-1', contact: '+8613800000001', by: 'code' })).already, true);
  const other = await readyDraft(env, ids(5), { device: 'dev2' });
  assert.equal((await other.startBuild({ handle: 'dev-5', contact: '+8613800000005', by: 'code' })).ok, true);
});

test('the device behind a request: this page by its Origin, an agent by its own id and software', async () => {
  const u = new URL('https://lab.and.bot/join/api/draft');
  const req = headers => new Request(u.href, { method: 'POST', headers });
  assert.equal(await agentDevice(req({ origin: 'https://lab.and.bot' }), u), null);
  assert.equal((await agentDevice(req({}), u)).error, 'need_device');
  assert.equal((await agentDevice(req({ origin: 'https://evil.example', 'x-agent-device': 'short' }), u)).error, 'need_device');
  const a = await agentDevice(req({ 'x-agent-device': 'a'.repeat(32), 'x-agent-client': 'claude-code/2.1' }), u);
  const b = await agentDevice(req({ 'x-agent-device': 'a'.repeat(32), 'x-agent-client': 'codex/0.9' }), u);
  assert.equal(a.client, 'claude-code'); assert.notEqual(a.bucket, b.bucket);
  assert.equal((await agentDevice(req({ 'x-agent-device': 'a'.repeat(32), 'x-agent-client': 'claude-code/3.0' }), u)).bucket, a.bucket);
});

test('an agent makes 3 drafts a day from one device; a retried request is not counted twice; the page is not asked', async () => {
  const { env } = network();
  const make = (name, headers = {}) => worker.fetch(new Request('https://lab.and.bot/join/api/draft', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4', ...headers }, body: JSON.stringify({ name, lang: 'en' }) }), env);
  const dev = { 'x-agent-device': 'd'.repeat(24), 'x-agent-client': 'claude-code/2' };
  assert.equal((await make('A')).status, 400);
  for (const name of ['A', 'A', 'B', 'C']) assert.equal((await make(name, dev)).status, 200);
  const over = await make('D', dev);
  assert.equal(over.status, 429); assert.equal((await over.json()).error, 'device_too_many');
  assert.equal((await make('D', { origin: 'https://lab.and.bot' })).status, 200);
  const made = await (await make('E', { ...dev, 'x-agent-device': 'e'.repeat(24) })).json();
  assert.equal((await env.DRAFT.get(made.id).state()).meta.client, 'claude-code');
});

test('agent keys are gone; a live bot still takes text, links and files from the draft token', async () => {
  const { env, sources } = network();
  const d = await readyDraft(env, ids(9));
  await d.ctx.storage.put('tok', await (async () => [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('tok')))].map(x => x.toString(16).padStart(2, '0')).join(''))());
  const call = (method, rest, body) => worker.fetch(new Request(`https://lab.and.bot/join/api/draft/${ids(9)}${rest}`, { method, headers: { 'x-join-token': 'tok', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env);
  assert.equal((await call('POST', '/agent-key')).status, 410);
  assert.equal((await (await call('POST', '/late', { text: 'new paper' })).json()).error, 'not_live');
  await d.startBuild({ handle: 'late-one', contact: '+8613800000009', by: 'code' });
  const meta = (await d.state()).meta; meta.build.state = 'done'; await d.ctx.storage.put('meta', meta);
  const r = await (await call('POST', '/late', { text: 'A new paper on agent evals', label: 'new paper' })).json();
  assert.equal(r.status, 'done');
  assert.equal(sources.at(-1).sources[0].text, 'A new paper on agent evals');
  assert.equal(((await d.ctx.storage.get('items')).find(x => x.iid === r.id)).text, undefined);
});
// 11-26, found in PR #69 by sakuralFA: text typed after the build has no url, so the relay dropped it while the draft
// marked it done. It now goes under its own key "<draft>:<item>" and stays waiting until the relay has taken it,
// is tried again on the alarm, given up after a cap, and taken out only if the bot holds it.
async function liveDraft(n, relay) {
  const { env } = network();
  const d = await readyDraft(env, ids(n));
  await d.ctx.storage.put('tok', await (async () => [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('tok')))].map(x => x.toString(16).padStart(2, '0')).join(''))());
  await d.startBuild({ handle: `late-${n}`, contact: `+86138000000${n}`, by: 'code' });
  const meta = (await d.state()).meta; meta.build.state = 'done'; await d.ctx.storage.put('meta', meta);
  const calls = [];
  env.RELAY.fetch = async (request) => { const u = new URL(request.url), body = await request.json(); calls.push([u.pathname, body]); return relay(u.pathname, body, calls); };
  const call = (method, rest, body) => worker.fetch(new Request(`https://lab.and.bot/join/api/draft/${ids(n)}${rest}`, { method, headers: { 'x-join-token': 'tok', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env);
  const item = async (iid) => (await d.ctx.storage.get('items')).find((x) => x.iid === iid);
  const due = async (iid) => { const items = await d.ctx.storage.get('items'); items.find((x) => x.iid === iid).sourceSync.at = 0; await d.ctx.storage.put('items', items); };
  return { d, calls, call, item, due };
}
test('late text goes to the bot under its own key and stays waiting until the relay takes it', async () => {
  let down = true;
  const { d, calls, call, item, due } = await liveDraft(21, () => down ? Response.json({ error: 'relay down' }, { status: 503 }) : Response.json({ added: 1, chunks: 1 }));
  const r = await (await call('POST', '/late', { text: 'Notes typed after the build', label: 'notes' })).json();
  assert.equal(r.status, 'waiting');
  const sent = calls.at(-1)[1].sources[0];
  assert.equal(sent.source_key, `${ids(21)}:${r.id}`); assert.equal(sent.url, ''); assert.equal(sent.text, 'Notes typed after the build');
  assert.equal((await item(r.id)).sourceSync.tries, 1);
  assert.ok(d.ctx.storage.alarm, 'the retry is on the alarm');
  down = false; await due(r.id); await d.alarm();
  const done = await item(r.id);
  assert.equal(done.status, 'done'); assert.equal(done.sourceSync, undefined);
  assert.deepEqual(calls.filter(([p]) => /^\/admin\/sources\//.test(p)).map(([, b]) => b.sources[0].source_key), [sent.source_key, sent.source_key]);
});
test('a late item the relay already holds counts as delivered; one it never takes stops after the cap', async () => {
  const held = await liveDraft(22, () => Response.json({ added: 0, chunks: 0, matched: 1 }));
  assert.equal((await (await held.call('POST', '/late', { text: 'Held already' })).json()).status, 'done');
  const never = await liveDraft(23, () => Response.json({ error: 'relay down' }, { status: 503 }));
  const r = await (await never.call('POST', '/late', { text: 'Never taken' })).json();
  for (let i = 0; i < 20 && (await never.item(r.id)).sourceSync; i++) { await never.due(r.id); await never.d.pushLateSources(); }
  const it = await never.item(r.id);
  assert.equal(it.status, 'error'); assert.equal(it.sourceSync, undefined); assert.ok(it.note);
  assert.equal(never.calls.filter(([p]) => /^\/admin\/sources\/[^/]+$/.test(p)).length, 10);
});
test('taking out a late item still on its way removes it from the bot only if the bot holds it', async () => {
  const { calls, call, item } = await liveDraft(24, (path) => path.endsWith('/replace') ? Response.json({ skipped: true }) : Response.json({ error: 'relay down' }, { status: 503 }));
  const r = await (await call('POST', '/late', { text: 'Second thoughts' })).json();
  assert.equal(r.status, 'waiting');
  assert.equal((await (await call('DELETE', `/doc/${r.id}`)).json()).ok, true);
  const [path, body] = calls.at(-1);
  assert.match(path, /\/replace$/); assert.equal(body.source.only_if_present, true); assert.equal(body.source.source_key, `${ids(24)}:${r.id}`);
  const it = await item(r.id);
  assert.ok(it.removed); assert.equal(it.sourceSync, undefined);
});
