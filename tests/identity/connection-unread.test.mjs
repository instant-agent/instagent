import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const entry = fileURLToPath(new URL('./connection-unread-worker.mjs', import.meta.url));

test('real Mutual routes report and acknowledge single-chat unread in workerd', async () => {
  // Workerd's test entrypoint uses service bindings and real SQLite without opening a listener.
  const directory = await mkdtemp(join(tmpdir(), 'mutual-unread-'));
  try {
    const database = join(directory, 'state');
    await mkdir(database);
    const miniflare = dirname(requireWorkers.resolve('miniflare'));
    await copyFile(join(miniflare, 'workers/email/email.worker.js'), join(directory, 'email.mjs'));
    await requireWorkers('esbuild').build({
      entryPoints: [entry],
      outfile: join(directory, 'fixture.mjs'),
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      external: ['node:*', 'cloudflare:*'],
    });

    const config = join(directory, 'test.capnp');
    await writeFile(config, `
using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  extensions = [(modules = [
    (name = "cloudflare-internal:email", esModule = embed "email.mjs", internal = true)
  ])],
  services = [
    (name = "state", disk = (path = ${JSON.stringify(database)}, writable = true)),
    (name = "fixture", worker = (
      modules = [(name = "fixture.mjs", esModule = embed "fixture.mjs")],
      compatibilityDate = "2026-06-11",
      compatibilityFlags = ["nodejs_compat"],
      durableObjectStorage = (localDisk = "state"),
      durableObjectNamespaces = [
        (className = "IdentityRegistry", uniqueKey = "fixture-identity", enableSql = true),
        (className = "ContactThread", uniqueKey = "fixture-thread", enableSql = true),
        (className = "PersonAgent", uniqueKey = "fixture-person", enableSql = true)
      ],
      bindings = [
        (name = "RL", kvNamespace = (name = "fixture", entrypoint = "fixtureKv")),
        (name = "IDENTITY", durableObjectNamespace = "IdentityRegistry"),
        (name = "CONTACT", durableObjectNamespace = "ContactThread"),
        (name = "CONTACT_REAL", durableObjectNamespace = "ContactThread"),
        (name = "PERSON_REAL", durableObjectNamespace = "PersonAgent"),
        (name = "CONN_SYNC", text = "on")
      ],
      globalOutbound = (name = "fixture", entrypoint = "blockedOutbound")
    ))
  ]
);
`);
    const result = spawnSync(requireWorkers.resolve('workerd/bin/workerd'), ['test', '--experimental', config], {
      encoding: 'utf8',
      timeout: 30_000,
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr + result.stdout);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
