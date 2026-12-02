// The reader's lines (11-04): each line is one set of dedicated reader accounts, read with its own headless browser,
// its own cloud desktop instance and its own pace per site, so two lines read twice as many pages without either
// account going faster than one account should (the user, 11-03: "作为双线缓解读取鸭梨", "并行云浏览器和云电脑，可以增一组实例").
//
//   a: READER_COOKIES (as before, unchanged)
//   b: READER_COOKIES_B, READER_COOKIES_B_2, READER_COOKIES_B_3 (shards, merged by platform), and READER_STORAGE_B
//      (localStorage, put in per origin before the page's own scripts run: 即刻 keeps its login there). Added by Qi on
//      11-03; 少数派 is left out of this line.
//
// Only structure ever leaves this file (lineShape): which sites, how many cookies, their names, which storage keys.
// Never a value.
import { SITES } from "./sites.js";

export const LINES = {
  a: { cookies: ["READER_COOKIES"], storage: [], skip: [], desk: "reader" },
  b: { cookies: ["READER_COOKIES_B", "READER_COOKIES_B_2", "READER_COOKIES_B_3"], storage: ["READER_STORAGE_B"], skip: ["sspai"], desk: "reader-b" },
};
const fake = (env) => env.READER_FAKE === "1";
const DOMAIN = Object.fromEntries(Object.entries(SITES).map(([k, s]) => [k, s.domain]));
// the Chinese sites are also tried without a login (10-28); a login wall or check there pauses the site like any other
export const NO_LOGIN = Object.keys(SITES).filter((k) => SITES[k].generic || SITES[k].nologin);
// what an export may call a site instead of its key
const ALIAS = { twitter: "x", xhs: "xiaohongshu", rednote: "xiaohongshu", "小红书": "xiaohongshu", "即刻": "jike", okjike: "jike", "微博": "weibo", "知乎": "zhihu", "豆瓣": "douban", "抖音": "douyin", "掘金": "juejin", "雪球": "xueqiu", bili: "bilibili", "b站": "bilibili", "哔哩哔哩": "bilibili", google: "scholar", "少数派": "sspai" };

