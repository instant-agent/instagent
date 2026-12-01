import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import gatewayEntry from '../../relink-onepager/aie-site/worker.js';
import { startDirectWorker } from '../../andbot-join/test/support/direct-worker.mjs';
import { runStagingSmoke } from '../../scripts/cloudflare/staging-smoke.mjs';

const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { Miniflare } = requireWorkers('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const local = 'http://127.0.0.1';

function failProduction() { throw new Error('Production Join was selected'); }

test('a staging review and its draft writes require a staging binding', async () => {
  let productionCalls = 0;
  const env = { JOIN: { fetch() { productionCalls++; return new Response('Production Join'); } } };
  const origin = 'https://aie-origin.and.bot';
  const review = await gatewayEntry.fetch(new Request(origin + '/review?env=test'), env);
  assert.equal(review.status, 503);
  const post = await gatewayEntry.fetch(new Request(origin + '/join/api/draft', {
    method: 'POST', headers: { cookie: 'aie_env=test' }, body: '{}',
  }), env);
  assert.equal(post.status, 503);
  assert.equal(productionCalls, 0);
});

async function exerciseSmoke(t, corruptRead) {
  const join = await startDirectWorker();
  t.after(() => join.close());
  let draftId;
  let puts = 0;
  let wiped = 0;
  async function storedObjects() {
    const response = await join.fetch(new URL('/__local/files?draft=' + draftId, local), {
      headers: { 'x-reader-key': 'local-fixture-only' },
    });
    assert.equal(response.status, 200);
    return (await response.json()).objects;
  }
  const stagingJoin = async request => {
    const url = new URL(request.url);
    assert.equal(url.origin, 'https://aie.and.bot', 'AIE restores the browser hostname');
    const headers = new Headers(request.headers);
    // The development fixture accepts only loopback. Preserve the same-origin
    // relationship verified above when forwarding the request to it.
    if (url.pathname.startsWith('/join/api/')) {
      assert.equal(headers.get('origin'), url.origin);
      headers.set('origin', local);
    }
    if (request.method === 'DELETE') {
      const objects = await storedObjects();
      assert.ok(objects.some(path => path.includes('/files/')), 'original upload reached R2');
      assert.ok(objects.some(path => path.includes('/text/')), 'processed text reached R2');
    }
    const response = await join.fetch(new URL(url.pathname + url.search, local), {
      method: request.method, headers, body: request.body ? await request.arrayBuffer() : undefined,
    });
    if (request.method === 'PUT' && url.pathname.endsWith('/file')) puts++;
    if (request.method === 'DELETE' && response.ok) wiped++;
    if (request.method === 'POST' && url.pathname === '/join/api/draft' && response.ok) {
      draftId = (await response.clone().json()).id;
    }
    if (corruptRead && url.pathname.endsWith('/docs') && response.ok) return Response.json({ docs: [] });
    return response;
  };
  const defaults = {
    modules: true, modulesRoot: root, modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    outboundService() { throw new Error('Unexpected external request in local staging smoke'); },
  };
  const runtime = new Miniflare({ workers: [
    {
      ...defaults, name: 'gateway', scriptPath: root + 'relink-onepager/aie-site/worker.js',
      routes: ['aie.and.bot/*', 'aie-origin.and.bot/*'],
      serviceBindings: { STAGING_JOIN: stagingJoin, JOIN: failProduction },
    },
    {
      ...defaults, name: 'relay', scriptPath: root + 'relink-relay/live/index.js',
      bindings: { RELAY_ENV: 'staging', TESTENV_CODE: 'local-only' },
    },
  ] });
  t.after(() => runtime.dispose());
  const gateway = await runtime.getWorker('gateway');
  const relay = await runtime.getWorker('relay');
  const run = runStagingSmoke({
    fetchImpl(url, init) {
      assert.equal(init.redirect, 'error');
      switch (new URL(url).host) {
        case 'aie-origin.and.bot': return gateway.fetch(url, init);
        case 'relink-relay-staging.luckily-app.workers.dev': return relay.fetch(url, init);
        default: throw new Error('Unexpected destination in staging smoke');
      }
    },
  });
  if (corruptRead) await assert.rejects(run, /persisted document content/);
  else await run;
  assert.ok(draftId);
  assert.equal(puts, 2, 'both upload attempts reached the real worker');
  assert.equal(wiped, 1, 'the real draft was deleted exactly once');
  // DELETE revokes access synchronously. A Durable Object alarm removes the
  // original upload and its extracted text from R2 after the response.
  const deadline = Date.now() + 10_000;
  while (true) {
    if ((await storedObjects()).length === 0) break;
    assert.ok(Date.now() < deadline, 'both original and extracted R2 objects are eventually removed');
    await delay(200);
  }
}

test('release smoke crosses the real AIE staging route, Relay boundary and private Join draft storage',
  { timeout: 60_000 }, t => exerciseSmoke(t, false));
test('corrupted material stops promotion and still wipes private Join data from R2',
  { timeout: 60_000 }, t => exerciseSmoke(t, true));
