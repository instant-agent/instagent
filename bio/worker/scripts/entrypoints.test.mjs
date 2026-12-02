import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

test('Bio serves HTTP and reports recorded model usage through its LLM service binding', async (t) => {
  // The production corpus is generated later in CI. This test only needs the module shape.
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
    bundle: true,
    write: false,
    format: 'esm',
    external: ['cloudflare:*', 'node:async_hooks'],
    plugins: [{
      name: 'local-corpus',
      setup(builder) {
        builder.onResolve({ filter: /^\.\/file-texts$/ }, () => ({ path: 'texts', namespace: 'fixture' }));
        builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const fileTexts = {}' }));
      },
    }],
  });
  const runtime = new Miniflare({ workers: [
    {
      name: 'caller',
      modules: true,
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      serviceBindings: { MODELS: { name: 'bio', entrypoint: 'LLM' } },
      script: `export default { async fetch(request, env) {
        if (request.method === 'POST') return Response.json(await env.MODELS.record(await request.json()));
        return Response.json(await env.MODELS.usage(0));
      } };`,
    },
    {
      name: 'bio',
      modules: true,
      compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
      script: bundle.outputFiles[0].text,
      d1Databases: ['DB'],
      outboundService: () => new Response('Unexpected external call', { status: 503 }),
    },
  ] });
  t.after(() => runtime.dispose());
  const bio = await runtime.getWorker('bio');
  const home = await bio.fetch('https://bio.test/');
  assert.equal(home.status, 200);
  assert.equal((await home.json()).name, 'Bio Proxy');

  for (const [model, cost, src] of [['deepseek', 3, 'live'], ['claude', 7, 'live'], ['deepseek', 11, 'test']]) {
    const result = await runtime.dispatchFetch('https://caller.test/', {
      method: 'POST', body: JSON.stringify({ model, via: 'fixture', in: 1, out: 2, cost, src }),
    });
    assert.deepEqual(await result.json(), { ok: true });
  }
  // record() schedules a D1 write with waitUntil. Wait for all three receipts, including the excluded test call.
  const db = await runtime.getD1Database('DB', 'bio');
  await t.waitFor(async () => {
    const rows = await db.prepare('SELECT COUNT(*) AS n FROM usage_log').first();
    assert.equal(rows.n, 3);
  });
  const usage = await (await runtime.dispatchFetch('https://caller.test/')).json();
  assert.equal(usage.calls, 2);
  assert.equal(usage.match.cost, 3);
  assert.equal(usage.chat.cost, 7);
  assert.equal(usage.cost, 10);
});
