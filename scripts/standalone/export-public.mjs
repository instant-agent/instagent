import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const [sha, destination, ...extra] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(sha || '') || !destination || extra.length) {
  throw new Error('Usage: node scripts/standalone/export-public.mjs FULL_MAIN_SHA NEW_OUTPUT_DIRECTORY');
}
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_ATTR_NOSYSTEM: '1' });
const git = (cwd, args, input) => execFileSync('git', args, { cwd, env, input, maxBuffer: 256 * 1024 * 1024 });
const source = realpathSync(git(process.cwd(), ['rev-parse', '--show-toplevel']).toString().trimEnd());
const output = join(realpathSync(dirname(resolve(destination))), basename(resolve(destination)));
const fromSource = relative(source, output);
if (!fromSource || (fromSource !== '..' && !fromSource.startsWith(`..${sep}`))) {
  throw new Error('Export must be outside the source checkout');
}
const sourceGit = (...args) => git(source, args);
if (sourceGit('symbolic-ref', 'HEAD').toString().trim() !== 'refs/heads/main' ||
    sourceGit('rev-parse', 'HEAD').toString().trim() !== sha ||
    sourceGit('status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none').length) {
  throw new Error('Export requires a clean checkout of the exact main SHA');
}
const manifest = [];
const files = [];
const hash = (data) => createHash('sha256').update(data).digest('hex');
const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
for (const row of decode.decode(sourceGit('ls-tree', '-rz', '--full-tree', sha)).split('\0').slice(0, -1)) {
  const match = /^(100644|100755) blob ([0-9a-f]{40})\t([^\x00]+)$/u.exec(row);
  if (!match) throw new Error('Export only supports regular Git blobs');
  const [, mode, object, path] = match;
  const parts = path.split('/');
  if (/[\\\x00-\x1f\x7f]/u.test(path) || parts.some((part) =>
    !part || part === '.' || part === '..' || /^(?:\.git|\.artifacts)(?:[ .]*)$/i.test(part) ||
    (/^\.env(?:\.|$)/i.test(part) && part !== '.env.example'))) throw new Error('Unsupported tracked path');
  const blob = sourceGit('cat-file', 'blob', object);
  if (blob.subarray(0, 64).toString().startsWith('version https://git-lfs.github.com/spec/v1')) {
    throw new Error('Git LFS pointers are not supported');
  }
  if (parts.at(-1) === '.gitattributes' && /\bexport-(?:ignore|subst)\b/.test(blob.toString())) {
    throw new Error('Git archive attributes must not alter the exported tree');
  }
  files.push({ mode, object, path, blob });
  manifest.push({ path, mode, size: blob.length, sha256: hash(blob) });
}
mkdirSync(output);
const repository = join(output, 'source');
mkdirSync(repository);
git(repository, ['init', '-q', '--template=', '--object-format=sha1', '--initial-branch=main']);
let index = '';
for (const { mode, object, path, blob } of files) {
  const target = join(repository, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, blob, { flag: 'wx', mode: Number.parseInt(mode.slice(-3), 8) });
  if (git(repository, ['hash-object', '-w', '--stdin'], blob).toString().trim() !== object) {
    throw new Error('Exported object did not match source');
  }
  index += `${mode} ${object}\t${path}\0`;
}
git(repository, ['update-index', '-z', '--index-info'], index);
const tree = git(repository, ['write-tree']).toString().trim();
if (tree !== sourceGit('rev-parse', `${sha}^{tree}`).toString().trim()) throw new Error('Exported tree did not match source');
Object.assign(env, {
  GIT_AUTHOR_NAME: 'Intercontext Source Export', GIT_AUTHOR_EMAIL: 'export@example.invalid',
  GIT_COMMITTER_NAME: 'Intercontext Source Export', GIT_COMMITTER_EMAIL: 'export@example.invalid',
  GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z',
});
const root = git(repository, ['commit-tree', tree, '-m', 'Intercontext standalone source']).toString().trim();
git(repository, ['update-ref', 'refs/heads/main', root]);
if (git(repository, ['rev-list', '--all', '--parents']).toString().trim() !== root) throw new Error('Export is not a single root commit');
const archive = git(repository, ['archive', '--format=tar', '--prefix=intercontext/', root]);
writeFileSync(join(output, 'source.tar'), archive);
writeFileSync(join(output, 'manifest.json'), JSON.stringify({ version: 1, source: sha, tree, root, archiveSha256: hash(archive), files: manifest }, null, 2) + '\n');
