// Five turns before confirming (issue #442): someone whose prepared agent is not confirmed gets CONFIRM_GATE answered
// turns, counted per person across the page and every app; the last of them is followed by the reminder, and after it the
// reminder alone. Confirmed people, people with no agent, and the gate turned off are untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { confirmGate, confirmGateLine, confirmGateTurns } from '../../relink-relay/live/network/confirm-gate.js';

const kv = (init = {}) => { const m = new Map(Object.entries(init)); return { m, RL: { get: async (k) => m.get(k) ?? null, put: async (k, v) => m.set(k, v) } }; };

test('off unless CONFIRM_GATE is a positive number', async () => {
  assert.equal(confirmGateTurns({}), 0);
  assert.equal(confirmGateTurns({ CONFIRM_GATE: '0' }), 0);
  assert.equal(confirmGateTurns({ CONFIRM_GATE: '5' }), 5);
  const { RL } = kv({ 'unlisted:amy': '{}' });
  assert.equal(await confirmGate({ RL }, 'amy'), null);
});

test('five answered turns per person, the fifth reminds, then only the reminder', async () => {
  const { m, RL } = kv({ 'unlisted:amy': '{}' });
  const env = { RL, CONFIRM_GATE: '5' };
  const seen = [];
  for (let i = 0; i < 7; i++) seen.push(await confirmGate(env, 'amy'));
  assert.deepEqual(seen.map((g) => [g.answer, !!g.remind]), [[true, false], [true, false], [true, false], [true, false], [true, true], [false, false], [false, false]]);
  assert.equal(m.get('gate:turns:amy'), '7');
});

test('confirmed people and people with no agent are not counted', async () => {
  const { m, RL } = kv();
  const env = { RL, CONFIRM_GATE: '5' };
  assert.equal(await confirmGate(env, 'bob'), null);
  assert.equal(await confirmGate(env, null), null);
  assert.equal(m.has('gate:turns:bob'), false);
});

test('the reminder names the agent and its address, with where to confirm, in their language', () => {
  const zh = confirmGateLine(true, { me: 'amy', host: 'amy.neu.rip', link: 'https://www.neu.rip/o/pabc' });
  assert.match(zh, /@amy/); assert.match(zh, /amy\.neu\.rip/); assert.match(zh, /https:\/\/www\.neu\.rip\/o\/pabc$/);
  const en = confirmGateLine(false, { me: 'amy', host: 'amy.neu.rip', link: '' });
  assert.match(en, /^Your agent @amy and its address amy\.neu\.rip aren't confirmed yet/); assert.match(en, /https:\/\/amy\.neu\.rip$/);
});

test('the turn checks the gate after codes and hand-overs, before reading or answering', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const gate = src.indexOf('const gr = await this.confirmGateTurn(contact, text, onPart)');
  assert.ok(gate > 0);
  assert.ok(gate > src.indexOf('const hand = !vis && String(text || "").length <= 80 ? await handFind(this.env, text) : null;'));
  assert.ok(gate < src.indexOf('await this.readerOf(contact, text, await this.ctx.storage.get("route") || {});'));
  assert.match(src, /if \(g\.answer\) \{ this\._heldLater = \[\.\.\.this\._heldLater \|\| \[\], line\]; return null; \}/);
  assert.match(src, /ownerLinkFor\(this\.env, \{ me, contact, own, im: IM_TURN\.getStore\(\)\?\.im \|\| null \}\)/);
});
