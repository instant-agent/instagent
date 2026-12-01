import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-05, the user, after binding @yipeng with a link code and hearing nothing until he asked: "一定要主动推，否则用户体验
// 就不行。尤其是那些 speaker，他真连上了，你不主动推，他也不知道别人找他"
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('what waited is pushed the moment a chat is bound, by a link code or a claim code', () => {
  assert.match(src, /if \(linked\) \{ await imSend\(env, im, linked\); await bindPush\(env, contact\); return; \}/);
  assert.match(src, /if \(claimed\) \{ await imSend\(env, im, claimed\); await bindPush\(env, contact\); return; \}/);
  assert.match(src, /async function bindPush\(env, contact\) \{\n  if \(!await ownerOf\(env, contact\)[^\n]*\n  await doStub\(env\.CONTACT, contact \+ "\|enam"\)\.heldPush\(contact\)/);
  assert.match(src, /async heldPush\(contact\) \{\n    let msg = null;\n    await this\.hHeld\(contact, async \(m\) => \{ msg = m; \}\);\n    if \(msg\) await this\.connSend\(contact, msg, null\);/);
  assert.ok(!/comes with your next message here/.test(src));
});

test('one request to meet is shown once, even when it was held twice in two languages', async () => {
  const cut = src.slice(src.indexOf('  async hHeld(contact, onPart, o = {}) {'), src.indexOf('  // what waits on this thread (hHeld), pushed now'));
  assert.match(cut, /const kh = c\.who\?\.\[pk\]\?\.handle;\n\s+if \(!shown\.has\(pair\) && !\(kh && out\.some\(\(t\) => String\(t \|\| ""\)\.includes\(`\(@\$\{kh\}\)`\)\)\)\) ask\(/);
});

// 11-29, a walk of the neu.rip page: every request came as five lines of text and as a card, at different moments
test('on a page that draws each request to meet as a card, its words go to the record and are not shown beside it', async () => {
  const cut = src.slice(src.indexOf('  async hHeld(contact, onPart, o = {}) {'), src.indexOf('  // what waits on this thread (hHeld), pushed now'));
  assert.match(cut, /const asCard = String\(contact\)\.startsWith\("web-"\) && env\.CONN_SYNC === "on";/);
  // (2.3, 11-29) on a message turn the record takes them after the answer (inboundTurn), on a page visit at once
  assert.match(cut, /const ask = \(m\) => asCard \? \(defer \? knocks\.push\(m\) : this\.rec\("out", "net", m\)\) : say\(m\);/);
  assert.match(cut, /if \(m\.pair \|\| m\.asks\) ask\(m\.text\); else say\(m\.text\);/);
  // several merged into one message are marked as requests where they are held
  // (11-30: and whom they hold, so a reply on the summary goes to that one or is asked about)
  assert.match(src, /: rest\.every\(\(x\) => x\.kind === "knock"\) \? \{ kind: "asks", \.\.\.uniq\.length \? \{ refs: uniq \} : \{\} \}/);
  assert.match(src, /out = await dispatch\(rest, \(mine\) => digestText\(mine, zh\), pend\);/);
  assert.match(src, /\.\.\.pend\?\.kind === "asks" \? \{ asks: true \} : \{\}/);
});
