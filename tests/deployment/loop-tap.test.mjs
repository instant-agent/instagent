import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-06, the user, after ❤️ on two person cards on iMessage went nowhere: "是没收到呢，还是收到这种不应该给个反馈吗？…这两个人
// 我想联系". A ❤️, 👍 or ‼️ on one of the network's messages becomes their message on it, taken only when that message
// was about people, and read as wanting to meet them.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a reaction becomes a tap on the reacted message', () => {
  assert.match(src, /if \(ev\?\.event === "message_reaction" && ev\.contact && ev\.message_id && !\/remov\|delet\/i\.test\(String\(ev\.reaction_event \|\| ""\)\)/);
  assert.match(src, /thread: \{ initial_message_id: String\(ev\.message_id\) \}, react: true, react_pic: ev\.associated_attachment \|\| null, message_id: `react-\$\{ev\.message_id\}`/);
  assert.match(src, /lang: plang, node: pnode, \.\.\.ev\.react \? \{ react: true, \.\.\.ev\.react_pic \? \{ reactPic: ev\.react_pic \} : \{\} \} : \{\},/);
  assert.match(src, /this\._react = !!m\.im\.react; this\._reactPic = m\.im\.reactPic \|\| null;\n\s+let pplPic = false;\n\s+const r = await this\.inbound\(/);
});

test('taken only on a message about people, and read as wanting to meet them', async () => {
  assert.match(src, /this\._tap = !!this\._react; this\._react = false;\n\s+if \(this\._tap && !this\._aboutRow\?\.who\) \{[^\n]*return null; \}/);
  const a = src.indexOf('  async hAbout(text, pool) {'), b = src.indexOf('  async hState(', a);
  const body = src.slice(a, b).replace('  async hAbout(text, pool) {', 'return (async function (text, pool) {').replace(/\}\s*$/, '});');
  const hAbout = new Function('jevReplyTo', 'replyAboutLine', body)(async () => null, () => 'reply');
  const pool = [{ handle: 'satviksinha2', name: 'Satvik Sinha' }, { handle: 'mirro', name: '米罗 MirroChou' }];
  const one = await hAbout.call({ _tap: true, _about: { who: ['satviksinha2'], said: '' }, env: {} }, '❤️', pool);
  assert.match(one, /a ❤️ they put on the network's card about @satviksinha2 \(Satvik Sinha\), which means they want to meet them: knock @satviksinha2/);
  assert.match(await hAbout.call({ _tap: true, _about: { who: ['satviksinha2', 'mirro'], said: '' }, env: {} }, '❤️', pool), /ask in one line which of them/);
  // words, as before
  assert.equal(await hAbout.call({ _tap: false, _about: { who: ['mirro'], said: '' }, env: {} }, 'hi', pool), 'reply');
});

// 11-09, the user: "给人物卡片点赞也代表想要和这个人物联系吧，就直接可以给对方推了。不管对方是什么模式，都不需要再去问了…而且这个交互
// 你可以在回答当中第一次推人的时候，就是告诉用户". A tapback on one picture of several names that person (associated_attachment
// {index, filename}); the request goes at once, no model turn; the first person cards say so once. Revived 11-27 under
// today's rules: it is their choice of that one person, and connects as any request does (mutual or accept-directly).
const method = (name, args) => {
  let a = src.indexOf(`\n  async ${name}(${args}) {`); if (a < 0) a = src.indexOf(`\n  ${name}(${args}) {`); assert.ok(a > 0, name);
  let i = src.indexOf('{', a), d = 0, j = i;
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i + 1, j);
};
const sqlOf = (rows) => ({ exec: (q, ...v) => ({ toArray: () => /FROM aboutpic/.test(q) ? rows.filter((r) => r.message_id === v[0]) : [] }) });

test('a tapback on one picture of several names that one person', () => {
  const tapWho = new Function('id', 'pic', method('tapWho', 'id, pic'));
  const rows = [{ message_id: 'm1', i: 0, file: 'abc123def456-c0.jpg', handle: 'mirro' }, { message_id: 'm1', i: 1, file: 'abc123def456-c1.jpg', handle: 'satviksinha2' }];
  const self = { _aboutRow: { who: 'mirro,satviksinha2' }, ctx: { storage: { sql: sqlOf(rows) } } };
  assert.deepEqual(tapWho.call(self, 'm1', { index: 1, filename: 'abc123def456-c1.jpg' }), ['satviksinha2']);
  assert.deepEqual(tapWho.call(self, 'm1', { index: 0, filename: 'abc123def456-c0.jpg' }), ['mirro']);
  // the file name wins over the place; the place when the name is not known
  assert.deepEqual(tapWho.call(self, 'm1', { index: 0, filename: 'abc123def456-c1.jpg' }), ['satviksinha2']);
  assert.deepEqual(tapWho.call(self, 'm1', { index: 1, filename: 'other.jpg' }), ['satviksinha2']);
  // no picture named: all of them, as before (the model asks which)
  assert.deepEqual(tapWho.call(self, 'm1', null), ['mirro', 'satviksinha2']);
  assert.deepEqual(tapWho.call({ ...self, _aboutRow: { who: 'mirro' } }, 'm1', null), ['mirro']);
});

