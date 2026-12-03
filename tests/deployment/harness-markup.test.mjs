import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Model-only placeholders are neither user-visible answers nor user messages.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('function hParse(raw) {'), src.indexOf('__name(hParse, "hParse");'));
const hParse = new Function('looseJSON', `${body}\nreturn hParse;`)((t) => JSON.parse(t));

test('markup with no words is an empty turn, never an answer', () => {
  assert.deepEqual(hParse('<invoke_placeholder/> <invoke_placeholder/>'), { calls: [], say: '' });
  assert.deepEqual(hParse('<foo></foo>'), { calls: [], say: '' });
});
test('words keep, stray tags around them go', () => {
  assert.deepEqual(hParse('好的，已经发过去了。'), { calls: [], say: '好的，已经发过去了。' });
  assert.deepEqual(hParse('<invoke_placeholder/> 链接在上面。'), { calls: [], say: '链接在上面。' });
  assert.equal(hParse('<invoke name="status"></invoke>').calls[0].tool, 'status');
});
