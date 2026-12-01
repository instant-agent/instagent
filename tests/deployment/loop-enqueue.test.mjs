import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// 11-26 (found in PR #70 by tomqiaozc): a failed enqueue on the Loop webhook was answered without a retryable failure
// after the loopseen mark was spent, so Loop's retry was dropped as already seen and the message was lost. Production
// (no IDENTITY binding) logged it and answered 200; the IDENTITY path rethrew but kept the loopseen mark.
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');

async function runtimeFor(t, identity) {
  const runtime = new Miniflare({
    modules: true,
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    modulesRoot: fileURLToPath(new URL('../../', import.meta.url)),
    scriptPath: fileURLToPath(new URL('./loop-enqueue-worker.mjs', import.meta.url)),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    durableObjects: {
      RATE: { className: 'RateCount', useSQLite: true },
      ...identity ? { IDENTITY: { className: 'IdentityRegistry', useSQLite: true } } : {},
    },
    kvNamespaces: ['RL'],
    bindings: { WEBHOOK_SECRET: 'loop-test' },
    outboundService: () => new Response('Unexpected external request', { status: 503 }),
  });
  t.after(() => runtime.dispose());
  return runtime;
}

async function failThenRetry(runtime, webhookId) {
  const post = (body) => runtime.dispatchFetch('https://relay.test/loop', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-secret': 'loop-test' }, body: JSON.stringify(body),
  });
  const queued = async () => (await runtime.dispatchFetch('https://relay.test/fixture/queued')).json();
  const ev = { event: 'message_inbound', contact: '+15550001111', text: 'hello there', channel: 'imessage', webhook_id: webhookId };

  await runtime.dispatchFetch('https://relay.test/fixture/fail?n=1');
  const first = await post(ev);
  assert.equal(first.status, 503);
  assert.deepEqual(await queued(), []);

  assert.equal((await post(ev)).status, 200);
  assert.equal((await post(ev)).status, 200);
  const done = await queued();
  assert.equal(done.length, 1);
  assert.equal(done[0].text, 'hello there');
  return done[0];
}

test('a failed Loop enqueue answers 503 and the retry is taken, once', async (t) => {
  const runtime = await runtimeFor(t, false);
  assert.deepEqual(await failThenRetry(runtime, 'wh-1'), { contact: '+15550001111', text: 'hello there' });
});

test('with IDENTITY bound, a failed Loop enqueue also answers 503 and the retry is taken, once', async (t) => {
  const runtime = await runtimeFor(t, true);
  await failThenRetry(runtime, 'wh-2');
});
