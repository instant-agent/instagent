import { loopOptin } from "../loop-optin.js";
import { observeWorker, createLogger, logEvent } from "../../relink-relay/live/observability.js";
const projectLog = createLogger("instagent-neurips-agent", "relink-onepager/neurips-site/worker.js");
// www.neu.rip (11-18): the NeurIPS 2026 chat window, built like aie.and.bot (../aie-site/worker.js), in the neurips-2026
// node. /api/* goes to the relay; /pc/* reads the NeurIPS public context library (D1, read only) for the schedule on the
// page; the bare domain goes to www.
const RELAY_HOST = "relink-relay.luckily-app.workers.dev";
const STAGING_HOST = "relink-relay-staging.luckily-app.workers.dev";
const NOINDEX = { "x-robots-tag": "noindex, nofollow" };
// Paper titles carry the programme's LaTeX ("$\alpha$Depth", "$\mathbf{D^{3}S^{2}}$"): shown as plain text everywhere this
// site sends a title (11-29 walk 6.9). Greek and common symbols become their characters, ^/_ digits super/subscripts,
// font commands keep their argument, anything else loses its backslash; only the $…$ parts are touched
const TEXSYM = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", infty: "∞", times: "×", cdot: "·", pm: "±", leq: "≤", geq: "≥", le: "≤", ge: "≥", neq: "≠", approx: "≈", sim: "~", to: "→", rightarrow: "→", leftarrow: "←", ell: "ℓ", partial: "∂", nabla: "∇", sum: "Σ", prod: "Π", in: "∈", circ: "∘", star: "*", ldots: "…", dots: "…", sqrt: "√", log: "log", exp: "exp", max: "max", min: "min" };
const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "+": "⁺", "-": "⁻", n: "ⁿ", i: "ⁱ" };
const SUB = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉", "+": "₊", "-": "₋" };
const scriptOf = (t, map, mark) => [...t].every((c) => map[c]) ? [...t].map((c) => map[c]).join("") : mark + t;
export function texPlain(s) {
  const one = (m) => {
    let t = m.replace(/\^\{([^{}]*)\}|\^(\w)/g, (x, a, b) => scriptOf(a ?? b, SUP, "^"));
    t = t.replace(/_\{([^{}]*)\}|_(\w)/g, (x, a, b) => scriptOf(a ?? b, SUB, "_"));
    for (let i = 0; i < 4; i++) t = t.replace(/\\(?:mathbf|mathrm|mathit|mathcal|mathbb|mathsf|mathtt|boldsymbol|textbf|textit|text|textrm|operatorname|bm|emph)\s*\{([^{}]*)\}/g, "$1");
    t = t.replace(/\\([A-Za-z]+)/g, (x, k) => TEXSYM[k] ?? k);
    return t.replace(/[{}]/g, "").replace(/\\[,;:! ]/g, " ").replace(/~/g, " ");
  };
  return String(s).replace(/\$([^$]{1,200})\$/g, (x, m) => one(m));
}
const plainTitles = (v, d = 0) => {
  if (d > 6 || !v || typeof v !== "object") return v;
  if (Array.isArray(v)) { for (const x of v) plainTitles(x, d + 1); return v; }
  for (const k of Object.keys(v)) { if (k === "title" && typeof v[k] === "string" && v[k].includes("$")) v[k] = texPlain(v[k]); else if (v[k] && typeof v[k] === "object") plainTitles(v[k], d + 1); }
  return v;
};
const json = (d, extra = {}, status = 200) => new Response(JSON.stringify(plainTitles(d)), { status, headers: { "content-type": "application/json; charset=utf-8", ...NOINDEX, ...extra } });

import { LUMA } from "./luma.js";
import { inviteeApi, inviteeForMe, inviteeIdOf, inviteeOn, testenvOf } from "./invitee.js";
import { PROFILES, profileHost, HANDLE_DOMAINS, SITE_HOSTS, OWN_PAGES } from "./profiles.js";
import { limitUiRows, parseBatch, readReport, readUiBody, rollupAndPrune, writeRows } from "./ui-events.js";

export default observeWorker("instagent-neurips-agent", {
  async fetch(req, env, ctx) {
    try {
      if (env.INTERCONTEXT_NETWORK === "off") return await localSite(req, env, ctx);
      return await siteFetch(req, env, ctx);
    } catch (error) {
      if (!(error instanceof ProfileUnavailable)) throw error;
      const headers = { "cache-control": "no-store" };
      if (new URL(req.url).pathname.startsWith("/api/")) return json({ error: "profile_check_unavailable" }, headers, 503);
      return new Response("Profile temporarily unavailable. Please try again.", { status: 503, headers: { ...headers, ...NOINDEX, "content-type": "text/plain; charset=utf-8" } });
    }
  },
  async scheduled(controller, env) {
    if (env.UI) await rollupAndPrune(env.UI, controller.scheduledTime);
  },
});