// which site a cookie domain, a host or an origin belongs to: the site whose hosts or cookie domain it is under
export function siteOfDomain(d) {
  let host = String(d || "").trim().toLowerCase();
  try { if (/^https?:\/\//.test(host)) host = new URL(host).hostname; } catch (e) { /* as it is */ }
  host = host.replace(/^\./, "").replace(/[/:].*$/, "");
  if (!host.includes(".")) return null;
  return Object.keys(SITES).find((k) => {
    const s = SITES[k], dom = String(s.domain || "").replace(/^\./, "");
    return s.hosts.some((h) => host === h || host.endsWith("." + h) || h.endsWith("." + host)) || (dom && (host === dom || host.endsWith("." + dom)));
  }) || null;
}
const siteOfKey = (k) => { const s = String(k || "").trim(), l = s.toLowerCase(); return SITES[l] ? l : ALIAS[l] || ALIAS[s] || siteOfDomain(s); };

// "a=1; b=2" (a Cookie header copied from the browser) as cookies
const headerCookies = (s) => String(s).split(/;\s*/).map((p) => { const i = p.indexOf("="); return i > 0 ? { name: p.slice(0, i).trim(), value: p.slice(i + 1).trim() } : null; }).filter((c) => c && c.name);
// a Netscape cookies.txt (curl, "Get cookies.txt"): domain, subdomains, path, secure, expiry, name, value, by tabs
function netscape(raw) {
  const out = [];
  for (const line of String(raw).split("\n")) {
    const l = line.replace(/^#HttpOnly_/, "");
    if (!l.trim() || l.startsWith("#")) continue;
    const f = l.split("\t");
    if (f.length < 7) continue;
    out.push({ domain: f[0], path: f[2] || "/", secure: /^true$/i.test(f[3]), ...Number(f[4]) > 0 ? { expirationDate: Number(f[4]) } : {}, name: f[5], value: f[6].replace(/\r$/, ""), httpOnly: line.startsWith("#HttpOnly_") });
  }
  return out;
}
// the cookies of one site's entry: a list, {name: value}, a Cookie header, or {cookies: [...]}
function entryCookies(v) {
  if (Array.isArray(v)) return v.filter((c) => c && typeof c === "object");
  if (typeof v === "string") return headerCookies(v);
  if (v && typeof v === "object") {
    if (Array.isArray(v.cookies)) return v.cookies;
    if (typeof v.cookie === "string") return headerCookies(v.cookie);
    return Object.entries(v).filter(([, x]) => typeof x === "string" || typeof x === "number").map(([name, value]) => ({ name, value: String(value) }));
  }
  return [];
}

// one secret's text as {jar: {site: [cookie]}, origins: [{origin, items}], other, format}: the operator's own format
// ({site: [cookies]}), a Cookie-Editor / EditThisCookie list, Playwright's storageState, {domain: [...]}, cookies.txt
export function parseSecret(raw) {
  const out = { jar: {}, origins: [], other: 0, otherDomains: [], format: "" };
  const add = (site, list, fallbackDomain) => {
    for (const c of list) {
      if (!c || !c.name) continue;
      const s = site || siteOfDomain(c.domain || fallbackDomain);
      if (!s) { out.other++; if (c.domain && !out.otherDomains.includes(c.domain) && out.otherDomains.length < 10) out.otherDomains.push(c.domain); continue; }
      (out.jar[s] ||= []).push(c);
    }
  };
  const text = String(raw || "").trim();
  if (!text) return out;
  let j;
  try { j = JSON.parse(text); }
  catch (e) {
    const ns = netscape(text);
    out.format = ns.length ? "cookies.txt" : "unreadable";
    add(null, ns);
    return out;
  }
  if (Array.isArray(j)) { out.format = "list"; add(null, j); return out; }
  if (!j || typeof j !== "object") { out.format = typeof j; return out; }
  if (Array.isArray(j.cookies) || Array.isArray(j.origins)) {
    out.format = "storageState";
    add(null, j.cookies || []);
    for (const o of j.origins || []) if (o && o.origin) out.origins.push({ origin: o.origin, items: itemsOf(o.localStorage) });
    return out;
  }
  out.format = "bySite";
  for (const [k, v] of Object.entries(j)) {
    const site = siteOfKey(k);
    if (!site) { const n = entryCookies(v).length; out.other += n; if (n && out.otherDomains.length < 10) out.otherDomains.push(k.slice(0, 40)); continue; }
    add(site, entryCookies(v), /\./.test(k) ? k : DOMAIN[site]);
  }
  return out;
}

// localStorage as {key: value}, from {k: v} or [{name, value}] (storageState) or [{key, value}]
function itemsOf(v) {
  if (Array.isArray(v)) return Object.fromEntries(v.filter((x) => x && (x.name || x.key)).map((x) => [String(x.name || x.key), typeof x.value === "string" ? x.value : JSON.stringify(x.value)]));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? x : JSON.stringify(x)]));
  return {};
}
// the origin a site's storage goes to when the export names only the site: where its profile pages are
const originOf = (site) => { const h = SITES[site].hosts; return "https://" + (h.find((x) => /^(www|web)\./.test(x)) || "www." + h[0]); };

