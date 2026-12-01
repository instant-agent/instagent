// 11-23 (the user via the context session: "归因要清楚"): each web turn in the test environment ends with a trace line
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the trace is started per turn and filled where the turn decides', () => {
  assert.match(src, /async inbound\(contact, text, threadRef, onPart, att = \[\], sender = null, onStatus, remoteLogContext = undefined\) \{[\s\S]*?this\._uid = 0; this\._pch = undefined;\n    this\._tr = \{ at: /);
  assert.match(src, /this\._tr\?\.steps\.push\(\{ step, at_ms:/);
  for (const by of ['judgeBlocks', 'holdHandover', 'fixTarget']) assert.ok(src.includes(`by: "${by}"`), by);
  assert.match(src, /this\._tr\.judge = \{ at_ms:.*refers_to: j\?\.refers_to \?\? null, action: j\?\.action \?\? null, pick: j\?\.pick \?\? null, filter_delta:/);
  assert.match(src, /this\._tr\.jev = \{ ms: Date\.now\(\) - t0, top: pr\.slice\(0, 2\) \}/);
  assert.equal((src.match(/filters: d\.filters, kept: d\.kept, background: d\.background, trace: this\._tr, parts: d\.parts, meal: d\.meal, cuisine: d\.cuisine \}/g) || []).length, 3);
});

test('only the staging request reads the contact thread trace', () => {
  assert.match(src, /if \(env\.RELAY_ENV === "staging" && r\) r\.trace = await t\.traceOf\(\)/);
});
