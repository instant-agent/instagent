import { resolveRoute } from './http-routing.js';
import { SNAPSHOT_PAGES, snapshotShell } from './context-page.js';
import { NEURIP_LIVE_PAGE, NEURIP_NODE, neuripMail } from './neurip-live.js';
const exact = (path) => url => url.pathname === path ? {} : null;
// Livehouse is the event's own board (11-30): only its node's rows, and the rows from before the split
const node0 = (env, IM_NODE) => env.IM_NODE || IM_NODE;
export const opsRouteDefinitions = [
  {
    id: 'ops.wanted.page', path: '/ops/wanted', methods: ['GET'], auth: 'public-shell', match: url => url.pathname === '/ops/wanted' ? {} : null,
    handle: ({ dependencies: { WANTED_OPS_PAGE } }) => new Response(WANTED_OPS_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } })
  },
  {
    id: 'ops.pulse.page', path: '/ops/pulse', methods: ['GET'], auth: 'public-shell', match: url => ['/ops/pulse', '/livehouse'].includes(url.pathname) ? {} : null,
    handle: ({ dependencies: { PULSE_PAGE } }) => new Response(PULSE_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } })
  },
  {
    // neu.rip's own board (11-30), apart from Livehouse; its link has its own token (scope "neurips")
    id: 'ops.neurips.page', path: '/neurips-live', methods: ['GET'], auth: 'public-shell', match: url => ['/neurips-live', '/ops/neurips'].includes(url.pathname) ? {} : null,
    handle: () => new Response(NEURIP_LIVE_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } })
  },
  {
    id: 'ops.send.page', path: '/ops/send', methods: ['GET'], auth: 'public-shell', match: exact('/ops/send'),
    handle: ({ dependencies: { SEND_PAGE } }) => new Response(SEND_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } })
  },
  {
    id: 'ops.snapshot.page', path: '/ops/:page', methods: ['GET'], auth: 'public-shell', match: url => { const snp = url.pathname.match(/^\/ops\/([a-z]+)$/); return snp && SNAPSHOT_PAGES.includes(snp[1]) ? { snp } : null; },
    handle: ({ params: { snp } }) => new Response(snapshotShell(snp[1]), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } })
  },
  {
    id: 'ops.snapshot', path: '/ops/api/:page', methods: null, auth: 'ops-snapshot',
    match: url => { const name = url.pathname.startsWith('/ops/api/') && url.pathname.slice(9); return SNAPSHOT_PAGES.includes(name) ? { name } : null; },
    handle: async ({ request: req, params: { name }, dependencies: { env, json } }) => {
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      const page = await env.RL.get(`ops:${name}:page`);
      return page ? new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } }) : json({ error: "not_found" }, 404);
    }
  },
  {
    id: 'ops.links', path: '/ops/api/links', methods: null, auth: 'ops-view',
    match: exact('/ops/api/links'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, json, opsLinks, IM_NODE } = d;
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      return json(await opsLinks(env, env.IM_NODE || IM_NODE));
    }
  },
  {
    id: 'ops.wanted', path: '/ops/api/wanted', methods: null, auth: 'ops-wanted',
    match: exact('/ops/api/wanted'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, json, wantedOf, wantedMessages, wantedSeekers } = d;
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      const desc = await env.RL.get("wanted:desc", "json").catch(() => null) || {};
      const keys = (await env.RL.list({ prefix: "wanted:" })).keys.filter((x) => /^wanted:[A-Z0-9]{4,16}$/.test(x.name));
      const people = (await Promise.all(keys.map(async (k) => {
        const code = k.name.slice(7), w = await wantedOf(env, code);
        return w ? { code, name: w.rec.name || w.sp, zh: w.rec.zh ?? null, order: w.rec.order ?? 99, msg: wantedMessages(w.rec, await wantedSeekers(env, w.sp, w.node), desc, code) } : null;
      }))).filter(Boolean);
      return json({ people: people.sort((a, b) => a.order - b.order || b.msg.n - a.msg.n) });
    }
  },
  {
    id: 'ops.groups', path: '/ops/api/groups', methods: null, auth: 'ops-view',
    match: exact('/ops/api/groups'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, json, doStub, IM_NODE } = d;
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      return json({ node: env.IM_NODE || IM_NODE, groups: await doStub(env.CONTACT, "_match").matchGroups(env.IM_NODE || IM_NODE, Math.min(30, +url.searchParams.get("days") || 7), Math.min(2000, +url.searchParams.get("limit") || 80)), rooms: (await doStub(env.CONTACT, "_pulse").pulseRead({ node: node0(env, IM_NODE), limit: 100, only: ["room"] })).rows });
    }
  },
  {
    id: 'ops.pulse', path: '/ops/api/pulse', methods: null, auth: 'ops-view',
    match: exact('/ops/api/pulse'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, json, doStub, IM_NODE, withTimeout, PULSE_START } = d;
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      // the event's members as they are now (bots built and listed, by role and status), beside what the feed counted
      const node = env.IM_NODE || IM_NODE, mem = await env.RL.get(`node:${node}:members`, "json").catch(() => null) || [], tally = (f) => mem.reduce((o, m) => (o[m[f] || "?"] = (o[m[f] || "?"] || 0) + 1, o), {});
      // the model's tokens and cost since the board's start, from bio-proxy's log (usage_log)
      const usage = env.BIO_LLM?.usage ? await withTimeout(env.BIO_LLM.usage(PULSE_START), 5e3, "usage").catch((e) => ({ error: String(e?.message || e).slice(0, 80) })) : null;
      return json({ env: env.RELAY_ENV || "production", node, usage, members: { total: mem.length, role: tally("role"), status: tally("status") }, ...await doStub(env.CONTACT, "_pulse").pulseRead({ node, costFrom: usage && !usage.error ? usage.from || 0 : 0, since: +url.searchParams.get("since") || 0, limit: Math.min(500, +url.searchParams.get("limit") || 200), offset: Math.max(0, +url.searchParams.get("offset") || 0), before: +url.searchParams.get("before") || 0, only: String(url.searchParams.get("only") || "").split(",").filter((k) => /^[a-z]{2,8}$/.test(k)).slice(0, 15), q: String(url.searchParams.get("q") || "").slice(0, 100), who: String(url.searchParams.get("who") || "") }) });
    }
  },
  {
    id: 'ops.neurips', path: '/ops/api/neurips', methods: null, auth: 'ops-neurips',
    match: exact('/ops/api/neurips'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, json, doStub, withTimeout } = d;
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      const q = url.searchParams, from = Math.max(1, +q.get("from") || 0), st = doStub(env.CONTACT, "_pulse");
      if (q.get("log")) return json(await st.pulseRead({ lite: true, node: NEURIP_NODE, start: from, limit: Math.min(300, +q.get("limit") || 50), offset: Math.max(0, +q.get("offset") || 0), before: +q.get("before") || 0, only: String(q.get("only") || "").split(",").filter((k) => /^[a-z]{2,8}$/.test(k)).slice(0, 15), q: String(q.get("q") || "").slice(0, 100), who: String(q.get("who") || "") }));
      const usage = env.BIO_LLM?.usage ? await withTimeout(env.BIO_LLM.usage(from), 5e3, "usage").catch(() => null) : null;
      return json({ env: env.RELAY_ENV || "production", usage, ...await st.pulseBoard({ node: NEURIP_NODE, from }) });
    }
  },
  {
    id: 'ops.neurips.mail', path: '/ops/api/neurips-mail', methods: null, auth: 'ops-neurips',
    match: exact('/ops/api/neurips-mail'),
    handle: async ({ request: req, dependencies: { env, json } }) => req.method !== 'GET' ? json({ error: 'not found' }, 404) : json(await neuripMail(env).catch((e) => ({ error: String(e?.message || e).slice(0, 120) })))
  },
  {
    id: 'ops.broadcast', path: '/ops/api/broadcast', methods: null, auth: 'ops-send',
    match: exact('/ops/api/broadcast'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, ctx, json, dispatch } = d;
      if (req.method !== 'POST') return json({ error: 'not found' }, 404);
      return dispatch(new Request(new URL("/admin/broadcast", url), { method: "POST", headers: { "x-relay-key": env.OPS_KEY, "content-type": "application/json" }, body: await req.text() }), env, ctx);
    }
  },
  {
    id: 'ops.broadcasts', path: '/ops/api/broadcasts', methods: null, auth: 'ops-send',
    match: exact('/ops/api/broadcasts'),
    handle: async ({ request: req, url, dependencies: d }) => {
      const { env, json, IM_NODE, bcastText } = d;
      if (req.method !== 'GET') return json({ error: 'not found' }, 404);
      const ids = await env.RL.get("bcast:recent", "json") || [], recs = await Promise.all(ids.map((id) => env.RL.get(`bcast:${id}`, "json").catch(() => null)));
      return json({ env: env.RELAY_ENV || "production", node: env.IM_NODE || IM_NODE, sends: recs.filter(Boolean).map((r) => ({ id: r.id, at: r.at, text: bcastText(r.text, true) || bcastText(r.text, false), sent: Object.keys(r.sent || {}).length, waiting: (r.todo || []).length, failed: Object.keys(r.failed || {}).length, stopped: r.stopped || null })) });
    }
  },
  {
    id: 'ops.not-found', path: '/ops/api/*', methods: null, auth: 'ops-send',
    match: url => url.pathname.startsWith('/ops/api/') ? {} : null,
    handle: ({ dependencies: { json } }) => json({ error: 'not found' }, 404)
  },
];
export function matchOpsRoute(request, url) { return resolveRoute(opsRouteDefinitions, request, url); }
export const opsRouteGuards = Object.fromEntries(['view', 'send', 'wanted', 'snapshot', 'neurips'].map(scope => ['ops-' + scope,
async ({ request, params, dependencies: d }) => await d.opsOk(request, d.env, scope === 'snapshot' ? params.name : scope) ? null : d.json({ error: 'unauthorized' }, 401),
]));
export const opsAdminRouteDefinitions = [
  {
    id: 'ops.snapshot.write', path: '/admin/ops-page/:page', methods: ['PUT'], auth: 'admin',
    match: url => { const opg = url.pathname === '/admin/ops-context' ? 'context' : url.pathname.match(/^\/admin\/ops-page\/([a-z]+)$/)?.[1]; return SNAPSHOT_PAGES.includes(opg) ? { opg } : null; },
    handle: async ({ request: req, params: { opg }, dependencies: { env, json } }) => {
      const page = await req.text();
      if (!page || page.length > 20e6) return json({ error: "bad_size" }, 400);
      await env.RL.put(`ops:${opg}:page`, page);
      return json({ ok: true, bytes: page.length });
    }
  },
];
export function matchOpsAdminRoute(request, url) { return resolveRoute(opsAdminRouteDefinitions, request, url); }
opsRouteGuards['public-shell'] = () => null;
