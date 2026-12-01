import test from 'node:test';
import assert from 'node:assert/strict';
import { enqueueJob, leaseJob, completeReaderJob, READER_LEASE_MS } from '../../andbot-join/reader-queue.js';
import { logSpan, traceContext, linkQueuedTraces } from '../../relink-relay/live/observability.js';

test('persisted reader retries keep the original trace; failed writes keep the job; old jobs acquire stable metadata', async t => {
  const records = [];
  for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, record => records.push(record));
  const state = new Map();
  const storage = { get: async key => structuredClone(state.get(key)), put: async (key, value) => state.set(key, structuredClone(value)) };
  let fail = true;
  const env = { DRAFT: { idFromName: x => x, get: () => ({
    startReader: async () => ({ ok: true }),
    readerResult: async () => { if (fail) throw new Error('PRIVATE provider payload'); return { ok: true }; },
  }) } };
  const queue = { finish: async () => storage.put('q', []) };
  const original = await logSpan('fixture.request', {}, async () => {
    await enqueueJob(storage, { draft: 'fixture', iid: 'fixture', site: 'x' });
    return traceContext();
  });
  const first = (await leaseJob(storage, env, { local: true })).job;
  assert.equal(first.logContext.trace_id, original.trace_id);
  const failed = await completeReaderJob(env, queue, first, { text: 'PRIVATE material' }, { waitMs: 0 });
  assert.equal(failed.notSaved, true);
  assert.equal((await storage.get('q')).length, 1);
  const pending = await storage.get('q'); pending[0].lease = Date.now() - READER_LEASE_MS - 1;
  await storage.put('q', pending);
  // A fresh lease represents another process after the original lease expires.
  const retry = (await leaseJob(storage, env, { local: true })).job;
  assert.equal(retry.tries, 2);
  assert.deepEqual(retry.logContext, first.logContext);
  assert.equal(retry.job_id, first.job_id);
  fail = false;
  assert.deepEqual(await completeReaderJob(env, queue, retry, { text: 'PRIVATE material' }), { ok: true });
  assert.deepEqual(await storage.get('q'), []);
  const events = records.filter(r => r.event.startsWith('reader.'));
  assert.ok(events.every(r => r.trace_id === original.trace_id));
  assert.deepEqual(events.filter(r => r.event === 'reader.save_attempt').map(r => r.attempt), [1, 2, 3, 1]);
  assert.ok(events.some(r => r.event === 'reader.complete.rejected'));
  assert.doesNotMatch(JSON.stringify(records), /PRIVATE|provider payload/);
  await storage.put('q', [{ draft: 'legacy', iid: 'legacy', site: 'x', tries: 1 }]);
  const legacy = (await leaseJob(storage, env, { local: true })).job;
  assert.equal(legacy.tries, 2);
  assert.ok(legacy.job_id && legacy.logContext.trace_id);
  assert.deepEqual((await storage.get('q'))[0].logContext, legacy.logContext);
});

test('batching links each source trace to the trace which performs the send', async t => {
  const records = [];
  t.mock.method(console, 'log', record => records.push(record));
  const source = await logSpan('fixture.source', {}, async () => traceContext());
  const target = await logSpan('fixture.batch', {}, async () => {
    await linkQueuedTraces([{ logContext: source }, { logContext: source }, {}]);
    return traceContext();
  });
  const link = records.filter(r => r.event === 'queue.batch_link.started');
  assert.equal(link.length, 1);
  assert.equal(link[0].trace_id, source.trace_id);
  assert.equal(link[0].linked_trace_id, target.trace_id);
});
