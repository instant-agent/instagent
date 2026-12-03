import { loopOptin } from "../loop-optin.js";
import { observeWorker, createLogger, logEvent } from "../../relink-relay/live/observability.js";
const projectLog = createLogger("instagent-neurips-agent", "relink-onepager/neurips-site/worker.js");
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
import { profileHost, HANDLE_DOMAINS, SITE_HOSTS } from "./profiles.js";

export default observeWorker("instagent-neurips-agent", {
  async fetch(req, env, ctx) {
    try {
      return await localSite(req, env, ctx);
    } catch (error) {
      if (!(error instanceof ProfileUnavailable)) throw error;
      const headers = { "cache-control": "no-store" };
      if (new URL(req.url).pathname.startsWith("/api/")) return json({ error: "profile_check_unavailable" }, headers, 503);
      return new Response("Profile temporarily unavailable. Please try again.", { status: 503, headers: { ...headers, ...NOINDEX, "content-type": "text/plain; charset=utf-8" } });
    }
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
  if (/^\/(?:pc\/(?:look|person(?:\/|$))|peer$|api\/(?:conn(?:\/|$)|hf\/|invitee\/|intro$|viewed$|shown$|gathers$)|[it]\/|official(?:\/|$)|admin\/)/.test(path)) return new Response("Not found", { status: 404 });
  if (path === "/bind" || path.startsWith("/bind/")) {
    if (!env.LOCAL_CHAT_SITE) return new Response("Local bind page unavailable", { status: 503 });
    return env.LOCAL_CHAT_SITE.fetch(req);
  }
  if (!personal && /^\/api\/admin\/(?:deck|render\/[a-f0-9]{12})$/.test(path)) {
    const target = new URL(local);
    target.pathname = path.slice(4);
    return env.RELAY.fetch(new Request(target, req));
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
    if (lab && lab[1] !== "www" && SITE_HOSTS.has(lab[1]) && HANDLE_DOMAINS.includes(lab[2])) return new Response("Unknown local site", { status: 404 });

    const ph = profileHost(u.hostname);
    if (ph && !u.pathname.startsWith("/api/") && !await profileOf(env, ph)) {
      return new Response(null, { status: 302, headers: { location: "https://www.neu.rip" + u.pathname + u.search, "cache-control": "no-store", ...NOINDEX } });
    }
    if (u.pathname === "/api/ui") return new Response(null, { status: 204, headers: { "x-ui": "off" } });
    if (u.pathname === "/clog") return new Response(null, { status: 204 });
    if (u.pathname === "/im/optin") return loopOptin(req, u, env.RELAY, RELAY_HOST);
    const ol = u.pathname.match(/^\/o\/([tp])([a-f0-9]{24})$/);
    if (ol && ol[1] === "p") return ownerLink(req, env, u, ol[2]);
    if (u.pathname === "/me") return me(req, env, u, ctx);
    if ((u.pathname === "/join" || u.pathname.startsWith("/join/")) && env.JOIN) return joinProxy(req, env, u);

    if (u.pathname === "/" || u.pathname === "/index.html") {
      let introHead = "";
      if (ph && (req.method === "GET" || req.method === "HEAD")) {
        const sc = await sceneOf(env, ph);
        // (11-30, from the release session: shaoxuan.neu.rip drew qsx's scene under the name @shaoxuan) one address per person
        if (sc?.moved) return new Response(null, { status: 301, headers: { location: `https://${sc.moved}.${u.hostname.slice(ph.length + 1)}${u.pathname}${u.search}`, "cache-control": "no-store", ...NOINDEX } });
        if (sc) {
          const own = await ownerHere(req, env, u, ph);
          // the owner's own preview of what visitors see (Review & Curate's eye, ?view=visitor; 11-30, the user: "里面预览页是现在做的个人页")
          if (sc.on && (!own || u.searchParams.get("view") === "visitor")) return scenePage(req, env, u, sc, local);
          if (own) introHead = sceneIntro(sc);
        }
      }

      // the page is asked for whole from the assets (never a 304 of theirs: the conditional headers are this response's)
      const ah = new Headers(req.headers); ah.delete("if-none-match"); ah.delete("if-modified-since");
      const page = await env.ASSETS.fetch(new Request(new URL("/", u), { headers: ah }));
      // the head for it (a profile's name lives in the Worker, not the asset), which is all the page differs by. It is still
      // checked on every visit (no-cache), so a release shows at once; an invite link's own response is never kept
      const head = await og(env, u, local) + introHead;
      const base = page.ok ? String(page.headers.get("etag") || "").replace(/^W\//, "").replace(/[^A-Za-z0-9_-]/g, "") : "";
      const tag = base ? `W/"${base}.personal.${fnv(head)}.${u.host.replace(/[^A-Za-z0-9.:-]/g, "")}"` : "";
      const keep = tag ? { "cache-control": "private, no-cache", etag: tag, vary: "cookie" } : { "cache-control": "no-store" };
      if (tag && req.method === "GET" && req.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: { ...keep, ...NOINDEX } });
      // a person's own address is named by its own domain (was "<handle>.instagent" until 11-30 later), never "neu.rip" (11-30, the user: "这几个域名下的页面一律不出现

      let html = (await page.text()).replace("</head>", head + "</head>");
      const dom = attr(u.hostname.toLowerCase());
      if (ph) html = html.replace("<title>neu.rip · unofficial</title>", `<title>${dom}</title>`).replace('<span class="nm">neu.rip</span>', `<span class="nm">${dom}</span>`);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...keep, ...NOINDEX } });
    }
    if (u.pathname.startsWith("/pc/")) return new Response("not found", { status: 404, headers: NOINDEX });
    // an answer's pictures never change once made: kept at the edge near the phone, so the second and later views (and the
    // viewer after the thumbnails) do not cross to the relay again (11-23, the user: "图片的渲染速度有点慢到非常夸张")
    const pic = typeof caches !== "undefined" && req.method === "GET" && /^\/api\/(?:d\/[a-f0-9]{10,24}\/[a-z0-9-]{1,24}|p\/[a-f0-9]{16,32})\.(?:jpg|png|gif)$/.test(u.pathname);
    const picKey = pic ? new Request(`https://pic.cache/personal${u.pathname}`) : null;
    if (pic) { const hit = await caches.default.match(picKey).catch(() => null); if (hit) return hit; }
    // the viewer's copy (m<N>.jpg): the full card scaled to 800 px by Cloudflare Images, about a quarter of the bytes, made here
    // once and kept at the edge (11-23, the user: "做" to a medium size for the swipe viewer)
    const mid = pic && env.IMAGES ? u.pathname.match(/^\/api\/d\/([a-f0-9]{10,24})\/m(\d{1,2})\.jpg$/) : null;
    if (mid) {
        const src = await env.RELAY.fetch(new Request(`https://${RELAY_HOST}/d/${mid[1]}/c${mid[2]}.jpg`));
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
    if (u.pathname === "/api/scene" || u.pathname === "/api/visit" || u.pathname === "/api/downloads" || u.pathname === "/api/scene-lang") return sceneApi(req, env, u, ph);

    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      t.pathname = t.pathname.slice(4);
      if (!/^\/(?:identity\/|(?:p|d|avatar)\/|self(?:\/file)?$|chat$|held$|handoff$|connect$|mcp-key$|settings$|whoami$|history$)/.test(t.pathname)) return new Response("Not found", { status: 404 });
      const headers = new Headers(req.headers);
      for (const key of ["x-bridge-key", "x-invite-key", "x-invite-node", "x-agent-key", "x-agent-handle", "x-agent-invitee", "x-testenv"]) headers.delete(key);
      if (!headers.has("origin") && headers.get("sec-fetch-site") === "same-origin") headers.set("origin", u.origin);
      if (!t.pathname.startsWith("/identity/") && !["/chat", "/handoff", "/held", "/connect"].includes(t.pathname)) t.hostname = RELAY_HOST;
      return kept(await env.RELAY.fetch(new Request(new Request(t, req), { headers })));
    }
    if (u.pathname.startsWith("/d/")) return env.RELAY.fetch(req);
    return env.ASSETS.fetch(req);
}

