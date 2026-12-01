// The reader's health (11-05, the user: "你也没有给我预警，这块写一个你能拉的预警呗"): LinkedIn had read nothing since
// 11-04 23:00 UTC (the cloud's login cookie got a redirect loop) and nobody was told. This checks, and says so:
//
//   1. LinkedIn is read on this Mac only (11-06): its pages waiting in the queue longer than LI_WAIT_MIN (20) minutes,
//      or handed over by the cloud and not read, is an alarm (backfill.mjs is not running, or Tabbit is closed). The
//      old probe through the cloud desk (it opens LinkedIn there) only with --probe
//   2. the misses log: per site, how many of the last WINDOW_H (3) hours' items failed in the cloud; FAIL_N (3) or more is
//      an alarm (test personas left out)
//   3. the reader's cron: no run for CRON_MIN (30) minutes is an alarm
//   4. sites the reader paused (a verification page): listed
//   5. this Mac's backfill (backfill.mjs): what it wrote, and what it could not read three times
//
//   node reader-health.mjs            the report; exit 1 when something is wrong
//   node reader-health.mjs --notify   also a macOS notification for an alarm, and a line in LOG
//   node reader-health.mjs --json     the report as JSON (for a session to pull)
//   node reader-health.mjs --probe    also the cloud desk read of PROBE_LI (opens LinkedIn in the cloud: only to check it)
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const HOME = process.env.HOME, CFG = HOME + "/.config/relink/";
const READER_KEY = readFileSync(CFG + "join_reader_key", "utf8").trim();
const JOIN = process.env.JOIN_API || "https://lab.and.bot/join/api";
const PROBE_LI = process.env.PROBE_LI || "https://www.linkedin.com/in/williamhgates/";
const LI_WAIT_MIN = Number(process.env.LI_WAIT_MIN || 20), WINDOW_H = Number(process.env.WINDOW_H || 3), FAIL_N = Number(process.env.FAIL_N || 3), CRON_MIN = Number(process.env.CRON_MIN || 30);
const LOG = process.env.HEALTH_LOG || HOME + "/Desktop/aie shanghai/reader-health.log";
const args = new Set(process.argv.slice(2));
const api = async (path, body) => {
  const r = await fetch(JOIN + path, { method: body ? "POST" : "GET", headers: { "x-reader-key": READER_KEY, "content-type": "application/json" }, ...body ? { body: JSON.stringify(body) } : {} });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { error: `${r.status} ${t.slice(0, 120)}` }; }
};
const alarms = [], notes = [];

// 3, 4: the reader's own status
const st = await api("/reader/status");
if (st.error) alarms.push(`reader status unreachable: ${st.error}`);
else {
  const last = st.lastCron?.at ? Date.parse(st.lastCron.at) : 0, mins = Math.round((Date.now() - last) / 60000);
  if (!last || mins > CRON_MIN) alarms.push(`the reader's cron has not run for ${last ? mins + " min" : "ever"}`);
  for (const [site, until] of Object.entries(st.paused || {})) if (Date.parse(until) > Date.now()) notes.push(`${site} paused until ${until.slice(11, 16)} UTC (a verification page)`);
  notes.push(`read today: ${Object.entries(st.today || {}).map(([k, v]) => `${k} ${v}`).join(", ") || "nothing"}; queued ${st.queued || 0}`);
  // the Mac's share: LinkedIn waiting, and what the cloud handed over
  const li = (st.waiting || {}).linkedin;
  if ((st.cloudSites || []).includes("linkedin")) alarms.push("the cloud reads LinkedIn again (cloudSites): READER_LOCAL_SITES is set without it");
  if (li && li.oldestMin > LI_WAIT_MIN) alarms.push(`LinkedIn: ${li.n} pages waiting for this Mac, the oldest ${li.oldestMin} min (backfill.mjs not running, or Tabbit closed?)`);
  else notes.push(`LinkedIn waiting for this Mac: ${li ? li.n + `, oldest ${li.oldestMin} min` : "none"}; handed over by the cloud: ${st.local || 0}`);
}

