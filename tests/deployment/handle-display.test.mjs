import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../../relink-relay/live/handles.js';
import { llm, wellFormed } from '../../relink-relay/live/model-client.js';

// A live bot renamed (11-05, the user: "handle 应该也只是它的一个字段吧？它本身应该是这个 bot 有一个单独的 ID 的呀"): the handle
// it was built with is its id for good, and the name it goes by is one KV map ("handles"). A rename writes that map and
// nothing else; every way in reads a name as the id, every way out shows the id as the name; nobody renamed: as before.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };

// ---- in-memory fakes: KV that records every write, bots that exist, the identity store's holds ----
function world({ dir = [], bots = ['tester', 'yipeng', 'alice'], owners = { 'web-owner1': 'tester', 'web-owner2': 'yipeng' }, kv = {}, held = {} } = {}) {
  const store = new Map(Object.entries({ dir: JSON.stringify(dir), ...kv })), writes = [], idCalls = [];
  const env = { RL: {
    get: async (k, t) => { const v = store.get(k); return v === undefined ? null : t === 'json' ? JSON.parse(v) : v; },
    put: async (k, v) => { writes.push(k); store.set(k, v); },
    delete: async (k) => { writes.push(`delete ${k}`); store.delete(k); }
  } };
  const holds = { ...held };
  // the _registry object's own storage: reads back what was written; every write recorded
  const regData = new Map(), regWrites = [];
  const reg = { get: async (k) => structuredClone(regData.get(k)), put: async (k, v) => { regWrites.push(k); regData.set(k, structuredClone(v)); }, writes: regWrites };
  const d = {
    reserved: (h) => ['admin', 'test', 'relay'].includes(h),
    isBot: async (h) => bots.includes(h),
    ownerOf: async (c) => owners[c] || null,
    identity: async (op, input) => {
      idCalls.push([op, input]);
      if (op === 'handleStatus') return { ok: true, retired: !!holds[input.handle], ...holds[input.handle]?.heldFor ? { heldFor: holds[input.handle].heldFor } : {} };
      if (op === 'bindingsOf') return { ok: true, bindings: input.handle === 'bound' ? [{ contact: 'x' }] : [] };
      if (op === 'holdHandle') {
        if (holds[input.handle] && holds[input.handle].heldFor !== input.for) return { ok: false, error: 'handle_taken' };
        holds[input.handle] = { heldFor: input.for };
        return { ok: true };
      }
      throw new Error(op);
    },
    // the registry's copy and its edit as index.js runs them (registryEdit "handles" / "shown")
    current: () => H.shownStored(reg, env.RL),
    edit: (id, to) => H.shownCommit(reg, env.RL, id, to)
  };
  return { env, d, store, writes, idCalls, holds, reg };
}
const reset = () => H.handlesSet(null);

test('nobody renamed: every way in and out gives back exactly what it was given', () => {
  reset();
  assert.equal(H.anyRenamed(), false);
  assert.equal(H.shownHandle('tester'), 'tester');
  assert.equal(H.resolveHandle('@Mingke'), '@Mingke');
  const t = '1. @tester Mingke Luo（Lab）\nhttps://tester.and.bot /a2a/tester {"handle":"tester"}';
  assert.equal(H.showText(t), t);
  assert.equal(H.resolveText(t), t);
  const o = { handle: 'tester', handles: ['tester'], text: '@tester' };
  assert.equal(H.showDeep(o), o);
  assert.equal(H.resolveDeep(o), o);
  assert.equal(H.resolveUrl('https://tester.and.bot/a/tester/card'), null);
  assert.equal(H.showBody('{"handle":"tester"}', true), '{"handle":"tester"}');
});