// Keep browser cookies on the local site. Only an exact local Origin is translated
// to the virtual site origin that the relay already verifies.
async function localSite(req, env, ctx) {
  const local = new URL(req.url);
  const personal = local.hostname.match(/^([a-z][a-z0-9-]{1,39})\.localhost$/);
  if (!personal && !["localhost", "127.0.0.1", "[::1]"].includes(local.hostname)) return new Response("Unknown local site", { status: 404 });
  const origin = req.headers.get("origin");
  if (req.method === "POST" && local.pathname === "/api/identity/session" && origin !== local.origin) {
    logEvent("web.session_origin.rejected", {
      http_method: "POST",
      http_route: "/api/identity/session",
      status: 403,
      reason: origin === null ? "origin_missing" : origin === "null" ? "origin_opaque" : "origin_mismatch",
    }, "warn");
  }
  if (origin && origin !== local.origin) return new Response("Unexpected origin", { status: 403 });
  if (req.method === "POST" && local.pathname.startsWith("/api/identity/") && origin !== local.origin) {
    return json({ ok: false, error: "forbidden_origin" }, { "cache-control": "no-store" }, 403);
  }
  if (local.hostname === "connect.localhost") return env.CONNECT_HTTP.fetch(req);
  const path = local.pathname;
  if (/^\/(?:pc\/(?:look|person(?:\/|$))|peer$|api\/(?:conn(?:\/|$)|hf\/|invitee\/|intro$|viewed$|shown$|gathers$)|[it]\/|official(?:\/|$)|admin\/)/.test(path)) return new Response("Network unavailable", { status: 404 });
  if (path === "/bind" || path.startsWith("/bind/")) {
    if (!env.LOCAL_CHAT_SITE) return new Response("Local bind page unavailable", { status: 503 });
    return env.LOCAL_CHAT_SITE.fetch(req);
  }
  if (path === "/mcp" || /^\/(?:mcp|a|a2a|f)\//.test(path)) return env.RELAY.fetch(req);
  if (local.hostname === "lab.localhost") {
    const url = new URL(req.url);
    url.protocol = "https:";
    url.host = "lab.and.bot";
    url.port = "";
    const h = new Headers(req.headers);
    if (origin) h.set("origin", url.origin);
    return env.LOCAL_CHAT_SITE.fetch(new Request(new Request(url, req), { headers: h }));
  }
  if (personal && path === "/.well-known/agent-card.json") {
    return env.RELAY.fetch(new Request(new URL("/a/" + personal[1] + path, local), req));
  }
  if (path === "/agent.md") {
    return env.ASSETS.fetch(new Request(new URL("/personal-agent.md", local), req));
  }
  const u = new URL(req.url);
  u.protocol = "https:";
  u.host = (personal ? personal[1] : "www") + ".neu.rip";
  u.port = "";
  const headers = new Headers(req.headers);
  if (origin) headers.set("origin", u.origin);
  const adapted = new Request(new Request(u, req), { headers });
  const result = await siteFetch(adapted, env, ctx, local);
  const out = new Headers(result.headers);
  const location = out.get("location");
  if (location) {
    const target = new URL(location, u);
    const host = target.hostname.match(/^([a-z][a-z0-9-]*)\.neu\.rip$/);
    if (host) {
      const base = new URL(local.origin);
      base.hostname = host[1] === "www" ? "localhost" : host[1] + ".localhost";
      out.set("location", base.origin + target.pathname + target.search + target.hash);
    }
  }
  if (/text\/html/i.test(out.get("content-type") || "")) {
    out.set("content-security-policy", "connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'self'");
  }
  return new Response(result.body, { status: result.status, headers: out });
}

async function siteFetch(req, env, ctx, local) {
    const u = new URL(req.url);
    if (u.hostname === "neu.rip") { u.hostname = "www.neu.rip"; return Response.redirect(u.toString(), 301); }
    // the wildcard route (*.neu.rip/*) also meets the zone's other names (img.neu.rip, R2's pictures): anything but www and a
    // handle goes on to its own origin untouched
    const lab = u.hostname.toLowerCase().match(/^([a-z0-9-]+)\.([a-z0-9.-]+)$/);
    if (lab && lab[1] !== "www" && SITE_HOSTS.has(lab[1]) && HANDLE_DOMAINS.includes(lab[2])) return env.INTERCONTEXT_NETWORK === "off" ? new Response("Unknown local site", { status: 404 }) : fetch(req);
    // their own page, as it is, on their address (profiles.js OWN_PAGES): every path from that origin, nothing of ours added;
    // <handle>.neu.rip keeps the scene page
    // on <handle>.neu.rip only the home path is their page (11-30, the user: peng.neu.rip shows i.and.bot too, "好的"): the owner's
    // links (/i/, /o/, /t/), /context, /api and the rest stay ours, so the settings are still reached there
    // the owner on their own address gets the site, never their visitors' page (12-01, the user: "如果我自己进的话，应该进网页页面吧"):
    // their own links (/i/, /o/, /t/) are always ours, and a browser holding their invitation sees the site on every path
    const ownLinks = /^\/(?:i|o|t)\//.test(u.pathname);
    let ownPage = lab && HANDLE_DOMAINS.includes(lab[2]) && Object.hasOwn(OWN_PAGES, lab[1]) && !ownLinks && (lab[2] !== "neu.rip" || u.pathname === "/" || u.pathname === "/index.html") ? OWN_PAGES[lab[1]] : null;
    if (ownPage && env.INVITE_KEY && /(?:^|;\s*)nr_inv=/.test(req.headers.get("cookie") || "")) {
      let me = null; try { me = await invited(req, env); } catch { me = null; }
      if (me && me.kind === "h" && me.handle === lab[1]) ownPage = null;
    }
    if (ownPage && env.INTERCONTEXT_NETWORK !== "off") return ownPageFetch(req, u, ownPage);
    const hh = profileHostOf(env, u);
    if (hh || u.hostname === "www.neu.rip") {
      if (u.pathname === "/api/ui") return uiCollect(req, env, ctx, u, hh);
      if (u.pathname === "/admin/ui-events") return uiReport(req, env, u);
    }
    // any handle's own address (walk 1.3): one the relay does not have goes to www, the path kept
    // read where this browser lives (a /t/ browser: the test relay), not only the site's default (11-30, the release session: after
    // the switch to production, visits to staging-only handles became a stream of 404 profile+card reads on production)
    // a production invitation (/i/<token>) is production whatever this browser was switched to (12-01: shaoxuan's /i/ link, opened
    // in a browser still holding nr_env=test, was sent on by the test relay's records to qsx.neu.rip, then to www, and ended at
    // /?invite=bad): the switch is not read for it, and the page it opens takes the switch off (below)
    const prodDoor = /^\/i\/[A-Za-z0-9_.-]{4,160}$/.test(u.pathname);
    if (hh && !u.pathname.startsWith("/api/") && !await profileOf(env, hh, !prodDoor && !!(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || "")) || testDefault(env))) return new Response(null, { status: 302, headers: { location: `https://www.neu.rip${u.pathname}${u.search}`, "cache-control": "no-store", ...NOINDEX } });
    // a page's own error, to the log (12-01: the settings page failed on one phone and nobody could see why); text only, cut short
    if (u.pathname === "/clog" && req.method === "POST") {
      const t = (await req.text().catch(() => "")).slice(0, 2000);
      // kept in the site's own D1 (the shared logger keeps no free text): the error, the path, the page's key names; two days
      if (t && env.OPENS) ctx.waitUntil((async () => {
        await env.OPENS.prepare("CREATE TABLE IF NOT EXISTS clog (at TEXT, host TEXT, ua TEXT, t TEXT)").run();
        await env.OPENS.prepare("INSERT INTO clog (at, host, ua, t) VALUES (?, ?, ?, ?)").bind(new Date().toISOString(), u.hostname, String(req.headers.get("user-agent") || "").slice(0, 200), t).run();
        await env.OPENS.prepare("DELETE FROM clog WHERE at < ?").bind(new Date(Date.now() - 2 * 864e5).toISOString()).run();
      })().catch((e) => projectLog.error("clog", 85, e)));
      return new Response(null, { status: 204 });
    }
    if (u.pathname === "/im/optin") return loopOptin(req, u, env.RELAY, RELAY_HOST);
    // a one-time owner link from the person's own chat (11-30, the user: "想设置下我" gave peng.neu.rip/context, which opened
    // as a visitor): /o/<t|p><code> starts a session with that relay (t = test environment), spends the code there
    // (/identity/ownlink binds the session to the bot), forgets what this browser held for anyone else, and opens /context
    const ol = u.pathname.match(/^\/o\/([tp])([a-f0-9]{24})$/);
    if (ol) return ownerLink(req, env, u, ol[1] === "t", ol[2]);
    // a file someone's agent handed over (relay context/file-share.js): /f/<token> from production, /fs/<token> from the test
    // environment, whose token only that relay can open; GET only, nothing of the visitor's goes with it
    const fl = u.pathname.match(/^\/(f|fs)\/([\w-]{40,1200})$/);
    if (fl && (req.method === "GET" || req.method === "HEAD")) {
      const st = fl[1] === "fs";
      return (st ? env.STAGING : env.RELAY).fetch(new Request(`https://${st ? STAGING_HOST : RELAY_HOST}/f/${fl[2]}`, { method: req.method }));
    }
    // by invitation (11-19): /i/<token> is one person's link. A good one is kept in a cookie and answers with the page
    // itself (no second trip; the page takes the token out of the address bar); a bad one goes to the door
    if (u.pathname === "/admin/invite-opens") return inviteOpens(req, env, u);
    const im = u.pathname.match(/^\/i\/([A-Za-z0-9_.-]{4,160})$/);
    // the test switch, as aie.and.bot/t/<code> (11-20, the user: "staging 的环境刚才配好了，你又不给我在 staging 里面进它这个 bot
    // 去测试的链接"): /t/<TESTENV_CODE> marks this browser, whose chat then goes to the relay's test environment with the
    // code added here; /t/off ends it; a wrong code is not found
    // one address for both (11-22, the user again: "你生成的地址就用正常地址，然后只是加 token，我就可以以你本人身份进入就完了呀"):
    // /t/<code>/<invite token> switches to the test environment and opens as that person in one hop; a bad code is not found,
    // a bad token goes to the door as /i/ does
    // a fresh start for one account on the test relay (11-22, the user: "清空之前对话，重新进入 yusen 或某个账户"):
    // /t/<code>/reset/<invite token> forgets this browser's session with the test relay (a new contact there, so an empty
    // chat; the account's own bot and its claim are kept, the claim moves to the new contact on the first visit) and
    // everything the page kept on the device, then opens as that account for the first time. Never production: the code
    // must be the test environment's
    // the simulator's link (11-28, staging模拟器 §1): /t/…?m=sim lands on /?m=sim, where the page asks the relay for simulation
    // mode once its session exists; a plain /t/… link lands on / and never switches anyone
    const home = u.searchParams.get("m") === "sim" ? "/?m=sim" : "/";
    // An invitation is one person's. A browser that comes with another one than it holds, or with none while it has a
    // session (someone who joined here by a code typed in the chat), starts as a new visit: the session with the relay
    // and what the page kept on the device go, whichever form the link has (11-29, the user's own guest invitation
    // opened in a browser that had been another account: six Mutuals and requests about that account's work before a
    // word was said, and its simulation clock at day one 16:00; only the short /t/<token> form started fresh)
    const heldInv = ((req.headers.get("cookie") || "").match(/(?:^|;\s*)nr_inv=([A-Za-z0-9_.-]{4,160})/) || [])[1] || "";
    const otherVisit = (tok) => heldInv ? heldInv !== tok : /(?:^|;\s*)__Host-andbot_session=[^;]/.test(req.headers.get("cookie") || "");
    const fresh = (tok, { test = true, to = home } = {}) => {
      const h = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", ...NOINDEX });
      h.append("set-cookie", "__Host-andbot_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
      if (test) h.append("set-cookie", "nr_env=test; Path=/; Max-Age=604800; Secure; HttpOnly; SameSite=Lax");
      // a production invitation takes a switched browser off the test relay (see prodDoor)
      else if (/(?:^|;\s*)nr_env=/.test(req.headers.get("cookie") || "")) h.append("set-cookie", "nr_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
      h.append("set-cookie", `nr_inv=${tok}; Path=/; Max-Age=5184000; HttpOnly; Secure; SameSite=Lax`);
      h.append("set-cookie", `nr_tg=${TGEN}; Path=/; Max-Age=5184000; HttpOnly; Secure; SameSite=Lax`);
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>neu.rip</title><script>try{Object.keys(localStorage).forEach(function(k){if(/^nr[-_]/.test(k))localStorage.removeItem(k)});sessionStorage.clear()}catch(e){}location.replace(${JSON.stringify(to)})</script>`, { headers: h });
    };
    // the short form (11-22, the user: "这个太长了…我们不是改成就是 t 后面然后有一个 token 就好了吗？你不要有 reset 这些了，你就是只要
    // 是 token 变了，不就给它重新开始吗？"): /t/<invite token> opens the test environment as that person; a token other than the one
    // this browser holds starts it fresh (as /t/<code>/reset/<token>), the same token just opens. A token always has a dot,
    // the test code never does
    const ts = u.pathname.match(/^\/t\/([A-Za-z0-9_-]{2,130}\.[A-Za-z0-9_.-]{4,40})$/);
    if (ts) {
      if (!env.STAGING || !env.TESTENV_CODE) return new Response("not found", { status: 404 });
      const v = await inviteOf(env, ts[1]), ph0 = profileHost(u.hostname);
      if (!v || (v.kind === "h" ? v.handle !== ph0 : !!ph0)) return new Response(null, { status: 302, headers: { location: "/?invite=bad", "cache-control": "no-store", ...NOINDEX } });
      const held = ((req.headers.get("cookie") || "").match(/(?:^|;\s*)nr_inv=([A-Za-z0-9_.-]{4,160})/) || [])[1] || "";
      // a browser that opened it before this generation starts fresh once too: the link already sent keeps working after a
      // break left a bad session behind (11-23, the user: "就用刚才那个 token 让我正常生效吗？我不想换一个 token 了，邮件都发出去了")
      const gen = ((req.headers.get("cookie") || "").match(/(?:^|;\s*)nr_tg=([0-9]{1,4})/) || [])[1] || "";
      opened(env, ctx, req, ts[1], v);
      if (held !== ts[1] || gen !== TGEN) return fresh(ts[1]);
      return new Response(null, { status: 302, headers: { location: home, "cache-control": "no-store", "referrer-policy": "no-referrer", "set-cookie": "nr_env=test; Path=/; Max-Age=604800; Secure; HttpOnly; SameSite=Lax", ...NOINDEX } });
    }
    const rs = u.pathname.match(/^\/t\/([A-Za-z0-9_-]{2,40})\/reset\/([A-Za-z0-9_.-]{4,160})$/);
    if (rs) {
      if (!env.TESTENV_CODE || !env.STAGING || rs[1].toUpperCase() !== String(env.TESTENV_CODE).toUpperCase()) return new Response("not found", { status: 404 });
      const v = await inviteOf(env, rs[2]), ph0 = profileHost(u.hostname);
      if (!v || (v.kind === "h" ? v.handle !== ph0 : !!ph0)) return new Response(null, { status: 302, headers: { location: "/?invite=bad", "cache-control": "no-store", ...NOINDEX } });
      opened(env, ctx, req, rs[2], v);
      return fresh(rs[2]);
    }
    const tt = u.pathname.match(/^\/t\/([A-Za-z0-9_-]{2,40})\/([A-Za-z0-9_.-]{4,160})$/);
    if (tt) {
      if (!env.TESTENV_CODE || !env.STAGING || tt[1].toUpperCase() !== String(env.TESTENV_CODE).toUpperCase()) return new Response("not found", { status: 404 });
      const v = await inviteOf(env, tt[2]), ph0 = profileHost(u.hostname);
      if (!v || (v.kind === "h" ? v.handle !== ph0 : !!ph0)) return new Response(null, { status: 302, headers: { location: "/?invite=bad", "cache-control": "no-store", ...NOINDEX } });
      opened(env, ctx, req, tt[2], v);
      if (otherVisit(tt[2])) return fresh(tt[2]);
      const h = new Headers({ location: home, "cache-control": "no-store", "referrer-policy": "no-referrer", ...NOINDEX });
      h.append("set-cookie", "nr_env=test; Path=/; Max-Age=604800; Secure; HttpOnly; SameSite=Lax");
      h.append("set-cookie", `nr_inv=${tt[2]}; Path=/; Max-Age=5184000; HttpOnly; Secure; SameSite=Lax`);
      return new Response(null, { status: 302, headers: h });
    }
    const tc = u.pathname.match(/^\/t\/([A-Za-z0-9_-]{2,40})$/);
    if (tc) {
      const off = tc[1] === "off";
      if (!off && (!env.TESTENV_CODE || !env.STAGING || tc[1].toUpperCase() !== String(env.TESTENV_CODE).toUpperCase())) return new Response("not found", { status: 404 });
      return new Response(null, { status: 302, headers: { location: home, "cache-control": "no-store", "set-cookie": off ? "nr_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax" : "nr_env=test; Path=/; Max-Age=604800; Secure; HttpOnly; SameSite=Lax" } });
    }
    // the test relay by default while everything online is test data (11-22, the user: "现在线上就只有测试环境数据不就行了么，
    // 为啥还要切到测试环境？"): NR_DEFAULT_ENV = "test" sends every browser's chat there; unset it at launch. Only a browser
    // switched with /t/<code> passes the invitation door; the default does not open it
    const switched = !prodDoor && !!(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || ""));
    const testenv = switched || testDefault(env);
    // people on cards are drawn as their own scene (11-30, the user: "这些人的头像现在怎么都变成章鱼了？…不是都变成个人主页了吗？"):
    // the looks of up to 24 handles in one call, as their pages show them; someone whose page is not on gets nothing here
    // (the page draws the default from the handle)
    if (u.pathname === "/pc/look") return looksFor(env, u, testenv);
    const inv0 = im ? await inviteOf(env, im[1]) : null, ph = profileHostOf(env, u);
    const inv = inv0 && (inv0.kind === "h" ? inv0.handle === ph : !ph) ? inv0 : null;
    if (im && !inv) return new Response(null, { status: 302, headers: { location: "/?invite=bad", "cache-control": "no-store", ...NOINDEX } });
    // the same link again once the browser is clean: it then holds this invitation and opens as before
    if (im && otherVisit(im[1])) return fresh(im[1], { test: false, to: u.pathname + u.search });
    // a production invitation opened (11-30, asked by the mailing session: mails now link /i/<token>): the same row as /t/ opens,
    // counted once, after the clean-browser hop above
    if (im) opened(env, ctx, req, im[1], inv);
    if (u.pathname === "/me") return me(req, env, u, ctx);
    // the settings: aie's review page for the person's own bot (see settings())
    // /context is neu.rip's own settings page again, with the card's context, LinkedIn and the connectors (11-23, the user: "昨天雨森
    // 个人页面里的东西不是都已经做好了吗？已经有我们提前注入的上下文，也加入了比如 LinkedIn…Connector 不也都在里面吗？"); aie's review
    // page (settings()) stays reachable only behind NR_SETTINGS = "aie" until its writes are wired into this page
    if ((u.pathname === "/context" || u.pathname === "/context.html") && env.NR_SETTINGS === "aie") return settings(req, env, u);
    if ((u.pathname === "/join" || u.pathname.startsWith("/join/")) && joinOf(req, env)) return joinProxy(req, env, u);
    // someone else's card, for an invited visitor who opens a person in Mutual (11-22, the user: "真的个性化卡片里的信息"):
    // what they work on, can do and use, from their draft; never what they look for, never the quotes or where they came from
    if (u.pathname === "/peer") {
      const priv = { "cache-control": "private, no-store" };
      if (!await invited(req, env)) return json({ error: "invite_required" }, priv, 403);
      const id = String(u.searchParams.get("id") || "");
      if (!/^(\d{1,9}|att:[0-9a-f]{12})$/.test(id)) return json({ error: "id" }, priv, 400);
      const f = await draftOf(env, id);
      if (!f) return json({ facets: null }, priv);
      const pub = {};
      for (const k of ["interest", "skills", "tools"]) pub[k] = (f[k] || []).map((t) => ({ en: t.en || "", zh: t.zh || "", name: t.name || "", g: t.g || "" }));
      return json({ facets: pub }, priv);
    }
    if (im || u.pathname === "/" || u.pathname === "/index.html") {
      // the project's own page for anyone who comes to www without an invitation (11-30, the user: "页面好了的话，就发布上两个域名吧
      // 因为邮件里面底部应该也需要"); an invitation, a /t/ browser, ?app (the page's own links) or ?invite= open the app as before
      if (env.INTERCONTEXT_NETWORK !== "off" && !im && !ph && !switched && (req.method === "GET" || req.method === "HEAD") && !u.searchParams.has("app") && !u.searchParams.has("invite") && !await invited(req, env)) {
        const op = await env.ASSETS.fetch(new Request(new URL("/official/index.html", u)));
        if (op.ok) return new Response(op.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-cache", vary: "cookie" } });
      }
      // a person's own page (11-30, the user: "owner决定，默认公开，但也可以不启用"): on their address, anyone but the owner
      // sees their scene and the dialog about them (scenes/visit.html), while the relay this browser talks to gives a scene
      // and the owner has not turned it off; the owner gets act 1 (their scene drawing in, scenes/intro.js) over their home
      let introHead = "";
      if (ph && (req.method === "GET" || req.method === "HEAD")) {
        const sc = await sceneOf(env, ph, testenv);
        // (11-30, from the release session: shaoxuan.neu.rip drew qsx's scene under the name @shaoxuan) one address per person
        if (sc?.moved) return new Response(null, { status: 301, headers: { location: `https://${sc.moved}.${u.hostname.slice(ph.length + 1)}${u.pathname}${u.search}`, "cache-control": "no-store", ...NOINDEX } });
        if (sc) {
          const own = !!inv || await ownerHere(req, env, u, ph, testenv);
          // the owner's own preview of what visitors see (Review & Curate's eye, ?view=visitor; 11-30, the user: "里面预览页是现在做的个人页")
          if (sc.on && (!own || u.searchParams.get("view") === "visitor")) return scenePage(req, env, u, sc, local);
          if (own) introHead = sceneIntro(sc);
        }
      }
      // an invited person entering www by their invitation (/i/<token>, or /t/… which lands here holding it; 11-30, the user:
      // "关键这些动画你得和它进入neu.rip的进入动画衔接起来喔这些用户"): their own scene first, the one their invitation mail shows
      // a still of, then the welcome as it is. Only for the invitation this browser holds, read by its own id, never one
      // named in the address
      if (!ph && (req.method === "GET" || req.method === "HEAD") && siteScenes(env, testenv)) {
        const v = inv || await invited(req, env);
        const sc = v && (v.kind === "p" || v.kind === "a") ? await inviteeScene(env, v, testenv) : null;
        if (sc) introHead = sceneIntro(sc);
      }
      // the page is asked for whole from the assets (never a 304 of theirs: the conditional headers are this response's)
      const ah = new Headers(req.headers); ah.delete("if-none-match"); ah.delete("if-modified-since");
      const page = await env.ASSETS.fetch(new Request(new URL("/", u), { headers: ah }));
      // an invited visit is drawn as one from the first frame: the two tabs, no site name (11-20, the user: "登录的时候，那个页面
      // 又出现了一个很奇怪的快闪…如果要预加载，应该是先载这个页面的框架吧")
      const asInv = !!(im || await invited(req, env));
      // a return visit asks whether the page changed and gets a 304 in place of the whole page (about 400 KB, 120 KB
      // compressed): the tag is the asset's own, whether it is drawn as invited, the address and what this Worker writes into
      // the head for it (a profile's name lives in the Worker, not the asset), which is all the page differs by. It is still
      // checked on every visit (no-cache), so a release shows at once; an invite link's own response is never kept
      const head = await og(env, u, local) + introHead;
      const base = page.ok && !im ? String(page.headers.get("etag") || "").replace(/^W\//, "").replace(/[^A-Za-z0-9_-]/g, "") : "";
      const tag = base ? `W/"${base}.${asInv ? 1 : 0}.${fnv(head)}.${u.host.replace(/[^A-Za-z0-9.:-]/g, "")}"` : "";
      const keep = tag ? { "cache-control": "private, no-cache", etag: tag, vary: "cookie" } : { "cache-control": "no-store" };
      if (tag && req.method === "GET" && req.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: { ...keep, ...NOINDEX } });
      // a person's own address is named by its own domain (was "<handle>.instagent" until 11-30 later), never "neu.rip" (11-30, the user: "这几个域名下的页面一律不出现
      // 都叫 个人名字 和 .instagent 吧", then for neu.rip too: "也改"); links keep the real host
      let html = (await page.text()).replace("</head>", `${head}</head>`).replace("<html", asInv ? '<html data-inv="1"' : "<html");
      if (env.INTERCONTEXT_NETWORK === "off") html = html.replace("<html", '<html data-network="off" data-program="' + (env.PC ? 'on' : 'off') + '"');
      // (11-30 later, the user: "我们所有个人主页的标题就放他的域名吧…直接放他的域名就好了 比如 yusen.neu.rip") the host they are on
      const dom = attr(u.hostname.toLowerCase());
      if (ph) html = html.replace("<title>neu.rip · unofficial</title>", `<title>${dom}</title>`).replace('<span class="nm">neu.rip</span>', `<span class="nm">${dom}</span>`);
      const out = new Headers({ "content-type": "text/html; charset=utf-8", ...keep, ...NOINDEX, ...im ? { "set-cookie": `nr_inv=${im[1]}; Path=/; Max-Age=5184000; HttpOnly; Secure; SameSite=Lax`, "referrer-policy": "no-referrer" } : {} });
      // a production invitation takes this browser off the test relay (see prodDoor): its chat goes where its person is
      if (im && /(?:^|;\s*)nr_env=/.test(req.headers.get("cookie") || "")) out.append("set-cookie", "nr_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
      return new Response(html, { headers: out });
    }
    if (u.pathname.startsWith("/pc/")) {
      if (env.INTERCONTEXT_NETWORK === "off" && !env.PC) return json({ error: "local_program_not_configured" }, {}, 503);
      return pc(req, env, ctx, u);
    }
    // an answer's pictures never change once made: kept at the edge near the phone, so the second and later views (and the
    // viewer after the thumbnails) do not cross to the relay again (11-23, the user: "图片的渲染速度有点慢到非常夸张")
    const pic = typeof caches !== "undefined" && req.method === "GET" && /^\/api\/(?:d\/[a-f0-9]{10,24}\/[a-z0-9-]{1,24}|p\/[a-f0-9]{16,32})\.(?:jpg|png|gif)$/.test(u.pathname);
    const picKey = pic ? new Request(`https://pic.cache/${testenv ? "t" : "p"}${u.pathname}`) : null;
    if (pic) { const hit = await caches.default.match(picKey).catch(() => null); if (hit) return hit; }
    // the viewer's copy (m<N>.jpg): the full card scaled to 800 px by Cloudflare Images, about a quarter of the bytes, made here
    // once and kept at the edge (11-23, the user: "做" to a medium size for the swipe viewer)
    const mid = pic && env.IMAGES ? u.pathname.match(/^\/api\/d\/([a-f0-9]{10,24})\/m(\d{1,2})\.jpg$/) : null;
    if (mid) {
      const src = testenv ? await env.STAGING.fetch(new Request(`https://${STAGING_HOST}/d/${mid[1]}/c${mid[2]}.jpg`, { headers: { "x-testenv": String(env.TESTENV_CODE) } }))
        : await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/d/${mid[1]}/c${mid[2]}.jpg`));
      if (!src.ok) return src;
      try {
        const out = (await env.IMAGES.input(src.body).transform({ width: 800 }).output({ format: "image/jpeg", quality: 80 })).response();
        const r = new Response(out.body, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
        ctx.waitUntil(caches.default.put(picKey, r.clone()).catch(() => null));
        return r;
      } catch (e) { projectLog.error("mid", 137, e); return Response.redirect(new URL(u.pathname.replace(/\/m(\d+)\.jpg$/, "/c$1.jpg"), u).toString(), 302); }
    }
    const kept = (r) => { if (!pic || !r.ok) return r; const c = new Response(r.body, r); c.headers.set("cache-control", "public, max-age=31536000, immutable"); c.headers.delete("set-cookie"); ctx.waitUntil(caches.default.put(picKey, c.clone()).catch(() => null)); return c; };
    // a person's own page: what it draws, and a visitor's question to that person's agent (sceneApi)
    if (u.pathname === "/api/scene" || u.pathname === "/api/visit" || u.pathname === "/api/downloads" || u.pathname === "/api/scene-lang") return sceneApi(req, env, u, ph, testenv);
    // an invited person's own contact candidates (invitee.js, docs/INVITEE-CONTEXT.md §6): never forwarded to the relay
    if (u.pathname.startsWith("/api/invitee/")) return inviteeApi(req, env, ctx, u, { invited, botOf, json });
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      t.pathname = u.pathname.slice(4);
      // the staging simulator (Still / Simulation) only for a browser switched by a /t/ link, never a plain visitor while the site
      // reads the test relay by default (11-30, the user: "staging的设置在生产环境上应该没有")
      if (t.pathname === "/sim" && !(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || ""))) return json({ available: false }, { "cache-control": "no-store" });
      // the chat is for invited people once invitations are on (INVITE_KEY set); the rest of /api (the visit's session) stays
      const inv = (t.pathname === "/chat" || t.pathname === "/intro") ? await invited(req, env) : null;
      // (11-21, the user: "必须邀请制。只是在测试调试环境下我可以随便进入"): a browser switched to the test environment (/t/<code>)
      // may write without an invitation; nobody else
      // a visitor without an invitation may still ask about the schedule and the papers (11-30, B15, the user: "未登录问议程、
      // 论文这类公开问题被拦是 bug，应该正常回答"; networking stays by invitation): their message goes to the relay's
      // /visitor/chat, whose turn reaches only the event's schedule and papers. Whatever else comes back (a relay without that
      // route, no session) is the invitation card as before; a message too long or too many keep their own answer
      const visitor = t.pathname === "/chat" && gated(env) && !switched && !inv;
      if (visitor) t.pathname = "/visitor/chat";
      else if ((t.pathname === "/chat" || t.pathname === "/intro") && (t.pathname === "/intro" ? locked(env, u) : gated(env) && !switched) && !inv) return json({ error: "invite_required" }, {}, 403);
      const asVisitor = (r) => !visitor || r.ok || r.status === 413 || r.status === 429 ? r : json({ error: "invite_required" }, {}, 403);
      // the first turn after "yes, that is me": who they are, written here from the invitation and the library, never by
      // the page, and sent to the relay as their own message
      if (inv && req.method === "POST") stepped(env, ctx, req, t.pathname === "/intro" ? "confirmed" : "first_chat");
      let body = null;
      if (t.pathname === "/intro") {
        if (req.method !== "POST" || !inv) return json({ error: "not_found" }, {}, 404);
        const b = await req.json().catch(() => ({}));
        const text = await introText(env, inv, b.lang === "en" ? "en" : "zh", Array.isArray(b.drop) ? b.drop.slice(0, 40).map(String) : [],
          { ev: String(b.ev || "").slice(0, 80), city: CITIES.includes(b.city) ? b.city : "" });
        if (!text) return json({ error: "not_found" }, {}, 404);
        // "Hide from my institution" on (11-19; named so 11-20, the user: "为什么还是 hide from my company，不是 hide from my institution"): the relay keeps it with the rest of the first turn
        const hide = b.hide_org === true ? (b.lang === "en" ? " Never introduce me to anyone from my own organisation, and keep me out of what they are shown." : "不要把我介绍给同机构的人，也别让他们看到我。") : "";
        body = JSON.stringify({ contact: String(b.contact || ""), text: text + hide, stream: true, lang: b.lang === "en" ? "en" : "zh-Hans", node: "neurips-2026" });
        t.pathname = "/chat";
      }
      // the relay joins someone to neurips-2026 only on this site's word that they were invited (11-21, the user: "早期是我们的
      // 邀请制…没有邀请无法开放随时加入"): the two headers go with a verified invitation's chat only, and never as the browser sent them
      const vouch = t.pathname === "/chat" && inv && env.BRIDGE_KEY ? { "x-invite-key": env.BRIDGE_KEY, "x-invite-node": "neurips-2026" } : { "x-invite-key": null, "x-invite-node": null };
      // whose session this is (11-23, one box per person): the bot this invitation's person owns, said to the relay with our
      // key and never as the browser sent it; their connected accounts, what polling found and their connector hang on it
      const mine = env.AGENT_VOUCH_KEY && ["/chat", "/held", "/connect", "/mcp-key", "/hf/near", "/self"].includes(t.pathname) ? await invited(req, env).then((v) => v ? botOf(env, v) : "").catch(() => "") : "";
      const whose = mine ? { "x-agent-key": env.AGENT_VOUCH_KEY, "x-agent-handle": mine, "x-agent-invitee": null } : { "x-agent-key": null, "x-agent-handle": null, "x-agent-invitee": null };
      // an invited author or attendee with no bot yet: who they are, for the people matched to them on entry (networking, 11-30:
      // "p<author id>" / "a<attendee id>", read under that id, figures without refs); never as the browser sent it
      if (!mine && t.pathname === "/hf/near" && env.AGENT_VOUCH_KEY) {
        const iv = await invited(req, env).catch(() => null);
        const ii = iv?.kind === "p" && /^\d{1,9}$/.test(String(iv.id)) ? "p" + iv.id : iv?.kind === "a" && /^att:[0-9a-f]{12}$/.test(String(iv.id)) ? "a" + String(iv.id).slice(4) : "";
        if (ii) { whose["x-agent-key"] = env.AGENT_VOUCH_KEY; whose["x-agent-invitee"] = ii; }
      }
      // a same-origin GET carries no Origin header (browsers send it on POST only), and the relay checks it on every /conn read
      // (11-25, interface: Mutual never loaded in a real browser, GET /api/conn → 403 "forbidden"): what the browser itself
      // marks same-origin (Sec-Fetch-Site, which page scripts cannot set) goes on with this page's origin
      const so = !req.headers.get("origin") && req.headers.get("sec-fetch-site") === "same-origin" ? { origin: u.origin } : {};
      const fwd = (h) => { const r = new Request(t, body == null ? req : { method: "POST", headers: req.headers, body }); for (const [k, v] of Object.entries({ ...so, ...vouch, ...h, ...whose })) v == null ? r.headers.delete(k) : r.headers.set(k, v); if (body != null) r.headers.delete("content-length"); return r; };
      // a visitor without a signed-in session (the relay does not take this origin yet): the chat goes as a bridge,
      // which keys the page's own web- id to a contact of its own (web-b…), as instagent.network's chat does
      const web = req.headers.get("x-nr-web") || "";
      // identity and chat keep this page's origin (the relay checks it); the rest goes to the relay's host
      if (!u.pathname.startsWith("/api/identity/") && t.pathname !== "/chat" && !visitor && u.pathname !== "/api/handoff" && u.pathname !== "/api/held" && u.pathname !== "/api/connect") t.hostname = RELAY_HOST;
      if (testenv) { if (t.hostname === RELAY_HOST) t.hostname = STAGING_HOST; return asVisitor(kept(await env.STAGING.fetch(fwd({ "x-bridge-key": null, "x-invite-key": null, "x-invite-node": null, "x-testenv": String(env.TESTENV_CODE) })))); }
      // the test environment first, so a /t browser never writes to production, bridged or not (11-21, the user: "所有写入的
      // 用户都是在这个环境"); a bridged chat carries the vouch too when the invitation was verified
      if ((t.pathname === "/chat" || visitor) && /^web-[a-z0-9]{6,16}$/.test(web) && env.BRIDGE_KEY) return asVisitor(await env.RELAY.fetch(fwd({ "x-nr-web": null, "x-bridge-key": env.BRIDGE_KEY })));
      return asVisitor(kept(await env.RELAY.fetch(fwd({ "x-bridge-key": null }))));
    }
    // answer cards: the relay serves the page and its pictures
    if (u.pathname.startsWith("/d/")) { const t = new URL(req.url); t.hostname = testenv ? STAGING_HOST : RELAY_HOST; return (testenv ? env.STAGING : env.RELAY).fetch(new Request(t, req)); }
    return env.ASSETS.fetch(req);
}

// /pc/sessions: every session without its abstract (the schedule list); /pc/session/<venue:id>: one in full, with what
// runs inside it. Cached at the edge five minutes: the library changes once a day at most.
async function looksFor(env, u, test) {
  const hs = [...new Set(String(u.searchParams.get("h") || "").toLowerCase().split(",").filter((h) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(h)))].slice(0, 24);
  const out = {};
  await Promise.all(hs.map(async (h) => { const sc = await sceneOf(env, h, test).catch(() => null); if (sc && sc.on && sc.look && !sc.moved) out[h] = sc.look; }));
  return json({ looks: out }, { "cache-control": "private, max-age=300", vary: "cookie" });
}
async function pc(req, env, ctx, u) {
  if (req.method !== "GET") return new Response("method not allowed", { status: 405 });
  const cache = caches.default, key = new Request(u.toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  let res;
  try {
    if (u.pathname === "/pc/sessions") {
      const [s, src] = await Promise.all([
        env.PC.prepare("select s.id, s.venue, s.kind, s.title, s.start_utc, s.end_utc, s.when_raw, s.room, s.people, s.url, s.abstract is not null as ab, (select count(*) from session_item i where i.session_id = s.id) as n from session s order by s.start_utc, s.title").all(),
        env.PC.prepare("select id, fetched_at from source where id = 'sched'").first().catch(() => null),
      ]);
      res = json({ fetched_at: src?.fetched_at || null, sessions: s.results || [] }, { "cache-control": "public, max-age=300" });
    } else if (u.pathname === "/pc/topics") res = json(await topics(env), { "cache-control": "public, max-age=300" });
    else if (u.pathname === "/pc/papers") res = json(await papers(env, u.searchParams), { "cache-control": "public, max-age=300" });
    else if (u.pathname.startsWith("/pc/paper/")) {
      const id = u.pathname.slice(10);
      if (!/^\d{1,9}$/.test(id)) return new Response("not found", { status: 404 });
      res = json(await paper(env, id), { "cache-control": "public, max-age=300" });
    } else if (u.pathname.startsWith("/pc/person/")) {
      const id = u.pathname.slice(11);
      if (!/^\d{1,9}$/.test(id)) return new Response("not found", { status: 404 });
      res = json(await person(env, id), { "cache-control": "public, max-age=300" });
    } else {
      let path = u.pathname; try { path = decodeURIComponent(path); } catch {}
      const m = path.match(/^\/pc\/session\/([a-z]+:[0-9a-z-]{1,40})$/i);
      if (!m) return new Response("not found", { status: 404 });
      const s = await env.PC.prepare("select * from session where id = ?").bind(m[1]).first();
      if (!s) return json({ error: "not_found" });
      const items = (await env.PC.prepare("select pos, time_raw, start_utc, name, type, people, abstract, link, url from session_item where session_id = ? order by pos").bind(s.id).all()).results || [];
      for (const k of ["links", "bios"]) { try { s[k] = JSON.parse(s[k] || "[]"); } catch { s[k] = []; } }
      res = json({ session: s, items }, { "cache-control": "public, max-age=300" });
    }
  } catch (e) {
    projectLog.error("pc", 228, e);
    return json({ error: "library_unavailable" });
  }
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

/* ---------- papers (11-18, the user: "这个 paper poster 出来的面板太弱了，应该也是一个可以分大类查看和跟踪的面板") ----------
   the programme's own topics (area -> subtopic), a full-text index over title, abstract, topic and authors (paper_fts),
   one paper with its authors and links, one author with their papers */
const PAPER_COLS = "p.id, p.title, p.eventtype, p.venue, p.session, p.room, p.poster_position, p.start_utc, p.end_utc, p.topic_area, p.topic, p.abstract is not null as ab";

async function topics(env) {
  const [t, n, src] = await Promise.all([
    env.PC.prepare("select coalesce(topic_area, '') area, coalesce(topic, '') topic, venue, count(*) n from paper group by 1, 2, 3").all(),
    env.PC.prepare("select count(*) n, sum(abstract is not null) ab, sum(eventtype = 'Oral') oral from paper").first(),
    env.PC.prepare("select fetched_at from source where id = 'np26'").first().catch(() => null),
  ]);
  return { total: n?.n || 0, with_abstract: n?.ab || 0, orals: n?.oral || 0, fetched_at: src?.fetched_at || null, topics: t.results || [] };
}

// the words of a search as an FTS5 query: each word quoted (no operators reach FTS), a prefix match, all words required
const ftsQuery = (q) => (String(q || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).slice(0, 8).map((w) => `"${w}"*`).join(" ");

// one list: filters, plus a "following" list (topics and searches joined with OR, starred ids); 30 at a time
async function papers(env, sp) {
  const where = [], bind = [];
  const add = (sql, ...b) => { where.push(sql); bind.push(...b); };
  if (sp.get("venue")) add("p.venue = ?", sp.get("venue"));
  if (sp.get("area")) add("p.topic_area = ?", sp.get("area"));
  if (sp.get("topic")) add("p.topic = ?", sp.get("topic"));
  if (sp.get("kind") === "oral") add("p.eventtype = 'Oral'");
  else if (sp.get("kind") === "poster") add("p.eventtype = 'Poster'");
  const day = sp.get("day");
  if (/^\d{4}-\d{2}-\d{2}$/.test(day || "")) add("date(datetime(p.start_utc, case p.venue when 'Sydney' then '+11 hours' when 'Atlanta' then '-5 hours' when 'Paris' then '+1 hours' else '+0 hours' end)) = ?", day);
  // following: any of the followed topics, searches or starred papers
  let follow = null;
  try { follow = JSON.parse(sp.get("follow") || "null"); } catch {}
  if (follow) {
    const any = [], fb = [];
    for (const t of (follow.topics || []).slice(0, 20)) { if (t.topic) { any.push("p.topic = ?"); fb.push(t.topic); } else if (t.area) { any.push("p.topic_area = ?"); fb.push(t.area); } }
    for (const q of (follow.qs || []).slice(0, 10)) { const m = ftsQuery(q); if (m) { any.push("p.id in (select paper_id from paper_fts where paper_fts match ?)"); fb.push(m); } }
    const ids = (follow.ids || []).filter((x) => /^\d{1,9}$/.test(String(x))).slice(0, 200);
    if (ids.length) { any.push(`p.id in (${ids.map(() => "?").join(",")})`); fb.push(...ids.map(String)); }
    if (!any.length) return { total: 0, papers: [] };
    where.push(`(${any.join(" or ")})`); bind.push(...fb);
  }
  const m = ftsQuery(sp.get("q"));
  const off = Math.max(0, Math.min(20000, Math.floor(+sp.get("offset") || 0)));   // the whole list can be paged (9,275 papers)
  let from = "paper p", order = "p.start_utc is null, p.start_utc, p.title";   // papers the programme has not timed go last
  if (m) { from = "paper_fts f join paper p on p.id = f.paper_id"; where.unshift("paper_fts match ?"); bind.unshift(m); order = "bm25(paper_fts, 0, 8, 2, 3, 4)"; }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const [rows, cnt] = await Promise.all([
    env.PC.prepare(`select ${PAPER_COLS} from ${from} ${w} order by ${order} limit 30 offset ${off}`).bind(...bind).all(),
    env.PC.prepare(`select count(*) n from ${from} ${w}`).bind(...bind).first(),
  ]);
  const list = rows.results || [];
  if (list.length) {
    const au = (await env.PC.prepare(`select au.paper_id, au.pos, pe.id, pe.name from authorship au join person pe on pe.id = au.person_id where au.paper_id in (${list.map(() => "?").join(",")}) order by au.paper_id, au.pos`).bind(...list.map((p) => p.id)).all()).results || [];
    for (const p of list) { const a = au.filter((x) => x.paper_id === p.id); p.authors = a.slice(0, 4).map((x) => ({ id: x.id, name: x.name })); p.n_authors = a.length; }
  }
  return { total: cnt?.n || 0, offset: off, papers: list };
}

async function paper(env, id) {
  const p = await env.PC.prepare("select * from paper where id = ?").bind(id).first();
  if (!p) return { error: "not_found" };
  const au = (await env.PC.prepare("select au.pos, pe.id, pe.name, coalesce(au.institution, pe.institution) institution, pe.n_papers from authorship au join person pe on pe.id = au.person_id where au.paper_id = ? order by au.pos").bind(id).all()).results || [];
  return { paper: p, authors: au };
}

async function person(env, id) {
  const pe = await env.PC.prepare("select id, name, institution, venues, n_papers, neurips_url from person where id = ?").bind(id).first();
  if (!pe) return { error: "not_found" };
  const ps = (await env.PC.prepare(`select ${PAPER_COLS}, au.pos, au.of_n from authorship au join paper p on p.id = au.paper_id where au.person_id = ? order by p.start_utc is null, p.start_utc`).bind(id).all()).results || [];
  return { person: pe, papers: ps };
}

// a short, stable fingerprint of a string (FNV-1a, 32 bits, base 36), for the page's ETag
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const attr = (s) => String(s || "").replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);
const profileHostOf = (env, url) => profileHost(url.hostname, env.INTERCONTEXT_NETWORK === "off");
const og = async (env, u, local) => {
  const h = profileHostOf(env, u), pr = h ? await profileOf(env, h) : null;
  const address = local || u;
  const title = pr ? address.hostname.toLowerCase() : local ? "Personal Agent" : "neu.rip · unofficial";
  const desc = local ? "Chat with your personal agent and manage your materials." : "Ask about the NeurIPS 2026 programme in Sydney, Atlanta and Paris, and meet the people behind it.";
  return `<meta property="og:type" content="website"><meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}"><meta name="description" content="${attr(desc)}"><meta property="og:url" content="${attr(address.origin + "/")}">`;
};


/* ---------- by invitation (11-19, the user: "显然都是特邀给作者或特定参与人的") ----------
   One link per person: /i/<who>.<sig>. <who> is p<person id> for someone in the public context library (an author) or
   g<name, base64url> for a named participant who is not in it; <sig> is the first 12 bytes of HMAC-SHA256(INVITE_KEY,
   <who>). Nothing is stored: the link itself says who was invited, and only the key can make one (invite.mjs).
   With INVITE_KEY unset the site stays as open as it was, so a deploy before the secret is set changes nothing. */
// bump to start every browser holding a /t/<token> fresh once more (2: after the 11-23 01:05–02:04 test relay break)
const TGEN = "2";

// invite mail clicks (11-23, asked by the mailing session; the mail itself carries no tracking): a valid /t/ link opened is one
// row per token, keyed by sha256(token) hex first 16 (the mail service stores the same), never the token itself. Mail scanners
// (HEAD, Safe Links, Proofpoint, prefetchers) open links before the person does: they count as scans, not opens
const SCANNER = /proofpoint|mimecast|barracuda|safelinks|microsoft office|ms-office|outlook|googleimageproxy|google-safety|yahoo|bot\b|crawl|spider|preview|scan|curl|wget|python|go-http|java\/|okhttp|headless|axios|node-fetch|libwww/i;
const tokHash = async (tok) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tok)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
const scanTraffic = (req, ua) => !ua || SCANNER.test(ua) || !req.headers.get("accept-language");
const deviceOf = (ua) => /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop";
function opened(env, ctx, req, tok, v) {
  if (!env.OPENS || !tok) return;
  const ua = req.headers.get("user-agent") || "";
  const scan = req.method !== "GET" || scanTraffic(req, ua);
  const kind = scan ? "scanner" : deviceOf(ua);
  const now = new Date().toISOString(), handle = v && v.kind === "h" ? v.handle : (v && v.kind) || "";
  ctx.waitUntil(tokHash(tok).then((tk) => env.OPENS.prepare(scan
    ? "INSERT INTO invite_opens (tok, handle, scans, first_scan) VALUES (?1, ?2, 1, ?3) ON CONFLICT(tok) DO UPDATE SET scans = scans + 1, first_scan = COALESCE(first_scan, ?3)"
    : "INSERT INTO invite_opens (tok, handle, first_open, last_open, opens, kind) VALUES (?1, ?2, ?3, ?3, 1, ?4) ON CONFLICT(tok) DO UPDATE SET opens = opens + 1, first_open = COALESCE(first_open, ?3), last_open = ?3, kind = ?4")
    .bind(tk, handle, now, kind).run()).catch(() => null));
}
// the person's first message and their "yes, that is me" (/intro), once each, for the token this browser holds
function stepped(env, ctx, req, col) {
  const tok = ((req.headers.get("cookie") || "").match(/(?:^|;\s*)nr_inv=([A-Za-z0-9_.-]{4,160})/) || [])[1];
  if (!env.OPENS || !tok || !["first_chat", "confirmed"].includes(col)) return;
  ctx.waitUntil(tokHash(tok).then((tk) => env.OPENS.prepare(`UPDATE invite_opens SET ${col} = ?2 WHERE tok = ?1 AND ${col} IS NULL`).bind(tk, new Date().toISOString()).run()).catch(() => null));
}
function opsAllowed(req, env) {
  const key = req.headers.get("x-ops-key") || "", want = String(env.OPS_KEY || "");
  const a = new TextEncoder().encode(key), b = new TextEncoder().encode(want);
  let diff = a.length ^ b.length; for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
  return !!want && diff === 0 && req.method === "GET";
}
async function inviteOpens(req, env, u) {
  if (!opsAllowed(req, env)) return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json", ...NOINDEX } });
  if (!env.OPENS) return new Response(JSON.stringify({ error: "no_store" }), { status: 503, headers: { "content-type": "application/json" } });
  const since = /^\d{4}-\d{2}-\d{2}/.test(u.searchParams.get("since") || "") ? u.searchParams.get("since") : "1970-01-01";
  const { results } = await env.OPENS.prepare("SELECT tok, handle, first_open, last_open, opens, scans, first_scan, kind, first_chat, confirmed FROM invite_opens WHERE COALESCE(last_open, first_scan) >= ?1 ORDER BY COALESCE(last_open, first_scan) DESC LIMIT 5000").bind(since).all();
  // first_act (12-01, the user: "进入页面有点击或输入就是聊天吧"): the first click recorded for the token (ui_events.inv,
  // the same hash as tok) or the first message, whichever came first; mail.neu.rip counts it as 互动
  const rows = results || [], first = new Map();
  if (env.UI) for (let i = 0; i < rows.length; i += 500) {
    const toks = rows.slice(i, i + 500).map((r) => r.tok);
    const got = await env.UI.prepare("SELECT inv, MIN(rts) AS at FROM ui_events WHERE inv IN (SELECT value FROM json_each(?1)) GROUP BY inv").bind(JSON.stringify(toks)).all().catch(() => null);
    for (const g of got?.results || []) first.set(g.inv, g.at);
  }
  for (const r of rows) {
    const c = first.get(r.tok), m = r.first_chat ? Date.parse(r.first_chat) : null;
    const t = [c, m].filter((x) => Number.isFinite(x)).sort((a, b) => a - b)[0];
    r.first_act = t ? new Date(t).toISOString() : null;
  }
  return new Response(JSON.stringify({ rows }), { headers: { "content-type": "application/json", "cache-control": "no-store", ...NOINDEX } });
}

const UI_HEADERS = { "cache-control": "no-store" };
const uiResponse = (status) => new Response(null, { status, headers: UI_HEADERS });
async function uiCollect(req, env, ctx, u, host) {
  if (req.method !== "POST") return uiResponse(405);
  const cookies = req.headers.get("cookie") || "";
  const test = /(?:^|;\s*)nr_env=test(?:;|$)/.test(cookies);
  if (!env.UI || !(env.UI_EVENTS === "on" || (env.UI_EVENTS === "test" && test))) return new Response(null, { status: 204, headers: { ...UI_HEADERS, "x-ui": "off" } });
  if (req.headers.get("origin") !== u.origin) return uiResponse(403);
  const ua = req.headers.get("user-agent") || "";
  if (scanTraffic(req, ua)) return uiResponse(204);

  const now = Date.now();
  const { body, tooLarge } = await readUiBody(req);
  if (tooLarge) return uiResponse(413);
  const rows = limitUiRows(req.headers.get("cf-connecting-ip") || "?", parseBatch(body, {
    env: test ? "test" : "prod", host, dev: deviceOf(ua), cc: req.cf?.country, now,
  }), Date.now());
  if (rows.length) {
    const invite = cookies.match(/(?:^|;\s*)nr_inv=([A-Za-z0-9_.-]{4,160})(?:;|$)/)?.[1];
    ctx.waitUntil((async () => {
      if (invite) {
        const hash = await tokHash(invite);
        for (const row of rows) row.inv = hash;
      }
      await writeRows(env.UI, rows);
    })().catch(() => logEvent("ui_events.write_failed", { count: rows.length })));
  }
  return uiResponse(204);
}

async function uiReport(req, env, u) {
  if (!opsAllowed(req, env)) return json({ error: "not_found" }, UI_HEADERS, 404);
  if (!env.UI || (u.searchParams.get("view") === "funnel" && !env.OPENS)) {
    return json({ error: "no_store" }, UI_HEADERS, 503);
  }
  const report = await readReport(env.UI, env.OPENS, u.searchParams);
  return report ? json(report, UI_HEADERS) : json({ error: "bad_query" }, UI_HEADERS, 400);
}

const testDefault = (env) => !!(env.STAGING && env.TESTENV_CODE && env.NR_DEFAULT_ENV === "test");
// A person's page from their handle alone (11-29, walk 1.3, the user: "这不是一个正常创建用户功能么", "我所有那些支持的网址都应该
// 这样吧，只要他选了 handle 之后"): profiles.js keeps the few cards made by hand; anyone else is read from the relay the site talks
// to by default (the test relay while NR_DEFAULT_ENV is "test"), as the same shape: /a/<handle>/profile (name, affiliation,
// photo, venues, facets without intent), else /a/<handle>/card for the name alone. Kept a couple of minutes per isolate (a
// miss half a minute), so a handle chosen a moment ago opens at once and a page view costs no relay call most times
const RELAY_PROFILES = new Map();
class ProfileUnavailable extends Error {}

async function fetchRelayProfile(svc, request) {
  try {
    const response = await svc.fetch(request);
    if (response.status === 404) return null;
    if (response.ok) return await response.json();
  } catch {
    // A failed fetch or invalid body cannot establish that a profile is absent.
  }
  throw new ProfileUnavailable();
}

export async function profileOf(env, h, test = testDefault(env)) {
  if (!h) return null;
  if (env.INTERCONTEXT_NETWORK === "off") return relayProfile(env, h, false);
  if (Object.hasOwn(PROFILES, h)) return PROFILES[h];
  if (!/^[a-z][a-z0-9-]{2,23}$/.test(h)) return null;
  // kept per relay; someone who is not there is remembered ten minutes (a handle made a moment ago is still found on the
  // first visit after that, and never after a profile read failed)
  const key = `${test ? "t" : "p"}:${h}`, c = RELAY_PROFILES.get(key);
  if (c && Date.now() - c.at < (c.p ? 120e3 : 600e3)) return c.p;
  const p = await relayProfile(env, h, test);
  RELAY_PROFILES.set(key, { p, at: Date.now() });
  if (RELAY_PROFILES.size > 500) RELAY_PROFILES.delete(RELAY_PROFILES.keys().next().value);
  return p;
}
async function relayProfile(env, h, test = testDefault(env)) {
  const svc = test ? env.STAGING : env.RELAY, host = test ? STAGING_HOST : RELAY_HOST;
  const get = (path) => fetchRelayProfile(svc, new Request(`https://${host}${path}`, { headers: { accept: "application/json", ...test ? { "x-testenv": String(env.TESTENV_CODE) } : {} } }));
  const d = await get(`/a/${h}/profile`);
  if (d?.name) return shapeProfile(h, d);
  const c = await get(`/a/${h}/card`);
  const name = String(c?.name || "").replace(/\s*\(agent\)\s*$/, "").trim();
  return name ? shapeProfile(h, { name }) : null;
}
// the relay's profile in profiles.js's shape (what me(), the visitor card and the settings read)
export function shapeProfile(h, d) {
  const F = (a) => (Array.isArray(a) ? a : []).slice(0, 24).map((t) => typeof t === "string" ? { en: t.slice(0, 120), zh: "" } : { en: String(t?.en || t?.name || "").slice(0, 120), zh: String(t?.zh || "").slice(0, 120), ...t?.name ? { name: String(t.name).slice(0, 60) } : {}, ...t?.g ? { g: String(t.g).slice(0, 20) } : {} }).filter((t) => t.en || t.zh);
  // the relay gives its picture as a URL of its own (#212: /avatar/<handle>.jpg on its host): the page reaches the relay
  // through /api, so a picture on either relay host becomes that path
  const f = d?.facets || {}, ph0 = String(d?.photo || ""), pu = /^https:\/\//.test(ph0) ? (() => { try { return new URL(ph0); } catch { return null; } })() : null;
  const photo = pu ? ([RELAY_HOST, STAGING_HOST, "relay.and.bot"].includes(pu.hostname) ? `/api${pu.pathname}` : "") : ph0;
  return {
    name: String(d?.name || h).slice(0, 80), call: "", institution: String(d?.affiliation || "").slice(0, 120),
    photo: /^\/[\w./-]+\.(?:jpe?g|png|webp)$/.test(photo) ? photo : "",
    theme: Array.isArray(d?.theme) ? d.theme.filter((x) => /^#[0-9a-f]{6}$/i.test(x)).slice(0, 3) : null,
    facets: { intent: F(f.intent), interest: F(f.interest), taste: F(f.taste), skills: F(f.skills), tools: F(f.tools) },
    reach: { total: 0, people: 0, papers: 0, venues: [], mine: (Array.isArray(d?.venues) ? d.venues : []).filter((x) => /^(Atlanta|Paris|Sydney)$/.test(x)) },
    near: [], events: [], sources: {}, relay: true,
  };
}
const gated = (env) => !!env.INVITE_KEY && env.INVITE_ONLY !== "off";
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch { return ""; } };
async function inviteSig(env, who) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(env.INVITE_KEY)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`nr-invite-v1:${who}`))).slice(0, 12));
}
async function inviteToken(env, who) { return `${who}.${await inviteSig(env, who)}`; }
async function inviteOf(env, token) {
  if (!env.INVITE_KEY) return null;
  // an optional send mark (<who>.<n>.<sig>, signed over "<who>.<n>"): each email's link is a new token, so it starts fresh
  const m = String(token || "").match(/^(p\d{1,9}|a[0-9a-f]{12}|g[A-Za-z0-9_-]{2,120}|h[a-z0-9-]{2,30})(?:\.([a-z0-9]{2,8}))?\.([A-Za-z0-9_-]{16})$/);
  if (!m) return null;
  const want = await inviteSig(env, m[2] ? `${m[1]}.${m[2]}` : m[1]); m[2] = m[3];
  let diff = 0; for (let i = 0; i < 16; i++) diff |= want.charCodeAt(i) ^ m[2].charCodeAt(i);
  if (diff) return null;
  if (m[1][0] === "p") return { kind: "p", id: m[1].slice(1) };
  if (m[1][0] === "a") return { kind: "a", id: `att:${m[1].slice(1)}` };
  if (m[1][0] === "h") return { kind: "h", handle: m[1].slice(1) };
  const name = unb64u(m[1].slice(1)).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80);
  return name ? { kind: "g", name } : null;
}
// <handle>.neu.rip / <handle>.insta.gent is that person's own address: the address is the invitation (profiles.js)
// <handle>.neu.rip / <handle>.insta.gent is that person's own address, opened by their own signed link (/i/h<handle>.<sig>) once
// INVITE_KEY is set (11-20, the user: "这个 site 你可以加一个 token 吧？这样我发给他，或者说这不是谁都能访问的"); without the key it
// stays open, as before. A person's link opens only their own address; www takes author and guest links only
const invited = async (req, env) => {
  if (env.INTERCONTEXT_NETWORK === "off") return null;
  const h = profileHost(new URL(req.url).hostname);
  const c = (req.headers.get("cookie") || "").match(/(?:^|;\s*)nr_inv=([A-Za-z0-9_.-]{4,160})/);
  const v = c ? await inviteOf(env, c[1]) : null;
  if (h) return !env.INVITE_KEY ? { kind: "h", handle: h } : v && v.kind === "h" && v.handle === h ? v : null;
  return v && v.kind !== "h" ? v : null;
};
// the relay bot an invited person owns: their address's handle; an author's or attendee's bot from the draft it was built
// from ("agents/<handle>.json", "cv:<handle>", or "relay:<handle>" for an author's card cv_drafts.py wrote from their
// pre-built bot; 11-29, docs/INVITEE-CONTEXT.md §2.3: those 329 people saw their card but not their own bot)
const DRAFT_BOT = /^(?:agents\/([a-z][a-z0-9-]{2,40})\.json|(?:cv|relay):([a-z][a-z0-9-]{2,40}))$/;
async function botOf(env, inv) {
  if (inv.kind === "h") return inv.handle;
  if (inv.kind !== "p" && inv.kind !== "a") return "";
  const r = await env.PC.prepare("select src from person_draft where person_id = ?").bind(String(inv.id)).first().catch(() => null);
  const m = String(r?.src || "").match(DRAFT_BOT);
  return m ? m[1] || m[2] : "";
}
// /context: aie's own settings page (the review page andbot-join serves) for the bot this person owns, opened with a
// review link made for them now; what it starts from is their card. Someone with no bot yet, or a site without the
// key, keeps the page it had
async function settings(req, env, u) {
  const inv = await invited(req, env), handle = inv && joinOf(req, env) && env.ADOPT_KEY ? await botOf(env, inv) : "";
  if (!handle) return env.ASSETS.fetch(new Request(new URL("/context" + u.search, u), req));
  const pr = inv.kind === "h" ? await profileOf(env, inv.handle) : null, f = pr ? pr.facets : await draftOf(env, inv.id);
  const lang = /^en/i.test(req.headers.get("accept-language") || "") ? "en" : "zh";
  const aims = [];
  for (const k of ["intent", "interest", "taste"]) for (const t of (f?.[k] || [])) aims.push({ k, t: lang === "en" ? t.en || t.zh : t.zh || t.en, q: t.q || "" });
  const name = pr ? pr.name : "";
  try {
    const inviteId = inviteeIdOf(inv);
    const contact = inviteeOn(env, inviteId) ? await env.CONTACTS.candidatesFor(inviteId).catch(() => null) : null;
    const person_id = testenvOf(req, env) && contact?.invitee.accepted ? contact.invitee.id || inviteId : undefined;
    const r = await joinOf(req, env).fetch(new Request("https://join/join/api/adopt", { method: "POST", headers: { "content-type": "application/json", "x-adopt-key": env.ADOPT_KEY }, body: JSON.stringify({ handle, node: "neurips-2026", name, lang, aims, person_id }), signal: AbortSignal.timeout(15000) }));
    const d = await r.json();
    if (!r.ok || !/^[a-f0-9]{16}$/.test(d.draft || "") || !/^[a-f0-9]{32}$/.test(d.token || "")) throw new Error(d.error || "adopt " + r.status);
    const q = u.searchParams.get("in") === "1" ? "?in=1" : "";
    return new Response(null, { status: 302, headers: { location: `/join/review${q}#${d.draft}.${d.token}`, "cache-control": "private, no-store" } });
  } catch (e) {
    projectLog.error("settings", 415, e);
    return env.ASSETS.fetch(new Request(new URL("/context" + u.search, u), req));
  }
}
// aie's review page and draft API, as aie.and.bot serves them; inside the chat's sheet (?in=1) its close goes back to the chat
// the Join a browser belongs to (12-01, the user: "都上生产啊，不要都是staging"): production's andbot-join for a
// production browser, the test one for a /t/ browser (or a site whose default is the test environment), as profileOf does
const joinOf = (req, env) => (testenvOf(req, env) || !env.JOIN) ? env.STAGING_JOIN : env.JOIN;
async function joinProxy(req, env, u) {
  let forwarded = req;
  if (req.method === "POST" && u.pathname === "/join/api/draft") {
    const headers = new Headers(req.headers);
    headers.delete("x-join-invitee");
    headers.delete("x-adopt-key");
    if (testenvOf(req, env) && env.ADOPT_KEY && env.INVITE_KEY) {
      const id = inviteeIdOf(await invited(req, env));
      if (inviteeOn(env, id)) {
        const got = await env.CONTACTS.candidatesFor(id).catch(() => null);
        if (got?.invitee.id) {
          headers.set("x-join-invitee", got.invitee.id);
          headers.set("x-adopt-key", env.ADOPT_KEY);
        }
      }
    }
    forwarded = new Request(req, { headers });
  }
  const r = await joinOf(req, env).fetch(forwarded);
  if (req.method !== "GET" || u.pathname !== "/join/review" || !/text\/html/.test(r.headers.get("content-type") || "")) return r;
  const close = `<style>#nr-x{position:fixed;top:10px;right:10px;z-index:99;width:34px;height:34px;border:0;border-radius:50%;background:rgba(127,127,127,.18);color:inherit;font:20px/34px system-ui;cursor:pointer}</style><script>(function(){if(window.parent===window)return;var b=document.createElement('button');b.id='nr-x';b.type='button';b.setAttribute('aria-label','Close');b.textContent='×';b.onclick=function(){try{window.parent.postMessage({nr:'close'},location.origin)}catch(e){}};document.addEventListener('DOMContentLoaded',function(){document.body.appendChild(b)})})();</script>`;
  const html = (await r.text()).replace("</head>", close + "</head>");
  const h = new Headers(r.headers); h.delete("content-length");
  return new Response(html, { status: r.status, headers: h });
}
// a person's own address is always behind its link once there is a key, whatever INVITE_ONLY says of www
const locked = (env, u) => gated(env) || (!!env.INVITE_KEY && !!profileHost(u.hostname));

