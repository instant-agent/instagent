// search.neu.rip Internal mode fills a missing e-mail by name (11-30): only when exactly one person carries that name, so
// a namesake is never given someone else's address. Fictional people only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { DatabaseSync } from 'node:sqlite';

// the worker imports its pages as text modules (wrangler's rule); in Node they are empty strings
nodeModule.registerHooks({ load: (url, context, next) => url.endsWith('.html')
  ? { format: 'module', source: 'export default "";', shortCircuit: true } : next(url, context) });
const { addEmail } = await import('../../neurip-search/worker.js');

function rd() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT);
    CREATE TABLE jobseeker (id TEXT PRIMARY KEY, name TEXT, author_id TEXT, email TEXT);
    CREATE TABLE contact (name TEXT, name_key TEXT, email TEXT, emails TEXT, sources TEXT, same_name INTEGER);
    INSERT INTO person VALUES ('1', 'Ada Twin', 'Lab A'), ('2', 'Ada Twin', 'Lab B'), ('3', 'Bo Single', 'Lab C'), ('4', 'Cy Seeker', 'Lab D');
    INSERT INTO jobseeker VALUES ('j1', 'Cy Seeker', '4', 'cy@seek.example'), ('j2', 'Di Only', NULL, 'di@seek.example'), ('j3', 'Bo Single', NULL, 'other-bo@seek.example');
    INSERT INTO contact VALUES ('Ada Twin', 'ada twin', 'ada@a.example', '', 'pdf', 1), ('Bo Single', 'bo single', 'bo@c.example', '', 'pdf', 1),
      ('Cy Seeker', 'cy seeker', 'cy@seek.example', '', 'portal', 1), ('Di Only', 'di only', 'di@seek.example', '', 'portal', 1),
      ('Ed Ghost', 'ed ghost', 'ed@x.example', '', 'homepage', 1), ('Fay Solo', 'fay solo', 'kit@seek.example', '', 'pdf', 1);
    INSERT INTO person VALUES ('5', 'Fay Solo', 'Lab E');
    INSERT INTO jobseeker VALUES ('j4', 'Kit Other', NULL, 'kit@seek.example');`);
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), all: async () => ({ results: db.prepare(sql).all(...args) }) });
  return { prepare: (sql) => stmt(sql) };
}
const run = async (rows, input = {}) => {
  const out = { steps: [{ tool: 'sql', table: true, rows, n: rows.length, input }] };
  await addEmail({ RD: rd() }, out);
  return out;
};

test('one author by that name gets the address; two authors by one name get none', async () => {
  const out = await run([{ name: 'Ada Twin' }, { name: 'Ada Twin' }, { name: 'Cy Seeker' }]);
  const rows = out.steps[0].rows;
  assert.deepEqual(rows.map((r) => [r.name, r.email]), [['Cy Seeker', 'cy@seek.example'], ['Ada Twin', ''], ['Ada Twin', '']]);
});

test('an author and an unlinked job seeker sharing a name are two people: no address', async () => {
  const rows = (await run([{ person: 'Bo Single' }])).steps[0].rows;
  assert.equal(rows[0].email, '');
});

test('a job seeker only, or the author they are linked to: one person', async () => {
  const rows = (await run([{ name: 'Di Only' }, { name: 'Cy Seeker' }])).steps[0].rows;
  assert.deepEqual(rows.map((r) => r.email), ['di@seek.example', 'cy@seek.example']);
});

test('a name found in neither list is not filled, and a row with its own address keeps it', async () => {
  const rows = (await run([{ name: 'Ed Ghost' }, { name: 'Ada Twin', email: 'given@a.example' }])).steps[0].rows;
  assert.deepEqual(rows.map((r) => [r.name, r.email]), [['Ada Twin', 'given@a.example'], ['Ed Ghost', '']]);
});

// a contact row can join two people's addresses (11-28: 9 rows put two job seekers together), 11-30
test('one person by that name, but the address is one another-named job seeker gave: no address', async () => {
  const rows = (await run([{ name: 'Fay Solo' }, { name: 'Di Only' }])).steps[0].rows;
  assert.deepEqual(rows.map((r) => [r.name, r.email]), [['Di Only', 'di@seek.example'], ['Fay Solo', '']]);
});

test('contactable_only drops the rows left without an address', async () => {
  const out = await run([{ name: 'Ada Twin' }, { name: 'Di Only' }], { contactable_only: true });
  assert.deepEqual(out.steps[0].rows.map((r) => r.name), ['Di Only']);
  assert.equal(out.dropped, 1);
});