test('a rename writes the map "handles" only: no other KV key, no bot object; the identity store holds the new name', async () => {
  reset();
  const w = world();
  const r = await H.renameShown(w.env, { id: 'tester', to: '@Mingke', contact: 'web-owner1' }, w.d);
  assert.deepEqual({ ok: r.ok, id: r.id, from: r.from, handle: r.handle }, { ok: true, id: 'tester', from: 'tester', handle: 'mingke' });
  assert.deepEqual(w.writes, ['handles']);
  assert.deepEqual([...new Set(w.reg.writes)], ['handles']);
  assert.deepEqual(JSON.parse(w.store.get('handles')).shown, { tester: 'mingke' });
  assert.deepEqual(JSON.parse(w.store.get('handles')).byShown, { mingke: 'tester' });
  assert.deepEqual(w.idCalls.filter(([op]) => op === 'holdHandle'), [['holdHandle', { handle: 'mingke', for: 'tester' }]]);
  // the isolate's map is the new one at once
  assert.equal(H.shownHandle('tester'), 'mingke');
  reset();
});

test('only the contact that owns the bot (or the operator); taken and not valid are refused, nothing written', async () => {
  reset();
  const w = world({ dir: [{ handle: 'alice' }], kv: { 'unlisted:ghost': '{}', presets: JSON.stringify({ speaker1: {} }) }, held: { gone: {} } });
  assert.equal((await H.renameShown(w.env, { id: 'tester', to: 'mingke', contact: 'web-owner2' }, w.d)).error, 'not_owner');
  assert.equal((await H.renameShown(w.env, { id: 'tester', to: 'mingke', contact: '' }, w.d)).error, 'not_owner');
  // KV ownerc:<id> is an owner too
  w.store.set('ownerc:tester', 'web-other');
  assert.equal((await H.renameShown(w.env, { id: 'tester', to: 'mingke9', contact: 'web-other', }, w.d)).ok, true);
  w.writes.length = 0;
  for (const [to, why] of [['alice', 'dir'], ['ghost', 'unlisted'], ['speaker1', 'preset'], ['yipeng', 'bot'], ['gone', 'retired'], ['bound', 'bound']]) {
    const r = await H.renameShown(w.env, { id: 'tester', to, contact: 'web-owner1' }, w.d);
    assert.equal(r.error, 'handle_taken', to);
    assert.equal(r.why, why, to);
  }
  for (const to of ['x', 'Has Space', '9abc', 'admin', 'test']) assert.equal((await H.renameShown(w.env, { id: 'tester', to, contact: 'web-owner1' }, w.d)).error, 'bad_handle', to);
  assert.equal((await H.renameShown(w.env, { id: 'nobody', to: 'fresh', admin: true }, w.d)).error, 'not_found');
  assert.deepEqual(w.writes, []);
  reset();
});

test('the same rename again changes nothing; back to an earlier name or the id is allowed; nobody else takes an old one', async () => {
  reset();
  const w = world();
  const own = { contact: 'web-owner1' };
  await H.renameShown(w.env, { id: 'tester', to: 'mingke', ...own }, w.d);
  w.writes.length = 0;
  const again = await H.renameShown(w.env, { id: 'tester', to: 'mingke', ...own }, w.d);
  assert.equal(again.same, true);
  assert.deepEqual(w.writes, []);
  // by the name it goes by, too
  assert.equal((await H.renameShown(w.env, { id: 'mingke', to: 'mingke', ...own }, w.d)).same, true);
  await H.renameShown(w.env, { id: 'mingke', to: 'mkl', ...own }, w.d);
  assert.deepEqual(JSON.parse(w.store.get('handles')).byShown, { mingke: 'tester', mkl: 'tester' });
  // someone else cannot take a name tester went by
  const other = await H.renameShown(w.env, { id: 'yipeng', to: 'mingke', contact: 'web-owner2' }, w.d);
  assert.equal(other.error, 'handle_taken');
  assert.equal(other.why, 'shown');
  // back to the earlier name: its own, allowed
  assert.equal((await H.renameShown(w.env, { id: 'tester', to: 'mingke', ...own }, w.d)).ok, true);
  assert.equal(H.shownHandle('tester'), 'mingke');
  // back to the handle it was built with: no entry in shown, the names it went by stay its own
  const back = await H.renameShown(w.env, { id: 'tester', to: 'tester', ...own }, w.d);
  assert.equal(back.ok, true);
  const m = JSON.parse(w.store.get('handles'));
  assert.deepEqual(m.shown, {});
  assert.deepEqual(m.byShown, { mingke: 'tester', mkl: 'tester' });
  assert.equal(H.shownHandle('tester'), 'tester');
  assert.equal(H.resolveHandle('mkl'), 'tester');
  // every write was the one map
  assert.ok(w.writes.every((k) => k === 'handles'));
  assert.ok(w.reg.writes.every((k) => k === 'handles'));
  reset();
});

