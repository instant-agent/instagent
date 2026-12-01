import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-06, the user: "人家一说了这个情况，你就应该主动给调完了呀，你还要等着什么反复扯？" Someone said the messages scared them and
// got only an apology; quiet came an hour later when they asked again, and every reply after said "you're on quiet".
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('too much, going offline or busy is set_reach quiet in that same turn, setup under way too', () => {
  assert.match(src, /overwhelmed, going offline, busy or at work, or don't want messages now: set_reach quiet at once, in that same turn, without asking first/);
  assert.match(src, /For someone with their own agent, a confirmed profile, or a setup under way\)/);
});

test('once quiet: one short line, and the mode is not brought up again', () => {
  assert.match(src, /"done: quiet\. [^"]*Say in one short line that nothing more comes unless they ask[^"]*don't bring up their mode again/);
  assert.match(src, /set_reach makes them active when they want that; don't remind them they are on quiet unless they ask\)/);
});
