import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Setup opens with a short self-introduction, not "what should I call you" (11-03, the user: "一上来不应该是说'你叫啥名字'，
// 而是引导他介绍一下自己…最简单的几十个字介绍一下自己"); what they say is cut into the review page's fields (the name, the
// current role), and the name alone is asked for only when none came out of it. Read out of the bundle.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const obPart = cut('var OB = {', '\n};\n') + '\n};';
const OB = new Function(`${obPart}\nreturn OB;`)();

test('the first ask is who they are, what they do now and who they want to meet, with links as the other way in', () => {
  for (const ch of ['wxkf', 'feishu', 'imessage', 'whatsapp', 'web']) {
    const zh = OB.intro(true, 'AIE Shanghai', ch), en = OB.intro(false, 'AIE Shanghai', ch);
    // four points, no bookish "几十个字", no agent.md (11-03, the user: it is in the app list already)
    assert.match(zh, /介绍一下你自己/);
    assert.match(zh, /• 怎么称呼\n• 工作做什么\n• 想认识什么人\n• 兴趣和偏好/);
    assert.match(zh, /链接/);
    assert.doesNotMatch(zh + en, /agent\.md|几十个字|说说你自己/);
    assert.match(en, /• what to call you\n• what you work on\n• who you'd like to meet\n• what you're into/);
  }
  assert.match(OB.intro(true, 'AIE Shanghai', 'wxkf'), /公众号文章/);
  assert.match(OB.name(true), /怎么称呼你/);
});

test('every opening uses the introduction; the old "how to add material + what do you want" pair is gone from the start', () => {
  assert.equal((src.match(/\[OB\.how\(zh, ch\), OB\.ask\(zh, net, false\)\]/g) || []).length, 0);
  assert.ok((src.match(/OB\.intro\(zh, net, ch\)/g) || []).length >= 4);
  assert.doesNotMatch(src, /先说说怎么称呼你？（名字或常用的英文名）/);
});

const introPart = cut('var INTRO_SHAPE = ', '__name(introFields, "introFields")');
const fields = (reply) => new Function('shape', 'bioJSON', 'textModel', `${introPart}\nreturn introFields;`)(() => ({}), async (_env, req) => { fields.last = req; return reply; }, () => 'm');

test('the parse returns only the name and current role, trimmed and capped, and tells the model to use only what was said', async () => {
  const f = fields({ name: '  王磊 ', current_role: '后端工程师   在 字节跳动' });
  assert.deepEqual(await f({}, '我叫王磊，在字节跳动做后端'), { name: '王磊', current_role: '后端工程师 在 字节跳动' });
  const sys = fields.last.messages[0].content;
  assert.match(sys, /Use only what the text says/);
  assert.match(sys, /Not what they did before, not what they want/);
  const long = fields({ name: 'x'.repeat(90), current_role: 'y'.repeat(200) });
  const r = await long({}, 'hi');
  assert.equal(r.name.length, 40);
  assert.equal(r.current_role.length, 60);
});

// the WeChat 客服 setup, with transport and storage stood in
const joinPart = cut('async function wxkfJoinTurn(', '__name(wxkfJoinTurn');
async function wx(state, act, text, parsed) {
  const values = new Map([['node', 'event'], ...state ? [['wxkf:join', state]] : []]);
  const calls = [], replies = [];
  const ctx = vm.createContext({
    Date, console: { error() {} }, BIO_URL_RE: /https?:\/\/\S+/g,
    introFields: async () => parsed || {},
    wxkfJoinCall: async (_env, path, body) => { calls.push({ path, body }); return { ok: true }; },
    wxkfSend: async (_e, _c, t) => replies.push(t), wxkfMenu: async (_e, _c, t) => replies.push(t),
  });
  vm.runInContext(joinPart, ctx);
  await ctx.wxkfJoinTurn({ RL: { get: async () => null } }, { get: async (k) => values.get(k), put: async (k, v) => values.set(k, v), delete: async (k) => values.delete(k) }, { contact: 'wx-test1', im: { chat: {} }, text }, act);
  return { j: values.get('wxkf:join'), calls, replies };
}

test('WeChat: joining asks for the introduction; its name and current role go with it to the draft and the aims', async () => {
  const a = await wx(null, 'join');
  assert.equal(a.j.step, 'intro');
  assert.match(a.replies[0], /介绍一下你自己/);
  assert.doesNotMatch(a.replies[0], /先说说怎么称呼你/);
  const b = await wx(a.j, null, '我是林舟，在一家做 RAG 的初创公司当 CTO，想认识做评测的人', { name: '林舟', current_role: 'RAG 初创公司 CTO' });
  assert.equal(b.j.step, 'about');
  assert.equal(b.j.name, '林舟');
  const text = b.calls.find((c) => c.path === 'im/text'), say = b.calls.find((c) => c.path === 'im/say');
  assert.equal(text.body.name, '林舟');
  assert.equal(text.body.current_role, 'RAG 初创公司 CTO');
  assert.match(text.body.text, /林舟/);
  assert.equal(say.body.text, text.body.text);
  assert.match(b.replies[0], /你好，林舟/);
});

test('WeChat: no name in the introduction is asked once, on its own; a link instead goes on as before', async () => {
  const a = await wx({ step: 'intro', n: 0 }, null, '做多模态的产品经理，想看看 agent 落地', { name: '', current_role: '产品经理' });
  assert.equal(a.j.step, 'name');
  assert.match(a.replies[0], /怎么称呼你/);
  const b = await wx(a.j, null, '叫我 Momo');
  assert.equal(b.j.step, 'about');
  assert.equal(b.j.name, 'Momo');
  assert.equal(b.calls.length, 0, 'no empty material is sent for a name');
  assert.doesNotMatch(b.replies[0], /再用几句话介绍自己/, 'having introduced themselves, they are not asked to again');
  // asked once: a link where the name was asked goes in as material
  const c = await wx({ step: 'name', n: 1 }, null, 'https://example.com/me');
  assert.equal(c.j.step, 'about');
  assert.ok(c.calls.some((x) => x.path === 'im/text' && x.body.links?.length));
  const d = await wx({ step: 'intro', n: 0 }, null, 'https://github.com/someone');
  assert.ok(d.calls.some((x) => x.path === 'im/text' && x.body.links?.length));
  assert.equal(d.j.step, 'about', 'the link went in as material and setup goes on');
});

// 11-03, the user: the welcome panel stays as it is; when setup starts, who this is, then the two posters, then the ask
test('setup starts with the network line, the two posters in place, then the four-point ask; the welcome has no posters', () => {
  // the posters are AIE Shanghai's: only its chats get them (11-29)
  assert.match(src, /const aiePosters = \/\^aie-shanghai\/\.test\(node\);/);
  assert.match(src, /OB\.hello\(zh, net\), \.\.\.aiePosters \? OB_POSTER_MARKS\(lang\) : \[\]/);
  assert.match(src, /var OB_POSTER_MARKS = \(lang\) => \["1-network", "2-agenda"\]/);
  const re = new RegExp(src.match(/var PROG_IMG = (\/.*\/);/)[1].slice(1, -1));
  const m = '[[img:/posters/zh/1-network.png]]'.match(re);
  assert.equal(m[1], 'posters/zh'); assert.equal(m[2], '1-network.png');
  assert.equal('[[img:/program/zh/ryo-lu.jpg]] cap'.match(re)[3], 'cap');
  assert.doesNotMatch(src, /await this\.send\(contact, hi, FINDER, OB_POSTERS/);
});
