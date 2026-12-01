import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IdentityStore } from '../../relink-relay/live/identity-store.mjs';
import { testBoundFor } from '../../relink-relay/live/instant/test-reach.js';
import { contactKind } from '../../relink-relay/live/match.js';

// 11-02: the matching job and pushes on every channel, the test environment pushing only to a contact production hands
// it, and the web chat's nudge to link an IM (the relay bundle's own code, run with stand-ins)
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const method = (name, next) => cut(`  async ${name}(`, `  ${next}`).replace(new RegExp(`^  async ${name}\\(`), 'async function (');
const __name = (f) => f;

class Mem {
  constructor() { this.data = new Map(); this.queue = Promise.resolve(); }
  async get(k) { if (Array.isArray(k)) return new Map(k.filter((x) => this.data.has(x)).map((x) => [x, structuredClone(this.data.get(x))])); return structuredClone(this.data.get(k)); }
  async put(k, v) { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) this.data.set(a, structuredClone(b)); else this.data.set(k, structuredClone(v)); }
  async delete(k) { for (const x of [].concat(k)) this.data.delete(x); }
  async list({ prefix = '' } = {}) { return new Map([...this.data].filter(([k]) => k.startsWith(prefix))); }
  transaction(run) { const op = this.queue.then(() => run(this)); this.queue = op.catch(() => {}); return op; }
}
const kv = () => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; };

