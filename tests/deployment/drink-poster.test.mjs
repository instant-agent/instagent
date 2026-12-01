import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-06, the user: the drinks poster with the first drink code, and on the first reply of today's new web visitors
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the first code goes with the poster in their language, on their app', () => {
  assert.match(src, /else if \(fresh && !o\.dry\) await connThread\(env, me\.contact\)\.posterPush\(me\.contact, me\.zh\)/);
  assert.match(src, /async posterPush\(contact, zh\) \{/);
  assert.match(src, /posters\/\$\{zh \? "zh" : "en"\}\/drinks\.png\?v=\$\{POSTER_V\}/);
  assert.match(src, /return this\.connSend\(contact, DRINK_POSTER\(zh\), null\);/);
});
test('a new web visitor today gets it on the first thing said to them, in the same message', () => {
  assert.match(src, /var DRINK_DAY = "2026-11-06";/);
  assert.match(src, /let poster = onPart && \/\^web-s\/\.test\(String\(contact\)\) && DRINK_DAY === /);
  assert.match(src, /t = `\$\{DRINK_POSTER\(zhSaid\(text\) \|\| \/\[\\u3400-\\u9fff\]\/\.test\(t\)\)\}\\n\\n\$\{t\}`;/);
});
