import test from 'node:test';
import assert from 'node:assert/strict';
import { foldBot } from '../../relink-relay/live/network/fold.js';
import { IdentityStore } from '../../relink-relay/live/identity-store.mjs';
import { runRoute } from '../../relink-relay/live/http-routing.js';
import { matchAdminHttpRoute } from '../../relink-relay/live/admin-http-routes.js';
import { registryEditFor } from '../../relink-relay/live/network/registry-edit.js';
import { resolveHandle, resolveDeep, resolveUrl, shownHandle } from '../../relink-relay/live/handles.js';

// 11-30 (NeurIPS phone test, B1): the user's decision, fold the prepared @presetbot into the bot they built, @ownbot,
// keeping @presetbot as another name, the chat answering as @ownbot. POST /admin/fold takes wantedMerge's steps without
// a "是" in the chat. Made-up handles, contacts and people.
class Storage {
  data = new Map(); queue = Promise.resolve();
  async get(k) { return structuredClone(this.data.get(k)); }
  async put(k, v) { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) this.data.set(a, structuredClone(b)); else this.data.set(k, structuredClone(v)); }
  async delete(k) { return this.data.delete(k); }
  async list({ prefix = '', limit = Infinity, startAfter } = {}) { return new Map([...this.data].filter(([k]) => k.startsWith(prefix) && (!startAfter || k > startAfter)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])); }
  transaction(run) { const op = this.queue.then(() => run(this)); this.queue = op.catch(() => {}); return op; }
}
const C = 'web-fixture0b1a';
// the directory as published (dir, dir:full): six people, @presetbot and @ownbot the same person
const DIR = ['presetbot', 'ownbot', 'alice', 'bob', 'carol', 'dave'].map((handle) => ({ handle, name: handle }));
async function world({ owner = 'presetbot', registryDown = false, names = null } = {}) {
  const kv = new Map(Object.entries({
    'ownerc:presetbot': C, 'ownerc:ownbot': C, [`owner:${C}`]: 'ownbot', [`imdraft:${C}`]: 'd0ldd0ldd0ldd0ld',
    'onboarding:ownbot': JSON.stringify({ draftId: 'b01tb01tb01tb01t' }), [`review:${C}`]: JSON.stringify({ handle: 'presetbot', at: 1, draft: 'd0ldd0ldd0ldd0ld' }),
    'code:SPK9': JSON.stringify({ handle: 'presetbot', node: 'neurips-2026' }), 'wanted:SPK9': JSON.stringify({ name: 'Fixture Person' }),
    'code:OTHER1': JSON.stringify({ handle: 'someoneelse', node: 'neurips-2026' }), 'wanted:OTHER1': JSON.stringify({ name: 'Else' }),
    presets: JSON.stringify({ presetbot: { name: 'Fixture Person' }, keepme: { name: 'Keep' } }), 'connwait:presetbot': '1', 'connwait:presetbot:p-asker1': '1',
    dir: JSON.stringify(DIR), 'dir:full': JSON.stringify(DIR), ...names ? { handles: JSON.stringify(names) } : {},
  }));
  const writes = [];
  const env = { IM_NODE: 'neurips-2026', RL: {
    get: async (k, type) => !kv.has(k) ? null : type === 'json' ? JSON.parse(kv.get(k)) : kv.get(k),
    put: async (k, v) => { writes.push(k); kv.set(k, v); }, delete: async (k) => { writes.push('-' + k); kv.delete(k); },
    list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const store = new IdentityStore(new Storage(), { now: () => Date.UTC(2026, 10, 30) });
  if (owner) await store.call('importOwner', { identity: { id: 'imessage:loop:fixture', provider: 'imessage', contact: C, label: 'iMessage' }, handle: owner });
  await store.call('importOwner', { identity: { id: 'feishu:app:other', provider: 'feishu', contact: 'web-fother01', label: 'Feishu' }, handle: 'ownbot' });
  // another chat account of the prepared bot (the operator folds each contact it names; this one stays bound)
  await store.call('importOwner', { identity: { id: 'wxkf:kf:second', provider: 'wxkf', contact: 'web-fsecond1', label: 'WeChat' }, handle: 'presetbot' });
  // the registry object that keeps the name map and the directory (network/registry-edit.js), on its own storage
  const agent = { ctx: { storage: new Storage() }, env };
  const edit = (kind, a) => registryEditFor(agent, kind, a);
  const log = { knocks: [], linked: [], removed: [], cleared: [], presets: 0 };
  const members = { 'neurips-2026': new Set(['presetbot', 'ownbot']), 'aie-shanghai-2026': new Set(['presetbot']) };
  const d = {
    env,
    registry: async (op, input) => registryDown ? { ok: false, error: 'identity_unavailable' } : store.call(op, input),
    ownerOf: async (c) => { if (registryDown) throw new Error('identity lookup unavailable'); return (await store.call('ownerByContact', { contact: c })).handle; },
    isBot: async (h) => ['presetbot', 'ownbot'].includes(h),
    seekers: async (h, node) => node === 'neurips-2026' ? [{ key: 'p-asker1', name: 'Asker One', state: 'wait', text: 'hi' }, { key: 'p-asker2', name: 'Asker Two', state: 'done' }, { key: 'ownbot', name: 'Self', state: 'wait' }] : [],
    knock: async (s, to) => { log.knocks.push([s.key, to]); return true; },
    linkInto: async (to, from) => { log.linked.push([to, from]); return 2; },
    presetsChanged: () => { log.presets++; },
    memberNodes: async (h) => Object.entries(members).filter(([, m]) => m.has(h)).map(([node]) => ({ node, status: 'claimed' })),
    membersRemove: async (node, h) => { members[node].delete(h); log.removed.push([node, h]); },
    waiting: async (h) => h === 'presetbot' && kv.has('connwait:presetbot') ? ['p-asker1'] : [],
    waitClear: async (h, list) => { log.cleared.push([h, list]); kv.delete(`connwait:${h}`); for (const k of list) kv.delete(`connwait:${h}:${k}`); },
    handles: () => edit('handles', {}),
    alias: (from, to) => edit('alias', { from, to }),
    dirEntry: async (h) => JSON.parse(kv.get('dir')).find((x) => x.handle === h) || null,
    dirRemove: (h) => edit('remove', { handle: h }),
  };
  return { kv, writes, store, log, members, d, agent };
}

test('dry lists what the fold would change and the records as they are; nothing is written', async () => {
  const { kv, writes, store, log, d } = await world();
  const r = await foldBot(d, { from: '@presetbot', to: 'ownbot', contact: C });
  assert.equal(r.status, 200); assert.equal(r.dry, true); assert.equal(r.owner, 'presetbot');
  assert.deepEqual(writes, []); assert.deepEqual(log.knocks, []); assert.deepEqual(log.removed, []);
  assert.equal((await store.call('ownerByContact', { contact: C })).handle, 'presetbot');
  // the backup: every key it would touch, as stored, and the registry records
  assert.equal(r.before.kv[`imdraft:${C}`], 'd0ldd0ldd0ldd0ld'); assert.equal(r.before.kv[`owner:${C}`], 'ownbot');
  assert.equal(r.before.kv['wanted:SPK9'], kv.get('wanted:SPK9')); assert.ok(!('wanted:OTHER1' in r.before.kv));
  assert.deepEqual(r.before.kv.presets, { presetbot: { name: 'Fixture Person' } });
  assert.equal(r.before.registry.identity.handle, 'presetbot'); assert.equal(r.before.registry.to.handle, 'ownbot');
  assert.deepEqual(r.before.members.map((m) => m.node).sort(), ['aie-shanghai-2026', 'neurips-2026']);
  assert.deepEqual(r.before.seekers.map((s) => s.key), ['p-asker1']);
  assert.ok(r.plan.includes(`registry: ${C} presetbot -> ownbot`));
  assert.ok(r.plan.includes(`imdraft:${C}: d0ldd0ldd0ldd0ld -> b01tb01tb01tb01t`));
  assert.ok(r.plan.some((x) => x.startsWith('request to @ownbot from Asker One')));
  assert.ok(!r.plan.some((x) => x.startsWith(`owner:${C}`)), 'owner: already ownbot');
  // the name, its hold and the directory are listed too, with what they are now
  assert.ok(r.plan.includes('names: @presetbot -> @ownbot'));
  assert.ok(r.plan.includes('registry: name presetbot held for ownbot (bindings kept: web-fsecond1 still bound to presetbot)'));
  assert.ok(r.plan.includes('directory: presetbot removed (dir, dir:full, people index)'));
  assert.deepEqual(r.before.names, { shown: { presetbot: null }, byShown: { presetbot: null } });
  assert.deepEqual(r.before.fromHandle.status, { ok: true, retired: false });
  assert.deepEqual(r.before.fromHandle.bindings.map((b) => b.contact).sort(), [C, 'web-fsecond1'], 'as bound before the fold');
  assert.deepEqual(r.before.dir, { handle: 'presetbot', name: 'presetbot' });
  assert.ok(!kv.has('handles'), 'no name map written');
});

test('the fold moves the contact, the people waiting, the sources and the listings; @presetbot stays a name for @ownbot', async () => {
  const { kv, store, log, members, d } = await world();
  const r = await foldBot(d, { from: 'presetbot', to: 'ownbot', contact: C, dry: false });
  assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(r.ok, true);
  assert.equal((await store.call('ownerByContact', { contact: C })).handle, 'ownbot');
  // the name is held for @ownbot (nobody claims, imports or builds it); nothing revoked: its other account stays bound
  assert.deepEqual(await store.call('handleStatus', { handle: 'presetbot' }), { ok: true, retired: true, heldFor: 'ownbot' });
  assert.deepEqual((await store.call('bindingsOf', { handle: 'presetbot' })).bindings.map((b) => b.contact), ['web-fsecond1']);
  assert.equal((await store.call('importOwner', { identity: { id: 'feishu:app:newcomer', provider: 'feishu', contact: 'web-fnew0001', label: 'F' }, handle: 'presetbot' })).error, 'bot_retired');
  assert.ok(r.done.includes('names') && r.done.includes('hold') && r.done.includes('directory'));
  assert.equal(kv.get(`owner:${C}`), 'ownbot'); assert.equal(kv.get('ownerc:ownbot'), C);
  assert.equal(kv.get('ownerc:presetbot'), C, 'the old name still reaches them');
  assert.equal(kv.get(`imdraft:${C}`), 'b01tb01tb01tb01t');
  assert.deepEqual(JSON.parse(kv.get(`review:${C}`)), { handle: 'ownbot', at: 1, draft: 'b01tb01tb01tb01t' });
  assert.deepEqual(log.knocks, [['p-asker1', 'ownbot']]);
  assert.deepEqual(log.linked, [['ownbot', 'presetbot']]);
  assert.equal(kv.get('wanted:merged:presetbot'), 'ownbot');
  assert.equal(JSON.parse(kv.get('wanted:SPK9')).merged, 'ownbot'); assert.equal(JSON.parse(kv.get('wanted:OTHER1')).merged, undefined);
  assert.deepEqual(JSON.parse(kv.get('presets')), { keepme: { name: 'Keep' } }); assert.equal(log.presets, 1);
  assert.ok(!members['neurips-2026'].has('presetbot') && !members['aie-shanghai-2026'].has('presetbot') && members['neurips-2026'].has('ownbot'));
  assert.ok(!kv.has('connwait:presetbot') && !kv.has('connwait:presetbot:p-asker1'));
  assert.ok(r.done.includes('registry') && r.done.includes('requests:1') && r.done.includes('sources:2'));
  // again: nothing left to do for the contact; the listings stay as they are
  const again = await foldBot(d, { from: 'presetbot', to: 'ownbot', contact: C });
  assert.ok(!again.plan.some((x) => x.startsWith('registry') || x.startsWith('imdraft') || x.startsWith('presets')), again.plan.join('\n'));
});

test('a fold without a contact, or for someone who reached no one, takes the listing steps only', async () => {
  const { kv, store, d } = await world();
  const r = await foldBot(d, { from: 'presetbot', to: 'ownbot', dry: false });
  assert.equal(r.status, 200); assert.equal(r.before.registry, null);
  assert.equal((await store.call('ownerByContact', { contact: C })).handle, 'presetbot', 'no contact named: nobody moved');
  assert.equal(kv.get(`imdraft:${C}`), 'd0ldd0ldd0ldd0ld');
  assert.equal(kv.get('wanted:merged:presetbot'), 'ownbot');
});

test('refused without writing: another bot\'s contact, a registry that cannot be read, a retired or missing target, a second fold', async () => {
  let w = await world({ owner: 'thirdbot' });
  let r = await foldBot(w.d, { from: 'presetbot', to: 'ownbot', contact: C, dry: false });
  assert.deepEqual([r.status, r.error, r.owner], [409, 'contact_owns_another', 'thirdbot']); assert.deepEqual(w.writes, []);
  w = await world({ registryDown: true });
  r = await foldBot(w.d, { from: 'presetbot', to: 'ownbot', contact: C, dry: false });
  assert.equal(r.status, 503); assert.deepEqual(w.writes, []); assert.deepEqual(w.log.knocks, []);
  w = await world();
  await w.store.call('retireHandle', { handle: 'gonebot' });
  w.d.isBot = async () => true;
  assert.equal((await foldBot(w.d, { from: 'presetbot', to: 'gonebot', dry: false })).error, 'to_retired');
  assert.equal((await foldBot({ ...w.d, isBot: async () => false }, { from: 'presetbot', to: 'nobot', dry: false })).error, 'to_not_a_bot');
  assert.deepEqual(await foldBot({ ...w.d, isBot: async () => { throw new Error('storage unavailable'); } }, { from: 'presetbot', to: 'ownbot', dry: false }),
    { status: 503, error: 'profile_check_unavailable' });
  w.kv.set('wanted:merged:presetbot', 'thirdbot');
  assert.deepEqual([(await foldBot(w.d, { from: 'presetbot', to: 'ownbot', dry: false })).error], ['already_folded']);
  assert.equal((await foldBot(w.d, { from: 'ownbot', to: 'ownbot' })).status, 400);
  assert.deepEqual(w.writes, []);
});

test('POST /admin/fold is an admin route, refused before anything is read', async () => {
  const req = new Request('https://relay/admin/fold', { method: 'POST', body: JSON.stringify({ from: 'presetbot', to: 'ownbot' }) }), url = new URL(req.url);
  const match = matchAdminHttpRoute(req, url, {});
  assert.equal(match.route.id, 'admin.fold.post'); assert.equal(match.route.auth, 'admin');
  let built = 0;
  const json = (v, status = 200) => Response.json(v, { status });
  const res = await runRoute(match, req, url, { env: {}, json, foldDeps: () => { built++; return {}; } }, { admin: () => json({ error: 'unauthorized' }, 401) });
  assert.equal(res.status, 401); assert.equal(built, 0);
  assert.equal(matchAdminHttpRoute(new Request('https://relay/admin/fold'), new URL('https://relay/admin/fold'), {}), null, 'POST only');
  const { d } = await world();
  const ok = await runRoute(match, req, url, { env: {}, json, foldDeps: () => d }, { admin: () => null });
  const body = await ok.json();
  assert.equal(ok.status, 200); assert.equal(body.dry, true, 'dry unless dry: false'); assert.ok(!('status' in body));
});

test('after the fold every way in by @presetbot reaches @ownbot, and finding people lists the person once', async () => {
  const { kv, d } = await world();
  assert.equal((await foldBot(d, { from: 'presetbot', to: 'ownbot', contact: C, dry: false })).status, 200);
  const map = JSON.parse(kv.get('handles'));
  // ask_person @presetbot (a tool call's arguments go through resolveDeep), a knock to it, @presetbot in a message,
  // presetbot.and.bot and /a/presetbot: all @ownbot
  assert.deepEqual(resolveDeep({ handle: '@presetbot', question: 'what does @presetbot work on?' }, map), { handle: '@ownbot', question: 'what does @ownbot work on?' });
  assert.deepEqual(resolveDeep({ to: 'presetbot', note: 'hi' }, map), { to: 'ownbot', note: 'hi' });
  assert.equal(resolveHandle('＠PresetBot', map), 'ownbot');
  assert.equal(resolveUrl('https://presetbot.and.bot/', map), 'https://ownbot.and.bot/');
  assert.equal(resolveUrl('https://relay.and.bot/a/presetbot/card', map), 'https://relay.and.bot/a/ownbot/card');
  assert.equal(kv.get('wanted:merged:presetbot'), 'ownbot', 'a knock already on its way to @presetbot goes on to @ownbot');
  // @ownbot keeps its own name
  assert.equal(shownHandle('ownbot', map), 'ownbot'); assert.equal(map.shown.presetbot, undefined);
  // the directory people are found in: @presetbot gone from both copies, everyone else there
  for (const k of ['dir', 'dir:full']) assert.deepEqual(JSON.parse(kv.get(k)).map((x) => x.handle).sort(), ['alice', 'bob', 'carol', 'dave', 'ownbot'], k);
});

test('names the prepared bot went by come along; a name that is a third bot\'s is refused before anything is written', async () => {
  let w = await world({ names: { shown: { presetbot: 'shownname' }, byShown: { shownname: 'presetbot', oldname: 'presetbot' } } });
  const r = await foldBot(w.d, { from: 'presetbot', to: 'ownbot', dry: false });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.deepEqual(r.before.names, { shown: { presetbot: 'shownname' }, byShown: { presetbot: null, oldname: 'presetbot', shownname: 'presetbot' } });
  const map = JSON.parse(w.kv.get('handles'));
  for (const n of ['presetbot', 'shownname', 'oldname']) assert.equal(resolveHandle(n, map), 'ownbot', n);
  w = await world({ names: { shown: { thirdbot: 'presetbot' }, byShown: { presetbot: 'thirdbot' } } });
  const refused = await foldBot(w.d, { from: 'presetbot', to: 'ownbot', contact: C, dry: false });
  assert.deepEqual([refused.status, refused.error, refused.holder], [409, 'handle_taken', 'thirdbot']);
  assert.deepEqual(w.writes, []);
});
