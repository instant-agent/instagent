// Figure library crawler. For each person: open their own pages (homepage and its pages, blog, Substack, arXiv HTML,
// repos) in headless Chrome, capture every figure-like element (final frame as JPEG; a GIF when it animates or is a
// GIF), and send each to the relay, which keeps only real work figures (vision check) in the person's library.
// usage: node crawl.mjs <handles.txt> <out dir> [parallel=3] [--keep] [--extra=pages.json]
//   --keep: do not clear the library first; --extra: only these pages per person ({handle: [{url,label,kind}]}), added on top
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const K = fs.readFileSync(os.homedir() + "/.config/relink/ops_key", "utf8").trim();
const B = "https://relink-relay.luckily-app.workers.dev";
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const EXTRA = (() => { const a = process.argv.find((x) => x.startsWith("--extra=")); return a ? JSON.parse(fs.readFileSync(a.slice(8), "utf8")) : null; })();
const KEEP = process.argv.includes("--keep") || !!EXTRA;
const [handlesFile, OUT, PAR = "3"] = args;
const HERE = path.dirname(new URL(import.meta.url).pathname);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const VW = 820, VH = 1400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
const api = async (p, opt = {}) => { const r = await fetch(B + p, { ...opt, headers: { "x-relay-key": K, "content-type": "application/json", ...opt.headers || {} } }); return r.json().catch(() => ({ error: `http ${r.status}` })); };