test('each picture of a message is kept with whom it shows', () => {
  assert.match(src, /CREATE TABLE IF NOT EXISTS aboutpic \(message_id TEXT, i INTEGER, file TEXT, handle TEXT, PRIMARY KEY \(message_id, i\)\);/);
  assert.match(method('aboutMark', 'id, parts'), /INSERT OR REPLACE INTO aboutpic[^\n]*dm \? `\$\{dm\[1\]\}-\$\{dm\[2\]\}\.jpg`/);
});

test('a tap on one person sends the request at once, without a model turn', async () => {
  assert.match(src, /if \(who\.length === 1\) \{ const tr = await this\.tapMeet\(contact, who\[0\], onPart\)/);
  const tapMeet = new Function('connWho', 'FINDER', 'projectLog', `return (async function (contact, to, onPart) {${method('tapMeet', 'contact, to, onPart')}});`);
  const sent = [], knocks = [];
  const fn = tapMeet(async () => ({ pk: 'lily', handle: 'lily', name: 'Lily' }), 'finder', { log() {} });
  const self = { env: {}, _aboutRow: { said: '' }, ctx: { storage: { get: async () => true } }, connContext: async () => 'RAG infra',
    connKnockSend: async (me, to, note, zh, say, asked, opt) => { knocks.push({ to, note, zh, opt }); say('已送达给 Mirro。TA 接收之后我会告诉你。'); },
    out: (t) => t, send: async () => 'id1' };
  const r = await fn.call(self, '+8613800000000', 'mirro', async (t) => sent.push(t));
  assert.deepEqual(knocks, [{ to: 'mirro', note: 'RAG infra', zh: true, opt: { ctx: true } }]);
  assert.equal(r.layer, 'tap-meet');
  assert.deepEqual(sent, ['已送达给 Mirro。TA 接收之后我会告诉你。']);
  // never to themselves
  assert.equal(await tapMeet(async () => ({ pk: 'mirro', handle: 'mirro' }), 'finder', { log() {} }).call(self, 'x', 'mirro', null), null);
});

test('the first person cards on iMessage / WhatsApp say once that a ❤️ sends a request', async () => {
  const tapHint = new Function(`return (async function (ch, zh) {${method('tapHint', 'ch, zh')}});`)();
  const store = new Map(), self = { ctx: { storage: { get: async (k) => store.get(k), put: async (k, v) => store.set(k, v) } } };
  assert.match(await tapHint.call(self, 'imessage', true), /长按那张卡片点个 ❤️ 或 👍 就行，我直接替你发请求过去/);
  assert.equal(await tapHint.call(self, 'imessage', true), '');
  assert.equal(await tapHint.call({ ctx: { storage: { get: async () => null, put: async () => {} } } }, 'wxkf', true), '');
  assert.match(await tapHint.call({ ctx: { storage: { get: async () => null, put: async () => {} } } }, 'whatsapp', false), /tap ❤️ or 👍/);
  assert.match(src, /const th = pplPic && m\.im\.kind === "loop" \? await this\.tapHint\(/);
  assert.match(src, /const th = pend\?\.people\?\.length \? await this\.tapHint\(me\.ch, /);
});

test('a card sent before pictures were kept one by one: its file name names the person', () => {
  assert.match(src, /match\(\/\^\(\[a-f0-9\]\{10,24\}\)-\(c\\d\+\)\\\.jpg\$\/\);\n\s+if \(fm\) \{ const h = \(await this\.aboutParts\(\[`\/d\/\$\{fm\[1\]\}\/\$\{fm\[2\]\}\.jpg`\]\)/);
});

test('the webhook passes the picture a tapback was on', () => {
  assert.match(src, /thread: \{ initial_message_id: String\(ev\.message_id\) \}, react: true, react_pic: ev\.associated_attachment \|\| null, message_id: `react-\$\{ev\.message_id\}`/);
  assert.match(src, /lang: plang, node: pnode, \.\.\.ev\.react \? \{ react: true, \.\.\.ev\.react_pic \? \{ reactPic: ev\.react_pic \} : \{\} \} : \{\},/);
  assert.match(src, /this\._react = !!m\.im\.react; this\._reactPic = m\.im\.reactPic \|\| null;\n/);
});
