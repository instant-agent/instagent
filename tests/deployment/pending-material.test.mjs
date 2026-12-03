import './log-test-context.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { agent } from './support/person-agent-harness.mjs';

test('current ownership controls retrieval even when the catalog is missing or stale', async (t) => {
  const { a, kv, storage } = await agent(t);
  const sourceKey = '1234567890abcdef:pending';
  const sources = [
    { id: 'S1', label: 'Confirmed', url: 'https://example.invalid/work', text: 'Information about an approved project.' },
    { id: 'S2', label: 'Pending', url: 'file:fixture/pending.txt', source_key: sourceKey,
      text: 'Information in the review queue.', check: 'Confirm this material belongs to you.' },
  ];
  assert.equal((await a.ingest({ handle: 'fixture', name: 'Fixture', sources })).chunks, 2);
  const all = { level: 'all', asker: 'reader' };
  const owner = { self: true };
  const projects = async (grant) => (await a.evidence([1, 2], 8, grant)).map((row) => row.project).sort();
  const IDs = async (grant) => (await a.retrieve('work', 'Fixture', 8, '', grant)).hits.map((row) => row.source_id).sort();
  assert.deepEqual(await projects(all), ['Confirmed']);
  assert.deepEqual(await IDs(all), ['S1']);
  assert.deepEqual(await projects(owner), ['Confirmed', 'Pending']);
  assert.deepEqual(await IDs(owner), ['S1', 'S2']);
  assert.deepEqual((await a.visitOpen(all)).map((row) => row.id), ['S1']);
  assert.equal((await a.fileAllowed(sourceKey, 'reader')).ok, false);
  assert.equal((await a.fileAllowed(sourceKey, 'fixture')).ok, true);
  assert.deepEqual((await a.sourcesWhole({ others: true })).map((row) => row.id), ['S1']);
  assert.deepEqual(storage.sql.exec('SELECT source_id FROM held_src').toArray().map((row) => row.source_id), ['S2']);

  kv.put('catalog:v2', { stale: true, items: [
    { id: 'C1', source_id: 'S1', url: sources[0].url, kind: 'work' },
    { id: 'C2', source_id: 'S2', url: sources[1].url, kind: 'work' },
  ] });
  assert.deepEqual(await IDs(all), ['S1']);
  assert.deepEqual(await IDs({ level: 'some', items: ['C1', 'C2'] }), ['S1']);
  const direct = { level: 'some', asker: 'reader', directSources: ['S2'] };
  assert.deepEqual(await IDs(direct), []);

  const oldCatalog = kv.get('catalog:v2').items.map((item) => item.id === 'C2' ? { ...item, check: true } : item);
  kv.put('catalog:v2', { items: oldCatalog });
  const confirmed = sources.map(({ check, ...s }) => s);
  assert.equal((await a.ingest({ handle: 'fixture', name: 'Fixture', sources: confirmed })).chunks, 2);
  assert.deepEqual(await IDs(all), ['S1', 'S2']);
  assert.deepEqual(await IDs({ level: 'some', items: ['C2'] }), ['S2']);
  // A claimed direct grant without a matching owner approval remains closed.
  assert.deepEqual(await IDs(direct), []);
  assert.deepEqual(storage.sql.exec('SELECT source_id FROM held_src').toArray(), []);
});
