// 11-23 (the user via the context session: "归因要清楚"): each web turn in the test environment ends with a trace line
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('only the staging request reads the contact thread trace', () => {
  assert.match(src, /if \(env\.RELAY_ENV === "staging" && r\) r\.trace = await t\.traceOf\(\)/);
});
