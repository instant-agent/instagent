import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initInbound, claimInbound, finishInbound, receiveOnce } from '../../relink-relay/live/instant/inbound-receipt.js';

function receipts(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = { exec(query, ...args) {
    const rows = db.prepare(query).all(...args);
    return { toArray: () => rows };
  } };
  initInbound(sql);
  return sql;
}

test('only the current lease can release a receipt, and completed receipts expire', t => {
  const s = receipts(t);
  assert.equal(claimInbound(s, 'event', 'first', 10, 100), 'claimed');
  assert.equal(claimInbound(s, 'event', 'overlap', 10, 101), 'busy');
  assert.equal(claimInbound(s, 'event', 'retry', 10, 112), 'claimed');
  finishInbound(s, 'event', 'first', 0, 113);
  assert.throws(() => finishInbound(s, 'event', 'first', 100, 113), /superseded/);
  finishInbound(s, 'event', 'retry', 100, 114);
  finishInbound(s, 'event', 'retry', 100, 115);
  assert.equal(claimInbound(s, 'event', 'third', 10, 213), 'done');
  assert.equal(claimInbound(s, 'event', 'third', 10, 215), 'claimed');
});

test('losing the receipt RPC reply after commit cannot replay the accepted event', async t => {
  const sql = receipts(t);
  let calls = 0, commits = 0;
  const store = {
    claimInbound: (...args) => claimInbound(sql, ...args),
    finishInbound(...args) {
      finishInbound(sql, ...args);
      if (++commits === 1) throw Error('reply lost after commit');
    }
  };
  const env = { RATE: { idFromName: s => s, get: () => store },
    RL: { get: async () => null, put: async () => { throw Error('legacy KV unavailable'); } } };
  const work = async () => { calls++; };
  await receiveOnce(env, 'evt', 3600, work);
  await receiveOnce(env, 'evt', 3600, work);
  assert.equal(commits, 2);
  assert.equal(calls, 1);
});

test('unavailable receipt storage keeps the lease after work succeeds', async () => {
  const attempts = [];
  const store = { claimInbound: () => 'claimed', finishInbound(_key, _token, ttl) {
    attempts.push(ttl);
    throw Error('unavailable');
  } };
  const env = { RATE: { idFromName: s => s, get: () => store }, RL: { get: async () => null } };
  await assert.rejects(receiveOnce(env, 'evt', 3600, async () => {}), /unavailable/);
  assert.deepEqual(attempts, [3600000, 3600000]);
});
