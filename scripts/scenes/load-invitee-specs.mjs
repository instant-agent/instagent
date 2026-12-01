// Invited people's own scenes into the site's PC database (11-30; worker.js inviteeScene): one row per invitee id
// (p<author id> | a<attendee id>, the file name) in table scene_spec, for one store at a time: "t" (browsers on the test
// relay; the default) or "p" (production, only with --prod). Each spec is checked against the scene manifest (template
// and prop ids, every word inside its quote) and stored already stripped to what the page draws: name, institution,
// role, template, palette, ground, seed, the words' text, props. No quotes, no sources, no tags, no asks.
// Usage: node scripts/scenes/load-invitee-specs.mjs [spec dir] [--prod] [--go]
//   default dir ~/Desktop/NeurIPS 2026/个人首页/first500/out; without --go it only checks the files and writes the SQL it
//   would run to the system temp folder; with --go it runs that SQL on the remote D1 with wrangler (bio/worker's).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), go = args.includes('--go'), store = args.includes('--prod') ? 'p' : 't';
const dir = args.find((a) => !a.startsWith('--')) || join(homedir(), 'Desktop/NeurIPS 2026/个人首页/first500/out');
const manifest = JSON.parse(readFileSync(join(ROOT, 'relink-onepager/neurips-site/site/scenes/manifest.json'), 'utf8'));
const TEMPLATES = new Set(manifest.templates.map((t) => t.id)), PROPS = new Set(manifest.props.map((p) => p.id));
// as the relay's cleanLook: the manifest's props max where above 6 (fiesta, press 7); fiesta takes 5 colours (sun, paper)
const PMAX = (t) => Math.max(6, manifest.templates.find((x) => x.id === t)?.props?.max || 0);
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function stripped(s, id) {
  if (!/^(?:p\d{1,9}|a[0-9a-f]{12})$/.test(id)) return { error: 'not an invitee id' };
  if (!TEMPLATES.has(s.template)) return { error: `template ${s.template}` };
  const props = s.props || [];
  if (props.length > PMAX(s.template) || !props.every((p) => PROPS.has(p))) return { error: `props ${props.join(',')}` };
  const palette = s.palette || [];
  if (!palette.length || palette.length > (s.template === 'fiesta' ? 5 : 3) || !palette.every((c) => HEX.test(c))) return { error: 'palette' };
  for (const w of s.words || []) if (!w?.text || !w?.quote || !w.quote.toLowerCase().includes(w.text.toLowerCase())) return { error: `unquoted word ${w?.text}` };
  if (!String(s.name || '').trim()) return { error: 'name' };
  const out = { name: String(s.name).trim().slice(0, 80), template: s.template, palette, seed: Number.isSafeInteger(s.seed) ? s.seed : 0,
    words: (s.words || []).slice(0, 6).map((w) => ({ text: String(w.text).slice(0, 60) })), props: props.slice(0, PMAX(s.template)),
    affiliation: { institution: String(s.affiliation?.institution || '').slice(0, 120), role: String(s.affiliation?.role || '').slice(0, 80) } };
  for (const k of ['bg', 'bg2']) if (HEX.test(String(s[k] || ''))) out[k] = s[k];
  if (s.tone === 'disc' || s.tone === 'wave') out.tone = s.tone;
  if (s.brand && HEX.test(String(s.brand.colour || ''))) out.brand = { colour: s.brand.colour, ...PROPS.has(s.brand.mascot) ? { mascot: s.brand.mascot } : {} };
  return { spec: out };
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const q = (x) => `'${String(x).replace(/'/g, "''")}'`, at = new Date().toISOString();
  const rows = [], bad = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const id = basename(f, '.json');
    let s; try { s = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { bad.push(`${id}: not JSON`); continue; }
    const r = stripped(s, id);
    if (r.error) bad.push(`${id}: ${r.error}`); else rows.push(`INSERT OR REPLACE INTO scene_spec (invitee_id, env, spec, at) VALUES (${q(id)}, ${q(store)}, ${q(JSON.stringify(r.spec))}, ${q(at)});`);
  }
  const sql = ["CREATE TABLE IF NOT EXISTS scene_spec (invitee_id TEXT NOT NULL, env TEXT NOT NULL CHECK (env IN ('t', 'p')), spec TEXT NOT NULL, at TEXT, PRIMARY KEY (invitee_id, env));", ...rows].join('\n');
  const file = join(tmpdir(), `scene-spec-${store}.sql`);
  writeFileSync(file, sql + '\n');
  console.log(`${rows.length} specs for store "${store}", ${bad.length} refused${bad.length ? `:\n  ${bad.join('\n  ')}` : ''}\nSQL: ${file}`);
  if (go) {
    execFileSync('npx', ['wrangler', 'd1', 'execute', 'instagent-neurips-public-context', '--remote', `--file=${file}`], { cwd: join(ROOT, 'bio/worker'), stdio: 'inherit' });
  } else console.log('dry run: nothing written (add --go to run it, --prod for the production store)');
}
