// Put scene specs onto the TEST relay's profiles (11-30, personal scene pages; relay context/scene-page.js): one
// PUT /a/<handle>/look per spec file, with the staging ops key (~/.config/relink/ops_key_staging). Production is never
// written: the host is fixed to relink-relay-staging and there is no flag to change it.
// The relay checks every spec against the scene manifest (template and prop ids, words backed by their quote) and answers
// 400 with the field for one it refuses; a handle it has no profile for is 404 and nothing is made.
// Usage: node scripts/scenes/load-specs.mjs <spec dir or files…> [--go]
//   without --go it only reads and checks the files locally and prints what it would send.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

const TEST_RELAY = 'https://relink-relay-staging.luckily-app.workers.dev';
const args = process.argv.slice(2), go = args.includes('--go');
const paths = args.filter((a) => !a.startsWith('--'));
if (!paths.length) { console.error('usage: node scripts/scenes/load-specs.mjs <spec dir or files…> [--go]'); process.exit(2); }
const files = paths.flatMap((p) => statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'index.json').map((f) => join(p, f)) : [p]);

const key = go ? readFileSync(`${homedir()}/.config/relink/ops_key_staging`, 'utf8').trim() : '';
const code = process.env.TESTENV_CODE || '';
let sent = 0, refused = 0, missing = 0;
for (const f of files) {
  let spec;
  try { spec = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { console.log(`skip ${basename(f)}: not JSON`); continue; }
  const handle = String(spec.handle || basename(f, '.json')).toLowerCase();
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(handle)) { console.log(`skip ${basename(f)}: no handle`); continue; }
  if (!go) { console.log(`would PUT ${TEST_RELAY}/a/${handle}/look (${spec.template}, ${(spec.words || []).length} words, ${(spec.props || []).length} props)`); continue; }
  const r = await fetch(`${TEST_RELAY}/a/${handle}/look`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-relay-key': key, ...code ? { 'x-testenv': code } : {} }, body: JSON.stringify({ look: spec }) });
  const d = await r.json().catch(() => ({}));
  if (r.ok) sent++; else if (r.status === 404) missing++; else refused++;
  console.log(`${r.status} ${handle}${r.ok ? '' : ` ${JSON.stringify(d)}`}`);
  await new Promise((ok) => setTimeout(ok, 150));
}
if (go) console.log(`done: ${sent} written, ${refused} refused, ${missing} without a profile`);
