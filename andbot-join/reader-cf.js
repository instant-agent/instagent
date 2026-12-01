import { createLogger, logSpan, logEvent, serviceFetch } from "../relink-relay/live/observability.js";
const projectLog = createLogger("andbot-join", "andbot-join/reader-cf.js");
// The logged-in reader on Cloudflare (10-24). A headless browser from Browser Rendering, signed in with the cookies the
// operator stores as the READER_COOKIES secret: {"linkedin":[…], "instagram":[…], "x":[…], "xiaohongshu":[…]}, each a cookie list copied
// from a browser where that account is logged in. Every few minutes (cron) it takes a few pages from the queue, reads
// the person's own profile, and hands the text back to their draft. It never works around a verification page:
// on one it pauses that site for 12 hours and marks the item, and someone logs in again and refreshes the cookies.
import { within } from "./reader-timeout.js";
import puppeteer from "@cloudflare/puppeteer";
import { describeAll, picSection, picNote, picNoteEn, PER_DOC } from "./vision.js";
import { SITES, wallByUrl, feishuToken, FEISHU_HINT, FEISHU_READ, FEISHU_DENIED, READ_TRIES } from "./sites.js";
import { unreadable, withWorks } from "./quality.js";
import { EXTRACT } from "./extract.js";
import { readPage, walled, mergeWorks, primeStorage, FIT_JPEG } from "./read-page.js";
import { LINES, activeLines, lineSites, allSites, loginSites, lineCookies, lineStorage, backupSites } from "./reader-lines.js";
import { completeReaderJob } from "./reader-queue.js";
import { browserResponseReason } from "./social-http.js";
import { readSocialPage, stopsSocialRead } from "./social-reader.js";
export { mergeWorks };

// a run (every 5 minutes) reads with LANES pages open at once per line (11-04: line a and line b side by side, each
// with its own browser) for at most RUN_MS; a lane with nothing it may open yet looks again after IDLE_MS (11-02: was
// 5 pages one after another, 60 an hour)
const SOCIAL_CRAWL_SITES = new Set(["linkedin", "x"]);
const LANES = 4, RUN_MS = 4 * 60e3, IDLE_MS = 5000, PAUSE_MS = 12 * 3600e3;
// how long a site rests after a wall, a verification or a rate limit (12-01, Qi: "x 的限流逻辑也改下"): 12 hours unless
// READER_PAUSE_HOURS (0.25-24) says otherwise; an operator can end a rest early with POST /join/api/reader/unpause
export const pauseMs = (env) => {
  const h = Number(env?.READER_PAUSE_HOURS);
  return Number.isFinite(h) && h >= 0.25 && h <= 24 ? Math.round(h * 3600e3) : PAUSE_MS;
};
// the sites read on the cloud desktop (11-01): a normal Chromium with a screen in a Container (worker.js Desk,
// desk/server.mjs) instead of the headless browser, because there TikTok's page never asks for its works list; every
// other site's second try goes there too (11-02, runReader)
export const DESK_SITES = ["tiktok"];
// the lines (11-04, reader-lines.js): each set of reader accounts has its own browser, desk instance and pace
// a Feishu doc and the docs in its wiki space: at most this many per draft, a short pause between pages
const FEISHU_CAP = 15, FEISHU_GAP = 3000, FEISHU_OUTER = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const close = async (resource) => { try { await resource?.close(); } catch {} };
const launchBrowser = (env, protocolTimeout) => within(45000, puppeteer.launch(env.BROWSER, { protocolTimeout }), "launch", close);

// a check of the browser itself: launch, open a blank page, close (no cookies, no site)
export async function browserDiag(env) {
  const t0 = Date.now(), steps = [];
  let b = null;
  try {
    b = await launchBrowser(env, 30000); steps.push(["launch", Date.now() - t0]);
    const pg = await within(20000, b.newPage(), "newPage", close); steps.push(["page", Date.now() - t0]);
    await within(20000, pg.goto("about:blank"), "goto"); steps.push(["goto", Date.now() - t0]);
    await b.close(); b = null; steps.push(["close", Date.now() - t0]);
    return { ok: true, steps };
  } catch (e) { return { ok: false, steps, error: String(e && e.message || e).slice(0, 300), limits: await puppeteer.limits(env.BROWSER).catch((x) => String(x)) }; }
  finally { if (b) await close(b); }
}

