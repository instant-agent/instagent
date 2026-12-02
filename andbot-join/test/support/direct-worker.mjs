import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { matchesGlob, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const requireWorkers = createRequire(new URL('../../../bio/worker/package.json', import.meta.url));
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
    d1Databases: { PRIV: "local-crawl-d1" },
    r2Buckets: { ...workerOptions.r2Buckets, CRAWL: "local-crawl-r2" },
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
    const db = await runtime.getD1Database("PRIV");
    const schema = await readFile(new URL("../../crawl-schema.sql", import.meta.url), "utf8");
    await db.batch([...schema.split(";").map((s) => s.trim()).filter(Boolean),
      "CREATE TABLE invitee (invitee_id TEXT PRIMARY KEY, author_ids TEXT, accepted_at TEXT, handle TEXT)",
      "INSERT INTO invitee (invitee_id, author_ids, accepted_at) VALUES ('aabcdef','[]','2026-11-29T00:00:00.000Z')",
      "INSERT INTO invitee (invitee_id) VALUES ('p19')",
      "INSERT INTO person_social_status (person_id, platform, state, run_id, at) VALUES ('p19', 'homepage', 'ok', 'fixture-run', '2026-11-28T00:00:00.000Z')",
      "CREATE TABLE author_contact (author_id TEXT PRIMARY KEY, name TEXT, homepage TEXT, github TEXT, bluesky TEXT, huggingface TEXT, linkedin TEXT, x TEXT)",
      "INSERT INTO author_contact (author_id,name,linkedin,x) VALUES ('1','Fixture','https://www.linkedin.com/in/fixture/ [verified:fixture]','https://x.com/fixture [likely:fixture]')",
    ].map((sql) => db.prepare(sql)));
    const fullText = "# Fixture\n\nThis text comes from the local crawl bucket.\n";
    const key = "text/fixture-run/p17/abcdef0123456789.txt";
    await (await runtime.getR2Bucket("CRAWL")).put(key, fullText);
    await db.batch([
      db.prepare("INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)").bind("p17", "2026-11-29T00:00:00.000Z"),
      db.prepare("INSERT INTO person_social_status (person_id, platform, state, run_id, at) VALUES (?, ?, ?, ?, ?)").bind("p17", "homepage", "ok", "fixture-run", "2026-11-28T00:00:00.000Z"),
      db.prepare("INSERT INTO person_social_text (source_id, person_id, platform, kind, text_ref, sha256, fetched_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind("abcdef0123456789", "p17", "homepage", "page", key, createHash("sha256").update(fullText).digest("hex"), "2026-11-28T00:00:00.000Z", "fixture-run"),
    ]);
    const newKey = "text/fixture-run/p18/1111111111111111.txt";
    await (await runtime.getR2Bucket("CRAWL")).put(newKey, fullText);
    await db.batch([
      db.prepare("INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)").bind("p18", "2026-11-29T00:00:00.000Z"),
      db.prepare("INSERT INTO person_social_status (person_id, platform, state, run_id, at) SELECT ?, platform, state, run_id, at FROM person_social_status WHERE person_id = ?").bind("p18", "p17"),
      db.prepare("INSERT INTO person_social_text (source_id, person_id, platform, kind, text_ref, sha256, fetched_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind("1111111111111111", "p18", "homepage", "page", newKey, createHash("sha256").update(fullText).digest("hex"), "2026-11-28T00:00:00.000Z", "fixture-run"),
    ]);
    const laterText = 'This was found after the fictional invitation was accepted.';
    const laterKey = 'text/later-run/p17/0123456789abcdef.txt';
    await (await runtime.getR2Bucket('CRAWL')).put(laterKey, laterText);
    await db.prepare(`INSERT INTO person_social_text (source_id, person_id, platform, kind, url, text, text_ref, sha256, fetched_at, run_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind('0123456789abcdef', 'p17', 'github', 'profile', 'https://example.test/profile', laterText,
      laterKey, createHash('sha256').update(laterText).digest('hex'), '2026-11-30T00:00:00.000Z', 'later-run').run();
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