test('ways in: an @mention, the address, /a/ and /a2a/, the admin path, tool calls: the new and the old name reach the same bot', () => {
  H.handlesSet({ shown: { tester: 'mkl' }, byShown: { mingke: 'tester', mkl: 'tester' } });
  try {
    assert.equal(H.resolveText('想认识 @mingke 和 @MKL，还有 @tester'), '想认识 @tester 和 @tester，还有 @tester');
    assert.equal(H.resolveText('mail a@mingke.com, see @mingkeluo'), 'mail a@mingke.com, see @mingkeluo');
    assert.equal(H.resolveUrl('https://mingke.and.bot/.well-known/agent-card.json'), 'https://tester.and.bot/.well-known/agent-card.json');
    assert.equal(H.resolveUrl('https://mkl.and.bot/'), 'https://tester.and.bot/');
    assert.equal(H.resolveUrl('https://relay.and.bot/a/mkl/ask'), 'https://relay.and.bot/a/tester/ask');
    assert.equal(H.resolveUrl('https://relay.and.bot/a2a/mingke'), 'https://relay.and.bot/a2a/tester');
    assert.equal(H.resolveUrl('https://relay.and.bot/admin/profile/mkl'), 'https://relay.and.bot/admin/profile/tester');
    assert.equal(H.resolveUrl('https://relay.and.bot/a/tester/card'), null);
    assert.equal(H.resolveUrl('https://relay.and.bot/a/yipeng/card'), null);
    assert.equal(H.resolveUrl('https://admin.and.bot/', H.handlesNow(), (h) => h === 'admin'), null);
    assert.deepEqual(H.resolveDeep({ handle: 'mkl', handles: ['@mingke', 'yipeng'], question: '问问 @mkl 做什么', n: 2 }), { handle: 'tester', handles: ['@tester', 'yipeng'], question: '问问 @tester 做什么', n: 2 });
    assert.equal(H.resolveHandle('@MKL'), 'tester');
    assert.equal(H.resolveHandle('mkl.and.bot'), 'tester');
    assert.equal(H.resolveHandle('yipeng'), 'yipeng');
  } finally { reset(); }
});

