// neu.rip serves site/ with the comments and spaces taken out of the pages' scripts and styles (build.mjs, wrangler.toml
// [build], 11-28, the user: "两个都做"): smaller pages, the same code. site/ stays the source the local stacks serve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, minifyPage } from '../../relink-onepager/neurips-site/build.mjs';

const SITE = new URL('../../relink-onepager/neurips-site/', import.meta.url);
const blocks = (html) => [...html.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)];
const outside = (html) => html.replace(/<(script|style)>[\s\S]*?<\/\1>/g, '<$1></$1>');

test('the built pages are the source pages with only their inline scripts and styles made smaller', async () => {
  const out = await mkdtemp(join(tmpdir(), 'neurip-build-'));
  try {
    await build(out);
    for (const name of ['index.html', 'context.html']) {
      const src = readFileSync(new URL(`site/${name}`, SITE), 'utf8'), made = await readFile(join(out, name), 'utf8');
      assert.equal(outside(made), outside(src), `${name}: everything outside <script> and <style> is as written`);
      assert.equal(blocks(made).length, blocks(src).length);
      for (const [, kind, code] of blocks(made)) if (kind === 'script') new Function(code);
      assert.ok(made.length < src.length * 0.85, `${name}: ${made.length} of ${src.length}`);
    }
    const page = await readFile(join(out, 'index.html'), 'utf8');
    assert.doesNotMatch(page, /\(11-\d\d, the user/, 'the comments are gone');
    assert.match(page, /window\.NR_BOOT/);
    assert.match(page, /的 LoRA。/, 'Chinese text stays as it is, not escaped');
    assert.ok((await readFile(join(out, 'context.css'), 'utf8')).length < readFileSync(new URL('site/context.css', SITE)).length);
    assert.deepEqual(await readFile(join(out, 'icons/feishu.png')), readFileSync(new URL('site/icons/feishu.png', SITE)), 'other files are copied as they are');
    assert.equal(await readFile(join(out, '_headers'), 'utf8'), readFileSync(new URL('site/_headers', SITE), 'utf8'));
    const ver = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: SITE, encoding: 'utf8' }).trim();
    const ui = await readFile(join(out, 'ui.js'), 'utf8');
    assert.doesNotMatch(ui, /__UI_VER__/);
    assert.ok(ui.includes(JSON.stringify(ver)), 'the collector carries the short HEAD version');
    assert.match(ui, /from"\/ui-map\.js"/, 'the collector imports the copied registration map');
    assert.equal(await readFile(join(out, 'ui-map.js'), 'utf8'), readFileSync(new URL('site/ui-map.js', SITE), 'utf8'));
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('scripts with a src or a type, and other tags, are left alone; a script that does not parse stops the build', async () => {
  const html = '<head><script src="/a.js"></script><script type="application/json">{ "a" : 1 }</script></head><body><p>  x  </p><script>\n  // note\n  var a = 1 ;\n</script></body>';
  assert.equal(await minifyPage(html), '<head><script src="/a.js"></script><script type="application/json">{ "a" : 1 }</script></head><body><p>  x  </p><script>var a=1;</script></body>');
  await assert.rejects(minifyPage('<script>var = ;</script>'));
});

test('the deployed config serves the build; the local stacks and the connector-walk site keep serving site/', () => {
  const toml = readFileSync(new URL('wrangler.toml', SITE), 'utf8');
  assert.match(toml, /\[build\]\ncommand = "cd \\"\$\(git rev-parse --show-toplevel\)\\" && node relink-onepager\/neurips-site\/build\.mjs"\nwatch_dir = "site"/);
  assert.match(toml, /\[assets\]\ndirectory = "\.\/\.build\/site"/);
  assert.match(readFileSync(new URL('wrangler.test.toml', SITE), 'utf8'), /\[assets\]\ndirectory = "\.\/site"/);
  for (const f of ['live.toml', 'live.remote.toml', 'site.local.toml']) {
    assert.match(readFileSync(new URL(`../../scripts/neurip-local/${f}`, import.meta.url), 'utf8'), /directory = "\.\.\/\.\.\/relink-onepager\/neurips-site\/site"/, f);
  }
});