// who this visit is, for the page: {gate} alone when not invited; an author with their papers (when, where, board),
// their co-authors (each with their own link, to pass on), and the people whose work this year is closest to theirs
// someone who joined by code (www.neu.rip/t/… and a code typed in the chat, /admin/code) has no invitation: the bot their
// web session owns, asked of the relay this browser talks to with the browser's own session, and the draft that bot was
// built from (person_draft.src "cv:<handle>" or "agents/<handle>.json"), read the way an invitation's person is read
// (11-27, main: code joiners get the same home as everyone; no new data, a read path)
async function codeInv(req, env, u) {
  const switched = !!(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || "")), testenv = switched || testDefault(env);
  const svc = testenv ? env.STAGING : env.RELAY;
  if (!svc || !/__Host-andbot_session=/.test(req.headers.get("cookie") || "")) return null;
  const hd = new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin, cookie: req.headers.get("cookie") || "" });
  if (testenv) hd.set("x-testenv", String(env.TESTENV_CODE));
  const r = await svc.fetch(new Request(`https://${testenv ? STAGING_HOST : RELAY_HOST}/whoami`, { method: "POST", headers: hd, body: "{}" })).catch(() => null);
  const who = r?.ok ? await r.json().catch(() => null) : null;
  if (env.INTERCONTEXT_NETWORK === "off" && (!who || !Object.hasOwn(who, "handle"))) throw new ProfileUnavailable();
  const h = String(who?.handle || "");
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(h)) return null;
  if (env.INTERCONTEXT_NETWORK === "off") {
    const host = profileHostOf(env, u);
    return !host || host === h ? { kind: "h", handle: h } : null;
  }
  const row = await env.PC.prepare("select person_id from person_draft where src = ? or src = ? or src = ? limit 1").bind(`cv:${h}`, `agents/${h}.json`, `relay:${h}`).first().catch(() => null);
  const id = String(row?.person_id || "");
  // a bot built here, from nothing prepared (11-30, the user on "新用户进不了设置页": 修复直接开): read like someone on their
  // own address, from the relay's profile of that bot, so the settings page opens for them too
  if (!id) return { kind: "h", handle: h };
  return id.startsWith("att:") ? { kind: "a", id } : /^\d{1,9}$/.test(id) ? { kind: "p", id } : null;
}
async function me(req, env, u, ctx) {
  const priv = { "cache-control": "private, no-store" };
  let inv = await invited(req, env);
  // their own contact candidates, for an invitation this browser holds (not a code joiner's guess), masked
  const invitee = inv && (inv.kind === "p" || inv.kind === "a" || inv.kind === "h") ? await inviteeForMe(env, ctx, inv, () => botOf(env, inv), req).catch(() => null) : null;
  const withInvitee = (d) => invitee ? { ...d, invitee } : d;
  if (!inv || inv.kind === "g") inv = (env.INTERCONTEXT_NETWORK === "off" ? await codeInv(req, env, u) : await codeInv(req, env, u).catch(() => null)) || inv;
  if (!inv) {
    // someone else on a person's address (11-20, the user: "名片还是指向雨生…如果没有 token 的话，其实出来的就是他的联系方式，还有他的
    // interest、skill stack…点击一下应该还是进到我们的对话页面，只不过显示这是雨生的，然后你可以做一个你自己的"): their public
    // card (what they like, can do and use; never what they look for, which is theirs only), to reach them or make one's own
    const h = profileHostOf(env, u), pr = h ? await profileOf(env, h) : null;
    if (pr && (env.INVITE_KEY || env.INTERCONTEXT_NETWORK === "off")) {
      const pub = {};
      for (const k of ["interest", "skills", "tools"]) pub[k] = (pr.facets?.[k] || []).map((t) => ({ en: t.en || "", zh: t.zh || "", name: t.name || "", g: t.g || "" }));
      // the site they attend, from their papers (reach.mine), so the film puts their LoRA beside it (11-27, the user: "这个人他参会是在哪里呀？他的相对位置也要对呀？")
      const owner = { handle: h, name: pr.name, call: pr.call || "", institution: pr.institution || "", venues: (Array.isArray(pr.reach?.mine) ? pr.reach.mine : []).filter((x) => /^(Atlanta|Paris|Sydney)$/.test(x)).join(", "), theme: Array.isArray(pr.theme) ? pr.theme.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3) : null, photo: /^\/[\w./-]+\.(?:jpe?g|png|webp)$/.test(pr.photo || "") ? pr.photo : null };
      return json({ gate: false, visitor: true, owner, ownerFacets: pub }, priv);
    }
    const test0 = !!(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || ""));
    return json({ gate: locked(env, u) && !test0, bad: u.searchParams.get("invite") === "bad" || undefined }, priv);
  }
  if (inv.kind === "g") return json({ gate: gated(env), invited: true, guest: { name: inv.name } }, priv);
  if (inv.kind === "h") {
    // someone invited by their own address: the card is what profiles.js keeps of them, the people and events judged for
    // them beforehand, read from the library now (an id it no longer has is left out)
    const pr = await profileOf(env, inv.handle);
    if (!pr) return json({ gate: locked(env, u) }, priv);
    const person = { id: `h:${inv.handle}`, handle: inv.handle, name: pr.name, call: pr.call || "", theme: Array.isArray(pr.theme) ? pr.theme.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3) : null, institution: pr.institution, photo: /^\/[\w./-]+\.(?:jpe?g|png|webp)$/.test(pr.photo || "") ? pr.photo : "", venues: "", n_papers: 0 };
    if (env.INTERCONTEXT_NETWORK === "off") {
      const channels = {};
      for (const key of ["feishu", "dingtalk", "wechat"]) {
        const value = env["PERSONAL_" + key.toUpperCase() + "_URL"];
        if (typeof value === "string" && /^https:\/\//.test(value)) channels[key] = value;
      }
      return json({ invited: true, profile: true, person, papers: [], coauthors: [], near: [], events: [], facets: pr.facets, channels, personal: true }, priv);
    }
    const [near, events] = await Promise.all([nearByIds(env, pr.near || []), eventsByIds(env, pr.events || [])]);
    // which relay this browser talks to (/t/<code>): the page keeps its claim apart for each (11-20)
    const test = !!(env.STAGING && env.TESTENV_CODE && /(?:^|;\s*)nr_env=test/.test(req.headers.get("cookie") || "")) || testDefault(env);
    return json(withInvitee({ gate: gated(env), invited: true, profile: true, ...test ? { test: true } : {}, person, papers: [], coauthors: [], near, reach: pr.reach || null, events, facets: pr.facets, sources: pr.sources || {}, peers: pr.peers || null, layout: pr.layout || null, wanted: /^[A-Z0-9]{4,16}$/.test(pr.wanted || "") ? pr.wanted : null }), priv);
  }
  try {
    if (inv.kind === "a") {
      // an attendee (11-21): their card from their CV; events in the city they registered for first; people in batches by
      // what they care about (the user: "活动里的人…你可以多用人。这些人不一定是推一个，可以是一批人…多几个做 tag cluster")
      const pe = await attendeeOf(env, inv.id);
      if (!pe) return json({ gate: gated(env), invited: true, guest: { name: "" } }, priv);
      const facets = await draftOf(env, inv.id);
      const judged = await judgedOf(env, inv.id);
      const [near, events] = await Promise.all([judged?.near ? nearByIds(env, judged.near) : clustersOf(env, facets, pe.venues), judged?.events ? eventsByIds(env, judged.events, judged.cross) : eventsOf(env, [], facets, pe.venues)]);
      return json(withInvitee({ gate: gated(env), invited: true, person: pe, papers: [], coauthors: [], near, reach: null, events, facets }), priv);
    }
    const pe = await env.PC.prepare("select id, name, institution, venues, n_papers from person where id = ?").bind(inv.id).first();
    if (!pe) return json({ gate: gated(env), invited: true, guest: { name: "" } }, priv);
    const papers = (await env.PC.prepare(`select ${PAPER_COLS}, au.pos, au.of_n from authorship au join paper p on p.id = au.paper_id where au.person_id = ? order by p.start_utc, p.title`).bind(pe.id).all()).results || [];
    let co = [], near = [], reach = null;
    if (papers.length) {
      const ids = papers.map((p) => p.id), qs = ids.map(() => "?").join(",");
      co = (await env.PC.prepare(`select distinct pe.id, pe.name, pe.institution from authorship au join person pe on pe.id = au.person_id where au.paper_id in (${qs}) and pe.id <> ? order by pe.name limit 40`).bind(...ids, pe.id).all()).results || [];
      near = await nearby(env, pe, papers, co);
      reach = await reachOf(env, pe, papers, co);
    }
    const facets = await draftOf(env, pe.id), judged = await judgedOf(env, pe.id);
    // where a model judged beforehand which events suit them and who is really close (and what links the two), that is
    // shown; the word matching below is only for those nobody was prepared for (11-19, the user: "做好呗")
    const events = judged?.events ? await eventsByIds(env, judged.events, judged.cross) : await eventsOf(env, papers, facets);
    if (judged?.near) near = await nearByIds(env, judged.near);
    return json(withInvitee({ gate: gated(env), invited: true, person: pe, papers, coauthors: co, near, reach, events, facets }), priv);
  } catch (e) {
    projectLog.error("me", 489, e);
    return json({ gate: gated(env), invited: true, error: "library_unavailable" }, priv);
  }
}

