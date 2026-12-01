import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-26 small caps and keys, found in PR #70 by tomqiaozc.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const line = (src, start) => {
  const a = src.indexOf(start);
  assert.ok(a >= 0, start);
  return src.slice(a, src.indexOf('\n', a));
};

test('the harness "same call twice" signature does not depend on key order', () => {
  const stmt = line(read('../../relink-relay/live/index.js'), 'const sig = `${c.tool} ');
  const sig = new Function('c', 'args', `${stmt}\nreturn sig;`);
  const c = { tool: 'find_people' };
  assert.equal(sig(c, { q: 'robotics', n: 3, f: { b: 1, a: 2 } }), sig(c, { f: { a: 2, b: 1 }, n: 3, q: 'robotics' }));
  assert.notEqual(sig(c, { q: 'robotics' }), sig(c, { q: 'vision' }));
  // arrays keep their order: a different order is a different call
  assert.notEqual(sig(c, { hs: ['a', 'b'] }), sig(c, { hs: ['b', 'a'] }));
  assert.equal(sig(c, { a: null, b: [{ y: 1, x: 2 }] }), sig(c, { b: [{ x: 2, y: 1 }], a: null }));
});

test('the WeCom kf bridge keeps its in-memory seen set as small as its saved list', () => {
  const fn = line(read('../../aie-shanghai/wecom-kf-bridge/server.js'), 'function markSeen(id)');
  const make = new Function('state', 'seen', `${fn}\nreturn markSeen;`);
  const state = { seen: [] }, seen = new Set();
  const markSeen = make(state, seen);
  for (let i = 0; i < 10000; i++) markSeen(`m${i}`);
  assert.ok(state.seen.length <= 3000);
  assert.equal(seen.size, state.seen.length);
  assert.ok(seen.has('m9999'));
  assert.ok(!seen.has('m0'));
  assert.deepEqual([...seen], state.seen);
});

test('the event-room whole-text cache holds at most 2,000 people, dropping the oldest', async () => {
  const room = read('../../relink-relay/live/event-room.js');
  const a = room.indexOf('const WHOLE = new Map();'), b = room.indexOf('export const wholeForget', a);
  const { wholeOf, WHOLE } = new Function('FULL', 'withTimeout', 'wholeText', `${room.slice(a, b)}\nreturn { wholeOf, WHOLE };`)(
    { TTL: 6e5 }, (p) => p, (p) => `text of ${p.handle}`);
  for (let i = 0; i < 2500; i++) await wholeOf({}, { handle: `h${i}`, chat: true, fp: 'f' }, 1000);
  assert.ok(WHOLE.size <= 2001);
  assert.ok(!WHOLE.has('h0'));
  assert.ok(WHOLE.has('h2499'));
});
