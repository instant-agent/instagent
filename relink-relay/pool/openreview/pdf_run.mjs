// OpenReview final PDFs of the papers that are not on arXiv (11-23, the user: 可以切): the signed-in ego lite browser fetches /pdf?id=<forum>
// (one request, no API), python keeps the text of the first two pages in emails/txt/<pid>.txt (so emails.py match picks it up) and drops the PDF.
// Resumable (skips pids that have a txt). Paced 45-75 s per PDF, 10 min rest after every 20 (11-23: 429 after 12 PDFs at 12-20 s); stops at the first sign of throttling
// (5 failed fetches in a row, a challenge page, 429/403); never solves a challenge.   Run: ego-browser nodejs < pdf_run.mjs > pdf_run.log
const fs = await import("node:fs");
const cp = await import("node:child_process");
const POOL = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/";
const todo = JSON.parse(fs.readFileSync(POOL + "openreview/pdf_todo.json", "utf8")).filter((p) => !fs.existsSync(POOL + "emails/txt/" + p.pid + ".txt"));
const list = await listTaskSpaces();
const ex = list.find((s) => s.name === "openreview atlanta authors");
const task = ex ? await taskSpace(ex.id) : await taskSpace("openreview atlanta authors");
const page = (await task.pages())[0] ?? task.page("p1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const blocked = (t) => /challenge|too many requests|rate limit|verify you are human|just a moment/i.test((t || "").slice(0, 600));
await page.goto("https://openreview.net/forum?id=" + todo[0].forum, { timeout: 60000 });
await sleep(5000);
const head = await page.evaluate(() => document.body.innerText.slice(0, 600));
if (blocked(head) && !(await page.evaluate(() => document.querySelectorAll('a[href^="/profile?id="]').length))) { console.log({ finished: false, stop: "probe: challenge page", left: todo.length }); process.exit(0); }
let n = 0, fails = 0, stop = null;
for (const p of todo) {
  const out = POOL + "emails/orpdf/" + p.pid + ".pdf";
  let r;
  try {
    await page.goto("https://openreview.net/forum?id=" + p.forum, { timeout: 60000 });   // the forum page first (as a reader would), then its PDF
    await sleep(3000 + Math.random() * 3000);
    r = await page.fetch("/pdf?id=" + p.forum, { saveAs: out, timeout: 90000 });
  }
  catch (e) { r = { ok: false, status: String(e.message || e).slice(0, 80) }; }
  const ct = (r.headers && r.headers["content-type"]) || "";
  if (!r.ok || !/pdf/i.test(ct)) {
    if (r.status === 429 || r.status === 403) { stop = "http " + r.status + " on " + p.forum; break; }
    if (r.status === 404 || r.status === 400) { fs.writeFileSync(POOL + "emails/txt/" + p.pid + ".txt", "__error__ pdf " + r.status); continue; }
    if (++fails >= 5) { stop = "5 failed fetches in a row (" + r.status + ")"; break; }
    await sleep(60000); continue;
  }
  fails = 0;
  cp.execFileSync("/Library/Frameworks/Python.framework/Versions/3.8/bin/python3", [POOL + "openreview/or_pdf_text.py", p.pid], { stdio: "ignore" });
  n++;
  if (n % 20 === 0) console.log({ papers: n, left: todo.length - n });
  if (n % 20 === 0) await sleep(600000); else await sleep(45000 + Math.random() * 30000);
}
console.log({ finished: !stop, stop, papers_this_run: n, left: todo.length - n });
