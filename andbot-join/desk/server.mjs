// The cloud desktop's server (11-01): a normal Chromium with a screen (the Xvfb display xvfb-run gives this process),
// driven by puppeteer-core, inside a Cloudflare Container (worker.js Desk). The reader on Cloudflare sends it one page
// at a time; it reads the page with the same code the headless reader uses (../read-page.js, which runs extract.js).
//
//   POST /read {url, site, cookies, storage?}  ->  {text, title, works} | {challenge: true} | {error}
//                                        (storage, 11-04: [{origin, items}] localStorage for that origin, 即刻 on line b)
//   POST /pdf {url}                  ->  {text, pages, bytes, cut} | {error}   (11-02: a PDF over a Worker's 8 MB, a
//                                        paper with many figures: downloaded here and turned into text by pdftotext)
//   GET  /health                     ->  ok
//
// Nothing here hides that this is an automated browser: no stealth plugins, no made-up fingerprint, user agent or
// device, no captcha solving. A verification wall comes back as {challenge: true} and the reader pauses that site.
import http from "node:http";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lookup } from "node:dns/promises";
import net from "node:net";
import puppeteer from "puppeteer-core";
import { within } from "../reader-timeout.js";
import { readPage, primeStorage } from "../read-page.js";
import { logEvent, logSpan, withService, requestTrace, setLogSink } from "../../relink-relay/live/observability.js";

setLogSink(record => process.stdout.write(JSON.stringify(record) + "\n"));

const PORT = Number(process.env.PORT || 8080);
const CHROME = process.env.CHROME_PATH || "/usr/bin/chromium";
// one read at most this long, inside the reader's own 120-second limit
const READ_MS = 110000;

// one browser while the container is awake; started on the first read, started again if it went away
let browser = null, starting = null;
async function getBrowser() {
  if (browser && browser.connected) return browser;
  starting ??= puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    defaultViewport: null,
    // --no-sandbox: Chromium's own sandbox needs kernel features a container may not give; --disable-dev-shm-usage:
    // the container's /dev/shm is small. Neither changes what a site sees.
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", "--window-size=1440,1000", "--window-position=0,0"],
  }).then((b) => { browser = b; b.on("disconnected", () => { if (browser === b) browser = null; }); return b; }).finally(() => { starting = null; });
  return starting;
}

// at most TABS reads at once (11-02: the reader's lanes send different sites together), each in its own window
// profile; more wait their turn
const TABS = 2;
let busy = 0; const waiting = [];
async function queued(fn) {
  if (busy >= TABS) await new Promise((go) => waiting.push(go));
  busy++;
  try { return await fn(); } finally { busy--; waiting.shift()?.(); }
}

async function read({ url, site, page: plain, cookies, storage }) {
  const b = await within(60000, getBrowser(), "browser start");
  // a fresh profile for every read (as the headless reader opens a fresh browser): only the cookies sent with it
  const ctx = await b.createBrowserContext();
  try {
    const page = await ctx.newPage();
    const jar = (Array.isArray(cookies) ? cookies : []).filter((c) => c && c.name && c.value && c.domain);
    if (jar.length) await ctx.setCookie(...jar);
    // the line's localStorage, for its own origin only (read-page.js primeStorage)
    await primeStorage(page, storage);
    return await within(READ_MS, readPage(page, { url, site, ...plain ? { page: true } : {} }), "read");
  } finally { await ctx.close().catch(() => {}); }
}

