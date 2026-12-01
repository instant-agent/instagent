// OpenReview reads through a signed-in Chrome (Playwright persistent profile), replacing ego-browser (11-23 qi handoff).
// UI pages only, no API calls. Same rules as openreview/run.mjs: 15-30 s between pages, 10 min rest every 25 pages,
// a probe page first, stop at the first challenge / rate-limit page, never solve one. Resumable.
//
//   node or.mjs login       a Chrome window opens on OpenReview's sign-in page; sign in by hand, the script waits (10 min)
//   node or.mjs profiles    author profiles for openreview/todo.json → openreview/profiles.jsonl + papers_done.json
//   node or.mjs pdf         final PDFs for qi/pdf_todo.json (written by qi_enrich.py pdftodo) → openreview/pdf/<pid>.pdf
//
// Env: LIMIT (papers per run, default 2000), HEADLESS=1 (default: a visible window; headless is challenged more often).
// Exit code: 0 finished or nothing left, 3 stopped by a challenge / throttling (or.sh cools down and retries), 1 error.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OR = path.join(HERE, "..", "openreview");
const PROFILE_DIR = path.join(OR, ".pw-profile");      // the signed-in browser profile: cookies only, never in git
const PDF_DIR = path.join(OR, "pdf");
const mode = process.argv[2];
const LIMIT = Number(process.env.LIMIT || 2000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => console.log(JSON.stringify({ t: new Date().toISOString().slice(0, 19), ...o }));
const readJSON = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);
const writeJSON = (f, o) => { fs.writeFileSync(f + ".tmp", JSON.stringify(o)); fs.renameSync(f + ".tmp", f); };
const blocked = (t) => /verifying your browser|complete the check|challenge|too many requests|rate limit|verify you are human|just a moment/i.test((t || "").slice(0, 600));

let loads = 0;
const pace = async () => {
  loads++;
  if (loads % 25 === 0) { log({ rest: "10 min after 25 pages" }); await sleep(600000); }
  // 11-24: PDFs drew a 429 after ~26-27 both at 15-30 s and at 45-75 s, so the limit looks like a count per window
  // (~25-30 / hour), not a gap: stay under it at 120-180 s (≈ 24 / hour); profiles keep run.mjs's pace
  else if (mode === "pdf") await sleep(120000 + Math.random() * 60000);
  else await sleep(15000 + Math.random() * 15000);
};

const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
  channel: "chrome", headless: process.env.HEADLESS === "1", viewport: { width: 1280, height: 900 },
});
const page = ctx.pages()[0] || (await ctx.newPage());
const bodyText = () => page.evaluate(() => (document.body ? document.body.innerText : ""));
const signedIn = async () => page.evaluate(() => [...document.querySelectorAll("a, button")].some((e) => /^(logout|log out|sign out)$/i.test(e.textContent.trim())) || !!document.querySelector('a[href*="logout"]'));
const done = async (code, o) => { log(o); await ctx.close(); process.exit(code); };

if (mode === "login") {
  await page.goto("https://openreview.net/login", { waitUntil: "domcontentloaded" });
  log({ msg: "sign in to OpenReview in the Chrome window; waiting up to 20 min (the page is never reloaded)" });
  // hands off: never navigate while the user signs in; only watch the cookies the sign-in sets
  for (let i = 0; i < 240; i++) {
    await sleep(5000);
    const ck = (await ctx.cookies("https://openreview.net")).map((c) => c.name);
    if (ck.some((n) => /access.?token|session/i.test(n))) {
      await sleep(3000);
      await done(0, { signed_in: true, cookies: ck.filter((n) => /token|session/i.test(n)), url: page.url() });
    }
  }
  await done(1, { signed_in: false, msg: "timed out" });
}

// probe: a profile known to exist must load, otherwise we are throttled / signed out and stop before touching anything
await page.goto("https://openreview.net/profile?id=~Yiyou_Sun1", { waitUntil: "domcontentloaded" });
await sleep(6000);
if (!(await bodyText()).includes("Emails")) await done(3, { finished: false, stop: "probe failed: challenge page or signed out (run: node or.mjs login)" });

