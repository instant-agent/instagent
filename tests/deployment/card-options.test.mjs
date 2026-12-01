import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_OPT, cardOptLabel, deckKeys, cardHead } from '../../relink-relay/live/instant/card-options.js';
import { feishuCards } from '../../relink-relay/live/instant/feishu-cards.js';
import { dingtalkCardOpts } from '../../relink-relay/live/instant/dingtalk.js';
import { PIC_CHANNELS } from '../../relink-relay/live/match.js';

// 11-05, the user: every person card carries its options right with it (tapped, not typed), and an option never gets
// mismatched with its picture. WeChat: picture, then at once its own menu; Feishu: one card with picture and buttons;
// DingTalk: one action card; iMessage / WhatsApp unchanged.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const method = (name, next) => cut(`  async ${name}(`, `  ${next}`).replace(new RegExp(`^  async ${name}\\(`), 'async function (');
const __name = (f) => f;
const helpers = cut('var wxkfCardItems = ', 'async function wxkfCfg(env, kf) {');

function load(stubs) {
  stubs = { CARD_OPT, cardOptLabel, deckKeys, cardHead, ...stubs };
  const names = Object.keys(stubs);
  return new Function('__name', ...names, `${helpers}\nreturn { CARD_OPT, cardOptLabel, deckKeys, cardHead, wxkfCardItems, wxkfLink, wxkfCards };`)(__name, ...names.map((n) => stubs[n]));
}
function wx(left) {
  const sent = [], st = { left };
  const H = load({
    wxkfLeft: async () => st.left,
    wxkfImage: async (env, key) => (key.includes('bad') ? Promise.reject(new Error('no image')) : `mid:${key}`),
    wxkfSendMsg: async (env, chat, type, body) => { st.left--; sent.push(type === 'image' ? ['image', body.media_id] : [type, body.title, body.thumb_media_id, body.url]); },
    wxkfMenu: async (env, chat, head, items) => { st.left--; sent.push(['menu', head, items.map((x) => x[0])]); },
    wxkfCut: (s) => String(s || ''),
  });
  return { H, sent };
}
const card = (id, n = 1) => ({ id, keys: Array.from({ length: n }, (_, i) => `deckimg:d${id}:c${i}:jpg`), head: `你可能会想认识：\n${id} 的名字：做什么的`, title: `${id} 的名字`, desc: 'why', url: `https://aie.and.bot/d/d${id}` });

test('WeChat: each card is its picture and then at once its own menu, in order, while the window allows', async () => {
  const { H, sent } = wx(5);
  const r = await H.wxkfCards({}, 'kf|u', [card('e1'), card('e2')], true);
  assert.deepEqual(sent, [
    ['image', 'mid:deckimg:de1:c0:jpg'], ['menu', card('e1').head, ['c|y|e1', 'c|l|e1', 'c|n|e1']],
    ['image', 'mid:deckimg:de2:c0:jpg'], ['menu', card('e2').head, ['c|y|e2', 'c|l|e2', 'c|n|e2']],
  ]);
  assert.deepEqual(r.menu, ['e1', 'e2']);
  assert.deepEqual(H.wxkfCardItems('e1', true).map((x) => x[1]), ['想认识', '稍后', '不了']);
});

