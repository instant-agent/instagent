#!/usr/bin/env node
// Public tables from search.neu.rip's database into the public context library (11-29, docs/INVITEE-CONTEXT.md §4.4, §5).
// neurip-search-rd holds a few tables of public page data that the library lacks: the NeurIPS side events from Luma, the
// hosts and featured guests those pages show, which of them are certainly authors or job seekers, and public follower
// counts. Each is copied whole, as it is there: written to <table>__new first, then swapped in one statement, so a reader
// of instagent-neurips-public-context sees the old table or the new one, never half. --command only (a --file import
// pauses the database the live Workers read); one statement at a time. No contact data: e-mail and phone columns are
// refused.
//
//   node relink-relay/pool/pubctx_from_search.mjs [--dry] [table ...]     default: every table below
export const TABLES = ["side_event", "side_event_person", "event_person_link", "social"];
const PRIVATE_COLUMN = /^(email|emails|phone|e164|contact)$/i;
// who is on the job portal is theirs to tell (job_seeking is owner-only, §4.1): the links to a portal entry or its CV stay
// in search's database; the library keeps only the links to an author, which the programme already makes public
const STRIP = { event_person_link: { columns: ["cv_id", "jobseeker_id"], keep: (r) => !!String(r.author_id || "").trim() } };

import { sqlLit } from "./invitee_build.mjs";

// D1 takes a statement of at most 100 KB; names and bios with emoji or CJK run to three or four bytes a character
export function insertBatches(table, rows, cols, maxChars = Number(process.env.D1_STATEMENT_CHARS) || 30000) {
  const out = [], head = `INSERT INTO ${table} (${cols.join(", ")}) VALUES `;
  let cur = [];
  for (const r of rows) {
    const v = `(${cols.map((c) => sqlLit(r[c])).join(", ")})`;
    if (cur.length && head.length + cur.join(", ").length + v.length > maxChars) { out.push(head + cur.join(", ")); cur = []; }
    cur.push(v);
  }
  if (cur.length) out.push(head + cur.join(", "));
  return out;
}
// the statements that copy one table: its schema under the staging name, the rows, the swap
export function copyPlan(table, createSql, rows) {
  if (!TABLES.includes(table)) throw new Error(`not a table this copies: ${table}`);
  const m = String(createSql).match(/^CREATE TABLE\s+"?(\w+)"?\s*\(([\s\S]*)\)\s*$/i);
  if (!m || m[1] !== table) throw new Error(`unexpected schema for ${table}`);
  const strip = STRIP[table] || { columns: [], keep: () => true };
  const defs = m[2].split(",").map((c) => c.trim()).filter((d) => !strip.columns.includes(d.split(/\s+/)[0].replace(/"/g, "")));
  const cols = defs.map((c) => c.split(/\s+/)[0].replace(/"/g, "")).filter((c) => c && !/^(PRIMARY|UNIQUE|CHECK|FOREIGN)$/i.test(c));
  const bad = cols.filter((c) => PRIVATE_COLUMN.test(c));
  if (bad.length) throw new Error(`${table} has contact columns: ${bad.join(", ")}`);
  const stage = `${table}__new`;
  return [
    `DROP TABLE IF EXISTS ${stage}`,
    `CREATE TABLE ${stage} (${defs.join(", ")})`,
    ...insertBatches(stage, rows.filter(strip.keep), cols),
    `DROP TABLE IF EXISTS ${table}; ALTER TABLE ${stage} RENAME TO ${table}`,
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
    catch (e) { throw new Error(`${db}: ${String(e.stdout || "").match(/"text":\s*"([^"]+)"/)?.[1] || String(e.stderr || "").split("\n").find((l) => /error/i.test(l)) || "failed"} (statement of ${sql.length} chars)`); }
    return JSON.parse(out.slice(out.indexOf("[")))[0]?.results || [];
  };
  const dry = argv.includes("--dry"), wanted = argv.filter((a) => !a.startsWith("--"));
  for (const table of wanted.length ? wanted : TABLES) {
    const [{ sql } = {}] = d1("neurip-search-rd", `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ${sqlLit(table)}`);
    const rows = d1("neurip-search-rd", `SELECT * FROM ${table}`);
    const plan = copyPlan(table, sql, rows);
    console.log(`${table}: ${rows.length} rows, ${plan.length} statements${dry ? " (dry run)" : ""}`);
    if (dry) continue;
    for (const s of plan) d1("instagent-neurips-public-context", s);
    console.log(`${table}: in the library`, JSON.stringify(d1("instagent-neurips-public-context", `SELECT COUNT(*) n FROM ${table}`)[0]));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.message || e).slice(0, 500)); process.exit(1); });
