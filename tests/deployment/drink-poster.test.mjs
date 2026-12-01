import test from 'node:test';
import assert from 'node:assert/strict';
import { firstWebPoster } from '../../relink-relay/live/instant/first-web-poster.js';
import { readFileSync } from 'node:fs';

// 11-06, the user: the drinks poster with the first drink code, and on the first reply of today's new web visitors
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the first code goes with the poster in their language, on their app', () => {
  assert.match(src, /else if \(fresh && !o\.dry\) await connThread\(env, me\.contact\)\.posterPush\(me\.contact, me\.zh\)/);
  assert.match(src, /async posterPush\(contact, zh\) \{/);
  assert.match(src, /posters\/\$\{zh \? "zh" : "en"\}\/drinks\.png\?v=\$\{POSTER_V\}/);
  assert.match(src, /return this\.connSend\(contact, DRINK_POSTER\(zh\), null\);/);
});
test('the original event attaches its poster only once, while standalone conversations stay plain on the same date', () => {
  const opts = { enabled: true, contact: 'web-s0123456789ab', day: '2026-11-06', now: Date.parse('2026-11-06T00:00:00Z'), previousMessages: () => 0, poster: () => '[poster]' };
  const original = firstWebPoster(opts);
  assert.equal(original('[[metadata]]'), '[[metadata]]');
  assert.equal(original('Hello!'), '[poster]\n\nHello!');
  assert.equal(original('Follow-up.'), 'Follow-up.');
  assert.equal(firstWebPoster({ ...opts, previousMessages: () => 1 })('Hello!'), 'Hello!');
  const personal = firstWebPoster({ ...opts, enabled: false, previousMessages: () => assert.fail('no event history lookup') });
  assert.equal(personal('Hello!'), 'Hello!');
});