// operator probe of one public Feishu doc (10-28 debugging): what the reader gets, and how the sidebar tree is built
export async function feishuProbe(env, url, find) {
  const b = await launchBrowser(env, 90000);
  try {
    const page = await b.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    const r = await within(150000, feishuPage(page, url), "read");
    const side = await page.evaluate((find) => {
      const box = document.querySelector(".bear-web-x-container");
      const all = [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && (e.textContent || "").trim() === find && !(box && box.contains(e)));
      const chain = (e) => { const out = []; for (let i = 0; e && i < 8; i++, e = e.parentElement) out.push(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + "." + String(e.className || "").split(/\s+/).slice(0, 3).join(".") + " " + [...e.attributes].filter((a) => !/^(class|style|id)$/.test(a.name)).map((a) => a.name + "=" + a.value.slice(0, 60)).join(" ")); return out; };
      const own = [...document.querySelectorAll("[data-block-id]")].map((el) => { const c = el.cloneNode(true); c.querySelectorAll("[data-block-id]").forEach((x) => x.remove()); return (c.innerText || c.textContent || "").trim(); }).filter(Boolean);
      return { hits: all.length, chains: all.slice(0, 2).map(chain), allBlocks: document.querySelectorAll("[data-block-id]").length, ownChars: own.join("\n").length, anchorsWiki: [...document.querySelectorAll('a[href*="/wiki/"]')].length };
    }, find || "").catch((e) => ({ error: String(e) }));
    return { blocks: r.blocks, chars: (r.text || "").length, tree: (r.tree || []).length, links: (r.links || []).map((l) => l.url).slice(0, 20), denied: !!r.denied, side };
  } finally { await b.close().catch(() => null); }
}

// operator-only (10-28, image-model eval): the images of one public Feishu doc as a visitor sees them, each an element
// screenshot with its context (doc title, caption, the text block before and after). Reads the rendered page only.
export async function feishuImages(env, url, max = 15, skip = 0) {
  const b = await launchBrowser(env, 90000);
  try {
    const page = await b.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => null);
    await page.waitForSelector("[data-block-id]", { timeout: 20000 }).catch(() => null);
    await sleep(2000);
    if (wallByUrl("feishu", page.url()) || await page.evaluate(FEISHU_DENIED).catch(() => false)) return { denied: true };
    const title = (await page.title()).replace(/\s*-\s*(飞书云文档|Feishu Docs|Lark Docs)\s*$/i, "");
    const tree = await page.evaluate(() => [...document.querySelectorAll("[data-node-uid*='wikiToken=']")].map((n) => {
      const m = (n.getAttribute("data-node-uid") || "").match(/wikiToken=([A-Za-z0-9]{10,40})/); const c = n.querySelector(".workspace-tree-view-node-content");
      return m ? { url: location.origin + "/wiki/" + m[1], text: ((c && c.textContent) || "").trim().slice(0, 120) } : null; }).filter(Boolean)).catch(() => []);
    const images = await pagePics(page, max, skip);
    return { title, tree, count: images.length, more: images.length >= max, images };
  } finally { await b.close().catch(() => null); }
}

