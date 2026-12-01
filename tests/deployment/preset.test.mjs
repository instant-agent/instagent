import './log-test-context.mjs';
import { findHidden } from '../../relink-relay/live/network/discovery.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { live } from './support/live-modules.mjs';
import { readFileSync } from 'node:fs';
const { presetsAll, presetGuide, presetNow } = await live('context/presets.js');

// preset people (relink-relay/live/index.js presetsAll, 11-03): found in search, spoken about by the network, never
// answering or reached as themselves; a hidden one is out of search. The relay is one bundle, so the lines are read out of it.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
// presets live in context/presets.js; whoLine stays in the entry and reads them through presetNow
const W = new Function('__name', 'presetNow', `function netName() { return "AIE Shanghai"; }\n${cut('function whoLine(', '__name(whoLine')}\nreturn { whoLine };`)((f) => f, presetNow);
const P = { presetsAll, presetGuide, whoLine: W.whoLine };
const env = { RL: { get: async () => ({ graceli: { node: 'aie-shanghai-2026', name: 'Grace Li' }, jeffwang: { node: 'aie-shanghai-2026', name: 'Jeff Wang', hidden: true } }) } };

test('a preset person is spoken about by name, not as their @handle; others keep theirs', async () => {
  await P.presetsAll(env);
  assert.equal(P.whoLine('graceli'), 'Grace Li');
  assert.equal(P.whoLine('ronnyhe'), '@ronnyhe');
});

test('a hidden preset is out of search; a preset one stays in', async () => {
  const presets = await P.presetsAll(env);
  assert.equal(findHidden({ handle: 'jeffwang' }, {}, presets), true);
  assert.equal(findHidden({ handle: 'graceli' }, {}, presets), false);
});

test('wanting to meet someone preset gets their talk and pages, never "not here"', () => {
  const g = P.presetGuide({ name: 'Grace Li', talk: ['11/6 14:00 主会场: Agent Identity'], links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/in/x' }] }, true);
  assert.match(g, /11\/6 14:00 主会场/);
  assert.match(g, /linkedin\.com/);
  assert.doesNotMatch(g, /没加入|还没|不在|联系不上/);
});
