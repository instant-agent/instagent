// neu.rip: cards kept in this browser from before the short-handle map get the names people go by from the relay's /shown,
// once per restore, and are saved back (11-27, testing on adbc674c: "@hanozbhathena-t25639d54" on an old card).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('a restore asks /shown for kept full ids and rewrites the kept cards', () => {
  assert.match(page, /restoring = false; down\(true\); shownFix\(\); return true;/);
  const i = page.indexOf('function shownFix('), f = page.slice(i, page.indexOf('\n  }\n', i));
  assert.match(f, /API \+ '\/shown'/); assert.match(f, /handles: hs\.slice\(0, 200\)/);
  assert.match(f, /localStorage\.setItem\(KEEP, JSON\.stringify\(kept\)\)/);
});
