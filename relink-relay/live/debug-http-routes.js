import { resolveRoute } from './http-routing.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'debug.sim.post', path: '/debug/sim', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/sim") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const ev = await req.json();
      const contact = String(ev.contact || "web-anon");
      return json(await doStub(env.CONTACT, contact).inbound(contact, String(ev.text || ""), ev.reply_to, void 0, Array.isArray(ev.att) ? ev.att : []));

    }
  },
  {
    id: 'debug.loop.any', path: '/debug/loop', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/loop") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get("loop:recent", "json") || []);
    }
  },
  {
    id: 'debug.timing.any', path: '/debug/timing', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/timing") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json((await env.RL.get("im:timing", "json") || []).filter((x) => !url.searchParams.get("ch") || x.ch === url.searchParams.get("ch")));
    }
  },
  {
    id: 'debug.history.any', path: '/debug/history', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/history") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      let c = url.searchParams.get("contact") || "";
      const ow = url.searchParams.get("owner");
      const cands = c ? [c] : [];
      if (ow) { const l = await env.RL.list({ prefix: "owner:" }); for (const k of l.keys) if (/\d/.test(k.name) && await env.RL.get(k.name) === ow) { const d = k.name.slice(6); cands.push(`+${d}`, `+1${d}`, `+86${d}`); } }
      for (const x of cands) { const rows = await doStub(env.CONTACT, x).historyOf(url.searchParams.get("h") || ""); if (rows.length) return json({ tried: cands.length, rows }); }
      return json({ tried: cands.length, rows: [] });

    }
  },
  {
    id: 'debug.thread.any', path: '/debug/thread', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/thread" || p === "/debug/thread/trim") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {
      const p = url.pathname;

      const ow = url.searchParams.get("owner"), cands = [];
      if (ow) { const l = await env.RL.list({ prefix: "owner:" }); for (const k of l.keys) if (/\d/.test(k.name) && await env.RL.get(k.name) === ow) { const d = k.name.slice(6); cands.push(`+${d}`, `+1${d}`, `+86${d}`); } }
      // the bound number may be stored in several forms: take the thread with the latest activity
      let stub = null, latest = "";
      for (const x of [...new Set(cands)]) { const st = doStub(env.CONTACT, x); const t = (await st.threadState()).log.at(-1)?.at || ""; if (t && t > latest) { latest = t; stub = st; } }
      // a test contact by name (web-…)
      const tc = url.searchParams.get("contact");
      // a contact's conversation lives in "<contact>|enam" (11-01: the bare name is an empty object)
      if (tc) stub = doStub(env.CONTACT, tc.includes("|") ? tc : tc + "|enam");
      if (!stub) return json({ error: "no thread", tried: cands.length }, 404);
      if (p === "/debug/thread") return json(await stub.threadState(url.searchParams.get("full") === "1"));
      if (req.method === "POST") { const b = await req.json(); return json(await stub.trimThread(+b.keep_log, +b.keep_history_id)); }

    }
  },
  {
    id: 'debug.channel.any', path: '/debug/channel', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/channel") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get("channel:recent", "json") || []);
    }
  },
  {
    id: 'debug.testlog.any', path: '/debug/testlog', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/testlog") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get("test:log", "json") || []);
    }
  },
  {
    id: 'debug.recover.post', path: '/debug/recover', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/recover") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, FINDER, doStub, json }, authorization }) => {

      const b = await req.json();
      const c = String(b.contact || "web-recover");
      if (!c.startsWith("web-")) return json({ error: "web contacts only" }, 400);
      const stub = doStub(env.CONTACT, c);
      await stub.recover({ m: { contact: c, text: String(b.text || "") }, tries: +b.tries || 0, sent: b.partial ? [{ h: String(b.handle || FINDER), t: String(b.partial) }] : [] }, "debug");
      return json(await stub.outbox());

    }
  },
  {
    id: 'debug.outbox.any', path: '/debug/outbox', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/outbox") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json(await doStub(env.CONTACT, url.searchParams.get("contact") || "web-anon").outbox());
    }
  },
  {
    id: 'debug.imdrafts.any', path: '/debug/imdrafts', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/imdrafts") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json((await env.RL.list({ prefix: "imdraft:" })).keys.map((k) => k.name.slice(8)));
    }
  },
  {
    id: 'debug.convreset.post', path: '/debug/convreset', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/convreset") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json, resolveHandle }, authorization }) => {

      const b = await req.json().catch(() => ({})), h = resolveHandle(String(b.handle || "").replace(/^@/, "").toLowerCase());
      if (!/^[a-z][a-z0-9_-]{1,30}$/.test(h)) return json({ error: "handle" }, 400);
      const cs = [...new Set([await env.RL.get(`ownerc:${h}`), await env.RL.get(`agentc:${h}`), ...(Array.isArray(b.contacts) ? b.contacts : [])].map((c) => String(c || "").replace(/\|enam$/, "")).filter(Boolean))].slice(0, 20);
      for (const c of cs) await doStub(env.CONTACT, c + "|enam").reset(false);
      return json({ ok: true, handle: h, contacts: cs });

    }
  },
  {
    id: 'debug.reset.post', path: '/debug/reset', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/debug/reset") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json, ownerOf }, authorization }) => {

      const b = await req.json(), c = String(b.contact).replace(/\|enam$/, "");
      await doStub(env.CONTACT, c + "|enam").reset(!!b.setup);
      if (!b.setup) return json({ ok: true });
      await env.RL.delete(`imdraft:${c}`);
      await env.RL.delete(`obstart:${c}`);
      // a simulated person who submitted the review page is "joined"; {review: true} makes them new again
      if (b.review) await env.RL.delete(`review:${c.toLowerCase()}`);
      return json({ ok: true, owner: !!await ownerOf(env, c), reviewed: !!await env.RL.get(`review:${c.toLowerCase()}`) });

    }
  },
];
export function matchDebugHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
