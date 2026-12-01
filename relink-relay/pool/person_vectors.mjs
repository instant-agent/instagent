#!/usr/bin/env node
// Step 3 of docs/PERSON-MASTER.md: one vector per person and side in Vectorize (people-persons-staging), so a people search
// can recall from the index instead of unpacking the whole directory in memory (the cause of 11-29 #267). The vectors
// are the directory's own (dir:full v8 = the digest summary, l8 = the "Life:" line; qwen3-embedding-0.6b), unpacked as
// the relay does (dir-store.js) — nothing is embedded again, so recall ranks people by exactly what it reads today.
// ids: personVecId(handle, side) = h:<40 hex of sha256(handle)>:<side> (network/find-pvec.js); namespace: the side;
// metadata: {handle}. Keyed by handle, every directory row with a vector (11-30: the person master holds a prebuilt bot
// only once its person confirms, so a pid key would leave most of the directory out). The master is not read.
//
//   node relink-relay/pool/person_vectors.mjs backfill --env staging [--dry]
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { vecOf, lifeVecOf } from "../live/dir-store.js";
import { readCurrentDirectorySnapshot } from "../live/dir-snapshot.js";
import { personVecId } from "../live/network/find-pvec.js";

export const PERSON_VEC = { staging: "people-persons-staging", prod: "people-persons" };

// one record per side a directory row has a vector for; the handle exactly as the directory has it (find matches on it)
export async function personVectors(dir) {
  const out = [], without = [];
  for (const e of dir) {
    const h = String(e?.handle || "");
    if (!h) continue;
    const w = vecOf(e), l = lifeVecOf(e);
    if (!w?.length && !l?.length) { without.push(h); continue; }
    if (w?.length) out.push({ id: await personVecId(h, "work"), namespace: "work", values: Array.from(w), metadata: { handle: h } });
    if (l?.length) out.push({ id: await personVecId(h, "life"), namespace: "life", values: Array.from(l), metadata: { handle: h } });
  }
  return { records: out, without };
}

async function main(argv) {
  const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "../..");
  const { positionals, values: { env, dry } } = parseArgs({
    args: argv, allowPositionals: true, options: { env: { type: "string", default: "staging" }, dry: { type: "boolean" } },
  });
  if (positionals.length !== 1 || positionals[0] !== "backfill") throw new Error("usage: person_vectors.mjs backfill [--env staging|prod] [--dry]");
  if (!Object.hasOwn(PERSON_VEC, env)) throw new Error("--env staging|prod");
  const account = JSON.parse(readFileSync(path.join(repo, "scripts/cloudflare/targets.json"), "utf8")).accountId;
  const wrangler = process.env.WRANGLER || path.join(repo, "bio/worker/node_modules/wrangler/bin/wrangler.js");
  const exec = (args) => execFileSync("node", [wrangler, ...args], { cwd: "/tmp", env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account }, maxBuffer: 512 << 20, stdio: ["ignore", "pipe", "pipe"] }).toString();
  // wrangler 4 reads local KV unless told --remote; wrangler 3 (bio's default) has no such flag and always reads remote
  // the version from the package beside the bin (bin/wrangler.js → package.json); unknown counts as 4
  const major = (() => { try { return +JSON.parse(readFileSync(path.join(path.dirname(wrangler), "../package.json"), "utf8")).version.split(".")[0] || 4; } catch { return 4; } })();
  const run = (args) => exec(args[0] === "kv" && major < 4 ? args.filter((a) => a !== "--remote") : args);
  const toml = readFileSync(path.join(repo, `relink-relay/live/${env === "prod" ? "wrangler.toml" : "wrangler.staging.toml"}`), "utf8");
  const ns = /binding = "RL"\s*\nid = "([0-9a-f]+)"/.exec(toml)?.[1];
  if (!ns) throw new Error("RL namespace id not found");
  const kv = {
    get(key) {
      try {
        const value = JSON.parse(run(["kv", "key", "get", key, "--namespace-id", ns, "--remote"]));
        if (value === null) throw new Error(`invalid JSON null for ${key}`);
        // Older exports also wrapped the single-key directory in people or rows.
        if (key === "dir:full" && !Array.isArray(value)) return value.people ?? value.rows ?? value;
        return value;
      } catch (err) {
        // Wrangler's remote key get reports a missing key as an HTTP error. Only this key's 404 is a KV miss.
        if (String(err.stderr).includes(`/values/${encodeURIComponent(key)} - 404:`)) return null;
        throw err;
      }
    },
  };
  const dir = await readCurrentDirectorySnapshot(kv);
  if (dir === null) throw new Error("published directory is missing");
  const { records, without } = await personVectors(dir);
  console.log(`directory ${dir.length}, vectors ${records.length} (work ${records.filter((r) => r.namespace === "work").length}, life ${records.filter((r) => r.namespace === "life").length}), no vector ${without.length}`);
  if (dry) return;
  const tmp = path.join(here, "person_master", env, "vectors");
  mkdirSync(tmp, { recursive: true, mode: 0o700 });
  for (let i = 0; i < records.length; i += 1000) {
    const f = path.join(tmp, `v${i}.ndjson`);
    writeFileSync(f, records.slice(i, i + 1000).map((r) => JSON.stringify(r)).join("\n"), { mode: 0o600 });
    for (let t = 1; ; t++) { try { run(["vectorize", "upsert", PERSON_VEC[env], "--file", f]); break; } catch (e) { if (t >= 4) throw e; } }
    console.log(`${Math.min(i + 1000, records.length)}/${records.length}`);
  }
}

if (import.meta.main ?? (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(String(e.stderr || e.message || e).slice(-1500)); process.exit(1); });
