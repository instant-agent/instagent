import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkSource } from '../../relink-relay/live/context/sources.js';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';

// 11-25, PR #70: a person's material is written whole or not at all. ingest() used to delete every chunk and then
// insert only the pieces that got a vector, so a failed or short embedding run wiped material and still looked done.
// The real class runs here over a real SQLite database (support/person-agent-harness.mjs maps cloudflare:workers),
// with the embedding model replaced by env.embed.
const agent = async (t) => { const { a, db, kv } = await harnessAgent(t, {}); return { a, db, kv }; };
const source = (label, text, id = 'S1') => ({ id, label, url: 'https://example.org/' + label, text });
const doc = (...sources) => ({ name: 'Person', handle: 'person', event: 'Event', sources });
const count = (db, table) => db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n;

test('full import, add, replace and extend keep exact whole texts alongside searchable chunks', async (t) => {
  const { a, db, kv } = await agent(t);
  const first = source('one', 'First text.\n\nSecond paragraph.');
  assert.deepEqual(await a.ingest(doc(first)), { chunks: 1, embedded: 1 });
  kv.put('catalog:v2', { items: [] });
  const second = source('two', 'Second source.');
  assert.deepEqual(await a.addSources([second]), { added: 1, chunks: 1, ids: ['S2'] });
  assert.equal(kv.get('catalog:v2').stale, true);
  assert.equal((await a.replaceSource({ ...first, text: 'Replacement.' })).replaced, true);
  assert.equal((await a.extendSource({ ...second, text: 'More.' })).extended, true);
  assert.deepEqual((await a.sourcesWhole()).map((s) => [s.id, s.text, s.stitched]), [
    ['S1', 'Replacement.', undefined], ['S2', 'Second source.\n\nMore.', undefined],
  ]);
  assert.equal(count(db, 'chunks'), 3);
  // a second full import takes the place of all of it
  assert.deepEqual(await a.ingest(doc(source('three', 'Third.', 'S1'))), { chunks: 1, embedded: 1 });
  assert.deepEqual((await a.sourcesWhole()).map((s) => [s.id, s.text]), [['S1', 'Third.']]);
  assert.equal(count(db, 'chunks'), 1);
});

test('a short or failed embedding run leaves chunks, whole texts, profile, caches and catalogue as they were', async (t) => {
  const { a, kv, db } = await agent(t);
  await a.ingest(doc(source('old', 'Old text.')));
  kv.put('digest:v2', { summary: 'original' });
  kv.put('style:v5', 'voice');
  kv.put('catalog:v2', { items: ['kept'] });
  const before = { whole: await a.sourcesWhole(), profile: await a.profile(), chunks: db.prepare('SELECT * FROM chunks').all() };
  const check = async () => {
    assert.deepEqual(await a.sourcesWhole(), before.whole);
    assert.deepEqual(await a.profile(), before.profile);
    assert.deepEqual(db.prepare('SELECT * FROM chunks').all(), before.chunks);
    assert.equal(kv.get('digest:v2').summary, 'original');
    assert.equal(kv.get('style:v5'), 'voice');
    assert.deepEqual(kv.get('catalog:v2'), { items: ['kept'] });
    assert.equal(kv.get('pendingNew'), undefined);
  };
  // two pieces: one vector missing, one of another size, one not numbers, the whole run empty, a vector short of the list
  const next = source('old', 'x'.repeat(1800));
  assert.equal(chunkSource(next, 'Person').length, 2);
  // (a reply short of the list is asked again piece by piece by the embedding module; a piece that still fails counts
  // as missing, which is the last case)
  const shortThenFail = (texts) => (texts.length > 1 ? [[1, 2]] : [[]]);
  for (const [vectors, embedded] of [[[[1, 2], []], 1], [[[1, 2], [1]], 1], [[[1, 2], [1, NaN]], 1], [[[], []], 0], [shortThenFail, 0]]) {
    a.env.embed = typeof vectors === 'function' ? vectors : () => vectors;
    assert.deepEqual(await a.ingest(doc(next)), { ok: false, error: 'incomplete chunk embeddings', chunks: 2, embedded });
    await check();
    for (const write of [() => a.replaceSource(next), () => a.extendSource(next), () => a.addSources([source('new', next.text)])]) {
      await assert.rejects(write, (e) => e.message === 'incomplete chunk embeddings' && e.status === 503);
      await check();
    }
  }
  // nothing to index is a failure too, not an emptied bot
  a.env.embed = (texts) => texts.map(() => [1, 2]);
  assert.deepEqual(await a.ingest(doc()), { ok: false, error: 'no indexable chunks', chunks: 0, embedded: 0 });
  await check();
  // a statement failing part-way takes the deletes and the first rows back with it
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON chunks WHEN NEW.idx=1 BEGIN SELECT RAISE(ABORT,'disk failure'); END");
  await assert.rejects(a.ingest(doc(next)), /disk failure/);
  await check();
  db.exec('DROP TRIGGER fail');
  assert.deepEqual(await a.ingest(doc(next)), { chunks: 2, embedded: 2 });
  assert.equal(kv.get('digest:v2'), undefined);
  assert.equal(kv.get('catalog:v2').stale, true);
  assert.equal((await a.sourcesWhole())[0].text, next.text);
});

// 11-25, networking: which bots did a write before all-or-nothing leave partly indexed? Read-only.
test('indexCheck counts held pieces against what the kept text cuts into, and writes nothing', async (t) => {
  const { a, db } = await agent(t);
  assert.deepEqual(await a.indexCheck(), { found: false });
  const long = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ` + 'word '.repeat(120)).join('\n\n');
  const r = await a.ingest(doc(source('long', long, 'S1'), source('short', 'A short one.', 'S2')));
  assert.ok(r.chunks > 3);
  const full = await a.indexCheck();
  assert.deepEqual([full.found, full.sources, full.expected, full.chunks, full.complete, full.short], [true, 2, r.chunks, r.chunks, true, []]);
  // as an old partial write left it: two pieces of the long source never got in, one is there without a vector
  const ids = db.prepare("SELECT id FROM chunks WHERE source_id = 'S1' ORDER BY idx").all().map((x) => x.id);
  db.prepare('DELETE FROM chunks WHERE id IN (?, ?)').run(ids[1], ids[2]);
  db.prepare('UPDATE chunks SET vec = NULL WHERE id = ?').run(ids[0]);
  const before = count(db, 'chunks'), part = await a.indexCheck();
  assert.equal(part.complete, false);
  assert.deepEqual(part.short, [{ id: 'S1', have: r.chunks - 3, expected: r.chunks - 1, no_vector: 1 }]);
  assert.deepEqual([part.expected, part.chunks, part.no_vector], [r.chunks, r.chunks - 2, 1]);
  // a source whose whole text was never kept cannot be counted: unknown, never complete
  db.prepare("DELETE FROM srctext WHERE source_id = 'S2'").run();
  const unk = await a.indexCheck();
  assert.deepEqual([unk.unknown, unk.complete], [1, false]);
  assert.equal(count(db, 'chunks'), before);
});
