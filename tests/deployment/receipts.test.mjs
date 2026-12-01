import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replyFromReceipts } from '../../relink-relay/live/instant/receipts.js';
import * as C from '../../relink-relay/live/ctx-judge.js';

// 11-24, the graph set (54 conversations as real members): "who of the speakers there is in the network" ended 13 of
// 113 turns with "I didn't get an answer". Two causes, both general: the id of a session shown was not written in the
// state lines, and a turn whose calls came back with results but that said nothing had no reply.


test('state lines write the id of each session or paper shown, a single one included (flag ids)', () => {
  const one = { last: { kind: 'agenda', items: [{ handle: null, id: 'sydney:137510', kind: 'workshop', label: 'Managing Agents that Manage Agents — Sydney' }], at: Date.now() } };
  const on = C.stateLines(one, { ids: true }).join('\n'), off = C.stateLines(one).join('\n');
  assert.ok(on.includes('1. [id sydney:137510] Managing Agents that Manage Agents'));
  assert.ok(!off.includes('[id '), 'off: the lines are as before');
  assert.ok(on.includes('programme {related: "people", id: that id'), 'and the line that says how to use the id is there');
  // an older list still on the screen keeps its ids too; people are never written with an id (their handle is theirs)
  const two = { last: { kind: 'people', items: [{ handle: 'ada', label: 'Ada' }], at: Date.now() }, paper: { items: [{ id: 'paper:12', kind: 'paper', label: 'A paper' }, { label: 'no id here' }] } };
  const l2 = C.stateLines(two, { ids: true }).join('\n');
  assert.ok(l2.includes('1. [id paper:12] A paper; 2. no id here'));
  assert.ok(!l2.includes('[id ada]'));
});

function mk(env, said) {
  const calls = [];
  const run = (turn, text) => replyFromReceipts({
    enabled: env.RECEIPTS === 'on', receipts: turn.inHand, text,
    language: turn.zh ? 'Simplified Chinese' : 'English',
  }, async (messages) => {
    calls.push(messages);
    return said;
  });
  return { run, calls };
}

test('a turn with results in hand and nothing said is answered from them', async () => {
  const inHand = [{ tool: 'programme', args: { related: 'people', id: 'sydney:137510' }, result: 'In the network, of the people behind the session "Managing Agents": \n- Seth Karten (@sethkarten), speaker' }];
  const on = mk({ RECEIPTS: 'on' }, ' Seth Karten (@sethkarten) is speaking there and is in the network. ');
  assert.equal(await on.run({ inHand, zh: false }, 'Who of the speakers there is in the network?'), 'Seth Karten (@sethkarten) is speaking there and is in the network.');
  assert.ok(on.calls[0][1].content.includes('@sethkarten') && on.calls[0][1].content.includes('Who of the speakers'));
  assert.ok(on.calls[0][0].content.includes('English'));
  const zh = mk({ RECEIPTS: 'on' }, '有');
  await zh.run({ inHand, zh: true }, '那场的讲者谁在网络里');
  assert.ok(zh.calls[0][0].content.includes('Simplified Chinese'));
});

test('off, or nothing in hand: nothing is written and the model is not called', async () => {
  const off = mk({}, 'x');
  assert.equal(await off.run({ inHand: [{ tool: 'programme', result: 'r' }] }, 'q'), '');
  const none = mk({ RECEIPTS: 'on' }, 'x');
  assert.equal(await none.run({}, 'q'), '');
  assert.equal(off.calls.length + none.calls.length, 0);
});

test('a failed attempt returns an empty reply and records its result count', async () => {
  const attempts = [];
  const result = await replyFromReceipts({ enabled: true, receipts: [{ result: 'test' }],
    text: 'What happened?', language: 'English' }, async () => { throw new Error('local failure'); },
    (attempt) => attempts.push(attempt));
  assert.equal(result, '');
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].n, 1);
  assert.equal(attempts[0].by, 'fromReceipts');
});

test('the supplement is enabled first in staging', () => {
  assert.ok(/RECEIPTS = "on"/.test(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8')));
  assert.ok(/^RECEIPTS = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')), 'production: on, as staging (11-25)');
});
