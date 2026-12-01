// LOCAL ONLY, NEVER DEPLOY. The neu.rip site Worker (relink-onepager/neurips-site/worker.js) running locally, its pages
// from this checkout, its data from a REAL backend (see live.toml). BACKEND picks which:
// - "test" (default): what www.neu.rip and every <handle>.neu.rip use today, the test relay (relink-relay-staging).
//   With no TESTENV_CODE here, the data requests (/api, /me, /pc, /d, /i, /t, /join) go to the real site at the same
//   address, which adds the test environment's code itself, so nothing secret is needed locally; the pages (/, /context,
//   assets) are this checkout's. With TESTENV_CODE set, the local site talks to the test relay directly instead
// - "prod": the production relay (relink-relay), directly; the test relay is then not reachable
// What is done on the page is done on that backend, as the signed-in person.
//
// How a request reaches this Worker:
// - from http://localhost:<port>: handed over as https://<LOCAL_HOST>/… with the browser's Origin mapped the same way
//   (what DNS and TLS do in production); sign in by pasting a session at /__local/session
// - through whistle (whistle.rules.js), the browser on the real address: the request comes with x-local-host: <the real
//   host> and the browser's own cookies
import site from "../../relink-onepager/neurips-site/worker.js";

const RELAYS = {
  test: "https://relink-relay-staging.luckily-app.workers.dev",
  prod: "https://relink-relay.luckily-app.workers.dev",
};
const SITE_HOST = /^(?:[a-z0-9-]{2,30}\.)?(?:neu\.rip|insta\.gent)$/;
// what the real site answers from its own data; everything else (the page, /context, images, scripts) is this checkout's
const DATA = /^\/(?:api\/|me$|pc\/|d\/|i\/|t\/|join(?:\/|$))/;

// a service binding reaches its Worker whatever host the request names (the site sends its own, www.neu.rip/…); over
// the internet the same request goes to the relay's own address, path and query kept. The relay does not route on these
// hosts (only api.and.bot, relay.and.bot and <name>.and.bot are special to it)
const relayAt = (origin) => ({
  fetch(input, init) {
    const req = new Request(input, init), u = new URL(req.url);
    return fetch(new Request(new URL(u.pathname + u.search, origin), req));
  },
});
const closed = (what) => ({ fetch: () => new Response(`local: the ${what} relay is not used in this mode`, { status: 503 }) });

// the real site's answer, made to work on localhost: its redirects back to this address, its cookies kept on it
async function viaSite(req, u, local, proxied) {
  const r = await fetch(new Request(u, req), { redirect: "manual" });
  if (proxied) return r;
  const out = new Response(r.body, r), loc = out.headers.get("location");
  if (loc) { const l = new URL(loc, u); if (l.hostname === u.hostname) out.headers.set("location", local.origin + l.pathname + l.search + l.hash); }
  return out;
}

const page = (body) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Local session</title>
<body style="font:15px system-ui;max-width:560px;margin:40px auto;padding:0 16px;line-height:1.6">${body}</body>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

// the cookies that make a browser someone on the real site, carried over as they are: the relay's session, the invitation
// (on a person's address it is what makes you its owner), the test-environment switch and its generation
const CARRIED = {
  "__Host-andbot_session": /^[a-f0-9]{64}$/,
  nr_inv: /^[A-Za-z0-9_.-]{4,160}$/,
  nr_env: /^test$/,
  nr_tg: /^[0-9]{1,4}$/,
};
const MONTH = 2592000;
// a bare session value, or a whole Cookie header ("a=b; c=d", as the developer tools copy it from any request to the site)
function carried(text) {
  const t = String(text || "").trim();
  if (CARRIED["__Host-andbot_session"].test(t)) return { "__Host-andbot_session": t };
  const out = {};
  for (const part of t.replace(/^cookie:\s*/i, "").split(/;\s*/)) {
    const i = part.indexOf("="), name = part.slice(0, i).trim(), value = part.slice(i + 1).trim();
    if (i > 0 && CARRIED[name]?.test(value)) out[name] = value;
  }
  return out;
}
const cookieOf = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;

