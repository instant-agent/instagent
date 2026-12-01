// 11-23: twelve test conversations at once overloaded the programme library's D1 ("D1 DB is overloaded", papers fell from
// 50% to 19%). One search cost ~370 ms of D1: a person-name scan (lower(name) over 37,210 people) and a LIKE scan of 9,791
// session items. Now: an index on lower(name), the items' full-text index, five minutes of memory, one retry on overload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { programme } from '../../relink-relay/live/public-context.js';

const py = readFileSync(new URL('../../relink-relay/pool/pubctx_build.py', import.meta.url), 'utf8');

test('the build makes the name index and the items full-text index, rowid = the item', () => {
  assert.match(py, /CREATE INDEX person_lname ON person\(lower\(name\)\);/);
  assert.match(py, /CREATE VIRTUAL TABLE item_fts USING fts5\(name, people/);
  assert.match(py, /INSERT INTO item_fts\(rowid, name, people\) SELECT rowid/);
  const d = new DatabaseSync(':memory:');
  d.exec(`CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT); CREATE INDEX person_lname ON person(lower(name));`);
  assert.match(JSON.stringify(d.prepare("explain query plan select * from person where lower(name) = ?").all('x')), /person_lname/);
});

test('the same question is answered once in five minutes; an overload is tried again', async () => {
  let calls = 0;
  const D = { prepare() { calls++; throw new Error('D1_ERROR: D1 DB is overloaded. Too many resources consumed'); } };
  const env = { PC_NEURIPS: D };
  const r = await programme(env, 'neurips-2026', { at: 'now', venue: 'Sydney' }, 1_800_000_000_000);
  assert.match(r.info, /^failed: .*overloaded/);
  assert.ok(calls >= 2);                                     // tried again
  let n = 0;
  const ok = { PC_NEURIPS: { prepare() { n++; const o = { bind() { return o; }, async all() { return { results: [] }; }, async first() { return { n: 0 }; } }; return o; } } };
  await programme(ok, 'neurips-2026', { at: 'today', venue: 'Paris' }, 1_800_000_000_000);
  const first = n;
  await programme(ok, 'neurips-2026', { at: 'today', venue: 'Paris' }, 1_800_000_000_000 + 1000);
  assert.equal(n, first);                                    // from memory
});