test('ways out: lists, cards, prompts, addresses and the agent card show the name it goes by now', async () => {
  H.handlesSet({ shown: { tester: 'mingke' }, byShown: { mingke: 'tester' } });
  try {
    // a people list, a roster line for the model, a card footer, an address, a JSON handle field
    assert.equal(H.showText('1. @tester Mingke Luo（Lab）\n@yipeng Yipeng'), '1. @mingke Mingke Luo（Lab）\n@yipeng Yipeng');
    assert.equal(H.showText('<span>@tester</span><meta content="@tester">'), '<span>@mingke</span><meta content="@mingke">');
    assert.equal(H.showText('https://tester.and.bot · relay.and.bot/a/tester/card · /a2a/tester'), 'https://mingke.and.bot · relay.and.bot/a/mingke/card · /a2a/mingke');
    // not a handle: an email, a longer handle, a word
    assert.equal(H.showText('a@tester.com @testers the tester'), 'a@tester.com @testers the tester');
    // the agent card (index.js card()) as it is served
    const card = new Function('__name', `${cut('function card(p, url, env) {', '__name(card, "card")')}\nreturn card;`)(() => {});
    const out = JSON.parse(H.showBody(JSON.stringify(card({ handle: 'tester', name: 'Mingke Luo' }, new URL('https://relay.and.bot/a/tester/card'))), true));
    assert.equal(out['x-andbot'].handle, 'mingke');
    assert.equal(out.supportedInterfaces[0].url, 'https://relay.and.bot/a2a/mingke');
    const local = card({ handle: 'tester', name: 'Fixture' }, new URL('http://tester.localhost/card'), { INTERCONTEXT_NETWORK: 'off', SELF_ORIGIN: 'http://localhost:8884' });
    assert.equal(local.supportedInterfaces[0].url, 'http://localhost:8884/a2a/tester');
    assert.equal(local.provider.url, 'http://localhost:8884');
    assert.match(local.securitySchemes.bearer.description, /localhost:8884/);
    // a Feishu card, a web chat line, a people result with handle fields
    assert.deepEqual(H.showDeep({ elements: [{ tag: 'div', text: { content: '@tester 在找人' } }] }), { elements: [{ tag: 'div', text: { content: '@mingke 在找人' } }] });
    assert.deepEqual(H.showDeep({ type: 'part', text: '1. @tester' }), { type: 'part', text: '1. @mingke' });
    assert.deepEqual(H.showDeep({ people: [{ handle: 'tester', name: 'M' }, { handle: 'yipeng' }], handles: ['tester'] }), { people: [{ handle: 'mingke', name: 'M' }, { handle: 'yipeng' }], handles: ['mingke'] });
    // what the model reads (wellFormed) shows the name; its words come back as the id (resolveText)
    assert.equal(wellFormed([{ role: 'user', content: 'PEOPLE IN REACH:\n@tester Mingke' }])[0].content, 'PEOPLE IN REACH:\n@mingke Mingke');
    const model = { chat: async ({ messages }) => {
      assert.equal(messages[0].content, 'Ask @mingke');
      return { ok: true, text: '@mingke replied' };
    } };
    assert.equal(await llm({ BIO_LLM: model }, [{ role: 'user', content: 'Ask @tester' }]), '@tester replied');
    assert.equal(H.resolveText('{"calls":[{"tool":"ask_person","args":{"handle":"mingke"}}]}'), '{"calls":[{"tool":"ask_person","args":{"handle":"tester"}}]}');
  } finally { reset(); }
});

