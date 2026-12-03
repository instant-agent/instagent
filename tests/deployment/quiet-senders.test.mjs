import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { isQuiet } from '../../relink-relay/live/instant/flags.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const quietTo = (env, from, to) => isQuiet(env, from) && !isQuiet(env, to);
test('who is quiet: the test environment list or prefix only, to anyone outside it', () => {
  const env = { QUIET_SENDERS: 'simmira, SimDaniel' };
  assert.equal(quietTo(env, 'simmira', 'yusen'), true);
  assert.equal(quietTo(env, 'simmira', 'simdaniel'), false);           // personas still reach each other
  assert.equal(quietTo(env, 'yusen', 'simmira'), false);
  assert.equal(quietTo({}, 'simmira', 'yusen'), false);                  // production: no list, nobody quiet
  assert.equal(quietTo(env, undefined, 'yusen'), false);
  // 11-26 (testing, sims at scale): any handle with the prefix, however many
  const pre = { ...env, QUIET_PREFIX: 'qa-sim-' };
  assert.equal(quietTo(pre, 'qa-sim-0137', 'yusen'), true);
  assert.equal(quietTo(pre, 'qa-sim-0137', 'qa-sim-0002'), false);
  assert.equal(quietTo(pre, 'qa-sim-0137', 'simmira'), false);
  assert.equal(isQuiet(pre, 'simon-a12345'), false, 'a real name never matches');
  assert.equal(isQuiet({ QUIET_PREFIX: 'qa' }, 'qatar-x'), false, 'a prefix under 4 characters is ignored');
});

test('nobody real can take a test account\'s prefix: the join build and a rename both refuse it', async () => {
  const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.ok(join.includes('if (!HANDLE.test(h) || RESERVED.test(h) || /^qa-sim-/.test(h)) return false;'));
  const { renameShown, SIM_PREFIX } = await import('../../relink-relay/live/handles.js');
  assert.ok(SIM_PREFIX.test('qa-sim-0001') && !SIM_PREFIX.test('qasim') && !SIM_PREFIX.test('simon'));
  const d = { current: async () => ({}), reserved: () => false, ownerOf: () => 'mina' };
  assert.deepEqual(await renameShown({ RL: { get: async () => null } }, { id: 'mina', to: 'qa-sim-x', contact: 'web-s1' }, d), { error: 'bad_handle', handle: 'qa-sim-x' });
});

test('a message with no language of its own keeps the one they last wrote in', async () => {
  const { keptTurnLang } = await import('../../relink-relay/live/instant/turn-lang.js');
  const langOf = (t) => /[一-鿿]/.test(t) ? 'zh' : /\b(knock|who|the)\b/i.test(t) && t.split(' ').length > 2 ? 'en' : null;
  assert.equal(keptTurnLang('Knock', [{ from: 'user', text: 'who is the speaker' }], true, langOf), 'en');
  assert.equal(keptTurnLang('1', [{ from: 'user', text: '谁在讲' }], false, langOf), 'zh');
  assert.match(src, /const keepLang = keptTurnLang\(text, route\?\.log, z0, /);
});
