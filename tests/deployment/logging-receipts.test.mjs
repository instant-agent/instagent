import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));

test('legacy sender stops after the third 503 without a final backoff and can send again', async t => {
  const sent = [];
  let failing = true;
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/logging-relay-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'],
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true } },
    bindings: { LOOP_API_KEY: 'fixture-key' },
    outboundService: async request => {
      assert.equal(request.url, 'https://a.loopmessage.com/api/v1/message/send/');
      sent.push(await request.json());
      return failing ? Response.json({ error: 'unavailable' }, { status: 503 }) : Response.json({ message_id: 'fixture-recovered' });
    },
  });
  t.after(() => runtime.dispose());
  await runtime.ready;
  const t0 = Date.now();
  const failed = await runtime.dispatchFetch('https://relay.test/__fixture_send');
  const elapsed = Date.now() - t0;
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { error: 'send failed' });
  assert.equal(sent.length, 3);
  assert.ok(elapsed >= 4400 && elapsed < 7500, `failed after ${elapsed} ms`);
  const kv = await runtime.getKVNamespace('RL');
  assert.equal(await kv.get('loopout:+15550001111'), null);
  failing = false;
  const recovered = await runtime.dispatchFetch('https://relay.test/__fixture_send');
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), { id: 'fixture-recovered' });
  assert.equal(sent.length, 4);
  const kept = await kv.get('loopsent:fixture-recovered', 'json');
  assert.deepEqual(kept.body, sent[3]);
});

test('real Loop callback restores the persisted send trace across failure, resend and delivery', async t => {
  const sent = [], unexpected = [];
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/logging-relay-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', kvNamespaces: ['RL'],
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true }, RATE: { className: 'RateCount', useSQLite: true } },
    bindings: { WEBHOOK_SECRET: 'fixture-secret', LOOP_API_KEY: 'fixture-key' },
    outboundService: async request => {
      if (request.url === 'https://a.loopmessage.com/api/v1/message/send/') {
        sent.push(await request.json()); return Response.json({ message_id: 'fixture-resend' });
      }
      unexpected.push(request.url); return new Response(null, { status: 503 });
    },
  });
  t.after(() => runtime.dispose());
  const kv = await runtime.getKVNamespace('RL');
  const parent = { trace_id: randomUUID(), span_id: randomUUID() };
  const body = { contact: '+15550001111', text: 'PRIVATE fixture message' };
  const at = Date.now();
  await kv.put('loopsent:fixture-original', JSON.stringify({ at, tries: 0, body, logContext: parent }));
  await kv.put('loopout:' + body.contact, String(at));
  async function callback(event, message_id) {
    const response = await runtime.dispatchFetch('https://relay.test/loop', {
      method: 'POST', headers: { 'x-bridge-secret': 'fixture-secret', 'content-type': 'application/json' },
      body: JSON.stringify({ event, message_id, contact: body.contact }),
    });
    assert.equal(response.status, 200);
  }
  await callback('message_failed', 'fixture-original');
  await t.waitFor(async () => assert.ok(await kv.get('loopsent:fixture-resend')), { timeout: 10_000 });
  assert.deepEqual(sent, [body]);
  assert.equal((await kv.get('loopsent:fixture-resend', 'json')).logContext.trace_id, parent.trace_id);
  await callback('message_delivered', 'fixture-resend');
  const logs = await (await runtime.dispatchFetch('https://relay.test/__fixture_logs')).json();
  for (const outcome of ['rejected', 'accepted', 'delivered']) {
    assert.ok(logs.some(r => r.event === 'channel.receipt' && r.outcome === outcome && r.trace_id === parent.trace_id), outcome);
  }
  const receipt = logs.find(r => r.event === 'channel.receipt' && r.outcome === 'delivered');
  assert.equal(receipt.receipt_id, createHash('sha256').update('fixture-resend').digest('hex').slice(0, 24));
  assert.ok(logs.some(r => r.event === 'channel.retry.started' && r.attempt === 2 && r.trace_id === parent.trace_id));
  assert.deepEqual(unexpected, []);
  assert.doesNotMatch(JSON.stringify(logs), /PRIVATE|15550001111|fixture-secret|fixture-key|fixture-resend/);
});