test('the relay is wired: every model call, every app\'s send, the worker\'s door, the harness\'s tool calls, the registry edit', () => {
  assert.match(src, /const args = resolveDeep\(c\.args/);
  assert.match(src, /async inboundTurn\(contact, text, threadRef, onPart, att = \[\], sender = null, onStatus\) \{\n    \/\/ [^\n]*\n    await handlesLoad\(this\.env\);\n    text = resolveText\(text\);/);
  for (const re of [/text: imHide\(showText\(urlSpace\(zhPunct\(text\)\)\)\)\.slice\(0, 3800\)/,
    // (iMessage's rich-text send: tests/deployment/loop-outbox.test.mjs, from instant/loop.js)
    /content = imHide\(showText\(String\(content\)\)\);\n    await this\.wecomEnsure\(\);/, /return \{ parts: parts\.map\(\(t\) => showText\(t\)\), reply: showText\(r\?\.reply \|\| ""\) \};/])
    assert.match(src, re);
  assert.match(src, /const moved = resolveUrl\(req\.url, hm, \(h\) => RESERVED\.has\(h\)\);/);
  assert.match(src, /current: \(\) => doStub\(env\.PERSON, "_registry"\)\.registryEdit\("handles", \{\}\),/);
  // every relay config bundles the module (11-05 staging: No such module "handles.js")
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /globs = \[[^\]]*"handles\.js"/, f);
  const im = readFileSync(new URL('../../relink-relay/live/identity-im.js', import.meta.url), 'utf8');
  assert.match(im, /await handlesLoad\(env\);\n  text = imHide\(showText\(text\)\);/);
});

test('the worker\'s door: answers to people and agents show names, the relay\'s own plumbing keeps ids', async () => {
  H.handlesSet({ shown: { tester: 'mingke' }, byShown: { mingke: 'tester' } });
  try {
    const part = cut('var SHOWN_IN = ', '// what the matching job (match.js)');
    const { shownRequest, shownResponse } = new Function('__name', 'resolveDeep', 'showBody', `${part}\nreturn { shownRequest, shownResponse };`)(() => {}, H.resolveDeep, H.showBody);
    const j = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    assert.equal(await (await shownResponse('/a/tester/card', j({ handle: 'tester' }))).text(), '{"handle":"mingke"}');
    assert.equal(await (await shownResponse('/d/abc', new Response('<span>@tester</span>', { headers: { 'content-type': 'text/html' } }))).text(), '<span>@mingke</span>');
    assert.equal(await (await shownResponse('/admin/profile/tester', j({ handle: 'tester' }))).text(), '{"handle":"tester"}');
    assert.equal(await (await shownResponse('/identity/session', j({ handle: 'tester' }))).text(), '{"handle":"tester"}');
    const rq = await shownRequest(new Request('https://relay.and.bot/a/tester/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: '@mingke 在做什么', about: ['mingke'] }) }));
    assert.deepEqual(await rq.json(), { question: '@tester 在做什么', about: ['tester'] });
    // a webhook's body is never touched (its signature is over the bytes)
    const hook = new Request('https://relay.and.bot/feishu', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"t":"@mingke"}' });
    assert.equal(await shownRequest(hook), hook);
  } finally { reset(); }
});

test('renames seconds apart while KV still has an old copy: each is done on the registry\'s own copy, the answer is what it stored', async () => {
  reset();
  const w = world({ bots: ['simtess', 'yipeng'], owners: { 'web-sim1': 'simtess' } });
  // KV lags: every read of "handles" gives what it held before the first rename (nothing)
  const get = w.env.RL.get;
  w.env.RL.get = async (k, t) => k === 'handles' ? null : get(k, t);
  const own = { contact: 'web-sim1' };
  const stored = async () => (await H.shownStored(w.reg, w.env.RL));
  const b = await H.renameShown(w.env, { id: 'simtess', to: 'tessm2', ...own }, w.d);
  assert.deepEqual([b.ok, b.from, b.handle, !!b.same], [true, 'simtess', 'tessm2', false]);
  const c = await H.renameShown(w.env, { id: 'simtess', to: 'tessmao', ...own }, w.d);
  assert.deepEqual([c.ok, c.from, c.handle, !!c.same], [true, 'tessm2', 'tessmao', false]);
  assert.deepEqual((await stored()).shown, { simtess: 'tessmao' });
  assert.deepEqual((await stored()).byShown, { tessm2: 'simtess', tessmao: 'simtess' });
  // the same again: same, nothing written
  const n = w.reg.writes.length;
  const again = await H.renameShown(w.env, { id: 'simtess', to: 'tessmao', ...own }, w.d);
  assert.equal(again.same, true);
  assert.equal(w.reg.writes.length, n);
  // by the old name, to the name it goes by: same too
  assert.equal((await H.renameShown(w.env, { id: 'tessm2', to: 'tessmao', ...own }, w.d)).same, true);
  // back to the id
  const a = await H.renameShown(w.env, { id: 'tessmao', to: 'simtess', ...own }, w.d);
  assert.deepEqual([a.ok, a.from, a.handle], [true, 'tessmao', 'simtess']);
  assert.deepEqual((await stored()).shown, {});
  assert.deepEqual((await stored()).byShown, { tessm2: 'simtess', tessmao: 'simtess' });
  // and on again: shown holds the name it goes by now
  await H.renameShown(w.env, { id: 'simtess', to: 'tessm2', ...own }, w.d);
  assert.deepEqual((await stored()).shown, { simtess: 'tessm2' });
  // the published copy is the stored one
  assert.deepEqual(JSON.parse(w.store.get('handles')), await stored());
  reset();
});

test('two renames at once go through the registry one at a time: neither is lost', async () => {
  reset();
  const w = world({ bots: ['simtess', 'yipeng'], owners: { 'web-sim1': 'simtess', 'web-y': 'yipeng' } });
  // the registry's queue: one edit after another (registryEdit's this.edits chain)
  let q = Promise.resolve();
  const edit = w.d.edit;
  w.d.edit = (id, to) => (q = q.then(() => edit(id, to)));
  await Promise.all([H.renameShown(w.env, { id: 'simtess', to: 'tessa', contact: 'web-sim1' }, w.d), H.renameShown(w.env, { id: 'yipeng', to: 'yip', contact: 'web-y' }, w.d)]);
  assert.deepEqual((await H.shownStored(w.reg, w.env.RL)).shown, { simtess: 'tessa', yipeng: 'yip' });
  reset();
});