// which of their pages to open
function pagesOf(sources) {
  const out = [], seen = new Set();
  const add = (url, label, kind) => { const k = url.replace(/#.*$/, "").replace(/\/$/, ""); if (seen.has(k)) return; seen.add(k); out.push({ url, label, kind }); };
  for (const s of sources) {
    const l = s.label || "", u = s.url || "";
    if (!/^https?:\/\//.test(u) || /\.pdf($|[?#])/i.test(u)) continue;
    if (/\/\/(www\.)?(x|twitter|linkedin|bsky)\.(com|app)\b|drive\.google|speakerdeck|onepager\.and\.bot|36kr|wallstreetcn|neurips\.cc|openreview|hdl\.handle/.test(u)) continue;
    const ax = u.match(/arxiv\.org\/(?:abs|html|pdf)\/(\d{4}\.\d{4,5})/);
    if (ax) { add(`https://arxiv.org/html/${ax[1]}`, l, "paper"); continue; }
    if (/^(Repo README|Paper code README)/i.test(l)) { add(u, l, "repo"); continue; }
    if (/^GitHub profile/i.test(l)) continue;
    if (/^(Personal homepage|Homepage)/i.test(l)) { add(u, l, "homepage"); continue; }
    if (/^Blog posts/i.test(l)) { add(u.replace(/feed\.xml$/, ""), l, "blog"); continue; }
    if (/^(Blog|Substack|Medium)/i.test(l) && !/posts \(own\)/i.test(l)) { add(u, l, "blog"); continue; }
    if (/^(Project|Work|Talk|Research|MSc)/i.test(l)) { add(u, l, "project"); continue; }
  }
  return out;
}

// marks candidates with data-figshot and returns how many
const MARK = `(() => {
  const host = location.host;
  let root = document.body;
  if (host === "github.com") root = document.querySelector("article.markdown-body") || document.querySelector("#readme") || document.body;
  if (/substack\\.com$/.test(host)) root = document.querySelector(".available-content, article") || document.body;
  if (host === "arxiv.org") root = document.querySelector("article, .ltx_page_content") || document.body;
  const bad = /avatar|logo|icon|badge|shields\\.io|favicon|emoji|gravatar|githubusercontent\\.com\\/u\\/|headshot|sponsor|star-history|visitor|hits\\.|komarev|readme-stats|profile-views/i;
  document.querySelectorAll(".replay-btn, [class*=cookie], [id*=cookie]").forEach((b) => b.style.visibility = "hidden");
  const els = [...root.querySelectorAll("figure, img, svg, canvas, video")].filter((el) => {
    if (el.closest("nav, footer, button")) return false;
    if (el.parentElement && el.parentElement.closest("figure")) return false;
    if (el.tagName.toLowerCase() === "svg" && el.parentElement && el.parentElement.closest("svg")) return false;
    if (el.tagName === "FIGURE" && el.classList.contains("ltx_figure_panel")) return false;
    if (el.tagName === "IMG" && bad.test((el.currentSrc || el.src || "") + " " + (el.alt || "") + " " + el.className)) return false;
    return true;
  });
  els.forEach((el, i) => el.setAttribute("data-figshot", i));
  return els.length;
})()`;
const HIDE = `(() => { for (const e of document.querySelectorAll("body *")) { const cs = getComputedStyle(e); if ((cs.position === "fixed" || cs.position === "sticky") && !e.querySelector("[data-figshot]")) { const b = e.getBoundingClientRect(); if (b.width * b.height > 0.06 * innerWidth * innerHeight || /modal|popup|dialog|subscribe|cookie|banner|overlay/i.test(e.className + " " + e.id + " " + (e.getAttribute("role") || ""))) e.style.setProperty("visibility", "hidden", "important"); } } document.querySelectorAll("[role=dialog], dialog[open]").forEach((e) => e.style.setProperty("visibility", "hidden", "important")); document.documentElement.style.overflow = "visible"; document.body.style.overflow = "visible"; })()`;
const MEASURE = (i) => `(async () => {
  const el = document.querySelector('[data-figshot="${i}"]');
  if (!el) return null;
  // too small to be a figure: measure without scrolling, so a nearby figure's reveal animation is not used up
  const b0 = el.getBoundingClientRect();
  if (b0.width > 0 && b0.height > 0 && (b0.width < 160 || b0.height < 90)) return { w: b0.width, h: b0.height };
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const imgs = el.tagName === "IMG" ? [el] : [...el.querySelectorAll("img")];
  for (let t = 0; t < 30 && imgs.some((x) => !x.complete); t++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 80));
  const b = el.getBoundingClientRect();
  const txt = (x) => (x && x.textContent || "").replace(/\\s+/g, " ").trim();
  let cap = txt(el.querySelector && el.querySelector("figcaption")) || el.getAttribute("alt") || el.getAttribute("title") || el.getAttribute("aria-label") || "";
  if (!cap) {
    let p = el; for (let k = 0; k < 4 && p && !cap; k++) { const s = p.previousElementSibling; if (s && /^(H[1-6]|P)$/.test(s.tagName)) cap = txt(s); p = p.parentElement; }
    const n = el.nextElementSibling; if (n && n.tagName === "P") cap = (cap + " " + txt(n)).trim();
  }
  const src = el.tagName === "IMG" ? (el.currentSrc || el.src) : ((el.querySelector && el.querySelector("img")) || {}).currentSrc || "";
  // the section it sits in: the nearest heading above it in document order
  let heading = "";
  const hs = [...document.querySelectorAll("h1, h2, h3")];
  for (const x of hs) { if (x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) heading = txt(x); else break; }
  return { heading: heading.slice(0, 200), page: document.title.slice(0, 200), vx: b.left, vy: b.top, x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height, cap: cap.slice(0, 500), src, tag: el.tagName.toLowerCase(), video: el.tagName === "VIDEO" || !!(el.querySelector && el.querySelector("video")) };
})()`;

class Tab {
  constructor(port) { this.port = port; this.id = 0; this.wait = new Map(); this.on = new Map(); }
  async start() {
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), "figlib-chrome-"));
    this.proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${this.port}`, `--user-data-dir=${this.dir}`, "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required", `--window-size=${VW},${VH}`, "about:blank"], { stdio: "ignore" });
    let ws;
    for (let i = 0; i < 60 && !ws; i++) { await sleep(250); try { const t = await (await fetch(`http://127.0.0.1:${this.port}/json`)).json(); ws = t.find((x) => x.type === "page")?.webSocketDebuggerUrl; } catch {} }
    this.sock = new WebSocket(ws);
    await new Promise((r) => this.sock.addEventListener("open", r));
    this.sock.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && this.wait.has(m.id)) { this.wait.get(m.id)(m); this.wait.delete(m.id); } else if (m.method && this.on.has(m.method)) this.on.get(m.method)(m.params); });
    await this.send("Page.enable");
    await this.send("Emulation.setDeviceMetricsOverride", { width: VW, height: VH, deviceScaleFactor: 2, mobile: false });
    // the Mac runs in dark mode; cards sit on light paper
    await this.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
    this.on.set("Page.javascriptDialogOpening", () => this.send("Page.handleJavaScriptDialog", { accept: false }));
  }
  send(method, params = {}, ms = 30000) { return new Promise((r) => { const i = ++this.id; const to = setTimeout(() => { this.wait.delete(i); r({ error: "timeout" }); }, ms); this.wait.set(i, (m) => { clearTimeout(to); r(m); }); this.sock.send(JSON.stringify({ id: i, method, params })); }); }
  async ev(expr, ms = 20000) { const r = await this.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, ms); return r.result?.result?.value; }
  stop() { try { this.sock.close(); } catch {} try { this.proc.kill(); } catch {} try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch {} }
}