// 2: failures per site in the window
const ms = await api("/misses?status=open");
const since = Date.now() - WINDOW_H * 3600e3, bySite = {};
const FAILED = new Set(["reader_tried", "login_wall", "reader_stuck", "error", "thin", "refused"]);
for (const m of ms.misses || []) {
  if (Date.parse(m.at) < since || !FAILED.has(m.code) || /\(SIM\)|（SIM）/.test(m.name || "")) continue;
  let host = ""; try { host = new URL(m.item).hostname.replace(/^www\./, ""); } catch (e) { continue; }
  const site = /linkedin\.com$/.test(host) ? "linkedin" : /(^|\.)(x|twitter)\.com$/.test(host) ? "x" : /xiaohongshu\.com|xhslink/.test(host) ? "xiaohongshu" : "other sites";
  (bySite[site] ||= []).push(m.code);
}
for (const [site, codes] of Object.entries(bySite)) {
  const line = `${site}: ${codes.length} failed in the last ${WINDOW_H} h (${[...new Set(codes)].join(", ")})`;
  if (site !== "other sites" && codes.length >= FAIL_N) alarms.push(line); else notes.push(line);
}

// 1: one real LinkedIn read per line that holds a LinkedIn login
if (args.has("--probe") && !st.error) {
  const lines = Object.entries(st.lines || {}).filter(([, l]) => (l.loginSites || []).includes("linkedin")).map(([k]) => k);
  for (const line of lines.length ? lines : ["a"]) {
    const r = await api("/reader/desk", { url: PROBE_LI, line });
    const preview = String(r.preview || "");
    if (r.error) alarms.push(`LinkedIn probe (line ${line}): ${r.error}`);
    else if (/too many redirects|ERR_TOO_MANY_REDIRECTS/i.test(preview)) alarms.push(`LinkedIn probe (line ${line}): redirect loop: the login cookie (li_at) is no longer valid; refresh READER_COOKIES${line === "a" ? "" : "_" + line.toUpperCase()}`);
    else if (r.challenge) alarms.push(`LinkedIn probe (line ${line}): login or verification page`);
    else if (Number(r.chars || 0) < 800) alarms.push(`LinkedIn probe (line ${line}): only ${r.chars || 0} characters came back`);
    else notes.push(`LinkedIn probe (line ${line}): ok, ${r.chars} characters`);
  }
}

// 5: this Mac's backfill
const bf = CFG + "backfill-state.json";
if (existsSync(bf)) {
  const s = JSON.parse(readFileSync(bf, "utf8")), day = new Date().toISOString().slice(0, 10);
  const today = Object.values(s.done || {}).filter((x) => String(x.at).startsWith(day)).length, stuck = Object.entries(s.tries || {}).filter(([u, n]) => n >= 3 && !s.done[u]).map(([u]) => u);
  notes.push(`this Mac's backfill: ${today} written today${stuck.length ? `; gave up on ${stuck.length}: ${stuck.slice(0, 4).join(", ")}` : ""}`);
}

const report = { at: new Date().toISOString(), ok: !alarms.length, alarms, notes };
if (args.has("--json")) console.log(JSON.stringify(report, null, 1));
else {
  console.log(alarms.length ? `READER ALARM (${alarms.length})` : "reader ok");
  for (const a of alarms) console.log("  ! " + a);
  for (const n of notes) console.log("  - " + n);
}
if (args.has("--notify")) {
  try { appendFileSync(LOG, `${report.at} ${alarms.length ? "ALARM " + alarms.join(" | ") : "ok"}\n`); } catch (e) { /* the folder may be missing */ }
  if (alarms.length) spawnSync("osascript", ["-e", `display notification ${JSON.stringify(alarms.join("；").slice(0, 220))} with title "and.bot 读取预警" sound name "Basso"`]);
}
process.exit(alarms.length ? 1 : 0);
