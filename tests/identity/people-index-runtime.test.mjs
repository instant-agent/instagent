import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../relink-relay/live/', import.meta.url));

test('imports and withdrawals over HTTP recover both D1 and vector state on replay', async (t) => {
  let embeddingGate, extraction = {}, extractionCalls = 0;
  const runtime = new Miniflare({ unsafeTriggerHandlers: true, workers: [
    { name: 'relay', scriptPath: root + 'index.js', modulesRoot: root,
      modules: true, modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'], d1Databases: ['PEOPLE_DB'], bindings: { OPS_KEY: 'fixture-ops' },
      durableObjects: { PERSON: { className: 'PersonAgent', useSQLite: true } },
      serviceBindings: { PEOPLE_VEC: { name: 'services', entrypoint: 'Vectors' }, AI: { name: 'services', entrypoint: 'Embeddings' },
        BIO_LLM: { name: 'services', entrypoint: 'Extractor' } },
      outboundService: () => new Response('local test', { status: 503 }) },
    { name: 'services', modules: true, compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      serviceBindings: { CONTROL: async (req) => {
        if (new URL(req.url).pathname === '/extract') { extractionCalls++; return Response.json(extraction); }
        if (embeddingGate) { embeddingGate.started.resolve(); await embeddingGate.resume.promise; }
        return new Response(null);
      } }, script: `
      import { WorkerEntrypoint } from 'cloudflare:workers';
      const vectors = new Map();
      let fail = true, failDelete = true;
      export class Extractor extends WorkerEntrypoint {
        async chat() { return { ok: true, text: await (await this.env.CONTROL.fetch('https://fixture.invalid/extract')).text() }; }
      }
      export class Embeddings extends WorkerEntrypoint {
        async run(_, { documents }) {
          await this.env.CONTROL.fetch('https://fixture.invalid/embedding');
          return { data: documents.map(() => [1, 0]) };
        }
      }
      export class Vectors extends WorkerEntrypoint {
        upsert(rows) {
          if (fail) { fail = false; throw new Error('fixture vector failure'); }
          for (const row of rows) vectors.set(row.id, row);
        }
        deleteByIds(ids) {
          if (failDelete) { failDelete = false; throw new Error('fixture deletion failure'); }
          for (const id of ids) vectors.delete(id);
        }
        getByIds(ids) { return ids.map((id) => vectors.get(id)).filter(Boolean); }
      }
      export default { fetch() { return Response.json([...vectors.values()]); } };` },
  ] });
  t.after(() => runtime.dispose());
  const post = async (path, body, status = 200) => {
    const res = await runtime.dispatchFetch('https://relay.and.bot' + path, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-relay-key': 'fixture-ops' }, body: JSON.stringify(body) });
    assert.equal(res.status, status);
    return res.json();
  };
  assert.equal((await post('/admin/people-schema', {})).items, 0);
  const data = { people: [{ handle: 'rowan', active: true, items: [{ dim: 'interest', text: 'robotics' }] }] };
  assert.match((await post('/admin/people-items', data)).people[0].error, /fixture vector failure/);
  assert.equal((await post('/admin/people-items', data)).people[0].embedded, 1);
  assert.equal((await post('/admin/people-items', data)).people[0].embedded, 0);
  assert.equal((await post('/admin/people-schema', {})).items, 1);
  const service = await runtime.getWorker('services');
  const readVectors = async () => (await service.fetch('https://fixture.invalid/')).json();
  const rows = await readVectors();
  assert.deepEqual(rows.map((r) => [r.metadata.handle, r.namespace]), [['rowan', 'active']]);
  const kv = await runtime.getKVNamespace('RL', 'relay');
  await kv.put('ownerc:rowan', 'fixture-owner');
  const people = await runtime.getDurableObjectNamespace('PERSON', 'relay');
  const person = people.get(people.idFromName('rowan'));
  const source = { id: 'S1', label: 'Homepage', url: 'https://fixture.invalid/rowan' };
  await person.patchProfile({ handle: 'rowan', name: 'Rowan', sourceIndex: [source] });
  await person.keepText(source.id, 'I build robots.');
  const extract = () => post('/admin/extract-items', { handles: ['rowan'] });
  const failed = await extract();
  assert.match(failed.people[0].error, /items/);
  assert.ok((await post('/admin/people-items', failed)).people[0].error);
  assert.deepEqual(await readVectors(), rows);
  extraction = { items: [{ dim: 'interest', text: 'robotics', q: 'I build robots.', src: 1 }] };
  const verified = await extract();
  assert.equal(verified.people[0].items[0].quote, 'I build robots.');
  assert.equal((await post('/admin/people-items', verified)).people[0].items, 1);
  assert.ok(extractionCalls >= 2);
  const batch = await post('/admin/people-items', { people: [
    { handle: 'rowan', active: false }, null, { handle: 'rowan', items: null }, { handle: 'rowan', items: {} },
    { handle: 'rowan', error: 'fixture extractor failed', items: [] },
    { handle: ' Rowan ', items: data.people[0].items },
  ] });
  assert.equal(batch.people.length, 6);
  assert.ok(batch.people.slice(0, -1).every((r) => typeof r.error === 'string' && r.error.length));
  const last = batch.people.at(-1);
  assert.deepEqual([last.handle, last.active, last.embedded], ['rowan', true, 0]);
  assert.deepEqual(await readVectors(), rows);
  for (const drop of [{ handle: 'rowan', urls: {} }, { handle: 'rowan', url: 'mistyped' }]) {
    assert.match((await post('/admin/people-items', { drop }, 400)).error, /filter|urls|dims/);
  }
  assert.match((await post('/admin/people-items', null, 400)).error, /people/);
  assert.equal((await post('/admin/people-schema', {})).items, 1);
  assert.deepEqual(await readVectors(), rows);
  const db = await runtime.getD1Database('PEOPLE_DB', 'relay');
  // An existing directory removal from before membership revisions were tracked.
  await db.prepare("UPDATE people_status SET active = 0, why = 'removed' WHERE handle = 'rowan'").run();
  const inferred = await post('/admin/people-items', { people: [{ handle: 'rowan', items: data.people[0].items }] });
  assert.equal(inferred.people[0].active, false);
  assert.equal((await readVectors())[0].namespace, 'inactive');
  const remove = { people: [{ handle: 'rowan', items: [] }] };
  assert.match((await post('/admin/people-items', remove)).people[0].error, /fixture deletion failure/);
  const count = async (table) => (await db.prepare('SELECT COUNT(*) AS n FROM ' + table).first()).n;
  assert.deepEqual(await Promise.all(['people_items', 'people_items_fts', 'people_vector_deletes'].map(count)), [0, 0, 1]);
  assert.equal((await readVectors()).length, 1);
  await post('/admin/people-items', { drop: { handle: 'rowan' } });
  assert.equal(await count('people_vector_deletes'), 0);
  assert.deepEqual(await readVectors(), []);
  const concurrent = await Promise.all([post('/admin/people-items', data), post('/admin/people-items', data)]);
  assert.ok(concurrent.every((r) => r.people[0].items === 1));
  assert.deepEqual(await Promise.all(['people_items', 'people_items_fts'].map(count)), [1, 1]);
  const restored = await readVectors();
  assert.equal(restored.length, 1);
  assert.notEqual(restored[0].id, rows[0].id);

  embeddingGate = { started: Promise.withResolvers(), resume: Promise.withResolvers() };
  const slow = post('/admin/people-items', { people: [{ handle: 'rowan', items: [
    ...data.people[0].items, { dim: 'interest', text: 'hiking' },
  ] }] });
  await embeddingGate.started.promise;
  try { await post('/admin/people-items', { drop: { handle: 'rowan', dims: ['interest'] } }); }
  finally { embeddingGate.resume.resolve(); }
  assert.match((await slow).people[0].error, /withdraw/i);
  assert.deepEqual(await Promise.all(['people_items', 'people_items_fts', 'people_vector_deletes'].map(count)), [0, 0, 0]);
  assert.deepEqual(await readVectors(), []);
  const importSaved = (saved) => post('/admin/people-items', { people: [saved] });
  const saved = verified.people[0];
  assert.match((await importSaved(saved)).people[0].error, /withdraw/i);
  const { sourceRevision, ...legacy } = saved;
  assert.ok(sourceRevision);
  assert.match((await importSaved(legacy)).people[0].error, /extract/i);
  assert.deepEqual(await Promise.all(['people_items', 'people_items_fts'].map(count)), [0, 0]);
  assert.deepEqual(await readVectors(), []);
  const afterDrop = (await extract()).people[0];
  assert.notEqual(afterDrop.sourceRevision, sourceRevision);
  assert.equal((await importSaved(afterDrop)).people[0].items, 1);
  assert.equal((await importSaved(afterDrop)).people[0].embedded, 0);
  await post('/admin/people-items', { drop: { handle: 'rowan' } });
  assert.match((await importSaved(afterDrop)).people[0].error, /withdraw/i);
  assert.equal(await count('people_withdrawals'), 0, 'an obsolete export cannot recreate the deleted incarnation');
  const unpublished = (await extract()).people[0];
  assert.notEqual(unpublished.sourceRevision, afterDrop.sourceRevision);
  assert.deepEqual(await Promise.all(['people_items', 'people_items_fts', 'people_status'].map(count)), [0, 0, 0]);
  await post('/admin/people-items', { drop: { handle: 'rowan', urls: [source.url] } });
  assert.match((await importSaved(unpublished)).people[0].error, /withdraw/i);
  assert.deepEqual(await readVectors(), []);
  const different = { people: [{ handle: 'rowan', active: true, items: [{ dim: 'taste', text: 'climbing' }] }] };
  const snapshots = await Promise.all([post('/admin/people-items', data), post('/admin/people-items', different)]);
  assert.ok(snapshots.every((r) => r.people[0].items === 1));
  const live = await db.prepare('SELECT id FROM people_items WHERE handle = ?').bind('rowan').all();
  assert.equal(live.results.length, 1, 'concurrent full replacements leave one complete snapshot');
  assert.equal(await count('people_items_fts'), 1);
  assert.deepEqual((await readVectors()).map((r) => r.id), live.results.map((r) => r.id));
  // Resume a previously journalled move through the real Worker scheduled entry point.
  const active = (await readVectors())[0].namespace === 'active' ? 0 : 1;
  await db.batch([
    db.prepare("UPDATE people_status SET active = ? WHERE handle = 'rowan'").bind(active),
    db.prepare("INSERT INTO people_vector_moves (handle, id, revision, active) VALUES ('rowan', ?, 'fixture', ?)").bind(live.results[0].id, active),
  ]);
  const cron = async () => {
    const response = await runtime.dispatchFetch('https://relay.and.bot/cdn-cgi/handler/scheduled?format=json');
    assert.equal(response.status, 200);
  };
  await cron();
  assert.equal((await readVectors())[0].namespace, active ? 'active' : 'inactive');
  await db.prepare("UPDATE people_vector_moves SET next_try = 0").run();
  await cron();
  assert.equal(await count('people_vector_moves'), 0);
});