test('WeChat: never a picture without its menu; when both do not fit, one link; then a list; nothing left, held', async () => {
  for (const left of [1, 2, 3, 4, 5, 6, 7]) {
    const { H, sent } = wx(left);
    const r = await H.wxkfCards({}, 'kf|u', [card('e1'), card('e2', 2), card('e3')], true);
    assert.ok(sent.length <= left, `window ${left}: ${sent.length} sent`);
    sent.forEach((m, i) => { if (m[0] === 'image') assert.ok(sent[i + 1] && (sent[i + 1][0] === 'image' || sent[i + 1][0] === 'menu'), `window ${left}: picture ${i} has its menu after it`); });
    // every image run ends in the menu of the same card
    for (let i = 0; i < sent.length; i++) if (sent[i][0] === 'image') { let j = i; while (sent[j][0] === 'image') j++; const id = sent[i][1].match(/:d(e\d):/)[1]; assert.ok(sent[j][2].every((x) => x.endsWith(`|${id}`)), `window ${left}: menu after ${id}'s picture is ${id}'s`); i = j; }
    for (const m of sent.filter((x) => x[0] === 'link')) assert.ok(m[2].includes(m[3].slice(-2)), 'a link card carries its own picture');
    const got = new Set([...r.menu, ...r.link, ...r.list, ...r.held]);
    assert.deepEqual([...got].sort(), ['e1', 'e2', 'e3'], `window ${left}: every card accounted for`);
  }
  const { H, sent } = wx(3);
  const r = await H.wxkfCards({}, 'kf|u', [card('e1'), card('e2'), card('e3')], true);
  assert.deepEqual(r.menu, ['e1']);
  assert.equal(sent[0][0], 'image'); assert.equal(sent[1][0], 'menu');
  assert.equal(r.held.length + r.link.length + r.list.length, 2);
  const none = wx(0); const r0 = await none.H.wxkfCards({}, 'kf|u', [card('e1')], true);
  assert.deepEqual(none.sent, []); assert.deepEqual(r0.held, ['e1']);
  const one = wx(1); const r1 = await one.H.wxkfCards({}, 'kf|u', [card('e1')], true);
  assert.deepEqual(one.sent, [['link', 'e1 的名字', 'mid:deckimg:de1:c0:jpg', 'https://aie.and.bot/d/de1']]); assert.deepEqual(r1.link, ['e1']);
  // a picture that will not upload: the menu still goes, alone
  const bad = wx(5); await bad.H.wxkfCards({}, 'kf|u', [{ ...card('e9'), keys: ['deckimg:bad:c0:jpg'] }], true);
  assert.deepEqual(bad.sent.map((x) => x[0]), ['menu']);
});

test('WeChat: a tap on a card option answers that card by its id, never the newest one', async () => {
  assert.match(src, /mc = mid\.match\(\/\^c\\\|\(\[yln\]\)\\\|\(\[\\w-\]\{1,80\}\)\$\/\)/);
  assert.match(src, /cardTap: \{ match: mc\[2\], act: \{ y: "yes", l: "later", n: "no" \}\[mc\[1\]\] \}/);
  const answered = [];
  const cardTap = new Function('matchDeps', 'openCards', 'connWho', 'matchAnswer', 'matchLeft', 'pulse', 'pulseWho', `return ${method('cardTap', '// a WeChat button on a request card')};`)(
    () => ({}), async () => [{ id: 'e1', for: 'me', people: [{ h: 'a', name: 'A' }] }, { id: 'e2', for: 'me', people: [{ h: 'b', name: 'B' }] }],
    async (env, c, known) => ({ pk: known || 'me', handle: known === undefined ? 'me' : known, contact: c }),
    async (env, deps, th, me, id, act, zh, say, only, forH) => { answered.push({ id, act, only, forH }); say(`answered ${id} ${act}`); },
    async () => {}, async () => {}, (c) => c);
  const recs = [];
  const th = { env: {}, ctx: { storage: {} }, talkZh: async () => true, rec: (...a) => recs.push(a), pulseCh: async () => 'wxkf' };
  const out = await cardTap.call(th, 'web-x', { match: 'e1', act: 'later' }, '稍后');
  assert.deepEqual(answered, [{ id: 'e1', act: 'later', only: null, forH: 'me' }]);
  assert.deepEqual(out, ['answered e1 later']);
  const gone = await cardTap.call(th, 'web-x', { match: 'e7', act: 'yes' }, '想认识');
  assert.equal(answered.length, 1); assert.match(gone[0], /已经回过了/);
});