// the pictures of the Feishu doc open in the page, from the top: an element screenshot of each image block with a
// loaded picture, and its caption and the text block before and after it
async function pagePics(page, max, skip = 0) {
  await page.evaluate(() => { const box = document.querySelector(".bear-web-x-container") || document.scrollingElement; box.scrollTop = 0; }).catch(() => null);
  await sleep(800);
  const done = new Set(), images = []; let seen = 0, last = -1, still = 0;
  for (let i = 0; i < 250 && images.length < max; i++) {
    // image blocks now on screen with a loaded picture, and the text around them
    const found = await page.evaluate(() => {
      const own = (el) => { if (!el) return ""; const c = el.cloneNode(true); c.querySelectorAll("[data-block-id]").forEach((x) => x.remove()); c.querySelectorAll("img").forEach((x) => x.remove()); const t = (c.textContent || "").replace(/\u200b/g, "").trim().slice(0, 300); return /^\d{1,3}%$/.test(t) ? "" : t; };
      const blocks = [...document.querySelectorAll("[data-block-id]")];
      const near = (i, d) => { for (let j = i + d; j >= 0 && j < blocks.length && Math.abs(j - i) < 8; j += d) { const t = own(blocks[j]); if (t) return t; } return ""; };
      const out = [];
      blocks.forEach((el, i) => {
        const img = el.querySelector("img"); if (!img || img.closest("[data-block-id]") !== el) return;
        const r = img.getBoundingClientRect();
        if (!img.complete || img.naturalWidth < 120 || r.width < 120 || r.height < 60 || r.bottom < 0 || r.top > innerHeight) return;
        out.push({ id: el.getAttribute("data-block-id"), w: img.naturalWidth, h: img.naturalHeight, caption: own(el), before: near(i, -1), after: near(i, 1) });
      });
      return out;
    }).catch(() => []);
    for (const f of found) {
      if (done.has(f.id) || images.length >= max) continue;
      done.add(f.id); seen++;
      if (seen <= skip) continue;
      const h = await page.$(`[data-block-id="${f.id}"] img`);
      const jpg = h ? await h.screenshot({ type: "jpeg", quality: 80, encoding: "base64" }).catch(() => null) : null;
      if (jpg) images.push({ ...f, jpg });
    }
    const top = await page.evaluate(() => { const box = document.querySelector(".bear-web-x-container") || document.scrollingElement; box.scrollTop += Math.floor(box.clientHeight * 0.7); return box.scrollTop; });
    await sleep(600);
    if (top === last) { if (++still >= 3) break; } else { still = 0; last = top; }
  }
  return images;
}

// pictures made to fit what the relay takes (11-05, the user: "好多人的介绍画面其实都没有头像"; a profile photo over 200 KB,
// or a homepage's PNG, was left out of the bot): one browser for the lot, each drawn on a blank page's canvas
// (read-page.js FIT_JPEG). jobs: [{b64, mime, side, bytes}] -> [{jpg, w, h} | null], in the same order; all null when
// there is no browser or it does not start, and the caller says why in its log
export async function shrinkPics(env, jobs) {
  const out = (jobs || []).map(() => null);
  if (!jobs || !jobs.length || !env.BROWSER) return out;
  let b;
  try {
    b = await launchBrowser(env, 60000);
    const page = await b.newPage();
    await page.setContent("<!doctype html><html><body></body></html>").catch(() => null);
    for (const [i, j] of jobs.entries()) out[i] = await within(30000, page.evaluate(FIT_JPEG, j), "shrink").catch((e) => { projectLog.error("shrinkPics", 144, e); return null; });
  } catch (e) { projectLog.error("shrinkPics", 145, e); }
  finally { if (b) await b.close().catch(() => null); }
  return out;
}

// operator-only (10-28, image-model eval): one viewport screenshot of a public page, as a visitor sees it
export async function pageShot(env, url) {
  const b = await launchBrowser(env, 60000);
  try {
    const page = await b.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => null);
    await sleep(3500);
    return { url: page.url(), title: await page.title(), jpg: await page.screenshot({ type: "jpeg", quality: 80, encoding: "base64" }) };
  } finally { await b.close().catch(() => null); }
}

// the shape of READER_COOKIES, never its values: is it JSON, which keys, how many cookies and their names
export function cookieShape(env) {
  const raw = String(env.READER_COOKIES || "");
  if (!raw) return { set: false };
  try {
    const all = JSON.parse(raw);
    if (Array.isArray(all)) return { set: true, json: true, type: "array", count: all.length, names: all.map((c) => c && c.name).filter(Boolean).slice(0, 30), domains: [...new Set(all.map((c) => c && c.domain).filter(Boolean))].slice(0, 10) };
    return { set: true, json: true, type: typeof all, keys: Object.keys(all || {}), perKey: Object.fromEntries(Object.entries(all || {}).map(([k, v]) => [k, Array.isArray(v) ? { count: v.length, names: v.map((c) => c && c.name).filter(Boolean), filled: v.filter((c) => c && c.value).map((c) => c.name) } : typeof v])) };
  } catch (e) { return { set: true, json: false, length: raw.length, lines: raw.split("\n").length, startsWith: raw.slice(0, 1) }; }
}
// every site some line reads (each line: its logged-in sites; line a also the visitor sites, reader-lines.js lineSites)
export function readerSites(env) { return fakeReader(env) ? Object.keys(SITES) : allSites(env); }
// the load test's reader (11-02, test environment only, READER_FAKE = "1" in wrangler.staging.toml): no browser, no
// desk and no cookies, so not one request reaches LinkedIn, X or any other site; a page "reads" in a few seconds (the
// desk's sites in 20-60) and now and then fails or asks for verification, like the real ones
export const fakeReader = (env) => env.READER_FAKE === "1";
export async function fakeRead(job, rnd = Math.random) {
  const desk = DESK_SITES.includes(job.site);
  await sleep(desk ? 20000 + rnd() * 40000 : 2000 + rnd() * 6000);
  const x = rnd();
  if (x < 0.02) return { challenge: true };
  if (x < 0.10) return { error: "load test: page did not open" };
  return { text: `（压测假页面）${job.site} · ${job.url}\n\n` + "这是压测用的假主页内容，不是真人资料。".repeat(20), title: `load test ${job.site}` };
}
// a site counts only when at least one of its cookies has a value (or, 即刻 on line b, its storage is there)
export function cookieSites(env, line = "a") { return loginSites(env, line); }
export function cookiesFor(env, site, line = "a") { return lineCookies(env, site, line); }

