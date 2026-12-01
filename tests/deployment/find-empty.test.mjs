// 11-24, testing LA150-3 t104: a plain search ranked 3,103, shortlisted 70 and ended on "这次没拿到回答" with no error
// logged: the pick said nothing (no intro, nobody) and the empty answer became the reply
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a pick that says nothing is asked once more, and its start is logged', () => {
  assert.match(disc, /let raw = await stream\(env, pickMsgs, 1600, progressive\);/);
  assert.match(disc, /if \(!String\(intro \|\| ""\)\.trim\(\) && !matches\.length\) \{\n    projectLog\.error\("find pick empty"/);
  assert.match(disc, /const again = await stream\(env, pickMsgs, 1600, progressive\)/);
});

test('a search with nothing to say goes back to the main loop once, which says it in its own words', () => {
  const i = src.indexOf('this._unans = { to: FINDER,');
  assert.ok(i > 0);
  const block = src.slice(i - 700, i + 1100);
  assert.match(block, /!String\(f\.answer \|\| ""\)\.trim\(\) && !f\.material\?\.length && this\.env\.EXITS_LOOP === "on" && !this\._unans/);
  assert.match(block, /const d2 = await this\.hDecide\(/);
  assert.ok(block.indexOf('continue;') < block.indexOf('reply = f.answer;'));
  assert.match(src, /if \(this\._unans\?\.to === FINDER\) S\.lines\.push\(`Already tried this turn: the people search for this came back with nothing to say/);
});