async function shootPage(tab, pg, work) {
  const loaded = new Promise((r) => { tab.on.set("Page.loadEventFired", r); setTimeout(r, 20000); });
  const nav = await tab.send("Page.navigate", { url: pg.url });
  if (nav.result?.errorText) return { error: nav.result.errorText, shots: [] };
  await loaded; await sleep(2500);
  const status = await tab.ev(`document.title + " | " + (document.body ? document.body.innerText.length : 0)`);
  if (/404|not found/i.test(String(status).split(" | ")[0])) return { error: "404", shots: [] };
  const n = Math.min(+(await tab.ev(MARK)) || 0, 60);
  const shots = [];
  const record = pg.kind !== "paper";
  for (let i = 0; i < n; i++) {
    const frames = [];
    if (record) {
      tab.on.set("Page.screencastFrame", (p) => { frames.push({ t: Date.now(), data: p.data }); tab.send("Page.screencastFrameAck", { sessionId: p.sessionId }); });
      await tab.send("Page.startScreencast", { format: "jpeg", quality: 75, maxWidth: VW, maxHeight: VH, everyNthFrame: 1 });
    }
    await tab.ev(HIDE);
    const r = await tab.ev(MEASURE(i));
    const ok = r && r.w >= 160 && r.h >= 90 && r.w * r.h >= 160 * 120 && r.h <= 2600;
    if (record) {
      if (ok) { const t0 = Date.now(); let last = frames.length, quiet = Date.now(); while (Date.now() - t0 < (r.video ? 4500 : 4000)) { await sleep(150); if (frames.length !== last) { last = frames.length; quiet = Date.now(); } if (!r.video && Date.now() - t0 > 1500 && Date.now() - quiet > 900) break; } }
      await tab.send("Page.stopScreencast"); tab.on.delete("Page.screencastFrame");
    }
    if (!ok) continue;
    await sleep(250);
    await tab.ev(HIDE);
    const m = await tab.ev(`(() => { const el = document.querySelector('[data-figshot="${i}"]'); const b = el.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }; })()`);
    const shot = await tab.send("Page.captureScreenshot", { format: "jpeg", quality: 85, captureBeyondViewport: true, clip: { x: m.x, y: m.y, width: m.w, height: m.h, scale: 1 } });
    if (!shot.result?.data) continue;
    // a small copy for the vision check (a quarter of the tokens)
    const thumb = await tab.send("Page.captureScreenshot", { format: "jpeg", quality: 70, captureBeyondViewport: true, clip: { x: m.x, y: m.y, width: m.w, height: m.h, scale: 0.5 } });
    let gif = null;
    if (/\.gif($|\?)/i.test(r.src)) {
      try { const g = await fetch(r.src); const b = Buffer.from(await g.arrayBuffer()); if (b.length < 15e6 && b.slice(0, 3).toString() === "GIF") gif = b.toString("base64"); } catch {}
    } else if (record && frames.length >= 4 && r.vy >= 0 && r.vy + r.h <= VH) {
      const fd = path.join(work, `rec${i}`); fs.mkdirSync(fd, { recursive: true });
      const t0 = frames[0].t; frames.forEach((f) => fs.writeFileSync(path.join(fd, `f${String(f.t - t0).padStart(6, "0")}.jpg`), Buffer.from(f.data, "base64")));
      try {
        const out = path.join(fd, "a.gif");
        const res = JSON.parse(execFileSync("python3", [path.join(HERE, "gif.py"), fd, String(r.vx), String(r.vy), String(r.w), String(r.h), String(VW), out], { encoding: "utf8", cwd: HERE }));
        if (res.animated && res.bytes < 15e6) gif = fs.readFileSync(out).toString("base64");
      } catch {}
      fs.rmSync(fd, { recursive: true, force: true });
    }
    shots.push({ jpg: shot.result.data, thumb: thumb.result?.data, gif, caption: r.cap, page: r.page, heading: r.heading, w: Math.round(r.w), h: Math.round(r.h), tag: r.tag });
  }
  return { shots, candidates: n };
}

