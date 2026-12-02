import { resolveRoute } from '../http-routing.js';
// Preserve legacy method acceptance: null means the handler owns the method.
export const networkAdminRouteDefinitions = [
  {
    id: 'network.node', path: '/admin/node/:node', methods: null, auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/node\/([a-z0-9-]{3,40})$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, NODE_DEFAULT, nodeState } }) => {
      const id = m[1];
      if (req.method === "PUT") {
        await env.RL.put(`node:${id}`, JSON.stringify({ ...await req.json(), id }));
        const ids = await env.RL.get("nodes", "json") || [NODE_DEFAULT];
        if (!ids.includes(id)) await env.RL.put("nodes", JSON.stringify([...ids, id]));
      }
      const ns = await nodeState(env, true);
      return json({ desc: ns.desc[id] || null, members: ns.members[id] ? [...ns.members[id].values()] : "everyone in the directory", layers: ns.layers[id] || {}, nodes: ns.ids });
    }
  },
  {
    id: 'network.archive.write', path: '/admin/archive/:node', methods: ["PUT"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/archive\/([a-z0-9-]{3,40})$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, doStub, invalidateNodeState } }) => {
      const id = m[1], b = await req.json(), h = `archive-${id}`, ev = b.event || {};
      const ppl = (t) => (t.speakers || []).map((x) => `${x.name}${x.affiliation ? ` (${x.affiliation})` : ""}`).join("; ");
      const files = [
        { id: "C1", title: `${ev.name || id}: event information`, people: "the organisers", url: ev.url || "", kind: "event", text: [ev.name, ev.dates && `${ev.dates.from} to ${ev.dates.to}`, ev.venue, ev.about, ev.tracks?.length && `Tracks: ${ev.tracks.join(", ")}`, `Talks in this archive: ${(b.talks || []).map((t) => `${t.title} (${ppl(t)})`).join("; ")}`].filter(Boolean).join("\n") },
        ...(b.talks || []).map((t, i) => ({ id: `C${i + 2}`, title: t.title, people: ppl(t), url: t.url || t.video || "", kind: t.kind || "talk", text: [t.title, `Speakers: ${ppl(t)}`, [t.date, t.track, t.kind].filter(Boolean).join(" · "), t.url && `Talk page: ${t.url}`, t.video && `Video: ${t.video}`, t.abstract && `Abstract: ${t.abstract}`, t.transcript && `Transcript (machine-made):\n${t.transcript}`].filter(Boolean).join("\n") }))
      ];
      const r = await doStub(env.PERSON, h).archiveFiles({ handle: h, name: `${ev.name || id} archive`, affiliation: "public archive", kind: "archive", event: id }, files);
      const cur = await env.RL.get(`node:${id}`, "json") || { id, name: ev.name || id };
      await env.RL.put(`node:${id}`, JSON.stringify({ ...cur, ...ev.name ? { name: ev.name } : {}, ...ev.dates ? { dates: ev.dates } : {}, ...ev.venue ? { venue: ev.venue } : {}, ...ev.url ? { url: ev.url } : {}, ...ev.tracks ? { tracks: ev.tracks } : {}, ...ev.about ? { about: ev.about } : {}, archive: { ...cur.archive || {}, handle: h, open: b.open || cur.archive?.open || "*", talks: (b.talks || []).length } }));
      invalidateNodeState();
      return json({ node: id, archive: h, talks: (b.talks || []).length, ...r });
    }
  },
  {
    id: 'network.archive.speakers', path: '/admin/archive/:node/speakers', methods: ["POST"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/archive\/([a-z0-9-]{3,40})\/speakers$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, invalidateNodeState } }) => {
      const cur = await env.RL.get(`node:${m[1]}`, "json") || {};
      const sp = (await req.json()).speakers || [];
      await env.RL.put(`node:${m[1]}`, JSON.stringify({ ...cur, archive: { ...cur.archive || {}, speakers: sp } }));
      invalidateNodeState();
      return json({ node: m[1], speakers: sp.length });
    }
  },
  {
    id: 'network.match.run', path: '/admin/match/run', methods: ["POST"], auth: 'admin',
    match: url => url.pathname === '/admin/match/run' ? {} : null,
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, doStub } }) => {
      const node = url.searchParams.get("node") || "aie-shanghai-2026", list = (k) => (url.searchParams.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean), only = list("only");
      return json(await doStub(env.CONTACT, "_match").matchStart({ node, dry: url.searchParams.get("dry") === "1", force: url.searchParams.get("force") === "1", only, for: list("for"), floor: +url.searchParams.get("floor") || null, batch: +url.searchParams.get("batch") || null, recheck: url.searchParams.get("recheck") === "1" }), 202);
    }
  },
  {
    id: 'network.match.read', path: '/admin/match/run/:run', methods: null, auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/match\/run\/([a-z0-9]{4,20})$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, doStub } }) => {
      return json(await doStub(env.CONTACT, "_match").matchGet(m[1]) || { error: "not_found" });
    }
  },
  {
    id: 'network.match.last', path: '/admin/match/last', methods: null, auth: 'admin',
    match: url => url.pathname === '/admin/match/last' ? {} : null,
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, doStub } }) => {
      return json(await doStub(env.CONTACT, "_match").matchGet(null, url.searchParams.get("node") || "aie-shanghai-2026") || await env.RL.get(`match:last:${url.searchParams.get("node") || "aie-shanghai-2026"}`, "json") || {});
    }
  },
  {
    id: 'network.node.members', path: '/admin/node/:node/members', methods: ["POST"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/node\/([a-z0-9-]{3,40})\/members$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, nodeMembersEdit } }) => {
      const b = await req.json();
      return json({ node: m[1], members: (await nodeMembersEdit(env, m[1], b.add || [], b.remove || [])).length });
    }
  },
  {
    id: 'network.node.layers', path: '/admin/node/:node/layers', methods: ["PUT"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/node\/([a-z0-9-]{3,40})\/layers$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, doStub } }) => {
      return json({ node: m[1], layers: await doStub(env.PERSON, "_registry").registryEdit("layers", { id: m[1], layers: await req.json() }) });
    }
  },
  {
    id: 'network.policy', path: '/admin/policy/:handle', methods: null, auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/policy\/([\w-]+)$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json, invalidateNodeState, POLICY_DEFAULT } }) => {
      const h = m[1].toLowerCase(), all = await env.RL.get("policies", "json") || {};
      if (req.method === "PUT") { const b = await req.json(); if (b === null) delete all[h]; else all[h] = b; await env.RL.put("policies", JSON.stringify(all)); invalidateNodeState(); }
      return json({ handle: h, policy: all[h] || null, default: POLICY_DEFAULT });
    }
  },
  {
    id: 'network.code', path: '/admin/code/:code', methods: ["PUT"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/code\/([A-Za-z0-9-]{4,16})$/); return m && { m }; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json } }) => {
      const b = await req.json();
      await env.RL.put(`code:${m[1].toUpperCase()}`, JSON.stringify(b));
      return json({ code: m[1].toUpperCase(), ...b });
    }
  },
];
export function matchNetworkAdminRoute(request, url) { return resolveRoute(networkAdminRouteDefinitions, request, url); }
