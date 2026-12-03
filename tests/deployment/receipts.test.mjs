import test from 'node:test';
import assert from 'node:assert/strict';
import { replyFromReceipts } from '../../relink-relay/live/instant/receipts.js';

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
  const inHand = [{ tool: 'programme', args: { id: 'sydney:137510' }, result: 'Managing Agents, Room 2' }];
  const on = mk({ RECEIPTS: 'on' }, ' The session is in Room 2. ');
  assert.equal(await on.run({ inHand, zh: false }, 'Where is the session?'), 'The session is in Room 2.');
  assert.ok(on.calls[0][1].content.includes('Room 2') && on.calls[0][1].content.includes('Where is the session'));
  assert.ok(on.calls[0][0].content.includes('English'));
  const zh = mk({ RECEIPTS: 'on' }, '有');
  await zh.run({ inHand, zh: true }, '这场在哪个房间');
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
