import { loopOptin } from "../loop-optin.js";
import { observeWorker } from "../../relink-relay/live/observability.js";
// aie.and.bot (10-31): the one QR code for AI Engineer Shanghai. Wherever it is scanned (since 11-02 also inside Feishu,
// WeChat or DingTalk) it is a chat window with the AIEsh bot, whose first message lays out every place you can talk to it.
// /api/* and /d/* go to the relay the way lab.and.bot's do; the old one-pager lives at /deck.
// Bot links are set on the Worker (FEISHU_URL, WECHAT_URL, DINGTALK_URL), not in wrangler.toml, so a deploy never blanks them.
const RELAY_HOST = "relink-relay.luckily-app.workers.dev";
const SITE_HOST = "aie.and.bot", ORIGIN_HOST = "aie-origin.and.bot";
// what the Hong Kong edge sends (11-04): every visitor reaches Cloudflare from the edge's one address, so the chat's and the
// drafts' per-address limits would count the whole venue as one person. The edge says who it is with EDGE_KEY (a secret on
// this worker and in the edge's config) and passes the visitor's own address; with the key right, that address is the
// cf-connecting-ip everything behind this worker sees. Without it, the request is taken as it is.
function fromEdge(req, env) {
  const c = new URL(req.url); c.hostname = SITE_HOST;
  const h = new Headers(req.headers), ip = h.get("x-aie-client-ip") || "";
  const trusted = env.EDGE_KEY && h.get("x-aie-edge-key") === env.EDGE_KEY && /^[0-9a-fA-F.:]{3,45}$/.test(ip);
  if (trusted) h.set("cf-connecting-ip", ip);
  h.delete("x-aie-edge-key"); h.delete("x-aie-client-ip");
  return new Request(c, new Request(req, { headers: h }));
}
// no-transform (11-04, mainland speed): Cloudflare stops adding its Web Analytics beacon to the page; the beacon's host
// loads slowly from mainland China and held up the page's load
export default observeWorker("andbot-aie", {
  async fetch(req, env) {
    // the Hong Kong edge (11-04, mainland speed): scans of aie.and.bot reach a Hong Kong node, which fetches from
    // aie-origin.and.bot here; everything below sees aie.and.bot as before (links, previews, the review and relay calls)
    if (new URL(req.url).hostname === ORIGIN_HOST) req = fromEdge(req, env);
    const u = new URL(req.url);
    if (u.pathname === "/im/optin") return loopOptin(req, u, env.RELAY, RELAY_HOST);
    // a speaker's or organizer's own link (11-01): the same page, with their code; Feishu and WeChat still go to their
    // bot (the page is where the code is shown, so these two land on the page first)
    const rc = u.pathname.match(/^\/(s|o)\/([A-Za-z0-9]{4,16})\/?$/);
    if (rc) {
      const page = await env.ASSETS.fetch(new Request(new URL("/", u), req));
      const html = (await page.text()).replace("</head>", `<meta name="role-code" content="${attr(rc[2].toUpperCase())}"><meta name="feishu-url" content="${attr(env.FEISHU_URL)}"><meta name="wechat-url" content="${attr(env.WECHAT_URL)}"><meta name="dingtalk-url" content="${attr(env.DINGTALK_URL)}"></head>`);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-transform", "x-robots-tag": "noindex, nofollow" } });
    }
    // the test page (11-01): aie.and.bot/t/<TESTENV_CODE> is this page talking to the test environment; a wrong code is
    // just a missing page
    const tc = u.pathname.match(/^\/t\/([A-Za-z0-9-]{4,40})\/?$/);
    if (tc) {
      if (!env.TESTENV_CODE || !env.STAGING || tc[1].toUpperCase() !== String(env.TESTENV_CODE).toUpperCase()) return new Response("not found", { status: 404 });
      const page = await env.ASSETS.fetch(new Request(new URL("/", u), req));
      const html = (await page.text()).replace("</head>", `<meta name="test-code" content="${attr(tc[1].toUpperCase())}"><meta name="feishu-url" content="${attr(env.FEISHU_URL)}"><meta name="wechat-url" content="${attr(env.WECHAT_URL)}"><meta name="dingtalk-url" content="${attr(env.DINGTALK_URL)}"></head>`);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-transform", "x-robots-tag": "noindex, nofollow" } });
    }
    if (u.pathname === "/" || u.pathname === "/index.html") {
      // 11-02: no jump to the app's own bot by user agent any more (Feishu, DingTalk, WeChat all see this page); go()
      // stays in case it comes back
      const page = await env.ASSETS.fetch(new Request(new URL("/", u), req));
      // the page reads the app links it may show from these two tags, so no link lives in the HTML itself
      const html = (await page.text()).replace("</head>", `<meta name="feishu-url" content="${attr(env.FEISHU_URL)}"><meta name="wechat-url" content="${attr(env.WECHAT_URL)}"><meta name="dingtalk-url" content="${attr(env.DINGTALK_URL)}"></head>`).replace("</head>", `${og(u, "site")}</head>`);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-transform", "x-robots-tag": "noindex, nofollow" } });
    }
    // agent.md is read by people's own AIs. Coding agents (curl, requests, fetch) get the text as is; a web reader that
    // asks for HTML (ChatGPT's browsing turned away text/markdown, and may cache what it saw) gets the same text in a page
    if (u.pathname === "/agent.md" || u.pathname === "/agent") {
      const md = await (await env.ASSETS.fetch(new Request(new URL("/agent.md", u)))).text();
      const h = { "cache-control": "no-store", vary: "accept", "x-robots-tag": "noindex, nofollow" };
      const acc = req.headers.get("accept") || "";
      if (u.pathname === "/agent" || (/text\/html/.test(acc) && !/text\/(markdown|plain)/.test(acc))) {
        const title = (md.match(/^# (.+)$/m) || [, "a network at AIE Shanghai"])[1];
        return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body><pre style="white-space:pre-wrap;font:14px/1.6 ui-monospace,Menlo,monospace;max-width:860px;margin:24px auto;padding:0 16px">${esc(md)}</pre></body></html>`, { headers: { ...h, "content-type": "text/html; charset=utf-8" } });
      }
      return new Response(md, { headers: { ...h, "content-type": "text/plain; charset=utf-8" } });
    }
    if (u.pathname === "/deck") return Response.redirect(new URL("/deck/", u), 301);
    // the profile review (11-01): aie.and.bot/review#<draft>.<token> is the link every channel sends; andbot-join serves the
    // page, its scripts and icons under /join/, and the draft API under /join/api/, the same worker lab.and.bot used
    // a draft made in the test environment (11-02): its link says ?env=test; a cookie for this browser session sends the
    // page's draft calls there too, and any review link without it sets it back
    if (u.pathname === "/review" || u.pathname === "/review/") {
      const t = new URL(req.url); t.pathname = "/join/review";
      const test = u.searchParams.get("env") === "test";
      if (test && !env.STAGING_JOIN) return new Response("Test environment unavailable", { status: 503 });
      let r = await (test ? env.STAGING_JOIN : env.JOIN).fetch(new Request(t, req));
      if (req.method === "GET" && r.ok && /text\/html/.test(r.headers.get("content-type") || "")) {
        const html = (await r.text()).replace("</head>", `${og(u, "review")}</head>`);
        r = new Response(html, { status: r.status, headers: r.headers });
      }
      const had = /(?:^|;\s*)aie_env=test/.test(req.headers.get("cookie") || "");
      if (!test && !had) return r;
      const out = new Response(r.body, r);
      out.headers.append("set-cookie", test ? "aie_env=test; Path=/; Secure; HttpOnly; SameSite=Lax" : "aie_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
      return out;
    }
    if (u.pathname === "/join" || u.pathname.startsWith("/join/")) {
      const testing = /(?:^|;\s*)aie_env=test/.test(req.headers.get("cookie") || "");
      if (testing && !env.STAGING_JOIN) return new Response("Test environment unavailable", { status: 503 });
      return (testing ? env.STAGING_JOIN : env.JOIN).fetch(req);
    }
    // the chat: identity and chat keep this page's origin (the relay checks it); the rest goes to the relay's host
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      if (!u.pathname.startsWith("/api/identity/") && u.pathname !== "/api/chat" && u.pathname !== "/api/handoff" && u.pathname !== "/api/held") t.hostname = RELAY_HOST;
      t.pathname = u.pathname.slice(4);
      // the test page's calls carry its code; the test environment checks it
      if (req.headers.get("x-testenv") && env.STAGING) { t.hostname = "relink-relay-staging.luckily-app.workers.dev"; return env.STAGING.fetch(new Request(t, req)); }
      return env.RELAY.fetch(new Request(t, req));
    }
    // the hotel staff's page for the drink codes (aie.and.bot/code): the relay's /vcode
    if (u.pathname === "/code" || u.pathname.startsWith("/code/")) {
      const t = new URL(req.url); t.hostname = RELAY_HOST; t.pathname = "/vcode" + u.pathname.slice(5);
      return env.RELAY.fetch(new Request(t, req));
    }
    // answer cards (aie.and.bot/d/<id>): the relay serves the page and its pictures
    if (u.pathname.startsWith("/d/")) {
      const t = new URL(req.url); t.hostname = RELAY_HOST;
      // a tap on a card's page (POST /d/<deck>/answer) is read once, so it can go on to the test environment too
      const post = req.method === "POST" && /^\/d\/[a-f0-9]{10,24}\/answer$/.test(u.pathname);
      const body = post ? await req.text() : null;
      // a GET goes on without a body: one that came with a body stream (through the Hong Kong edge) could be sent only
      // once, and the second try (staging) failed "ReadableStream is disturbed" (11-30: every card picture staging made
      // for iMessage was refused to Loop, so the people came as words alone)
      const read = req.method === "GET" || req.method === "HEAD";
      const fwd = () => post ? new Request(t, { method: "POST", headers: req.headers, body }) : read ? new Request(t, { method: req.method, headers: req.headers, redirect: "manual" }) : new Request(t, req);
      const r = await env.RELAY.fetch(fwd());
      // a card the test environment made lives there
      if (r.status !== 404 || !env.STAGING || !(req.method === "GET" || post)) return r;
      t.hostname = "relink-relay-staging.luckily-app.workers.dev";
      return env.STAGING.fetch(fwd());
    }
    return env.ASSETS.fetch(req);
  },
});
// what a link to this site shows when pasted in a chat (11-03, the user: review and the site should look better in
// Feishu): Feishu, WeChat and others build their own preview from these tags, for everyone, inside an organisation or
// not. Nothing personal: the review link's token sits after # and never reaches here.
const OG = {
  site: ["a network@aie.sh · AIE Shanghai", "说出你想认识谁，网络替你在讲者和参会者里找到 TA。"],
  review: ["两分钟确认一下", "看看网络怎么理解你：你的出发点、手上在做的事、想找的人。哪里不对，直接改。"],
};
const og = (u, k) => {
  const [title, desc] = OG[k], img = `${u.origin}/posters/zh/og-network.png`;
  return `<meta property="og:type" content="website"><meta property="og:site_name" content="AIE Shanghai"><meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}"><meta name="description" content="${attr(desc)}"><meta property="og:image" content="${attr(img)}"><meta property="og:url" content="${attr(u.origin + u.pathname)}"><meta name="twitter:card" content="summary_large_image">`;
};
const go = (to) => new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const attr = (s) => String(s || "").replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);
