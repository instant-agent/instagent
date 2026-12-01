import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-25, the user (through testing): "这个真实身份在staging里面就是可以真实绑定的，不是访客啊，测试环境要支持这种替身真实对话才能
// 真的测到". A stand-in: a test session bound to a member for a whole conversation, answered as that member would be;
// what would reach anyone is recorded in the stand-in's own thread, never sent.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const body = (head) => { const a = src.indexOf(`\n  ${head}`); assert.ok(a > 0, head); const b = src.indexOf('\n  }\n', a); return src.slice(src.indexOf('{\n', a) + 1, b); };
const AsyncFunction = (async () => {}).constructor;

function thread(env = { RELAY_ENV: 'staging' }, pairState = null) {
  env = { RL: { get: async () => null, put: async () => {} }, ...env };
  const kv = new Map(), waits = [], puts = [];
  const t = {
    env, _tr: { held: [] }, _fx: null,
    ctx: { storage: { get: async (k) => kv.get(k), put: async (k, v) => { kv.set(k, structuredClone(v)); } }, waitUntil: (p) => waits.push(p) },
  };
  const deps = {
    AS_OF: new Map(), resolveHandle: (h) => h, connPair: (a, b) => [a, b].sort().join('|'),
    doStub: () => ({ connGet: async () => pairState, connKnock: async () => { puts.push('connKnock'); return {}; } }),
    presetFacts: async () => ({ name: 'Preset Person', talk: 'T', links: [] }), presetHeld: (f) => `held for ${f.name}`,
  };
  const names = Object.keys(deps), vals = Object.values(deps);
  t.asBegin = new AsyncFunction(...names, 'contact', 'h', 'standin = false', body('async asBegin(contact, h, standin = false) {')).bind(t, ...vals);
  t.standinFx = new Function(...names, 'tool', 'a', 'more = {}', body('standinFx(tool, a, more = {}) {')).bind(t, ...vals);
  t.standinKnock = new AsyncFunction(...names, 'me', 'to', 'note', 'zh', 'say', 'opt', 'name', 'pre', body('async standinKnock(me, to, note, zh, say, opt, name, pre) {')).bind(t, ...vals);
  return { t, kv, waits, puts, deps };
}

test('a stand-in is bound to its thread for good: one member, always as a stand-in, test environment only', async () => {
  const { t, kv } = thread();
  assert.equal(await t.asBegin('web-s1', 'olaahmad-a116309', true), true);
  assert.deepEqual([t._as, t._standin, kv.get('standin').handle], ['olaahmad-a116309', true, 'olaahmad-a116309']);
  // another member, or a plain view, on that thread: refused
  assert.equal(await t.asBegin('web-s1', 'someoneelse', true), false);
  assert.equal(await t.asBegin('web-s1', 'olaahmad-a116309', false), false);
  assert.equal(await t.asBegin('web-s1', 'olaahmad-a116309', true), true);
  // production never
  const p = thread({ RELAY_ENV: 'production' });
  assert.equal(await p.t.asBegin('web-s1', 'olaahmad-a116309', true), false);
  assert.equal(p.kv.has('standin'), false);
  // a plain view leaves no stand-in mark
  const v = thread();
  assert.equal(await v.t.asBegin('web-s2', 'mira', false), true);
  assert.deepEqual([v.t._standin, v.kv.has('standin')], [undefined, false]);
});

