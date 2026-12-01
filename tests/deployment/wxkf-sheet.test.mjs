import './log-test-context.mjs';
import test from 'node:test';
import { deckSheetPage } from '../../relink-relay/live/instant/card-pages.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rebundle } from '../../relink-relay/live/match.js';
import { CARD_OPT, cardOptLabel } from '../../relink-relay/live/instant/card-options.js';

// 11-05, WeChat customer service lets a few messages follow each message of theirs: suggestion cards go in twos, one
// text (who these are, how many more) with its menu and one picture of up to four people; 还要更多 sends the next four
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const render = readFileSync(new URL('../../card-render/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const __name = (f) => f;

function load(stubs = {}) {
  const body = cut('var WX_BATCH_MS = ', '__name(wxSheetSend, "wxSheetSend");');
  const names = Object.keys(stubs);
  return new Function('__name', 'CARD_OPT', 'cardOptLabel', ...names, `${body}\nreturn { wxPick, wxSheetText, wxSheetSend, wxFootLine, WX_SHEET, WX_BATCH_MS };`)(__name, CARD_OPT, cardOptLabel, ...names.map((n) => stubs[n]));
}
const card = (id, people = 1) => ({ opt: { id }, pend: { people: Array.from({ length: people }, (_, i) => ({ handle: `${id}-${i}` })) } });

test('pick: at most four people a picture, in the order they came; the rest wait', () => {
  const H = load();
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => card(x));
  const r = H.wxPick(six);
  assert.deepEqual(r.take.map((x) => x.opt.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(r.rest.map((x) => x.opt.id), ['e', 'f']);
  // a table of three and two pairs: the table and one pair (four people), the other pair waits
  const mixed = H.wxPick([card('t', 3), card('p1'), card('p2')]);
  assert.deepEqual(mixed.take.map((x) => x.opt.id), ['t', 'p1']);
  assert.deepEqual(mixed.rest.map((x) => x.opt.id), ['p2']);
  // one card larger than four still goes, alone
  assert.deepEqual(H.wxPick([card('big', 6), card('p')]).take.map((x) => x.opt.id), ['big']);
  // three pairs: a row of two now, the third next (the user: "如果只推 3 张，可以先显示两个，让他点'下一个'")
  const three = H.wxPick([card('a'), card('b'), card('c')]);
  assert.deepEqual(three.take.map((x) => x.opt.id), ['a', 'b']);
  assert.deepEqual(three.rest.map((x) => x.opt.id), ['c']);
  assert.deepEqual(H.wxPick([card('solo')]).take.map((x) => x.opt.id), ['solo']);
});

test('text: one line per card, how many more; menu: 想认识 per card and 还要更多 only when more wait', () => {
  const H = load();
  const cards = [{ id: 'm1', title: '林小禾', desc: 'MemLoop 缺图片召回，你的检索正好补上' }, { id: 'm2', title: 'Tom Reyes', desc: '' }];
  const t = H.wxSheetText(cards, 3, true);
  assert.match(t.head, /^这 2 位可能值得认识，还有 3 位（编号同图）：\n/);
  assert.match(t.head, /\n1\. 林小禾：MemLoop/);
  assert.match(t.head, /\n2\. Tom Reyes$/);
  // every line short: one per card, the reason cut to a few words
  assert.ok(t.head.split('\n').slice(1).every((l) => l.length <= 32), t.head);
  assert.equal(t.tail, '');
  assert.deepEqual(t.items.map((x) => x[0]), ['c|y|m1', 'c|y|m2', 'm|wxmore']);
  assert.match(t.items[0][1], /^1 想认识 林小禾$/);
  assert.equal(t.items[2][1], '还要更多（3）');
  // one left: 下一个
  assert.equal(H.wxSheetText(cards, 1, true).items[2][1], '下一个');
  const none = H.wxSheetText([cards[0]], 0, false);
  assert.deepEqual(none.items.map((x) => x[0]), ['c|y|m1']);
  assert.match(none.head, /^Someone worth meeting:/);
});

test('send: the text with its menu first, then the picture; no picture, the text alone', async () => {
  const sent = [];
  const H = load({ wxkfMenu: async (_e, chat, head, items, tail) => { sent.push(['menu', chat, items.length, !!tail]); }, wxkfSendMsg: async (_e, chat, type, body) => { sent.push([type, chat, body.media_id]); } });
  const r = await H.wxSheetSend({}, 'kf|u1', [{ id: 'm1', title: 'A' }], 2, true, async () => 'MEDIA1');
  assert.deepEqual(sent, [['menu', 'kf|u1', 2, false], ['image', 'kf|u1', 'MEDIA1']]);
  assert.equal(r.sent, 2);
  // eight people: the text and two pictures, three messages
  sent.length = 0;
  const r8 = await H.wxSheetSend({}, 'kf|u1', [{ id: 'm1', title: 'A' }], 0, true, async () => ['S0', 'S1']);
  assert.deepEqual(sent.map((x) => x[0] + (x[2] || '')), ['menu1', 'imageS0', 'imageS1']);
  assert.equal(r8.sent, 3);
  sent.length = 0;
  const r2 = await H.wxSheetSend({}, 'kf|u1', [{ id: 'm1', title: 'A' }], 0, true, async () => { throw new Error('render down'); });
  assert.deepEqual(sent, [['menu', 'kf|u1', 1, false]]);
  assert.equal(r2.sent, 1);
});

test('wiring: cards with people wait in the batch on WeChat; 还要更多 drains wx:more first; the alarm sends the batch', () => {
  assert.match(src, /if \(sheet\) \{ await this\.wxBatchAdd\(contact, \{ text, pend, opt, zh: czh \}\); return "wxkf"; \}/);
  // one message left is enough now: the picture alone
  assert.match(src, /if \(sheet\) \{ await this\.wxBatchAdd/);
  assert.match(src, /"m\|wxmore": "wxmore"/);
  assert.match(src, /if \(m\.im\.kind === "wxkf" && m\.im\.act === "wxmore"\) \{\n      if \(await this\.wxFlush\(true\)/);
  // 还要更多 with nothing in wx:more: the backlog next
  assert.match(src, /if \(h && await this\.wxBacklog\(m\.contact, h,/);
  // room for four or more: eight people, two pictures
  assert.match(src, /cap = room >= 4 \? WX_SHEET \* 2 : WX_SHEET/);
  // their next message on WeChat: held cards not dumped as text, the backlog goes again (both places that show them)
  assert.equal((src.match(/await this\.wxHeldOut\(contact, h, zh, inbox\.filter\(\(x\) => x\.match\)\)/g) || []).length, 2);
  assert.match(src, /await this\.wxArm\(\)\.catch/);
  // peopleCards with f.sheet hands on the sheet's key instead of one picture per card
  assert.match(src, /for \(let from = 0; from < Math\.min\(ok\.length, WX_SHEET \* 2\); from \+= WX_SHEET\) sheets\.push\(await renderSheet\(this\.env, id, from, from \? "" : f\.foot \|\| ""\)\);/);
});

test('card-render: sheet() shoots the relay\'s sheet page from `from` and keeps it per four', () => {
  assert.match(render, /async sheet\(id, scale = 2, o = \{\}, remoteLogContext = undefined\)/);
  assert.match(render, /\/d\/\$\{id\}\?render=1&sheet=\$\{from\}/);
  assert.match(render, /deckimg:\$\{id\}:sheet\$\{from\}:jpg/);
});

test('sheet page: four wide cards from `from`, avatar (photo, else initial), name, where · @handle, line, three points; no numbers, one left edge', async () => {
  const card = (i) => ({ name: `Person ${i}`, handle: `p${i}`, aff: i === 4 ? 'HeyGen' : '', hero: `p${i}`, html: `<div><h2>Line ${i}</h2><ul><li>one ${i}</li><li>two ${i}</li><li>three ${i}</li><li>four ${i}</li></ul></div>` });
  const d = { cards: Array.from({ length: 6 }, (_, i) => card(i)) };
  const html = await deckSheetPage(d, 'abcdef012345', 4, ['', '', '', '', 'a', 'p']).text();
  assert.equal((html.match(/<section class="h"/g) || []).length, 2, 'cards 5 and 6 only');
  assert.match(html, /<div class="top"><img class="av" src="\/d\/abcdef012345\/a4\.jpg"/);
  assert.match(html, /<div class="top"><img class="av" src="\/d\/abcdef012345\/p5\.jpg"/);
  assert.doesNotMatch(html, /class="n"/, 'no number on the picture');
  assert.match(html, /ul\{margin:0;padding:0;list-style:none;/, 'points on the same left edge as the line');
  assert.match(html, /<div class="sub">HeyGen · @p4<\/div>/);
  assert.match(html, /<div class="tt">Line 4<\/div><ul><li>one 4<\/li><li>two 4<\/li><li>three 4<\/li><\/ul>/);
  const first = await deckSheetPage(d, 'abcdef012345', 0, ['', '', '', '', '', '']).text();
  assert.equal((first.match(/<section class="h"/g) || []).length, 4);
  assert.match(first, /<span class="av ini" style="background:#[0-9a-f]{6}">P<\/span>/);
});

test('backlog: the cards held or waiting for them sent again, a yes on it first, then the held, answered ones left out', async () => {
  const m = new Map(), sent = [], now = Date.now();
  const state = { stGet: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)])), stPut: async (x) => { for (const [a, b] of Object.entries(x)) m.set(a, b); } };
  const env = { RL: { get: async () => null } };
  const deps = { state, reach: async () => ({ push: true, ch: 'wxkf' }), deliver: async (c, text, pend) => { sent.push(pend.match); return 'wxkf'; } };
  const mk = (id, st, at) => m.set(`p:${id}`, { id, node: 'aie', kind: 'pair', members: ['ann', `o${id}`], at, names: { ann: 'Ann', [`o${id}`]: `O ${id}` }, texts: { ann: `card ${id}` }, status: { ann: st } });
  mk('w1', 'wait', now - 1000); mk('h1', 'held', now - 5000); mk('y1', 'wait', now - 9000); mk('done', 'held', now); mk('out', 'wxkf', now);
  m.set('a:y1:oy1', 'yes'); m.set('a:done:ann', 'no');
  m.set('x:aie:ann', ['w1', 'h1', 'y1', 'done', 'out'].map((id) => ({ id, at: now })));
  m.set('wait:aie', [{ id: 'w1', h: 'ann', at: now }, { id: 'y1', h: 'ann', at: now }, { id: 'zz', h: 'bob', at: now }]);
  // everyone on them already recorded as shown: without again they would all be dropped as repeats
  m.set('shownp2:aie:ann', { hs: ['ow1', 'oh1', 'oy1'], cards: [] });
  const r = await rebundle(env, deps, 'aie', 'ann', 'web-kann', true, {});
  assert.deepEqual(sent, ['y1', 'h1', 'w1']);
  assert.equal(r.sent, 3);
  assert.deepEqual(m.get('wait:aie').map((x) => x.id), ['zz'], 'theirs taken off the wait list, others kept');
  assert.equal(m.get('p:h1').status.ann, 'wxkf');
  // not on WeChat: nothing
  const r2 = await rebundle(env, { ...deps, reach: async () => ({ push: true, ch: 'feishu' }) }, 'aie', 'ann', 'web-fann', true, {});
  assert.equal(r2.sent, 0);
});

test('one message left: the picture alone, its last line says how many and to reply; a reply brings the rest', async () => {
  const H = load();
  assert.equal(H.wxFootLine(4, 6, true), '这 4 位可能值得认识，还有 6 位 · 回复任意一个字，告诉你他们是谁、怎么认识');
  assert.equal(H.wxFootLine(1, 0, true), '这位可能值得认识 · 回复任意一个字，告诉你他们是谁、怎么认识');
  assert.match(H.wxFootLine(2, 1, false), /^2 people worth meeting, 1 more · reply with anything/);
  assert.match(src, /if \(room < 2\) \{\n      const \[k\] = await sheetsOf\(wxFootLine\(people\.length, left\.length, zh\)\)/);
  // their reply (any words, not 还要更多): what waits in wx:more goes after the turn
  assert.match(src, /!held\.length && \(await this\.ctx\.storage\.get\("wx:more"\) \|\| \[\]\)\.length\) \{\n      this\.ctx\.waitUntil\(this\.wxFlush\(true\)/);
  // the sheet page draws the line; card-render passes it on
  const footer = H.wxFootLine(4, 6, true);
  const html = await deckSheetPage({ cards: [] }, 'abcdef012345', 0, [], footer).text();
  assert.ok(html.includes(`<div class="ft">${footer}</div>`));
  assert.match(render, /&foot=\$\{encodeURIComponent\(foot\)\}/);
});

test('opening the chat again (WeChat lets one welcome through whatever the five): who waits for them, 看看是谁', () => {
  assert.match(src, /const n = await doStub\(env\.CONTACT, await wxkfContact\(env, who, kf\) \+ "\|enam"\)\.wxWaiting\(\)/);
  assert.match(src, /`你不在的时候，有 \$\{n\} 位可能值得认识的人在等你。`, \[\["m\|wxmore", "看看是谁"\]/);
  assert.match(src, /async wxWaiting\(\) \{ const g = await this\.ctx\.storage\.get\(\["match:pending", "wx:more"\]\);/);
});

test('strong: only cards someone on them said yes to and nobody preset on them; dry counts and changes nothing', async () => {
  const m = new Map(), sent = [], now = Date.now();
  const state = { stGet: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)])), stPut: async (x) => { for (const [a, b] of Object.entries(x)) m.set(a, b); } };
  const env = { RL: { get: async () => null } };
  const deps = { state, reach: async () => ({ push: true, ch: 'wxkf' }), preset: async (h) => h === 'ospk', deliver: async (c, text, pend) => { sent.push(pend.match); return 'wxkf'; } };
  const mk = (id, other, st) => m.set(`p:${id}`, { id, node: 'aie', kind: 'pair', members: ['ann', other], at: now, names: { ann: 'Ann', [other]: other }, texts: { ann: `card ${id}` }, status: { ann: st } });
  mk('y', 'oy', 'held'); mk('n', 'on', 'held'); mk('spk', 'ospk', 'wait');
  m.set('a:y:oy', 'yes'); m.set('a:spk:ospk', 'yes');
  m.set('x:aie:ann', ['y', 'n', 'spk'].map((id) => ({ id, at: now })));
  const dry = await rebundle(env, deps, 'aie', 'ann', 'web-kann', true, {}, 4, false, { strong: true, dry: true });
  assert.equal(dry.left, 1);
  assert.deepEqual(sent, []);
  assert.equal(m.get('p:y').status.ann, 'held', 'a dry run changes nothing');
  const r = await rebundle(env, deps, 'aie', 'ann', 'web-kann', true, {}, 4, false, { strong: true });
  assert.deepEqual(sent, ['y'], 'the one with a yes, not the preset speaker, not the one nobody said yes to');
  assert.equal(r.sent, 1);
});

test('one message for the nearly stuck: their strong cards now, as one picture (wx:one), from /admin/wxrebundle {one}', () => {
  assert.match(src, /async wxOne\(contact, h, zh\) \{\n    await this\.ctx\.storage\.put\("wx:one", true\);/);
  assert.match(src, /const n = await this\.wxBacklog\(contact, h, zh, \{ strong: true, max: WX_SHEET \}\);\n      if \(n\) await this\.wxFlush\(false\);/);
  assert.match(src, /const room = await st\.get\("wx:one"\) \? 1 : await wxkfLeft\(this\.env, me\.chat\)/);
});
