// Read-only signed-in pass in ego lite (user 11-20: "我现在在 ego lite 里面是登录的呀，你控制一下频次，直接拿就好了";
// then "太慢了吧"): one tab per site (LinkedIn / X / Scholar) in parallel, each site 25-45 s between loads.
// Run: ego-browser nodejs < cv_browser_read.mjs   (one round of ~25 min; cv_browser_run.sh loops)
// Keeps a page only if it carries the person's last name. Any checkpoint, auth wall, captcha or rate limit on any site
// writes prebuilt/browser/STOP and stops every tab.
const fs = await import("node:fs/promises");
const DIR = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/prebuilt";
const ROUND_MS = 25 * 60 * 1000;
const SPACE_ID = 4;
const t0 = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gap = () => sleep(25000 + Math.random() * 20000);
const norm = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, "");
const BLOCK = /checkpoint\/challenge|authwall|\/login|\/uas\/|sorry\/index|captcha|unusual traffic|not a robot|rate limit|try again later|something went wrong\. try reloading/i;
let stop = false;

const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID);
const task = !entry ? await taskSpace("NeurIPS CV people: read LinkedIn, Scholar, X (read-only)")
  : entry.ownership === "user" ? await claimTaskSpace(SPACE_ID)
  : entry.ownership === "agentDelegatedToUser" ? null
  : await taskSpace(SPACE_ID);
if (!task) { console.log("user has control; stop"); process.exit(0); }
const pages = await task.pages();
while (pages.length < 3) pages.push(await task.newPage());
console.log({ taskSpaceId: task.spaceId, pages: pages.map((p) => p.label) });

const todo = JSON.parse(await fs.readFile(`${DIR}/browser_todo.json`, "utf8"));

async function worker(kind, page) {
  const read = async (url, scrolls) => {
    await page.goto(url, { timeout: 60000 });
    await page.waitForTimeout(4000);
    for (let i = 0; i < scrolls; i++) {
      await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.9));
      await page.waitForTimeout(1200 + Math.random() * 1000);
    }
    return page.evaluate(() => ({ url: location.href, title: document.title,
      text: ((document.querySelector("main") || document.body).innerText || "").replace(/\n{2,}/g, "\n").trim() }));
  };
  const blocked = async (r) => {
    if (BLOCK.test(r.url) || BLOCK.test(r.title) || (r.text.length < 400 && BLOCK.test(r.text))) {
      stop = true;
      await fs.writeFile(`${DIR}/browser/STOP`, JSON.stringify({ at: new Date().toISOString(), kind, url: r.url, title: r.title, text: r.text.slice(0, 300) }));
      console.log("BLOCKED", kind, r.url, r.title);
      return true;
    }
    return false;
  };
  for (const t of todo.filter((x) => x.kind === kind)) {
    if (stop || Date.now() - t0 > ROUND_MS) break;
    const last = norm(t.name).split(" ").filter(Boolean).pop() || "";
    const got = [];
    try {
      if (kind === "linkedin") {
        const p = await read(t.url, 5);
        if (await blocked(p)) break;
        if (!/404|page not found|this page doesn.t exist/i.test(p.title + p.text.slice(0, 200))) {
          got.push({ label: "LinkedIn profile", ...p });
          if (norm(p.text.slice(0, 400)).includes(last)) {
            await sleep(6000 + Math.random() * 6000);
            const q = await read(t.url.replace(/\/$/, "") + "/recent-activity/shares/", 4);
            if (await blocked(q)) break;
            got.push({ label: "LinkedIn posts", ...q });
          }
        }
      } else if (kind === "scholar") {
        const p = await read(t.url, 1);
        if (await blocked(p)) break;
        got.push({ label: "Google Scholar profile", ...p });
      } else {
        const p = await read(t.url, 7);
        if (await blocked(p)) break;
        got.push({ label: "x posts", ...p });
      }
    } catch (e) {
      console.log("ERR", t.h, kind, String(e).slice(0, 160));
      await gap();
      continue;
    }
    const keep = got.filter((p) => p.text.length > 300 && norm(p.text.slice(0, 1500)).includes(last));
    await fs.writeFile(`${DIR}/browser/${t.h}.${kind}.json`, JSON.stringify({ ...t, kept: keep.length, pages: keep, at: new Date().toISOString() }));
    console.log(kind, t.h, "kept", keep.length, keep.map((p) => p.text.length).join("/"));
    await gap();
  }
}

// Google: own sites for people whose CV gave none (cv_find_sites.py todo / verify); results only, nothing clicked
async function google(page) {
  let gtodo = [];
  try { gtodo = JSON.parse(await fs.readFile(`${DIR}/google_todo.json`, "utf8")); } catch {}
  await fs.mkdir(`${DIR}/google`, { recursive: true });
  for (const t of gtodo) {
    if (stop || Date.now() - t0 > ROUND_MS) break;
    try {
      await page.goto("https://www.google.com/search?hl=en&num=10&q=" + encodeURIComponent(t.q), { timeout: 45000 });
      await page.waitForTimeout(2500);
      const r = await page.evaluate(() => ({ url: location.href, title: document.title,
        text: (document.body.innerText || "").slice(0, 400),
        urls: [...document.querySelectorAll("#search a[href^='http']")].filter((a) => a.querySelector("h3")).map((a) => a.href) }));
      if (/\/sorry\/|captcha|unusual traffic/i.test(r.url + r.title + (r.urls.length ? "" : r.text))) {
        stop = true;
        await fs.writeFile(`${DIR}/browser/STOP`, JSON.stringify({ at: new Date().toISOString(), kind: "google", url: r.url, title: r.title }));
        console.log("BLOCKED google", r.url);
        break;
      }
      await fs.writeFile(`${DIR}/google/${t.h}.json`, JSON.stringify({ ...t, urls: [...new Set(r.urls)].slice(0, 10), at: new Date().toISOString() }));
      console.log("google", t.h, r.urls.length);
    } catch (e) {
      console.log("ERR", t.h, "google", String(e).slice(0, 160));
    }
    await sleep(20000 + Math.random() * 20000);
  }
}
while (pages.length < 4) pages.push(await task.newPage());
// google(pages[3]) dropped 11-20 (user: 他没写过的你去搜，可能价值也不大)
await Promise.all([worker("linkedin", pages[0]), worker("x", pages[1]), worker("scholar", pages[2])]);
console.log("round done", Math.round((Date.now() - t0) / 60000), "min");