const form = (backend, host) => `<h1 style="font-size:20px">Be yourself here (${backend === "prod" ? "production" : "test"} backend, as ${host})</h1>
<p>In a browser signed in on the real <b>https://${host}</b>, open the developer tools, then Network, click any request to
${host}, and copy the whole <code>Cookie</code> request header. Paste it below. Only the sign-in cookies are kept: the
session (<code>__Host-andbot_session</code>), the invitation (<code>nr_inv</code>, which makes you the owner of a person's
address) and the test switch (<code>nr_env</code>, <code>nr_tg</code>). The session value alone also works.</p>
<p>A session belongs to one relay: copy it from a browser that uses the ${backend === "prod" ? "production relay" : "real neu.rip (the test relay)"}.</p>
<form method="post"><textarea name="token" rows="4" autocomplete="off" spellcheck="false" style="width:100%;font:13px ui-monospace,monospace;padding:8px" placeholder="__Host-andbot_session=…; nr_inv=…"></textarea>
<p><button>Use these</button> &nbsp; <a href="/__local/session?clear=1">Forget them here</a></p></form>`;

export default {
  async fetch(req, env, ctx) {
    const backend = env.BACKEND === "prod" ? "prod" : "test";
    const mode = backend === "prod" ? "relay" : env.TESTENV_CODE ? "relay" : "site";
    const local = new URL(req.url);
    const proxied = SITE_HOST.test(req.headers.get("x-local-host") || "") ? req.headers.get("x-local-host") : "";
    const host = proxied || env.LOCAL_HOST || "www.neu.rip";
    if (local.pathname.startsWith("/api/__local/")) return new Response("not found", { status: 404 });
    if (local.pathname === "/__local/backend") return Response.json({ backend, via: mode === "site" ? `https://${host} (the real site)` : RELAYS[backend], host, proxied: !!proxied });
    if (local.pathname === "/__local/session" && !proxied) {
      if (req.method === "GET" && local.searchParams.get("clear")) {
        const h = new Headers({ location: "/__local/session", "cache-control": "no-store" });
        for (const name of Object.keys(CARRIED)) h.append("set-cookie", cookieOf(name, "", 0));
        return new Response(null, { status: 302, headers: h });
      }
      if (req.method === "GET") return page(form(backend, host));
      if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
      const got = carried((await req.formData().catch(() => null))?.get("token"));
      if (!got["__Host-andbot_session"]) return page(`<p>No session found in that (<code>__Host-andbot_session</code>, 64 hex characters).</p>${form(backend, host)}`);
      const h = new Headers({ location: "/", "cache-control": "no-store" });
      for (const [name, value] of Object.entries(got)) h.append("set-cookie", cookieOf(name, value, MONTH));
      return new Response(null, { status: 302, headers: h });
    }
    // the request as it reaches the site on its own address
    const u = new URL(req.url);
    u.protocol = "https:"; u.hostname = host; u.port = "";
    const headers = new Headers(req.headers);
    headers.delete("x-local-host");
    if (!proxied && headers.get("origin") === local.origin) headers.set("origin", u.origin);
    const init = { method: req.method, headers, redirect: "manual" };
    if (!["GET", "HEAD"].includes(req.method)) init.body = req.body;
    const at = new Request(u, init);
    if (mode === "site" && DATA.test(u.pathname)) return viaSite(at, u, local, proxied);
    const relays = backend === "prod"
      ? { RELAY: relayAt(RELAYS.prod), STAGING: closed("test"), NR_DEFAULT_ENV: "", TESTENV_CODE: "" }
      : { RELAY: closed("production"), STAGING: mode === "relay" ? relayAt(RELAYS.test) : closed("test (reached through the real site)"), NR_DEFAULT_ENV: "test" };
    return site.fetch(at, { ...env, ...relays }, ctx);
  },
};
