import test from 'node:test';
import assert from 'node:assert/strict';
import { resetOwnsGathering, editSimLedger } from '../../relink-relay/live/network/sim-cleanup.js';

test('reset distinguishes the director from a second invitee and keeps ordinary gatherings', () => {
  const scope = { person: 'alice', gathers: new Set(['mine']) };
  const table = { owner: 'actor', sim: true, invited: [{ pk: 'bob' }, { pk: 'alice' }] };
  assert.equal(resetOwnsGathering({ ...table, simFor: 'alice' }, scope), true);
  assert.equal(resetOwnsGathering({ ...table, id: 'mine', simFor: 'bob' }, scope), false);
  assert.equal(resetOwnsGathering({ ...table, id: 'mine' }, scope), true);
  assert.equal(resetOwnsGathering(table, scope), false);
  assert.equal(resetOwnsGathering({ ...table, invited: [{ pk: 'alice' }] }, scope), true);
  assert.equal(resetOwnsGathering({ ...table, sim: false, id: 'mine' }, scope), false);
  assert.equal(resetOwnsGathering({ owner: 'alice' }, scope), true);
});

test('retrying a partial removal preserves new work recorded for the other director', async () => {
  let value = { pairs: ['alice', 'bob'], gathers: ['A', 'B'] };
  const kv = { get: async () => value, put: async (_, json) => { value = JSON.parse(json); }, delete: async () => { value = null; } };
  await editSimLedger(kv, 'actor', { gathers: ['C'] });
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await editSimLedger(kv, 'actor', null, { pairs: ['alice'], gathers: ['A'] }), false);
  }
  assert.deepEqual(value, { pairs: ['bob'], gathers: ['B','C'] });
  assert.equal(await editSimLedger(kv, 'actor', null, value), true);
  assert.equal(value, null);
});
