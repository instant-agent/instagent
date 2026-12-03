import './log-test-context.mjs';
import { ThreadMemory } from '../../relink-relay/live/instant/thread-memory.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

test('a programme lookup records public item identifiers only for the active conversation', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE mem (at INTEGER, layer TEXT, kind TEXT, node TEXT, name TEXT, rel TEXT, text TEXT, t INTEGER, ref TEXT)');
  const sql = { exec(statement, ...args) { return db.prepare(statement).run(...args); } };
  let enabled = false;
  const memory = new ThreadMemory(sql, () => enabled, () => 7);
  const query = { q: 'Systems workshop' }, result = { items: [{ id: 'session:fixture' }] };
  memory.memProgramme(query, result);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mem').get().n, 0);
  enabled = true;
  memory.memProgramme(query, result);
  assert.deepEqual({ ...db.prepare('SELECT layer, kind, t, ref FROM mem').get() }, {
    layer: 'public', kind: 'lookup', t: 7, ref: '["session:fixture"]',
  });
  db.close();
});
