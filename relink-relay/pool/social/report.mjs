import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const DB = "instagent-neurips-private-rnd";
const ACCOUNT = "9703892dd87aa43afd6c5ee96cf21c44";
const PLATFORMS = ["homepage", "github", "bluesky", "huggingface", "linkedin", "x"];
const TIERS = ["A", "B", "C", "D", "portal"];
const PERSON = /^(?:p\d{1,24}|a[a-f\d]{1,24})$/;
const RUN = /^[a-z\d][a-z\d_-]{0,63}$/i;
const RECENT_MS = 90 * 86400e3;
const key = (person, platform) => `${person}:${platform}`;
const groups = (rows, f) => {
  const map = new Map();
  for (const row of rows) {
    const k = f(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(row);
  }
  return map;
};

function quantiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => {
    if (!sorted.length) return null;
    const position = (sorted.length - 1) * p, low = Math.floor(position), high = Math.ceil(position);
    return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
  };
  return { people: sorted.length, p10: at(0.1), median: at(0.5), p90: at(0.9) };
}

function distributions(values) {
  return { all: quantiles(values), positive: quantiles(values.filter((value) => value > 0)) };
}

function latest(rows, field) {
  let max = -Infinity;
  for (const row of rows) {
    const time = Date.parse(row[field]);
    if (Number.isFinite(time)) max = Math.max(max, time);
  }
  return Number.isFinite(max) ? new Date(max).toISOString() : null;
}

export function summarize(roster, { texts = [], images = [], statuses = [], fetched_at }, run, asOf) {
  // Each run has its own rows, even when a source or image was captured again.
  texts = texts.filter((row) => row.run_id === run);
  images = images.filter((row) => row.run_id === run);
  statuses = statuses.filter((row) => row.run_id === run);
  const now = Date.parse(asOf ?? fetched_at ?? latest([...texts, ...images, ...statuses], "fetched_at") ?? latest(statuses, "at") ?? new Date().toISOString());
  const recent = (row) => {
    const posted = Date.parse(row.posted_at);
    return (row.kind === "post" || row.kind === "activity") && posted >= now - RECENT_MS && posted <= now;
  };
  if (!Number.isFinite(now)) throw new Error("Invalid --as-of date");
  const allowed = new Set(roster.map(({ person_id }) => person_id));
  const matches = (row) => allowed.has(row.person_id) && PLATFORMS.includes(row.platform);
  const textBy = groups(texts.filter(matches), (r) => key(r.person_id, r.platform));
  const imageBy = groups(images.filter(matches), (r) => key(r.person_id, r.platform));
  const statusBy = new Map(statuses.filter(matches).map((r) => [key(r.person_id, r.platform), r]));
  const recentIds = new Set(texts.filter((r) => matches(r) && recent(r) && Number(r.chars) > 0).map((r) => r.person_id));
  const failures = {};
  const people = roster.map((person) => {
    const { person_id } = person;
    const tier = person.group === "portal" ? "portal" : person.tier;
    let total = 0;
    const platforms = {};
    for (const platform of PLATFORMS) {
      const k = key(person_id, platform), rows = textBy.get(k) || [], imageCount = imageBy.get(k)?.length || 0;
      const status = statusBy.get(k), chars = Number(status?.chars ?? rows.reduce((n, r) => n + Number(r.chars || 0), 0));
      const latest = status?.latest_at || rows.map((r) => r.posted_at).filter(Boolean).sort().at(-1) || "";
      const reason = status?.reason || "";
      total += chars;
      if (reason && status?.state !== "skipped") {
        failures[reason] ??= { total: 0, by_platform: {} };
        failures[reason].total++;
        failures[reason].by_platform[platform] = (failures[reason].by_platform[platform] || 0) + 1;
      }
      // The status URL comes from a verified link. Captured rows also cover older fixtures without statuses.
      const verified = status && "url" in status ? !!status.url : rows.length > 0 || imageCount > 0;
      platforms[platform] = { verified, captured: chars > 0 || imageCount > 0 || status?.state === "ok", state: status?.state || "", chars, latest_at: latest, reason, images: imageCount };
    }
    return { ...person, tier, recent: recentIds.has(person_id), total, platforms };
  });
  const withRecent = people.filter((p) => p.recent).map((p) => p.person_id);
  const withoutRecent = people.filter((p) => !p.recent).map((p) => p.person_id);
  return { people, withRecent, withoutRecent, summary: {
    run_id: run, as_of: new Date(now).toISOString(), people: people.length, people_with_recent_text: withRecent.length,
    overall: distributions(people.map((p) => p.total)),
    by_tier: Object.fromEntries(TIERS.map((tier) => [tier, distributions(people.filter((p) => p.tier === tier).map((p) => p.total))])),
    by_platform: Object.fromEntries(PLATFORMS.map((platform) => {
      const verified = people.map((p) => p.platforms[platform]).filter((p) => p.verified);
      return [platform, distributions(verified.map((p) => p.chars))];
    })),
    failures,
  } };
}