const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const attr = (s) => String(s || "").replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);
const profileHostOf = (env, url) => profileHost(url.hostname, true);
const og = async (env, u, local) => {
  const h = profileHostOf(env, u), pr = h ? await profileOf(env, h) : null;
  const title = pr ? local.hostname.toLowerCase() : "Personal Agent";
  const desc = "Chat with your personal agent and manage your materials.";
  return `<meta property="og:type" content="website"><meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}"><meta name="description" content="${attr(desc)}"><meta property="og:url" content="${attr(local.origin + "/")}">`;
};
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


export async function profileOf(env, h) {
  if (!h) return null;
  const get = path => fetchRelayProfile(env.RELAY, new Request("https://" + RELAY_HOST + path, { headers: { accept: "application/json" } }));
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
async function joinProxy(req, env, u) {
  let forwarded = req;
  if (req.method === "POST" && u.pathname === "/join/api/draft") {
    const headers = new Headers(req.headers);
    headers.delete("x-join-invitee");
    headers.delete("x-adopt-key");
    forwarded = new Request(req, { headers });
  }
  const r = await env.JOIN.fetch(forwarded);
  if (req.method !== "GET" || u.pathname !== "/join/review" || !/text\/html/.test(r.headers.get("content-type") || "")) return r;
  const close = `<style>#nr-x{position:fixed;top:10px;right:10px;z-index:99;width:34px;height:34px;border:0;border-radius:50%;background:rgba(127,127,127,.18);color:inherit;font:20px/34px system-ui;cursor:pointer}</style><script>(function(){if(window.parent===window)return;var b=document.createElement('button');b.id='nr-x';b.type='button';b.setAttribute('aria-label','Close');b.textContent='×';b.onclick=function(){try{window.parent.postMessage({nr:'close'},location.origin)}catch(e){}};document.addEventListener('DOMContentLoaded',function(){document.body.appendChild(b)})})();</script>`;
  const html = (await r.text()).replace("</head>", close + "</head>");
  const h = new Headers(r.headers); h.delete("content-length");
  return new Response(html, { status: r.status, headers: h });
}
async function sessionOwner(req, env, u) {
  const svc = env.RELAY;
  if (!svc || !/__Host-andbot_session=/.test(req.headers.get("cookie") || "")) return null;
  const hd = new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin, cookie: req.headers.get("cookie") || "" });
  const r = await svc.fetch(new Request(`https://${RELAY_HOST}/whoami`, { method: "POST", headers: hd, body: "{}" })).catch(() => null);
  const who = r?.ok ? await r.json().catch(() => null) : null;
  if ((!who || !Object.hasOwn(who, "handle"))) throw new ProfileUnavailable();
  const h = String(who?.handle || "");
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(h)) return null;
  const host = profileHostOf(env, u);
  return !host || host === h ? h : null;
}
async function me(req, env, u, ctx) {
  const priv = { "cache-control": "private, no-store" };
  const handle = await sessionOwner(req, env, u);
  if (!handle) {
    // someone else on a person's address (11-20, the user: "名片还是指向雨生…如果没有 token 的话，其实出来的就是他的联系方式，还有他的
    // interest、skill stack…点击一下应该还是进到我们的对话页面，只不过显示这是雨生的，然后你可以做一个你自己的"): their public
    // card (what they like, can do and use; never what they look for, which is theirs only), to reach them or make one's own
    const h = profileHostOf(env, u), pr = h ? await profileOf(env, h) : null;
    if (pr) {
      const pub = {};
      for (const k of ["interest", "skills", "tools"]) pub[k] = (pr.facets?.[k] || []).map((t) => ({ en: t.en || "", zh: t.zh || "", name: t.name || "", g: t.g || "" }));

      const owner = { handle: h, name: pr.name, call: pr.call || "", institution: pr.institution || "", venues: (Array.isArray(pr.reach?.mine) ? pr.reach.mine : []).filter((x) => /^(Atlanta|Paris|Sydney)$/.test(x)).join(", "), theme: Array.isArray(pr.theme) ? pr.theme.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3) : null, photo: /^\/[\w./-]+\.(?:jpe?g|png|webp)$/.test(pr.photo || "") ? pr.photo : null };
      return json({ gate: false, visitor: true, owner, ownerFacets: pub }, priv);
    }
    return json({ gate: false }, priv);
  }
  const pr = await profileOf(env, handle);
  if (!pr) return json({ gate: false }, priv);
  const person = { id: `h:${handle}`, handle: handle, name: pr.name, call: pr.call || "", theme: Array.isArray(pr.theme) ? pr.theme.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3) : null, institution: pr.institution, photo: /^\/[\w./-]+\.(?:jpe?g|png|webp)$/.test(pr.photo || "") ? pr.photo : "", venues: "", n_papers: 0 };
  const channels = {};
  for (const key of ["feishu", "dingtalk", "wechat"]) {
    const value = env["PERSONAL_" + key.toUpperCase() + "_URL"];
    if (typeof value === "string" && /^https:\/\//.test(value)) channels[key] = value;
  }
  return json({ invited: true, profile: true, person, facets: pr.facets, channels, personal: true }, priv);
}

