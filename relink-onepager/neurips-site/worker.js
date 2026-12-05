// The personal-agent site: one page for the owner's chat and settings on www.<SITE_DOMAIN>, and a public page for each
// agent on <handle>.<SITE_DOMAIN>. /api/* goes to the relay (service binding RELAY), /join/* to the join worker (JOIN).
// Run locally, *.localhost hosts are mapped onto the configured domain before routing (localSite).
//
// Configuration (all optional):
//   SITE_DOMAIN       the hosted domain the site answers on (default "site.invalid")
//   SITE_NAME         the name shown in the title and link previews (default: SITE_DOMAIN)
//   JOIN_ORIGIN       where the join (onboarding) site lives (default "https://lab.invalid")
//   PERSONAL_ORIGIN   the relay's own public origin, for avatar URLs it returns
//   PERSONAL_FEISHU_URL / PERSONAL_DINGTALK_URL / PERSONAL_WECHAT_URL   the owner's channel entry links
//   UI + UI_EVENTS    a D1 database and "on" to collect anonymous UI events (ui-events.js)
import { loopOptin, loopPhone } from "../loop-optin.js";
import { observeWorker } from "../../relink-relay/live/observability.js";
import { profileHost, siteDomain } from "./profiles.js";
import { limitUiRows, parseBatch, readReport, readUiBody, rollupAndPrune, writeRows } from "./ui-events.js";

