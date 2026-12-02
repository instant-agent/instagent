// Local backfill (11-05, the user: "他那边读不了的数据，就拿到我本机上来读"): what the cloud reader could not read is read
// again in the Tabbit on this Mac (already signed in), with the very same page functions (../extract.js), and written
// where it belongs: into the built bot (relay POST /admin/sources/<handle>, which re-digests it and updates its
// directory entry), or into the draft when no bot is built yet (the misses log's resolve, which adds the text there).
//
// The queue first (11-06, the user: "一分钟请求一次…Linking 的就直接接过来读，直接接到本地…其他网站老的方案可以的就继续跑，
// 有错误的话接过来"): LinkedIn is never opened in the cloud any more (reader-lines.js localSites), its pages wait in the
// reader's queue, and so does any page the cloud tried twice (defer). This takes them (POST /reader/next {local, sites}),
// reads them here and hands the text back (POST /reader/done), as the cloud would: the draft gets it before its bot is
// built, a built bot gets it as a late source. Not read here: back to the queue (/reader/release); three times, or a
// login page here, and it comes back as not read (giveUp: the misses log). Run every minute (install-schedule.sh).
//
// Then what the misses log still holds: open misses (GET /join/api/misses) that are a person's own profile on a login site (sites.js
// profileOf: LinkedIn /in/, X, 小红书, …) the cloud failed on (reader_tried, login_wall, reader_stuck, thin), never a
// test persona's. Anything else (their own website, a paper) only from a list a person checked: --list file.json, an
// array of {handle, url, label?} (or {draft, url} for someone without a bot yet).
//
//   node backfill.mjs              read up to MAX (8) pages, GAP_MS (20 s) apart, and write them in
//   node backfill.mjs --dry        read, print what would be written, write nothing
//   node backfill.mjs --list f.json
//   node backfill.mjs --list f.json --replace    the bot's source at that address is replaced (a better read)
//
// One tab in a Tabbit task of its own, closed at the end. A login or verification page is never worked around: the item
// is left as it is and counted, and three tries in a row stop that URL. State: ~/.config/relink/backfill-state.json.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { EXTRACT } from "../extract.js";
import { SITES, profileOf } from "../sites.js";

const HOME = process.env.HOME, CFG = HOME + "/.config/relink/";
const key = (f) => readFileSync(CFG + f, "utf8").trim();
const READER_KEY = key("join_reader_key"), CLAIM_KEY = key("join_claim_key"), OPS_KEY = key("ops_key");
const JOIN = process.env.JOIN_API || "https://lab.and.bot/join/api", RELAY = process.env.RELAY || "https://relay.and.bot";
const TABBIT = HOME + "/.local/bin/tabbit-cli", TASK = "and.bot backfill";
const STATE = CFG + "backfill-state.json";
const MAX = Number(process.env.MAX || 8), GAP = Number(process.env.GAP_MS || 20000);
// LinkedIn here is the person's own signed-in account: a few pages a run, and an hourly and a daily number
const LI_RUN = Number(process.env.LI_RUN || 3), LI_HOUR = Number(process.env.LI_HOUR || 40), LI_DAY = Number(process.env.LI_DAY || 150);
const OWN_SITES = String(process.env.LOCAL_SITES || "linkedin").split(",").filter(Boolean);
const DRY = process.argv.includes("--dry");
const LIST = (() => { const i = process.argv.indexOf("--list"); return i > 0 ? process.argv[i + 1] : ""; })();
const CODES = new Set(["reader_tried", "login_wall", "reader_stuck", "thin"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { done: {}, tries: {} };
state.count ||= {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 1), { mode: 0o600 });

// a LinkedIn profile without its share parameters: one address per person, so the bot never holds it twice
export function cleanUrl(u) {
  try {
    const x = new URL(u);
    if (/(^|\.)linkedin\.com$/.test(x.hostname)) { const m = x.pathname.match(/^\/in\/([^/]+)/); if (m) return `https://www.linkedin.com/in/${decodeURIComponent(m[1])}/`; }
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|share|s$|xsec_source)/.test(k)) x.searchParams.delete(k);
    return x.toString();
  } catch (e) { return u; }
}
const siteOf = (u) => { try { const h = new URL(u).hostname; return Object.keys(SITES).find((k) => SITES[k].hosts.some((s) => h === s || h.endsWith("." + s))) || ""; } catch (e) { return ""; } };