test("a stand-in's request to meet is recorded and answered as a sent one; the pair is never written", async () => {
  const { t, kv, waits, puts } = thread();
  await t.asBegin('web-s1', 'ola', true);
  const said = [], say = (m) => said.push(m), me = { pk: 'ola', handle: 'ola' };
  await t.standinKnock(me, 'tess', 'Could we talk about agents?', false, say, {}, 'Tess Target', false);
  assert.equal(said[0], 'Sent to Tess Target, with what you said: "Could we talk about agents?". I\'ll tell you when they accept.');
  await Promise.all(waits);
  assert.deepEqual(kv.get('standin:fx').map((x) => [x.tool, x.to, x.note]), [['knock', 'tess', 'Could we talk about agents?']]);
  assert.deepEqual(t._tr.effects.map((x) => [x.tool, x.to]), [['knock', 'tess']]);
  // the one message before they accept is used: a second note is refused as the pair would, a bare repeat says waiting
  await t.standinKnock(me, 'tess', 'One more thing', false, say, {}, 'Tess Target', false);
  assert.match(said[1], /you can leave one message, and it's already with your request/);
  await t.standinKnock(me, 'tess', '', false, say, { ctx: true }, 'Tess Target', false);
  assert.equal(said[2], "You already asked Tess Target; I'll tell you when they accept.");
  // a request without words, then words: left with it
  await t.standinKnock(me, 'una', 'what they said when setting up', false, say, { ctx: true }, 'Una', false);
  assert.equal(said[3], "Sent to Una. I'll tell you when they accept.");
  await Promise.all(waits);
  await t.standinKnock(me, 'una', 'Hello Una', false, say, {}, 'Una', false);
  assert.equal(said[4], 'Left for Una: "Hello Una". That\'s the last one before they accept.');
  // someone preset: held, as a real one is
  await t.standinKnock(me, 'pre', 'hi', false, say, {}, 'Pre', true);
  assert.equal(said[5], 'held for Preset Person');
  assert.deepEqual(puts, []);
  // really connected already: said as it is read, nothing recorded
  const o = thread({ RELAY_ENV: 'staging' }, { state: 'open' });
  await o.t.asBegin('web-s3', 'ola', true);
  const s2 = [], told = [];
  // with words for them: those words go as said, the way tell passes them on (11-27 walk: "@qa-sim-yusen We keep
  // memory…" heard "tell me what to say" and went nowhere)
  o.t.connTell = async (m, to, text) => { told.push([to, text]); };
  await o.t.standinKnock(me, 'tess', 'hi', true, (m) => s2.push(m), {}, 'Tess', false);
  assert.deepEqual([told, s2], [[['tess', 'hi']], []]);
  // nothing to say: told they can talk
  await o.t.standinKnock(me, 'tess', '', true, (m) => s2.push(m), { ctx: true }, 'Tess', false);
  assert.match(s2[0], /你们已经接通了/);
  assert.deepEqual(o.t._fx, []);
});

test('only reading tools run in a stand-in; the rest is recorded, also a tool nobody listed; the model is not told it is a test', () => {
  const READ = new RegExp(src.match(/var STANDIN_READ = \/(.+)\/;/)[1]), REC = new RegExp(src.match(/var STANDIN_REC = \/(.+)\/;/)[1]);
  for (const tool of ['find_people', 'ask_person', 'programme', 'about_service']) assert.ok(READ.test(tool), tool);
  for (const tool of ['knock', 'tell', 'share_contact']) assert.ok(REC.test(tool) && !READ.test(tool), tool);
  for (const tool of ['knock_answer', 'withdraw', 'block', 'end_chat', 'setup_add', 'set_reach', 'want', 'answer_cards', 'tell_table', 'show_more', 'talk_vote', 'a_tool_added_next_month']) assert.ok(!READ.test(tool) && !REC.test(tool), tool);
  assert.ok(src.includes('if (this._standin && !STANDIN_READ.test(tool) && !STANDIN_REC.test(tool)) {'));
  assert.ok(src.includes('if (this._as && !this._standin && AS_DRY.test(tool)) {'), 'the plain view keeps its own wording');
  // the three recorded tools stop where they would have sent
  assert.ok(src.includes('if (this._standin) return this.standinKnock(me, to, note, zh, say, opt, name, pre);'));
  assert.ok(src.indexOf('if (this._standin) return this.standinKnock(') < src.indexOf('const r = await pair.connKnock(me.pk, to, note, who, null, pre ? PRESET_HOLD : 0, !opt.ctx);'));
  assert.ok(src.includes('if (this._standin) { this.standinFx("tell", { to }, { text: String(text || "").slice(0, 400) });'));
  assert.ok(src.includes('if (this._standin) { this.standinFx("share_contact", { to }, { kind });'));
  // the entry: the ops key and as, test environment; a stand-in session answers nobody else
  assert.ok(src.includes('const standin = !!asH && (b?.standin === true || req.headers.get("x-standin") === "1");'));
  assert.ok(src.includes('if (env.RELAY_ENV === "staging" && !asH && await t.standinOf().catch(() => null)) return { reply: "this session is a stand-in'));
  assert.ok(src.includes('...this._standin ? { stand_in: true, effects: [] } : {} };'));
});

// 11-25, testing's first stand-in pass: the knocks were recorded, but the stream wrote the trace with a fixed list of
// keys, so stand_in and effects never arrived and a recorded request could not be told from a sent one.
test('the stream carries stand_in and effects to the test, and nothing of the kind for an ordinary turn', async () => {
  const { streamWebChat } = await import('../../relink-relay/live/instant/web-chat-stream.js');
  const lines = async (trace) => {
    const waits = [];
    const res = streamWebChat({ waitUntil: (p) => waits.push(p) }, { text: 'Knock Keming Wu for me', staging: true, headers: {}, run: async () => ({ reply: 'Sent to Keming Wu.', to: 'find', layer: 'harness', trace }) });
    const text = await res.text();
    await Promise.all(waits);
    return text.trim().split('\n').map((l) => JSON.parse(l));
  };
  const fx = [{ tool: 'knock', to: 'kemingwu-a530315', args: '{"to":"kemingwu-a530315"}' }];
  const t = (await lines({ at: 'x', said: 'Knock', t0: Date.now(), steps: [], held: [], as: 'zuhaoyang', stand_in: true, effects: fx })).find((e) => e.type === 'trace');
  assert.deepEqual([t.as, t.stand_in, t.effects], ['zuhaoyang', true, fx]);
  const plain = (await lines({ at: 'x', said: 'hi', t0: Date.now(), steps: [], held: [], as: null })).find((e) => e.type === 'trace');
  assert.ok(!('stand_in' in plain) && !('effects' in plain));
});
