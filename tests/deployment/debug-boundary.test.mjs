import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
async function sourceFiles(directory) {
  const files = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = new URL(item.name + (item.isDirectory() ? '/' : ''), directory);
    if (item.isDirectory()) files.push(...await sourceFiles(path));
    else if (/\.(?:js|mjs|html|css)$/.test(item.name)) files.push(path);
  }
  return files;
}

test('product pages never load local debug scripts or mock API endpoints', async () => {
  for (const directory of ['andbot-join/site/', 'relink-onepager/chat-site/site/']) {
    for (const file of await sourceFiles(new URL(directory, root))) {
      const source = await readFile(file, 'utf8');
      assert.doesNotMatch(source, /\/__local\/|local-fixture-only|未调用真实 AI 模型|模拟手机确认/, file.pathname);
    }
  }
});

test('normal development uses the production worker; test doubles stay under test/support', async () => {
  const start = await readFile(new URL('andbot-join/dev/start.mjs', root), 'utf8');
  assert.match(start, /wrangler\.toml/);
  assert.doesNotMatch(start, /wrangler\.local|local-worker/);
  const fixtures = await readFile(new URL('andbot-join/test/support/local-worker.js', root), 'utf8');
  assert.doesNotMatch(fixtures, /controls\.js|HTMLRewriter/);
  for (const path of ['andbot-join/wrangler.toml', 'relink-onepager/chat-site/wrangler.toml', 'scripts/cloudflare/targets.json']) {
    assert.doesNotMatch(await readFile(new URL(path, root), 'utf8'), /local-worker|wrangler\.local|test\/support/);
  }
});