// a PDF: at most 200 MB in, the text out (figures dropped), at most 3 MB of it. Public https addresses only, never
// this machine or a private network.
const PDF_MAX = 200 * 1024 * 1024, PDF_TEXT_MAX = 3 * 1024 * 1024;
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd])/i;
// (11-23, audit 3.7) the container's own network is not a Worker's: each hop's host is resolved and every address it
// gives must be public (IPv4-mapped IPv6 and CGNAT included); redirects are followed by hand, at most 5, each checked;
// the body is read with the cap applied as it arrives, never whole first
function privateIp(ip) {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase(), m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return privateIp(m[1]);
    return l === "::1" || l === "::" || /^f[cd]/.test(l) || /^fe[89ab]/.test(l) || l.startsWith("64:ff9b:");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127 || a === 198 && (b === 18 || b === 19);
}
async function publicHttps(u) {
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const h = u.hostname.replace(/^\[|\]$/g, "");
  if (PRIVATE.test(h) || /(^|\.)(local|internal|localhost)$/i.test(h)) return false;
  const addrs = net.isIP(h) ? [{ address: h }] : await lookup(h, { all: true }).catch(() => []);
  return addrs.length > 0 && !addrs.some((x) => privateIp(x.address));
}
async function pdf(url) {
  let u = new URL(url), r = null;
  for (let hop = 0; hop <= 5; hop++) {
    if (!await publicHttps(u)) return { error: "bad_url" };
    r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 (compatible; andbot-join reader; +https://lab.and.bot/join)", accept: "application/pdf" }, redirect: "manual", signal: AbortSignal.timeout(120000) });
    if (r.status < 300 || r.status > 399) break;
    const loc = r.headers.get("location");
    await r.body?.cancel().catch(() => {});
    if (!loc || hop === 5) return { error: "too many redirects" };
    u = new URL(loc, u);
  }
  if (!r.ok) return { error: `HTTP ${r.status}` };
  if (Number(r.headers.get("content-length") || 0) > PDF_MAX) return { error: "pdf over 200 MB" };
  const parts = [];
  let size = 0;
  for await (const c of r.body) {
    size += c.length;
    if (size > PDF_MAX) { await r.body.cancel?.().catch(() => {}); return { error: "pdf over 200 MB" }; }
    parts.push(c);
  }
  const buf = Buffer.concat(parts);
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") return { error: "not a pdf" };
  const dir = await mkdtemp(join(tmpdir(), "pdf-"));
  try {
    await writeFile(join(dir, "in.pdf"), buf);
    const out = await new Promise((ok, no) => execFile("pdftotext", ["-enc", "UTF-8", join(dir, "in.pdf"), "-"], { maxBuffer: 64 * 1024 * 1024, timeout: 90000 }, (e, so) => (e ? no(e) : ok(so))));
    const text = out.replace(/\f/g, "\n\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { text: text.slice(0, PDF_TEXT_MAX), pages: (out.match(/\f/g) || []).length, bytes: buf.length, cut: text.length > PDF_TEXT_MAX };
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
// PDFs one after another too, apart from the browser's queue
let pdfTail = Promise.resolve();
function pdfQueued(fn) { const run = pdfTail.then(fn, fn); pdfTail = run.catch(() => {}); return run; }

function send(res, status, body) {
  const s = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8" });
  res.end(s);
  return { ok: status < 400 && !body?.error, status };
}
function bodyOf(req) {
  return new Promise((ok, no) => { const parts = []; req.on("data", (c) => parts.push(c)); req.on("end", () => ok(Buffer.concat(parts).toString("utf8"))); req.on("error", no); });
}

async function handle(req, res) {
  const path = new URL(req.url, "http://desk").pathname;
  if (req.method === "GET" && path === "/health") return send(res, 200, "ok");
  if (req.method === "POST" && path === "/read") {
    let job;
    try { job = JSON.parse(await bodyOf(req)); } catch (e) { return send(res, 400, { error: "bad_json" }); }
    if (!/^https:\/\//.test(String(job && job.url || "")) || !job.site) return send(res, 400, { error: "bad_job" });
    try { return send(res, 200, await queued(() => read(job))); }
    catch (e) { return send(res, 200, { error: String(e && e.message || e).slice(0, 300) }); }
  }
  if (req.method === "POST" && path === "/pdf") {
    let job;
    try { job = JSON.parse(await bodyOf(req)); } catch (e) { return send(res, 400, { error: "bad_json" }); }
    if (!/^https:\/\//.test(String(job && job.url || ""))) return send(res, 400, { error: "bad_url" });
    try { return send(res, 200, await pdfQueued(() => pdf(job.url))); }
    catch (e) { return send(res, 200, { error: String(e && e.message || e).slice(0, 300) }); }
  }
  return send(res, 404, { error: "not_found" });
}
http.createServer((req, res) => {
  const parent = requestTrace({ headers: new Headers(req.headers) });
  withService("andbot-desk", { LOG_ENV: process.env.LOG_ENV || "production" }, () =>
    logSpan("desk.request", {}, () => handle(req, res), parent)
  ).catch(() => { if (!res.headersSent) send(res, 500, { error: "server" }); else res.end(); });
}).listen(PORT, "0.0.0.0", () => withService("andbot-desk", { LOG_ENV: process.env.LOG_ENV || "production" }, () => logEvent("desk.listening")));