// what is read on each site, inside the page: extract.js (shared with the local reader), run by read-page.js (shared
// with the cloud desktop)

// what was read, as the draft takes it: their own recent works folded into the text (links of about 6 months, full
// text of the last 60 days, quality.js) and the site's name taken off the title
// the site's name after the person's ("Xuanwo (@xuanwo) / X"), and an unread count before it ("(14) "), are not theirs
const TITLE_RE = /\s*[|·_/-]\s*(LinkedIn|Instagram|X|小红书|微博|知乎|豆瓣|哔哩哔哩|bilibili|抖音|即刻|稀土掘金|掘金|少数派|雪球)[^|·_-]*$/i;
function shapeRead(first, site) {
  const r = withWorks(first, { site });
  return { text: String(r.text || ""), title: String(r.title || "").replace(/^\(\d+\+?\)\s*/, "").replace(TITLE_RE, "").slice(0, 120) };
}

async function readOne(page, job) {
  const first = await readPage(page, job);
  if (first.challenge || job.site === "xiaoyuzhou") return first;
  // the pictures go with the text (read-page.js pagePictures), for the draft to keep
  const r = { ...shapeRead(first, job.site), ...first.pics?.length ? { pics: first.pics } : {} };
  if (job.site === "linkedin" && !job.page) {
    try {
      const response = await page.goto(job.url + "details/experience/", { waitUntil: "networkidle2", timeout: 45000 });
      if (stopsSocialRead(browserResponseReason(response, job.site))) return { challenge: true };
      await sleep(2000);
      if (await walled(page, "linkedin")) return { challenge: true };
      const ex = await page.evaluate(EXTRACT.linkedin);
      if (ex.text) r.text += "\n\n## 经历（详细）\n\n" + ex.text;
    } catch { if (wallByUrl(job.site, page.url())) return { challenge: true }; }
  }
  return r;
}

async function withReaderPage(browser, env, site, line, read) {
  const page = await within(20000, browser.newPage(), "newPage", close);
  try {
    const jar = cookiesFor(env, site, line);
    if (jar.length) await page.setCookie(...jar);
    await primeStorage(page, lineStorage(env, site, line));
    return await read(page);
  } finally { await close(page); }
}

