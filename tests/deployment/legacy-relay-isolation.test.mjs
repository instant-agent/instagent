import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { selectTargets } from '../../scripts/cloudflare/release.mjs';

// Use the same locked Wrangler that CI installs before running the deployment suite.
const require = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { experimental_readRawConfig } = require('wrangler');
const root = new URL('../../', import.meta.url);
const legacyFile = new URL('relink-relay/wrangler.toml', root);
const localDirectory = 'relink-relay-legacy-local-rl';

function readConfig(file) {
  return experimental_readRawConfig({ config: fileURLToPath(file) }).rawConfig;
}

test('legacy Relay has a single local Worker target', () => {
  const config = readConfig(legacyFile);
  assert.equal(config.name, 'relink-relay-legacy-local');
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.route, undefined);
  assert.deepEqual(config.routes ?? [], []);
  // Named environments and Worker previews can override the target or replace its bindings.
  assert.deepEqual(Object.keys(config.env ?? {}), []);
  assert.deepEqual(Object.keys(config.previews ?? {}), []);
  // Raw upload bindings could bypass the KV and Durable Object declarations below.
  assert.deepEqual(config.unsafe?.bindings ?? [], []);
  assert.equal(config.unsafe?.metadata?.bindings, undefined);
});

test('legacy Relay directory uses only its local KV storage key', () => {
  const config = readConfig(legacyFile);
  assert.equal(config.kv_namespaces.length, 1);
  const [directory] = config.kv_namespaces;
  assert.equal(directory.binding, 'RL');
  assert.equal(directory.id, localDirectory, 'local development needs an explicit non-Cloudflare namespace ID');
  assert.equal(directory.preview_id ?? localDirectory, localDirectory);
  assert.equal(directory.remote, false);
});

test('legacy PERSON and CONTACT resolve to classes on the same Worker', () => {
  const { bindings } = readConfig(legacyFile).durable_objects;
  for (const [name, className] of [['PERSON', 'PersonAgent'], ['CONTACT', 'ContactThread']]) {
    const matches = bindings.filter((binding) => binding.name === name);
    assert.equal(matches.length, 1, `expected one ${name} binding`);
    const [binding] = matches;
    assert.equal(binding.class_name, className, name);
    assert.equal(binding.script_name, undefined, name);
    assert.equal(binding.environment, undefined, name);
    assert.equal(binding.remote ?? false, false, name);
  }
});

test('the release allowlist excludes the legacy config and Relay ships the live entry point', () => {
  for (const target of selectTargets()) {
    assert.notEqual(realpathSync(new URL(target.config, root)), realpathSync(legacyFile), target.name);
  }
  const [relay] = selectTargets('relink-relay');
  const file = new URL(relay.config, root);
  const { main } = readConfig(file);
  assert.equal(realpathSync(new URL(main, file)), realpathSync(new URL('relink-relay/live/index.js', root)));
});
