import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../relink-relay/live/conncard.js';

// The card two people get once both said yes (11-05, the user on the knock cards v6: "就这个版本吧"; a short title like a
// prophecy, a verdict only in the line under it; one language per person; a smaller dawn light and a bright silver edge).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };

const P = (zh, extra = {}) => ({ kind: 'conn', cards: [{}], conn: { zh, title: zh ? '记住，再找回' : 'First book, next story', sub: zh ? 'MemLoop 缺的图片召回，正是你做的' : 'Her first round, your stage exactly',
  me: { name: '陈默', handle: 'chenmo', acc: '#5f7fa3', motif: 'stars', key: 'chenmo' }, other: { name: '林小禾', handle: 'linxiaohe', acc: '#b0704f', motif: 'rings', key: 'linxiaohe' }, ...extra } });

test('the title: at most 8 Chinese characters or 5 English words, no full stop', () => {
  assert.ok(C.ccTitleOk('记住，再找回', true));
  assert.ok(C.ccTitleOk('先开口，再动起来', true));
  assert.ok(!C.ccTitleOk('一个在教记住一个在教找回', true));
  assert.ok(!C.ccTitleOk('记住再找回。', true));
  assert.ok(C.ccTitleOk('First book, next story', false));
  assert.ok(!C.ccTitleOk('Two builders who should really meet', false));
  assert.ok(!C.ccTitleOk('', true));
  // what fits the card's width at its size (prod 11-05: "Two signals, one new loop" was cut)
  assert.ok(!C.ccTitleOk('Two signals, meeting in loops', false));
  assert.ok(!C.ccSubOk('One builds what others can trust; the other connects people who need it', false));
});

test('one language per card: a Chinese reader gets Chinese only, an English reader English only', () => {
  const zh = C.connCardPage(P(true));
  assert.match(zh, /和 <b>林小禾<\/b> @linxiaohe 在这里就可以互相发消息了/);
  assert.match(zh, /已连上/);
  assert.doesNotMatch(zh, /Connected|Message /);
  const en = C.connCardPage(P(false));
  assert.match(en, /Message <b>林小禾<\/b> @linxiaohe right here/);
  assert.match(en, /Connected/);
  assert.doesNotMatch(en, /已连上|互相发消息/);
});

