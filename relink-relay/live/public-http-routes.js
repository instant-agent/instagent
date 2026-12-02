import { talkHttpRoutes } from "./network/talk-http-routes.js";
import { resolveRoute } from './http-routing.js';
import { e3DeckPage, e3MutualPage, E3_CSP } from "./instant/card-e3.js";
// the site's scene engine (www.neu.rip/scenes), fetched once per isolate and kept 10 minutes; null when it can't be read,
// and the card falls back to its old picture
let SCENE_FILES = null;
async function sceneFiles(env) {
  if (SCENE_FILES && Date.now() - SCENE_FILES.at < 600e3) return SCENE_FILES;
  try {
    const [engine, props] = await Promise.all(["engine", "props"].map((n) => fetch(`${env.INTERCONTEXT_NETWORK === "off" ? env.SELF_ORIGIN : "https://www.neu.rip"}/scenes/${n}.js`).then((r) => r.ok ? r.text() : "")));
    if (!engine || !props) return SCENE_FILES;
    SCENE_FILES = { engine: engine.replace(/<\/script/gi, "<\\/script"), props: props.replace(/<\/script/gi, "<\\/script"), at: Date.now() };
  } catch { /* keep the last copy */ }
  return SCENE_FILES;
}
import { fileOpen, joinFileBody } from "./context/file-share.js";
import { VISIT_ASKER } from "./context/visit-downloads.js";
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'public.stash.write', path: '/admin/stash/:key', methods: ["POST"], auth: 'stash-token',
    match: (url, req, { env }) => {
      const p = url.pathname; const stw = p.match(/^\/admin\/stash\/([\w.-]+)$/);
      return (stw) ? { stw } : null;
    },
    handle: async ({ request: req, url, params: { stw }, dependencies: { env, ctx }, authorization }) => {

      if (!authorization) return null;
      await env.RL.put(`stash:${stw[1]}`, await req.text(), { expirationTtl: 86400 });
      return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });

    }
  },
  {
    id: 'optin.any', path: '/optin', methods: null, auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/optin") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, LOOP_DEDICATED, LOOP_SHARED, OPTIN_LINE, optinLang, projectLog }, authorization }) => {

      const ch = url.searchParams.get("channel") === "whatsapp" ? "whatsapp" : "sms";
      if (env.INTERCONTEXT_NETWORK === "off") {
        const phone = String(env.LOOP_SENDER || "").trim();
        return /^\+[1-9]\d{7,14}$/.test(phone) && env.LOOP_API_KEY
          ? Response.json({ channel: ch, phone }, { headers: { "cache-control": "no-store" } })
          : Response.json({ error: "channel_not_configured", required: ["LOOP_API_KEY", "LOOP_SENDER"] }, { status: 503 });
      }
      const lang = optinLang(url.searchParams.get("lang"));
      const ecode = /^[A-Za-z0-9-]{4,16}$/.test(url.searchParams.get("code") || "") ? url.searchParams.get("code").toUpperCase() : null;
      const ec = ecode ? await env.RL.get(`code:${ecode}`, "json") : null;
      const node = /^[a-z0-9-]{3,40}$/.test(url.searchParams.get("node") || "") ? url.searchParams.get("node") : ec?.node || null;
      if ((lang || node) && env.LOOP_API_KEY) {
        const g = await fetch("https://a.loopmessage.com/api/v1/opt-in/generate-url/", { method: "POST", headers: { Authorization: env.LOOP_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ body: `${OPTIN_LINE(lang)}${ec ? ` ${ecode}` : ""}\n\n[opt-in-code]`, ...LOOP_SHARED ? { sender_type: "shared" } : {}, ...lang ? { lang } : {}, ...node ? { node } : {} }) }).then(async (r) => r.ok ? r.json() : (projectLog.error("optin url", 7364, r.status, (await r.text()).slice(0, 200)), null)).catch((e) => (projectLog.error("optin url", 7364, e), null));
        const link = g && (ch === "whatsapp" ? g.whatsapp : g.sms || g.imessage);
        if (!link) projectLog.error("optin url: no link", 7366, JSON.stringify(g || {}).slice(0, 200));
        // the page builds the link itself (iOS wants sms:<n>&body=), so the number and the text go back apart
        const num = link && (decodeURIComponent(link).match(/\+?(\d{8,15})/) || [])[1];
        const bm = link && String(link).match(/[?&](?:body|text)=([^&]*)/);
        const text = bm ? decodeURIComponent(bm[1]) : null;
        if (num && text) return new Response(JSON.stringify({ channel: ch, phone: "+" + num, body: text, lang }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });
      }
      if (!LOOP_SHARED) return new Response(JSON.stringify({ channel: ch, phone: LOOP_DEDICATED }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });
      const r = await fetch(`https://opt-in.imsg.link/opt-in/SavS0/?type=shared&channel=${ch}`, { redirect: "manual" });
      const loc = r.headers.get("location") || "";
      const m = decodeURIComponent(loc).match(/\+?(\d{8,15})/);
      return new Response(JSON.stringify({ channel: ch, phone: m ? "+" + m[1] : null }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });

    }
  },
  {
    id: 'code.get', path: '/code/:code', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const cm = p.match(/^\/code\/([A-Za-z0-9-]{4,16})$/);
      return (cm) ? { cm } : null;
    },
    handle: async ({ request: req, url, params: { cm }, dependencies: { env, ctx }, authorization }) => {

      const c = await env.RL.get(`code:${cm[1].toUpperCase()}`, "json"), d = c?.node ? await env.RL.get(`node:${c.node}`, "json") : null;
      const ok = d && (!c.until || Date.parse(c.until) > Date.now());
      return new Response(JSON.stringify(ok ? { code: cm[1].toUpperCase(), node: c.node, name: d.name, name_cn: d.name_cn || null, dates: d.dates || null, venue: d.venue || null } : { code: cm[1].toUpperCase(), node: null }), { status: ok ? 200 : 404, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });

    }
  },
  {
    id: 'optin-status.any', path: '/optin-status', methods: null, auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/optin-status") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx }, authorization }) => {

      const t = String(url.searchParams.get("t") || "").toLowerCase();
      const v = /^[a-z0-9]{4,8}$/.test(t) ? await env.RL.get(`optin:tok:${t}`, "json") : null;
      return new Response(JSON.stringify({ received: !!v, channel: v?.channel || null }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "Access-Control-Allow-Origin": "*" } });

    }
  },
  ...talkHttpRoutes,
  {
    id: 'p.get-head', path: '/p/:token.jpg', methods: ["GET", "HEAD"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const pm = p.match(/^\/p\/([a-f0-9]{16,32})\.jpg$/);
      return (pm && true) ? { pm } : null;
    },
    handle: async ({ request: req, url, params: { pm }, dependencies: { env, ctx }, authorization }) => {

      const h = await env.RL.get(`photo:tok:${pm[1]}`);
      const img = h && await env.RL.get(`photo:${h}`, "arrayBuffer");
      if (!img) return new Response("not found", { status: 404 });
      return new Response(req.method === "HEAD" ? null : img, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400", "x-robots-tag": "noindex" } });

    }
  },
  {
    id: '.well-known.jwks.json.get', path: '/.well-known/jwks.json', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/.well-known/jwks.json") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, relaySignKey }, authorization }) => {

      const sk = await relaySignKey(env).catch(() => null);
      return new Response(JSON.stringify({ keys: sk ? [sk.pub] : [] }, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });

    }
  },
  {
    // a file their agent handed to someone (context/file-share.js): the token says whose, which and for whom; the item's
    // setting is read again, then the bytes come from Join and open in the browser (a PDF reads in place)
    id: 'file.get', path: '/f/:token', methods: ["GET"], auth: 'public-handler',
    match: (url) => {
      const fm = url.pathname.match(/^\/f\/([\w-]{40,1200})$/);
      return fm ? { fm } : null;
    },
    handle: async ({ request, params: { fm }, dependencies: { env, doStub, visitGrantOf, fileGrantOf, fileReader } }) => {
      const hdr = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };
      const gone = (st) => new Response(st === 403 ? "This file is no longer shared with you." : "This link has expired or does not exist.", { status: st, headers: { ...hdr, "content-type": "text/plain; charset=utf-8" } });
      const t = await fileOpen(env, fm[1]);
      if (!t) return gone(404);
      // a visitor's link: what their page opens to visitors now (their rule for everyone), checked in the person's own agent
      const vg = t.asker === VISIT_ASKER && visitGrantOf ? await visitGrantOf(env, t.handle).catch(() => null) : null;
      if (t.asker === VISIT_ASKER && !vg) return gone(404);
      if (env.INTERCONTEXT_NETWORK === "off" && t.asker !== VISIT_ASKER) {
        const reader = await fileReader(request, env);
        if (!reader || reader !== t.asker) return gone(403);
      }
      const grant = t.asker === VISIT_ASKER ? vg
        : t.asker === t.handle || !fileGrantOf ? null : await fileGrantOf(env, t.handle, t.asker);
      const ok = await doStub(env.PERSON, t.handle).fileAllowed(t.source_key, t.asker, grant).catch(() => null);
      if (!ok?.ok) return gone(ok?.held ? 403 : 404);
      if (!env.JOIN || !env.JOIN_CLAIM_KEY) return gone(404);
      const r = await env.JOIN.fetch(new Request("https://join/join/api/im/file", { method: "POST", headers: { "content-type": "application/json", "x-claim-key": env.JOIN_CLAIM_KEY }, body: JSON.stringify(joinFileBody(t.handle, t.source_key)) })).catch(() => null);
      if (!r?.ok || !r.body) return gone(r?.status === 403 ? 403 : 404);
      const name = String(ok.name || "file").replace(/[\\/:*?"<>|\r\n]/g, " ").slice(0, 160);
      const type = r.headers.get("content-type") || "application/octet-stream";
      // only what a browser shows safely opens in place; anything else downloads
      const inline = /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)/.test(type);
      return new Response(r.body, { headers: { ...hdr, "content-type": type, ...r.headers.get("content-length") ? { "content-length": r.headers.get("content-length") } : {}, "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'self'; frame-ancestors 'none'" } });
    }
  },
  {
    id: 'md.get', path: '/md/:token', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const docm = p.match(/^\/(?:md|doc)\/([a-f0-9]{10,24})(\.md)?$/);
      return (docm) ? { docm } : null;
    },
    handle: async ({ request: req, url, params: { docm }, dependencies: { env, ctx, docPage }, authorization }) => {

      const d = await env.RL.get(`doc:${docm[1]}`, "json");
      if (!d || (env.INTERCONTEXT_NETWORK === "off" && d.kind === "conn")) return new Response("not found", { status: 404 });
      if (docm[2]) return new Response(d.md, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent((d.title || "doc").replace(/[\\/:*?"<>|]/g, " ").slice(0, 80))}.md`, "x-robots-tag": "noindex" } });
      return docPage(d, docm[1]);

    }
  },
  {
    id: 'd.m.get', path: '/d/m/:code', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const wpm = p.match(/^\/d\/m\/([A-Za-z0-9]{4,16})(\/answer|\.json)?$/);
      return (wpm && wpm[2] === ".json") ? { wpm } : null;
    },
    handle: async ({ request: req, url, params: { wpm }, dependencies: { env, ctx, wantedJson }, authorization }) => {

      return wantedJson(env, req, wpm[1].toUpperCase());
    }
  },
  {
    id: 'd.m.get.wpm', path: '/d/m/:code', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const wpm = p.match(/^\/d\/m\/([A-Za-z0-9]{4,16})(\/answer|\.json)?$/);
      return (wpm && !wpm[2]) ? { wpm } : null;
    },
    handle: async ({ request: req, url, params: { wpm }, dependencies: { env, ctx }, authorization }) => {

      return Response.redirect(`https://aie.and.bot/s/${wpm[1].toUpperCase()}?m`, 302);
    }
  },
  {
    id: 'd.m.post', path: '/d/m/:code', methods: ["POST"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const wpm = p.match(/^\/d\/m\/([A-Za-z0-9]{4,16})(\/answer|\.json)?$/);
      return (wpm && wpm[2]) ? { wpm } : null;
    },
    handle: async ({ request: req, url, params: { wpm }, dependencies: { env, ctx, json, wantedAnswer }, authorization }) => {

      return json(await wantedAnswer(env, ctx, wpm[1].toUpperCase(), await req.json().catch(() => ({}))));
    }
  },
  {
    id: 'd.v.any', path: '/d/v/:key', methods: null, auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const vsm = p.match(/^\/d\/v\/([A-Za-z0-9]{16,64})(\/stats|\/c\/([A-Za-z0-9]{1,8}))?$/);
      return (vsm) ? { vsm } : null;
    },
    handle: async ({ request: req, url, params: { vsm }, dependencies: { env, ctx, doStub, json, normCode, secretEqual, voucherSample, voucherStaffPage }, authorization }) => {

      const key = await env.RL.get("voucher:staff");
      if (!key || !await secretEqual(vsm[1], key)) return new Response("not found", { status: 404 });
      const V = doStub(env.CONTACT, "_voucher"), hdr = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
      if (!vsm[2] && req.method === "GET") return new Response(voucherStaffPage(`/d/v/${vsm[1]}`, false, voucherSample()), { headers: { "content-type": "text/html; charset=utf-8", ...hdr } });
      if (vsm[2] === "/stats" && req.method === "GET") return json(await V.vStats());
      if (vsm[3] && req.method === "GET") return json(await V.vGet(normCode(vsm[3])));
      if (vsm[3] && req.method === "POST") return json(await V.vRedeem(normCode(vsm[3])));
      return new Response("not found", { status: 404 });

    }
  },
  {
    id: 'vcode.any', path: '/vcode', methods: null, auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const vcm = p.match(/^\/vcode(\/stats|\/c\/([A-Za-z0-9]{1,8}))?$/);
      return (vcm) ? { vcm } : null;
    },
    handle: async ({ request: req, url, params: { vcm }, dependencies: { env, ctx, doStub, json, normCode, secretEqual, voucherSample, voucherStaffPage }, authorization }) => {

      const hdr = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
      if (!vcm[1] && req.method === "GET") return new Response(voucherStaffPage("/code", true, voucherSample()), { headers: { "content-type": "text/html; charset=utf-8", ...hdr } });
      const pin = await env.RL.get("voucher:pin"), ip = req.headers.get("cf-connecting-ip") || "?";
      const bk = `vpinbad:${ip}:${Math.floor(Date.now() / 36e5)}`, bad = Number(await env.RL.get(bk) || 0);
      if (bad >= 20) return json({ error: "too many" }, 429);
      if (!pin || !await secretEqual(String(req.headers.get("x-pin") || ""), pin)) { await env.RL.put(bk, String(bad + 1), { expirationTtl: 7200 }).catch(() => { }); return json({ error: "pin" }, 401); }
      const V = doStub(env.CONTACT, "_voucher");
      if (vcm[1] === "/stats" && req.method === "GET") return json(await V.vStats());
      if (vcm[2] && req.method === "GET") return json(await V.vGet(normCode(vcm[2])));
      if (vcm[2] && req.method === "POST") return json(await V.vRedeem(normCode(vcm[2])));
      return new Response("not found", { status: 404 });

    }
  },
  {
    id: 'd.answer.post', path: '/d/:token/answer', methods: ["POST"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dam = p.match(/^\/d\/([a-f0-9]{10,24})\/answer$/);
      return (dam) ? { dam } : null;
    },
    handle: async ({ request: req, url, params: { dam }, dependencies: { env, ctx, deckAnswer, doStub, hourly, json }, authorization }) => {

      return deckAnswer(req, env, dam[1], { json, hourly, doStub });
    }
  },
  {
    id: 'd.get', path: '/d/:token', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dm = p.match(/^\/d\/([a-f0-9]{10,24})$/);
      return (dm) ? { dm } : null;
    },
    handle: async ({ request: req, url, params: { dm }, dependencies: { env, ctx, b64, cardPageOpen, connCardPage, deckPage, deckSheetPage, toHant }, authorization }) => {

      const d = await env.RL.get(`deck:${dm[1]}`, "json");
      if (!d) return new Response("not found", { status: 404 });
      // person cards E3 for chat apps (instant/card-e3.js, 11-29): the page's own card, their picture inlined
      if (d.kind === "e3") {
        const pic = async (h) => { const b = h && (await env.RL.get(`photo:${h}`, "arrayBuffer") || await env.RL.get(`avatar:${h}`, "arrayBuffer")); return b ? `data:image/jpeg;base64,${b64(b)}` : ""; };
        const sheet = /^\d{1,2}$/.test(url.searchParams.get("sheet") || "") ? +url.searchParams.get("sheet") : -1;
        const only = sheet < 0 && /^\d$/.test(url.searchParams.get("card") || "") ? +url.searchParams.get("card") : -1;
        const want = (i) => sheet >= 0 ? i >= sheet && i < sheet + 4 : only < 0 || i === only;
        const photos = await Promise.all((d.people || []).map((p, i) => want(i) && !p.hidden ? pic(p.handle) : ""));
        // the scene engine for cards that carry a look (12-01): the site's own files, kept 10 minutes in this isolate
        const scenes = (d.people || []).some((p) => p && p.look) ? await sceneFiles(env) : null;
        return new Response(e3DeckPage(d, { photos, only, sheet, toHant, scenes }), { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store", "content-security-policy": E3_CSP } });
      }
      // the card of two people connected (connCardSend): its own page, the two avatars inside it
      // the Mutual card of the IM design (CARDS_IM_E3; a card with a drinks code keeps its own look)
      if (d.kind === "conn" && env.CARDS_IM_E3 === "on" && !d.conn?.code) {
        const pic = async (h) => { const b = h && (await env.RL.get(`photo:${h}`, "arrayBuffer") || await env.RL.get(`avatar:${h}`, "arrayBuffer")); return b ? `data:image/jpeg;base64,${b64(b)}` : ""; };
        return new Response(e3MutualPage(d.conn, { me: await pic(d.conn.me?.handle), other: await pic(d.conn.other?.handle) }, toHant), { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store", "content-security-policy": E3_CSP } });
      }
      if (d.kind === "conn") {
        const av = async (h) => { const b = h && await env.RL.get(`avatar:${h}`, "arrayBuffer"); return b ? `data:image/jpeg;base64,${b64(b)}` : ""; };
        return new Response(connCardPage(d, { me: await av(d.conn.me.handle), other: await av(d.conn.other.handle) }, url.searchParams.get("render") === "1"), { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store" } });
      }
      const hasAv = async (h) => !!(h && await env.RL.get(`avatar:${h}`, "stream").then((x) => (x?.cancel?.(), !!x)));
      const hasPh = async (h) => !!(h && await env.RL.get(`photo:meta:${h}`));
      // ?sheet=<from>: four of its cards as wide cards, for the WeChat picture (card-render sheet)
      if (/^\d{1,2}$/.test(url.searchParams.get("sheet") || "")) {
        const from = +url.searchParams.get("sheet"), pics = await Promise.all(d.cards.map(async (c, i) => i < from || i >= from + 4 ? "" : c.handle && await hasAv(c.handle) ? "a" : c.hero && await hasPh(c.hero) ? "p" : ""));
        return deckSheetPage(d, dm[1], from, pics, String(url.searchParams.get("foot") || ""), toHant, env.INTERCONTEXT_NETWORK === "off" ? env.SELF_ORIGIN : "");
      }
      const only = /^\d$/.test(url.searchParams.get("card") || "") ? +url.searchParams.get("card") : -1;
      const ans = url.searchParams.get("a") ? await cardPageOpen(env, url.searchParams.get("a"), dm[1]) : null;
      return deckPage(d, dm[1], {
        hasAvatar: await hasAv(d.handle), render: url.searchParams.get("render") === "1",
        avatars: await Promise.all(d.cards.map((c) => c.handle ? hasAv(c.handle) : false)),
        photos: await Promise.all(d.cards.map((c) => c.hero ? hasPh(c.hero) : false)),
        only, ans, localOrigin: env.INTERCONTEXT_NETWORK === "off" ? env.SELF_ORIGIN : "", toHant,
      });

    }
  },
  {
    id: 'd.g.get', path: '/d/:token/g:figure.:format', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dg = p.match(/^\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?g(\d)\.(png|gif)$/);
      return (dg) ? { dg } : null;
    },
    handle: async ({ request: req, url, params: { dg }, dependencies: { env, ctx }, authorization }) => {

      const f = await env.RL.get(`${dg[3] === "gif" ? "deckgif" : "deckfig"}:${dg[1]}:${dg[2]}`, "arrayBuffer");
      const jpeg = f && new Uint8Array(f)[0] === 255;
      return f ? new Response(f, { headers: { "content-type": dg[3] === "gif" ? "image/gif" : jpeg ? "image/jpeg" : "image/png", "cache-control": "public, max-age=31536000, immutable" } }) : new Response("not found", { status: 404 });

    }
  },
  {
    id: 'd.get.dc', path: '/d/:token/:image.:format', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dc = p.match(/^\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?(c\d|og|sheet\d)\.(png|jpg)$/);
      return (dc) ? { dc } : null;
    },
    handle: async ({ request: req, url, params: { dc }, dependencies: { env, ctx }, authorization }) => {

      const f = await env.RL.get(`deckimg:${dc[1]}:${dc[2]}${dc[3] === "jpg" ? ":jpg" : ""}`, "arrayBuffer");
      return f ? new Response(f, { headers: { "content-type": dc[3] === "jpg" ? "image/jpeg" : "image/png", "cache-control": "public, max-age=86400" } }) : new Response("not found", { status: 404 });

    }
  },
  {
    id: 'd.t.get', path: '/d/:token/t:figure.jpg', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dt = p.match(/^\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?t(\d)\.jpg$/);
      return (dt) ? { dt } : null;
    },
    handle: async ({ request: req, url, params: { dt }, dependencies: { env, ctx, projectLog }, authorization }) => {

      const tk = `deckimg:${dt[1]}:t${dt[2]}:jpg`, hd = { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" };
      const have = await env.RL.get(tk, "arrayBuffer");
      if (have) return new Response(have, { headers: hd });
      const full = await env.RL.get(`deckimg:${dt[1]}:c${dt[2]}:jpg`, "arrayBuffer");
      if (!full) return new Response("not found", { status: 404 });
      if (env.IMAGES) try {
        const out = await env.IMAGES.input(new Response(full).body).transform({ width: 400 }).output({ format: "image/jpeg", quality: 75 });
        const small = await out.response().arrayBuffer();
        if (small.byteLength && small.byteLength < full.byteLength) {
          ctx.waitUntil(env.RL.put(tk, small, { expirationTtl: 90 * 86400 }));
          return new Response(small, { headers: hd });
        }
      } catch (e) { projectLog.error("thumb", 7585, e); }
      return new Response(full, { headers: hd });

    }
  },
  {
    id: 'avatar.get', path: '/avatar/:handle.jpg', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const avh = p.match(/^\/avatar\/([a-z0-9_-]{2,40})\.jpg$/);
      return (avh) ? { avh } : null;
    },
    handle: async ({ request: req, url, params: { avh }, dependencies: { env, ctx, AV_DIR, resolveHandle }, authorization }) => {

      const hh = resolveHandle(avh[1]);
      if (!AV_DIR.set || Date.now() - AV_DIR.at > 6e4) { const l = await env.RL.get("dir", "json").catch(() => null); if (Array.isArray(l)) { AV_DIR.set = new Set(l.map((e) => e?.handle).filter(Boolean)); AV_DIR.at = Date.now(); } }
      const f = AV_DIR.set?.has(hh) ? await env.RL.get(`photo:${hh}`, "arrayBuffer") || await env.RL.get(`avatar:${hh}`, "arrayBuffer") : null;
      return f ? new Response(f, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" } }) : new Response("not found", { status: 404, headers: { "cache-control": "public, max-age=300" } });

    }
  },
  {
    id: 'd.p.get', path: '/d/:token/p:picture.jpg', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dpp = p.match(/^\/d\/([a-f0-9]{10,24})\/p(\d)\.jpg$/);
      return (dpp) ? { dpp } : null;
    },
    handle: async ({ request: req, url, params: { dpp }, dependencies: { env, ctx }, authorization }) => {

      const d = await env.RL.get(`deck:${dpp[1]}`, "json");
      const hh = d?.cards?.[+dpp[2]]?.hero;
      const f = hh && await env.RL.get(`photo:${hh}`, "arrayBuffer");
      return f ? new Response(f, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } }) : new Response("not found", { status: 404 });

    }
  },
  {
    id: 'd.a.get', path: '/d/:token/a:avatar.jpg', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const da = p.match(/^\/d\/([a-f0-9]{10,24})\/a(\d?)\.jpg$/);
      return (da) ? { da } : null;
    },
    handle: async ({ request: req, url, params: { da }, dependencies: { env, ctx }, authorization }) => {

      const d = await env.RL.get(`deck:${da[1]}`, "json");
      const hh = da[2] !== "" ? d?.cards?.[+da[2]]?.handle : d?.handle;
      const f = hh && await env.RL.get(`avatar:${hh}`, "arrayBuffer");
      return f ? new Response(f, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } }) : new Response("not found", { status: 404 });

    }
  },
  {
    id: 'd.f.get', path: '/d/:token/f:weight.woff2', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const df = p.match(/^\/d\/([a-f0-9]{10,24})\/f(300|400|700)\.woff2$/);
      return (df) ? { df } : null;
    },
    handle: async ({ request: req, url, params: { df }, dependencies: { env, ctx }, authorization }) => {

      const f = await env.RL.get(`deckfont:${df[1]}:${df[2]}`, "arrayBuffer");
      return f ? new Response(f, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } }) : new Response("not found", { status: 404 });

    }
  },
];
export function matchPublicHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