// Service bindings pick the Worker; the host only has to be a valid name.
const RELAY_HOST = "relay.invalid";
const NOINDEX = { "x-robots-tag": "noindex, nofollow" };
const DEFAULT_JOIN_ORIGIN = "https://lab.invalid";
const json = (d, extra = {}, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", ...NOINDEX, ...extra } });
const siteName = (env) => String(env.SITE_NAME || siteDomain(env));
const isLocal = (host) => host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");

class ProfileUnavailable extends Error {}

// Local development has one site Worker. A restart drops these temporary references
// and the next visit checks the original browser session again.
const localOwners = new Map();
const ownerCookie = "__Host-local-owner";
function localOwnerKey() { return crypto.randomUUID(); }
function sweepLocalOwners() {
  const now = Date.now();
  for (const [key, entry] of localOwners) if (entry.until <= now) localOwners.delete(key);
}

async function localOwnerNavigation(req, env, url, personal, main) {
  const headers = { "cache-control": "no-store", "referrer-policy": "origin", ...NOINDEX };
  const check = url.pathname.match(/^\/local-owner\/([a-z][a-z0-9-]{1,39})$/);
  if (check && url.origin === main.origin && req.method === "GET") {
    const handle = check[1], target = new URL(main.origin);
    target.hostname = handle + ".localhost";
    const who = await whoami(req, env, new URL("https://www." + siteDomain(env)));
    if (who?.handle !== handle) return new Response(null, { status: 303, headers: { ...headers, location: target.origin + "/#local-visitor" } });
    const session = (req.headers.get("cookie") || "").match(/(?:^|;\s*)(__Host-andbot_session=[a-f0-9]{64})(?:;|$)/);
    if (!session) throw new ProfileUnavailable();
    const ticket = localOwnerKey();
    localOwners.set(ticket, { origin: target.origin, session: session[1], until: Date.now() + 30000, ticket: true });
    headers["content-security-policy"] = "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'; form-action " + target.origin;
    return new Response('<form method="post" action="' + target.origin + '/local-owner"><input type="hidden" name="ticket" value="' + ticket + '"></form><script>document.forms[0].submit()</script>', { headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
  }
  if (personal && url.pathname === "/local-owner" && req.method === "POST") {
    if (req.headers.get("origin") !== main.origin) return new Response(null, { status: 403, headers });
    const ticket = (await req.formData()).get("ticket"), entry = localOwners.get(ticket);
    if (!entry?.ticket || entry.origin !== url.origin) return new Response("Open your personal address again.", { status: 403, headers });
    localOwners.delete(ticket);
    const key = localOwnerKey();
    localOwners.set(key, { origin: url.origin, session: entry.session, until: Date.now() + 3600000 });
    return new Response(null, { status: 303, headers: { ...headers, location: "/", "set-cookie": ownerCookie + "=" + key + "; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax" } });
  }
}

export default observeWorker("personal-agent-site", {
  async fetch(req, env, ctx) {
    try {
      if (isLocal(new URL(req.url).hostname)) return await localSite(req, env, ctx);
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

// Paths of the hosted network's own pages (directory, recommendations, groups). This site has none of them; they answer
// 404 before any service is reached, so an old link never shows an error page.
const NETWORK_PATHS = /^\/(?:pc\/|peer$|api\/(?:conn(?:\/|$)|hf\/|invitee\/|intro$|viewed$|shown$|gathers$|sim$)|[it]\/|official(?:\/|$)|admin\/(?!dingtalk\/start$|ui-events$))/;

// Keep browser cookies on the local site. Only an exact local Origin is translated to the virtual site origin that the
// relay already verifies.
async function localSite(req, env, ctx) {
  const local = new URL(req.url);
  const personal = local.hostname.match(/^([a-z][a-z0-9-]{1,39})\.localhost$/);
  if (!personal && !["localhost", "127.0.0.1", "[::1]"].includes(local.hostname)) return new Response("Unknown local site", { status: 404 });
  if (env.LOG_ENV === "local" && env.PERSONAL_ORIGIN) {
    const main = new URL(env.PERSONAL_ORIGIN);
    if (main.hostname === "localhost" && main.port === local.port && main.protocol === local.protocol) {
      if (local.pathname === "/local-owner" || local.pathname.startsWith("/local-owner/")) {
        sweepLocalOwners();
        const navigation = await localOwnerNavigation(req, env, local, personal, main);
        if (navigation) return navigation;
      }
      const key = (req.headers.get("cookie") || "").match(/(?:^|;\s*)__Host-local-owner=([a-f0-9-]{36})(?:;|$)/)?.[1];
      const owner = localOwners.get(key);
      if (personal && owner && !owner.ticket && owner.until > Date.now() && owner.origin === local.origin) {
        const headers = new Headers(req.headers);
        const rest = (headers.get("cookie") || "").split(";").map(v => v.trim()).filter(v => v && !v.startsWith("__Host-andbot_session=") && !v.startsWith(ownerCookie + "="));
        headers.set("cookie", [...rest, owner.session].join("; "));
        req = new Request(req, { headers });
      }
    }
  }
  const origin = req.headers.get("origin");
  if (origin && origin !== local.origin) return new Response("Unexpected origin", { status: 403 });
  if (req.method === "POST" && local.pathname.startsWith("/api/identity/") && origin !== local.origin) {
    return json({ ok: false, error: "forbidden_origin" }, { "cache-control": "no-store" }, 403);
  }
  if (local.hostname === "connect.localhost") return env.CONNECT_HTTP.fetch(req);
  const path = local.pathname;
  if (path === "/admin/dingtalk/start" && req.method === "POST") return env.RELAY.fetch(req);
  if (NETWORK_PATHS.test(path)) return new Response("Not found", { status: 404 });
  if (path === "/bind" || path.startsWith("/bind/")) {
    if (!env.LOCAL_CHAT_SITE) return new Response("Local bind page unavailable", { status: 503 });
    return env.LOCAL_CHAT_SITE.fetch(req);
  }
  if (path === "/mcp" || /^\/(?:mcp|a|a2a|f)\//.test(path)) return env.RELAY.fetch(req);
  if (local.hostname === "lab.localhost") {
    const url = new URL(req.url), join = new URL(env.JOIN_ORIGIN || DEFAULT_JOIN_ORIGIN);
    url.protocol = join.protocol;
    url.host = join.host;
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
  const domain = siteDomain(env);
  const u = new URL(req.url);
  u.protocol = "https:";
  u.host = (personal ? personal[1] : "www") + "." + domain;
  u.port = "";
  const headers = new Headers(req.headers);
  if (origin) headers.set("origin", u.origin);
  const adapted = new Request(new Request(u, req), { headers });
  const result = await siteFetch(adapted, env, ctx, local);
  const out = new Headers(result.headers);
  const location = out.get("location");
  if (location) {
    const target = new URL(location, u);
    if (target.hostname.endsWith("." + domain)) {
      const sub = target.hostname.slice(0, -domain.length - 1);
      const base = new URL(local.origin);
      base.hostname = sub === "www" ? "localhost" : sub + ".localhost";
      out.set("location", base.origin + target.pathname + target.search + target.hash);
    }
  }
  if (/text\/html/i.test(out.get("content-type") || "")) {
    const main = new URL(local.origin); main.hostname = "localhost";
    out.append("content-security-policy", `connect-src 'self'; frame-src 'self' ${main.origin}; form-action 'self'; base-uri 'self'`);
  }
  return new Response(result.body, { status: result.status, headers: out });
}

async function siteFetch(req, env, ctx, browserUrl = new URL(req.url)) {
  const u = new URL(req.url), domain = siteDomain(env), www = "www." + domain;
  if (u.hostname === domain) { u.hostname = www; return Response.redirect(u.toString(), 301); }
  if (NETWORK_PATHS.test(u.pathname)) return new Response("Not found", { status: 404, headers: NOINDEX });
  const hh = profileHost(u.hostname, domain);
  if (hh && req.method === "GET" && u.pathname === "/.well-known/agent-card.json") {
    return env.RELAY.fetch(new Request(new URL("/a/" + hh + "/card", env.PERSONAL_ORIGIN || u.origin), req));
  }
  // Any other name under the domain (a reserved subdomain such as img.) goes to its own origin untouched.
  if (u.hostname !== www && !hh) return fetch(req);
  if (u.pathname === "/api/ui") return uiCollect(req, env, ctx, u, hh);
  if (u.pathname === "/admin/ui-events") return uiReport(req, env, u);
  // A handle the relay does not know goes to www with the path kept.
  if (hh && !u.pathname.startsWith("/api/") && !await profileOf(env, hh)) {
    return new Response(null, { status: 302, headers: { location: `https://${www}${u.pathname}${u.search}`, "cache-control": "no-store", ...NOINDEX } });
  }
  if (u.pathname === "/im/optin") return loopOptin(req, u, env);
  // A one-time owner link from the owner's own chat: /o/<code> starts a session with the relay, spends the code there
  // (/identity/ownlink binds the session to the agent) and opens the settings.
  const ol = u.pathname.match(/^\/o\/[tp]?([a-f0-9]{24})$/);
  if (ol) return ownerLink(env, u, ol[1]);
  // A file an agent shared (relay context/file-share.js): GET only, nothing of the visitor's goes with it.
  const fl = u.pathname.match(/^\/f\/([\w-]{40,1200})$/);
  if (fl && (req.method === "GET" || req.method === "HEAD")) return env.RELAY.fetch(new Request(`https://${RELAY_HOST}/f/${fl[1]}`, { method: req.method }));
  if (u.pathname === "/me") return me(req, env, u, browserUrl);
  const frame = u.pathname.match(/^\/owner-home\/([a-z][a-z0-9-]{2,29})$/);
  if (frame && u.hostname === www) return ownerFrame(req, env, u, browserUrl, frame[1]);
  if ((u.pathname === "/join" || u.pathname.startsWith("/join/")) && env.JOIN) return joinProxy(req, env, u);
  if (u.pathname === "/" || u.pathname === "/index.html") return homePage(req, env, u, hh, browserUrl);
  // The answer's pictures never change once made: kept at the edge, so later views do not cross to the relay again.
  const pic = typeof caches !== "undefined" && req.method === "GET" && /^\/api\/(?:d\/[a-f0-9]{10,24}\/[a-z0-9-]{1,24}|p\/[a-f0-9]{16,32})\.(?:jpg|png|gif)$/.test(u.pathname);
  const picKey = pic ? new Request(`https://pic.cache${u.pathname}`) : null;
  if (pic) { const hit = await caches.default.match(picKey).catch(() => null); if (hit) return hit; }
  const kept = (r) => { if (!pic || !r.ok) return r; const c = new Response(r.body, r); c.headers.set("cache-control", "public, max-age=31536000, immutable"); c.headers.delete("set-cookie"); ctx.waitUntil(caches.default.put(picKey, c.clone()).catch(() => null)); return c; };
  if (u.pathname === "/api/scene" || u.pathname === "/api/visit" || u.pathname === "/api/downloads" || u.pathname === "/api/scene-lang") return sceneApi(req, env, u, hh);
  if (u.pathname.startsWith("/api/")) {
    const t = new URL(req.url);
    t.pathname = u.pathname.slice(4);
    // identity and chat keep this page's origin (the relay checks it); the rest goes to the relay's host
    if (!u.pathname.startsWith("/api/identity/") && !["/chat", "/handoff", "/held", "/connect"].includes(t.pathname)) t.hostname = RELAY_HOST;
    const r = new Request(t, req);
    // A same-origin GET carries no Origin header, and the relay checks it: what the browser itself marks same-origin
    // (Sec-Fetch-Site, which page scripts cannot set) goes on with this page's origin.
    if (!req.headers.get("origin") && req.headers.get("sec-fetch-site") === "same-origin") r.headers.set("origin", u.origin);
    // Headers the relay trusts from a deployment's own services are never taken from the browser.
    for (const k of ["x-bridge-key", "x-invite-key", "x-invite-node", "x-agent-key", "x-agent-handle", "x-agent-invitee", "x-testenv"]) r.headers.delete(k);
    const response = await env.RELAY.fetch(r);
    if (t.pathname === '/scene-pick/use' && response.ok) {
      const result = await response.clone().json().catch(() => null);
      if (result?.ok && typeof result.handle === 'string') SCENES.delete(result.handle);
    }
    return kept(response);
  }
  // answer cards: the relay serves the page and its pictures
  if (u.pathname.startsWith("/d/")) { const t = new URL(req.url); t.hostname = RELAY_HOST; return env.RELAY.fetch(new Request(t, req)); }
  return env.ASSETS.fetch(req);
}

// The home page. On a handle's own address a visitor sees the agent's scene and a dialog about its owner
// (scenes/visit.html) while the owner has the page switched on; the owner sees their scene draw in (scenes/intro.js)
// over their home.
async function homePage(req, env, u, ph, browserUrl) {
  let introHead = "";
  if (ph && (req.method === "GET" || req.method === "HEAD")) {
    const sc = await sceneOf(env, ph);
    if (sc?.moved) return new Response(null, { status: 301, headers: { location: `https://${sc.moved}.${u.hostname.slice(ph.length + 1)}${u.pathname}${u.search}`, "cache-control": "no-store", ...NOINDEX } });
    const preview = u.searchParams.get("view") === "visitor";
    const own = !preview && await ownerHere(req, env, u, ph);
    if (!preview && !own) {
      if (env.LOG_ENV === "local" && browserUrl.hostname === ph + ".localhost" && env.PERSONAL_ORIGIN) {
        const check = new URL("/local-owner/" + ph, env.PERSONAL_ORIGIN);
        introHead = `<script>if (window === top) { if (location.hash === '#local-visitor') history.replaceState(null, '', location.pathname + location.search); else location.replace(${JSON.stringify(check.href)}); }</script>`;
      } else introHead = ownerFrameLoader(browserUrl, ph);
    }
    if (sc?.on && !own) return scenePage(req, env, u, sc, introHead);
    if (sc && own) introHead = sceneIntro(sc);
  }
  return chatPage(req, env, u, ph, introHead);
}

// Keep the private workspace and all its API calls on the origin holding the host-only
// session cookie. The public page receives only a readiness signal from its own frame.
function ownerFrameLoader(browserUrl, handle) {
  const main = new URL(browserUrl.origin);
  main.hostname = isLocal(main.hostname) ? "localhost" : main.hostname.replace(/^[^.]+/, "www");
  return `<script>document.addEventListener('DOMContentLoaded', function () {
    if (window !== window.top) return;
    const frame = document.createElement('iframe');
    frame.hidden = true; frame.title = document.title;
    frame.allow = 'clipboard-write';
    frame.src = '${main.origin}/owner-home/${handle}';
    function ready(event) {
      if (event.origin !== '${main.origin}' || event.source !== frame.contentWindow || event.data !== 'personal-owner-ready') return;
      window.removeEventListener('message', ready);
      for (const el of document.body.children) if (el !== frame) { el.hidden = true; el.inert = true; }
      frame.style.cssText = 'display:block;position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647';
      frame.hidden = false;
    }
    window.addEventListener('message', ready);
    document.body.appendChild(frame);
  });</script>`;
}

async function ownerFrame(req, env, u, browserUrl, handle) {
  const parent = new URL(browserUrl.origin);
  parent.hostname = handle + "." + (isLocal(parent.hostname) ? "localhost" : siteDomain(env));
  const headers = { "cache-control": "private, no-store", "content-security-policy": "frame-ancestors " + parent.origin, ...NOINDEX };
  if (req.method !== "GET" || (await whoami(req, env, u))?.handle !== handle) return new Response(null, { status: 204, headers });
  const scene = await sceneOf(env, handle);
  const ready = `<script>window.NR_BOOT.me.then(function(me) {
    if (me.person && me.person.handle === '${handle}') window.parent.postMessage('personal-owner-ready', '${parent.origin}');
  });</script>`;
  const page = await chatPage(req, env, new URL(`https://${handle}.${siteDomain(env)}/`), handle, (scene ? sceneIntro(scene) : "") + ready, false);
  return new Response(page.body, { status: page.status, headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
}

async function chatPage(req, env, u, ph, introHead, conditional = true) {
  // the page is asked for whole from the assets (never a 304 of theirs: the conditional headers are this response's)
  const ah = new Headers(req.headers); ah.delete("if-none-match"); ah.delete("if-modified-since");
  const page = await env.ASSETS.fetch(new Request(new URL("/", u), { headers: ah }));
  // A return visit gets a 304 when nothing changed: the tag is the asset's own, the address and what this Worker writes
  // into the head. It is still checked on every visit (no-cache), so a release shows at once.
  const head = await og(env, u) + introHead;
  const base = page.ok ? String(page.headers.get("etag") || "").replace(/^W\//, "").replace(/[^A-Za-z0-9_-]/g, "") : "";
  const tag = base ? `W/"${base}.${fnv(head)}.${u.host.replace(/[^A-Za-z0-9.:-]/g, "")}"` : "";
  const keep = tag ? { "cache-control": "private, no-cache", etag: tag, vary: "cookie" } : { "cache-control": "no-store" };
  if (conditional && tag && req.method === "GET" && req.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: { ...keep, ...NOINDEX } });
  const name = attr(ph ? u.hostname.toLowerCase() : siteName(env));
  const html = (await page.text()).replace("</head>", `${head}</head>`)
    .replace("<title>personal agent</title>", `<title>${name}</title>`)
    .replace('<span class="nm">personal agent</span>', `<span class="nm">${name}</span>`);
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...keep, ...NOINDEX } });
}

// a short, stable fingerprint of a string (FNV-1a, 32 bits, base 36), for the page's ETag
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const attr = (s) => String(s || "").replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);
const og = async (env, u) => {
  const h = profileHost(u.hostname, siteDomain(env)), pr = h ? await profileOf(env, h) : null;
  const title = pr ? u.hostname.toLowerCase() : siteName(env);
  const desc = pr ? `${pr.name}'s personal agent. Ask it about their work.` : "A personal agent that answers for its owner.";
  return `<meta property="og:type" content="website"><meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}"><meta name="description" content="${attr(desc)}"><meta property="og:url" content="${attr(u.origin + "/")}">`;
};

const UI_HEADERS = { "cache-control": "no-store" };
const uiResponse = (status) => new Response(null, { status, headers: UI_HEADERS });
const SCANNER = /bot\b|crawl|spider|preview|scan|curl|wget|python|go-http|java\/|okhttp|headless|axios|node-fetch|libwww/i;
const deviceOf = (ua) => /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop";
function opsAllowed(req, env) {
  const key = req.headers.get("x-ops-key") || "", want = String(env.OPS_KEY || "");
  const a = new TextEncoder().encode(key), b = new TextEncoder().encode(want);
  let diff = a.length ^ b.length; for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
  return !!want && diff === 0 && req.method === "GET";
}
async function uiCollect(req, env, ctx, u, host) {
  if (req.method !== "POST") return uiResponse(405);
  if (!env.UI || env.UI_EVENTS !== "on") return new Response(null, { status: 204, headers: { ...UI_HEADERS, "x-ui": "off" } });
  if (req.headers.get("origin") !== u.origin) return uiResponse(403);
  const ua = req.headers.get("user-agent") || "";
  if (!ua || SCANNER.test(ua) || !req.headers.get("accept-language")) return uiResponse(204);
  const now = Date.now();
  const { body, tooLarge } = await readUiBody(req);
  if (tooLarge) return uiResponse(413);
  const rows = limitUiRows(req.headers.get("cf-connecting-ip") || "?", parseBatch(body, {
    env: "prod", host, dev: deviceOf(ua), cc: req.cf?.country, now,
  }), Date.now());
  if (rows.length) ctx.waitUntil(writeRows(env.UI, rows).catch(() => null));
  return uiResponse(204);
}
async function uiReport(req, env, u) {
  if (!opsAllowed(req, env)) return json({ error: "not_found" }, UI_HEADERS, 404);
  if (!env.UI) return json({ error: "no_store" }, UI_HEADERS, 503);
  const report = await readReport(env.UI, u.searchParams);
  return report ? json(report, UI_HEADERS) : json({ error: "bad_query" }, UI_HEADERS, 400);
}

// A handle's profile, read from the relay as /a/<handle>/profile (name, affiliation, photo, facets), else /a/<handle>/card
// for the name alone. A failed read is an outage (ProfileUnavailable), never "no such person".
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
export async function profileOf(env, h) {
  if (!h || !env.RELAY) return null;
  const get = (path) => fetchRelayProfile(env.RELAY, new Request(`https://${RELAY_HOST}${path}`, { headers: { accept: "application/json" } }));
  const d = await get(`/a/${h}/profile`);
  if (d?.name) return shapeProfile(h, d, env.PERSONAL_ORIGIN);
  const c = await get(`/a/${h}/card`);
  const name = String(c?.name || "").replace(/\s*\(agent\)\s*$/, "").trim();
  return name ? shapeProfile(h, { name }) : null;
}
// The relay's profile in the shape /me and the visitor card read.
export function shapeProfile(h, d, personalOrigin) {
  const F = (a) => (Array.isArray(a) ? a : []).slice(0, 24).map((t) => typeof t === "string" ? { en: t.slice(0, 120), zh: "" } : { en: String(t?.en || t?.name || "").slice(0, 120), zh: String(t?.zh || "").slice(0, 120), ...t?.name ? { name: String(t.name).slice(0, 60) } : {}, ...t?.g ? { g: String(t.g).slice(0, 20) } : {} }).filter((t) => t.en || t.zh);
  // The relay gives its picture as a URL on its own host (/avatar/<handle>.jpg); the page reaches the relay through /api.
  const f = d?.facets || {}, ph0 = String(d?.photo || ""), pu = /^https?:\/\//.test(ph0) ? (() => { try { return new URL(ph0); } catch { return null; } })() : null;
  const photo = pu ? (pu.origin === personalOrigin || pu.hostname === RELAY_HOST ? `/api${pu.pathname}` : "") : ph0;
  return {
    name: String(d?.name || h).slice(0, 80), call: "", institution: String(d?.affiliation || "").slice(0, 120),
    photo: /^\/[\w./-]+\.(?:jpe?g|png|webp)$/.test(photo) ? photo : "",
    theme: Array.isArray(d?.theme) ? d.theme.filter((x) => /^#[0-9a-f]{6}$/i.test(x)).slice(0, 3) : null,
    facets: { intent: F(f.intent), interest: F(f.interest), taste: F(f.taste), skills: F(f.skills), tools: F(f.tools) },
    sources: {},
    look: d?.look && typeof d.look === "object" ? d.look : null,
  };
}

// The agent this browser's relay session owns, as reported by Relay. The relay answers POST /whoami
// with { handle }. A failed check is an outage, never "signed out".
async function whoami(req, env, u) {
  if (!env.RELAY || !/__Host-andbot_session=/.test(req.headers.get("cookie") || "")) return null;
  const hd = new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin, cookie: req.headers.get("cookie") || "" });
  const r = await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/whoami`, { method: "POST", headers: hd, body: "{}" })).catch(() => null);
  const who = r?.ok ? await r.json().catch(() => null) : null;
  if (!who || !Object.hasOwn(who, "handle")) throw new ProfileUnavailable();
  const handle = String(who.handle || "");
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(handle)) return null;
  // On a handle's own address only that handle's owner counts as signed in.
  const host = profileHost(u.hostname, siteDomain(env));
  if (host && host !== handle) return null;
  return { handle };
}

// Who this visit is, for the page. The owner gets their profile and the configured channel links; anyone else on a
// handle's address gets that agent's public card (what they like, can do and use; never what they look for).
async function me(req, env, u, browserUrl = u) {
  const priv = { "cache-control": "private, no-store" };
  const visitorPreview = profileHost(u.hostname, siteDomain(env)) && u.searchParams.get("view") === "visitor";
  const who = visitorPreview ? null : await whoami(req, env, u);
  if (!who) {
    const h = profileHost(u.hostname, siteDomain(env)), pr = h ? await profileOf(env, h) : null;
    if (pr) {
      const pub = {};
      for (const k of ["interest", "skills", "tools"]) pub[k] = (pr.facets?.[k] || []).map((t) => ({ en: t.en || "", zh: t.zh || "", name: t.name || "", g: t.g || "" }));
      const owner = { handle: h, name: pr.name, call: pr.call || "", institution: pr.institution || "", theme: pr.theme || null, photo: pr.photo || "" };
      return json({ gate: false, visitor: true, owner, ownerFacets: pub, personal: true }, priv);
    }
    return json({ gate: false, personal: true }, priv);
  }
  const pr = await profileOf(env, who.handle);
  if (!pr) return json({ gate: false, personal: true }, priv);
  const person = { id: `h:${who.handle}`, handle: who.handle, name: pr.name, call: pr.call || "", theme: pr.theme, institution: pr.institution, photo: pr.photo };
  const channels = {};
  if (loopPhone(env)) channels.loop = true;
  for (const key of ["feishu", "dingtalk", "wechat"]) {
    const value = env["PERSONAL_" + key.toUpperCase() + "_URL"];
    if (typeof value === "string" && /^https:\/\//.test(value)) channels[key] = value;
  }
  const ownerUrl = new URL('/', browserUrl);
  ownerUrl.hostname = who.handle + '.' + (isLocal(browserUrl.hostname) ? 'localhost' : siteDomain(env));
  return json({ invited: true, profile: true, person, facets: pr.facets, sources: pr.sources, look: pr.look, owner_url: ownerUrl.href, channels, personal: true }, priv);
}

// The join site's review page, shown inside this page's settings panel: a close button is added when it is framed.
async function joinProxy(req, env, u) {
  const headers = new Headers(req.headers);
  headers.delete("x-join-invitee");
  headers.delete("x-adopt-key");
  const r = await env.JOIN.fetch(new Request(req, { headers }));
  if (req.method !== "GET" || u.pathname !== "/join/review" || !/text\/html/.test(r.headers.get("content-type") || "")) return r;
  const close = `<style>#nr-x{position:fixed;top:10px;right:10px;z-index:99;width:34px;height:34px;border:0;border-radius:50%;background:rgba(127,127,127,.18);color:inherit;font:20px/34px system-ui;cursor:pointer}</style><script>(function(){if(window.parent===window)return;var b=document.createElement('button');b.id='nr-x';b.type='button';b.setAttribute('aria-label','Close');b.textContent='×';b.onclick=function(){try{window.parent.postMessage({nr:'close'},location.origin)}catch(e){}};document.addEventListener('DOMContentLoaded',function(){document.body.appendChild(b)})})();</script>`;
  const html = (await r.text()).replace("</head>", close + "</head>");
  const h = new Headers(r.headers); h.delete("content-length");
  return new Response(html, { status: r.status, headers: h });
}

/* ---------- an agent's own page ----------
   <handle>.<domain>/ shows a visitor the agent's scene, name and role and a dialog about its owner (scenes/visit.html);
   the owner on their own address sees their scene draw in first (scenes/intro.js), then their home. The relay decides:
   its /a/<handle>/profile carries scene_page (the owner's switch), look (the scene) and ask (whether the agent answers
   visitors). The visitor's question goes to /a/<handle>/visit only, with none of the browser's cookies; the page keeps
   the visitor's few turns, the relay keeps none. */
const SCENES = new Map();
export async function sceneOf(env, h) {
  if (!h || !/^[a-z][a-z0-9-]{2,29}$/.test(h)) return null;
  const c = SCENES.get(h);
  if (c && Date.now() - c.at < (c.v ? 60e3 : 20e3)) return c.v;
  let v = null;
  if (env.RELAY) {
    const d = await fetchRelayProfile(env.RELAY, new Request(`https://${RELAY_HOST}/a/${h}/profile`, { headers: { accept: "application/json" } }));
    if (d?.name && typeof d.scene_page === "boolean" && d.look && typeof d.look === "object") {
      // The scene may use a shorter name present in the profile.
      const ln = typeof d.look.name === "string" ? d.look.name.trim() : "", pageName = ln && String(d.name || "").toLowerCase().includes(ln.toLowerCase()) ? ln : d.name;
      v = { handle: h, name: String(pageName).slice(0, 80), affiliation: String(d.affiliation || "").slice(0, 120), role: String(d.role || "").slice(0, 60), look: d.look, ask: d.ask === true, on: d.scene_page };
      // a handle folded into another: the page lives at the profile's own address
      if (typeof d.handle === "string" && /^[a-z][a-z0-9-]{1,29}$/.test(d.handle) && d.handle !== h) v.moved = d.handle;
    }
  }
  SCENES.set(h, { v, at: Date.now() });
  if (SCENES.size > 500) SCENES.delete(SCENES.keys().next().value);
  return v;
}
// what the page may know of the agent: never the switch, nothing of the owner's
const scenePublic = (sc) => ({ handle: sc.handle, name: sc.name, affiliation: sc.affiliation, role: sc.role, look: sc.look, ask: sc.ask });
const sceneIntro = (sc) => `${sceneData(sc)}<script src="/scenes/props.js" defer></script><script src="/scenes/engine.js" defer></script><script src="/scenes/intro.js" defer></script>`;
const sceneData = (sc) => `<script id="scene-data" type="application/json">${JSON.stringify(scenePublic(sc)).replace(/</g, "\\u003c")}</script>`;
async function ownerHere(req, env, u, h) {
  return (await whoami(req, env, u))?.handle === h;
}
async function scenePage(req, env, u, sc, extraHead = "") {
  const page = await env.ASSETS.fetch(new Request(new URL("/scenes/visit", u)));
  if (!page.ok) return env.ASSETS.fetch(req);
  const html = (await page.text()).replace("</head>", `${await og(env, u)}${sceneData(sc)}${extraHead}</head>`);
  return new Response(req.method === "HEAD" ? null : html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-cache", vary: "cookie", "referrer-policy": "no-referrer", ...NOINDEX } });
}
async function sceneApi(req, env, u, h) {
  if (!h) return json({ error: "not_found" }, {}, 404);
  if (u.pathname === "/api/scene") {
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, {}, 405);
    const sc = await sceneOf(env, h);
    return sc && sc.on ? json(scenePublic(sc), { "cache-control": "private, no-cache", vary: "cookie" }) : json({ error: "not_found" }, {}, 404);
  }
  if (!env.RELAY) return json({ error: "unavailable" }, {}, 503);
  const hd = new Headers({ accept: "application/json" }), ip = req.headers.get("cf-connecting-ip");
  if (ip) hd.set("cf-connecting-ip", ip);
  // what a visitor can take away whole: the relay answers for this address's agent under the owner's rules
  if (u.pathname === "/api/downloads") {
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, {}, 405);
    const r = await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/a/${h}/downloads`, { headers: hd }));
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store", ...NOINDEX } });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, {}, 405);
  // this address's own pages only, never another site's script
  const o = req.headers.get("origin");
  if (o && o !== u.origin) return json({ error: "forbidden" }, {}, 403);
  const body = await req.text();
  if (body.length > 8192) return json({ error: "too_large" }, {}, 413);
  // only what the relay needs: no cookie, no session
  hd.set("content-type", "application/json");
  hd.set("accept", /ndjson/.test(req.headers.get("accept") || "") ? "application/x-ndjson" : "application/json");
  // scene-lang: the scene's text in the viewer's own language (made once by the relay); the cached scene is read again
  const lang = u.pathname === "/api/scene-lang";
  const r = await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/a/${h}/${lang ? "scene-lang" : "visit"}`, { method: "POST", headers: hd, body }));
  if (lang && r.ok) SCENES.delete(h);
  return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json", "cache-control": "no-store", ...NOINDEX } });
}

async function ownerLink(env, u, code) {
  const nope = () => new Response(null, { status: 302, headers: { location: "/?owner=expired", "cache-control": "no-store", ...NOINDEX } });
  if (!env.RELAY) return nope();
  const hd = () => new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin });
  const s0 = await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/identity/session`, { method: "POST", headers: hd(), body: "{}" })).catch(() => null);
  const c0 = ((s0?.headers.get("set-cookie") || "").match(/__Host-andbot_session=([^;]+)/) || [])[1];
  if (!c0) return nope();
  const h1 = hd(); h1.set("cookie", `__Host-andbot_session=${c0}`);
  const r = await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/identity/ownlink`, { method: "POST", headers: h1, body: JSON.stringify({ code }) })).catch(() => null);
  const c1 = ((r?.headers.get("set-cookie") || "").match(/__Host-andbot_session=([^;]+)/) || [])[1];
  if (!r?.ok || !c1) return nope();
  const h = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", ...NOINDEX });
  h.append("set-cookie", `__Host-andbot_session=${c1}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${attr(siteName(env))}</title><script>try{Object.keys(localStorage).forEach(function(k){if(/^nr[-_]/.test(k))localStorage.removeItem(k)});sessionStorage.clear()}catch(e){}location.replace("/context")</script>`, { headers: h });
}
