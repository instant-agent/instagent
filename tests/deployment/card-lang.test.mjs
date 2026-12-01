import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-25, the user's screenshot on yusen.neu.rip: "sydney 12:00" after English turns, region zh: one grid, mixed languages
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (head) => { const a = src.indexOf(`\n  ${head}`); const b = src.indexOf('\n  }\n', a); return src.slice(a + head.length + 3, b); };
const globalZh = (text, route, region) => /^zh/.test(region || '') && !/[a-z]{3,}\s+[a-z]{3,}\s+[a-z]{3,}/i.test(text);

test('a message with no language of its own: every card follows the language the turn decided, not the region', () => {
  const body = cut('zhOf(text, route) {');
  const method = new Function('zhOf', 'isHello', 'scriptOf', `return function (text, route) {${body}\n}`)(globalZh, () => false, () => null);
  const self = { region: 'zh-CN', _turnLang: null };
  const route = { log: [{ from: 'user', text: 'find me people working on robot learning' }] };
  assert.equal(method.call(self, 'sydney 12:00', route), true, 'before the fix: region zh wins for a bare message');
  self._turnLang = { text: 'sydney 12:00', zh: false };
  assert.equal(method.call(self, 'sydney 12:00', route), false, 'the turn decided English: cards follow it');
  assert.equal(method.call(self, 'something else', route), true, 'only for the message it was decided for');
  self._turnLang = { text: '找做机器人的人', zh: true };
  assert.equal(method.call(self, '找做机器人的人', route), true);
});

test('the turn records its language once, resets it each turn, and both card paths are told it', () => {
  assert.ok(src.includes('this._turnLang = { text, zh: !!C.zh };'));
  // points path: POINTS_SYS(zh) and the personal line in zh; material path: an explicit language line
  assert.ok(src.includes('{ role: "system", content: POINTS_SYS(zh) }'));
  assert.ok(src.includes('LANGUAGE: write every word of the card in ${zh ? zh === "hant" ? "Traditional Chinese (繁體中文)" : "Simplified Chinese (简体中文)" : "English"}, whatever the language of the request or of the material.'));
  // and both get the same zh: the method above
  assert.ok(src.includes('this.cardFor(m, i, text, this.zhOf(text, route))'));
});
