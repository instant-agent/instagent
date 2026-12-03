import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

test('the personal programme stores searchable titles and credited names', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../scripts/standalone/program.sql', import.meta.url), 'utf8'));
  db.prepare('insert into item_fts(name, people) values (?, ?)').run('Fixture Talk', 'Example Author');
  assert.equal(db.prepare('select name from item_fts where item_fts match ?').get('Author').name, 'Fixture Talk');
  db.close();
});
