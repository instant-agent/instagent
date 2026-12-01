// 11-29: a WhatsApp people search on staging reset its isolate ("exceeded its memory limit") and the user got only
// "send it again" 24 s later. The directory's vectors no longer sit in a module-level cache, the search asks the bots
// for evidence eight at a time, a lost app turn with nothing sent runs again once, and the watchdog looks every 30 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vecPack, vecOf } from '../../relink-relay/live/dir-store.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
const store = readFileSync(new URL('../../relink-relay/live/dir-store.js', import.meta.url), 'utf8');

test('a packed vector unpacks into a fresh Float32Array with its values, and nothing is cached', () => {
  const v = Array.from({ length: 1024 }, (_, i) => Math.sin(i));
  const e = { handle: 'x', ...vecPack(v) };
  const a = vecOf(e), b = vecOf(e);
  assert.ok(a instanceof Float32Array && a.length === 1024);
  assert.notEqual(a, b);
  const cos = (p, q) => { let d = 0, x = 0, y = 0; for (let i = 0; i < p.length; i++) { d += p[i] * q[i]; x += p[i] * p[i]; y += q[i] * q[i]; } return d / Math.sqrt(x * y); };
  assert.ok(cos(a, v) > 0.999);
  assert.doesNotMatch(store, /const unpacked = new Map\(\)/);
  assert.equal(vecOf({ handle: 'y', vec: new Float32Array([1, 2]) }).length, 2);
});

test('the search asks for evidence eight bots at a time, keeping the order', () => {
  assert.match(disc, /export const EVIDENCE_AT_ONCE = 8;/);
  assert.match(disc, /Array\.from\(\{ length: Math\.min\(EVIDENCE_AT_ONCE, shortlist\.length\) \}, async \(\) => \{ while \(nextI < shortlist\.length\) \{ const i = nextI\+\+; got\[i\] = await one\(shortlist\[i\]\); \} \}\)/);
  assert.doesNotMatch(disc, /const got = await Promise\.all\(shortlist\.map/);
});

test('a lost app turn with nothing sent runs again once; the watchdog looks every 30 s', () => {
  assert.match(src, /var WATCHDOG_MS = 3e4;/);
  assert.match(src, /this\.watchdogAt = Date\.now\(\) \+ WATCHDOG_MS;/);
  assert.match(src, /else if \(left && this\.busy\) \{ this\.watchdogAt = Date\.now\(\) \+ WATCHDOG_MS; await this\.ctx\.storage\.setAlarm\(this\.watchdogAt\); return; \}/);
  assert.match(src, /if \(m\.im && !inf\.imOut && tries < 1\) \{/);
  assert.match(src, /try \{ await this\.imTurn\(m\); await this\.ctx\.storage\.delete\("inflight"\); \}/);
  assert.match(src, /inf && !inf\.imOut \? this\.ctx\.storage\.put\("inflight", \{ \.\.\.inf, imOut: true \}\)/);
});

test('an app turn makes no web data cards', () => {
  assert.ok(src.includes('async imTurn(m) { return IM_TURN.run({ kind: m.im.kind || "", im: m.im }, () => m.im.kind === "feishu" ? withFeishuApp(m.im.app || "", () => this.imTurnRun(m)) : m.im.kind === "dingtalk" ? withDingtalkApp(m.im.app || "", () => this.imTurnRun(m)) : this.imTurnRun(m)); }'), 'an app turn runs inside IM_TURN (11-29: a flag on the shared object leaked into web turns)');
  // set inside the try whose finally clears it: an early answer before it never leaves it on for later web turns (11-29)
  assert.match(src, /!im && !IM_TURN\.getStore\(\) && !f\.sheet/);
});
