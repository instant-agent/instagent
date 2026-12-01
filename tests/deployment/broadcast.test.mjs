import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../../relink-relay/live/broadcast.js';

// 11-03, the user: the operator sends to handles, or to members found by what they are
const members = [
  { handle: 'ann', role: 'attendee', status: 'claimed', since: '2026-11-01T10:00:00Z' },
  { handle: 'bo', role: 'speaker', status: 'claimed', since: '2026-11-02T10:00:00Z' },
  { handle: 'cy', role: 'organizer', status: 'simulated', since: '2026-11-03T10:00:00Z' },
];
test('pick: role and status are any-of, since is joined at or after, except leaves out; no filter takes everyone', () => {
  assert.deepEqual(B.pick(members).map((m) => m.handle), ['ann', 'bo', 'cy']);
  assert.deepEqual(B.pick(members, { role: ['speaker', 'organizer'] }).map((m) => m.handle), ['bo', 'cy']);
  assert.deepEqual(B.pick(members, { status: 'claimed', except: ['ann'] }).map((m) => m.handle), ['bo']);
  assert.deepEqual(B.pick(members, { since: '2026-11-02' }).map((m) => m.handle), ['bo', 'cy']);
  assert.deepEqual(B.pick(members, { role: 'Speaker' }).map((m) => m.handle), ['bo']);
});
test('each one reads it in their language, under the sender\'s name; one text serves both', () => {
  assert.equal(B.lineFor({ zh: '下午三点在 B 厅集合', en: 'Meet at hall B at 3pm' }, true), '【a network 运营】\n下午三点在 B 厅集合');
  assert.equal(B.lineFor({ zh: '下午三点在 B 厅集合', en: 'Meet at hall B at 3pm' }, false), '[a network team]\nMeet at hall B at 3pm');
  assert.equal(B.lineFor('Hello', true, 'AIE Shanghai'), '【AIE Shanghai】\nHello');
  assert.equal(B.lineFor({ zh: '只有中文' }, false), '[a network team]\n只有中文');
});
test('preview counts by role and lists who was left out', () => {
  const pv = B.preview(members.slice(0, 2), { preset: ['cy'], no_contact: [] });
  assert.equal(pv.count, 2); assert.deepEqual(pv.by_role, { attendee: 1, speaker: 1 }); assert.deepEqual(pv.skipped.preset, ['cy']);
});
