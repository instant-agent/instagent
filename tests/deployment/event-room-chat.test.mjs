import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eroomTurn, eroomQueue, chatProfileOf, chatKeyOf, roomLine } from '../../relink-relay/live/event-room.js';
import { matchAnswer, matchCard, contactsOf, isChatKey } from '../../relink-relay/live/match.js';

// 11-05, the user: "现在 chat 里面描述自己的人越来越多了，所以要加强一下 chat 这块的碰撞。尤其是有 chat 表达的用户，你再往房间里面
// 专门跑一跑他们的所有上下文": someone who described themselves in the chat, with a setup draft and no bot, is in the room
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const PHONE = '+8613800001234';
const VIEW = { draft: '0a1b2c3d4e5f6071', name: '李雷', current_role: '做 agent 记忆压缩的工程师', node: 'aie', aims: [{ k: 'intent', t: '想认识做 agent 记忆检索的人' }], said: ['我在一家创业公司做长上下文 agent 的记忆压缩，之前在大厂做检索。'], links: [] };
const SAID = ['你好', '我在一家创业公司做长上下文 agent 的记忆压缩，之前在大厂做检索。', '想认识做 agent 记忆检索的人，也想聊聊评测。这一整句话要原样进房间，不能被截断或改写。'];

function world() {
  const kv = new Map(), match = new Map(), room = new Map(), sent = [], calls = [];
  kv.set('dir:full', JSON.stringify([{ handle: 'ann', name: '安一', affiliation: '某 AI 公司', blurb: '做 agent 长期记忆的检索层' }]));
  kv.set('prefs:ann', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: '想认识做 agent 记忆压缩的人' }] }));
  kv.set('ownerc:ann', 'web-sann0000000');
  const env = { RL: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) }, MATCH_EXPOSE: '4' };
  const st = { m: room, get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => room.has(x)).map((x) => [x, room.get(x)])) : room.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) room.set(a, b); else room.set(k, v); }, delete: async (k) => room.delete(k) };
  const deps = (script) => ({
    members: async () => new Map([['ann', { status: 'claimed' }]]),
    embed: async (texts) => texts.map((t) => [/记忆|memory/.test(t) ? 1 : 0, /检索/.test(t) ? 1 : 0, /压缩/.test(t) ? 1 : 0, 0.1]),
    room: async (msgs) => { calls.push(msgs[1].content); return JSON.stringify(script.shift() || { proposals: [], handled: {} }); },
    state: { stGet: async (keys) => Object.fromEntries(keys.filter((k) => match.has(k)).map((k) => [k, match.get(k)])), stPut: async (o) => { for (const [a, b] of Object.entries(o)) match.set(a, b); }, stBump: async (keys) => { for (const k of keys) match.set(k, (+match.get(k) || 0) + 1); } },
    chatZh: async () => true,
    owner: async () => null,
    deliver: async (c, text, pend) => { sent.push({ c, text, pend }); return 'sent'; },
  });
  return { env, st, kv, match, room, sent, calls, deps };
}

test('a chat profile: keyed by the draft, never the contact; their words whole; nothing about them, no profile', () => {
  const pr = chatProfileOf({ contact: PHONE, node: 'aie', view: VIEW, said: SAID });
  assert.equal(pr.key, 'c_0a1b2c3d4e5f6071');
  assert.ok(isChatKey(pr.key) && !pr.key.includes('138'));
  assert.deepEqual(pr.said, SAID);
  assert.deepEqual(pr.about, [], 'the draft\'s copy of a message they sent is not said twice');
  assert.equal(pr.lang, 'zh');
  assert.equal(chatProfileOf({ contact: PHONE, view: { draft: 'abcdef0123456789', aims: [], said: [], links: [] }, said: ['hi'] }), null);
  assert.equal(chatProfileOf({ contact: PHONE, view: { ...VIEW, live: 'lilei' }, said: SAID }), null, 'built: in the room by their handle');
  assert.equal(chatKeyOf('not hex'), '');
});

