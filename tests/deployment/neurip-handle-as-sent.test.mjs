// neu.rip: a person card shows the handle the relay sends, on both environments (11-27, the Yusen walk P1-6; networking's
// short-handle map is in on staging and production, and the people whose short form is not unique arrive full).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('the handle is shown as sent, never cut by the page', () => {
  const m = page.match(/var pcH = function\(h\)\{ (.*?) \};\n/);
  assert.ok(m);
  const run = (h) => new Function('h', m[1])(h);
  assert.equal(run('jiangnanye'), 'jiangnanye');
  assert.equal(run('weichen-a555825'), 'weichen-a555825', 'a shared base keeps the full handle');
  assert.doesNotMatch(m[1], /replace\(/);
});
