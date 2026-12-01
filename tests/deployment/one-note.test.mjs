// 11-23, the user: "在没有接通前，可能只能发一次留言吧。这个规则可以明确一下" (five since 11-05), and a message may hold
// anything, their own email included
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ConnectionPair } from '../../relink-relay/live/network/connection.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
function make() {
  const records = new Map();
  return new ConnectionPair({ get: (k) => records.get(k), put: (k, v) => records.set(k, v) }, async () => {});
}

test('one message of their own before they accept; none more', async () => {
  const o = make();
  assert.equal((await o.knock('a', 'b', 'hi, I work on memory', {}, null, 0, true)).knocked, true);
  assert.equal((await o.knock('a', 'b', 'my email is a@x.com', {}, null, 0, true)).full, true);
  const p = make();
  await p.knock('a', 'b', 'From their setup: works on agents', {}, null, 0, false);
  const r = await p.knock('a', 'b', 'my email is a@x.com', {}, null, 0, true);
  assert.equal(r.followup, true);
  assert.match(r.c.note, /a@x\.com/);
  assert.equal((await p.knock('a', 'b', 'and my phone', {}, null, 0, true)).full, true);
});

test('contacts are no longer masked, and the limit is said as one', () => {
  assert.doesNotMatch(src, /L\("\[邮箱\]", "\[email\]"\)/);
  assert.match(src, /接收之前只能留一句，已经随请求留过了/);
  assert.match(src, /pair\.connKnock\(me\.pk, to, note, who, null, pre \? PRESET_HOLD : 0, !opt\.ctx\)/);
});
