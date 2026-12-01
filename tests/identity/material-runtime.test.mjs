import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { Miniflare } = requireWorkers('miniflare');

// 11-25, PR #70: the same all-or-nothing import in real Worker storage (workerd, a SQLite Durable Object), where
// transactionSync and the synchronous kv are the runtime's own and not the test's stand-ins.
test('an incomplete replacement leaves the previous profile and searchable rows together in Worker storage', async (t) => {
  const runtime = new Miniflare({
    modules: true, modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    modulesRoot: fileURLToPath(new URL('../../', import.meta.url)),
    scriptPath: fileURLToPath(new URL('./material-runtime-worker.mjs', import.meta.url)),
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', durableObjects: { PERSON: { className: 'IndexedPerson', useSQLite: true } },
    kvNamespaces: ['RL'],
  });
  t.after(() => runtime.dispose());
  const endpoint = 'https://fixture.invalid/';
  const write = (name, texts) => runtime.dispatchFetch(endpoint, { method: 'POST', body: JSON.stringify({
    handle: 'fixture', name, sources: texts.map((text, index) => ({
      id: 'source-' + index, label: 'Fixture ' + index, url: '', text, role: 'self',
    })),
  }) });
  const read = async () => (await runtime.dispatchFetch(endpoint)).json();
  const first = await write('before', ['previous searchable fact']);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { chunks: 1, embedded: 1 });
  const before = await read();
  assert.equal(before.name, 'before');
  assert.match(before.sources[0].pieces.join(' '), /previous searchable fact/);
  const failed = await write('after', ['replacement', 'missing-vector']);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ok: false, error: 'incomplete chunk embeddings', chunks: 2, embedded: 1 });
  assert.deepEqual(await read(), before);
  assert.equal((await write('after', ['replacement', 'recovered fact'])).status, 200);
  const after = await read();
  assert.equal(after.name, 'after');
  assert.equal(after.sources.length, 2);
});