export function crawlReader(env, { openBrowser = launchBrowser, clock = Date.now, wait = sleep } = {}) {
  const roundStart = clock();
  const browsers = new Map(), unavailable = new Set();
  let turn = 0;
  return {
    async read(site, url, deadline) {
      if (env.READER_PAUSE === "1" || !env.BROWSER || fakeReader(env)) return null;
      // Crawl uses the production cloud logins. Join local routing applies to its draft queue.
      const lines = activeLines(env).filter((line) => loginSites(env, line).includes(site));
      if (!lines.length) return null;
      const queue = env.DRAFT.get(env.DRAFT.idFromName("_reader"));
      for (let i = 0; i < lines.length; i++) {
        const index = (turn + i) % lines.length, line = lines[index];
        if (unavailable.has(line) || !await queue.crawlReadReady(site, line, roundStart)) continue;
        if (clock() >= deadline) return null;
        if (!browsers.has(line)) {
          try {
            const browser = await openBrowser(env, 90000);
            if (!browser) throw new Error("browser unavailable");
            browsers.set(line, browser);
          } catch (error) {
            unavailable.add(line);
            logEvent("crawl.browser_start_failed", { provider: site, variant: line, code: error?.name === "TimeoutError" ? "timeout" : "launch_error" }, "warn");
            return null;
          }
        }
        const read = await withReaderPage(browsers.get(line), env, site, line, async (page) => {
          if (clock() >= deadline) return null;
          const budget = await queue.reserveCrawlRead(site, line, roundStart);
          if (!budget.ok) return null;
          turn = index + 1;
          return readSocialPage(page, site, url, {
            now: clock(),
            reserveActivity: site === "linkedin" && (async () => {
              if (budget.next >= deadline) return false;
              await wait(Math.max(0, budget.next - clock()));
              return clock() < deadline && (await queue.reserveCrawlRead(site, line, roundStart)).ok;
            }),
          });
        }).catch((error) => {
          logEvent("crawl.browser_page_failed", { provider: site, variant: line, code: error?.name === "TimeoutError" ? "timeout" : "page_error" }, "warn");
          return null;
        });
        if (read) {
          if (stopsSocialRead(read.reason)) await queue.pause(site, pauseMs(env), activeLines(env));
          return read;
        }
      }
      return null;
    },
    close: () => Promise.all([...browsers.values()].map(close)),
  };
}
// the cloud desktop (11-01): one Container that stays awake about 5 minutes after its last read. wake() starts it and
// waits for its server; a read sends the address, the site and that site's cookies, and gets back what readPage
// returned there ({text, title, works}, {challenge: true} or {error})
// one instance per line (11-04): "reader" for line a as before, "reader-b" for line b (wrangler.toml max_instances)
const deskOf = (env, line = "a") => env.DESK.getByName((LINES[line] || LINES.a).desk);
async function deskRead(desk, env, url, site, line = "a", page = false) {
  const storage = lineStorage(env, site, line);
  const res = await serviceFetch(desk, "http://desk/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, site, ...page ? { page: true } : {}, cookies: cookiesFor(env, site, line), ...storage.length ? { storage } : {} }) });
  const body = await res.text();
  let j = null; try { j = JSON.parse(body); } catch (e) { j = null; }
  if (!j || typeof j !== "object") return { error: `desk ${res.status}: ${body.replace(/\s+/g, " ").slice(0, 140)}` };
  return res.ok || j.error || j.challenge ? j : { error: `desk ${res.status}` };
}
async function readDesk(desk, env, job, line) {
  const first = await deskRead(desk, env, job.url, job.site, line, !!job.page);
  if (first.challenge || first.error || job.site === "xiaoyuzhou") return first;
  return { ...shapeRead(first, job.site), ...first.pics?.length ? { pics: first.pics } : {} };
}
// operator check right after a deploy (POST /join/api/reader/desk): one page through the cloud desktop, no draft
export async function deskDiag(env, url, site, line = "a") {
  if (!env.DESK) return { error: "no_desk" };
  if (!LINES[line]) return { error: "no_line" };
  const t0 = Date.now(), desk = deskOf(env, line);
  try { await within(120000, desk.wake(), "desk start"); } catch (e) { return { error: "desk start: " + String(e && e.message || e).slice(0, 200), ms: Date.now() - t0 }; }
  const wakeMs = Date.now() - t0;
  // {site: "pdf"} (11-02): a PDF turned into text there, for the PDFs too large for a Worker
  if (site === "pdf") {
    const res = await serviceFetch(desk, "http://desk/pdf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
    const j = await res.json().catch(() => ({ error: `desk ${res.status}` }));
    return { site, error: j.error || null, chars: String(j.text || "").length, pages: j.pages || 0, bytes: j.bytes || 0, cut: !!j.cut, preview: String(j.text || "").slice(0, 800), wakeMs, ms: Date.now() - t0 };
  }
  let first;
  try { first = await within(120000, deskRead(desk, env, url, site, line), "read"); } catch (e) { return { site, error: String(e && e.message || e).slice(0, 200), wakeMs, ms: Date.now() - t0 }; }
  if (first.challenge || first.error) return { site, challenge: !!first.challenge, error: first.error || null, wakeMs, ms: Date.now() - t0 };
  const works = Array.isArray(first.works) ? first.works.length : 0;
  const r = site === "xiaoyuzhou" ? first : shapeRead(first, site);
  return { site, chars: String(r.text || "").length, works, title: r.title || "", preview: String(r.text || "").slice(0, 800), wakeMs, ms: Date.now() - t0 };
}

// one Feishu doc page as a visitor sees it: {denied} when it is not public
async function feishuPage(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => null);
  await page.waitForSelector("[data-block-id]", { timeout: 20000 }).catch(() => null);
  await sleep(1500);
  if (wallByUrl("feishu", page.url()) || await page.evaluate(FEISHU_DENIED).catch(() => false)) return { denied: true };
  return page.evaluate(FEISHU_READ);
}
// the pictures of the doc now open, looked at by Haiku: at most PER_DOC, while the person's allowance and the time last
async function docPics(env, page, draft, title, until) {
  const none = { section: "", note: "", note_en: "" };
  if (Date.now() > until) return none;
  // slots taken atomically first, the unused ones given back (PR #5 by QiShaoXuan: parallel reads passed the limit)
  const left = await draft.picTake(PER_DOC).catch(() => 0);
  if (left <= 0) return none;
  let imgs = [];
  try { imgs = await within(Math.max(15000, until - Date.now()), pagePics(page, left), "pictures"); } catch (e) { imgs = []; }
  if (imgs.length > left) imgs = imgs.slice(0, left);
  if (imgs.length < left) await draft.picBack(left - imgs.length).catch(() => null);
  if (!imgs.length) return none;
  const pics = imgs.map((f) => ({ data: f.jpg, mime: "image/jpeg", ctx: { doc: title, caption: f.caption, before: f.before, after: f.after } }));
  const seen = await describeAll(env, pics);
  const section = picSection(pics, seen);
  return { section: section ? "\n\n" + section : "", note: picNote(seen), note_en: picNoteEn(seen) };
}
// the doc the person gave, then the other docs of the same wiki space (theirs), then one level of the links outside it
async function readFeishu(env, page, job) {
  const draft = env.DRAFT.get(env.DRAFT.idFromName(job.draft));
  const st = await draft.feishuState(job.iid), until = Date.now() + 8 * 60e3;
  if (st.tokens.includes(feishuToken(job.url))) return { dup: true };
  const r = await feishuPage(page, job.url);
  if (r.denied) return { error: FEISHU_HINT, code: "doc_private" };
  const mine = await docPics(env, page, draft, r.title, until);
  if (job.depth) return { text: r.text + mine.section, title: r.title };
  const own = new Set([...st.known, feishuToken(job.url)]), host = new URL(job.url).hostname;
  const space = new Set(r.tree.map((x) => feishuToken(x.url)));
  let budget = FEISHU_CAP - st.count, n = 0;
  for (const t of r.tree) {
    const tok = feishuToken(t.url);
    if (!tok || own.has(tok)) continue;
    if (budget <= 0) { await draft.addReadDoc({ parentIid: job.iid, parentVersion: job.version || 1, url: t.url, title: t.text, via: job.url, capped: true }); continue; }
    own.add(tok); budget--;
    await sleep(FEISHU_GAP);
    let d;
    try { d = await within(120000, feishuPage(page, t.url), "doc"); } catch (e) { d = { error: String(e && e.message || e).slice(0, 120) }; }
    // a frame lost while the page moved on (it happens after a long picture pass): one more try
    if (d.error && /detached|Target closed|Execution context/i.test(d.error)) { await sleep(FEISHU_GAP); try { d = await within(120000, feishuPage(page, t.url), "doc"); } catch (e) { d = { error: String(e && e.message || e).slice(0, 120) }; } }
    if (d.text) { const p = await docPics(env, page, draft, d.title || t.text, until); d.text += p.section; }
    await draft.addReadDoc({ parentIid: job.iid, parentVersion: job.version || 1, url: t.url, title: d.title || t.text, text: d.text || "", via: job.url, denied: !!d.denied, error: d.error });
    n++;
  }
  // links in the body that leave the space: a Feishu doc elsewhere, or another site; read once, kept only if it is theirs
  const outer = [];
  for (const l of r.links) {
    const tok = feishuToken(l.url);
    if (tok && (space.has(tok) || own.has(tok))) continue;
    if (!tok && new URL(l.url).hostname === host) continue;
    if (outer.some((x) => x === l.url)) continue;
    outer.push(l.url);
    if (outer.length >= FEISHU_OUTER) break;
  }
  if (outer.length) await draft.addOuter(outer, job.url, { parentIid: job.iid, parentVersion: job.version || 1 });
  return { text: r.text + mine.section, title: r.title, note: `飞书文档${mine.note}；同一知识库里另外读了 ${n} 篇${outer.length ? `，正文里 ${outer.length} 个链接另外看` : ""}`,
    note_en: `Feishu doc${mine.note_en}; read ${n} more from the same wiki space${outer.length ? `, and ${outer.length} links in its text are looked at on their own` : ""}` };
}

export async function runReader(env, o = {}) {
  if (env.READER_PAUSE === "1") return { ran: false, paused: true };
  const q = env.DRAFT.get(env.DRAFT.idFromName("_reader"));
  const t0 = Date.now(), runMs = o.runMs ?? RUN_MS, idleMs = o.idleMs ?? IDLE_MS;
  const lines = o.lines || activeLines(env), all = [...new Set(lines.flatMap((l) => lineSites(env, l)))];
  const log = [];
  // what will not be read comes back now, with why (a resting site, tried twice), instead of waiting in the queue
  // (a given-up job leaves the queue only once the draft has its result: completeReaderJob)
  const giveUp = async () => {
    for (const j of await q.giveUp(all)) {
      const saved = await completeReaderJob(env, q, j, { giveUp: j.why });
      log.push({ site: j.site, ...(saved.notSaved ? { error: "result not saved: " + saved.error } : { gaveUp: j.why }) });
    }
  };
  await giveUp();
  // the lines side by side (11-04): each with its own accounts, headless browser, desk instance and lanes
  await Promise.all(lines.map((line) => runLine(env, q, line, { t0, runMs, idleMs, lanes: o.lanes ?? LANES, log, openBrowser: o.openBrowser ?? launchBrowser })));
  await giveUp();
  return { ran: true, lines, log };
}

async function runLine(env, q, line, { t0, runMs, idleMs, lanes, log, openBrowser }) {
  const sites = lineSites(env, line), backup = backupSites(env, line), tag = line === "a" ? {} : { line };
  if (!sites.length) return;
  let browser = null, launching = null, desk = null, waking = null, deskDown = false, stop = false;
  // one headless browser and one desk for the line's whole run, started by whichever lane needs it first; a line's
  // cookies stay in its own browser (a browser shares one cookie jar between its pages)
  const getBrowser = () => browser ? Promise.resolve(browser) : (launching ??= openBrowser(env, 90000).then((b) => (browser = b)).finally(() => { launching = null; }));
  const getDesk = () => desk ? Promise.resolve(desk) : (waking ??= (async () => { const d = deskOf(env, line); await within(120000, d.wake(), "desk start"); return (desk = d); })().finally(() => { waking = null; }));

  async function readJob(job) {
    return logSpan("reader.process", { job_id: job.job_id, attempt: job.tries || 1 }, () => readJobLogged(job), job.logContext, "andbot-join");
  }
  async function readJobLogged(job) {
    // two roads (11-02): a page not read the first time (an error or no text, never a wall) is tried the second
    // time on the other one, the desk for the headless browser's sites and the headless browser for the desk's
    const second = (job.tries || 1) >= 2 && job.site !== "feishu";
    const onDesk = !!env.DESK && !deskDown && job.site !== "feishu" && DESK_SITES.includes(job.site) !== second;
    if (fakeReader(env)) return settle(job, await fakeRead(job), false, second);
    let d = null, b = null;
    // a cloud desktop that does not start is not waited for again this run: the job goes back, and the desk's sites
    // are read in the headless browser for the rest of the run
    if (onDesk) {
      try { d = await getDesk(); }
      catch (e) { await q.unlease(job.draft, job.iid, job.version || 1); log.push({ site: job.site, ...tag, error: "desk: " + String(e && e.message || e).slice(0, 160) }); deskDown = true; return; }
    } else {
      // the browser not starting is not the page's fault: put the job back and end the line's run
      try { b = await getBrowser(); }
      catch (e) { await q.unlease(job.draft, job.iid, job.version || 1); log.push({ site: job.site, ...tag, error: "browser: " + String(e && e.message || e).slice(0, 160) }); stop = true; return; }
    }
    let r;
    try {
      if (onDesk) r = await within(120000, readDesk(d, env, job, line), "read");
      else r = await withReaderPage(b, env, job.site, line, (page) => job.site === "feishu"
        ? within(12 * 60e3, readFeishu(env, page, job), "read")
        : within(90000, readOne(page, job), "read"));
    } catch (e) { r = { error: String(e && e.message || e).slice(0, 160) }; }
    return settle(job, r, onDesk, second);
  }

  async function settle(job, r, onDesk, second) {
    logEvent("reader.result", { job_id: job.job_id, attempt: job.tries || 1, provider: onDesk ? "desk" : "browser", outcome: r.challenge ? "challenge" : r.error ? "failed" : r.text ? "read" : "empty", count: (r.text || "").length }, r.error ? "warn" : "info");
    const draft = env.DRAFT.get(env.DRAFT.idFromName(job.draft));
    // the result is written to the draft first and the job finished after (completeReaderJob): a write that fails keeps
    // the job queued, its lease runs out and it is read again, instead of the read being lost
    const complete = async (result) => {
      const saved = await completeReaderJob(env, q, job, result);
      if (saved.notSaved) log.push({ site: job.site, ...tag, error: "result not saved: " + saved.error });
      return !saved.notSaved;
    };
    // a Feishu doc is public or not: it is never paused or handed to the local reader
    if (job.site === "feishu") { if (await complete(r)) log.push({ site: job.site, ...tag, ok: !!r.text, dup: !!r.dup, error: r.error || null, chars: (r.text || "").length }); return; }
    if (r.challenge) await q.pause(job.site, fakeReader(env) ? 180e3 : pauseMs(env), SOCIAL_CRAWL_SITES.has(job.site) ? activeLines(env) : line);
    // the browser's own error page ("redirected you too many times") or next to nothing: the local reader tries it
    if (!r.challenge && !r.error && String(r.text || "").trim() && unreadable(r.text)) r = { error: "browser error page: " + String(r.text).replace(/\s+/g, " ").slice(0, 80) };
    // not read: once more in a later run (on the other road), then it comes back as not read
    if (r.challenge || r.error || !String(r.text || "").trim()) {
      // a wall rests the site and puts this page back too: read again when the site is back, twice at most
      // (11-06, the user: "其他网站老的方案可以的就继续跑，有错误的话接过来"): tried twice, it is handed to the Mac's
      // Tabbit (defer: local), which comes back with the text or with giveUp; LOCAL_WAIT without it, it comes back here
      if ((job.tries || 1) >= READ_TRIES) {
        const localReader = env.INTERCONTEXT_NETWORK === "off"
          ? String(env.READER_LOCAL_SITES || "").split(",").some(site => site.trim() === job.site)
          : env.READER_LOCAL_SITES !== "-";
        if (localReader) {
          await q.defer(job.draft, job.iid, job.version || 1);
          await draft.releaseReader(job.iid, job.version || 1).catch(() => null);
        } else if (!await complete({ giveUp: r.challenge ? "resting" : "tried" })) return;
      }
      else await q.unlease(job.draft, job.iid, job.version || 1);
    }
    else if (!await complete(r)) return;
    log.push({ site: job.site, ...tag, ok: !!r.text, challenge: !!r.challenge, error: r.error || null, chars: (r.text || "").length, ...onDesk ? { desk: true } : {}, ...second ? { second: true } : {} });
  }

  // several lanes (11-02, the event's first hour): each takes the next page it may open, so different sites are read
  // at the same time while one site still waits its 20 seconds and keeps to its hourly number (reader-queue.js, per
  // line); a lane ends when nothing is left for this run, or when the run's time is up (the next cron goes on)
  async function lane() {
    while (!stop && Date.now() - t0 < runMs) {
      const { job, soon } = await q.lease({ sites, line, ...Object.keys(backup).length ? { backup } : {} });
      if (job) { await readJob(job); continue; }
      if (!soon) return;
      await sleep(idleMs);
    }
  }
  try { await Promise.all(Array.from({ length: lanes }, lane)); }
  finally { if (browser) await browser.close().catch(() => {}); }
}