if (mode === "profiles") {
  const todo = readJSON(path.join(OR, "todo.json"), []);
  const doneP = readJSON(path.join(OR, "papers_done.json"), {});
  const seen = new Set();
  const PJ = path.join(OR, "profiles.jsonl");
  if (fs.existsSync(PJ)) for (const l of fs.readFileSync(PJ, "utf8").split("\n")) if (l) seen.add(JSON.parse(l).id);
  const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  let n = 0, stop = null;
  const pending = [];
  for (const p of todo) {
    if (doneP[p.pid] !== undefined) continue;
    if (n >= LIMIT) break;
    await page.goto("https://openreview.net/forum?id=" + p.forum, { waitUntil: "domcontentloaded" });
    await pace();
    // a paper whose title says "challenge" is not a block page: a real one has no author profile links
    if (blocked(await bodyText()) && !(await page.evaluate(() => document.querySelectorAll('a[href^="/profile?id="]').length))) { stop = "blocked on forum " + p.forum; break; }
    const skip = new Set(p.skip || []);
    const all = await page.evaluate(() => [...document.querySelectorAll('a[href^="/profile?id="]')].map((x) => [decodeURIComponent(x.getAttribute("href").split("id=")[1]), x.innerText.trim()]));
    const ids = [...new Set(all.filter(([id, nm]) => id.startsWith("~") && !skip.has(fold(nm))).map(([id]) => id))];
    for (const id of ids) {
      if (seen.has(id)) continue;
      await page.goto("https://openreview.net/profile?id=" + id, { waitUntil: "domcontentloaded" });
      await pace();
      const r = await page.evaluate(() => {
        const t = document.body.innerText;
        const m = t.match(/Emails\n([\s\S]*?)\n(?:Personal Links|Career)/);
        // the person's own Personal Links only: anchors between the "Personal Links" heading and the next section
        const leaves = [...document.querySelectorAll("h1,h2,h3,h4,h5,div,span")].filter((e) => e.children.length === 0);
        const hd = leaves.find((e) => e.textContent.trim() === "Personal Links");
        const nx = hd && leaves.find((e) => /^(Career & Education History|Advisors, Relations & Conflicts|Expertise)$/.test(e.textContent.trim()) && (hd.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
        const links = !hd ? [] : [...document.querySelectorAll("a[href]")].filter((a) => /^https?:/.test(a.href) && !/(^|\.)openreview\.net$/.test(new URL(a.href).hostname)
          && (hd.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) && (!nx || (a.compareDocumentPosition(nx) & Node.DOCUMENT_POSITION_FOLLOWING)))
          .map((a) => [a.innerText.trim() || new URL(a.href).hostname, a.href]);
        // name from the page title ("Name | OpenReview"), headline = the first line after the name in the page text
        // (run.mjs keyed both off the signed-in user's name in the nav bar, which only worked for one account)
        const name = (document.title.split("|")[0] || "").trim() || null;
        const lines = t.split("\n").map((s) => s.trim()).filter(Boolean);
        const at = name ? lines.indexOf(name) : -1;
        const headline = at >= 0 && lines[at + 1] && !/^(Emails|Personal Links|Names|Edit)/.test(lines[at + 1]) ? lines[at + 1] : null;
        return { head: t.slice(0, 600), emails: m ? m[1].trim() : null, links, name, headline };
      });
      if (blocked(r.head)) { stop = "blocked on profile " + id; break; }
      const rec = JSON.stringify({ id, name: r.name, headline: r.headline, emails: r.emails, links: r.links, pid: p.pid }) + "\n";
      if (/Profile not found|^Error/m.test(r.head)) {
        // genuinely missing profiles exist; 5 in a row means throttling: drop them unrecorded and stop
        pending.push([id, rec]);
        if (pending.length >= 5) { stop = "throttled: 5 profile errors in a row"; break; }
        continue;
      }
      for (const [id2, rec2] of pending) { seen.add(id2); fs.appendFileSync(PJ, rec2); }
      pending.length = 0;
      seen.add(id);
      fs.appendFileSync(PJ, rec);
    }
    if (stop) break;
    for (const [id2, rec2] of pending) { seen.add(id2); fs.appendFileSync(PJ, rec2); }
    pending.length = 0;
    doneP[p.pid] = ids.length;
    writeJSON(path.join(OR, "papers_done.json"), doneP);
    n++;
    if (n % 10 === 0) log({ papers: n, profiles: seen.size });
  }
  await done(stop ? 3 : 0, { mode, finished: !stop, stop, papers_this_run: n, profiles: seen.size });
}

if (mode === "pdf") {
  // the final PDF through the signed-in session (the browser's own cookies), one at a time; text is extracted by
  // qi_enrich.py pdftext, which deletes each PDF once read
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const todo = readJSON(path.join(HERE, "pdf_todo.json"), []);
  const DONE = path.join(OR, "pdf_done.json");
  const doneP = readJSON(DONE, {});
  const ERRS = path.join(OR, "pdf_errors.json");
  const errs = readJSON(ERRS, {});
  let n = 0, stop = null, bad = 0;
  for (const p of todo) {
    if (doneP[p.pid]) continue;
    if (n >= LIMIT) break;
    const url = "https://openreview.net/pdf?id=" + p.forum;
    let status = "error", why = "";
    const t0 = Date.now();
    try {
      // 11-24: Playwright's ctx.request goes out on Node's own connection, which reaches openreview.net at ~12 KB/s
      // here (a 13 MB PDF took 10+ min); Chrome's own fetch got 34 MB in 12 s. OpenReview ignores Range
      // (accept-ranges: none), so the page reads the stream and cancels it after the first PDF_BYTES (addresses sit on
      // page 1); qi_enrich.py pdftext reads the truncated file.
      const r = await page.evaluate(async ({ forum, max }) => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 180000);
        try {
          const res = await fetch("/pdf?id=" + forum, { signal: ctl.signal, credentials: "include" });
          const ct = res.headers.get("content-type") || "";
          if (!res.ok || !ct.includes("pdf")) {
            const t = (await res.text()).slice(0, 600);
            return { status: res.status, ct, text: t };
          }
          const rd = res.body.getReader();
          const chunks = []; let got = 0, whole = true;
          while (got < max) {
            const { done, value } = await rd.read();
            if (done) break;
            chunks.push(value); got += value.length;
          }
          if (got >= max) { whole = false; await rd.cancel(); }
          const b = new Uint8Array(got); let o = 0;
          for (const c of chunks) { b.set(c, o); o += c.length; }
          let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          return { status: res.status, ct, b64: btoa(s), whole };
        } finally { clearTimeout(timer); }
      }, { forum: p.forum, max: Number(process.env.PDF_BYTES || 400000) });
      if (r.status === 404) status = "404";
      else if (r.status === 429 || r.status === 403) { stop = `HTTP ${r.status} on ${p.forum}`; }
      else if (r.b64) {
        const b = Buffer.from(r.b64, "base64");
        if (b.subarray(0, 4).toString() === "%PDF") { fs.writeFileSync(path.join(PDF_DIR, p.pid + ".pdf"), b); status = "ok"; }
        else status = "notpdf";
      } else if (blocked(r.text)) stop = "challenge on " + p.forum;
      else status = "http" + r.status;
    } catch (e) { status = "error"; why = String(e.message || e).split("\n")[0].slice(0, 160); }
    const secs = Math.round((Date.now() - t0) / 1000);
    if (status !== "ok") log({ pid: p.pid, forum: p.forum, status, secs, why: why || undefined, stop: stop || undefined });
    await pace();
    if (stop) break;
    bad = status === "ok" || status === "404" ? 0 : bad + 1;
    if (bad >= 5) { stop = "throttled: 5 PDF errors in a row"; break; }
    // a paper that keeps failing (3 runs) is recorded as "error" so it is not retried forever
    if (status === "error") { errs[p.pid] = (errs[p.pid] || 0) + 1; writeJSON(ERRS, errs); if (errs[p.pid] >= 3) status = "error3"; }
    if (status !== "error") { doneP[p.pid] = status; writeJSON(DONE, doneP); }
    n++;
    if (n % 10 === 0) log({ pdfs: n, ok: Object.values(doneP).filter((s) => s === "ok").length });
  }
  await done(stop ? 3 : 0, { mode, finished: !stop, stop, pdfs_this_run: n, ok_total: Object.values(doneP).filter((s) => s === "ok").length });
}

await done(1, { error: "usage: node or.mjs login|profiles|pdf" });