const SCENES = new Map();
export async function sceneOf(env, h) {
  const handle = /^[a-z][a-z0-9-]{2,29}$/;
  if (!h || !handle.test(h)) return null;
  const c = SCENES.get(h);
  if (c && Date.now() - c.at < (c.v ? 60e3 : 20e3)) return c.v;
  const svc = env.RELAY, host = RELAY_HOST;
  let v = null;
  if (svc) {
    const d = await fetchRelayProfile(svc, new Request(`https://${host}/a/${h}/profile`, { headers: { accept: "application/json" } }));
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
  SCENES.set(h, { v, at: Date.now() });
  if (SCENES.size > 500) SCENES.delete(SCENES.keys().next().value);
  return v;
}
// what the page may know of the person: never the switch, nothing of the owner's
const scenePublic = (sc) => ({ handle: sc.handle, name: sc.name, affiliation: sc.affiliation, role: sc.role, look: sc.look, ask: sc.ask });
const sceneIntro = (sc) => `${sceneData(sc)}<script src="/scenes/props.js" defer></script><script src="/scenes/engine.js" defer></script><script src="/scenes/intro.js" defer></script>`;
const sceneData = (sc) => `<script id="scene-data" type="application/json">${JSON.stringify(scenePublic(sc)).replace(/</g, "\\u003c")}</script>`;
async function ownerHere(req, env, u, h) {
  return (await sessionOwner(req, env, u)) === h;
}
async function scenePage(req, env, u, sc, local) {
  const page = await env.ASSETS.fetch(new Request(new URL("/scenes/visit", u)));
  if (!page.ok) return env.ASSETS.fetch(req);
  const html = (await page.text()).replace("</head>", `${await og(env, u, local)}${sceneData(sc)}</head>`);
  return new Response(req.method === "HEAD" ? null : html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-cache", vary: "cookie", "referrer-policy": "no-referrer", ...NOINDEX } });
}
async function sceneApi(req, env, u, h) {
  if (!h) return json({ error: "not_found" }, {}, 404);
  if (u.pathname === "/api/scene") {
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, {}, 405);
    const sc = await sceneOf(env, h);
    return sc && sc.on ? json(scenePublic(sc), { "cache-control": "private, no-cache", vary: "cookie" }) : json({ error: "not_found" }, {}, 404);
  }
  // what a visitor can take away whole (the octopus's sheet, 11-30): the relay answers for this address's person, behind the
  // same guard and their rule for everyone; nothing of the browser goes along but its address, for the rate
  if (u.pathname === "/api/downloads") {
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, {}, 405);
    const svc = env.RELAY;
    if (!svc) return json({ error: "unavailable" }, {}, 503);
    const hd = new Headers({ accept: "application/json" }), ip = req.headers.get("cf-connecting-ip");
    if (ip) hd.set("cf-connecting-ip", ip);
    const r = await svc.fetch(new Request(`https://${RELAY_HOST}/a/${h}/downloads`, { headers: hd }));
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store", ...NOINDEX } });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, {}, 405);
  // this address's own pages only, never another site's script
  const o = req.headers.get("origin");
  if (o && o !== u.origin) return json({ error: "forbidden" }, {}, 403);
  const body = await req.text();
  if (body.length > 8192) return json({ error: "too_large" }, {}, 413);
  const svc = env.RELAY;
  if (!svc) return json({ error: "unavailable" }, {}, 503);
  // only what the relay needs: no cookie, no session, no invitation or vouching key of ours
  const hd = new Headers({ "content-type": "application/json", accept: /ndjson/.test(req.headers.get("accept") || "") ? "application/x-ndjson" : "application/json" });
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) hd.set("cf-connecting-ip", ip);
  // the scene's text in the viewer's own language (made once by the relay); this address's cached scene is read again after it
  const lang = u.pathname === "/api/scene-lang";
  const r = await svc.fetch(new Request(`https://${RELAY_HOST}/a/${h}/${lang ? "scene-lang" : "visit"}`, { method: "POST", headers: hd, body }));
  if (lang && r.ok) SCENES.delete(h);
  const out = new Headers({ "content-type": r.headers.get("content-type") || "application/json", "cache-control": "no-store", ...NOINDEX });
  return new Response(r.body, { status: r.status, headers: out });
}

async function ownerLink(req, env, u, code) {
  const svc = env.RELAY, host = RELAY_HOST;
  const nope = () => new Response(null, { status: 302, headers: { location: "/?owner=expired", "cache-control": "no-store", ...NOINDEX } });
  if (!svc) return nope();
  const hd = () => { const h = new Headers({ "content-type": "application/json", "x-andbot-request": "1", origin: u.origin }); return h; };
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
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>neu.rip</title><script>try{Object.keys(localStorage).forEach(function(k){if(/^nr[-_]/.test(k))localStorage.removeItem(k)});sessionStorage.clear()}catch(e){}location.replace("/context")</script>`, { headers: h });
}
