// The local reader (10-24): pages the Cloudflare reader could not read (a verification page, an error, or a site it has
// no login for), read again in a Tabbit on this Mac that is already signed in. Run it by hand when the join page says
// "等本地浏览器补读":   node reader.mjs        (up to 5 pages, about 20 s apart; one tab, closed at the end)
// Only the person's own profile address on a site listed in ../sites.js is ever opened, and a verification page is never
// worked around: the item is marked and someone looks at it.
import { readFileSync } from "node:fs";
import { openTabbit } from "./lib/tabbit.mjs";
import { SITES, profileOf, GENERIC, WALLED as WALLED_GENERIC, wallCfg, pickCfg, wallByUrl } from "../sites.js";
import { EXTRACT as SHARED, WORKS } from "../extract.js";
import { withWorks } from "../quality.js";

const KEY = readFileSync(process.env.HOME + "/.config/relink/join_reader_key", "utf8").trim();
const API = process.env.JOIN_API || "https://lab.and.bot/join/api";
const MAX = Number(process.env.MAX || 5), GAP = 20000;
// only the canonical profile address the queue was given for that site
const okUrl = (job) => !!SITES[job.site] && (profileOf(job.url) || {}).url === job.url;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const api = (path, body) => fetch(API + path, { method: "POST", headers: { "x-reader-key": KEY, "content-type": "application/json" }, body: JSON.stringify(body || {}) }).then((r) => r.json());

// the same reading as the Cloudflare reader (../extract.js), sent to the page as expressions
const EXTRACT = Object.fromEntries(Object.entries(SHARED).map(([k, f]) => [k, `(${f})()`]));
const WALLED = `(() => !!document.querySelector('input[name="session_key"], [data-testid="loginButton"], form[action*="/login"], input[name="username"][aria-label]'))()`;
// Xiaohongshu shows its login and slider checks as an overlay on the same address
const XHS_WALLED = `(() => !!document.querySelector('.login-container, .login-modal, #red-captcha, .red-captcha-container, [class*="captcha"]') || /请完成(安全)?验证|滑动.{0,6}验证|扫码登录|安全限制|访问频繁/.test((document.body && document.body.innerText || "").slice(0, 4000)))()`;

const tb = await openTabbit({ log });
if (!tb.available) { log("Tabbit is not available:", tb.reason); process.exit(1); }
let n = 0;
try {
  while (n < MAX) {
    const { job, left } = await api("/reader/next", { local: true });
    if (!job) { log("nothing left to read"); break; }
    if (!okUrl(job)) { log("not a profile address, skipped:", job.url); await api("/reader/done", { draft: job.draft, iid: job.iid, version: job.version || 1, error: "不是个人主页地址" }); continue; }
    log(`reading ${job.site} (${left} more waiting)`);
    let r = {};
    try {
      await tb.goto(job.url, 7000);
      const generic = !!SITES[job.site].generic;
      if (wallByUrl(job.site, await tb.evaluate("location.href")) || await tb.evaluate(generic ? `(${WALLED_GENERIC})(${JSON.stringify(wallCfg(job.site))})` : job.site === "xiaohongshu" ? XHS_WALLED : WALLED)) r = { challenge: true };
      else {
        r = await tb.evaluate(EXTRACT[job.site] || `(${GENERIC})(${JSON.stringify(pickCfg(job.site))})`, 60000);
        if (WORKS[job.site]) { const works = await tb.evaluate(`(${WORKS[job.site]})()`, 30000).catch(() => []); if (works && works.length) r = { ...r, works, text: String(r.text || "").replace(/\n*## 最近的内容（标题或开头）[\s\S]*$/, "") }; }
        // their own recent works, folded into the text the same way as the Cloudflare reader (../quality.js)
        r = withWorks(r, { site: job.site });
        if (job.site === "linkedin") {
          await tb.goto(job.url + "details/experience/", 5000);
          if (!wallByUrl("linkedin", await tb.evaluate("location.href"))) { const ex = await tb.evaluate(EXTRACT.linkedin, 30000); if (ex && ex.text) r.text += "\n\n## 经历（详细）\n\n" + ex.text; }
        }
        r.title = String(r.title || "").replace(/\s*[|·_-]\s*(LinkedIn|Instagram|X|小红书|微博|知乎|豆瓣|哔哩哔哩|bilibili|抖音|即刻|稀土掘金|掘金|少数派|雪球)[^|·_-]*$/i, "").slice(0, 120);
      }
    } catch (e) { r = { error: String(e && e.message || e).slice(0, 160) }; }
    const res = await api("/reader/done", { draft: job.draft, iid: job.iid, version: job.version || 1, ...r });
    log(r.challenge ? "verification page: marked, not worked around" : r.error ? "error: " + r.error : `read ${String(r.text || "").length} chars`, "->", res.status);
    n++;
    if (r.challenge) break;
    if (n < MAX) await sleep(GAP);
  }
} finally { await tb.finalize(); }
