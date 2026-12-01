import { observeWorker } from "../../relink-relay/live/observability.js";
// A question in front of private and.bot sites (user, 10-16; relink, onepager, then oral, dian, news, 33, hello): "给你这个页面的人电话或微信号是多少？"
// The answers live in the GATE_ANSWERS secret (comma separated). A right answer sets a cookie for 30 days;
// changing the answers signs everyone out. The sites themselves are untouched and reached through service bindings.
// Paths that people or programs must reach without answering (card links the bot sends, APIs, MCP, OAuth callbacks,
// fonts) stay open. A site is a Worker (service binding) or a Pages site (its pages.dev address).
// Nobody gets in without answering (11-18): /__gate/known gave the cookie to any caller that sent a string shaped like a
// visitor id, so the "earlier visitor" way in is gone and those browsers answer once.
// the network's site and its open paths, the same on every host it answers on
const ONEPAGER = { site: "ONEPAGER", open: ["/d/", "/md/", "/doc/", "/api/", "/fonts/"] };
const SITES = {
  "relink.and.bot": { site: "DECK" },
  "onepager.and.bot": ONEPAGER,
  // the network's site (11-17, the user: "instagent.network如果要放这一页，应该也是"): the same question, the same open paths
  "instagent.network": ONEPAGER,
  "www.instagent.network": ONEPAGER,
  // insta.gent (11-17, the user: "insta.gent 也作为官网吧"): the same site, the same question
  "insta.gent": ONEPAGER,
  "www.insta.gent": ONEPAGER,
  // insta.moi (11-17, the user bought it as the softer address beside insta.gent): the same site, the same question
  "insta.moi": ONEPAGER,
  "www.insta.moi": ONEPAGER,
  "33.and.bot": { site: "TIV" },
  "hello.and.bot": { site: "HELLO", open: ["/api/", "/mcp"] },
  "news.and.bot": { site: "NEWS", open: ["/api/", "/oauth/"] },
  "oral.and.bot": { site: "ORAL" },
  "dian.and.bot": { site: "DIAN" },
};
// hosts that moved for good: every request goes to the same path on the new address
const MOVED = { "onepager.and.bot": "https://instagent.network" };
// paths on a moved host that are served in place, not redirected (11-23): webhooks set before the move (LoopMessage
// posts to onepager.and.bot/api/loop) follow the 308, and a redirect to another host drops their Authorization
// header, so the relay answered every iMessage/WhatsApp event since 11-17 with 401
const MOVED_KEEP = ["/api/"];
const isOpen = (cfg, p) => (cfg.open || []).some((e) => (e.endsWith("/") ? p.startsWith(e) : p === e || p.startsWith(e + "/")));

// hand the request to the site; a Pages site is fetched at its pages.dev address and its redirects are kept on this host
async function pass(req, env, cfg, u) {
  if (cfg.site) return env[cfg.site].fetch(req);
  const t = new URL(u.pathname + u.search, cfg.pages);
  const res = await fetch(new Request(t, req), { redirect: "manual" });
  const loc = res.headers.get("location");
  if (!loc) return res;
  const out = new Response(res.body, res), l = new URL(loc, t);
  if (l.host === t.host) { l.protocol = "https:"; l.host = u.host; out.headers.set("location", l.toString()); }
  return out;
}
const COOKIE = "and_gate";
const DAYS = 30;

