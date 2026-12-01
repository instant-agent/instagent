// OpenReview final PDFs through the API attachment route (11-27), replacing or.mjs pdf (openreview.net/pdf, ~24 / hour).
// The signed-in ego lite browser fetches api2.openreview.net/attachment?id=<forum>&name=pdf from an openreview.net page
// and stops reading after PDF_BYTES (no Range support: accept-ranges none; addresses sit on page 1).
// Measured 11-27: 200 in 1-2 s; the route's policy header is "140;w=3600" (140 per hour, the window opens at the first call).
// Pace here: one PDF every 26-34 s (≈ 120 / hour); when the header says 5 or fewer are left, wait for the window to reset.
// Stops at the first 429 / 403 / challenge (exit 3, api.sh cools down); never solves a challenge.
//
// Same files as or.mjs pdf: qi/pdf_todo.json → openreview/pdf/<pid>.pdf + openreview/pdf_done.json (+ pdf_errors.json),
// then `qi_enrich.py pdftext` reads and deletes each PDF. Resumable.
// Run: ego-browser nodejs < qi/api_pdf.mjs      (ROOT / LIMIT below: the script does not see the shell's cwd or env)
//
// A second account (11-27, qi: "我有一个新的账号"): its own ego lite browser profile, signed in by hand. The quota is per
// account (the new account's first call opened a fresh "140;w=3600" window while the first was mid-window, same machine).
//   (echo 'globalThis.ACCT = "b";'; cat qi/api_pdf.mjs) | ego-browser nodejs       (qi/api_acct.sh b does this)
// Account b reads qi/pdf_todo_b.json and keeps openreview/pdf_done_b.json / pdf_errors_b.json, in the browser profile
// named in qi/api_accounts.json ({"b": {"profileId": "Profile 2"}}). The two lists share no paper.
const fs = await import("node:fs");
const ROOT = "/Users/7sx/work/Intercontext-enrich/relink-relay/pool/";
const ACCT = globalThis.ACCT || "", SFX = ACCT ? "_" + ACCT : "";
const OR = ROOT + "openreview/", PDF_DIR = OR + "pdf/";
const LIMIT = fs.existsSync(ROOT + "qi/api_pdf.limit") ? Number(fs.readFileSync(ROOT + "qi/api_pdf.limit", "utf8")) || 100 : 100;   // PDFs per run
const PDF_BYTES = 400000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => console.log(JSON.stringify({ t: new Date().toISOString().slice(0, 19), ...o }));
const readJSON = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : d);
const writeJSON = (f, o) => { fs.writeFileSync(f + ".tmp", JSON.stringify(o)); fs.renameSync(f + ".tmp", f); };

const SPACE = "openreview api" + (ACCT ? " " + ACCT : "");
const PROFILE = ACCT ? JSON.parse(fs.readFileSync(ROOT + "qi/api_accounts.json", "utf8"))[ACCT].profileId : undefined;
const ex = (await listTaskSpaces()).find((s) => s.name === SPACE);
const task = ex ? await taskSpace(ex.id) : await taskSpace(SPACE, PROFILE ? { profileId: PROFILE } : undefined);
const page = (await task.pages())[0] ?? task.page("p1");
if (!/^https:\/\/openreview\.net\//.test(await page.url())) { await page.goto("https://openreview.net/", { timeout: 60000 }); await page.waitForLoadState(); }
await page.cdp("Network.enable");

fs.mkdirSync(PDF_DIR, { recursive: true });
const todo = readJSON(ROOT + `qi/pdf_todo${SFX}.json`, []);
const DONE = OR + `pdf_done${SFX}.json`, ERRS = OR + `pdf_errors${SFX}.json`;
const doneP = readJSON(DONE, {}), errs = readJSON(ERRS, {});
let n = 0, stop = null, bad = 0, left = null;
for (const p of todo) {
  if (doneP[p.pid]) continue;
  if (n >= LIMIT) break;
  let status = "error", why = "";
  const t0 = Date.now();
  await page.events();
  try {
    const r = await page.evaluate(async ({ forum, max }) => {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 12000);       // page.evaluate itself ends at 15 s
      try {
        const res = await fetch(`https://api2.openreview.net/attachment?id=${forum}&name=pdf`, { signal: ctl.signal, credentials: "include" });
        const ct = res.headers.get("content-type") || "";
        if (!res.ok || !ct.includes("pdf")) return { status: res.status, ct, text: (await res.text()).slice(0, 600) };
        const rd = res.body.getReader();
        const chunks = []; let got = 0;
        while (got < max) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; }
        if (got >= max) await rd.cancel();
        const b = new Uint8Array(got); let o = 0;
        for (const c of chunks) { b.set(c, o); o += c.length; }
        let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
        return { status: res.status, ct, b64: btoa(s) };
      } finally { clearTimeout(timer); }
    }, { forum: p.forum, max: PDF_BYTES });
    if (r.status === 404) status = "404";
    else if (r.status === 429 || r.status === 403) stop = `HTTP ${r.status} on ${p.forum}: ${(r.text || "").slice(0, 80)}`;
    else if (r.b64) {
      const b = Buffer.from(r.b64, "base64");
      if (b.subarray(0, 4).toString() === "%PDF") { fs.writeFileSync(PDF_DIR + p.pid + ".part", b); fs.renameSync(PDF_DIR + p.pid + ".part", PDF_DIR + p.pid + ".pdf"); status = "ok"; }
      else status = "notpdf";
    } else if (/challenge/i.test(r.text || "")) stop = "challenge on " + p.forum;
    else status = "http" + r.status;
  } catch (e) { status = "error"; why = String(e.message || e).split("\n")[0].slice(0, 160); }
  // the route's own counter, from the response headers (CORS hides them from fetch; the CDP event has them)
  let reset = null;
  for (const e of await page.events()) {
    const h = e.method === "Network.responseReceived" && /\/attachment\?/.test(e.params?.response?.url || "") ? e.params.response.headers : null;
    if (h && h["ratelimit-remaining"] !== undefined) { left = Number(h["ratelimit-remaining"]); reset = Number(h["ratelimit-reset"]); }
  }
  if (status !== "ok") log({ pid: p.pid, forum: p.forum, status, secs: Math.round((Date.now() - t0) / 1000), why: why || undefined, stop: stop || undefined });
  if (stop) break;
  bad = status === "ok" || status === "404" ? 0 : bad + 1;
  if (bad >= 5) { stop = "throttled: 5 PDF errors in a row"; break; }
  if (status === "error") { errs[p.pid] = (errs[p.pid] || 0) + 1; writeJSON(ERRS, errs); if (errs[p.pid] >= 3) status = "error3"; }
  if (status !== "error") { doneP[p.pid] = status; writeJSON(DONE, doneP); }
  n++;
  if (n % 10 === 0) log({ pdfs: n, ok_total: Object.values(doneP).filter((s) => s === "ok").length, left_in_window: left });
  if (left !== null && left <= 5 && reset) { log({ wait_for_window_s: reset + 10 }); await sleep((reset + 10) * 1000); left = null; }
  else await sleep(26000 + Math.random() * 8000);
}
const remaining = todo.filter((p) => !doneP[p.pid]).length;
log({ mode: "api_pdf", acct: ACCT || "a", finished: !stop, stop, pdfs_this_run: n, ok_total: Object.values(doneP).filter((s) => s === "ok").length, todo_left: remaining, left_in_window: left });
process.exit(stop ? 3 : 0);
