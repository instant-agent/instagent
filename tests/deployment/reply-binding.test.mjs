// 11-30, the user on two staging threads: a reply to @miguelabatista's message went to Vincent Marciano Fan (the open
// chat), and qsx's reply to @peng's request, which came in a summary, was read as nobody's (and STATE named the reader
// as the sender). "这个非常麻烦必须做精准": the message replied to decides whom the words are for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const h = src.slice(src.indexOf('  async hConn('), src.indexOf('  cardNote('));

test('a reply to a message from one person goes to that person; to a summary of several, it is asked about', () => {
  assert.match(h, /const refTo = \/\^conn\\\|\/\.test\(this\._ref \|\| ""\) \? \[String\(this\._ref\)\.split\("\|"\)\[3\]\]/);
  assert.match(h, /if \(refTo\.length && !wrote\.length && \["knock", "tell", "share_contact"\]\.includes\(tool\) && !refTo\.includes\(pk\)\) \{/);
  assert.match(h, /if \(refTo\.length === 1\) \{ pk = refTo\[0\]; ambig = null; \}/);
  assert.match(h, /是给哪一位？回 @handle 就行。/);
  // the parse itself: conn|<a>|<b>|<other> and conns|<a>|<b>|<other>;…
  const refOf = (r) => /^conn\|/.test(r) ? [r.split('|')[3]] : /^conns\|/.test(r) ? r.slice(6).split(';').map((x) => x.split('|')[2]).filter(Boolean) : [];
  assert.deepEqual(refOf('conn|miguelabatista|peng|miguelabatista'), ['miguelabatista']);
  assert.deepEqual(refOf('conns|peng|qsx|peng;mira|qsx|mira'), ['peng', 'mira']);
});

test('STATE names the sender of the message replied to (index 3), not the reader', () => {
  assert.doesNotMatch(src, /const \[, rp, ro\] = ref\.split\("\|"\)/);
  assert.match(src, /const \[, ra, rb, ro\] = ref\.split\("\|"\), rp = `\$\{ra\}\|\$\{rb\}`;/);
  assert.match(src, /to a summary with \$\{/);
});

test('a summary records whom it carries; one request alone keeps its pair', () => {
  const f = src.slice(src.indexOf('  async digestFlush('), src.indexOf('  async digestFlush(') + 4000);
  assert.match(f, /const pend = uniq\.length === 1 && rest\.length === 1 && uniq\[0\]\.kind === "chat" \? \{ pair: uniq\[0\]\.pair, other: uniq\[0\]\.other, kind: "chat" \} : rest\.every\(\(x\) => x\.kind === "knock"\) \? \{ kind: "asks", \.\.\.uniq\.length \? \{ refs: uniq \} : \{\} \}/);
  assert.match(src, /: pend\?\.refs\?\.length \? `conns\|\$\{pend\.refs\.map\(\(r\) => `\$\{r\.pair\}\|\$\{r\.other\}`\)\.join\(";"\)\}` : null;/);
});

test('words passed on keep the reply to them in the language they were using', () => {
  assert.match(h, /const passOn = \["tell", "knock", "share_contact"\]\.includes\(tool\) && typeof C\.z0 === "boolean";/);
  assert.match(h, /zh = passOn \? C\.z0 : C\.zh/);
  assert.match(src, /const C = \{ z0, contact, text, onPart,/);
});

test('a request card is in the language the receiver last wrote in', () => {
  const t = src.slice(src.indexOf('  async talkZh(contact) {'), src.indexOf('  async talkZh(contact) {') + 1400);
  assert.match(t, /const hz = await this\.ctx\.storage\.get\("h:zh"\);\n    if \(typeof hz === "boolean"\) return hz;/);
  assert.ok(t.indexOf('"h:zh"') < t.indexOf('storage.get("lang")'));
});

// 11-30, the user replied "什么是基准强暴露" to the morning's E3 card of Haiyang Shen and got a programme search: E3 decks
// (11-29) kept cards as {} so no reply or tapback on one named its person
test('a reply or tapback on an E3 people picture names that person', () => {
  assert.match(src, /decks\[dm\[1\]\] = d \? \(d\.cards \|\| \[\]\)\.map\(\(c, i\) => c\.handle \|\| d\.people\?\.\[i\]\?\.handle \|\| d\.handle \|\| null\)/);
  assert.match(src, /people: ppl, cards: ppl\.map\(\(p\) => \(\{ \.\.\.p\?\.handle \? \{ handle: p\.handle \} : \{\} \}\)\)/);
});

// 11-30, the user: "我明明问的是 haiyang shen 为什么是 qsx回答": a reply on a card sent before cards kept their people went
// to the agent last talked with
test('a reply to a message nothing here names is not for the agent last talked with', () => {
  assert.match(src, /this\._replyUnknown = !!threadRef && !this\._ref && !this\._aboutRow\?\.who;/);
  assert.match(src, /if \(this\._replyUnknown\) lines\.push\("Their newest message is a reply, in their app, to an earlier message this record cannot tie to anyone/);
  assert.match(src, /if \(route\.active && route\.last === route\.active && !this\._replyUnknown\) lines\.push\(`Currently talking with @/);
});