test('Feishu: one card with the picture and three buttons whose values answer that card; a table gets its options once, after its pictures', async (t) => {
  const sent = [];
  const env = { RL: { get: async (key) => key === 'feishu:tat' ? 'test-token'
    : key.startsWith('feishu:img:') ? 'img_' + key.slice('feishu:img:'.length) : null } };
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(new URL(url).pathname, '/open-apis/im/v1/messages');
    const payload = JSON.parse(request.body);
    assert.equal(payload.receive_id, 'oc');
    sent.push([payload.msg_type, JSON.parse(payload.content)]);
    return Response.json({ data: { message_id: 'om_' + sent.length } });
  });
  const media = ['https://aie.and.bot/d/abcdef0123/abcdef0123-c0.jpg'];
  const n = await feishuCards(env, { kind: 'feishu', chat: 'oc' }, media, { id: 'e1', head: '你可能会想认识：\nA（@a）：做 agent', table: false }, true);
  assert.equal(n, 1);
  assert.equal(sent.length, 1);
  const [type, c] = sent[0];
  assert.equal(type, 'interactive');
  assert.deepEqual(c.elements[0], { tag: 'img', img_key: 'img_deckimg:abcdef0123:c0:jpg', alt: { tag: 'plain_text', content: '' }, mode: 'fit_horizontal', preview: true });
  assert.match(c.elements[1].text.content, /A（@a）/);
  assert.deepEqual(c.elements[2].actions.map((b) => [b.text.content, b.value]), [['想认识', { k: 'card', m: 'e1', a: 'yes' }], ['稍后', { k: 'card', m: 'e1', a: 'later' }], ['不了', { k: 'card', m: 'e1', a: 'no' }]]);
  sent.length = 0;
  const media2 = [...media, 'https://aie.and.bot/d/abcdef0123/abcdef0123-c1.jpg'];
  await feishuCards(env, { kind: 'feishu', chat: 'oc' }, media2, { id: 'e2', head: '可以凑一桌聊', table: true }, true);
  assert.deepEqual(sent.map((x) => x[0]), ['image', 'image', 'interactive']);
  assert.equal(sent[2][1].elements.filter((e) => e.tag === 'img').length, 0);
  assert.ok(sent[2][1].elements[1].actions.every((b) => b.value.m === 'e2'));
  // the tap: the card callback enqueues that card's answer for the thread (cardTap), never a guess
  assert.match(src, /v\.k === "card" \? \{ cardTap: \{ match: String\(v\.m\)\.slice\(0, 80\), act: v\.a \} \}/);
  assert.match(src, /const tap = m\.im\.cardTap \|\|/);
});

test('DingTalk: one action card, pictures in its markdown, buttons whose words the thread knows as that card\'s answer', () => {
  const ks = deckKeys(['https://aie.and.bot/d/abcdef0123/abcdef0123-c0.jpg']);
  const b = dingtalkCardOpts({ id: 'e1', title: 'A', head: '你可能会想认识：\nA（@a）' }, ks.map((k) => k.url), true);
  assert.match(b.text, /^!\[\]\(https:\/\/aie\.and\.bot\/d\/abcdef0123\/abcdef0123-c0\.jpg\)/);
  assert.equal(b.btns.length, 3);
  for (const btn of b.btns) {
    const said = decodeURIComponent(btn.actionURL.split('content=')[1]);
    assert.equal(b.taps[said].match, 'e1');
  }
  assert.deepEqual(Object.values(b.taps).map((x) => x.act), ['yes', 'later', 'no']);
  assert.match(src, /\(await this\.ctx\.storage\.get\("dt:taps"\) \|\| \{\}\)\[String\(m\.text \|\| ""\)\.trim\(\)\]/);
});

test('iMessage / WhatsApp: unchanged, the picture with its line and answers in words', () => {
  assert.deepEqual(PIC_CHANNELS, ['imessage', 'whatsapp', 'feishu', 'wxkf', 'dingtalk']);
  assert.match(src, /if \(pend\?\.people\?\.length\) await this\.matchPics\(contact, pend, async \(media\) => \{ const id = await sendLoopBinding\(this\.env, me\.chat, "", me\.ch, media\); await markPics\(id, media\); return id; \}\);/);
});

// a person card in an answer on WeChat (its picture and then its own 想认识 menu, a link when only one place is left):
// tests/deployment/wxkf-outbox.test.mjs, from the sender's own module (instant/wxkf-outbox.js)
