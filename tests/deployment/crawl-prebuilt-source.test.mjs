import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { agent } from './support/person-agent-harness.mjs';
import { sourceRoutes } from '../../relink-relay/live/context/source-routes.js';

const id = '9876543210abcdef', label = 'homepage page';
const text = '# Fixture\n\n' + 'Original public text. '.repeat(120) + '\r\n';
const source = (overrides = {}) => {
  const doc = { id, text, label, url: 'https://example.test/fixture', ...overrides };
  return { ...doc, sha256: createHash('sha256').update(doc.text).digest('hex') };
};

function post(agent, doc, admin = true, confirmed = false) {
  const url = new URL('https://relay/admin/sources/fixture');
  return sourceRoutes(new Request(url, { method: 'POST', body: JSON.stringify({ prebuilt: true, confirmed, sources: [doc] }) }), url,
    { person: () => agent, json: (value) => value }, { admin: () => admin ? null : new Response(null, { status: 401 }) });
}

test('prebuilt sources require admin, keep their own id and exact source text, and leave share defaults implicit', async (t) => {
  const { a, kv, db } = await agent(t);
  kv.put('profile', { handle: 'fixture', name: 'Fixture', sourceIndex: [] });
  assert.equal((await post(a, source(), false)).status, 401);
  assert.deepEqual(kv.get('profile').sourceIndex, []);
  assert.deepEqual(await post(a, source()), { added: 1, chunks: 3, ids: [id] });
  assert.deepEqual(kv.get('profile').sourceIndex.map((s) => [s.id, s.origin, s.sha256]), [[id, 'prebuilt', source().sha256]]);
  assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(id).text, text);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chunks WHERE source_id = ?').get(id).n, 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM share').get().n, 0);
  assert.deepEqual(await post(a, source({ text: 'New crawl text' })), { added: 0, matched: 1 });
  assert.deepEqual(await post(a, source({ id: 'aaaaaaaaaaaaaaaa', url: 'https://example.test/other' })), { added: 0, matched: 1 });
  assert.deepEqual(await a.replaceSource({ ...source(), text: 'Periodic change' }), { skipped: true });
  assert.deepEqual(await a.extendSource({ ...source(), text: 'Periodic addition' }), { skipped: true });
  assert.deepEqual((await a.addSources([{ url: 'https://example.test/owner', label: 'Owner', text: 'Owner document' }])).ids, ['S1']);
  assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(id).text, text);
});

test('preserves owner source id, existing URL, whole text and owner sharing while another source embeds', async (t) => {
  const { a, kv, db } = await agent(t);
  kv.put('profile', { handle: 'fixture', name: 'Fixture', sourceIndex: [{ id, label: 'Edited', origin: 'owner', url: 'https://example.test/owner' }] });
  a.keepText(id, 'Owner document');
  db.prepare('INSERT INTO share VALUES (?, ?, ?)').run('https://example.test/owner', 'ask', '2026-11-29');
  assert.deepEqual(await post(a, source()), { added: 0, matched: 1 });
  assert.deepEqual(await post(a, source({ id: 'aaaaaaaaaaaaaaaa', url: 'https://example.test/owner' })), { added: 0, matched: 1 });
  assert.deepEqual(await post(a, source({ id: 'aaaaaaaaaaaaaaaa', text: 'Owner document' })), { added: 0, matched: 1 });

  let release, started;
  const embeddingStarted = new Promise((resolve) => { started = resolve; });
  a.env.embed = (pieces) => new Promise((resolve) => { release = () => resolve(pieces.map(() => [1, 2])); started(); });
  const inflight = post(a, source({ id: 'bbbbbbbbbbbbbbbb' }));
  await embeddingStarted;
  const profile = kv.get('profile');
  kv.put('profile', { ...profile, name: 'Edited name', sourceIndex: [...profile.sourceIndex, { id: 'S1', label: 'User edit', url: 'https://example.test/fixture' }] });
  release();
  assert.deepEqual(await inflight, { added: 0, matched: 1 });
  assert.equal(kv.get('profile').name, 'Edited name');
  assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(id).text, 'Owner document');
  assert.equal(db.prepare('SELECT mode FROM share').get().mode, 'ask');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chunks').get().n, 0);
});

