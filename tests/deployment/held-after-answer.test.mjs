import './log-test-context.mjs';
// 2.1 + 2.3 (11-29 recheck): "今晚有人一起吃饭么" went to want + find_people, and its reply was ten held requests in English
// with the question lost under them. Summon is named where the prompt sends searches; what waited comes after the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('2.1: the routing line that sends searches to find_people names summon for company, by meaning', () => {
  assert.match(src, /who should I meet, more like that\): find_people\. Wanting company for something they will do themselves \(a meal, a drink, a walk, a table, a session: 今晚有人一起吃饭么, anyone up for dinner\?\) is summon: they start it and others join; it is not a search/);
});

test('2.3: on a message turn what waited comes after the answer, in the language of that message, never in its place', () => {
  const held = src.slice(src.indexOf('  async hHeld(contact, onPart, o = {}) {'), src.indexOf('  // what waits on this thread (hHeld), pushed now'));
  assert.match(held, /const defer = !o\.visit, knocks = \[\];/);
  assert.match(held, /const own = o\.text \? \(zhSaid\(o\.text\) \? true : langOfText\(o\.text\) === "en" \? false : null\) : null;\n\s+const zh = own \?\? await this\.talkZh\(contact\);/);
  assert.match(held, /if \(defer\) \{[\s\S]*?this\._heldAfter = \{ out, knocks, zh, web: asCard \};[\s\S]*?return;\n\s+\}/);
  assert.match(src, /await this\.hHeld\(contact, onPart, \{ text \}\)/);
  const turn = src.slice(src.indexOf('  async inboundTurn(contact, text, threadRef, onPart'), src.indexOf('  async inboundTurnLogged('));
  assert.ok(turn.indexOf('this.inboundTurnLogged(') < turn.indexOf('const after = this._heldAfter;'), 'after the answer');
  assert.match(turn, /if \(n && n <= 3\) for \(const k of after\.knocks\) await this\.rec\("out", "net", k\)/);
  assert.match(turn, /after\.zh \? `另外有 \$\{n\} 个人想认识你，在 Mutual 里可以一个个看。` : `\$\{n\} more people would like to meet you; they're in Mutual, one by one\.`/);
  assert.match(turn, /const back = \[\.\.\.this\._heldAfter\?\.out \|\| \[\], \.\.\.\(this\._heldLater \|\| \[\]\)\]/, 'a failed turn keeps them for the next');
});

test('held things are never the answer: a turn with nothing said is asked once more', () => {
  assert.match(src, /if \(!calls\.length && !String\(o\.say \|\| ""\)\.trim\(\) && !C\.shows\.length && !this\._welcomed && step < HX\.STEPS - 1\) \{/);
});
