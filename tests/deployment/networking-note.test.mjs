import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-04, the user: the first tap on networking says, briefly, that people are still arriving and more matches come
// from lunchtime on day one; only on AIE Shanghai and only until then
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the first networking tap says more matches come from day one lunchtime, until then', () => {
  const at = src.indexOf('if (tool === "setup_start") {'), block = src.slice(at, src.indexOf('if (tool === "setup_relate")', at));
  assert.match(block, /const early = node === \(this\.env\.IM_NODE \|\| IM_NODE\) && Date\.now\(\) < Date\.parse\("2026-11-05T13:00:00\+08:00"\)/);
  assert.match(block, /大家还在陆续进来，第一天中午之后会开始匹配到更多人。/);
  assert.match(block, /expect more matches from lunchtime on day one/);
  // only on a fresh start: "already under way" says nothing more
  assert.ok(block.indexOf('if (!fresh) return') < block.indexOf('const early'));
});