// any page: its description and its main text
const PLAIN = `(() => { const d = (document.querySelector('meta[name="description"],meta[property="og:description"]') || {}).content || ""; const m = document.querySelector("main, article, [role=main]") || document.body; return { title: document.title, text: [d, m.innerText].filter(Boolean).join("\\n\\n") }; })()`;
const WALL = `(() => !!document.querySelector('input[name="session_key"], form[action*="/login"], form[action*="checkpoint"], #captcha-internal') || /\\/(authwall|checkpoint|login|uas\\/login)/.test(location.pathname))()`;

function tabbit(rid, js) {
  const r = spawnSync(TABBIT, ["nodejs", "--task", TASK, "--request-id", rid, "--timeout-ms", "150000"], { input: js, encoding: "utf8", timeout: 170000 });
  const line = String(r.stdout || "").split("\n").filter((l) => l.startsWith("{")).pop();
  if (!line) throw new Error("tabbit: " + String(r.stderr || r.stdout || "no answer").slice(0, 200));
  const o = JSON.parse(line);
  if (o.status !== "succeeded") throw new Error("tabbit: " + JSON.stringify(o.result?.error || o.status).slice(0, 160));
  if (!o.result || !("value" in o.result)) throw new Error("tabbit: answer too long to come back inline");
  return o.result.value;
}
async function read(url, n, page = false) {
  const site = siteOf(url), fn = EXTRACT[site] ? `(${EXTRACT[site]})()` : PLAIN;
  const js = `await page.goto(${JSON.stringify(url)}, { waitUntil: "domcontentloaded", timeout: 30000 });
await page.waitForTimeout(2500);
// a page that fills in late (LinkedIn): until its main text is there, or 20 s
await page.waitForFunction(() => ((document.querySelector("main") || document.body).innerText || "").length > 1200, null, { timeout: 20000 }).catch(() => {});
if (await page.evaluate(${JSON.stringify(WALL)})) return { challenge: true, at: page.url() };
const r = await page.evaluate(${JSON.stringify(fn)});
${site === "linkedin" && !page && /linkedin\.com\/in\//.test(url) ? `await page.goto(${JSON.stringify(url.replace(/\/?$/, "/") + "details/experience/")}, { waitUntil: "domcontentloaded", timeout: 30000 });
await page.waitForTimeout(3500);
for (let k = 0; k < 2; k++) {
  if (await page.evaluate(${JSON.stringify(WALL)})) break;
  const ex = await page.evaluate(${JSON.stringify(fn)});
  // the experience page sometimes comes back as the bare frame (11-05, Roy's first read): wait and read it once more
  if (ex && /(^|\\n)(Experience|经历)\\n/.test(ex.text) && ex.text.length > 400) { r.text += "\\n\\n## 经历（详细）\\n\\n" + ex.text; break; }
  await page.waitForTimeout(5000);
}` : ""}
// the text stays in the task (globalThis) and comes back in pieces: a long answer would not come back inline
globalThis.__bf = String(r.text || "").slice(0, 24000);
return { title: String(r.title || ""), len: globalThis.__bf.length, at: page.url() };`;
  const head = tabbit(`bf-${Date.now().toString(36)}-${n}`, js);
  if (!head || head.challenge) return head;
  let text = "";
  for (let i = 0; i < head.len; i += 6000) text += tabbit(`bf-${Date.now().toString(36)}-${n}-${i}`, `return globalThis.__bf.slice(${i}, ${i + 6000});`);
  return { ...head, text };
}
// LinkedIn's Activity is mostly other people's posts they reposted or liked (11-05: Roy's held an Uber MCP post by
// someone else): it is cut, up to the next section of the person's own; the side columns go too
const LI_OWN = /^(Experience|Education|Licenses & certifications|Projects|Skills|Languages|Honors & awards|Publications|Volunteering|Recommendations|Courses|Organizations|Interests|经历|工作经历|教育经历|技能|项目|语言|荣誉奖项|出版作品|志愿者经历|推荐信)$/;
export function liClean(text) {
  const out = [];
  let skip = false;
  for (const line of String(text).split("\n")) {
    const t = line.trim();
    if (/^(Activity|动态)$/.test(t)) { skip = true; continue; }
    // the site's footer (About, Accessibility, …, the language list), up to the next part the reader added (## …)
    if (/^(Accessibility|无障碍)$/.test(t)) { if (/^(About|关于)$/.test(String(out[out.length - 1] || "").trim())) out.pop(); skip = true; continue; }
    if (/^## /.test(t)) skip = false;
    if (/^(People also viewed|More profiles for you|People you may know|You might like|Explore premium profiles|其他人还看了|你可能认识的人)$/.test(t)) { skip = true; continue; }
    if (LI_OWN.test(t)) skip = false;
    if (!skip) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
// a page is used only when it is really there: long enough, and for LinkedIn the profile itself (its name in the title)
function usable(r, url, page = false) {
  if (!r) return "nothing came back";
  if (r.challenge) return "login or verification page";
  const t = String(r.text || "").replace(/\s+/g, " ");
  if (t.length < 300) return `only ${t.length} characters`;
  if (/too many redirects|ERR_TOO_MANY_REDIRECTS|This page isn.t working|页面无法正常运作/i.test(t)) return "an error page";
  if (siteOf(url) === "linkedin" && !page && !/\| LinkedIn/.test(r.title)) return "not the profile page";
  if (siteOf(url) === "linkedin" && !page && !/(^|\n)(Experience|经历)\n/.test(r.text)) return "the profile came without its experience";
  return "";
}
const label = (url, r) => {
  const site = siteOf(url), name = String(r.title || "").replace(/\s*[|·_-]\s*(LinkedIn|X|小红书|微博|知乎)[^|·_-]*$/i, "").trim().slice(0, 80);
  if (site) return `${site === "linkedin" ? "LinkedIn" : SITES[site].name || site} · ${name || url}`;
  if (/(^|\.)(dl\.acm\.org|arxiv\.org|openreview\.net|doi\.org)$/.test(new URL(url).hostname)) return `论文 · ${name || url}`;
  return `个人网站 · ${name || new URL(url).hostname}`;
};

const api = async (url, opt = {}) => { const r = await fetch(url, opt); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { error: r.status + " " + t.slice(0, 120) }; } };
async function handleOf(contact) {
  if (!contact) return "";
  const d = await api(`${JOIN}/im/draft?contact=${encodeURIComponent(contact)}`, { headers: { "x-claim-key": CLAIM_KEY } });
  return d?.build?.state === "done" ? d.build.handle : "";
}

async function jobs() {
  if (LIST) return JSON.parse(readFileSync(LIST, "utf8")).map((x) => ({ ...x, url: cleanUrl(x.url), from: "list" }));
  const m = await api(`${JOIN}/misses?status=open`, { headers: { "x-reader-key": READER_KEY } });
  const out = [];
  for (const x of m.misses || []) {
    if (!CODES.has(x.code) || / \(SIM\)|（SIM）|\(SIM\)/.test(x.name || "") || !profileOf(x.item)) continue;
    const site = siteOf(x.item);
    if (!site || (site === "linkedin" && !/linkedin\.com\/in\//.test(x.item))) continue;
    out.push({ miss: x.id, draft: x.draft, contact: x.contact, name: x.name, url: cleanUrl(x.item), from: "miss" });
  }
  return out;
}

// on a schedule it never opens the browser itself: no Tabbit running, no run
if (spawnSync("pgrep", ["-f", "/Applications/Tabbit.app/Contents/MacOS/Tabbit"]).status !== 0) { log("Tabbit is not open: nothing read"); process.exit(0); }
const day = new Date().toISOString().slice(0, 10), hour = new Date().toISOString().slice(0, 13);
const liLeft = () => Math.min(LI_DAY - (state.count[`li:${day}`] || 0), LI_HOUR - (state.count[`li:${hour}`] || 0));
const liCount = () => { for (const k of [`li:${day}`, `li:${hour}`]) state.count[k] = (state.count[k] || 0) + 1; for (const k of Object.keys(state.count)) if (!k.includes(day)) delete state.count[k]; };
// one page read here, LinkedIn read again (once) when the experience did not come with it
async function readOk(url, tag, page) {
  let r, why;
  try {
    for (let k = 0; k < 2; k++) {
      r = await read(url, `${tag}${k}`, page);
      if (siteOf(url) === "linkedin") liCount();
      if (r && !r.challenge && siteOf(url) === "linkedin") r.text = liClean(r.text);
      why = usable(r, url, page);
      if (!why || /login|verification/.test(why) || siteOf(url) !== "linkedin" || page) break;
      await sleep(8000);
    }
  } catch (e) { why = String(e.message || e).slice(0, 160); }
  return { r, why };
}
let n = 0, wrote = 0, wall = false;
const joinPost = (path, body) => api(`${JOIN}${path}`, { method: "POST", headers: { "x-reader-key": READER_KEY, "content-type": "application/json" }, body: JSON.stringify(body) });

// 1. the queue: LinkedIn, and what the cloud handed over
let liRun = 0;
// (--list reads only the list)
for (let k = 0; k < MAX && !wall && !LIST && !process.argv.includes("--no-queue"); k++) {
  const sites = liRun < LI_RUN && liLeft() > 0 ? OWN_SITES : OWN_SITES.filter((s) => s !== "linkedin");
  const got = await joinPost("/reader/next", { local: true, sites });
  const job = got?.job;
  if (!job) { if (got?.error) log("queue:", JSON.stringify(got).slice(0, 160)); break; }
  // a LinkedIn page when this run or hour has had its share: back for the next run
  if (job.site === "linkedin" && (liRun >= LI_RUN || liLeft() <= 0)) { await joinPost("/reader/release", job); break; }
  if (n++) await sleep(GAP);
  if (job.site === "linkedin") liRun++;
  const key = `q:${job.draft}:${job.iid}:${job.version || 1}`, url = job.site === "linkedin" && !job.page ? cleanUrl(job.url) : job.url;
  const { r, why } = await readOk(url, `q${n}`, !!job.page || (job.site === "linkedin" && !/linkedin\.com\/in\//.test(url)));
  if (why) {
    state.tries[key] = (state.tries[key] || 0) + 1; save();
    wall = /login|verification/.test(why);
    log(`not read (${state.tries[key]}):`, url, "-", why);
    if (DRY || (state.tries[key] < 3 && !wall)) await joinPost("/reader/release", job);
    else { const res = await joinPost("/reader/done", { draft: job.draft, iid: job.iid, version: job.version || 1, giveUp: wall ? "resting" : "tried" }); log("given up:", JSON.stringify(res).slice(0, 120)); }
    continue;
  }
  log(`read ${r.text.length} chars: ${job.site} ${url} -> draft ${job.draft}`);
  if (DRY) { await joinPost("/reader/release", job); if (process.env.SHOW) log(r.text.slice(0, Number(process.env.SHOW) || 600).replace(/\n+/g, " / ")); continue; }
  const res = await joinPost("/reader/done", { draft: job.draft, iid: job.iid, version: job.version || 1, text: job.site ? r.text : r.text.slice(0, 8000), title: r.title, local: true });
  if (res?.error) { log("hand back failed:", JSON.stringify(res).slice(0, 200)); state.tries[key] = (state.tries[key] || 0) + 1; }
  else { state.done[key] = { at: new Date().toISOString(), url, chars: r.text.length, ...res?.stale ? { stale: true } : {} }; wrote++; log("handed back:", JSON.stringify(res).slice(0, 120)); }
  save();
}

// 2. the misses log (and --list): what was given up before, written into the bot or the draft
const all = wall ? [] : (await jobs()).filter((j) => !state.done[j.url] && (state.tries[j.url] || 0) < 3);
if (all.length) log(`${all.length} in the misses log to read${DRY ? " (dry run)" : ""}`);
for (const j of all.slice(0, Math.max(0, (LIST ? MAX : 2) - (n ? 1 : 0)))) {
  if (siteOf(j.url) === "linkedin" && liLeft() <= 0) break;
  if (n++) await sleep(GAP);
  const { r, why } = await readOk(j.url, `m${n}`, false);
  if (why) { state.tries[j.url] = (state.tries[j.url] || 0) + 1; save(); log("not read:", j.url, "-", why); if (/login|verification/.test(why)) { wall = true; break; } continue; }
  // a profile whole; any other page (a site, a database) its first 8000 characters: what it is, not every row
  const h = j.handle || (await handleOf(j.contact)), src = { label: label(j.url, r), url: j.url, text: siteOf(j.url) ? r.text : r.text.slice(0, 8000) };
  log(`read ${r.text.length} chars: ${src.label} -> ${h ? "@" + h : j.draft ? "draft " + j.draft : "?"}`);
  if (DRY) { if (process.env.SHOW) log(r.text.slice(0, Number(process.env.SHOW) || 600).replace(/\n+/g, " / ")); continue; }
  let res;
  if (h) {
    // --replace: the bot's source with that address (or label) is replaced, not added again
    res = process.argv.includes("--replace")
      ? await api(`${RELAY}/admin/sources/${h}/replace`, { method: "POST", headers: { "x-relay-key": OPS_KEY, "content-type": "application/json" }, body: JSON.stringify({ source: src }) })
      : await api(`${RELAY}/admin/sources/${h}`, { method: "POST", headers: { "x-relay-key": OPS_KEY, "content-type": "application/json" }, body: JSON.stringify({ sources: [src] }) });
    if (j.miss && !res?.error) await api(`${JOIN}/misses/${j.miss}/resolve`, { method: "POST", headers: { "x-reader-key": READER_KEY, "content-type": "application/json" }, body: JSON.stringify({ note: `本机 Tabbit 补读，已加到 @${h}` }) });
  } else if (j.miss) {
    res = await api(`${JOIN}/misses/${j.miss}/resolve`, { method: "POST", headers: { "x-reader-key": READER_KEY, "content-type": "application/json" }, body: JSON.stringify({ text: `${src.label}\n${j.url}\n\n${r.text}`, note: "本机 Tabbit 补读，加到草稿" }) });
  } else { log("no bot and no draft for", j.url); continue; }
  if (res?.error) { log("write failed:", JSON.stringify(res).slice(0, 200)); state.tries[j.url] = (state.tries[j.url] || 0) + 1; }
  else { state.done[j.url] = { at: new Date().toISOString(), to: h || j.draft, chars: r.text.length }; wrote++; log("written:", JSON.stringify(res).slice(0, 120)); }
  save();
}
// the tab is closed only when one was opened (every minute with nothing to read opens nothing)
if (n) spawnSync(TABBIT, ["finish", "--task", TASK, "--discard"], { encoding: "utf8" });
if (n || wall) log(`done: ${wrote} written${wall ? "; a login or verification page here: Tabbit's own LinkedIn needs a look" : ""}`);
