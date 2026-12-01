import { resolveRoute } from './http-routing.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'admin.extract-items.post', path: '/admin/extract-items', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/extract-items") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, FLASH_MODEL, bioJSON, doStub, extractItems, extractionRevision, json, llmJSON }, authorization }) => {

      const b = await req.json().catch(() => ({})), hs = (Array.isArray(b.handles) ? b.handles : []).map(String).filter((h) => /^[a-z0-9-]{2,80}$/.test(h)).slice(0, 10);
      // Sonnet extracts (11-26 sample: 1 clear error in 54 risky items against Flash's 14 in 98; the user: "就用sonnet 这是关键。
      // 然后提取本身不能推断"); model "flash" stays only to compare
      const ask = b.model === "flash" ? (messages) => bioJSON(env, { model: FLASH_MODEL, max_tokens: 4000, messages }, { tag: "extract-items" }) : (messages) => llmJSON(env, messages, { max: 4000, tag: "extract-items" });
      return json({
        people: await Promise.all(hs.map(async (h) => {
          const t0 = Date.now();
          try {
            const sourceRevision = await extractionRevision(env.PEOPLE_DB, h);
            const stub = doStub(env.PERSON, h), prof = await stub.profile(), src = await stub.sourcesWhole();
            const r = await extractItems({ handle: h, name: prof?.name, affiliation: prof?.affiliation }, src, ask);
            return { handle: h, sourceRevision, name: prof?.name || "", model: b.model === "flash" ? "flash" : "sonnet", ...r, ms: Date.now() - t0 };
          } catch (e) { return { handle: h, error: String(e?.message || e).slice(0, 200), ms: Date.now() - t0 }; }
        }))
      });

    }
  },
  {
    id: 'admin.pulse.get', path: '/admin/pulse', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/pulse") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, IM_NODE, doStub, json }, authorization }) => {

      return json({ env: env.RELAY_ENV || "production", node: env.IM_NODE || IM_NODE, ...await doStub(env.CONTACT, "_pulse").pulseRead({ since: +url.searchParams.get("since") || 0, limit: Math.min(500, +url.searchParams.get("limit") || 200), before: +url.searchParams.get("before") || 0, only: String(url.searchParams.get("only") || "").split(",").filter((k) => /^[a-z]{2,8}$/.test(k)).slice(0, 15), ...url.searchParams.has("start") ? { start: +url.searchParams.get("start") || 0 } : {}, who: String(url.searchParams.get("who") || "") }) });
    }
  },
  {
    id: 'admin.staging-copy.post', path: '/admin/staging-copy', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/staging-copy" && env.STAGING) ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json, testFwd }, authorization }) => {

      const b = await req.json().catch(() => ({})), out = [];
      for (const h of (Array.isArray(b.handles) ? b.handles : []).slice(0, 20).map((x) => String(x).toLowerCase())) {
        try {
          const r = await testFwd(env, `/testenv/person/${h}`, JSON.stringify(await doStub(env.PERSON, h).dumpAll()), { "content-type": "application/json" });
          out.push({ handle: h, status: r.status, ...await r.json().catch(() => ({})) });
        } catch (e) { out.push({ handle: h, error: String(e?.message || e).slice(0, 200) }); }
      }
      return json({ out });

    }
  },
  // staging -> production for named people (12-01, the user: "把它 stage 的上下文复制到生产，包括设定什么的"): each person's agent
  // state comes from staging (testenv.person-dump) and replaces production's; dry (default) only reports what would come.
  // Production's own state is returned first as before, for keeping. KV-side settings are copied separately by the operator
  {
    id: 'admin.prod-copy.post', path: '/admin/prod-copy', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/prod-copy" && env.STAGING) ? {} : null; },
    handle: async ({ request: req, dependencies: { env, doStub, json, testFwd } }) => {
      if (env.RELAY_ENV === "staging") return json({ error: "production only" }, 403);
      const b = await req.json().catch(() => ({})), dry = b.dry !== false, out = [];
      for (const h of (Array.isArray(b.handles) ? b.handles : []).slice(0, 5).map((x) => String(x).toLowerCase())) {
        try {
          const r = await testFwd(env, `/testenv/person-dump/${h}`, "{}", { "content-type": "application/json" });
          if (!r.ok) { out.push({ handle: h, error: `staging ${r.status}` }); continue; }
          const d = await r.json();
          if (!d?.kv?.profile) { out.push({ handle: h, error: "no profile on staging" }); continue; }
          const agent = doStub(env.PERSON, h), before = await agent.dumpAll();
          const plan = { kv: Object.keys(d.kv).length, chunks: (d.chunks || []).length, figs: (d.figs || []).length, srctext: (d.srctext || []).length };
          if (dry) { out.push({ handle: h, dry: true, plan, before: { kv: Object.keys(before.kv || {}).length, chunks: (before.chunks || []).length } }); continue; }
          out.push({ handle: h, loaded: await agent.loadAll(d), before });
        } catch (e) { out.push({ handle: h, error: String(e?.message || e).slice(0, 200) }); }
      }
      return json({ dry, out });
    }
  },
  {
    id: 'admin.deck.post', path: '/admin/deck', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/deck") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      const b = await req.json();
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      const figs = (Array.isArray(b.figures) ? b.figures : []).filter((f) => f.id && f.data).slice(0, 8);
      const d = { handle: b.handle || "", question: String(b.question || "").slice(0, 600), model: b.model || "", accent: b.accent || "", cards: (b.cards || []).slice(0, 3).map((c) => ({ point: String(c.point || ""), html: String(c.html || "") })), figs: figs.map((f, i) => ({ id: String(f.id), n: i, caption: String(f.caption || "").slice(0, 300) })), at: (/* @__PURE__ */ new Date()).toISOString() };
      for (let i = 0; i < figs.length; i++) await env.RL.put(`deckfig:${id}:${i}`, Uint8Array.from(atob(figs[i].data), (c) => c.charCodeAt(0)), { expirationTtl: 90 * 86400 });
      await env.RL.put(`deck:${id}`, JSON.stringify(d), { expirationTtl: 90 * 86400 });
      return json({ id, url: `${env.INTERCONTEXT_NETWORK === "off" ? env.SELF_ORIGIN : "https://aie.and.bot"}/d/${id}` });

    }
  },
  {
    id: 'admin.deckimg.post', path: '/admin/deckimg/:token/:image', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const dip = p.match(/^\/admin\/deckimg\/([a-f0-9]{10,24})\/(c\d|og)(\.jpg)?$/);
      return (dip) ? { dip } : null;
    },
    handle: async ({ request: req, url, params: { dip }, dependencies: { env, ctx, json }, authorization }) => {

      await env.RL.put(`deckimg:${dip[1]}:${dip[2]}${dip[3] ? ":jpg" : ""}`, await req.arrayBuffer(), { expirationTtl: 90 * 86400 });
      if (dip[2] === "og") {
        const d = await env.RL.get(`deck:${dip[1]}`, "json");
        if (d) await env.RL.put(`deck:${dip[1]}`, JSON.stringify({ ...d, og: true }), { expirationTtl: 90 * 86400 });
      }
      return json({ ok: true, url: `${env.INTERCONTEXT_NETWORK === "off" ? env.SELF_ORIGIN : "https://aie.and.bot"}/d/${dip[1]}/${dip[2]}.png` });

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
    handle: async ({ request: req, url, params: { rr }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get(`render:${rr[1]}`, "json") || { pending: true });
    }
  },
  {
    id: 'admin.render-status.any', path: '/admin/render-status', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/render-status") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RENDER.status());
    }
  },
  {
    id: 'admin.render-ping.any', path: '/admin/render-ping', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/render-ping") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      try { return json(await env.RENDER.ping()); } catch (e) { return json({ error: String(e?.message || e).slice(0, 500) }, 500); }
    }
  },
  {
    id: 'admin.talks.post', path: '/admin/talks/:node', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const tsm = p.match(/^\/admin\/talks\/([a-z0-9-]{3,40})$/);
      return (tsm) ? { tsm } : null;
    },
    handle: async ({ request: req, url, params: { tsm }, dependencies: { env, ctx, EMBED_MODEL, TALK_ID, agendaEmbedText, embedDocs, json }, authorization }) => {
      const p = url.pathname;

      const b = await req.json().catch(() => ({})), node = tsm[1], talks = [];
      for (const t of Array.isArray(b.talks) ? b.talks : []) {
        if (!TALK_ID.test(String(t.id || "")) || !t.title || isNaN(Date.parse(t.start))) return json({ error: `bad talk ${t.id}` }, 400);
        const opts = (t.poll?.options || []).map(String).filter(Boolean).slice(0, 6);
        talks.push({
          id: t.id, title: String(t.title), speaker: t.speaker || "", start: t.start, end: t.end || null, room: t.room || "", track: t.track || "", summary: t.summary || "", push: t.push !== false,
          poll: t.poll?.q && opts.length >= 2 ? { q: String(t.poll.q), options: opts, by: t.poll.by || "" } : null,
          // the structured agenda's fields (10-31)
          ...t.code ? { code: String(t.code) } : {}, kind: t.kind || "talk", ...t.day ? { day: String(t.day) } : {}, ...t.room_id ? { room_id: String(t.room_id) } : {},
          ...t.title_en ? { title_en: String(t.title_en) } : {}, ...t.status ? { status: String(t.status) } : {}, ...t.series ? { series: String(t.series) } : {},
          speakers: (Array.isArray(t.speakers) ? t.speakers : []).map((p) => ({ handle: String(p.handle || ""), name: p.name || "", company: p.company || "", role: p.role || "speaker", links: (Array.isArray(p.links) ? p.links : []).filter((u) => /^https:\/\//.test(u)).slice(0, 4) })),
          ...t.abstract ? { abstract: { en: String(t.abstract.en || ""), cn: String(t.abstract.cn || "") } } : {}
        });
      }
      await env.RL.put(`talks:${node}`, JSON.stringify(talks));
      if (b.embed !== false) {
        const vs = await embedDocs(env, talks.map(agendaEmbedText));
        await env.RL.put(`talkvec:${node}`, JSON.stringify({ model: EMBED_MODEL, at: (/* @__PURE__ */ new Date()).toISOString(), items: talks.map((t, i) => ({ id: t.id, v: vs[i] })) }));
      }
      for (const t of talks) await env.RL.put(`talk:${t.id}`, JSON.stringify({ ...t, node }));
      if (Array.isArray(b.chats)) await env.RL.put(`talkchats:${node}`, JSON.stringify(b.chats.filter((c) => /^oc_[\w-]+$/.test(c))));
      const tn = await env.RL.get("talknodes", "json") || [];
      if (!tn.includes(node)) await env.RL.put("talknodes", JSON.stringify([...tn, node]));
      return json({ ok: true, talks: talks.length, embedded: b.embed !== false });

    }
  },
  {
    id: 'admin.agenda.get', path: '/admin/agenda/:node', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const agm = p.match(/^\/admin\/agenda\/([a-z0-9-]{3,40})$/);
      return (agm) ? { agm } : null;
    },
    handle: async ({ request: req, url, params: { agm }, dependencies: { env, ctx, agendaBlock }, authorization }) => {

      return new Response(await agendaBlock(env, agm[1], url.searchParams.get("q") || "", null) || "(no agenda)", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
  },
  {
    id: 'admin.talk.patch', path: '/admin/talk/:talk', methods: ["PATCH"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const tpm = p.match(/^\/admin\/talk\/([a-z0-9-]{3,60})$/);
      return (tpm) ? { tpm } : null;
    },
    handle: async ({ request: req, url, params: { tpm }, dependencies: { env, ctx, agendaEdit, json }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      if (!b.node || !b.set) return json({ error: "node and set required" }, 400);
      return json(await agendaEdit(env, b.node, tpm[1], b.set, "admin", b.text));

    }
  },
  {
    id: 'admin.talk.any', path: '/admin/talk/:talk/:action?', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const tkm = p.match(/^\/admin\/talk\/([a-z0-9-]{3,60})(\/push)?$/);
      return (tkm) ? { tkm } : null;
    },
    handle: async ({ request: req, url, params: { tkm }, dependencies: { env, ctx, doStub, json, talkGet, talkPush, talkRoom }, authorization }) => {

      const t = await talkGet(env, tkm[1]);
      if (!t) return json({ error: "not_found" }, 404);
      if (tkm[2] && req.method === "POST") return json(await talkPush(env, t, url.searchParams.get("again") === "1"));
      const room = talkRoom(env, t.id);
      return json({ talk: t, state: await room.talkState(), comments: await room.talkComments(), audience: (await doStub(env.CONTACT, `talkaud|${t.node}`).talkAudList()).length });

    }
  },
  {
    id: 'admin.talknotes.get', path: '/admin/talknotes/:talk?', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const tnm = p.match(/^\/admin\/talknotes(?:\/([a-z0-9-]{3,60}))?$/);
      return (tnm) ? { tnm } : null;
    },
    handle: async ({ request: req, url, params: { tnm }, dependencies: { env, ctx, AGENDA_SVC, PROGRAM, json, noteRoom }, authorization }) => {

      const talks = await env.RL.get(`talks:${PROGRAM.node}`, "json").catch(() => null) || [];
      if (tnm[1]) { const t = talks.find((x) => x.id === tnm[1]); return t ? json({ talk: { id: t.id, title: t.title, speakers: (t.speakers || []).map((x) => x.handle) }, ...await noteRoom(env, t.id).noteList() }) : json({ error: "no such talk" }, 404); }
      const rows = [];
      for (const t of talks.filter((x) => !AGENDA_SVC.has(x.kind))) { const l = await noteRoom(env, t.id).noteList(); if (l.notes.length) rows.push({ id: t.id, title: t.title, notes: l.notes.length, people: Object.keys(l.who).length }); }
      return json({ talks: rows });

    }
  },
];
export function matchAdminMediaHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