test('a draft-only chat person is a room member, read whole; a pair with them reaches their thread, others see their name and line, never the contact', async () => {
  const w = world(), pr = chatProfileOf({ contact: PHONE, node: 'aie', view: VIEW, said: SAID });
  const q = await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: pr.key, chat: pr, ask: '想认识做 agent 记忆检索的人' });
  assert.equal(q.queued, 1);
  assert.equal(w.kv.get(`roomc:${pr.key}`), PHONE);
  assert.deepEqual(w.room.get('erchatix:aie'), [pr.key]);
  const k = pr.key;
  const rec = await eroomTurn(w.env, w.deps([{ proposals: [{ members: [k, 'ann'], topic: 'agent 记忆', cards: { [k]: '安一在做 agent 长期记忆的检索层，正是你想认识的方向。', ann: '李雷在做长上下文 agent 的记忆压缩，和你的检索层正好接上。' } }], handled: { [k]: 'paired' } }]), w.st, 'aie', w.room.get('erq'));
  assert.equal(rec.err, null, JSON.stringify(rec));
  const prompt = w.calls[0];
  assert.match(prompt, new RegExp(`== ${k}: said in the chat whom they are looking for`));
  assert.match(prompt, /no agent yet: known from what they said about themselves in the chat/);
  for (const s of SAID) assert.ok(prompt.includes(`- ${s}`), `whole: ${s}`);
  assert.ok(!prompt.includes(PHONE), 'never the contact in the prompt');
  assert.equal(rec.proposed.length, 1);
  const toChat = w.sent.find((x) => x.c === PHONE), toAnn = w.sent.find((x) => x.c === 'web-sann0000000');
  assert.ok(toChat && toChat.pend.for === k, 'their card goes to their own thread');
  assert.ok(toAnn.text.includes('李雷（做 agent 记忆压缩的工程师）'), toAnn.text);
  assert.ok(!toAnn.text.includes(k) && !toAnn.text.includes(PHONE), 'others never see the key or the contact');
  assert.match(roomLine(rec), /李雷（聊天） 在找/);
  // the job's contacts find them by their key
  assert.equal((await contactsOf(w.env, [k])).get(k), PHONE);
  // nothing new: not queued again; the dedicated pass (force) is
  assert.deepEqual(await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: k, chat: pr }), { skipped: 'nothing new' });
  assert.equal((await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: k, chat: pr, force: true })).queued >= 1, true);
});

test('their yes on the card knocks through their contact, named as the room knows them', async () => {
  const k = 'c_0a1b2c3d4e5f6071', knocks = [];
  const match = new Map([[`p:e1`, { id: 'e1', node: 'aie', kind: 'pair', members: [k, 'ann'], names: { [k]: '李雷', ann: '安一' }, affs: { [k]: '做 agent 记忆压缩的工程师', ann: '某 AI 公司' }, texts: { [k]: 'x', ann: '李雷在做记忆压缩。' }, status: { [k]: 'sent', ann: 'sent' } }]]);
  const thread = { ctx: { storage: (() => { const m = new Map([['match:pending', [{ id: 'e1', for: k, at: Date.now() }]]]); return { get: async (x) => m.get(x), put: async (a, b) => m.set(a, b), delete: async (x) => m.delete(x) }; })() }, connKnockSend: async () => { throw new Error('not this path'); } };
  const deps = {
    state: { stGet: async (keys) => Object.fromEntries(keys.filter((x) => match.has(x)).map((x) => [x, match.get(x)])), stPut: async (o) => { for (const [a, b] of Object.entries(o)) match.set(a, b); } },
    pair: (a, b) => ({ connGet: async () => null, connKnock: async (from, to, note, who, id) => { knocks.push({ a, b, from, to, who, id }); return { knocked: true }; } }),
    connKey: async (x) => x === k ? `c:${PHONE}` : x,
  };
  const me = { pk: `c:${PHONE}`, handle: null, contact: PHONE, name: '参会者 1234' }, said = [];
  await matchAnswer({ RL: { get: async () => null } }, deps, thread, me, 'e1', 'yes', true, (m) => said.push(m), null, k, true);
  assert.equal(knocks.length, 1, said.join(' | '));
  assert.equal(knocks[0].from, `c:${PHONE}`);
  assert.equal(knocks[0].to, 'ann');
  assert.equal(knocks[0].who.handle, null);
  assert.equal(knocks[0].who.own, '李雷 · 做 agent 记忆压缩的工程师');
  assert.equal(match.get(`a:e1:${k}:ann`), 'yes');
  // a card naming them shows no @key
  assert.ok(!matchCard(match.get('p:e1'), 'ann', 'body', true).includes('@c_'));
});

test('the relay: chat profiles from the thread, the triggers and the knock target named', () => {
  for (const k of ['async roomChatProfile(contact, node = "")', '/join/api/im/roomview?contact=', 'if (!C.me && C.S?.node && ["want", "setup_relate", "find_people", "knock"].includes(c.tool)) this.roomChat(', '.then(() => this.roomChat(contact, node, askOf("setup_add", a)))', 'const atTo = to.startsWith("c:") ? name : `@${to}`;', 'isChatKey(pk) ? await env.RL.get(`roomc:${pk}`)', 'connKey: async (k) =>']) assert.ok(src.includes(k), k);
  const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.ok(join.includes('p === "/join/api/im/roomview" && req.method === "GET"') && join.includes('async roomView() {'));
});
