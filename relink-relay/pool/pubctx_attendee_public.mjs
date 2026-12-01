#!/usr/bin/env node
// The attendee table in the public context library again, without e-mail (11-29, the user chose "发布无邮箱副本，含求职").
// The Relay's programme tool finds people by organisation, lists who is looking for a job and looks up an attendee by
// name in public-context.attendee (public-context.js); that table left the library on 11-24 because it held e-mail, and
// those lookups have found no one since. Rebuilt from the job-portal list (neurip-search-rd.jobseeker: everyone on it is
// looking for a job) plus the few on the old attendee list who are not on it (private attendee), with the columns the
// tool reads and none that reach a person: no e-mail, no CV id. Every row says where it came from (src): "job-portal" or
// "attendee-list". Written through a staging table and swapped in one statement; --command only.
//
//   node relink-relay/pool/pubctx_attendee_public.mjs [--dry]
import { sqlLit } from "./invitee_build.mjs";
import { insertBatches } from "./pubctx_from_search.mjs";

export const COLUMNS = ["id", "name", "institution", "ror_id", "country", "location", "venues", "student", "track", "presenting", "posters", "job_seeking", "src"];
export const TABLE_SQL = `CREATE TABLE attendee__new (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, country TEXT,
  location TEXT, venues TEXT, student TEXT, track TEXT, presenting TEXT, posters TEXT, job_seeking INTEGER, src TEXT)`;
const CITIES = ["Sydney", "Atlanta", "Paris"];
const words = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// institution → ROR id: the exact string the library already linked (org_alias), else an organisation of that very name
export function rorOf(institution, aliasByRaw, orgByWords) {
  const inst = String(institution || "").trim();
  if (!inst) return null;
  return aliasByRaw.get(inst) || orgByWords.get(words(inst)) || null;
}

export function attendeeRows({ jobseekers = [], extras = [], aliases = [], orgs = [] }) {
  const aliasByRaw = new Map(aliases.map((a) => [String(a.raw), a.ror_id]));
  const orgByWords = new Map();
  for (const o of orgs) if (!orgByWords.has(words(o.name))) orgByWords.set(words(o.name), o.ror_id);
  for (const a of aliases) if (!orgByWords.has(words(a.raw))) orgByWords.set(words(a.raw), a.ror_id);
  const row = (id, x, src, jobSeeking) => {
    const loc = String(x.location ?? x.venue ?? x.venues ?? "").trim();
    const venues = CITIES.filter((c) => loc.includes(c)).join(",");
    return { id: `att:${id}`, name: String(x.name || "").trim() || null, institution: String(x.institution || "").trim() || null,
      ror_id: rorOf(x.institution, aliasByRaw, orgByWords), country: x.country || null, location: loc || null, venues: venues || null,
      student: x.student || null, track: x.track || null, presenting: String(x.presenting || "").trim() || null, posters: x.posters || null,
      job_seeking: jobSeeking ? 1 : 0, src };
  };
  const out = new Map();
  for (const j of jobseekers) if (/^[0-9a-f]{12}$/.test(String(j.id)) && j.name) out.set(String(j.id), row(String(j.id), j, "job-portal", true));
  for (const a of extras) {
    const id = String(a.id || "").replace(/^att:/, "");
    if (!/^[0-9a-f]{12}$/.test(id) || out.has(id) || !a.name) continue;
    out.set(id, row(id, a, "attendee-list", Number(a.job_seeking) === 1));
  }
  return [...out.values()];
}

export function swapPlan(rows) {
  return [
    "DROP TABLE IF EXISTS attendee__new",
    TABLE_SQL,
    ...insertBatches("attendee__new", rows, COLUMNS),
    "CREATE INDEX IF NOT EXISTS attendee_new_ror ON attendee__new (ror_id)",
    "DROP TABLE IF EXISTS attendee; ALTER TABLE attendee__new RENAME TO attendee",
  ];
}

async function main(argv) {
  const { readFileSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const path = await import("node:path");
  const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
  const account = JSON.parse(readFileSync(path.join(repo, "scripts/cloudflare/targets.json"), "utf8")).accountId;
  const wrangler = process.env.WRANGLER || path.join(repo, "bio/worker/node_modules/wrangler/bin/wrangler.js");
  const d1 = (db, sql) => {
    let out;
    try { out = execFileSync("node", [wrangler, "d1", "execute", db, "--remote", "--json", "--command", sql], { cwd: "/tmp", env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account }, maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "pipe"] }).toString(); }
    catch (e) { throw new Error(`${db}: ${String(e.stdout || "").match(/"text":\s*"([^"]+)"/)?.[1] || "failed"} (statement of ${sql.length} chars)`); }
    return JSON.parse(out.slice(out.indexOf("[")))[0]?.results || [];
  };
  const PUB = "instagent-neurips-public-context";
  const jobseekers = d1("neurip-search-rd", "SELECT id, name, institution, country, venue, student, presenting FROM jobseeker");
  // the few on the old attendee list who are not on the portal list: the private table until it was retired (11-29),
  // then its backup (ATTENDEE_BACKUP, default ~/intercontext-backups/neurips-retire-1129/private-attendee.json)
  let extras = [];
  try { extras = d1("instagent-neurips-private-rnd", "SELECT id, name, institution, country, location, venues, student, track, presenting, posters, job_seeking FROM attendee"); }
  catch {
    const { homedir } = await import("node:os");
    const file = process.env.ATTENDEE_BACKUP || path.join(homedir(), "intercontext-backups/neurips-retire-1129/private-attendee.json");
    try { const t = readFileSync(file, "utf8"); extras = JSON.parse(t.slice(t.indexOf("[")))[0]?.results || []; }
    catch { console.log("no old attendee list (table retired, no backup at ATTENDEE_BACKUP): the portal list alone"); }
  }
  const aliases = d1(PUB, "SELECT raw, ror_id FROM org_alias"), orgs = d1(PUB, "SELECT ror_id, name FROM org");
  const rows = attendeeRows({ jobseekers, extras, aliases, orgs });
  const plan = swapPlan(rows);
  const by = rows.reduce((m, r) => ((m[r.src] = (m[r.src] || 0) + 1), m), {});
  console.log(`attendee: ${rows.length} rows ${JSON.stringify(by)}, ${rows.filter((r) => r.ror_id).length} linked to an organisation, ${plan.length} statements${argv.includes("--dry") ? " (dry run)" : ""}`);
  if (argv.includes("--dry")) return;
  for (const s of plan) d1(PUB, s);
  console.log("in the library:", JSON.stringify(d1(PUB, "SELECT COUNT(*) n, SUM(job_seeking) seeking FROM attendee")[0]));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.message || e).slice(0, 400)); process.exit(1); });
