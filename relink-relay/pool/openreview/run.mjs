// OpenReview author profiles via the signed-in ego lite browser (UI pages only, no API calls).
// Per paper: forum page -> profile ids; per profile: names, masked emails (domains), homepage, institution line.
// Resumable: openreview/profiles.jsonl + papers_done.json. Stops at the first challenge / rate-limit page; never solves one.
// Run: ego-browser nodejs < run.mjs   (LIMIT papers per run below)
const fs = await import("node:fs");
const D = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/openreview/";
const LIMIT = 2000;
const todo = JSON.parse(fs.readFileSync(D + "todo.json", "utf8"));
const doneP = fs.existsSync(D + "papers_done.json") ? JSON.parse(fs.readFileSync(D + "papers_done.json", "utf8")) : {};
const seen = new Set();
if (fs.existsSync(D + "profiles.jsonl")) for (const l of fs.readFileSync(D + "profiles.jsonl", "utf8").split("\n")) { if (l) seen.add(JSON.parse(l).id); }
const list = await listTaskSpaces();
const ex = list.find((s) => s.name === "openreview atlanta authors");
const task = ex ? await taskSpace(ex.id) : await taskSpace("openreview atlanta authors");
const page = (await task.pages())[0] ?? task.page("p1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const blocked = (t) => /challenge|too many requests|rate limit|verify you are human|just a moment/i.test((t || "").slice(0, 600));
// human-like pace (11-22 after the first run was throttled at ~20 pages/min): 15-30 s between pages, 10 min rest after every 25 pages
let loads = 0;
const pace = async () => {
  loads++;
  if (loads % 25 === 0) await sleep(600000);
  else await sleep(15000 + Math.random() * 15000);
};
let n = 0, stop = null;
const pending = [];
// probe: a profile known to exist must load, otherwise we are throttled and stop before touching anything
await page.goto("https://openreview.net/profile?id=~Ankush_Desai1");
await sleep(6000);
if (!(await page.evaluate(() => (document.body && document.body.innerText.includes("Emails")) || false))) { console.log({ finished: false, stop: "probe failed: still throttled", spaceId: task.spaceId }); process.exit(0); }
for (const p of todo) {
  if (doneP[p.pid]) continue;
  if (n >= LIMIT) break;
  await page.goto("https://openreview.net/forum?id=" + p.forum);
  await pace();
  const head = await page.evaluate(() => document.body.innerText.slice(0, 600));
  // a paper whose title or abstract says "challenge" or "rate limit" is not a block page (11-23: TAxLVhUYlj stopped
  // three runs); a real block page has no author profile links
  if (blocked(head) && !(await page.evaluate(() => document.querySelectorAll('a[href^="/profile?id="]').length))) { stop = "blocked on forum " + p.forum; break; }
  const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  const skip = new Set(p.skip || []);
  const all = await page.evaluate(() => [...document.querySelectorAll('a[href^="/profile?id="]')].map((x) => [decodeURIComponent(x.getAttribute("href").split("id=")[1]), x.innerText.trim()]));
  const ids = [...new Set(all.filter(([id, nm]) => id.startsWith("~") && !skip.has(fold(nm))).map(([id]) => id))];
  for (const id of ids) {
    if (seen.has(id)) continue;
    await page.goto("https://openreview.net/profile?id=" + id);
    await pace();
    const r = await page.evaluate(() => {
      const t = document.body.innerText;
      const m = t.match(/Emails\n([\s\S]*?)\n(?:Personal Links|Career)/);
      // the person's own Personal Links only (11-23: the page also links other people under Advisors/Relations, so a
      // "every outside link" rule picked up names); anchors between the "Personal Links" heading and the next section
      const hd = [...document.querySelectorAll("h1,h2,h3,h4,h5,div,span")].find((e) => e.children.length === 0 && e.textContent.trim() === "Personal Links");
      const nx = hd && [...document.querySelectorAll("h1,h2,h3,h4,h5,div,span")].find((e) => e.children.length === 0 && /^(Career & Education History|Advisors, Relations & Conflicts|Expertise)$/.test(e.textContent.trim()) && (hd.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
      const links = !hd ? [] : [...document.querySelectorAll("a[href]")].filter((a) => /^https?:/.test(a.href) && !/(^|\.)openreview\.net$/.test(new URL(a.href).hostname)
        && (hd.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) && (!nx || (a.compareDocumentPosition(nx) & Node.DOCUMENT_POSITION_FOLLOWING)))
        .map((a) => [a.innerText.trim() || new URL(a.href).hostname, a.href]);
      const name = (t.match(/Peng Yi\s*\n([^\n]+)\n/) || [])[1] || null;
      const headline = (t.match(/Peng Yi\s*\n[^\n]+\n([^\n]+)\n/) || [])[1] || null;
      return { head: t.slice(0, 300), emails: m ? m[1].trim() : null, links, name, headline };
    });
    if (blocked(r.head)) { stop = "blocked on profile " + id; break; }
    const rec = JSON.stringify({ id, name: r.name, headline: r.headline, emails: r.emails, links: r.links, pid: p.pid }) + "\n";
    if (/Profile not found|^Error/m.test(r.head)) {
      // genuinely missing profiles exist (~1/3); 5 in a row means throttling: drop them unrecorded and stop
      pending.push([id, rec]);
      if (pending.length >= 5) { stop = "throttled: 5 profile errors in a row"; break; }
      continue;
    }
    for (const [pid2, rec2] of pending) { seen.add(pid2); fs.appendFileSync(D + "profiles.jsonl", rec2); }
    pending.length = 0;
    seen.add(id);
    fs.appendFileSync(D + "profiles.jsonl", rec);
  }
  if (!stop) { for (const [pid2, rec2] of pending) { seen.add(pid2); fs.appendFileSync(D + "profiles.jsonl", rec2); } pending.length = 0; }
  if (stop) break;
  doneP[p.pid] = ids.length;
  fs.writeFileSync(D + "papers_done.json", JSON.stringify(doneP));
  n++;
  if (n % 20 === 0) console.log({ papers: n, profiles: seen.size });
}
console.log({ finished: !stop, stop, papers_this_run: n, profiles: seen.size, spaceId: task.spaceId });
