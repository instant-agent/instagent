import { resolveRoute } from './http-routing.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'admin.pulse.get', path: '/admin/pulse', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/pulse") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, IM_NODE, doStub, json }, authorization }) => {

      return json({ env: env.RELAY_ENV || "production", node: env.IM_NODE || IM_NODE, ...await doStub(env.CONTACT, "_pulse").pulseRead({ since: +url.searchParams.get("since") || 0, limit: Math.min(500, +url.searchParams.get("limit") || 200), before: +url.searchParams.get("before") || 0, only: String(url.searchParams.get("only") || "").split(",").filter((k) => /^[a-z]{2,8}$/.test(k)).slice(0, 15), ...url.searchParams.has("start") ? { start: +url.searchParams.get("start") || 0 } : {}, who: String(url.searchParams.get("who") || "") }) });
    }
  },
  {
    id: 'admin.deck.post', path: '/admin/deck', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/deck") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, json }, authorization }) => {

      const b = await req.json();
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      const figs = (Array.isArray(b.figures) ? b.figures : []).filter((f) => f.id && f.data).slice(0, 8);
      const d = { handle: b.handle || "", question: String(b.question || "").slice(0, 600), model: b.model || "", accent: b.accent || "", cards: (b.cards || []).slice(0, 3).map((c) => ({ point: String(c.point || ""), html: String(c.html || "") })), figs: figs.map((f, i) => ({ id: String(f.id), n: i, caption: String(f.caption || "").slice(0, 300) })), at: (/* @__PURE__ */ new Date()).toISOString() };
      for (let i = 0; i < figs.length; i++) await env.RL.put(`deckfig:${id}:${i}`, Uint8Array.from(atob(figs[i].data), (c) => c.charCodeAt(0)), { expirationTtl: 90 * 86400 });
      await env.RL.put(`deck:${id}`, JSON.stringify(d), { expirationTtl: 90 * 86400 });
      return json({ id, url: `${env.SELF_ORIGIN}/d/${id}` });

    }
  },
  {
    id: 'admin.deckimg.post', path: '/admin/deckimg/:token/:image', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const dip = p.match(/^\/admin\/deckimg\/([a-f0-9]{10,24})\/(c\d|og)(\.jpg)?$/);
      return (dip) ? { dip } : null;
    },
    handle: async ({ request: req, url, params: { dip }, dependencies: { env, json }, authorization }) => {

      await env.RL.put(`deckimg:${dip[1]}:${dip[2]}${dip[3] ? ":jpg" : ""}`, await req.arrayBuffer(), { expirationTtl: 90 * 86400 });
      if (dip[2] === "og") {
        const d = await env.RL.get(`deck:${dip[1]}`, "json");
        if (d) await env.RL.put(`deck:${dip[1]}`, JSON.stringify({ ...d, og: true }), { expirationTtl: 90 * 86400 });
      }
      return json({ ok: true, url: `${env.SELF_ORIGIN}/d/${dip[1]}/${dip[2]}.png` });

    }
  },
  {
    id: 'admin.render.post', path: '/admin/render/:token', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const rr = p.match(/^\/admin\/render\/([a-f0-9]{10,24})$/);
      return (rr) ? { rr } : null;
    },
    handle: async ({ request: req, url, params: { rr }, dependencies: { env, ctx, renderCards }, authorization }) => {

      // stream a heartbeat while the browser works, then the result (long renders outlive idle proxies)
      const { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder(), t0 = Date.now();
      const beat = setInterval(() => w.write(enc.encode(" ")).catch(() => { }), 5e3);
      ctx.waitUntil((async () => {
        let out;
        try { out = { ok: true, ms: Date.now() - t0, cards: await renderCards(env, rr[1], (await env.RL.get(`deck:${rr[1]}`, "json"))?.cards?.length || 0) }; out.ms = Date.now() - t0; }
        catch (e) { out = { ok: false, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 500) }; }
        clearInterval(beat);
        await env.RL.put(`render:${rr[1]}`, JSON.stringify(out), { expirationTtl: 86400 });
        await w.write(enc.encode(JSON.stringify(out))); await w.close();
      })());
      return new Response(readable, { headers: { "content-type": "application/json" } });

    }
  },
  {
    id: 'admin.render.get', path: '/admin/render/:token', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const rr = p.match(/^\/admin\/render\/([a-f0-9]{10,24})$/);
      return (rr) ? { rr } : null;
    },
    handle: async ({ request: req, url, params: { rr }, dependencies: { env, json }, authorization }) => {

      return json(await env.RL.get(`render:${rr[1]}`, "json") || { pending: true });
    }
  },
  {
    id: 'admin.render-status.any', path: '/admin/render-status', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/render-status") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, json }, authorization }) => {

      return json(await env.RENDER.status());
    }
  },
  {
    id: 'admin.render-ping.any', path: '/admin/render-ping', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/render-ping") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, json }, authorization }) => {

      try { return json(await env.RENDER.ping()); } catch (e) { return json({ error: String(e?.message || e).slice(0, 500) }, 500); }
    }
  },
  {
    id: 'admin.agenda.get', path: '/admin/agenda/:node', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const agm = p.match(/^\/admin\/agenda\/([a-z0-9-]{3,40})$/);
      return (agm) ? { agm } : null;
    },
    handle: async ({ request: req, url, params: { agm }, dependencies: { env, agendaBlock }, authorization }) => {

      return new Response(await agendaBlock(env, agm[1], url.searchParams.get("q") || "", null) || "(no agenda)", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
  },
];
export function matchAdminMediaHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