// one storage secret as [{site, origin, items}]: storageState, {origin: {k: v}}, {site: {k: v}}, {site: {origin, localStorage}}
export function parseStorage(raw) {
  const text = String(raw || "").trim(), out = [];
  if (!text) return { list: out, format: "" };
  let j; try { j = JSON.parse(text); } catch (e) { return { list: out, format: "unreadable" }; }
  const push = (origin, items, site) => {
    let o = String(origin || ""); try { o = new URL(o).origin; } catch (e) { return; }
    const s = site || siteOfDomain(o);
    if (s && Object.keys(items).length) out.push({ site: s, origin: o, items });
  };
  if (Array.isArray(j)) { for (const o of j) if (o && o.origin) push(o.origin, itemsOf(o.localStorage || o.items)); return { list: out, format: "list" }; }
  if (!j || typeof j !== "object") return { list: out, format: typeof j };
  if (Array.isArray(j.origins)) { for (const o of j.origins) if (o && o.origin) push(o.origin, itemsOf(o.localStorage)); return { list: out, format: "storageState" }; }
  for (const [k, v] of Object.entries(j)) {
    if (/^https?:\/\//.test(k)) { push(k, itemsOf(v)); continue; }
    const site = siteOfKey(k);
    if (!site) continue;
    if (v && typeof v === "object" && !Array.isArray(v) && (v.origin || v.localStorage || v.items)) push(v.origin || originOf(site), itemsOf(v.localStorage || v.items), site);
    else push(originOf(site), itemsOf(v), site);
  }
  return { list: out, format: "bySite" };
}

// a line's cookies and storage, its shards merged by platform: the same cookie (name, domain, path) in a later shard
// replaces the earlier one; a site the line leaves out (少数派 on line b) is dropped
function loadLine(env, line) {
  const def = LINES[line], jar = {}, storage = {}, parts = [];
  for (const name of def.cookies) {
    const raw = env[name];
    if (!raw) { parts.push({ secret: name, set: false }); continue; }
    const p = parseSecret(raw);
    parts.push({ secret: name, set: true, format: p.format, length: String(raw).length, sites: Object.keys(p.jar), ...p.other ? { other: p.other, otherDomains: p.otherDomains } : {}, ...p.origins.length ? { storageOrigins: p.origins.length } : {} });
    for (const [site, list] of Object.entries(p.jar)) {
      const m = (jar[site] ||= new Map());
      for (const c of list) m.set(`${c.name}|${c.domain || ""}|${c.path || "/"}`, c);
    }
    for (const o of p.origins) { const s = siteOfDomain(o.origin); if (s && Object.keys(o.items).length) (storage[s] ||= []).push(o); }
  }
  for (const name of def.storage) {
    const raw = env[name];
    if (!raw) { parts.push({ secret: name, set: false }); continue; }
    const p = parseStorage(raw);
    parts.push({ secret: name, set: true, format: p.format, length: String(raw).length, sites: [...new Set(p.list.map((x) => x.site))] });
    for (const o of p.list) (storage[o.site] ||= []).push({ origin: o.origin, items: o.items });
  }
  const cookies = {};
  for (const [site, m] of Object.entries(jar)) if (!def.skip.includes(site)) cookies[site] = [...m.values()];
  for (const s of def.skip) delete storage[s];
  return { cookies, storage, parts };
}
// parsed once per isolate and secret text (the cron reads every few seconds while a run lasts)
const cache = new Map();
function lineOf(env, line) {
  const def = LINES[line]; if (!def) return { cookies: {}, storage: {}, parts: [] };
  const key = line + "\u0000" + [...def.cookies, ...def.storage].map((n) => String(env[n] || "")).join("\u0000") + "\u0000" + (fake(env) ? 1 : 0);
  let v = cache.get(key);
  // only this line's older entry goes: clearing all made two lines read in turn parse their secrets every time
  if (!v) { v = loadLine(env, line); for (const k of cache.keys()) if (k.startsWith(line + "\u0000")) cache.delete(k); cache.set(key, v); }
  return v;
}

// the lines that have anything: a, and b once any of its secrets is there
export const activeLines = (env) => Object.keys(LINES).filter((l) => l === "a" || [...LINES[l].cookies, ...LINES[l].storage].some((n) => env[n]));
// the sites a line is logged in on: at least one cookie with a value, or (即刻) storage for it
export function loginSites(env, line = "a") {
  const { cookies, storage } = lineOf(env, line);
  return Object.keys(SITES).filter((s) => (cookies[s] || []).some((c) => c && c.name && c.value) || (storage[s] || []).length);
}
// the sites only the local reader opens (11-06, the user: "Linking 的就直接接过来读，直接接到本地。老的那个肯定不行了，也不要
// 去读了，把它直接停掉"): LinkedIn revokes a login used from the cloud (11-05: both lines' li_at, and the account was signed
// out in the person's own browser too), so no cloud line opens it; its pages wait in the queue for the Mac's Tabbit
// (reader-local/backfill.mjs, POST /reader/next {local, sites}). READER_LOCAL_SITES="linkedin,…" ("-" for none)
export function localSites(env) {
  const v = env?.READER_LOCAL_SITES;
  if (v === "-") return [];
  return String(v || "linkedin").split(",").map((s) => s.trim()).filter((s) => SITES[s]);
}
// what a line reads: its logged-in sites; line a also reads, as a visitor, the sites that need no login and that no
// other line is logged in on (a visitor's reads stay on one line, at one pace); never a local-only site
export function lineSites(env, line = "a") {
  const own = new Set(localSites(env)), mine = (l) => l.filter((s) => !own.has(s));
  if (line !== "a") return mine(loginSites(env, line));
  if (fake(env)) return mine(Object.keys(SITES));
  const elsewhere = new Set(activeLines(env).filter((l) => l !== "a").flatMap((l) => loginSites(env, l)));
  return mine([...new Set([...loginSites(env, "a"), ...NO_LOGIN.filter((s) => !elsewhere.has(s))])]);
}
// the visitor sites line a gave to another line, each with the lines it waits on: line a reads one as a visitor again
// while every line logged in there rests on it (an expired login asked for verification), so the site is never left
// unread for 12 hours (reader-queue.js leaseJob o.backup)
export function backupSites(env, line = "a") {
  if (line !== "a" || fake(env)) return {};
  const out = {};
  for (const l of activeLines(env)) if (l !== "a") for (const s of loginSites(env, l)) if (NO_LOGIN.includes(s) && !loginSites(env, "a").includes(s)) (out[s] ||= []).push(l);
  return out;
}
// every site some line reads
export const allSites = (env) => [...new Set(activeLines(env).flatMap((l) => lineSites(env, l)))];

// the cookies for one site on one line, as puppeteer's setCookie takes them (the defaults in docs/READER-COOKIES.md)
export function lineCookies(env, site, line = "a") {
  if (fake(env)) return [];
  return (lineOf(env, line).cookies[site] || []).filter((c) => c && c.name && c.value).map((c) => ({
    name: String(c.name), value: String(c.value), domain: c.domain || c.host || DOMAIN[site], path: c.path || "/", secure: c.secure !== false, httpOnly: !!c.httpOnly,
    ...(c.expirationDate || c.expires) && Number(c.expirationDate || c.expires) > 0 ? { expires: Number(c.expirationDate || c.expires) } : {}
  }));
}
// the localStorage for one site on one line: [{origin, items}]
export function lineStorage(env, site, line = "a") {
  if (fake(env)) return [];
  return (lineOf(env, line).storage[site] || []).map((o) => ({ origin: o.origin, items: { ...o.items } }));
}

// a line's shape, never a value: each secret (set, format, sites in it), and per site the cookie names, which have a
// value, and the storage origins with their key names
export function lineShape(env, line = "a") {
  const { cookies, storage, parts } = lineOf(env, line);
  const perSite = {};
  for (const [s, list] of Object.entries(cookies)) perSite[s] = { count: list.length, names: list.map((c) => c.name), filled: list.filter((c) => c && c.value).map((c) => c.name) };
  for (const [s, list] of Object.entries(storage)) (perSite[s] ||= {}).storage = list.map((o) => ({ origin: o.origin, keys: Object.keys(o.items) }));
  return { secrets: parts, loginSites: loginSites(env, line), reads: lineSites(env, line), desk: LINES[line].desk, ...LINES[line].skip.length ? { skips: LINES[line].skip } : {}, perSite };
}
export const linesShape = (env) => Object.fromEntries(activeLines(env).map((l) => [l, lineShape(env, l)]));
