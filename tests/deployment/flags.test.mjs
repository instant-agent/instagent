import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flagOn, quietSet } from '../../relink-relay/live/instant/flags.js';

// 11-26, AGENTS.md §改动分三类: experiments run "sims" (QUIET_SENDERS only) until the user's "上"
const env = (v) => ({ X: v, QUIET_SENDERS: 'simmira, SimKai ,simconna' });

test('"on" is everyone, unset or anything else is off', async () => {
  assert.equal(await flagOn(env('on'), 'X', 'web-abc'), true);
  assert.equal(await flagOn(env(' ON '), 'X', 'web-abc'), true);
  for (const v of [undefined, '', 'off', '1', 'true']) assert.equal(await flagOn(env(v), 'X', 'simmira'), false);
});

test('"sims" is on only for a quiet contact or a quiet owner', async () => {
  assert.equal(await flagOn(env('sims'), 'X', 'simkai'), true);
  assert.equal(await flagOn(env('sims'), 'X', 'web-1', 'simconna'), true);
  assert.equal(await flagOn(env('sims'), 'X', 'web-1', async () => 'SIMMIRA'), true);
  assert.equal(await flagOn(env('sims'), 'X', 'web-1', async () => 'kaiyun-a519306'), false);
  assert.equal(await flagOn(env('sims'), 'X', 'web-1', async () => { throw new Error('kv'); }), false);
  assert.equal(await flagOn(env('sims'), 'X', 'web-1'), false);
  assert.equal(await flagOn({ X: 'sims' }, 'X', 'simkai'), false);
});

test('the owner is not looked up unless the flag is "sims"', async () => {
  let asked = 0;
  const own = async () => { asked++; return 'simkai'; };
  await flagOn(env('on'), 'X', 'web-1', own);
  await flagOn(env('off'), 'X', 'web-1', own);
  assert.equal(asked, 0);
  assert.equal(quietSet(env('')).has('simkai'), true);
});

test('CARDS_FLASH is read only through the helper', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.equal(/env\.CARDS_FLASH\s*===/.test(src), false);
  assert.ok(src.includes('this.flag("CARDS_FLASH", contact)'));
});