async function person(tab, h) {
  const src = (await api(`/admin/sources/${h}`)).sources || [];
  const pages = EXTRA ? EXTRA[h] || [] : pagesOf(src);
  if (!KEEP) await api(`/admin/figlib/${h}`, { method: "DELETE" });
  const rep = { handle: h, pages: [] };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `figlib-${h}-`));
  for (const pg of pages) {
    const t0 = Date.now();
    let r;
    try { r = await Promise.race([shootPage(tab, pg, work), sleep(150000).then(() => ({ error: "page timeout", shots: [] }))]); } catch (e) { r = { error: String(e?.message || e), shots: [] }; }
    const results = [];
    const q = [...r.shots];
    await Promise.all(Array.from({ length: 3 }, async () => { while (q.length) { const s = q.shift(); const j = await api(`/admin/figlib/${h}`, { method: "POST", body: JSON.stringify({ src: pg.url, label: pg.label, kind: pg.kind, caption: s.caption, page: s.page, heading: s.heading, w: s.w, h: s.h, jpg: s.jpg, thumb: s.thumb, gif: s.gif }) }).catch((e) => ({ error: String(e) })); results.push({ keep: j.keep, dup: j.dup, gif: !!s.gif && j.keep, err: j.error, what: j.what, type: j.type }); } }));
    rep.pages.push({ url: pg.url, kind: pg.kind, error: r.error, candidates: r.candidates || 0, shot: r.shots.length, kept: results.filter((x) => x.keep).length, types: results.filter((x) => x.keep).reduce((a, x) => (a[x.type] = (a[x.type] || 0) + 1, a), {}), dup: results.filter((x) => x.dup).length, gifs: results.filter((x) => x.gif).length, errors: results.filter((x) => x.err).length, ms: Date.now() - t0, dropped: results.filter((x) => x.keep === false).map((x) => x.what).slice(0, 8) });
    console.log(h, pg.kind, pg.url.slice(0, 70), "shot", r.shots.length, "kept", rep.pages.at(-1).kept, r.error || "");
  }
  fs.rmSync(work, { recursive: true, force: true });
  rep.kept = rep.pages.reduce((a, p) => a + p.kept, 0);
  fs.writeFileSync(path.join(OUT, `${h}.json`), JSON.stringify(rep, null, 1));
  return rep;
}

const hs = fs.readFileSync(handlesFile, "utf8").split(/\s+/).filter(Boolean).filter((h) => !fs.existsSync(path.join(OUT, `${h}.json`)) && (!EXTRA || EXTRA[h]));
const queue = [...hs];
await Promise.all(Array.from({ length: +PAR }, async (_, k) => {
  const tab = new Tab(9400 + k); await tab.start();
  while (queue.length) { const h = queue.shift(); try { await person(tab, h); } catch (e) { console.error("person failed", h, String(e?.message || e)); } }
  tab.stop();
}));
console.log("done", hs.length);
