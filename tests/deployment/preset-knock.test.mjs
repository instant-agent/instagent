import './log-test-context.mjs';
import test from 'node:test';
import { ConnectionPair, connOpenSay } from '../../relink-relay/live/network/connection.js';
import assert from 'node:assert/strict';
import { live } from './support/live-modules.mjs';
import { readFileSync } from 'node:fs';
// relay code cut from index.js runs without its imports: the quiet check it calls (instant/flags.js)
import { isQuiet as __isQuiet } from '../../relink-relay/live/instant/flags.js';
const { presetHeld, presetHeldInfo } = await live('context/presets.js');
globalThis.isQuiet = __isQuiet;

// a request to meet someone preset (a speaker's bot made from public material, not taken up yet) is held for them and
// reaches them when they take up their bot (11-05, the user: "需要等他那边也接收到并同意，才能对话"). Read out of the relay
// bundle (relink-relay/live/index.js) and run with stand-ins.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const __name = (f) => f;
const method = (name, next) => `(() => { const connHi = async () => ({});\nreturn ${cut(`  async ${name}(`, `  ${next}`).replace(new RegExp(`^  async ${name}\\(`), 'async function (')}; })()`;
const connPart = cut('var connDesc = ', '// "@ivan", "ivanburazin"');
const C = new Function('__name', `${connPart}\n${cut('var connFrom = ', '\n')}\nreturn { connDesc, connName, connFrom };`)(__name);
const H = { presetHeld, presetHeldInfo };
const HOLD = new Function(`${cut('var PRESET_HOLD = ', '\n')}\nreturn PRESET_HOLD;`)();
const facts = { handle: 'ailingteng', name: 'Ailing Teng', talk: ['11/5 13:45 主会场: Agents in production'], links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/in/x' }] };

// connKnockSend with stand-ins: what was stored, held, pushed, said and reported
const sendRun = async ({ preset, r = { knocked: true }, sink = false, note = '想聊聊 agent 评测' }) => {
  const calls = { knock: [], wait: [], push: [], said: [], got: [] };
  const pair = { connKnock: async (...a) => { calls.knock.push(a); return r; }, connSet: async () => ({}) };
  const fn = new Function('connOpenSay', '__name', 'connPair', 'doStub', 'connMode', 'connZh', 'connDesc', 'connPush', 'connWait', 'presetOf', 'presetFacts', 'presetHeld', 'PRESET_HOLD',
    `return ${method('connKnockSend', 'async connAnswer(')}`)(
    connOpenSay, __name, (a, b) => [a, b].sort().join('|'), () => pair, async () => 'ask', async () => true, C.connDesc,
    async (env, to, line, pend) => { calls.push.push({ to, line, pend }); return 'pushed'; }, async (env, to, from, ttl) => { calls.wait.push({ to, from, ttl }); },
    async (env, h) => preset && h === 'ailingteng' ? { node: 'aie-shanghai-2026', name: 'Ailing Teng' } : null, async () => facts, H.presetHeld, HOLD);
  const self = { env: { CONTACT: {}, RL: { get: async (k) => k === 'dir' ? [{ handle: 'ailingteng', name: 'Ailing Teng' }, { handle: 'yipeng', name: 'Yi Peng' }] : null, put: async () => {} } }, connCard: (w, n) => `card ${n}` };
  const me = { pk: 'c:+8613800000000', handle: null, contact: '+8613800000000', name: '参会者 0000', aff: '', own: '小王' };
  await fn.call(self, me, preset ? 'ailingteng' : 'yipeng', note, true, (m) => calls.said.push(m), false, sink ? { sink: (x) => calls.got.push(x) } : {});
  return calls;
};

test('a knock to someone preset is stored as a knock, held for them past the event, and the asker is told it waits for their yes', async () => {
  const c = await sendRun({ preset: true });
  assert.equal(c.knock.length, 1);
  assert.equal(c.knock[0][1], 'ailingteng');
  assert.equal(c.knock[0][2], '想聊聊 agent 评测');
  assert.equal(c.knock[0][5], HOLD);
  assert.ok(HOLD >= 14 * 864e5);
  assert.deepEqual(c.wait, [{ to: 'ailingteng', from: 'c:+8613800000000', ttl: HOLD }]);
  // nothing goes to the preset bot itself
  assert.deepEqual(c.push, []);
  assert.equal(c.said.length, 1);
  assert.match(c.said[0], /^等 Ailing Teng 收到并同意后，你们就可以直接对话，TA 同意了我会告诉你。/);
  assert.match(c.said[0], /也可以到时候当面聊。/);
  assert.doesNotMatch(c.said[0], /转给|转达|已送达|已发|传话/);
  assert.match(c.said[0], /11\/5 13:45 主会场/);
  assert.doesNotMatch(c.said[0], /没法|不能|无法|没加入|还没加入|联系不上/);
});

test('through the harness the model gets the facts (held, delivered on joining, a yes before talking), never "nothing is passed"', async () => {
  const c = await sendRun({ preset: true, sink: true });
  assert.deepEqual(c.said, []);
  assert.equal(c.got.length, 1);
  assert.equal(c.got[0].kind, 'held');
  assert.equal(c.got[0].again, false);
  assert.deepEqual(c.got[0].talk, facts.talk);
  const info = H.presetHeldInfo('ailingteng', c.got[0], '想聊聊 agent 评测');
  assert.match(info, /^Kept: the request to meet @ailingteng \(Ailing Teng\), with the asker's words, reaches Ailing Teng/);
  assert.match(info, /once Ailing Teng receives it and agrees/);
  assert.match(info, /Never say it was sent, forwarded or passed on, and never say it was not or cannot be/);
  assert.doesNotMatch(info, /^Passed on|Tell the asker[^.]*has been passed on/);
  assert.match(info, /11\/5 13:45/);
  // a second knock says it was passed on before
  const again = await sendRun({ preset: true, sink: true, r: { already: 'knock' } });
  assert.equal(again.got[0].again, true);
  assert.match(H.presetHeldInfo('ailingteng', again.got[0], ''), /already kept from before/);
  // the old line is gone from the harness: knock, tell and share_contact no longer drop the request
  const hconn = cut('  async hConn(', '  cardNote(');
  assert.doesNotMatch(hconn, /nothing is passed to them/);
  // 11-23 (the user: one message before they are connected, "内容是什么都行，包括邮箱"): tell and share_contact before a
  // chat is open, preset or not, are that message, sent with the request
  assert.match(hconn, /if \(tool === "tell" \|\| tool === "share_contact"\) \{/);
  assert.match(hconn, /cs\?\.state !== "open" && String\(a\.text \|\| a\.value \|\| ""\)\.trim\(\)\) \{ tool = "knock"; a = \{ \.\.\.a, note: String\(a\.text \|\| a\.value \|\| ""\) \}; \}/);
  assert.doesNotMatch(hconn, /a contact goes to \$\{f\.name\} only once they accept/);
});

test('a knock to someone not preset is unchanged: pushed as a card with the usual expiry, nothing held', async () => {
  const c = await sendRun({ preset: false });
  assert.equal(c.knock.length, 1);
  assert.equal(c.knock[0][5], 0);
  assert.deepEqual(c.wait, []);
  assert.equal(c.push.length, 1);
  assert.equal(c.push[0].to, 'yipeng');
  assert.equal(c.push[0].pend.kind, 'knock');
  assert.match(c.said[0], /^已送达给 Yi Peng/);
});

test('connKnock keeps a held request for its own time, any other for CONN_TTL', async () => {
  const CONN_TTL = 7 * 864e5;
  // (pulse: the ops board's "conn" row, 11-05)
  const mk = () => {
    const records = new Map();
    return new ConnectionPair({ get: (k) => records.get(k), put: (k, v) => records.set(k, v) }, async () => {});
  };
  const t0 = Date.now();
  const a = await mk().knock('c:x', 'ailingteng', 'hi', {}, null, HOLD);
  assert.ok(a.c.expires >= t0 + HOLD);
  const b = await mk().knock('c:x', 'yipeng', 'hi', {});
  assert.ok(b.c.expires < t0 + CONN_TTL + 5e3 && b.c.expires >= t0 + CONN_TTL);
});

// the held list (connwait), a pair record per request, and the owner's thread, all stand-ins
const world = () => {
  const kv = new Map(), pairs = new Map(), delivered = [];
  const RL = { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
  const thread = { talkZh: async () => true, connCard: async (w, note) => `有人想认识你：${C.connDesc(w, true)}\n「${note}」`, connDeliver: async (c, text, pend) => { delivered.push({ c, text, pend }); return 'sent'; } };
  const doStub = (ns, name) => name.startsWith('conn|') ? { connGet: async () => pairs.get(name.slice(5)) || null } : thread;
  return { kv, pairs, delivered, env: { RL, CONTACT: {} }, doStub, thread };
};

test('taking up the bot: the held request comes to the owner as a knock card, kept as pending, and the list is cleared', async () => {
  const w = world();
  const K = new Function('__name', 'connPair', 'doStub', 'connThread', `${cut('// One key per sender (connwait:', '// what handles.js needs from here')}\nreturn { connWait, connWaiting, connWaitClear, connHeldFlush };`)(
    __name, (a, b) => [a, b].sort().join('|'), w.doStub, () => w.thread);
  await K.connWait(w.env, 'ailingteng', 'c:+8613800000000', HOLD);
  const pair = ['ailingteng', 'c:+8613800000000'].sort().join('|');
  w.pairs.set(pair, { state: 'knock', from: 'c:+8613800000000', to: 'ailingteng', note: '想聊聊 agent 评测', expires: Date.now() + HOLD, who: { 'c:+8613800000000': { name: '参会者 0000', own: '小王' } } });
  // no owner contact yet: nothing goes, nothing is cleared
  assert.equal(await K.connHeldFlush(w.env, 'ailingteng', ''), 0);
  assert.deepEqual(await K.connWaiting(w.env, 'ailingteng'), ['c:+8613800000000']);
  // the build's contact (andbot-join, after the "you're connected" line)
  assert.equal(await K.connHeldFlush(w.env, 'ailingteng', '+8613900000000'), 1);
  assert.equal(w.delivered.length, 1);
  assert.equal(w.delivered[0].c, '+8613900000000');
  assert.deepEqual(w.delivered[0].pend, { pair, other: 'c:+8613800000000', kind: 'knock' });
  assert.match(w.delivered[0].text, /有人想认识你：小王（还没有自己的 bot）\n「想聊聊 agent 评测」/);
  assert.deepEqual(await K.connWaiting(w.env, 'ailingteng'), []);
  // a knock delivered with pend kind "knock" is what conn:pending keeps, for knock_answer (connSend)
  assert.match(cut('  async connSend(', '  async '), /if \(pend\?\.kind === "knock"\) \{ const p = \(await this\.ctx\.storage\.get\("conn:pending"\)/);
  // the relay's /admin/list flushes it, and andbot-join calls that once a claimed bot is built
  assert.match(join, /meta\.role\.handle === b\.handle && !b\.unlisted && !b\.joined\) \{\n\s+try \{ await admin\(this\.env, "POST", `\/admin\/list\/\$\{b\.handle\}\?node=\$\{encodeURIComponent\(b\.node \|\| "aie-shanghai-2026"\)\}`, \{ contact: b\.contact \|\| "" \}\)/);
});

test('the speaker accepts the held request as any knock, and the asker is told', async () => {
  const set = [], pushed = [], said = [];
  const pairStub = { connGet: async () => ({ state: 'knock', from: 'c:+8613800000000', to: 'ailingteng', note: '想聊聊 agent 评测', expires: Date.now() + HOLD, who: { 'c:+8613800000000': { name: '参会者 0000', own: '小王' } } }), connSet: async (by, act) => { set.push([by, act]); return { c: { state: 'open' } }; } };
  const answer = new Function('connOpenSay', 'doStub', 'connZh', 'connName', 'connFrom', 'connPush', `return ${method('connAnswer', 'async connNext(')}`)(
    connOpenSay, () => pairStub, async () => true, C.connName, C.connFrom, async (env, to, line, pend) => { pushed.push({ to, line, pend }); return 'sent'; });
  const m = new Map([['conn:pending', [{ pair: 'ailingteng|c:+8613800000000', other: 'c:+8613800000000', at: 1 }]]]);
  const self = { env: { CONTACT: {} }, ctx: { storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, v), delete: async (k) => m.delete(k) } } };
  const me = { pk: 'ailingteng', handle: 'ailingteng', name: 'Ailing Teng', aff: '' };
  await answer.call(self, me, { pair: 'ailingteng|c:+8613800000000', other: 'c:+8613800000000', kind: 'knock', at: Date.now() }, 'accept', true, (x) => said.push(x));
  assert.deepEqual(set, [['ailingteng', 'accept']]);
  assert.deepEqual(m.get('conn:pending'), []);
  assert.match(said[0], /^好，和 小王 接通了/);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].to, 'c:+8613800000000');
  assert.match(pushed[0].line, /^@ailingteng（Ailing Teng） 接收了你的消息，你们接通了/);
  assert.equal(pushed[0].pend.kind, 'chat');
});
