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
import { readLink } from '../material-reader.js';

// 11-26, the relay's MCP tool and_bot_add_context: a person's own agent adds text, links and files to the draft their
// bot was built from (or the one neu.rip's settings adopt), through the relay's claim key. What it adds is read at once
// and held: nothing reaches the bot until they confirm on their review page. Nothing over a limit is cut or kept.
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
  records = new Map(); deleted = [];
  async put(key, value) { this.records.set(key, value && typeof value.text === 'function' ? await value.text() : String(value)); }
  async get(key) { const body = this.records.get(key); return body === undefined ? null : { text: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer }; }
  async delete(key) { this.deleted.push(key); this.records.delete(key); }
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
  const objects = new Map(), kv = new Map(), sources = [];
  const RL = { get: async (key, type) => { const v = kv.get(key); return type === 'json' && typeof v === 'string' ? JSON.parse(v) : clone(v); }, put: async (key, value) => kv.set(key, value), delete: async key => kv.delete(key) };
  const env = {
    FILES: new Files(), RL, CONFIRM_LIVE: '1', OPS_KEY: 'k', STEP_WAIT_MS: 0, CLAIM_KEY: 'claim',
    RELAY: { fetch: async request => { const u = new URL(request.url); if (/^\/admin\/sources\/[^/]+$/.test(u.pathname)) { const b = await request.json(); sources.push(b); return Response.json({ added: b.sources.length, chunks: 1 }); } return Response.json({ items: [], chunks: 1 }); } },
    DRAFT: { idFromName: x => x, get: name => { if (!objects.has(name)) objects.set(name, new Draft({ storage: new MemoryStorage() }, env)); return objects.get(name); } },
  };
  env.RELAY = relayWithOwners(env.RELAY.fetch, new Map(), handle => handle === 'prebuilt');
  return { env, kv, objects, sources };
}
// a live bot built from a draft on the page, found by its handle (KV onboarding:<handle>) as the owner pages find it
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
// a file as curl -F sends it: multipart, with its length
async function upload(env, handle, file) {
  const form = new FormData(); form.append('file', file);
  const req = new Request(`https://join/join/api/mcp/file?handle=${handle}`, { method: 'POST', body: form });
  const body = await req.arrayBuffer();
  return worker.fetch(new Request(req.url, { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': req.headers.get('content-type'), 'content-length': String(body.byteLength) }, body }), env);
}
const mcp = (env, path, body, headers = {}) => worker.fetch(new Request(`https://join/join/api/mcp/${path}`, { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json', ...headers }, body: typeof body === 'string' || body instanceof FormData ? body : JSON.stringify(body) }), env);

test('only the relay (claim key) adds, and only to a handle that is a person', async () => {
  const { env } = network();
  assert.equal((await mcp(env, 'context?handle=someone', { text: 'x' }, { 'x-claim-key': 'nope' })).status, 403);
  assert.equal((await mcp(env, 'context?handle=X!', { text: 'x' })).status, 400);
  assert.equal((await (await mcp(env, 'context?handle=nobody', { text: 'x' })).json()).error, 'no_draft');
  env.RELAY.fetch = async () => Response.json({ exists: true, live: false });
  assert.equal((await (await mcp(env, 'context?handle=reserved', { text: 'x' })).json()).error, 'no_draft');
  env.RELAY.fetch = async () => Response.json({ exists: true });
  assert.equal((await mcp(env, 'context?handle=reserved', { text: 'x' })).status, 503);
});

test('existing 30-character Relay handles can add and check materials', async () => {
  const { env, kv, sources } = network();
  const handle = 'personal-fixture-owner-account';
  assert.equal(handle.length, 30);
  const draft = await liveBot(env, kv, 43, 'short-fixture');
  const meta = await draft.ctx.storage.get('meta');
  meta.handle = handle;
  meta.build.handle = handle;
  await draft.ctx.storage.put('meta', meta);
  kv.set(`onboarding:${handle}`, kv.get('onboarding:short-fixture'));
  const text = await mcp(env, `context?handle=${handle.toUpperCase()}&own=1`, { text: 'Local fixture note' });
  assert.equal(text.status, 200);
  const { added: [note] } = await text.json();
  assert.equal(note.status, 'done');
  assert.equal(sources.at(-1).sources[0].text, 'Local fixture note');
  const file = await upload(env, handle, new File(['Local fixture'], 'fixture.md', { type: 'text/markdown' }));
  assert.equal(file.status, 200);
  const { added: [document] } = await file.json();
  assert.equal(document.status, 'held');
  const items = await mcp(env, `items?handle=${handle}`, { ids: [note.id, document.id] });
  assert.equal(items.status, 200);
  assert.deepEqual((await items.json()).items.map(({ id, status }) => [id, status]), [[note.id, 'done'], [document.id, 'held']]);
  const invalid = await mcp(env, `items?handle=${handle}x`, { ids: [note.id] });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: 'bad_handle' });
});

test('text and links from their agent are read and held: nothing reaches the bot until they confirm on their page', async () => {
  const { env, kv, sources } = network();
  const d = await liveBot(env, kv, 31, 'held-one');
  const before = sources.length;
  const r = await mcp(env, 'context?handle=held-one', { text: 'My CV: ten years of agent evals', label: 'CV', links: ['not a link'] });
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.draft, ids(31));
  assert.match(b.review, new RegExp(`#${ids(31)}\\.[a-f0-9]{32}$`));
  assert.equal(b.added.length, 2);
  const [text, link] = b.added;
  assert.deepEqual([text.kind, text.status, text.label], ['text', 'held', 'CV']);
  assert.equal(link.error, 'bad_link');
  assert.equal(sources.length, before, 'nothing went to the bot');
  const item = (await d.ctx.storage.get('items')).find(x => x.iid === text.id);
  assert.equal(item.via, 'mcp'); assert.ok(item.held); assert.equal(item.sourceSync, undefined);
  // the review page shows it as read, marked held, and its text can be read and changed there without reaching the bot
  const review = await d.reviewState(null);
  assert.deepEqual(review.docs.find(x => x.id === text.id).held, true);
  assert.equal(review.docs.find(x => x.id === text.id).status, 'done');
  assert.ok((await d.docTexts(null)).docs.some(x => x.id === text.id));
  assert.equal((await d.docEdit(text.id, 'My CV: eleven years of agent evals', null)).live, false);
  assert.equal(sources.length, before);
  assert.equal(b.held, 1);
  // confirming on the page (Save) sends it to the bot, as a late item under its own key
  const saved = await worker.fetch(new Request(`https://lab.and.bot/join/api/draft/${ids(31)}/review`, { method: 'POST', headers: { 'x-join-token': 'tok', 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Tester' }) }), env);
  const sb = await saved.json();
  assert.equal(sb.ok, true, JSON.stringify(sb)); assert.equal(sb.released, 1);
  const sent = sources.slice(before).flatMap(x => x.sources);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'My CV: eleven years of agent evals');
  assert.equal(sent[0].source_key, `${ids(31)}:${text.id}`);
  assert.equal((await d.ctx.storage.get('items')).find(x => x.iid === text.id).status, 'done');
});

test('a bot built elsewhere (no page draft) gets the draft neu.rip settings would open, in its event', async () => {
  const { env } = network();
  const r = await (await mcp(env, 'context?handle=prebuilt&node=neurips-2026', { text: 'Notes on my poster' })).json();
  const id = (await hash('adopt:prebuilt')).slice(0, 16);
  assert.equal(r.draft, id);
  assert.equal(r.added[0].status, 'held');
  const meta = (await env.DRAFT.get(id).state()).meta;
  assert.deepEqual([meta.handle, meta.node, meta.build.adopted], ['prebuilt', 'neurips-2026', true]);
  // files alone: an empty call only says where it stands
  const empty = await (await mcp(env, 'context?handle=prebuilt&node=neurips-2026', {})).json();
  assert.deepEqual([empty.draft, empty.added.length, empty.held], [id, 0, 1]);
  assert.ok(empty.review);
});

test('limits: over one, nothing is cut and nothing is kept', async () => {
  const { env, kv } = network();
  const d = await liveBot(env, kv, 32, 'limits-one');
  const count = async () => (await d.ctx.storage.get('items')).length;
  const n0 = await count();
  const long = await mcp(env, 'context?handle=limits-one', { text: 'x'.repeat(50001) });
  assert.equal(long.status, 413);
  assert.deepEqual(await long.json(), { error: 'too_long', limit: 50000, length: 50001 });
  const many = await mcp(env, 'context?handle=limits-one', { links: Array.from({ length: 41 }, (_, i) => `https://example.com/${i}`) });
  assert.equal(many.status, 413); assert.equal((await many.json()).error, 'too_many_links');
  const big = await mcp(env, 'file?handle=limits-one', 'x', { 'content-type': 'application/pdf', 'content-length': String(25 * 1024 * 1024 + 1) });
  assert.equal(big.status, 413); assert.equal((await big.json()).limit, 25 * 1024 * 1024);
  assert.equal(await count(), n0);
  // 300 files a draft
  const items = await d.ctx.storage.get('items');
  for (let i = 0; i < 300; i++) items.push({ iid: 'f' + i, kind: 'file', size: 1, status: 'done' });
  await d.ctx.storage.put('items', items);
  const full = await upload(env, 'limits-one', new File(['# notes'], 'notes.md', { type: 'text/markdown' }));
  assert.equal(full.status, 413);
  assert.equal((await full.json()).error, 'too_many_files');
});

test('a file through the upload is kept in R2 under the draft, read and held', async () => {
  const { env, kv, sources } = network();
  const d = await liveBot(env, kv, 33, 'file-one');
  const before = sources.length;
  const r = await upload(env, 'file-one', new File(['# Talk notes\nAgents that read their own logs.'], 'talk notes.md', { type: 'text/markdown' }));
  const b = await r.json();
  assert.equal(r.status, 200, JSON.stringify(b));
  assert.deepEqual([b.added.length, b.added[0].kind, b.added[0].status, b.added[0].label], [1, 'file', 'held', 'talk notes.md']);
  const it = (await d.ctx.storage.get('items')).find(x => x.iid === b.added[0].id);
  assert.match(it.key, new RegExp(`^drafts/${ids(33)}/late/[a-f0-9]{12}-talk_notes\\.md$`));
  assert.equal(env.FILES.records.get(it.key), '# Talk notes\nAgents that read their own logs.');
  assert.equal(sources.length, before);
});

// 11-27, the user: "中英文版本根据用户系统语言和输入的语言，英文是主导". Each reader note is kept in Chinese (note) and
// English (note_en); an MCP reply is in the language the relay asks for (?lang=, English when it says nothing), the
// review page gets both and picks, and an item read before has only its Chinese note, given as it is
test('reader notes: an MCP reply in English by default and Chinese when asked; the item keeps both; an old one keeps its own', async () => {
  const { env, kv } = network();
  const d = await liveBot(env, kv, 41, 'notes-one');
  // the material reader itself, for these links (LinkedIn and Instagram are answered before anything is fetched)
  d.read = (it) => readLink({}, it.url, {});
  {
    const en = await (await mcp(env, 'context?handle=notes-one', { links: ['https://www.linkedin.com/in/someone'] })).json();
    assert.equal(en.added[0].status, 'skipped');
    assert.match(en.added[0].note, /^LinkedIn needs a login to see\. Three ways/);
    assert.doesNotMatch(en.added[0].note, /\p{Script=Han}/u);
    const zh = await (await mcp(env, 'context?handle=notes-one&lang=zh', { links: ['https://www.instagram.com/someone'] })).json();
    assert.match(zh.added[0].note, /^Instagram 要登录才看得到/);
    const items = await d.ctx.storage.get('items'), li = items.find(x => x.iid === en.added[0].id);
    assert.match(li.note, /^LinkedIn 要登录才看得到/, 'the Chinese stays the note, as before');
    assert.match(li.note_en, /^LinkedIn needs a login to see/);
    const review = await d.reviewState(null), doc = review.docs.find(x => x.id === li.iid);
    assert.deepEqual([doc.status, doc.why, doc.note, doc.note_en], ['missed', 'unreachable', li.note, li.note_en]);
    // a note from before has only its Chinese: still given, and still classed by it
    items.push({ iid: 'lold', kind: 'link', url: 'https://example.org/team', status: 'skipped', note: '这一页我还没理解它和你的关系（它是：团队介绍）。你可以讲讲它和你有什么关联吗？', version: 1, added: Date.now() });
    await d.ctx.storage.put('items', items);
    const old = (await d.reviewState(null)).docs.find(x => x.id === 'lold');
    assert.deepEqual([old.why, old.note, old.note_en], ['not_yours', items.at(-1).note, undefined]);
  }
});

// 11-30 (neu.rip /context, the user: 修复直接开): the owner themself on their settings page (own=1, which only the relay
// sends, after checking the web session owns the bot) — what they add goes to the bot at once, as on their review page
test('the owner adding on their own settings page: read and given to the bot at once, nothing held', async () => {
  const { env, kv, sources } = network();
  const d = await liveBot(env, kv, 41, 'own-one');
  const before = sources.length;
  const r = await mcp(env, 'context?handle=own-one&own=1', { text: 'My own note on what I build', label: 'Note' });
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.added.length, 1);
  assert.notEqual(b.added[0].status, 'held');
  assert.equal(b.held, 0, 'nothing waits for a confirmation');
  const sent = sources.slice(before).flatMap(x => x.sources);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'My own note on what I build');
  assert.ok(Number.isSafeInteger(sent[0].restore_removed_at) && sent[0].restore_removed_at > 0);
  const item = (await d.ctx.storage.get('items')).find(x => x.iid === b.added[0].id);
  assert.equal(item.via, 'settings'); assert.equal(item.held, undefined);
  // without own=1 the same call is still their agent's, held
  const held = await (await mcp(env, 'context?handle=own-one', { text: 'From my agent' })).json();
  assert.equal(held.added[0].status, 'held');
  assert.equal(sources.slice(before).flatMap(x => x.sources).length, 1);
});

// 11-30, neu.rip /context: material the owner added whose hand-over to the bot is still being retried comes back
// "waiting"; the page asks later what came of it by its id (mcp/items): done, or error with why once Join gives up
test('mcp/items: what came of the owner\'s late material, by id; only found, never opened', async () => {
  const { env, kv } = network();
  const d = await liveBot(env, kv, 42, 'own-two');
  const ok = env.RELAY.fetch;
  let refuse = true;
  env.RELAY = { fetch: async (request) => (refuse && /^\/admin\/sources\/[^/]+$/.test(new URL(request.url).pathname) ? new Response('{"error":"busy"}', { status: 503 }) : ok(request)) };
  const add = async (text) => (await (await mcp(env, 'context?handle=own-two&own=1&lang=en', { text })).json()).added[0];
  const items = async (ids, q = 'handle=own-two&lang=en', headers) => mcp(env, `items?${q}`, { ids }, headers);
  const first = await add('A note whose hand-over is retried');
  assert.equal(first.status, 'waiting');
  assert.match(first.id, /^l[a-z0-9]+$/);
  let got = await (await items([first.id, 'lzzzz9999'])).json();
  assert.deepEqual(got.items.map((x) => [x.id, x.status]), [[first.id, 'waiting']], 'an id that is not one of its late items is left out');
  // Join gives up after LATE_SYNC_TRIES: error, with why, in the language asked
  const all = await d.ctx.storage.get('items'), it = all.find((x) => x.iid === first.id);
  it.sourceSync = { ...it.sourceSync, tries: 9, at: 0 }; await d.ctx.storage.put('items', all);
  await d.pushLateSources();
  got = await (await items([first.id])).json();
  assert.deepEqual(got.items, [{ id: first.id, status: 'error', note: 'Could not add this to your bot; please add it again.' }]);
  assert.equal((await (await items([first.id], 'handle=own-two&lang=zh')).json()).items[0].note, '资料没能加入 bot，请重新提交');
  // handed over: done
  refuse = false;
  const second = await add('A note handed over at once');
  assert.equal(second.status, 'done');
  assert.equal((await (await items([second.id])).json()).items[0].status, 'done');
  // the relay's key only, a person's handle, well-formed ids, and no draft is opened for a handle without one
  assert.equal((await items([first.id], 'handle=own-two', { 'x-claim-key': 'nope' })).status, 403);
  assert.equal((await items([first.id], 'handle=X!')).status, 400);
  for (const ids of [[], ['../x'], 'l1234', Array.from({ length: 21 }, (_, i) => `labc${i}ff`)]) assert.equal((await items(ids)).status, 400, JSON.stringify(ids).slice(0, 40));
  // a handle whose index still names this draft (an old name, now someone else's) reads nothing of it
  kv.set('onboarding:someone-else', kv.get('onboarding:own-two'));
  assert.deepEqual((await (await items([first.id, second.id], 'handle=someone-else&lang=en')).json()).items, []);
  // taken out since: says so
  const now = await d.ctx.storage.get('items'); now.find((x) => x.iid === second.id).removed = Date.now(); await d.ctx.storage.put('items', now);
  assert.deepEqual((await (await items([second.id])).json()).items, [{ id: second.id, status: 'removed' }]);
  const none = await items([first.id], 'handle=nobody-here&lang=en');
  assert.deepEqual([none.status, (await none.json()).error], [404, 'no_draft']);
  assert.equal(kv.has('onboarding:nobody-here'), false);
});
