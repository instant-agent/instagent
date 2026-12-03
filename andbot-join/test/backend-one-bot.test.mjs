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

// 11-30 (NeurIPS phone test, B1/B2): one chat contact owned the prepared @presetbot by the identity registry (claimed
// from its link) and still had an older draft under imdraft:<contact>. Its review page built a second bot, "my page"
// opened the older draft, and what they said in the chat was written into it. Handles and contacts are made up.
const C = 'web-fixture0b1a';
function network({ owners = [[C, 'presetbot']], said = [] } = {}) {
  const objects = new Map(), kv = new Map(), asked = [];
  const RL = { get: async (key, type) => { const v = kv.get(key); return type === 'json' && typeof v === 'string' ? JSON.parse(v) : clone(v); }, put: async (key, value) => kv.set(key, value), delete: async key => kv.delete(key) };
  const env = {
    FILES: new Files(), RL, CONFIRM_LIVE: '1', OPS_KEY: 'k', STEP_WAIT_MS: 0, CLAIM_KEY: 'claim',
    REVIEW_URL: 'https://join.example/review',
    // the aims model (sayAims) answers with what `said` holds; the taste model (tasteFromDocs) is only counted
    BIO_LLM: { chat: async (b) => { asked.push(String(b.messages?.[0]?.content || '').slice(0, 60)); return { ok: true, text: JSON.stringify({ ops: said.map(([t, q]) => ({ op: 'add', k: 'intent', t, q })) }) }; } },
    RELAY: relayWithOwners(async request => { const u = new URL(request.url); if (/^\/admin\/sources\/[^/]+$/.test(u.pathname)) { const b = await request.json(); return Response.json({ added: b.sources.length, chunks: 1 }); } return Response.json({ items: [], chunks: 1 }); }, new Map(owners)),
    DRAFT: { idFromName: x => x, get: name => { if (!objects.has(name)) objects.set(name, new Draft({ storage: new MemoryStorage() }, env)); return objects.get(name); } },
  };
  return { env, kv, objects, asked };
}
// their older draft, read and ready to confirm, found by imdraft:<contact>
async function oldDraft(env, kv, meta = {}) {
  const d = env.DRAFT.get(ids(1));
  await d.init({ id: ids(1), name: 'Fixture Person', lang: 'zh', node: 'neurips-2026', contact: C, channel: 'web', ...meta }, 'hash');
  await d.addText('做多模态 agent 的工程师，在一家创业公司。'); await d.alarm();
  kv.set(`imdraft:${C}`, ids(1));
  return d;
}
// the prepared bot's own draft, as neu.rip's settings adopt it (adopt:<handle>)
async function botDraft(env, handle = 'presetbot') {
  const id = (await hash('adopt:' + handle)).slice(0, 16), d = env.DRAFT.get(id);
  await d.adopt({ id, handle, node: 'neurips-2026', name: 'Fixture Person', lang: 'zh', aims: [] });
  return { id, d };
}
const post = (env, path, body) => worker.fetch(new Request('https://join/join/api/' + path, { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json' }, body: JSON.stringify(body) }), env).then(async r => [r.status, await r.json()]);

test('personal draft builds without a directory, binds the owner and leaves event jobs untouched', async () => {
  const { env, kv } = network({ owners: [] });
  env.INTERCONTEXT_NETWORK = 'off';
  const requested = [];
  let profile;
  let embedAvailable = false, ownerAvailable = false;
  env.RELAY.fetch = async request => {
    const url = new URL(request.url);
    requested.push(url.pathname + url.search);
    if (url.pathname.endsWith('/exists')) return Response.json({ exists: !!profile });
    if (url.pathname === '/identity/session') return request.headers.get('cookie') === 'fixture=session'
      ? Response.json({ ok: true, principal: { contact: C, provider: 'web' } })
      : Response.json({ error: 'session_required' }, { status: 401 });
    if (url.pathname === '/admin/owner/attach') {
      assert.deepEqual(await request.json(), { contact: C, handle: 'fixturebot', draftId: ids(1) });
      return ownerAvailable ? Response.json({ ok: true, handle: 'fixturebot' }) : Response.json({ error: 'identity_revoked' }, { status: 409 });
    }
    if (url.pathname === '/admin/agent/fixturebot' && request.method === 'PUT') {
      if (!embedAvailable) return Response.json({ error: 'incomplete chunk embeddings' }, { status: 503 });
      profile = await request.json();
      return Response.json({ ok: true, handle: profile.handle, chunks: 1, embedded: 1 });
    }
    if (url.pathname === '/admin/agent/fixturebot/build-provenance') {
      assert.equal(request.headers.get('x-relay-key'), env.OPS_KEY);
      return Response.json({ handle: profile.handle, optIn: profile.verification.opt_in, operationId: profile.verification.operationId });
    }
    return Response.json({ items: [] });
  };
  const d = await oldDraft(env, kv, { node: '' });
  const original = '0123456789abcdef'.repeat(2);
  await d.ctx.storage.put('tok', await hash(original));
  const confirmation = await d.confirm('fixturebot');
  assert.equal((await d.state()).meta.confirm.web, true);
  const confirm = (cookie, code, token = original) => worker.fetch(new Request(
    'https://join/join/api/draft/' + ids(1) + '/confirm/web', {
      method: 'POST', headers: { cookie, 'x-join-token': token, 'content-type': 'application/json' },
      body: JSON.stringify({ code, contact: 'web-otherperson' }),
    }), env);
  assert.equal((await confirm('invalid=session', confirmation.code)).status, 401);
  assert.equal((await confirm('fixture=session', confirmation.code, 'wrong-token')).status, 403);
  assert.equal((await confirm('fixture=session', 'JAAAAAA')).status, 404);
  assert.equal((await confirm('fixture=session', confirmation.code)).status, 200);
  await d.buildStep(await d.ctx.storage.get('meta'));
  assert.equal((await d.ctx.storage.get('meta')).build.uncertain, 'ingest');
  embedAvailable = true;
  assert.equal((await d.retryBuild()).ok, true);
  await d.buildStep(await d.ctx.storage.get('meta'));
  await d.buildStep(await d.ctx.storage.get('meta'));
  assert.equal((await d.ctx.storage.get('meta')).build.steps.owner, 'error');
  assert.equal(kv.has('owner:' + C), false);
  ownerAvailable = true;
  assert.equal((await d.retryBuild()).ok, true);
  for (let i = 0; i < 12; i++) {
    const meta = await d.ctx.storage.get('meta');
    if (meta.build.state !== 'running') break;
    await d.buildStep(meta);
  }
  const meta = await d.ctx.storage.get('meta');
  assert.equal(meta.status, 'built', JSON.stringify(meta.build.notes));
  assert.equal(meta.build.steps.member, 'skipped');
  assert.equal(meta.build.steps.owner, 'done');
  assert.equal(kv.get('owner:' + C), 'fixturebot');
  assert.equal(JSON.parse(kv.get('onboarding:fixturebot')).draftId, meta.id);
  assert.equal((await completedBuildProof(meta, env)).ok, true);
  assert.equal((await completedBuildProof(meta, { ...env, INTERCONTEXT_NETWORK: 'on' })).ok, true);
  assert.equal(await d.isHandleFree('fixturebot'), false);
  assert.equal(requested.includes('/admin/catalog/fixturebot'), true);
  assert.equal(requested.some(path => /\/eroom\/|\/members|\/admin\/list\/|[?&]node=/.test(path)), false);
  assert.equal((await post(env, 'im/role', { contact: C, role: 'speaker' }))[0], 404);
});

test('only one committed personal draft can reserve a contact, and a deleted draft frees it', async () => {
  const { env, kv } = network({ owners: [] });
  env.INTERCONTEXT_NETWORK = 'off';
  const account = env.DRAFT.get('_c:' + C);
  const first = await oldDraft(env, kv);
  const second = env.DRAFT.get(ids(2));
  await second.init({ id: ids(2), name: 'Fixture Two' }, 'hash');
  for (const [draft, handle] of [[first, 'firstbot'], [second, 'secondbot']]) {
    const meta = await draft.ctx.storage.get('meta');
    await draft.ctx.storage.put('meta', { ...meta, build: { handle, state: 'running' } });
  }
  const contenders = [[first, ids(1), 'firstbot'], [second, ids(2), 'secondbot']];
  const results = await Promise.all(contenders.map(([, id, handle]) => account.reservePersonalBuild(id, handle)));
  assert.equal(results.filter(x => x.ok).length, 1);
  const winner = results.findIndex(x => x.ok), loser = 1 - winner;
  const [draft] = contenders[winner];
  await draft.ctx.storage.put('meta', { ...(await draft.ctx.storage.get('meta')), deleted: true });
  assert.equal((await account.reservePersonalBuild(...contenders[loser].slice(1))).ok, true);
});

/* ---------- 1. a contact that owns a prepared bot confirms an older draft ---------- */
test('an older draft of a contact that owns a bot builds nothing: not from the review page, the chat or the code', async () => {
  const { env, kv } = network();
  const d = await oldDraft(env, kv);
  // the review page's confirm (applyReview -> imBuild -> startBuild), with the handle they typed there
  const page = await d.review({ name: 'Fixture Person', handle: 'secondbot', reach: 'active' }, null);
  assert.equal(page.error, 'contact_has_bot'); assert.equal(page.handle, 'presetbot');
  assert.equal((await d.state()).meta.build, undefined, 'no build started');
  // the chat's "好了" and "确认": the same answer, naming the bot they have
  assert.deepEqual(await post(env, 'im/build', { contact: C, handle: 'secondbot' }), [200, { error: 'contact_has_bot', handle: 'presetbot' }]);
  assert.deepEqual(await post(env, 'im/confirm', { contact: C }), [200, { error: 'contact_has_bot', handle: 'presetbot' }]);
  // a confirmation code claimed by that contact, straight at the build
  assert.equal((await d.startBuild({ handle: 'secondbot', contact: C, channel: 'imessage', by: 'code' })).error, 'contact_has_bot');
  assert.equal((await d.state()).meta.build, undefined);
  assert.ok(!kv.has(`owner:${C}`) && !kv.has('ownerc:secondbot'), 'no owner binding written for a second bot');
  // a renamed bot is named as it goes by now
  kv.set('handles', JSON.stringify({ shown: { presetbot: 'fixturename' }, byShown: { fixturename: 'presetbot' } }));
  assert.equal((await d.startBuild({ handle: 'secondbot', contact: C, by: 'im' })).handle, 'fixturename');
});

test('who owns the contact not read: nothing is built, and a confirm made while reading stays wanted', async () => {
  const { env, kv } = network({ owners: [[C, new Error('registry down')]] });
  const d = await oldDraft(env, kv);
  assert.equal((await d.startBuild({ handle: 'secondbot', contact: C, by: 'im' })).error, 'identity_unavailable');
  assert.equal((await d.state()).meta.build, undefined);
  // buildWhenRead keeps the wish without an error, so the next alarm tries again
  const meta = await d.ctx.storage.get('meta'); meta.buildWanted = { at: Date.now() - 1e9, handle: 'secondbot' }; await d.ctx.storage.put('meta', meta);
  await d.buildWhenRead();
  const after = await d.ctx.storage.get('meta');
  assert.equal(after.build, undefined); assert.deepEqual(Object.keys(after.buildWanted).sort(), ['at', 'handle']);
  // a relay from before GET /admin/owner (404 "not found") holds the build too
  env.RELAY = { fetch: async req => req.url.endsWith('/exists') ? Response.json({ exists: false }) : Response.json({ error: 'not found' }, { status: 404 }) };
  assert.equal((await d.startBuild({ handle: 'secondbot', contact: C, by: 'im' })).error, 'identity_unavailable');
});

test('a retired speaker claim cannot overwrite a handle and a new contact can build', async () => {
  const { env, kv } = network();
  // a speaker's draft for the bot prepared for them, which their link already made theirs (role.handle)
  const d = await oldDraft(env, kv);
  await d.ctx.storage.put('meta', { ...(await d.ctx.storage.get('meta')), role: { role: 'speaker', handle: 'presetbot' } });
  env.RELAY = relayWithOwners(env.RELAY.fetch, env.RELAY.owners, h => h === 'presetbot');
  const r = await d.startBuild({ handle: 'presetbot', contact: C, channel: 'imessage', by: 'im' });
  assert.equal(r.error, 'handle_taken');
  // someone with no bot yet builds their first
  const other = network({ owners: [] }), d2 = await oldDraft(other.env, other.kv);
  assert.equal((await d2.startBuild({ handle: 'firstbot', contact: C, by: 'im' })).ok, true);
});

test('the owner step never writes over the bot the contact owns', async () => {
  const { env, kv } = network();
  const d = await oldDraft(env, kv);
  kv.set(`owner:${C}`, 'presetbot');
  // a build that began before the contact owned anything (or raced the claim) reaches its owner step now
  const meta = await d.ctx.storage.get('meta'), steps = Object.fromEntries(['ingest', 'member', 'catalog', 'style', 'figs', 'cards', 'avatar', 'owner', 'endpoint', 'domain'].map(s => [s, s === 'owner' ? 'pending' : 'done']));
  meta.status = 'building'; meta.build = { id: 'b1', handle: 'secondbot', node: 'neurips-2026', contact: C, channel: 'web', by: 'im', state: 'running', started: Date.now(), steps, notes: {} };
  await d.ctx.storage.put('meta', meta);
  await d.buildStep(await d.ctx.storage.get('meta'));
  const b = (await d.ctx.storage.get('meta')).build;
  assert.equal(b.steps.owner, 'error'); assert.match(b.notes.owner, /@presetbot/);
  assert.equal(kv.get(`owner:${C}`), 'presetbot'); assert.ok(!kv.has('ownerc:secondbot'));
});

/* ---------- 2. "my page" for someone who owns a bot ---------- */
test('my page opens the bot the contact owns, never their older draft', async () => {
  const { env, kv } = network();
  await oldDraft(env, kv);
  // no draft of the bot's own yet: none is opened (the relay gives the bot's own page instead), the older one never
  assert.deepEqual(await post(env, 'im/review', { contact: C }), [404, { error: 'no_draft' }]);
  const { id } = await botDraft(env);
  const [st, r] = await post(env, 'im/review', { contact: C });
  assert.equal(st, 200); assert.equal(r.draft, id); assert.ok(r.url.includes(`#${id}.`), r.url);
  assert.equal(r.build.handle, 'presetbot');
  // the chat's status read and "改 handle" go to that bot too
  const draft = await worker.fetch(new Request(`https://join/join/api/im/draft?contact=${C}`, { headers: { 'x-claim-key': 'claim' } }), env).then(x => x.json());
  assert.equal(draft.draft, id);
  // who owns it not read: a 503, nothing opened
  env.RELAY.owners.set(C, new Error('down'));
  assert.deepEqual(await post(env, 'im/review', { contact: C }), [503, { error: 'identity_unavailable' }]);
});

test('my page as before for someone with no bot, and from a relay before the lookup', async () => {
  const { env, kv } = network({ owners: [] });
  await oldDraft(env, kv);
  const [st, r] = await post(env, 'im/review', { contact: C });
  assert.equal(st, 200); assert.equal(r.draft, ids(1));
  env.RELAY = { fetch: async req => req.url.endsWith('/exists') ? Response.json({ exists: false }) : Response.json({ error: 'not found' }, { status: 404 }) };
  assert.equal((await post(env, 'im/review', { contact: C }))[1].draft, ids(1));
});

/* ---------- 3. what they say in the chat goes to the bot they own ---------- */
test('wants said in the chat, a line added and taste tags go to the bot the contact owns, not the older draft', async () => {
  const { env, kv, asked } = network({ said: [['认识衣鹏', '我想认识衣鹏']] });
  const old = await oldDraft(env, kv), { id, d: bot } = await botDraft(env);
  const [st, r] = await post(env, 'im/say', { contact: C, text: '我想认识衣鹏', node: 'neurips-2026' });
  assert.equal(st, 200); assert.equal(r.draft, id);
  assert.deepEqual((await bot.ctx.storage.get('aims')).map(x => x.t), ['认识衣鹏']);
  // the event room's "existing" ask: the bot's draft is in use, so it is kept there too
  assert.equal((await post(env, 'im/say', { contact: C, text: '我想认识衣鹏', existing: true }))[1].draft, id);
  // neu.rip's Add by contact (im/aims) and what they drop in the chat (im/text)
  assert.equal((await post(env, 'im/aims', { contact: C, add: '找人聊前端' }))[0], 200);
  assert.deepEqual((await bot.ctx.storage.get('aims')).map(x => x.t), ['认识衣鹏', '找人聊前端']);
  const before = (await old.ctx.storage.get('items')).length;
  const [, text] = await post(env, 'im/text', { contact: C, text: '我在做多模态 agent 的评测，也想认识做前端的人。', label: '聊天里说的', node: 'neurips-2026' });
  assert.notEqual(text.draft, ids(1));
  assert.equal((await old.ctx.storage.get('items')).length, before, 'nothing added to the older draft');
  assert.deepEqual((await old.ctx.storage.get('aims')) || [], [], 'no wants on the older draft');
  assert.deepEqual(JSON.parse(kv.get('prefs:presetbot')).aims.map(x => x.t), ['认识衣鹏', '找人聊前端'], 'the bot\'s prefs follow');
  // the older draft's review page asks for taste tags: none are pulled, the model is not asked, it is tried again later
  const n = asked.length;
  assert.equal((await old.tasteOnce(null)).aims, null);
  assert.equal(asked.length, n); assert.equal(await old.ctx.storage.get('tasteSig'), undefined);
});

test('a contact with no bot keeps its words on its own draft as before', async () => {
  const { env, kv } = network({ owners: [], said: [['认识做评测的人', '想认识做评测的人']] });
  await oldDraft(env, kv);
  const [st, r] = await post(env, 'im/say', { contact: C, text: '想认识做评测的人' });
  assert.equal(st, 200); assert.equal(r.draft, ids(1));
  // the registry not read: nothing written anywhere
  env.RELAY.owners.set(C, new Error('down'));
  assert.equal((await post(env, 'im/say', { contact: C, text: '想认识做评测的人' }))[0], 503);
  assert.equal((await post(env, 'im/text', { contact: C, text: '一段新的自我介绍文字' }))[0], 503);
});
