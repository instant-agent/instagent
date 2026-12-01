// One site's login cookies swapped into the reader's cookie file, the other sites left as they are (11-05: line a's
// LinkedIn li_at got a redirect loop; READER_COOKIES holds ten sites, so a LinkedIn-only file would sign out the rest).
//
//   node cookie-merge.mjs linkedin <export>      writes ~/.config/relink/reader_cookies.new.json, prints names only
//
// <export> may be: a cookies.txt (Netscape, "Get cookies.txt"), a JSON array (Cookie-Editor's export), or a Cookie
// header copied from DevTools ("li_at=…; JSESSIONID=…"). Only cookies of that site's domain are kept. No value is
// ever printed. Then:  cd andbot-join && npx wrangler secret put READER_COOKIES < ~/.config/relink/reader_cookies.new.json
import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";

const [site, file] = process.argv.slice(2);
const DOMAIN = { linkedin: "linkedin.com", x: "x.com", instagram: "instagram.com", xiaohongshu: "xiaohongshu.com" };
if (!site || !file || !DOMAIN[site]) { console.error("usage: node cookie-merge.mjs <linkedin|x|instagram|xiaohongshu> <export file>"); process.exit(2); }
const CFG = process.env.HOME + "/.config/relink/", CUR = CFG + "reader_cookies.json", NEW = CFG + "reader_cookies.new.json";
const raw = readFileSync(file, "utf8").trim(), dom = DOMAIN[site];

let list = [];
if (raw.startsWith("[")) list = JSON.parse(raw).map((c) => ({ name: c.name, value: c.value, domain: c.domain || "." + dom, path: c.path || "/", secure: c.secure !== false, httpOnly: !!c.httpOnly, ...c.expirationDate ? { expirationDate: c.expirationDate } : {} }));
else if (/\t/.test(raw)) {
  for (const line of raw.split("\n")) {
    const l = line.replace(/^#HttpOnly_/, "");
    if (!l.trim() || l.startsWith("#")) continue;
    const f = l.split("\t");
    if (f.length >= 7) list.push({ domain: f[0], path: f[2] || "/", secure: /^true$/i.test(f[3]), ...Number(f[4]) > 0 ? { expirationDate: Number(f[4]) } : {}, name: f[5], value: f[6].replace(/\r$/, ""), httpOnly: line.startsWith("#HttpOnly_") });
  }
} else list = raw.replace(/^cookie:\s*/i, "").split(/;\s*/).map((p) => { const i = p.indexOf("="); return i > 0 ? { name: p.slice(0, i).trim(), value: p.slice(i + 1).trim(), domain: "." + dom, path: "/", secure: true } : null; }).filter(Boolean);

list = list.filter((c) => c && c.name && c.value && String(c.domain || "").replace(/^\./, "").endsWith(dom));
const need = { linkedin: ["li_at", "JSESSIONID"], x: ["auth_token", "ct0"], instagram: ["sessionid"], xiaohongshu: ["web_session", "a1"] }[site];
const missing = need.filter((n) => !list.some((c) => c.name === n));
if (missing.length) { console.error(`not merged: ${site} needs ${missing.join(", ")}; the export has ${list.map((c) => c.name).join(", ") || "nothing for " + dom}`); process.exit(1); }

const cur = JSON.parse(readFileSync(CUR, "utf8"));
const before = Array.isArray(cur[site]) ? cur[site].map((c) => c.name) : Object.keys(cur[site] || {});
cur[site] = list;
if (!existsSync(CUR + ".bak-1105")) copyFileSync(CUR, CUR + ".bak-1105");
writeFileSync(NEW, JSON.stringify(cur), { mode: 0o600 });
console.log(`${site}: ${before.join(", ") || "none"}  ->  ${list.map((c) => c.name).join(", ")}`);
console.log(`other sites unchanged: ${Object.keys(cur).filter((k) => k !== site).join(", ")}`);
console.log(`written ${NEW} (${JSON.stringify(cur).length} bytes); the old file is kept as reader_cookies.json.bak-1105`);
