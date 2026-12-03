import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('held things are never the answer: a turn with nothing said is asked once more', () => {
  assert.match(src, /if \(!calls\.length && !String\(o\.say \|\| ""\)\.trim\(\) && !C\.shows\.length && !this\._welcomed && step < HX\.STEPS - 1\) \{/);
});