const imChSrc = cut('  imCh(contact, me) {', '  // The test environment (11-02)').replace(/^  imCh\(contact, me\) \{/, 'function (contact, me) {');
const parts = {
  imCh: imChSrc,
  testBound: method('testBound', '// where a line from the matching job goes'),
  matchReach: method('matchReach', '// an entry\'s channel, kept without'),
  enqueueMark: method('enqueueMark', '// what waits on a web chat'),
  connHandOver: method('connHandOver', '// and kept here'),
  connTakeOver: method('connTakeOver', '// Web users are pointed to an IM'),
  imNudge: method('imNudge', 'async operatorNotice('),
  connDeliver: method('connSend', '// The answer to the matching job'),
};
const linkSrc = cut('var LINK_CODE = ', 'async function imClaim(');
const ownerSrc = cut('async function ownerOf(env, contact) {', '__name(ownerOf, "ownerOf")');

// one module of the bundle's pieces, with stand-ins for the channels and the registry
function relay({ store }) {
  const sent = [];
  const stubs = {
    registry: () => ({ call: (op, input) => store.call(op, input) }),
    legacyOwner: async (env, c) => env.RL.get(`owner:${c}`),
    feishuMsg: async (env, to, kind, body) => { sent.push({ ch: 'feishu', to: to.chat, text: body.text }); },
    feishuText: async (env, to, text) => { sent.push({ ch: 'feishu', to: to.chat, text }); },
    dingtalkPush: async (env, chat, text) => { sent.push({ ch: 'dingtalk', to: chat, text }); },
    wxkfSend: async (env, chat, text) => { sent.push({ ch: 'wxkf', to: chat, text }); },
    wxkfKnock: async () => {},
    sendLoopBinding: async (env, to, text, ch) => { sent.push({ ch, to, text }); },
    matchHeld: async (st, pend, text) => { const cur = (await st.get('match:pending')) || []; cur.push({ id: pend.match, for: pend.for, text, at: Date.now() }); await st.put('match:pending', cur); },
    matchInbox: async (env, deps, st, held, zh, say) => { say(`card ${held[0].match} again, with news`); },
    matchDeps: () => ({}),
    contactKind, testBoundFor,
    FINDER: 'and.bot',
  };
  const names = Object.keys(stubs);
  const M = new Function('__name', ...names, `${ownerSrc}\n${linkSrc}\nconst T = {};\n${Object.entries(parts).map(([k, v]) => `T.${k} = ${v};`).join('\n')}\nreturn { T, ownerOf, imLink, imNudgeLine, hasIm, LINK_CODE, NUDGE_AGAIN, TB_DAYS };`)(__name, ...names.map((n) => stubs[n]));
  return { M, sent, stubs };
}
const threads = new Map();
function thread(M, env, contact, sent) {
  if (threads.has(contact)) return threads.get(contact);
  const t = { ctx: { storage: new Mem() }, env, out: (x) => x, talkZh: async () => true, send: async (c, text) => { sent.push({ ch: 'loop', to: c, text }); return 'id'; }, talkRegister: async (c, ch, im) => { if (im?.kind) await t.ctx.storage.put('t:me', { contact: c, ch: im.kind === 'loop' ? im.channel : im.kind, chat: im.chat }); } };
  for (const [k, f] of Object.entries(M.T)) t[k] = f.bind(t);
  threads.set(contact, t);
  return t;
}

test('staging pushes only to an IM contact production hands it; others are held (held_no_test); production pushes to all', async () => {
  const store = new IdentityStore(new Mem());
  const { M, sent } = relay({ store });
  const prodSays = { bound: false };
  const env = { RELAY_ENV: 'staging', RL: kv(), TESTENV_KEY: 'k', PROD: { fetch: async (req) => { const b = await req.json(); prodSays.asked = b; return new Response(JSON.stringify({ bound: prodSays.bound })); } } };
  const T = thread(M, env, 'web-f00000000000001', sent);
  await T.ctx.storage.put({ 't:me': { contact: 'web-f00000000000001', ch: 'feishu', chat: 'oc_1' }, 'im:who': { kind: 'feishu', id: 'ou_1' } });
  assert.deepEqual(await T.matchReach('web-f00000000000001'), { ch: 'feishu', push: false, why: 'no_test' });
  assert.deepEqual(prodSays.asked, { kind: 'feishu', who: 'ou_1' });
  assert.equal(await T.connDeliver('web-f00000000000001', 'a card', { kind: 'match', match: 'm1', for: 'a', hold: false }), 'held_no_test');
  assert.equal(sent.length, 0);
  assert.equal((await T.ctx.storage.get('conn:inbox')).length, 1);
  // a knock from staging is held the same way (connDeliver is every push's path)
  assert.equal(await T.connDeliver('web-f00000000000001', 'a knock', { kind: 'knock', pair: 'a|b', other: 'b' }), 'held_no_test');
  assert.equal(sent.length, 0);
  prodSays.bound = true;
  assert.deepEqual(await T.matchReach('web-f00000000000001'), { ch: 'feishu', push: true, why: 'push', now: true });
  assert.equal(await T.connDeliver('web-f00000000000001', 'a card', { kind: 'match', match: 'm2', for: 'a', hold: false }), 'feishu');
  assert.deepEqual(sent.map((x) => [x.ch, x.to]), [['feishu', 'oc_1']]);
  // production: no question asked
  const envP = { RL: kv() };
  const P = thread(M, envP, 'web-l00000000000001', sent);
  await P.ctx.storage.put('t:me', { contact: 'web-l00000000000001', ch: 'imessage', chat: '+15550000001' });
  assert.deepEqual(await P.matchReach('web-l00000000000001'), { ch: 'imessage', push: true, why: 'push', now: true });
  // a web chat is never pushed to
  const Wb = thread(M, envP, 'web-s000000000001', sent);
  assert.deepEqual(await Wb.matchReach('web-s000000000001'), { ch: 'web', push: false, why: 'web' });
});

test('while production cannot answer, a message it forwarded within three days counts', async () => {
  const store = new IdentityStore(new Mem());
  const { M, sent } = relay({ store });
  const env = { RELAY_ENV: 'staging', RL: kv(), TESTENV_KEY: 'k', PROD: { fetch: async () => new Response('not found', { status: 404 }) } };
  const T = thread(M, env, 'web-l00000000000002', sent);
  await T.ctx.storage.put('t:me', { contact: 'web-l00000000000002', ch: 'whatsapp', chat: '+15550000002' });
  assert.equal(await T.testBound('web-l00000000000002'), false);
  await T.ctx.storage.put('tb:at', Date.now() - 864e5);
  assert.equal(await T.testBound('web-l00000000000002'), true);
  await T.ctx.storage.put('tb:at', Date.now() - (M.TB_DAYS * 864e5 + 1));
  assert.equal(await T.testBound('web-l00000000000002'), false);
  // DingTalk is handed to staging too (11-03), so it counts the same way
  const D = thread(M, env, 'web-d00000000000002', sent);
  await D.ctx.storage.put({ 't:me': { contact: 'web-d00000000000002', ch: 'dingtalk', chat: 'c' }, 'im:who': { kind: 'dingtalk', id: 'staff2' }, 'tb:at': Date.now() });
  assert.equal(await D.testBound('web-d00000000000002'), true);
  await D.ctx.storage.put('tb:at', Date.now() - (M.TB_DAYS * 864e5 + 1));
  assert.equal(await D.testBound('web-d00000000000002'), false);
});

test('pushed news shows the card again; a pushed question is what their next words answer', async () => {
  const store = new IdentityStore(new Mem());
  const { M, sent } = relay({ store });
  const env = { RL: kv() };
  const T = thread(M, env, 'web-k00000000000003', sent);
  await T.ctx.storage.put('t:me', { contact: 'web-k00000000000003', ch: 'wxkf', chat: 'wm_1' });
  assert.equal(await T.connDeliver('web-k00000000000003', '@x', { kind: 'news', match: 'm9', for: 'a', hold: false }), 'wxkf');
  assert.equal(sent.at(-1).text, 'card m9 again, with news');
  assert.equal(await T.connDeliver('web-k00000000000003', '你最想认识谁？', { kind: 'ask', for: 'a', node: 'n', hold: false }), 'wxkf');
  assert.equal((await T.ctx.storage.get('match:ask')).q, '你最想认识谁？');
});

test('a web-only owner is pointed to an IM once, again at most once after three days when something waits, never more', async () => {
  const store = new IdentityStore(new Mem());
  const { M, sent } = relay({ store });
  const env = { RL: kv(), IDENTITY: true, RELAY_ENV: 'staging', TESTENV_CODE: 'TESTCODE' };
  env.RL.m.set('owner:web-s0000000000a1', 'fangzhiyuan');
  const T = thread(M, env, 'web-s0000000000a1', sent);
  await T.ctx.storage.put('nodes', ['aie-shanghai-2026']);
  // no bot yet: nothing
  const N = thread(M, env, 'web-s0000000000a2', sent);
  assert.equal(await N.imNudge('web-s0000000000a2'), null);
  const first = await T.imNudge('web-s0000000000a1');
  // at the event the page shows its app buttons after this line (11-09): a tap joins the bot, no code to copy
  assert.match(first, /点下面任一个 App，就接到你的 @fangzhiyuan 上/);
  assert.doesNotMatch(first, /L[A-HJ-NP-Z2-9]{7}/);
  assert.equal(T._apps, true);
  T._apps = false;
  // the next turns: nothing, even with something waiting
  T._heldShown = true;
  assert.equal(await T.imNudge('web-s0000000000a1'), null);
  // three days on, something waits: once more, with a new code
  const rec = await T.ctx.storage.get('imnudge');
  await T.ctx.storage.put('imnudge', { ...rec, at: rec.at - M.NUDGE_AGAIN * 864e5 });
  T._heldShown = false;
  assert.equal(await T.imNudge('web-s0000000000a1'), null);
  T._heldShown = true;
  const second = await T.imNudge('web-s0000000000a1');
  assert.ok(second && T._apps);
  const r2 = await T.ctx.storage.get('imnudge');
  await T.ctx.storage.put('imnudge', { ...r2, at: r2.at - 30 * 864e5 });
  assert.equal(await T.imNudge('web-s0000000000a1'), null);
  // English, outside the event, on production: the plain code
  assert.match(M.imNudgeLine(false, 'kenji', 'LABCDEFG', false), /send and\.bot this code on iMessage, WhatsApp, Feishu or WeChat: LABCDEFG/);
  // outside the event, in the test environment: the code, the same one each time while it is good
  threads.clear();
  const env2 = { RL: kv(), IDENTITY: true, RELAY_ENV: 'staging', TESTENV_CODE: 'TESTCODE' };
  env2.RL.m.set('owner:web-s0000000000a3', 'kenji');
  const O = thread(M, env2, 'web-s0000000000a3', sent);
  const o1 = await O.imNudge('web-s0000000000a3');
  const c1 = o1.match(/test:TESTCODE (L[A-HJ-NP-Z2-9]{7})/)[1];
  const r3 = await O.ctx.storage.get('imnudge');
  await O.ctx.storage.put('imnudge', { ...r3, at: r3.at - M.NUDGE_AGAIN * 864e5 });
  O._heldShown = true;
  assert.equal((await O.imNudge('web-s0000000000a3')).match(/L[A-HJ-NP-Z2-9]{7}/)[0], c1);
  assert.equal(O._apps, undefined);
});

test('a hand code from the app buttons carries the link code: the IM entry joins the bot, the hand code stays for the thread', async () => {
  const store = new IdentityStore(new Mem());
  const { M, sent } = relay({ store });
  threads.clear();
  const env = { RL: kv(), IDENTITY: true, CONTACT: {} };
  env.RL.m.set('owner:web-s0000000000c1', 'chen');
  env.RL.m.set('ownerc:chen', 'web-s0000000000c1');
  const doStub = (ns, name) => thread(M, env, name.replace(/\|enam$/, ''), sent);
  const connThread = (e, c) => doStub(null, c + '|enam');
  const HAND_ALL = /(?<![A-Z0-9])H[A-HJ-NP-Z2-9]{7}(?![A-Z0-9])/g;
  const { handLink, linkCode } = new Function('__name', 'registry', 'doStub', 'connThread', 'contactKind', 'HAND_ALL', 'listOnClaim', `${linkSrc}\nreturn { handLink, linkCode };`)(__name, () => ({ call: (op, i) => store.call(op, i) }), doStub, connThread, contactKind, HAND_ALL, async () => false);
  // one code per bot while it is good: asking twice gives the same one (each offer cancels the one before)
  const code = await linkCode(env, 'chen');
  assert.equal(await linkCode(env, 'chen'), code);
  env.RL.m.set('hand:HABCDEFG', JSON.stringify({ web: 'web-s0000000000c1', lang: 'zh-Hans', link: code }));
  env.RL.m.set('hand:HABCDEFH', JSON.stringify({ web: 'web-s0000000000c1', lang: 'zh-Hans' }));
  const fe = { id: 'im:feishu:c', provider: 'feishu', contact: 'web-f0000000000000c', label: 'Feishu' };
  await store.call('resolve', { identity: fe });
  // a hand code with no link: nothing here, the thread carries the chat on as before
  assert.equal(await handLink(env, fe, fe.contact, '接上网页 HABCDEFH', { kind: 'feishu', chat: 'oc_c' }), null);
  const ok = await handLink(env, fe, fe.contact, '接上网页 HABCDEFG', { kind: 'feishu', chat: 'oc_c' });
  assert.match(ok, /^接上了：这里现在就是你的 @chen。/);
  assert.equal(env.RL.m.get('ownerc:chen'), fe.contact);
  assert.equal((await store.call('ownerByContact', { contact: fe.contact })).handle, 'chen');
  assert.ok(!env.RL.m.has('imlinkc:chen'));
  assert.ok(env.RL.m.has('hand:HABCDEFG'));
  // the same line again: already theirs, nothing more said
  assert.equal(await handLink(env, fe, fe.contact, '接上网页 HABCDEFG', { kind: 'feishu', chat: 'oc_c' }), '');
});

test('the code sent from an IM binds it to the same bot, makes it where they are reached, and takes over what waited', async () => {
  const store = new IdentityStore(new Mem());
  const { M, sent } = relay({ store });
  threads.clear();
  const env = { RL: kv(), IDENTITY: true, CONTACT: {} };
  env.RL.m.set('owner:web-s0000000000b1', 'baiyan');
  env.RL.m.set('ownerc:baiyan', 'web-s0000000000b1');
  const W = thread(M, env, 'web-s0000000000b1', sent);
  await W.ctx.storage.put({ 'conn:inbox': [{ text: 'a knock', at: Date.now() }], 'match:pending': [{ id: 'p1', for: 'baiyan', text: 'card', at: Date.now() }] });
  const line = await W.imNudge('web-s0000000000b1');
  const code = line.match(/L[A-HJ-NP-Z2-9]{7}/)[0];
  // the IM entry: Feishu, its own identity in the registry
  const fe = { id: 'im:feishu:x', provider: 'feishu', contact: 'web-f0000000000000b', label: 'Feishu' };
  await store.call('resolve', { identity: fe });
  const doStub = (ns, name) => thread(M, env, name.replace(/\|enam$/, ''), sent);
  const connThread = (e, c) => doStub(null, c + '|enam');
  const L = new Function('__name', 'registry', 'doStub', 'connThread', 'contactKind', 'listOnClaim', `${linkSrc}\nreturn imLink;`)(__name, () => ({ call: (op, i) => store.call(op, i) }), doStub, connThread, contactKind, async () => false);
  assert.equal(await L(env, fe, fe.contact, '你好', { kind: 'feishu', chat: 'oc_b' }), null);
  assert.equal(await L(env, fe, fe.contact, 'LAAAAAAA', { kind: 'feishu', chat: 'oc_b' }), '这个码不对，看一下网页上的那串再发一次。');
  const ok = await L(env, fe, fe.contact, ` ${code.toLowerCase()} `, { kind: 'feishu', chat: 'oc_b', who: { kind: 'feishu', id: 'ou_b' } });
  assert.match(ok, /^接上了：这里现在就是你的 @baiyan。/);
  // what waited is pushed right after this line (bindPush, 11-05), not kept for their next message
  assert.match(ok, /之前在等你的，接着就发过来。/);
  assert.equal(env.RL.m.get('ownerc:baiyan'), fe.contact);
  assert.equal((await store.call('ownerByContact', { contact: fe.contact })).handle, 'baiyan');
  const F = thread(M, env, fe.contact, sent);
  assert.equal((await F.ctx.storage.get('conn:inbox')).length, 1);
  assert.equal((await F.ctx.storage.get('match:pending'))[0].id, 'p1');
  assert.deepEqual(await F.ctx.storage.get('t:me'), { contact: fe.contact, ch: 'feishu', chat: 'oc_b' });
  assert.equal(await W.ctx.storage.get('conn:inbox'), undefined);
  // linked now: the web chat says nothing more
  const rec = await W.ctx.storage.get('imnudge');
  await W.ctx.storage.put('imnudge', { ...rec, at: 0 });
  W._heldShown = true;
  assert.equal(await W.imNudge('web-s0000000000b1'), null);
  assert.ok(M.LINK_CODE.test('连接 LABCDEFG') && M.LINK_CODE.test('LABCDEFG。') && !M.LINK_CODE.test('LABCDEF') && !M.LINK_CODE.test('BABCDEFGHJK'));
});