// people for an attendee, in batches by what they care about (11-21): for each of their first interests and skills, the
// first authors whose title holds that item's words (all of them, for an item of two or three words), their own city first,
// three at most per item and four items; each comes with the item that brings them, and any other item of theirs it shares
async function clustersOf(env, f, city) {
  const items = [...(f?.interest || []), ...(f?.skills || [])].filter((t) => t?.en), out = [], seen = new Set();
  const wordsOf = (t) => [...new Set((String(t.en).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOP.has(w)))].slice(0, 3);
  let groups = 0;
  for (const t of items.slice(0, 8)) {
    const words = wordsOf(t); if (!words.length) continue;
    const rows = (await env.PC.prepare(`select p.id pid, p.title, p.eventtype, p.venue, p.session, p.poster_position, p.start_utc, p.topic, pe.id, pe.name, coalesce(au.institution, pe.institution) institution
      from paper_fts f join paper p on p.id = f.paper_id join authorship au on au.paper_id = p.id and au.pos = 1 join person pe on pe.id = au.person_id
      where paper_fts match ? order by bm25(paper_fts, 0, 8, 2, 3, 0) limit 30`).bind(`title : (${words.map((w) => `"${w}"`).join(" AND ")})`).all().catch(() => ({ results: [] }))).results || [];
    const pick = rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.venue === city) - (a.r.venue === city) || a.i - b.i).map((x) => x.r)
      .filter((r) => !seen.has(String(r.id)) && seen.add(String(r.id))).slice(0, 3);
    if (!pick.length) continue;
    for (const r of pick) {
      const title = new Set(String(r.title || "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
      const also = items.filter((o) => o !== t && wordsOf(o).length && wordsOf(o).every((w) => title.has(w))).slice(0, 2);
      out.push({ ...r, cl: t.en, link: { en: `Also on ${t.en}`, zh: `也在做${t.zh || t.en}` }, tags: [t, ...also].map((x) => ({ en: String(x.en).slice(0, 30), zh: String(x.zh || "").slice(0, 14) })) });
    }
    if (++groups >= 4) break;
  }
  return out;
}

