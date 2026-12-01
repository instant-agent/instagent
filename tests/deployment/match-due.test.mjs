import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchDue } from '../../relink-relay/live/match.js';

// 11-06, the matching job runs only when something is new: at most every gap minutes while people are active, and once
// every beat minutes when nothing happens
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const toml = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
const M = 6e4, t = 1e12;

test('the first run goes at once', () => assert.equal(matchDue(t, 0, 0, 2, 60), true));
test('nothing new: no run until the beat', () => {
  assert.equal(matchDue(t + 5 * M, t - M, t, 2, 60), false);
  assert.equal(matchDue(t + 59 * M, t - M, t, 2, 60), false);
  assert.equal(matchDue(t + 60 * M, t - M, t, 2, 60), true);
});
test('something new: a run after the gap, not before', () => {
  assert.equal(matchDue(t + M, t + 30e3, t, 2, 60), false);
  assert.equal(matchDue(t + 2 * M, t + 30e3, t, 2, 60), true);
});
test('what people do pokes the job, the cards and replies do not', () => {
  const poke = src.match(/MATCH_POKE = \/\* @__PURE__ \*\/ new Set\(\[([^\]]*)\]\)/)[1];
  for (const k of ['msg', 'tap', 'card', 'join', 'bot', 'conn']) assert.ok(poke.includes(`"${k}"`), k);
  for (const k of ['match', 'out', 'reply', 'err']) assert.ok(!poke.includes(`"${k}"`), k);
  assert.match(toml, /^MATCH_GAP = "2"$/m);
  assert.match(toml, /^MATCH_BEAT = "60"$/m);
});
