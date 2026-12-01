// What instagent-neurips-agent serves (wrangler.toml [build], 11-28): site/ copied to .build/site/ with the comments and
// spaces taken out of the pages' inline scripts and styles and out of the stylesheets (the user, on the blank wait before
// shaoxuan.neu.rip shows its card: "两个都做"). index.html carries its whole script inline, about 290 KB of which a third is
// comments and indentation; a phone downloads all of it before the page script runs and the card can be drawn.
// Nothing is renamed or rewritten: esbuild parses each script and prints it again without the whitespace and comments, so
// a script that does not parse stops the release here instead of reaching the site. site/ stays the source, read by the
// tests and by the local stacks (scripts/neurip-local), and is what to edit.
// Usage: node relink-onepager/neurips-site/build.mjs [out directory, .build/site by default]
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SRC = join(HERE, 'site');
// esbuild comes with wrangler, which every release installs under bio/worker
const { transform } = createRequire(join(HERE, '../../bio/worker/package.json'))('esbuild');

const js = async (code, where) => {
  const out = (await transform(code, { loader: 'js', minifyWhitespace: true, legalComments: 'none', charset: 'utf8' })).code.trim();
  if (/<\/script/i.test(out)) throw new Error(`${where}: the minified script contains "</script"`);
  return out;
};
const css = async (code, where) => {
  const out = (await transform(code, { loader: 'css', minifyWhitespace: true, legalComments: 'none', charset: 'utf8' })).code.trim();
  if (/<\/style/i.test(out)) throw new Error(`${where}: the minified style contains "</style"`);
  return out;
};

function uiVersion() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: HERE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'dev';
  } catch { return 'dev'; }
}

// a page's own inline <script> and <style> blocks (no attributes: no src, no type), each printed again in place
export async function minifyPage(html, name = 'page') {
  const parts = [];
  let at = 0, n = 0;
  for (const m of html.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)) {
    parts.push(html.slice(at, m.index));
    const where = `${name} <${m[1]}> #${++n}`;
    parts.push(`<${m[1]}>${m[1] === 'script' ? await js(m[2], where) : await css(m[2], where)}</${m[1]}>`);
    at = m.index + m[0].length;
  }
  return parts.join('') + html.slice(at);
}
export const minifyCss = css;

export async function build(out = join(HERE, '.build/site')) {
  await rm(out, { recursive: true, force: true });
  await cp(SRC, out, { recursive: true });
  const ui = join(out, 'ui.js');
  await writeFile(ui, await js((await readFile(ui, 'utf8')).replace('__UI_VER__', uiVersion()), 'ui.js'));
  const sizes = [];
  for (const name of await readdir(out)) {
    const file = join(out, name);
    if (!/\.(html|css)$/.test(name)) continue;
    const text = await readFile(file, 'utf8');
    const made = name.endsWith('.html') ? await minifyPage(text, name) : await css(text, name);
    await writeFile(file, made);
    sizes.push(`${name} ${text.length} -> ${made.length}`);
  }
  return sizes;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const out = process.argv[2] ? resolve(process.argv[2]) : undefined;
  for (const line of await build(out)) console.log(`neurips-site build: ${line}`);
}
