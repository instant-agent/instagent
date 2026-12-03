import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logSpan, logEvent, traceContext, observeEnv, observeWorker, createLogger, deliveryReceipt } from '../../relink-relay/live/observability.js';

test('parallel turns keep separate traces; child RPC inherits parent; failures retain identity', async () => {
  const records = [];
  const original = { log: console.log, error: console.error };
  console.log = console.error = (record) => records.push(record);
  try {
    const parents = await Promise.all([1, 2].map(() => logSpan('agent.turn', {}, async () => {
      const parent = traceContext();
      await new Promise((resolve) => setTimeout(resolve, 2));
      await logSpan('agent.tool', { tool: 'find', prompt: 'PRIVATE' }, async () => {
        logEvent('search.result', { count: 2, contact: 'PRIVATE' });
      });
      return parent;
    })));
    assert.notEqual(parents[0].trace_id, parents[1].trace_id);
    const failure = new Error('PRIVATE');
    await assert.rejects(logSpan('person.answer', {}, () => { throw failure; }, parents[0]), (error) => error === failure);
    const failed = records.find((r) => r.event === 'person.answer.failed');
    assert.equal(failed.trace_id, parents[0].trace_id);
    assert.equal(failed.parent_span_id, parents[0].span_id);
    assert.equal(typeof failed.duration_ms, 'number');
    for (const parent of parents) {
      const tool = records.find((r) => r.event === 'agent.tool.started' && r.trace_id === parent.trace_id);
      assert.equal(tool.parent_span_id, parent.span_id);
    }
    assert.ok(!JSON.stringify(records).includes('PRIVATE'));
    assert.equal(traceContext(), undefined);
  } finally { Object.assign(console, original); }
});

test('stream logs finish on consumption or cancellation and retain their trace outside the caller context', async () => {
  const records = [], original = console.log;
  console.log = record => records.push(record);
  try {
    const stream = await logSpan('model.stream', {}, async () => new ReadableStream({ start(c) { c.enqueue('one'); c.close(); } }));
    assert.equal(records.length, 1);
    const reader = stream.getReader();
    assert.equal((await reader.read()).value, 'one');
    assert.equal((await reader.read()).done, true);
    assert.equal(records[1].event, 'model.stream.completed');
    assert.equal(records[0].trace_id, records[1].trace_id);
    const cancelled = await logSpan('model.cancel', {}, async () => new ReadableStream());
    await cancelled.cancel('PRIVATE');
    assert.equal(records.at(-1).event, 'model.cancel.cancelled');
    assert.ok(!JSON.stringify(records).includes('PRIVATE'));
  } finally { console.log = original; }
});

test('internal HTTP forwarding preserves request data and dynamic bindings; invalid incoming trace is discarded', async () => {
  const records = [], original = console.log;
  console.log = record => records.push(record);
  try {
    const env = {};
    const wrapped = observeEnv(env);
    env.RELAY = { async fetch(request) {
      assert.equal(await request.text(), 'fixture body');
      assert.equal(request.headers.get('authorization'), 'fixture-auth');
      assert.equal(request.headers.get('x-intercontext-trace'), traceContext().trace_id);
      return new Response('ok');
    } };
    const worker = observeWorker('fixture', { fetch: (_r, observed) => observed.RELAY.fetch('https://relay.test/', { method: 'POST', headers: { authorization: 'fixture-auth' }, body: 'fixture body' }) });
    const response = await worker.fetch(new Request('https://fixture.test/', { headers: { 'x-intercontext-trace': 'PRIVATE' } }), wrapped, {});
    assert.equal(await response.text(), 'ok');
    assert.ok(!JSON.stringify(records).includes('PRIVATE'));
  } finally { console.log = original; }
});

test('legacy fields and receipts redact content and logging failures cannot fail operations', async () => {
  const records = [], original = console.log;
  console.log = record => records.push(record);
  try {
    const logger = createLogger('fixture', 'fixture.js');
    logger.log('request.failure', 1, 'PRIVATE', { status: 503, token: 'PRIVATE' });
    logger.log('getter.failure', 2, { get status() { throw new Error('PRIVATE'); } });
    await deliveryReceipt('feishu', 'accepted', 'PRIVATE');
    assert.equal(records[0].metadata.status, 503);
    assert.equal(records[1].metadata.extraction_failed, true);
    assert.equal(records[2].receipt_id.length, 24);
    const failure = new TypeError('PRIVATE\n    at PRIVATE.js:1:2');
    logger.log('request failed', 8824, failure);
    assert.equal(records[3].metadata.error_type, 'TypeError');
    assert.match(records[3].metadata.error_site, /^observability\.test\.mjs:\d+:\d+$/);
    assert.ok(!JSON.stringify(records).includes('PRIVATE'));
    console.log = () => { throw new Error('sink unavailable'); };
    assert.equal(await logSpan('operation', {}, async () => 42), 42);
  } finally { console.log = original; }
});