// the people closest to this author's work this year: first authors of the papers the library's full-text index ranks
// nearest to the words of their own titles and whose title shares two of those words (their own papers and co-authors
// left out), at most two per own paper and six in all; each comes with the paper that makes them close and where it is presented
const STOP = new Set("a an the of for and or in on to with via from by at as is are be using use based towards toward into over under between through without within beyond new novel learning model models neural network networks deep approach method methods framework analysis study data large efficient".split(" "));
async function nearby(env, pe, papers, co) {
  const skipP = new Set(papers.map((p) => String(p.id))), skipA = new Set([String(pe.id), ...co.map((c) => String(c.id))]);
  const out = [], seen = new Set();
  for (const mine of papers.slice(0, 4)) {
    const words = [...new Set((String(mine.title || "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOP.has(w)))].slice(0, 8);
    if (!words.length) continue;
    const rows = (await env.PC.prepare(`select p.id pid, p.title, p.eventtype, p.venue, p.session, p.poster_position, p.start_utc, p.topic, pe.id, pe.name, coalesce(au.institution, pe.institution) institution
      from paper_fts f join paper p on p.id = f.paper_id join authorship au on au.paper_id = p.id and au.pos = 1 join person pe on pe.id = au.person_id
      where paper_fts match ? order by bm25(paper_fts, 0, 8, 2, 3, 0) limit 40`).bind(`{title abstract topic} : (${words.map((w) => `"${w}"`).join(" OR ")})`).all().catch(() => ({ results: [] }))).results || [];
    // one shared word ("retrieval") is not closeness: their title has to share two of this title's words; the same city first
    const shared = (r) => { const t = new Set(String(r.title || "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []); return words.filter((w) => t.has(w)).length; };
    const close = rows.map((r, i) => ({ r, i, n: shared(r) })).filter((x) => x.n >= 2).sort((a, b) => (b.r.venue === mine.venue) - (a.r.venue === mine.venue) || b.n - a.n || a.i - b.i);
    let n = 0;
    for (const { r } of close) {
      if (skipP.has(String(r.pid)) || skipA.has(String(r.id)) || seen.has(String(r.id))) continue;
      seen.add(String(r.id)); out.push({ ...r, for: mine.id }); if (++n >= 2) break;
    }
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

// what a model judged for this person when their draft was built: the ids of the events that suit them, and the people
// really close to them, each with the line that links the two and two or three shared badges. Kept in the draft's row
// beside the six dimensions; absent for a draft built before this
async function judgedOf(env, id) {
  try {
    const r = await env.PC.prepare("select facets from person_draft where person_id = ?").bind(String(id)).first();
    const f = r?.facets ? JSON.parse(r.facets) : null;
    if (!f) return null;
    const s = (x, n) => String(x || "").slice(0, n);
    return {
      events: Array.isArray(f.events) ? f.events.slice(0, 6).map((x) => s(x, 80)).filter(Boolean) : null,
      cross: Array.isArray(f.cross) ? f.cross.slice(0, 2).map((x) => s(x, 80)).filter(Boolean) : [],
      // the matching over tables and the whole library (11-22, networking): up to ten, each with its strength and whether they came in
      near: Array.isArray(f.near) ? f.near.slice(0, 10).map((n) => ({ id: s(n.id, 40), pid: s(n.pid, 40), en: s(n.en, 120), zh: s(n.zh, 60),
        member: n.member === false ? false : undefined, strength: +n.strength || undefined,
        tags: (Array.isArray(n.tags) ? n.tags : []).slice(0, 3).map((t) => ({ en: s(t.en, 30), zh: s(t.zh, 14) })).filter((t) => t.en || t.zh) })).filter((n) => n.id) : null,
    };
  } catch { return null; }
}
async function eventsByIds(env, ids, cross = []) {
  try {
    const sid = [...ids, ...cross].filter((x) => !x.startsWith("luma:"));
    const rows = sid.length ? (await env.PC.prepare(`select id, venue, kind, title, start_utc, room, url from session where id in (${sid.map(() => "?").join(",")})`).bind(...sid).all()).results || [] : [];
    const by = new Map(rows.map((r) => [String(r.id), r]));
    for (const r of LUMA) by.set(r.id, { id: r.id, venue: r.venue, kind: r.kind, title: r.title, start_utc: r.start_utc, url: r.url, ...r.place ? { place: r.place } : {} });
    const all = ids.map((x) => by.get(x)).filter(Boolean), a = all.filter((e) => e.kind !== "After Party"), b = all.filter((e) => e.kind === "After Party"), out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
    // the other cities' strong fits after their own, marked
    for (const x of cross) { const e = by.get(x); if (e) out.push({ ...e, far: true }); }
    return out;
  } catch (e) { projectLog.error("eventsByIds", 575, e); return []; }
}
async function nearByIds(env, list) {
  try {
    if (!list.length) return [];
    const rows = (await env.PC.prepare(`select p.id pid, p.title, p.eventtype, p.venue, p.session, p.poster_position, p.start_utc, p.topic, pe.id, pe.name, coalesce(au.institution, pe.institution) institution
      from person pe join authorship au on au.person_id = pe.id join paper p on p.id = au.paper_id where pe.id in (${list.map(() => "?").join(",")})`).bind(...list.map((n) => n.id)).all()).results || [];
    // people who are not authors (att:, inv:) come from their draft's own row: name, institution, city; an h:<handle> with no
    // draft has nothing to show yet and is left out
    const others = list.filter((n) => /^(att|inv):/.test(n.id)), who = new Map();
    if (others.length) for (const r of (await env.PC.prepare(`select person_id, facets from person_draft where person_id in (${others.map(() => "?").join(",")})`).bind(...others.map((n) => n.id)).all()).results || []) {
      try { const w = JSON.parse(r.facets).who; if (w?.name) who.set(r.person_id, { id: r.person_id, name: String(w.name).slice(0, 80), institution: String(w.institution || "").slice(0, 120), venue: CITIES.includes(w.city) ? w.city : "" }); } catch { /* no row */ }
    }
    // their own agent on the network, where the library has one (the draft it was built from: agents/<handle>.json, cv:<handle>)
    const bots = new Map();
    for (const r of (await env.PC.prepare(`select person_id, src from person_draft where person_id in (${list.map(() => "?").join(",")})`).bind(...list.map((n) => n.id)).all().catch(() => ({}))).results || []) {
      const m = String(r.src || "").match(/^(?:agents\/([a-z][a-z0-9-]{2,40})\.json|cv:([a-z][a-z0-9-]{2,40}))$/); if (m) bots.set(String(r.person_id), m[1] || m[2]);
    }
    const extra = (n) => ({ link: { en: n.en, zh: n.zh }, tags: n.tags, ...n.member === false ? { member: false } : {}, ...n.strength ? { strength: n.strength } : {}, ...bots.has(n.id) ? { handle: bots.get(n.id) } : {} });
    return list.map((n) => { const w = who.get(n.id); if (w) return { ...w, ...extra(n) }; const r = rows.find((x) => String(x.id) === n.id && String(x.pid) === n.pid) || rows.find((x) => String(x.id) === n.id); return r ? { ...r, ...extra(n) } : null; }).filter(Boolean);
  } catch (e) { projectLog.error("nearByIds", 595, e); return []; }
}

// the events that may suit this author, to pick one from (11-19, the user: "这个 paper 没必要有，我觉得反而应该展示可以进行
// 单选的、能匹配到的活动"): workshops, tutorials, socials and the like whose title holds a word of their titles or of their
// distilled interests, skills and intent, the abstract counting for less; a word in the title is required; four at most,
// their own city first among equals
const CITIES = ["Sydney", "Atlanta", "Paris"];
const EV_KINDS = ["Workshop", "Tutorial", "Social", "Affinity Event", "Competition", "Expo Workshop", "Creative AI"];
const SERIES_FILLER = new Set(["neurips", "2026", "registration", "form", "workshop", "meetup", "event", "edition"]);
async function eventsOf(env, papers, f, city = "") {
  try {
    const words = new Set(), take = (t) => (String(t || "").toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).forEach((w) => { if (!STOP.has(w)) words.add(w); });
    papers.slice(0, 4).forEach((p) => take(p.title));
    for (const k of ["interest", "skills", "intent"]) (f?.[k] || []).forEach((t) => take(t.en));
    if (!words.size) return [];
    const rows = (await env.PC.prepare(`select id, venue, kind, title, start_utc, room, url, substr(coalesce(abstract, ''), 1, 900) abstract from session where kind in (${EV_KINDS.map(() => "?").join(",")})`).bind(...EV_KINDS).all()).results || [];
    const mine = new Set([...papers.map((p) => p.venue), city].filter(Boolean)), toks = (t) => new Set(String(t || "").toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []);
    // one event once (11-21, checked by the session that built the attendee drafts: the WiML workshop came once per city): the
    // same title less its city and the words every listing shares is the same event; their own city's, else the best, stays
    const cities = new Set([...rows, ...LUMA].map((r) => String(r.venue || "").toLowerCase()).flatMap((v) => v.match(/[\p{L}]+/gu) || []));
    const series = (t) => [...toks(t)].filter((w) => !cities.has(w) && !SERIES_FILLER.has(w)).sort().join(" ");
    const once = (xs) => { const seen = new Set(); return xs.filter((x) => { const k = series(x.r.title); if (!k || seen.has(k)) return !k; seen.add(k); return true; }); };
    const sessions = once(rows.map((r) => { const t = toks(r.title), a = toks(r.abstract); let nt = 0, na = 0; for (const w of words) { if (t.has(w)) nt++; else if (a.has(w)) na++; } return { r, nt, s: 3 * nt + na }; })
      .filter((x) => x.nt >= 1 && x.s >= 5).sort((x, y) => mine.has(y.r.venue) - mine.has(x.r.venue) || y.s - x.s))
      .map((x) => ({ ...x, far: mine.size > 0 && !mine.has(x.r.venue) })).filter((x) => !x.far || x.nt >= 2).slice(0, 4)
      .map(({ r, far }) => ({ id: r.id, venue: r.venue, kind: r.kind, title: r.title, start_utc: r.start_utc, room: r.room, url: r.url, ...far ? { far: true } : {} }));
    // and the after parties found on Luma (11-19, the user: "把 Luma 的也放两个进去"): the three that share most with them,
    // their own city first among equals, so there is always something for the evening; then one of each in turn, a session
    // first, so the two in sight are one of each
    // only parties that share something real with them (11-21, the same check: a screening, PauseAI and a generic meetup came
    // to someone in medical vision): a word of theirs in the title, or three in the description; none rather than filler
    const parties = once(LUMA.map((r) => { const t = toks(r.title), a = toks(r.about); let nt = 0, na = 0; for (const w of words) { if (t.has(w)) nt++; else if (a.has(w)) na++; } return { r, n: 3 * nt + na, nt, na }; })
      .filter((x) => x.nt >= 1 || x.na >= 3)
      .sort((x, y) => mine.has(y.r.venue) - mine.has(x.r.venue) || y.n - x.n || String(x.r.start_utc).localeCompare(String(y.r.start_utc))))
      .map((x) => ({ ...x, far: mine.size > 0 && !mine.has(x.r.venue) })).filter((x) => !x.far || x.n >= 6).slice(0, 3)
      .map(({ r, far }) => ({ id: r.id, venue: r.venue, kind: r.kind, title: r.title, start_utc: r.start_utc, url: r.url, ...far ? { far: true } : {} }));
    // their own city first; from the other two cities at most two, and only strong fits, each shown as a cross-city topic
    // (11-21, the user: "优先出当地的，但是其他两地非常符合意图的也很好，可以出两个跨地域专题卡片")
    const out = [];
    for (let i = 0; i < Math.max(sessions.length, parties.length); i++) { if (sessions[i]) out.push(sessions[i]); if (parties[i]) out.push(parties[i]); }
    let farN = 0;
    return out.filter((e) => !e.far || ++farN <= 2).sort((a, b) => !!a.far - !!b.far);
  } catch (e) {
    projectLog.error("events", 639, e);
    return [];
  }
}

// how many people this year work close to this author, in each city: no names (11-19, the user: "下面不要放具体的人名，放
// 一些数量化的东西…突出一下其实各个会场的人都有可能产生连接"). Close = an author of a paper whose title holds two of the words
// of one of this author's titles (the same rule as nearby); their own papers, themselves and their co-authors are left out
async function reachOf(env, pe, papers, co) {
  try {
    const groups = [];
    for (const mine of papers.slice(0, 4)) {
      const w = [...new Set((String(mine.title || "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((x) => !STOP.has(x)))].slice(0, 6);
      for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) groups.push(`("${w[i]}" AND "${w[j]}")`);
    }
    if (!groups.length) return null;
    const own = papers.slice(0, 20).map((p) => String(p.id)), skip = [String(pe.id), ...co.slice(0, 40).map((c) => String(c.id))];
    const where = `paper_fts match ? and p.id not in (${own.map(() => "?").join(",")}) and au.person_id not in (${skip.map(() => "?").join(",")})`;
    const from = "from paper_fts f join paper p on p.id = f.paper_id join authorship au on au.paper_id = p.id";
    const args = [`title : (${groups.join(" OR ")})`, ...own, ...skip];
    const rows = (await env.PC.prepare(`select p.venue venue, count(distinct au.person_id) people, count(distinct p.id) papers ${from} where ${where} and p.venue is not null group by p.venue`).bind(...args).all()).results || [];
    const all = await env.PC.prepare(`select count(distinct au.person_id) people, count(distinct p.id) papers ${from} where ${where}`).bind(...args).first();
    const total = await env.PC.prepare("select count(*) n from person").first().catch(() => null);
    return { total: total?.n || 0, people: all?.people || 0, papers: all?.papers || 0, venues: rows, mine: [...new Set(papers.map((p) => p.venue).filter(Boolean))] };
  } catch (e) {
    projectLog.error("reach", 664, e);
    return null;
  }
}

// what was distilled of a person beforehand from their own public pages (11-19, the user: "擅长的技术栈，擅长的产品形态，
// 研究命题，能蒸一些好理解的东西出来…那这个东西本身就可以生成卡了"), in the network's own three dimensions plus two plain
// ones (the user: "为什么没有 Intent Interest taste 这些产品维度？"; "Built也很奇怪，要么就直接是repo"):
//   intent   what they want now            interest  what they work on and care about      taste  what they like
//   skills   what they are good at, then the named tools they used (never an organisation's name)
//   repos    their public code repositories, by name
// The table is optional: without it, or without a row, the page shows the programme's facts alone. A draft written
// with the first names (seeking, research, likes, can) is read as the same things.
const FACETS = ["intent", "interest", "taste", "skills", "tools", "repos"];
const OLD = { intent: "seeking", interest: "research", taste: "likes", skills: "can" };
// an attendee with no paper (11-21, the CV people): who they are comes from their draft's row, keyed att:<id>
async function attendeeOf(env, id) {
  try {
    const r = await env.PC.prepare("select facets from person_draft where person_id = ?").bind(String(id)).first();
    const w = r?.facets ? JSON.parse(r.facets).who : null;
    const city = CITIES.includes(w?.city) ? w.city : "";
    return w?.name ? { id: String(id), name: String(w.name).slice(0, 80), institution: String(w.institution || "").slice(0, 120), venues: city, n_papers: 0 } : null;
  } catch { return null; }
}
async function draftOf(env, id) {
  try {
    const r = await env.PC.prepare("select facets from person_draft where person_id = ?").bind(String(id)).first();
    const f = r?.facets ? JSON.parse(r.facets) : null;
    if (!f) return null;
    const out = {};
    const safeUrl = (x) => (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(String(x || "")) ? x : "");
    for (const k of FACETS) out[k] = (Array.isArray(f[k]) ? f[k] : Array.isArray(f[OLD[k]]) ? f[OLD[k]] : []).slice(0, 5).map((t) => ({ ...(k === "tools" ? { name: String(t.name || "").slice(0, 40), g: /^[a-z]{2,12}$/.test(String(t.g || "")) ? t.g : "" }
      : k === "repos" ? { name: String(t.name || "").slice(0, 50), url: safeUrl(t.url), en: String(t.en || "").slice(0, 60), zh: String(t.zh || "").slice(0, 30) }
      : { en: String(t.en || "").slice(0, 60), zh: String(t.zh || "").slice(0, 30), g: /^[a-z]{2,12}$/.test(String(t.g || "")) ? t.g : "" }),
      // the words it was distilled from and where they stand (shown on hover / on a tap), so the person can judge it
      q: String(t.q || "").slice(0, 240), from: String(t.from || "").slice(0, 80), u: /^https:\/\/[^\s"<>]{4,300}$/.test(String(t.u || "")) ? t.u : "" })).filter((t) => t.name || t.en || t.zh);
    return FACETS.some((k) => out[k].length) ? out : null;
  } catch { return null; }
}

// what the relay is told once, as the person's own first message (its limit is 500 characters): who they are and what
// they bring, and what they would like back. The page never writes this.
async function introText(env, inv, lang, drop = [], pick = {}) {
  const zh = lang !== "en", cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  if (inv.kind === "g") return cut(zh ? `我是受邀来的 ${inv.name}，不在 NeurIPS 2026 的作者名单里。先问我在做什么、这次想见什么样的人；我也可以发一个链接给你读。` : `I am ${inv.name}, here by invitation and not on the NeurIPS 2026 author list. Ask me what I work on and who I would like to meet here; I can also send a link for you to read.`, 480);
  if (inv.kind === "h") {
    // someone invited by their own address: who they are and what they look for here, from their profile
    const pr = await profileOf(env, inv.handle) || { name: inv.handle, institution: "", facets: {} }, f = pr.facets || {}, gone = new Set(drop);
    const kept = (k, n) => (f[k] || []).map((t, i) => (gone.has(`${k}:${i}`) ? "" : zh ? t.zh || t.en : t.en || t.zh)).filter(Boolean).slice(0, n).join(zh ? "、" : ", ");
    const want = kept("intent", 4), care = kept("interest", 3);
    const ev = !pick.ev ? null : pick.ev.startsWith("luma:") ? LUMA.find((x) => x.id === pick.ev) || null : await env.PC.prepare("select title, venue from session where id = ?").bind(pick.ev).first().catch(() => null);
    return cut(zh
      ? `我是受邀来的 ${pr.name}（${pr.institution}），不是 NeurIPS 作者。我这次想找：${want}。我关心：${care}。${ev ? `我想去「${cut(String(ev.title || ""), 50)}」（${ev.venue || ""}）。` : ""}${pick.city ? `优先在 ${pick.city} 找人。` : ""}请记下。再告诉我两三位这届最值得我见的具体的人、为什么、在哪能见到。`
      : `I am ${pr.name} (${pr.institution}), here by invitation, not a NeurIPS author. Here I look for: ${want}. I care about: ${care}.${ev ? ` I want to go to "${cut(String(ev.title || ""), 50)}" (${ev.venue || ""}).` : ""}${pick.city ? ` Look in ${pick.city} first.` : ""} Keep it as my profile. Then tell me two or three specific people this year most worth meeting, why, and where to find them.`, 480);
  }
  const att = inv.kind === "a";
  const pe = att ? await attendeeOf(env, inv.id) : await env.PC.prepare("select id, name, institution, venues from person where id = ?").bind(inv.id).first().catch(() => null);
  if (!pe) return "";
  const ps = att ? [] : (await env.PC.prepare("select p.title from authorship au join paper p on p.id = au.paper_id where au.person_id = ? order by p.start_utc limit 3").bind(pe.id).all().catch(() => ({ results: [] }))).results || [];
  const titles = ps.map((p) => `"${cut(String(p.title || ""), 90)}"`).join("; ");
  // with a draft: the tags they kept (the ones they tapped away are left out), then the same request
  const f = await draftOf(env, pe.id);
  if (f) {
    const gone = new Set(drop), kept = (k, n) => f[k].map((t, i) => (gone.has(`${k}:${i}`) ? "" : k === "tools" || k === "repos" ? t.name : zh ? t.zh || t.en : t.en || t.zh)).filter(Boolean).slice(0, n).join(zh ? "、" : ", ");
    const L = zh ? { intent: "意图", interest: "兴趣", taste: "品味", skills: "会", tools: "用过", repos: "代码库" } : { intent: "intent", interest: "interest", taste: "taste", skills: "skills", tools: "tools", repos: "repos" };
    const about = FACETS.map((k) => [k, kept(k, k === "tools" || k === "repos" ? 3 : 2)]).filter(([, v]) => v).map(([k, v]) => `${L[k]}: ${v}`).join(zh ? "；" : "; ");
    const head = zh ? `我是受邀来的 ${pe.name}${pe.institution ? `（${pe.institution}）` : ""}，NeurIPS 2026 ${att ? "参会者" : "作者"}。我确认了关于我的这些：` : `I am ${pe.name}${pe.institution ? ` (${pe.institution})` : ""}, a NeurIPS 2026 ${att ? "attendee" : "author"} here by invitation. I confirmed this about me: `;
    // what they picked on the card, if anything: one event, one city to look in first
    const ev = !pick.ev ? null : pick.ev.startsWith("luma:") ? LUMA.find((x) => x.id === pick.ev) || null : await env.PC.prepare("select title, venue from session where id = ?").bind(pick.ev).first().catch(() => null);
    const picked = (ev ? (zh ? `。我想去的活动：「${cut(String(ev.title || ""), 60)}」（${ev.venue || ""}）` : `. An event I want to go to: "${cut(String(ev.title || ""), 60)}" (${ev.venue || ""})`) : "")
      + (pick.city ? (zh ? `。优先在 ${pick.city} 会场找人` : `. Look in ${pick.city} first`) : "");
    const tail = picked + (zh ? (att ? "。请记下。再告诉我两三位这届最值得我见的具体的人、为什么、在哪能见到。" : "。请记下。再告诉我我的报告在哪天哪里，和两三位这届最值得我见的具体的人、为什么、在哪能见到。") : (att ? ". Keep it as my profile. Then tell me two or three specific people this year most worth meeting, why, and where to find them." : ". Keep it as my profile. Then tell me when and where I present, and two or three specific people this year most worth meeting, why, and where to find them."));
    return head + cut(about, 480 - head.length - tail.length) + tail;
  }
  return cut(zh
    ? `我是受邀来的 ${pe.name}${pe.institution ? `（${pe.institution}）` : ""}，NeurIPS 2026 的作者${pe.venues ? `，${pe.venues}` : ""}。我已确认这是我。我的论文：${titles}。告诉我我的报告在哪天、哪里，再说两三位这届最值得我见的具体的人、为什么、在哪能见到。`
    : `I am ${pe.name}${pe.institution ? ` (${pe.institution})` : ""}, an author at NeurIPS 2026${pe.venues ? ` (${pe.venues})` : ""}, here by invitation; I confirmed this is me. My papers: ${titles}. Tell me when and where I present, then two or three specific people this year most worth meeting for my work, why, and where to find them.`, 480);
}

/* ---------- a person's own page (11-30, the user: "owner决定，默认公开，但也可以不启用") ----------
   <handle>.<root>/ shows a visitor the person's scene, name and role and a dialog about them only (scenes/visit.html); the
   owner on their own address sees their scene draw in first (scenes/intro.js), then their home. The relay decides: its
   /a/<handle>/profile carries scene_page (the owner's switch), look (the scene) and ask (whether their agent answers
   visitors) only while its SCENE_PAGES is on; without them, or with the switch off, everything stays as it was.
   Isolation (the user: "千万不要出现上下文没有隔离好导致问题"): the scene, the page and the dialog are read from the one relay
   this request talks to (test or production, the same rule as /api), kept apart per relay; the visitor's question goes to
   /a/<this address's handle>/visit only, with none of the browser's cookies or our keys; the page holds the visitor's own
   few turns, the relay keeps none. */
const SCENES = new Map();
export async function sceneOf(env, h, test) {
  const handle = env.INTERCONTEXT_NETWORK === "off" ? /^[a-z][a-z0-9-]{2,29}$/ : /^[a-z][a-z0-9-]{1,23}$/;
  if (!h || !handle.test(h)) return null;
  const k = `${test ? "t" : "p"}:${h}`, c = SCENES.get(k);
  if (c && Date.now() - c.at < (c.v ? 60e3 : 20e3)) return c.v;
  const svc = test ? env.STAGING : env.RELAY, host = test ? STAGING_HOST : RELAY_HOST;
  let v = null;
  if (svc && (!test || env.TESTENV_CODE)) {
    const d = await fetchRelayProfile(svc, new Request(`https://${host}/a/${h}/profile`, { headers: { accept: "application/json", ...test ? { "x-testenv": String(env.TESTENV_CODE) } : {} } }));
    // a relay without the switch (SCENE_PAGES off) or without a scene: no page, the door as before
    if (d?.name && typeof d.scene_page === "boolean" && d.look && typeof d.look === "object") {
      // the page shows the look's own name when it has one (the user: "统一 yusen"), else the profile's
      // (never a name the spec writer made up: only one that is part of the profile's own name, e.g. "Yusen" of "陈宇森 Chen Yusen")
      const ln = d.look && typeof d.look.name === "string" ? d.look.name.trim() : "", pageName = ln && String(d.name || "").toLowerCase().includes(ln.toLowerCase()) ? ln : d.name;
      v = { handle: h, name: String(pageName).slice(0, 80), affiliation: String(d.affiliation || "").slice(0, 120), role: String(d.role || "").slice(0, 60), look: d.look, ask: d.ask === true, on: d.scene_page };
      // a handle folded into another (shown as one name, the profile is theirs): the page lives at the profile's own address
      if (typeof d.handle === "string" && /^[a-z][a-z0-9-]{1,23}$/.test(d.handle) && d.handle !== h) v.moved = d.handle;
    }
  }
  SCENES.set(k, { v, at: Date.now() });
  if (SCENES.size > 500) SCENES.delete(SCENES.keys().next().value);
  return v;
}
// what the page may know of the person: never the switch, nothing of the owner's
const scenePublic = (sc) => ({ handle: sc.handle, name: sc.name, affiliation: sc.affiliation, role: sc.role, look: sc.look, ask: sc.ask });
const sceneIntro = (sc) => `${sceneData(sc)}<script src="/scenes/props.js" defer></script><script src="/scenes/engine.js" defer></script><script src="/scenes/intro.js" defer></script>`;
const sceneData = (sc) => `<script id="scene-data" type="application/json">${JSON.stringify(scenePublic(sc)).replace(/</g, "\\u003c")}</script>`;
// An invited person's own scene (first500 specs, scripts/scenes/load-invitee-specs.mjs): a row of the site's PC database,
// table scene_spec, one per invitee id and store ("t" for browsers on the test relay, "p" for production; the two never
// cross), kept already stripped to what the page draws (no quotes, no sources). Behind the site's SCENE_PAGES: "test" for
// browsers on the test relay only, "on" for everyone; anything else off
export const siteScenes = (env, test) => env.SCENE_PAGES === "on" || (env.SCENE_PAGES === "test" && !!test);
const INV_SCENES = new Map();
export async function inviteeScene(env, inv, test) {
  const id = inviteeIdOf(inv);
  if (!env.PC || !/^(?:p\d{1,9}|a[0-9a-f]{12})$/.test(id)) return null;
  const k = `${test ? "t" : "p"}:${id}`, c = INV_SCENES.get(k);
  if (c && Date.now() - c.at < 300e3) return c.v;
  const row = await env.PC.prepare("select spec from scene_spec where invitee_id = ? and env = ?").bind(id, test ? "t" : "p").first().catch(() => null);
  let v = null;
  try { v = row?.spec ? inviteeLook(JSON.parse(row.spec), id) : null; } catch { v = null; }
  INV_SCENES.set(k, { v, at: Date.now() });
  if (INV_SCENES.size > 1000) INV_SCENES.delete(INV_SCENES.keys().next().value);
  return v;
}
// what the page draws of a spec, and nothing else: no quotes, no sources, no tags
const HEX6 = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i, txt = (x, n) => String(x ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
export function inviteeLook(s, id) {
  if (!s || typeof s !== "object" || !/^[a-z]{2,12}$/.test(String(s.template || ""))) return null;
  const palette = (Array.isArray(s.palette) ? s.palette : []).filter((c) => HEX6.test(String(c))).slice(0, s.template === "fiesta" ? 5 : 3);
  if (!palette.length || !txt(s.name, 80)) return null;
  const af = s.affiliation && typeof s.affiliation === "object" ? s.affiliation : {};
  const look = { template: s.template, palette, seed: Number.isSafeInteger(s.seed) ? s.seed : 0,
    words: (Array.isArray(s.words) ? s.words : []).map((w) => txt(typeof w === "string" ? w : w?.text, 60)).filter(Boolean).slice(0, 6).map((text) => ({ text })),
    props: (Array.isArray(s.props) ? s.props : []).filter((p) => /^[a-z]{2,16}$/.test(String(p))).slice(0, 7) };
  // fiesta's brand (the colour of what they build, its mascot a prop): 11-30, the design session
  if (s.brand && HEX6.test(String(s.brand.colour || ""))) look.brand = { colour: s.brand.colour, ...(/^[a-z]{2,16}$/.test(String(s.brand.mascot || "")) ? { mascot: s.brand.mascot } : {}) };
  for (const k of ["bg", "bg2"]) if (HEX6.test(String(s[k] || ""))) look[k] = s[k];
  if (s.tone === "disc" || s.tone === "wave") look.tone = s.tone;
  return { handle: `i${fnv(id)}`, name: txt(s.name, 80), affiliation: txt(af.institution, 120), role: txt(af.role, 80), look };
}
// the owner on their own address: their invitation for it in this browser, or the session of the relay this request talks to
// owning this handle (an owner link, a code typed in the chat). Anything else is a visitor
async function ownerHere(req, env, u, h, test) {
  if (env.INTERCONTEXT_NETWORK === "off") return (await codeInv(req, env, u))?.handle === h;
  const ck = req.headers.get("cookie") || "";
  const tok = (ck.match(/(?:^|;\s*)nr_inv=([A-Za-z0-9_.-]{4,160})/) || [])[1];
  const v = tok ? await inviteOf(env, tok) : null;
  if (v?.kind === "h" && v.handle === h) return true;
  if (!/(?:^|;\s*)__Host-andbot_session=[^;]/.test(ck)) return false;
  const svc = test ? env.STAGING : env.RELAY;
  if (!svc) return false;
  const hd = new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin, cookie: ck });
  if (test) hd.set("x-testenv", String(env.TESTENV_CODE));
  const r = await svc.fetch(new Request(`https://${test ? STAGING_HOST : RELAY_HOST}/whoami`, { method: "POST", headers: hd, body: "{}" })).catch(() => null);
  return String((r?.ok ? await r.json().catch(() => null) : null)?.handle || "") === h;
}
async function ownPageFetch(req, u, origin) {
  // the origin is only ever one of profiles.js OWN_PAGES, never taken from the request; nothing of the visitor's session here
  // (cookies, auth) and no hop-by-hop header goes to it
  const t = new URL(u.pathname + u.search, origin), hd = new Headers(req.headers);
  for (const k of ["cookie", "authorization", "proxy-authorization", "connection", "keep-alive", "te", "trailer", "transfer-encoding", "upgrade", "x-relay-key", "x-claim-key", "x-testenv"]) hd.delete(k);
  const r = await fetch(new Request(t, { method: req.method, headers: hd, body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body, redirect: "manual" }));
  const out = new Headers(r.headers);
  out.delete("set-cookie");
  // a redirect within that page's own site stays on this address
  const loc = out.get("location");
  if (loc) { try { const l = new URL(loc, origin); if (l.origin === new URL(origin).origin) out.set("location", `${u.origin}${l.pathname}${l.search}${l.hash}`); } catch { /* as sent */ } }
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: out });
}
async function scenePage(req, env, u, sc, local) {
  const page = await env.ASSETS.fetch(new Request(new URL("/scenes/visit", u)));
  if (!page.ok) return env.ASSETS.fetch(req);
  const html = (await page.text()).replace("</head>", `${await og(env, u, local)}${sceneData(sc)}</head>`);
  return new Response(req.method === "HEAD" ? null : html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-cache", vary: "cookie", "referrer-policy": "no-referrer", ...NOINDEX } });
}
async function sceneApi(req, env, u, h, test) {
  if (!h) return json({ error: "not_found" }, {}, 404);
  if (u.pathname === "/api/scene") {
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, {}, 405);
    const sc = await sceneOf(env, h, test);
    return sc && sc.on ? json(scenePublic(sc), { "cache-control": "private, no-cache", vary: "cookie" }) : json({ error: "not_found" }, {}, 404);
  }
  // what a visitor can take away whole (the octopus's sheet, 11-30): the relay answers for this address's person, behind the
  // same guard and their rule for everyone; nothing of the browser goes along but its address, for the rate
  if (u.pathname === "/api/downloads") {
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, {}, 405);
    const svc = test ? env.STAGING : env.RELAY;
    if (!svc || (test && !env.TESTENV_CODE)) return json({ error: "unavailable" }, {}, 503);
    const hd = new Headers({ accept: "application/json" }), ip = req.headers.get("cf-connecting-ip");
    if (ip) hd.set("cf-connecting-ip", ip);
    if (test) hd.set("x-testenv", String(env.TESTENV_CODE));
    const r = await svc.fetch(new Request(`https://${test ? STAGING_HOST : RELAY_HOST}/a/${h}/downloads`, { headers: hd }));
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store", ...NOINDEX } });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, {}, 405);
  // this address's own pages only, never another site's script
  const o = req.headers.get("origin");
  if (o && o !== u.origin) return json({ error: "forbidden" }, {}, 403);
  const body = await req.text();
  if (body.length > 8192) return json({ error: "too_large" }, {}, 413);
  const svc = test ? env.STAGING : env.RELAY;
  if (!svc || (test && !env.TESTENV_CODE)) return json({ error: "unavailable" }, {}, 503);
  // only what the relay needs: no cookie, no session, no invitation or vouching key of ours
  const hd = new Headers({ "content-type": "application/json", accept: /ndjson/.test(req.headers.get("accept") || "") ? "application/x-ndjson" : "application/json" });
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) hd.set("cf-connecting-ip", ip);
  if (test) hd.set("x-testenv", String(env.TESTENV_CODE));
  // the scene's text in the viewer's own language (made once by the relay); this address's cached scene is read again after it
  const lang = u.pathname === "/api/scene-lang";
  const r = await svc.fetch(new Request(`https://${test ? STAGING_HOST : RELAY_HOST}/a/${h}/${lang ? "scene-lang" : "visit"}`, { method: "POST", headers: hd, body }));
  if (lang && r.ok) SCENES.delete(`${test ? "t" : "p"}:${h}`);
  const out = new Headers({ "content-type": r.headers.get("content-type") || "application/json", "cache-control": "no-store", ...NOINDEX });
  return new Response(r.body, { status: r.status, headers: out });
}

async function ownerLink(req, env, u, test, code) {
  const svc = test ? env.STAGING : env.RELAY, host = test ? STAGING_HOST : RELAY_HOST;
  const nope = () => new Response(null, { status: 302, headers: { location: "/?owner=expired", "cache-control": "no-store", ...NOINDEX } });
  if (!svc || (test && !env.TESTENV_CODE)) return nope();
  const hd = () => { const h = new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin }); if (test) h.set("x-testenv", String(env.TESTENV_CODE)); return h; };
  const s0 = await svc.fetch(new Request(`https://${host}/identity/session`, { method: "POST", headers: hd(), body: "{}" })).catch(() => null);
  const c0 = ((s0?.headers.get("set-cookie") || "").match(/__Host-andbot_session=([^;]+)/) || [])[1];
  if (!c0) return nope();
  const h1 = hd(); h1.set("cookie", `__Host-andbot_session=${c0}`);
  const r = await svc.fetch(new Request(`https://${host}/identity/ownlink`, { method: "POST", headers: h1, body: JSON.stringify({ code }) })).catch(() => null);
  const c1 = ((r?.headers.get("set-cookie") || "").match(/__Host-andbot_session=([^;]+)/) || [])[1];
  if (!r?.ok || !c1) return nope();
  const h = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", ...NOINDEX });
  h.append("set-cookie", `__Host-andbot_session=${c1}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
  h.append("set-cookie", "nr_inv=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
  h.append("set-cookie", test ? "nr_env=test; Path=/; Max-Age=604800; Secure; HttpOnly; SameSite=Lax" : "nr_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>neu.rip</title><script>try{Object.keys(localStorage).forEach(function(k){if(/^nr[-_]/.test(k))localStorage.removeItem(k)});sessionStorage.clear()}catch(e){}location.replace("/context")</script>`, { headers: h });
}