const norm = (s) => {
  let t = String(s || "").toLowerCase().replace(/[\s\-()（）.]/g, "");
  if (/^(\+?86|0086)1\d{10}$/.test(t)) t = t.slice(-11);
  return t;
};
async function token(secret, host) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("and-gate-v2|" + host)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function cookieOf(req) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  return m ? m[1] : "";
}
const safeNext = (n) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function page(req, next, wrong) {
  const zh = /^zh/i.test(req.headers.get("accept-language") || "");
  const t = zh ? { lang: "zh-CN", ask: "给你这个页面的人，电话或微信号是多少？", go: "进入", bad: "不对，再想想。" }
    : { lang: "en", ask: "What's the phone number or WeChat ID of the person who gave you this page?", go: "Enter", bad: "Not quite. Try again." };
  const html = `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>and.bot</title><style>
:root{--bg:#fff;--ink:#111;--muted:#6e6e73;--line:rgba(0,0,0,.14);--btn:#111;--btn-ink:#fff;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#000;--ink:#f5f5f7;--muted:#a1a1a6;--line:rgba(255,255,255,.18);--btn:#f5f5f7;--btn-ink:#000;color-scheme:dark}}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif}
body{display:flex;align-items:center;justify-content:center;padding:16px}
form{width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px}
label{font-size:17px;line-height:1.45;font-weight:600}
input{height:46px;border:1px solid var(--line);border-radius:12px;padding:0 14px;font:inherit;font-size:17px;background:transparent;color:var(--ink);outline:none}
input:focus{border-color:var(--ink)}
button{height:46px;border:0;border-radius:12px;background:var(--btn);color:var(--btn-ink);font:inherit;font-size:16px;font-weight:600;cursor:pointer}
.bad{color:#e5484d;font-size:14px;margin:0}
</style></head><body><form method="post" action="/__gate">
<label for="a">${t.ask}</label>
<input id="a" name="a" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus required>
<input type="hidden" name="next" value="${esc(next)}">
${wrong ? `<p class="bad">${t.bad}</p>` : ""}<button type="submit">${t.go}</button></form>
</body></html>`;
  return new Response(html, { status: wrong ? 401 : 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}

export default observeWorker("relink-gate", {
  async fetch(req, env) {
    const u = new URL(req.url);
    // onepager.and.bot moved to instagent.network (11-16, the user: public there, every old link redirected): same path and
    // query, no question; 301 for reads, 308 for anything else so a POST stays a POST. Its /api/ stays served here
    // (MOVED_KEEP), so webhooks keep their Authorization header
    const to = MOVED[u.hostname];
    if (to && !(SITES[u.hostname] && MOVED_KEEP.some((p) => u.pathname.startsWith(p)))) {
      const t = new URL(u.pathname + u.search, to);
      return new Response(null, { status: req.method === "GET" || req.method === "HEAD" ? 301 : 308, headers: { location: t.toString(), "cache-control": "public, max-age=3600" } });
    }
    // instagent.network's front page is the project's own page, open to everyone (11-30, the user: "页面好了的话，就发布上两个域名吧"):
    // the same file www.neu.rip shows visitors; every other path stays behind the question
    if ((u.hostname === "instagent.network" || u.hostname === "www.instagent.network") && (u.pathname === "/" || u.pathname === "/index.html") && (req.method === "GET" || req.method === "HEAD")) {
      const r = await fetch("https://www.neu.rip/official/index.html", { headers: { accept: "text/html" } }).catch(() => null);
      if (r && r.ok) return new Response(r.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
    }
    const cfg = SITES[u.hostname];
    if (!cfg || (cfg.site && !env[cfg.site])) return new Response("Not found", { status: 404 });
    if (isOpen(cfg, u.pathname)) return pass(req, env, cfg, u);
    const answers = String(env.GATE_ANSWERS || "").split(",").map(norm).filter(Boolean);
    if (!answers.length) return new Response("Not available", { status: 503 });
    const good = await token(answers.join(","), u.hostname);
    const cookie = `${COOKIE}=${good}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
    // a share link that skips the question: ?t=<token> listed in the GATE_LINKS secret ({token: {host, label, until?}});
    // it sets the same cookie and drops the token from the address. Removing a token from the secret retires that link.
    const tk = u.searchParams.get("t");
    if (tk) {
      let links = {}; try { links = JSON.parse(env.GATE_LINKS || "{}"); } catch (e) { links = {}; }
      const l = Object.prototype.hasOwnProperty.call(links, tk) ? links[tk] : null;
      if (l && (l.host === u.hostname || l.host === "*") && (!l.until || Date.parse(l.until) > Date.now())) {
        u.searchParams.delete("t");
        return new Response(null, { status: 302, headers: { location: u.pathname + u.search, "set-cookie": cookie, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
      }
    }
    if (u.pathname === "/__gate" && req.method === "POST") {
      const f = await req.formData().catch(() => null);
      const a = norm(f && f.get("a")), next = safeNext(f && f.get("next"));
      if (!a || !answers.some((x) => same(a, x))) { await new Promise((r) => setTimeout(r, 700)); return page(req, next, true); }
      return new Response(null, { status: 303, headers: { location: next, "set-cookie": cookie, "cache-control": "no-store" } });
    }
    if (!same(cookieOf(req), good)) return page(req, safeNext(u.pathname + u.search), false);
    const res = await pass(req, env, cfg, u);
    if (res.status === 101 || res.webSocket) return res;   // live connections (33's wall) go through untouched
    const out = new Response(res.body, res);
    out.headers.set("cache-control", "private, no-store");
    out.headers.set("x-robots-tag", "noindex");
    return out;
  }
});
