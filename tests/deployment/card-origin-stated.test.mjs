import './log-test-context.mjs';
// 11-28, the user: "在'哪里长大'这个事情有啥问题吗？来自哪里这都不能说了，那怎么介绍呢？…不能是价值这些别人的，说自己的这个有啥问题呢？"
// The 11-23 rule was never infer origin, race, ethnicity or body, and never match on them. #168 had turned it into
// "never state"; what a person says about themselves comes back, never guessed, never judged. Then: "这些可以拿来匹配啊，为什么不能呢？"
// so a search may ask for stated origin like any place or interest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_OTHER_SYS, COLLIDE_SYS, PERSON_CHECK_SYS } from '../../relink-relay/live/instant/card-data.js';
import { DIGEST_SYS as pa } from '../../relink-relay/live/context/person-voice.js';
import { live } from './support/live-modules.mjs';
const { CHAR_SYS, PERSONAL_SYS } = await live('context/person-cards.js');

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const RULE = 'origin, nationality, ethnicity, religion and body are never inferred or guessed from a name, an affiliation or looks, and never used to judge, praise or criticise anyone; a search may ask for them like any interest or place';

test('stated, never inferred, never judged: the card, the character file, the personal line and the life field', () => {
  for (const zh of [true, false]) assert.ok(CARD_OTHER_SYS('work', zh, true).includes(RULE));
  for (const sys of [CHAR_SYS, PERSONAL_SYS]) assert.ok(sys.includes(RULE), 'character file + personal line');
  assert.ok(pa.includes(RULE));
  assert.match([src, CHAR_SYS, PERSONAL_SYS].join('\n'), /Background such as where they grew up or live counts/);
  assert.match(pa, /where they grew up or live, languages they speak/);
  assert.match(pa, /Never guess from a name, an origin or an affiliation/, 'life-no-guess stays');
});

test('the never-state wording from #168 is gone everywhere', () => {
  const all = [CARD_OTHER_SYS('work', true, true), CARD_OTHER_SYS('work', false, false), COLLIDE_SYS(true), PERSON_CHECK_SYS, src, pa, CHAR_SYS, PERSONAL_SYS].join('\n');
  assert.doesNotMatch(all, /not even when the material states them|not even when stated|Nowhere in the file: origin|where they grew up or come from is origin/);
});

test('a stated hometown is a person detail; the hook may use it; guesses stay out', () => {
  assert.match(COLLIDE_SYS(true), /a habit, where they grew up, a side project; only as they state it, never guessed/);
  assert.match(PERSON_CHECK_SYS, /a place they love, live in or grew up in/);
  assert.match(PERSON_CHECK_SYS, /Never guess or infer \(nothing from a name, an affiliation or looks\)/);
});

test('nothing says origin may not be matched on', () => {
  const all = [CARD_OTHER_SYS('work', true, true), PERSON_CHECK_SYS, src, pa].join('\n');
  assert.doesNotMatch(all, /never a reason to suggest someone|never match on (origin|them)/i);
});