function csv(rows) {
  return rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n") + "\n";
}

export function writeReport(out, { people, withRecent, withoutRecent, summary }) {
  mkdirSync(out, { recursive: true });
  const cols = ["captured", "state", "chars", "latest_at", "reason", "images"];
  const rows = [["person_id", "tier", "group", "has_recent_text", "chars", ...PLATFORMS.flatMap((p) => cols.map((c) => `${p}_${c}`))]];
  for (const p of people) rows.push([p.person_id, p.tier, p.group, p.recent ? 1 : 0, p.total, ...PLATFORMS.flatMap((site) => cols.map((c) => c === "captured" ? Number(p.platforms[site][c]) : p.platforms[site][c]))]);
  writeFileSync(join(out, "people.csv"), csv(rows));
  writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  writeFileSync(join(out, "with-recent.txt"), withRecent.map((id) => `${id}\n`).join(""));
  writeFileSync(join(out, "without-recent.txt"), withoutRecent.map((id) => `${id}\n`).join(""));
}

export function remote(statements) {
  const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT };
  // WRANGLER=<path to wrangler.js or a binary>; otherwise the pinned major through npx, as setup.sh and qi_enrich.py do
  // (a global `wrangler` is not installed on every operator machine)
  const tool = process.env.WRANGLER || "";
  const [cmd, prefix] = tool.endsWith(".js") ? [process.execPath, [tool]] : tool ? [tool, []] : ["npx", ["-y", "wrangler@4"]];
  const stdout = execFileSync(cmd,
    [...prefix, "d1", "execute", DB, "--remote", "--json", "--command", statements.join(";\n") + ";"],
    { env, encoding: "utf8", maxBuffer: 20 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const results = JSON.parse(stdout);
  if (!Array.isArray(results) || results.length !== statements.length || results.some((r) => !r.success || !Array.isArray(r.results))) throw new Error("D1 read failed");
  return results.map((r) => r.results);
}

function loadRemote(roster, run) {
  const data = { texts: [], images: [], statuses: [] };
  for (let i = 0; i < Math.max(1, roster.length); i += 100) {
    const ids = roster.slice(i, i + 100).map(({ person_id }) => `'${person_id}'`).join(",");
    const where = `WHERE run_id='${run}' AND person_id IN (${ids})`;
    const queries = [
      `SELECT person_id, platform, kind, chars, posted_at, run_id FROM person_social_text ${where}`,
      `SELECT person_id, platform, run_id FROM person_social_image ${where}`,
      `SELECT person_id, platform, url, state, reason, chars, latest_at, run_id FROM person_social_status ${where}`,
    ];
    if (i === 0) queries.push(`SELECT COALESCE(MAX(fetched_at), (SELECT MAX(at) FROM person_social_status WHERE run_id='${run}')) AS fetched_at FROM (
      SELECT MAX(fetched_at) AS fetched_at FROM person_social_text WHERE run_id='${run}'
      UNION ALL SELECT MAX(fetched_at) FROM person_social_image WHERE run_id='${run}'
    )`);
    const [texts, images, statuses, runTimes] = remote(queries);
    if (runTimes) data.fetched_at = runTimes[0]?.fetched_at;
    data.texts.push(...texts);
    data.images.push(...images);
    data.statuses.push(...statuses);
  }
  return data;
}

const readJSON = (path) => JSON.parse(readFileSync(path, "utf8"));
function main(args) {
  const opts = {};
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i], value = args[i + 1];
    if (!["--run-id", "--as-of", "--fixture", "--roster", "--out"].includes(name) || !value || value.startsWith("--")) throw new Error("Usage: report.mjs --run-id <id> [--as-of <ISO>] [--fixture <json>] [--roster <json>] [--out <directory>]");
    opts[name] = value;
  }
  const fixture = opts["--fixture"] ? readJSON(opts["--fixture"]) : null;
  const run = opts["--run-id"] || fixture?.run_id;
  if (typeof run !== "string" || !RUN.test(run)) throw new Error("A valid --run-id is required");
  const roster = opts["--roster"] ? readJSON(opts["--roster"]) : fixture?.roster || readJSON(join(HERE, "first500.json"));
  if (!Array.isArray(roster) || roster.some((p) => typeof p.person_id !== "string" || !PERSON.test(p.person_id) || !TIERS.includes(p.tier)) || new Set(roster.map((p) => p.person_id)).size !== roster.length) throw new Error("Invalid roster");
  const asOf = opts["--as-of"] || fixture?.as_of;
  writeReport(opts["--out"] || join(HERE, "out"), summarize(roster, fixture || loadRemote(roster, run), run, asOf));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.code ? "Report failed while reading or writing data" : e.message); process.exitCode = 1; }
}
