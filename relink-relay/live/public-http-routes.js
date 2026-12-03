import { resolveRoute } from './http-routing.js';
import { e3DeckPage, E3_CSP } from "./instant/card-e3.js";
// the site's scene engine (<site>/scenes), fetched once per isolate and kept 10 minutes; null when it can't be read,
// and the card falls back to its plain picture
let SCENE_FILES = null;
async function sceneFiles(env) {
  if (SCENE_FILES && Date.now() - SCENE_FILES.at < 600e3) return SCENE_FILES;
  try {
    const [engine, props] = await Promise.all(["engine", "props"].map((n) => fetch(`${env.SELF_ORIGIN}/scenes/${n}.js`).then((r) => r.ok ? r.text() : "")));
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
    id: 'p.get-head', path: '/p/:token.jpg', methods: ["GET", "HEAD"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const pm = p.match(/^\/p\/([a-f0-9]{16,32})\.jpg$/);
      return (pm) ? { pm } : null;
    },
    handle: async ({ request: req, params: { pm }, dependencies: { env } }) => {

      const h = await env.RL.get(`photo:tok:${pm[1]}`);
      const img = h && await env.RL.get(`photo:${h}`, "arrayBuffer");
      if (!img) return new Response("not found", { status: 404 });
      return new Response(req.method === "HEAD" ? null : img, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400", "x-robots-tag": "noindex" } });

    }
  },
  {
    id: '.well-known.jwks.json.get', path: '/.well-known/jwks.json', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/.well-known/jwks.json") ? {} : null; },
    handle: async ({ params: { }, dependencies: { env, relaySignKey } }) => {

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
      if ((t.asker !== VISIT_ASKER)) {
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
    handle: async ({ params: { docm }, dependencies: { env, docPage } }) => {

      const d = await env.RL.get(`doc:${docm[1]}`, "json");
      if (!d || ((d.kind === "conn"))) return new Response("not found", { status: 404 });
      if (docm[2]) return new Response(d.md, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent((d.title || "doc").replace(/[\\/:*?"<>|]/g, " ").slice(0, 80))}.md`, "x-robots-tag": "noindex" } });
      return docPage(d, docm[1], env);

    }
  },
  {
    id: 'd.answer.post', path: '/d/:token/answer', methods: ["POST"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dam = p.match(/^\/d\/([a-f0-9]{10,24})\/answer$/);
      return (dam) ? { dam } : null;
    },
    handle: async ({ request: req, params: { dam }, dependencies: { env, deckAnswer, doStub, hourly, json } }) => {

      return deckAnswer(req, env, dam[1], { json, hourly, doStub });
    }
  },
  {
    id: 'd.get', path: '/d/:token', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dm = p.match(/^\/d\/([a-f0-9]{10,24})$/);
      return (dm) ? { dm } : null;
    },
    handle: async ({ url, params: { dm }, dependencies: { env, b64, cardPageOpen, deckPage, deckSheetPage, toHant } }) => {

      const d = await env.RL.get(`deck:${dm[1]}`, "json");
      if (!d) return new Response("not found", { status: 404 });
      // person cards for chat apps (instant/card-e3.js): the site's own card, their picture inlined
      if (d.kind === "e3") {
        const pic = async (h) => { const b = h && (await env.RL.get(`photo:${h}`, "arrayBuffer") || await env.RL.get(`avatar:${h}`, "arrayBuffer")); return b ? `data:image/jpeg;base64,${b64(b)}` : ""; };
        const sheet = /^\d{1,2}$/.test(url.searchParams.get("sheet") || "") ? +url.searchParams.get("sheet") : -1;
        const only = sheet < 0 && /^\d$/.test(url.searchParams.get("card") || "") ? +url.searchParams.get("card") : -1;
        const want = (i) => sheet >= 0 ? i >= sheet && i < sheet + 4 : only < 0 || i === only;
        const photos = await Promise.all((d.people || []).map((p, i) => want(i) && !p.hidden ? pic(p.handle) : ""));
        // the scene engine for cards that carry a look: the site's own files, kept 10 minutes in this isolate
        const scenes = (d.people || []).some((p) => p && p.look) ? await sceneFiles(env) : null;
        return new Response(e3DeckPage(d, { photos, only, sheet, toHant, scenes }), { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store", "content-security-policy": E3_CSP } });
      }
      const hasAv = async (h) => !!(h && await env.RL.get(`avatar:${h}`, "stream").then((x) => (x?.cancel?.(), !!x)));
      const hasPh = async (h) => !!(h && await env.RL.get(`photo:meta:${h}`));
      // ?sheet=<from>: four of its cards as wide cards, for the WeChat picture (card-render sheet)
      if (/^\d{1,2}$/.test(url.searchParams.get("sheet") || "")) {
        const from = +url.searchParams.get("sheet"), pics = await Promise.all(d.cards.map(async (c, i) => i < from || i >= from + 4 ? "" : c.handle && await hasAv(c.handle) ? "a" : c.hero && await hasPh(c.hero) ? "p" : ""));
        return deckSheetPage(d, dm[1], from, pics, String(url.searchParams.get("foot") || ""), toHant, env.SELF_ORIGIN, env);
      }
      const only = /^\d$/.test(url.searchParams.get("card") || "") ? +url.searchParams.get("card") : -1;
      const ans = url.searchParams.get("a") ? await cardPageOpen(env, url.searchParams.get("a"), dm[1]) : null;
      return deckPage(d, dm[1], {
        hasAvatar: await hasAv(d.handle), render: url.searchParams.get("render") === "1",
        avatars: await Promise.all(d.cards.map((c) => c.handle ? hasAv(c.handle) : false)),
        photos: await Promise.all(d.cards.map((c) => c.hero ? hasPh(c.hero) : false)),
        only, ans, localOrigin: env.SELF_ORIGIN, toHant, env,
      });

    }
  },
  {
    id: 'd.g.get', path: '/d/:token/g:figure.:format', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => {
      const p = url.pathname; const dg = p.match(/^\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?g(\d)\.(png|gif)$/);
      return (dg) ? { dg } : null;
    },
    handle: async ({ params: { dg }, dependencies: { env } }) => {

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
    handle: async ({ params: { dc }, dependencies: { env } }) => {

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
    handle: async ({ params: { dt }, dependencies: { env, ctx, projectLog } }) => {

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
    handle: async ({ params: { avh }, dependencies: { env, AV_DIR, resolveHandle } }) => {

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
    handle: async ({ params: { dpp }, dependencies: { env } }) => {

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
    handle: async ({ params: { da }, dependencies: { env } }) => {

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
    handle: async ({ params: { df }, dependencies: { env } }) => {

      const f = await env.RL.get(`deckfont:${df[1]}:${df[2]}`, "arrayBuffer");
      return f ? new Response(f, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } }) : new Response("not found", { status: 404 });

    }
  },
];
export function matchPublicHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
