import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { matchesGlob, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const requireWorkers = createRequire(new URL('../../../model-gateway/worker/package.json', import.meta.url));
const { build } = requireWorkers('esbuild');
const { Miniflare } = requireWorkers('miniflare');
const { unstable_getMiniflareWorkerOptions } = requireWorkers('wrangler');

export async function startDirectWorker() {
  const config = fileURLToPath(new URL('./wrangler.local.jsonc', import.meta.url));
  const { main, workerOptions } = unstable_getMiniflareWorkerOptions(config);
  const assetRules = workerOptions.modulesRules.filter(rule => ['Text', 'Data'].includes(rule.type));
  const bundle = await build({
    entryPoints: [main], bundle: true, write: false, format: 'esm', platform: 'browser',
    conditions: ['workerd', 'worker', 'browser'], external: ['cloudflare:*', 'node:*'],
    plugins: [{
      name: 'fixture-assets',
      setup(builder) {
        builder.onLoad({ filter: /.*/ }, async ({ path }) => {
          const name = relative(repo, path);
          const rule = assetRules.find(rule => rule.include.some(glob => matchesGlob(name, glob)));
          if (rule) return { contents: await readFile(path), loader: rule.type === 'Text' ? 'text' : 'binary' };
        });
      },
    }],
  });
  const runtime = new Miniflare({ workers: [{
    ...workerOptions, name: 'join-fixture', modules: true, script: bundle.outputFiles[0].text,
    serviceBindings: { ...workerOptions.serviceBindings, PROVENANCE_RELAY: 'join-provenance-relay' },
    outboundService() { throw new Error('Unexpected outbound request in the local Join fixture'); },
  }, {
    name: 'join-provenance-relay', modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-06-11', compatibilityFlags: ['nodejs_compat'],
    bindings: { OPS_KEY: 'local-fixture-only', PROVENANCE_ONLY: '1' },
    kvNamespaces: ['RL'],
    durableObjects: { PERSON: { className: 'LocalProvenancePerson', useSQLite: true } },
    outboundService() { throw new Error('Unexpected outbound request in the local Relay fixture'); },
  }, {
    name: 'site-fixture', modules: true,
    script: 'export default { fetch(request, env) { return env.STAGING_JOIN.fetch(request); } };',
    serviceBindings: { STAGING_JOIN: 'join-fixture' },
  }] });
  try {
    const worker = await runtime.getWorker('join-fixture');
    const proxy = await runtime.getWorker('site-fixture');
    const relay = await runtime.getWorker('join-provenance-relay');
    return { fetch: (url, init) => worker.fetch(url.href, init), fetchViaBinding: (url, init) => proxy.fetch(url.href, init),
      fetchRelay: (url, init) => relay.fetch(url.href, init), close: () => runtime.dispose() };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}
