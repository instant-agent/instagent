import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, matchesGlob } from 'node:path';

// the relay is uploaded unbundled (no_bundle): every module a relay file imports must be in each wrangler config's
// globs, or the deploy fails (11-05: nudge.js was imported but listed in none of them)
const dir = new URL('../../relink-relay/live/', import.meta.url);
const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const ts = requireWorkers('typescript');
const modules = new Set();

function visit(name, ancestors = []) {
  assert.ok(!ancestors.includes(name), `Circular import: ${[...ancestors, name].join(' -> ')}`);
  if (modules.has(name)) return;
  modules.add(name);
  const source = readFileSync(new URL(name, dir), 'utf8');
  for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
    if (fileName.startsWith('.')) visit(join(dirname(name), fileName), [...ancestors, name]);
  }
}

visit('index.js');
for (const cfg of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml', 'wrangler.test.toml']) {
  test(`${cfg} bundles every module the relay imports`, () => {
    const src = readFileSync(new URL(cfg, dir), 'utf8');
    const globs = [...src.matchAll(/^globs = \[([^\]]*)\]/gm)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
    assert.ok(globs.length, 'globs found');
    const missing = [...modules].filter((name) => name !== 'index.js' && !globs.some((glob) => matchesGlob(name, glob)));
    assert.deepEqual(missing, []);
  });
}