test('confirmed crawl changes can share an existing URL without overwriting its source or sharing choice', async (t) => {
  const { a, kv, db } = await agent(t);
  kv.put('profile', { handle: 'fixture', name: 'Fixture', sourceIndex: [] });
  await post(a, source());
  db.prepare('INSERT INTO share VALUES (?, ?, ?)').run(source().url, 'ask', '2026-11-29');
  const changed = source({ text: 'A newer version of the page.' });
  assert.equal((await post(a, changed, false, true)).status, 401);
  assert.equal((await post(a, changed, true, true)).added, 1);
  const [original, newer] = kv.get('profile').sourceIndex;
  assert.equal(original.id, id);
  assert.notEqual(newer.id, id);
  assert.equal(newer.origin, 'prebuilt');
  assert.equal(newer.url, original.url);
  assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(id).text, text);
  assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(newer.id).text, changed.text);
  assert.deepEqual(await post(a, changed, true, true), { added: 0, matched: 1 });
  assert.equal(db.prepare('SELECT mode FROM share').get().mode, 'ask');
});

test('ingest preserves complete prebuilt sources and clears stale markers so a later merge can restore missing sources', async (t) => {
  const { a, kv, db } = await agent(t);
  kv.put('profile', { handle: 'fixture', name: 'Fixture', sourceIndex: [] });
  const missing = source({ id: '1111111111111111', url: 'https://example.test/missing', text: 'A missing crawl source' });
  const orphan = source({ id: '2222222222222222', url: 'https://example.test/orphan', text: 'An older orphaned crawl source' });
  await post(a, source());
  await post(a, missing);
  kv.put('crawl:source:' + orphan.id, true);
  kv.put('crawl:text:' + orphan.sha256, true);
  db.prepare('DELETE FROM srctext WHERE source_id = ?').run(missing.id);
  const chunks = () => db.prepare('SELECT * FROM chunks WHERE source_id = ? ORDER BY idx').all(id);
  const before = chunks();
  await a.ingest({ handle: 'fixture', name: 'Rebuilt', sources: [{ id: 'S1', url: '', label: 'Owner document', text: 'New owner document' }] });
  assert.deepEqual(kv.get('profile').sourceIndex.map((row) => row.id), ['S1', id]);
  assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(id).text, text);
  assert.deepEqual(chunks(), before);
  assert.deepEqual(await post(a, source()), { added: 0, matched: 1 });
  for (const row of [missing, orphan]) {
    assert.equal(kv.get('crawl:source:' + row.id), undefined);
    assert.equal(kv.get('crawl:text:' + row.sha256), undefined);
    assert.equal((await post(a, row)).added, 1);
    assert.equal(db.prepare('SELECT text FROM srctext WHERE source_id = ?').get(row.id).text, row.text);
  }
});

test('keeps a single figure index entry when the same original has different JPEG encodings', async (t) => {
  const { a } = await agent(t);
  const crawl_sha256 = source().sha256;
  assert.equal((await a.figAdd({ id: 'jpeg-one', crawl_sha256 }, [1, 2])).added, true);
  assert.deepEqual(await a.figAdd({ id: 'jpeg-two', crawl_sha256 }, [1, 2]), { dup: true });
  assert.equal((await a.figList()).length, 1);
});

test('an owner photo and its explicit removal win over crawl writes', async (t) => {
  const map = new Map(), metadata = new Map();
  const RL = {
    async get(key, type) { const value = map.get(key); return type === 'json' && value ? JSON.parse(value) : value; },
    async getWithMetadata(key) { return { value: map.get(key), metadata: metadata.get(key) }; },
    async put(key, value, options) { map.set(key, value); metadata.set(key, options?.metadata); },
    async delete(key) { map.delete(key); metadata.delete(key); },
  };
  const { a } = await agent(t, { env: { RL } });
  const handle = 'fixture', bytes = new Uint8Array(2500).fill(1), own = new Uint8Array(3000).fill(2);
  const crawl = { bytes, ifAbsent: true, crawlHash: source().sha256 };
  await a.setFace(handle, { kind: 'avatar', ...crawl });
  const imported = await a.setFace(handle, { kind: 'photo', ...crawl, photoKind: 'homepage' });
  assert.ok(imported.token);
  const owner = await a.setFace(handle, { kind: 'photo', bytes: own, owner: true, photoKind: 'own' });
  assert.equal(map.has(`photo:tok:${imported.token}`), false);
  assert.deepEqual(await a.setFace(handle, { kind: 'photo', ...crawl }), { skipped: true });
  assert.deepEqual(map.get(`photo:${handle}`), own);
  await a.setFace(handle, { kind: 'photo', bytes: null, owner: true });
  assert.equal(map.has(`photo:tok:${owner.token}`), false);
  assert.deepEqual(await a.setFace(handle, { kind: 'photo', ...crawl }), { skipped: true });
  assert.equal(map.has(`photo:${handle}`), false);
});
