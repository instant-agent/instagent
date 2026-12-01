import './log-test-context.mjs';
// 11-28: the personal line refused any line holding the letters "TA", so "大学时改玩DOTA" was read as the pronoun TA
// three times and nanjiang's card had no line about him. TA counts only as a word of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { live } from './support/live-modules.mjs';
const { SUBJECT_WORD: PRONOUN, noSubject } = await live('context/person-cards.js');
const src = readFileSync(new URL('../../relink-relay/live/context/person-cards.js', import.meta.url), 'utf8');

test('a game, a place or a word with TA in it is not a pronoun', () => {
  for (const t of ['大学时改玩DOTA，至今吐槽动作太多的游戏', '在TAIPEI远程办公', '爱看STAR TREK']) assert.ok(!PRONOUN.test(t), t);
  for (const t of ['他爱打网球', '她常去爬山', 'TA爱做饭', '和TA一起跑步']) assert.ok(PRONOUN.test(t), t);
  assert.ok(src.includes('!SUBJECT_WORD.test(j.zh)'), 'the personal line uses it');
});

test('dropping a slipped-in subject leaves DOTA whole', () => {
  assert.equal(noSubject('DOTA的老玩家'), 'DOTA的老玩家');
  assert.equal(noSubject('TA的主线是RL理论'), '主线是RL理论');
  assert.equal(noSubject('他的主线'), '主线');
});