test('the card: both handles, the silver edge, the corner light, every line one line', () => {
  const h = C.connCardPage(P(true), { other: 'data:image/jpeg;base64,AAAA' });
  assert.match(h, /<b>@linxiaohe<\/b> · @chenmo/);
  assert.match(h, /url\(data:image\/jpeg;base64,AAAA\)/);
  assert.match(h, /\.card::after\{[^}]*linear-gradient\(135deg,#fff/);
  assert.match(h, /radial-gradient\(42% 30% at 100% 0%/);
  assert.equal((h.match(/class="one[ "]/g) || []).length, 4);
  // card-render's own card size gives way to this one's
  assert.match(h, /height:auto!important/);
  assert.match(h, /<main class="deck"><section class="card"/);
  // a longer title a size smaller
  assert.match(C.connCardPage(P(true, { title: '信号相遇，环环相扣' })), /class="one ttl" style="font-size:26px"/);
  // the same two people, the same picture
  assert.equal(C.ccArt(P(true).conn.other, P(true).conn.me), C.ccArt(P(true).conn.other, P(true).conn.me));
  // what someone wrote is never markup
  assert.doesNotMatch(C.connCardPage(P(true, { title: '<script>x</script>' })), /<script>x/);
});

test('a set of two cards for the pair: one block per person, in that person’s language, with a pattern each', () => {
  assert.deepEqual(Object.keys(C.CC_SCHEMA), ['a', 'b']);
  assert.deepEqual(Object.keys(C.CC_SCHEMA.a), ['title', 'sub', 'motif']);
  const m = C.ccPrompt({ name: 'A', handle: 'a', about: 'voice agents', zh: true }, { name: 'B', about: 'robot arms', zh: false });
  assert.match(m[0].content, /prophecy/);
  assert.match(m[0].content, /does not describe or judge/);
  assert.match(m[0].content, /A: Chinese, B: English/);
  assert.match(m[0].content, /A's card, Chinese: title at most 8 characters/);
  assert.match(m[0].content, /B's card, English: title at most 5 short words/);
  assert.match(m[0].content, /"a": \{"title": "\.\.\.", "sub": "\.\.\.", "motif": "\.\.\."\}/);
  assert.match(m[1].content, /voice agents/);
  assert.match(m[1].content, /robot arms/);
});

test('colour: both with their own, the light card of the two blended; one or none, the dark card', () => {
  const light = C.connCardPage(P(true, { light: true }));
  assert.match(light, /background:linear-gradient\(90deg,rgb\(/);
  assert.match(light, /mix-blend-mode:multiply/);
  assert.match(light, /class="card light"/);
  const dark = C.connCardPage(P(true));
  assert.match(dark, /#111214\}/);
  assert.match(dark, /mix-blend-mode:screen/);
  assert.ok(C.ccOwn('#b0704f') && !C.ccOwn('') && !C.ccOwn(null));
  assert.match(cut('async function connCardSend(', '__name(connCardSend'), /const light = ccOwn\(A\.own\) && ccOwn\(B\.own\);/);
});

test('sent only when both said yes: both asked, or a request accepted; never for a direct-accept setting alone', () => {
  const ks = cut('async connKnockSend(', 'async connAnswer(');
  assert.match(ks, /if \(r\.mutual\) this\.connCardLater\?\.\(/);
  const an = cut('async connAnswer(', 'async connNext(');
  assert.match(an, /if \(act === "accept"\) \{[\s\S]*this\.connCardLater\?\.\(/);
  assert.match(src, /connCardLater\(a, b\) \{ this\.ctx\.waitUntil\(connCardSend\(this\.env, a, b\)/);
  // the page is its own, the deck has one card for card-render
  const job = cut('async function connCardSend(', '__name(connCardSend');
  assert.match(job, /kind: "conn", handle: "", cards: \[\{\}\]/);
  // a bot's handle is its key when only that is given (prod 11-05: a dry check by key had no names); a chat key has none
  assert.match(job, /const side = \(p\) => connSideOf\(env, p\);/);
  assert.match(cut('async function connSideOf(', '__name(connSideOf'), /isChatKey\(p\.pk\) \? null : String\(p\.handle \|\| p\.pk\)/);
  // made fresh for every pair (no copy kept for reuse); one yes never sends twice
  assert.doesNotMatch(job, /final:|conncard:\$\{connPair/);
  assert.match(job, /conncard:sent:\$\{connPair\(a\.pk, b\.pk\)\}/);
  assert.match(job, /if \(!o\.dry && await env\.RL\.get\(sk\)\)/);
  // only the same yes twice is stopped (ten minutes), and a pair whose cards did not go is not stopped (the queue, 11-05)
  assert.match(job, /env\.RL\.put\(sk, String\(t0\), \{ expirationTtl: 600 \}\)/);
  assert.match(job, /await env\.RL\.delete\(sk\)/);
  assert.match(job, /Too long: /);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"conncard\.js"/);
});

test('the connection card goes with the other person\'s person card, one message on iMessage and WhatsApp', async () => {
  const { readFile } = await import('node:fs/promises');
  const s = await readFile(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  // 11-06, the user: "你说这个 Edward 和我联系上了，但下面应该推一张他的人物卡片"; a lone card came as a file on iMessage
  assert.match(s, /async connPic\(contact, url, id, other = null\)/);
  assert.match(s, /this\.matchPics\(contact, \{ people: \[other\] \}, \(media\) => send\(\[url, \.\.\.media\]\)\)/);
  assert.match(s, /await withPerson\(\(m\) => sendLoopBinding\(this\.env, me\.chat, "", me\.ch, m\)\);/);
  assert.match(s, /connPic\(me\.contact, url, id, other\.handle \? \{ handle: other\.handle, name: other\.name, affiliation: other\.aff/);
});
