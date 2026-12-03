import { resolveRoute } from './http-routing.js';
import { foldBot } from './network/fold.js';
import { profileOrNull, requireProfile } from './context/profile-read.js';
import { MAX_IDENTITY_CONTACT_LENGTH } from './identity-store.mjs';
import { failureStep, logEvent } from './observability.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'admin.owner.attach', path: '/admin/owner/attach', methods: ['POST'], auth: 'admin',
    match: (url) => url.pathname === '/admin/owner/attach' ? {} : null,
    handle: async ({ request, dependencies: { env, registry, json } }) => {
      if (env.INTERCONTEXT_NETWORK !== 'off') return json({ error: 'not_found' }, 404);
      if (!env.IDENTITY) return json({ error: 'identity_unavailable' }, 503);
      const { contact, handle, draftId } = await request.json();
      const result = await registry(env).call('attachPersonalBuild', { contact, handle, draftId });
      return result.ok ? json({ ok: true, handle: result.principal.handle }) : json({ error: result.error }, 409);
    },
  },
  {
    id: 'admin.agent.exists', path: '/admin/agent/:handle/exists', methods: ['GET'], auth: 'admin',
    match: (url) => {
      const m = url.pathname.match(/^\/admin\/agent\/([\w-]+)\/exists$/);
      return m && { handle: m[1].toLowerCase() };
    },
    handle: async ({ params: { handle }, dependencies: { env, json, doStub, registry, renameDeps, RESERVED } }) => {
      try {
        if (RESERVED.has(handle)) return json({ exists: true });
        const names = await renameDeps(env).current();
        if (names.byShown[handle] || names.shown[handle]) return json({ exists: true });
        if (env.IDENTITY) {
          const status = await registry(env).call("handleStatus", { handle });
          if (!status.ok) return json({ error: "identity_unavailable" }, 503);
          if (status.retired) return json({ exists: true });
        }
        return json({ exists: await doStub(env.PERSON, handle).hasProfile() });
      } catch {
        return json({ error: "handle_check_unavailable" }, 503);
      }
    }
  },
  // a person's scene written by the model from their own public pages (context/scene-spec.js, 11-30): {dry: true} only shows
  // it (the eval before anything is on), {dry: false} keeps it as their look unless one was put by hand ({force: true} replaces);
  // 12-01: from their people-index items when they have enough (scene-spec.js), the pick told {use} so it spreads the templates
  {
    id: 'admin.scenespec.post', path: '/admin/scene-spec/:handle', methods: ["POST"], auth: 'admin',
    match: (url) => { const m = url.pathname.match(/^\/admin\/scene-spec\/([a-z0-9-]{2,60})$/); return m ? { sh: m[1] } : null; },
    handle: async ({ request: req, params: { sh }, dependencies: { env, doStub, json } }) => {
      const b = await req.json().catch(() => ({}));
      const st = doStub(env.PERSON, sh);
      const unavailable = await requireProfile(st, json);
      if (unavailable) return unavailable;
      // use: {template: n} scenes each template has so far (the batch keeps it), so the pick spreads them
      const opts = { use: b.use && typeof b.use === "object" && !Array.isArray(b.use) ? b.use : {} };
      return json(b.dry === false ? await st.sceneSpecWrite(b.force === true, opts) : await st.sceneSpecDraft(opts));
    }
  },
  {
    id: 'admin.wecom.any', path: '/admin/wecom/:action', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const wc = p.match(/^\/admin\/wecom\/(start|stop|status)$/);
      return (wc) ? { wc } : null;
    },
    handle: async ({ request: req, url, params: { wc }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const link = doStub(env.CONTACT, "_wecom_link");
      return json(wc[1] === "start" ? await link.wecomStart() : wc[1] === "stop" ? await link.wecomStop() : await link.wecomStatus());

    }
  },
  {
    id: 'admin.conncard.post', path: '/admin/conncard', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/conncard") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, connCardSend, json }, authorization }) => {

      const b = await req.json().catch(() => ({})); if (!b.a?.pk || !b.b?.pk) return json({ error: "a.pk and b.pk" }, 400); return json(await connCardSend(env, b.a, b.b, { dry: b.dry !== false }));
    }
  },
  {
    id: 'admin.wanted.put', path: '/admin/wanted/:code', methods: ["PUT"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const wam = p.match(/^\/admin\/wanted\/([A-Za-z0-9]{4,16})$/);
      return (wam) ? { wam } : null;
    },
    handle: async ({ request: req, url, params: { wam }, dependencies: { env, ctx, json }, authorization }) => {

      const b = await req.json().catch(() => ({})); await env.RL.put(`wanted:${wam[1].toUpperCase()}`, JSON.stringify(b)); return json({ code: wam[1].toUpperCase(), ...b });
    }
  },
  {
    id: 'admin.pairs.post', path: '/admin/pairs', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/pairs") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, connPair, doStub, json }, authorization }) => {

      const b = await req.json().catch(() => ({})), ps = (Array.isArray(b.pairs) ? b.pairs : []).slice(0, 2000).filter((x) => Array.isArray(x) && x[0] && x[1]).map((x) => [String(x[0]).toLowerCase(), String(x[1]).toLowerCase()]);
      const out = [], q = [...ps];
      await Promise.all(Array.from({ length: 16 }, async () => { while (q.length) { const [a, z] = q.shift(); const c = await doStub(env.CONTACT, `conn|${connPair(a, z)}`).connGet().catch(() => null); out.push({ a, b: z, state: c?.state || "none", ...c?.mutual ? { mutual: true } : {}, ...c?.opened ? { at: c.opened } : {}, ...c?.state === "knock" ? { from: c.from, expires: c.expires } : {} }); } }));
      const tally = out.reduce((m, x) => (m[x.state] = (m[x.state] || 0) + 1, m), {});
      return json({ n: out.length, tally, open: out.filter((x) => x.state === "open").length, mutual: out.filter((x) => x.state === "open" && x.mutual).length, pairs: out });

    }
  },
  {
    id: 'admin.knock.post', path: '/admin/knock', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/knock") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, connContactOf, connThread, json }, authorization }) => {

      const b = await req.json().catch(() => ({})), from = String(b.from || "").toLowerCase(), to = String(b.to || "").toLowerCase();
      // or from a chat without a bot (11-06, the user: someone on WeChat asked for 周游 before his bot existed, "给这个用户推一条，
      // 就是找到周游了，已经帮他发了请求过去"): b.contact, their words as the note
      const byContact = !from && /^web-[a-z0-9]{6,20}$/.test(String(b.contact || ""));
      if ((!byContact && !/^[a-z][a-z0-9-]{1,40}$/.test(from)) || !/^[a-z][a-z0-9-]{1,40}$/.test(to)) return json({ error: "from (or contact) and to handles" }, 400);
      const c = byContact ? String(b.contact) : await connContactOf(env, from).catch(() => null);
      if (!c) return json({ error: "no chat for " + from }, 404);
      return json({ from, to, contact: c.replace(/^(.{6}).*(.{3})$/, "$1…$2"), said: await connThread(env, c).connKnockAdmin(c, from || null, to, String(b.note || "").slice(0, 600), b.zh !== false) });

    }
  },
  {
    id: 'admin.wanted-desc.put', path: '/admin/wanted-desc', methods: ["PUT"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/wanted-desc") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      const b = await req.json().catch(() => ({})); await env.RL.put("wanted:desc", JSON.stringify(b)); return json({ ok: true, n: Object.keys(b).length });
    }
  },
  {
    id: 'admin.wanted.get', path: '/admin/wanted', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/wanted") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, wantedOf, wantedSeekers }, authorization }) => {

      const out = [];
      for (const k of (await env.RL.list({ prefix: "wanted:" })).keys.filter((x) => /^wanted:[A-Z0-9]{4,16}$/.test(x.name))) {
        const code = k.name.slice(7), w = await wantedOf(env, code);
        out.push(w ? { code, handle: w.sp, ...w.rec, seekers: (await wantedSeekers(env, w.sp, w.node)).map(({ av, ...x }) => x) } : { code, error: "no code" });
      }
      return json(out);

    }
  },
  {
    id: 'admin.voucher.post', path: '/admin/voucher', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/voucher") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const r = await doStub(env.CONTACT, "_voucher").vSetup();
      let key = await env.RL.get("voucher:staff");
      if (!key) { key = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join(""); await env.RL.put("voucher:staff", key); }
      return json({ ...r, staff: `https://aie.and.bot/d/v/${key}` });

    }
  },
  {
    id: 'admin.voucher.pin.post', path: '/admin/voucher/pin', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/voucher/pin") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      const pin = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000); await env.RL.put("voucher:pin", pin); return json({ pin, url: "https://aie.and.bot/code" });
    }
  },
  {
    id: 'admin.voucher.test.post', path: '/admin/voucher/test', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/voucher/test") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json(await doStub(env.CONTACT, "_voucher").vTest());
    }
  },
  {
    id: 'admin.voucher.get', path: '/admin/voucher', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/voucher") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json(await doStub(env.CONTACT, "_voucher").vStats(true));
    }
  },
  {
    id: 'admin.conn.withdraw.post', path: '/admin/conn/withdraw', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/conn/withdraw") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, connPair, doStub, json }, authorization }) => {

      const b = await req.json().catch(() => ({})), out = [], dropOut = new Map();
      for (const x of (Array.isArray(b.pairs) ? b.pairs : []).slice(0, 100)) {
        const from = String(x?.from || ""), to = String(x?.to || "");
        if (!from || !to) { out.push({ from, to, error: "from and to" }); continue; }
        const pair = doStub(env.CONTACT, `conn|${connPair(from, to)}`), before = (await pair.connGet().catch(() => null))?.state || null;
        // wipe (test environment only, 11-23, testing: a rerun must start clean; a withdrawn pair still answered "Already
        // sent"): the pair is removed, and the request from the sender's list of sent ones
        if (b.wipe === true && env.RELAY_ENV === "staging") {
          await pair.connWipe().catch(() => null);
          // and from both people's connection logs (Mutual and Message), or the wiped pair stays on their lists
          await Promise.all([from, to].map((pk) => doStub(env.CONTACT, `cev|${pk}`).cevDrop(connPair(from, to)).catch(() => false)));
          await env.RL.delete(`connwait:${to}:${from}`).catch(() => { });
          dropOut.set(from, [...dropOut.get(from) || [], to]);
          out.push({ from, to, before, after: null, wiped: true });
          continue;
        }
        const r = before === "knock" ? await pair.connSet(from, "withdraw").catch((e) => ({ error: String(e?.message || e) })) : null;
        await env.RL.delete(`connwait:${to}:${from}`).catch(() => { });
        out.push({ from, to, before, after: r?.c?.state || before, ...r?.error ? { error: r.error } : {} });
      }
      // each sender's sent list read and written once (11-23: read per pair, KV's cached copy came back each time and
      // the last write put back what the earlier ones had removed)
      for (const [from, tos] of dropOut) {
        const ok = `connout:${from}`, ol = await env.RL.get(ok, "json").catch(() => null);
        if (Array.isArray(ol)) await env.RL.put(ok, JSON.stringify(ol.filter((x) => !tos.includes(x?.to))), { expirationTtl: 2 * 86400 });
      }
      return json({ pairs: out });

    }
  },
  {
    id: 'admin.conncard.get', path: '/admin/conncard', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/conncard") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get("conncard:last", "json") || {});
    }
  },
  {
    id: 'admin.accent.post', path: '/admin/accent/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const acm = p.match(/^\/admin\/accent\/([\w-]+)$/);
      return (acm) ? { acm } : null;
    },
    handle: async ({ request: req, url, params: { acm }, dependencies: { env, ctx, json, makeAccent }, authorization }) => {

      return json(await makeAccent(env, acm[1].toLowerCase(), String((await req.json().catch(() => ({}))).accent || "")));
    }
  },
  {
    id: 'admin.pfig.post', path: '/admin/pfig/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pfm = p.match(/^\/admin\/pfig\/([\w-]+)$/);
      return (pfm) ? { pfm } : null;
    },
    handle: async ({ request: req, url, params: { pfm }, dependencies: { env, ctx, json, makePersonFig }, authorization }) => {

      return json(await makePersonFig(env, pfm[1].toLowerCase()));
    }
  },
  {
    id: 'admin.ask.post', path: '/admin/ask/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const aq = p.match(/^\/admin\/ask\/([\w-]+)$/);
      return (aq) ? { aq } : null;
    },
    handle: async ({ request: req, url, params: { aq }, dependencies: { env, ctx, askPerson, json, personModel }, authorization }) => {

      const b = await req.json(), t0 = Date.now();
      const r = await askPerson(env, aq[1].toLowerCase(), String(b.question || ""), b.history || [], void 0, null, { model: b.model, hostedOnly: !!b.hosted }, { via: "admin" });
      return json({ handle: aq[1], model: b.model || personModel(env), ms: Date.now() - t0, answered_by: r.answered_by, lookup: r.lookup || null, answer: r.answer });

    }
  },
  {
    id: 'admin.avatar.post', path: '/admin/avatar/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const av = p.match(/^\/admin\/avatar\/([\w-]+)$/);
      return (av) ? { av } : null;
    },
    handle: async ({ request: req, url, params: { av }, dependencies: { env, doStub, json }, authorization }) => {

      const buf = await req.arrayBuffer();
      if (buf.byteLength < 500 || buf.byteLength > 2e5) return json({ error: "expect a small JPEG" }, 400);
      return json(await doStub(env.PERSON, av[1]).setFace(av[1], {
        kind: "avatar", bytes: buf, ifAbsent: req.headers.get("x-if-absent") === "1", crawlHash: req.headers.get("x-crawl-sha256"),
      }));

    }
  },
  {
    id: 'admin.photos.any', path: '/admin/photos', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/photos") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      const l = await env.RL.list({ prefix: "photo:meta:" });
      return json(l.keys.map((k) => k.name.slice(11)));

    }
  },
  {
    id: 'admin.stash-token.post', path: '/admin/stash-token', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/stash-token") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      const t = crypto.randomUUID().replace(/-/g, "");
      await env.RL.put(`stashtok:${t}`, "1", { expirationTtl: 3600 });
      return json({ token: t, ttl: 3600 });

    }
  },
  {
    id: 'admin.stash.any', path: '/admin/stash/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const st = p.match(/^\/admin\/stash\/([\w.-]+)$/); return (st) ? { st } : null; },
    handle: async ({ request: req, url, params: { st }, dependencies: { env, ctx }, authorization }) => {

      const cors = { "Access-Control-Allow-Origin": "*" };
      if (req.method === "POST") {
        await env.RL.put(`stash:${st[1]}`, await req.text(), { expirationTtl: 86400 });
        return new Response("ok", { headers: cors });
      }
      return new Response(await env.RL.get(`stash:${st[1]}`) ?? "", { headers: { "content-type": "application/json", ...cors } });

    }
  },
  {
    id: 'admin.home', path: '/', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, CHAT_PAGE }, authorization }) => {

      return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
  },
  {
    id: 'registry.any', path: '/registry', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/registry") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get("dir", "json") || []);
    }
  },
  {
    id: 'find.post', path: '/find', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/find") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, find, json }, authorization }) => {

      const b = await req.json(); const t0 = Date.now(); const r = await find(env, { query: String(b.query || ""), flags: { expand: typeof b.expand === "boolean" ? b.expand : void 0 } }); return json({ ...r, ms: Date.now() - t0 });
    }
  },
  {
    id: 'admin.grant.get', path: '/admin/grant/:handle', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pg = p.match(/^\/admin\/grant\/([\w-]+)$/);
      return (pg) ? { pg } : null;
    },
    handle: async ({ request: req, url, params: { pg }, dependencies: { env, ctx, json }, authorization }) => {

      return json(await env.RL.get(`grant:${pg[1].toLowerCase()}`, "json"));
    }
  },
  {
    id: 'admin.grant.put', path: '/admin/grant/:handle', methods: ["PUT"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pg = p.match(/^\/admin\/grant\/([\w-]+)$/);
      return (pg) ? { pg } : null;
    },
    handle: async ({ request: req, url, params: { pg }, dependencies: { env, ctx, json }, authorization }) => {

      const b = await req.json().catch(() => undefined), h = pg[1].toLowerCase();
      if (b === null) { await env.RL.delete(`grant:${h}`); return json({ handle: h, grant: null }); }
      if (!["open", "standard", "quiet"].includes(b?.preset)) return json({ error: "preset: open | standard | quiet" }, 400);
      const cur = await env.RL.get(`grant:${h}`, "json") || {};
      await env.RL.put(`grant:${h}`, JSON.stringify({ ...cur, preset: b.preset }));
      return json({ handle: h, grant: { ...cur, preset: b.preset } });

    }
  },
  {
    id: 'admin.jev.post', path: '/admin/jev', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/jev") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, withTimeout }, authorization }) => {

      const b = await req.json().catch(() => null);
      if (!b || typeof b.state !== "string" || !b.questions || typeof b.questions !== "object" || Object.keys(b.questions).length > 80) return json({ error: "state (text) and questions (at most 80) needed" }, 400);
      const r = await withTimeout(env.BIO_LLM.decide({ model: "typesafe/jev-1.13", state: b.state.slice(0, 12e4), questions: b.questions }), 3e4, "jev admin").catch((e) => ({ ok: false, status: 504, error: String(e?.message || e) }));
      return json(r, r?.ok ? 200 : 502);

    }
  },
  {
    id: 'admin.forget.post', path: '/admin/forget', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/forget") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, forgetContact, json, registry }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      if (b.find) {
        const word = String(b.find.text || "").trim(), since = Date.now() - Math.min(Number(b.find.hours) || 2, 48) * 36e5;
        if (!word) return json({ error: "no_text" }, 400);
        const found = [];
        for (const prefix of ["loop:imessage:", "loop:whatsapp:", "feishu:ou_", "dingtalk:", "wxkf:"]) {
          let cursor;
          do {
            const pg = await env.RL.list({ prefix, cursor });
            for (const k of pg.keys) {
              const c = await env.RL.get(k.name);
              if (!/^web-[a-z0-9-]{6,24}$/.test(c || "")) continue;
              const last = await doStub(env.CONTACT, c + "|enam").lastSaid().catch(() => null);
              if (last && last.at >= since && last.text.trim() === word) found.push({ key: k.name, contact: c, who: k.name.replace(/^(loop:[a-z]+|feishu|dingtalk|wxkf):/, ""), at: new Date(last.at).toISOString() });
            }
            cursor = pg.list_complete ? null : pg.cursor;
          } while (cursor);
        }
        return json({ found });
      }
      // POST {handle, dry?}: by the person (11-04, the user: "不能从我用户的维度去掉数据么"): every chat account bound to
      // their bot in the identity store, plus the numbers whose owner binding names it; dry lists them, else each is
      // forgotten as below. The bot itself and its material stay, preset
      if (b.handle) {
        const h = String(b.handle).toLowerCase();
        if (!/^[a-z][a-z0-9-]{2,29}$/.test(h)) return json({ error: "bad_handle" }, 400);
        const r = env.IDENTITY ? await registry(env).call("bindingsOf", { handle: h }).catch((e) => ({ error: String(e?.message || e) })) : { bindings: [] };
        const mine = new Map((r.bindings || []).filter((x) => /^web-[a-z0-9-]{6,24}$/.test(x.contact)).map((x) => [x.contact, { contact: x.contact, provider: x.provider }]));
        for (const prefix of ["loop:imessage:", "loop:whatsapp:"]) {
          let cursor;
          do {
            const pg = await env.RL.list({ prefix, cursor });
            for (const k of pg.keys) {
              const who = k.name.slice(prefix.length), n = who.replace(/\D/g, "");
              const own = await env.RL.get(`owner:${n.slice(-11)}`) || await env.RL.get(`owner:${n.slice(-10)}`);
              const c = own === h ? await env.RL.get(k.name) : null;
              if (/^web-[a-z0-9-]{6,24}$/.test(c || "")) mine.set(c, { contact: c, provider: prefix.slice(5, -1), who });
            }
            cursor = pg.list_complete ? null : pg.cursor;
          } while (cursor);
        }
        const all = [...mine.values()];
        if (b.dry) return json({ handle: h, contacts: all.map((x) => ({ contact: x.contact, provider: x.provider })), error: r.error || null });
        b.contacts = all;
      }
      const list = Array.isArray(b.contacts) ? b.contacts.slice(0, 20) : [];
      const done = [];
      for (const x of list) {
        const c = String(x?.contact || "");
        if (!/^web-[a-z0-9-]{6,24}$/.test(c)) { done.push({ contact: c, error: "bad_contact" }); continue; }
        done.push(await forgetContact(env, c, String(x.id || ""), String(x.who || "")).catch((e) => ({ contact: c, error: String(e?.message || e).slice(0, 200) })));
      }
      return json({ done });

    }
  },
  {
    id: 'admin.reach.any', path: '/admin/reach', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/reach") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json, legacyOwner, registry }, authorization }) => {

      const c = String(url.searchParams.get("contact") || ""), h = String(url.searchParams.get("h") || "").toLowerCase();
      const r = await doStub(env.CONTACT, c.startsWith("web-") ? c + "|enam" : c).reachNow(c);
      // how the asker's own bot was found (identity store, then the build's owner binding), for checking ownership
      const owner = env.IDENTITY ? { identity: await registry(env).call("ownerByContact", { contact: c.toLowerCase() }).catch((e) => ({ error: String(e?.message || e) })), binding: await legacyOwner(env, c).catch(() => null) } : null;
      return json({ owner, asker: r.asker, node: r.node, onlyDefault: r.onlyDefault, reachable: r.pool.length, ...h ? { grant: r.grants[h] || null, entry: r.pool.find((x) => x.handle === h) || null } : { handles: r.pool.map((x) => `${x.handle}${x.reach ? `(${x.reach})` : ""}`) } });

    }
  },
  // the bot a contact owns now, as every turn of theirs decides it (ownerOf: the identity registry, then the build's
  // owner binding for a valid identity without a handle), for andbot-join (11-30, B1: a contact that owned @shaoxuan by the
  // registry confirmed an old draft and got @qsx as well; "my page" opened that draft). Read only. A lookup that failed is
  // 503, never "nobody"; andbot-join then builds nothing and writes nothing (contact-owner.js)
  {
    id: 'admin.owner.get', path: '/admin/owner', methods: ["GET"], auth: 'admin',
    match: (url) => (url.pathname === "/admin/owner") ? {} : null,
    handle: async ({ url, dependencies: { env, json, ownerOf } }) => {
      const c = String(url.searchParams.get("contact") || "").trim();
      const normalizedContact = c.toLowerCase();
      if (!c || normalizedContact.length > MAX_IDENTITY_CONTACT_LENGTH) return json({ error: "bad_contact" }, 400);
      try { return json({ contact: normalizedContact, handle: await ownerOf(env, c) || null }); }
      catch (e) { return json({ error: "identity_unavailable" }, 503); }
    }
  },
  // one bot folded into another by the operator (11-30; network/fold.js): {from, to, contact?, dry?, lang?}. dry unless
  // dry: false; every key and registry record it touches comes back as it was (before), for keeping. from is not retired
  {
    id: 'admin.fold.post', path: '/admin/fold', methods: ["POST"], auth: 'admin',
    match: (url) => (url.pathname === "/admin/fold") ? {} : null,
    handle: async ({ request: req, dependencies: { env, json, foldDeps } }) => {
      const b = await req.json().catch(() => null);
      if (!b || typeof b !== "object") return json({ error: "json body: {from, to, contact?, dry?}" }, 400);
      const { status, ...r } = await foldBot(foldDeps(env), b);
      return json(r, status);
    }
  },
  {
    id: 'admin.graph-pid.any', path: '/admin/graph-pid', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/graph-pid") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, IM_NODE, graphPidOf, graphPidSet, json, pcOf }, authorization }) => {

      if (req.method === "GET") { const h = String(url.searchParams.get("handle") || "").toLowerCase(); return json({ handle: h, person_id: await graphPidOf(env, pcOf(env, url.searchParams.get("node") || env.IM_NODE || IM_NODE), h) }); }
      if (req.method === "POST") {
        if (env.RELAY_ENV !== "staging") return json({ error: "test environment only" }, 403);
        const b = await req.json().catch(() => ({})), es = Object.entries(b.map && typeof b.map === "object" ? b.map : {});
        if (!es.length) return json({ error: "map: {handle: author id}" }, 400);
        if (es.length > 200) return json({ error: "too_many", max: 200 }, 400);
        const out = []; for (let i = 0; i < es.length; i += 20) out.push(...await Promise.all(es.slice(i, i + 20).map(([h, id]) => graphPidSet(env, h, id).catch((e) => ({ ok: false, handle: h, error: String(e?.message || e).slice(0, 80) })))));
        return json({ set: out.filter((x) => x.ok && x.person_id).length, cleared: out.filter((x) => x.ok && !x.person_id).length, failed: out.filter((x) => !x.ok) });
      }

    }
  },
  {
    id: 'admin.index-check.post', path: '/admin/index-check', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/index-check") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const b = await req.json().catch(() => ({})), hs = [...new Set((Array.isArray(b.handles) ? b.handles : []).map((h) => String(h || "").replace(/^@/, "").toLowerCase()).filter((h) => /^[\w-]{1,64}$/.test(h)))];
      if (!hs.length) return json({ error: "handles: a list of up to 50" }, 400);
      if (hs.length > 50) return json({ error: "too_many", max: 50 }, 400);
      const rs = await Promise.all(hs.map((h) => doStub(env.PERSON, h).indexCheck().catch((e) => ({ error: String(e?.message || e).slice(0, 120) }))));
      const results = Object.fromEntries(hs.map((h, i) => [h, rs[i]]));
      return json({ checked: hs.length, incomplete: hs.filter((h) => results[h].found && !results[h].complete), missing: hs.filter((h) => results[h].found === false), results });

    }
  },
  {
    id: 'admin.agent.put', path: '/admin/agent/:handle', methods: ["PUT"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/agent\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, NODE_DEFAULT, doStub, eroomEvent, graphPidSet, json, nodeMembersEdit, projectLog, pulse, registry, upsertDirectory }, authorization }) => {

      const step = (name, operation) => failureStep('agent.write.failed', name, operation);
      if (env.IDENTITY) {
        const status = await step('identity_status', () => registry(env).call("handleStatus", { handle: m[1].toLowerCase() }));
        if (!status.ok && status.error === "invalid_handle") return json({ error: "invalid_handle" }, 400);
        if (!status.ok) {
          logEvent('agent.write.failed', { step: 'identity_status', reason: 'unavailable', status: 503 }, 'warn');
          return json({ error: "identity_unavailable" }, 503);
        }
        if (status.retired) return json({ error: "bot_retired", message: "This deleted handle is reserved; create the bot with a new handle." }, 409);
      }
      const doc = await step('read_body', () => req.json());
      doc.handle = m[1].toLowerCase();
      // the draft that built it (andbot-join composeDoc, 11-05): the room's chat copy c_<draft> is this person
      const draftOf = /^[0-9a-f]{8,32}$/.test(String(doc.draft || "")) ? String(doc.draft) : "";
      delete doc.draft;
      // ?node=<id>: the person joins that event (role from ?role=); without it, the default event as before
      const node = url.searchParams.get("node") || NODE_DEFAULT;
      if (env.INTERCONTEXT_NETWORK === "off") {
        if (!draftOf) return json({ error: "draft_required" }, 400);
        const person = doStub(env.PERSON, doc.handle);
        const result = await step('ingest', () => person.ingest({ ...doc, standaloneDraft: draftOf, standaloneConfirmed: url.searchParams.get("listed") !== "0" }));
        if (result.ok === false) {
          const status = result.error === "handle_taken" ? 409 : result.chunks ? 503 : 422;
          if (status === 503) logEvent('agent.write.failed', { step: 'ingest', reason: 'incomplete_embeddings', status }, 'warn');
          return json(result, status);
        }
        await step('digest', () => person.digest(true));
        return json({ ok: true, handle: doc.handle, listed: false, ...result });
      }
      if (node !== NODE_DEFAULT) await nodeMembersEdit(env, NODE_DEFAULT, [], []);
      const r = await doStub(env.PERSON, doc.handle).ingest(doc);
      // not every piece got its vector (11-25, PR #70): the bot keeps the material it had, and nothing below runs,
      // no digest, no directory row, no member, so the builder sees a failure and tries again
      if (r.ok === false) return json({ ...r, handle: doc.handle }, r.chunks ? 503 : 422);
      // the programme author this bot was built from (author_id, 11-25): its place in the graph, kept by the relay
      if (doc.author_id != null && doc.author_id !== "") { const g = await graphPidSet(env, doc.handle, doc.author_id); if (!g.ok) projectLog.error("graph pid", 8612, doc.handle, g.error); }
      const d = await doStub(env.PERSON, doc.handle).digest(true);
      // current_role (11-03): what they put under their name on the review page, the line cards show under it
      const entry = { handle: doc.handle, name: doc.name, affiliation: doc.affiliation, city: doc.city, focus: doc.focus, blurb: d.blurb, ...doc.event ? { event: doc.event } : {}, ...doc.current_role ? { current_role: String(doc.current_role).slice(0, 80) } : {} };
      // ?listed=0 (11-01): built before its owner reviewed it. The bot exists but is in no directory or member list,
      // so no search finds it; POST /admin/list/<handle> lists it once they submit the review page
      if (url.searchParams.get("listed") === "0") {
        await env.RL.put(`unlisted:${doc.handle}`, JSON.stringify({ entry, summary: d.summary, node, role: url.searchParams.get("role") || "attendee" }));
        await pulse(env, { kind: "bot", what: "built", handle: doc.handle, node, role: url.searchParams.get("role") || "attendee" });
        // the event room takes them at once (11-05, the user: "他们进了房间，卡片可以发给别人…只有他自己有了这个 bot 之后才能
        // 确认，双方才能联系上"; "在同意之前展示给别人看没有问题"): a member as "built", read from unlisted:<h> by the room;
        // still in no directory or search until they confirm (POST /admin/list makes them "claimed")
        await nodeMembersEdit(env, node, [{ handle: doc.handle, role: url.searchParams.get("role") || "attendee", status: "built" }], []);
        // what the build knows of them goes with the arrival: who they are, for the room's first try before anything else is
        // readable (11-05, the user: "一点资料都没有也先按最简单的信息碰一次")
        await eroomEvent(env, node, { kind: "arrive", h: doc.handle, entry, ...draftOf ? { draft: draftOf } : {} });
        return json({ ok: true, handle: doc.handle, node, listed: false, ...r });
      }
      await env.RL.delete(`unlisted:${doc.handle}`);
      await upsertDirectory(env, entry, d.summary);
      await pulse(env, { kind: "bot", what: "listed", handle: doc.handle, node, role: url.searchParams.get("role") || "attendee" });
      if (node !== NODE_DEFAULT || await env.RL.get(`node:${NODE_DEFAULT}:members`)) await nodeMembersEdit(env, node, [{ handle: doc.handle, role: url.searchParams.get("role") || "attendee", status: "simulated" }], []);
      await eroomEvent(env, node, { kind: "arrive", h: doc.handle, entry, ...draftOf ? { draft: draftOf } : {} });
      return json({ ok: true, handle: doc.handle, node, ...r });

    }
  },
  {
    id: 'admin.presets.any', path: '/admin/presets', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/presets") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, presetCache }, authorization }) => {

      const all = await env.RL.get("presets", "json") || {};
      if (req.method === "PUT") { const b = await req.json(); for (const [h, v] of Object.entries(b.set || {})) all[h.toLowerCase()] = { node: v.node || "aie-shanghai-2026", name: v.name || "", ...v.hidden ? { hidden: true } : {} }; for (const h of b.clear || []) delete all[String(h).toLowerCase()]; await env.RL.put("presets", JSON.stringify(all)); presetCache.v = null; }
      return json({ count: Object.keys(all).length, presets: all });

    }
  },
  {
    id: 'admin.list.post', path: '/admin/list/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/list\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, NODE_DEFAULT, connHeldFlush, doStub, eroomEvent, json, matchDeps, matchDirty, nodeMembersEdit, presetCache, projectLog, pulse, queueJoin, upsertDirectory }, authorization }) => {

      if (env.INTERCONTEXT_NETWORK === "off") {
        const handle = m[1].toLowerCase(), person = doStub(env.PERSON, handle);
        return await person.confirmPersonalPage() ? json({ ok: true, handle, listed: false }) : json({ error: "not_found" }, 404);
      }

      const h = m[1].toLowerCase(), u = await env.RL.get(`unlisted:${h}`, "json");
      // they joined themselves: no longer preset
      const pres = await env.RL.get("presets", "json") || {};
      if (pres[h]) { delete pres[h]; await env.RL.put("presets", JSON.stringify(pres)); presetCache.v = null; }
      // requests held for them while preset (connKnockSend) come to them now, as knock cards; body {contact}: the
      // contact the build bound (andbot-join), else where they last wrote
      const lb = await req.json().catch(() => ({})), held = await connHeldFlush(env, h, typeof lb?.contact === "string" ? lb.contact : "").catch((e) => (projectLog.error("held flush", 8650, e), 0));
      if (!u) return json({ ok: true, handle: h, already: true, ...held ? { held } : {} });
      const node = url.searchParams.get("node") || u.node || NODE_DEFAULT;
      await upsertDirectory(env, u.entry, u.summary);
      await nodeMembersEdit(env, node, [{ handle: h, role: u.role || "attendee", status: "claimed" }], []);
      await matchDirty(env, node, h, matchDeps(env)).catch(() => { });
      await eroomEvent(env, node, { kind: "arrive", h });
      await env.RL.delete(`unlisted:${h}`);
      // Confirmed people enter the existing extraction queue on the next cron tick.
      if (env.PEOPLE_DB) await queueJoin(env.PEOPLE_DB, h).catch((e) => projectLog.error("people join queue", 8650, e));
      await pulse(env, { kind: "bot", what: "listed", handle: h, node, role: u.role || "attendee" });
      return json({ ok: true, handle: h, node });

    }
  },
  {
    id: 'admin.style.any', path: '/admin/style/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/style\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h), prof = await stub.profile();
      return json({ handle: h, name: prof.name, card: await stub.style(prof.name, req.method === "POST" && url.searchParams.get("only") !== "persona"), persona: await stub.persona(req.method === "POST") });

    }
  },
  {
    id: 'admin.chat-material.get', path: '/admin/chat-material/:handle', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/chat-material\/(c_[\w-]{6,40})$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, json }, authorization }) => {

      const contact = await env.RL.get(`roomc:${m[1]}`);
      if (!contact || !env.JOIN || !env.JOIN_CLAIM_KEY) return json({ error: "not_found" }, 404);
      const r = await env.JOIN.fetch(new Request(`https://join/join/api/im/material?contact=${encodeURIComponent(contact)}`, { headers: { "x-claim-key": env.JOIN_CLAIM_KEY } }));
      const b = await r.json().catch(() => ({ error: "bad_reply" }));
      return json({ key: m[1], same: b.draft ? `c_${b.draft}` === m[1] : null, ...b }, r.status);

    }
  },
  {
    id: 'admin.resetcode.post', path: '/admin/resetcode/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/resetcode\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, json }, authorization }) => {

      if (env.RELAY_ENV !== "staging") return json({ error: "test environment only" }, 403);
      const h = m[1].toLowerCase(), A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => A[x % A.length]).join("");
      await env.RL.put(`resetcode:${code}`, JSON.stringify({ handle: h, at: Date.now() }), { expirationTtl: 7 * 86400 });
      return json({ handle: h, code, send: `reset:${code}`, expires: new Date(Date.now() + 7 * 864e5).toISOString() });

    }
  },
  {
    id: 'admin.profile.patch', path: '/admin/profile/:handle', methods: ["PATCH"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/profile\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const h = m[1].toLowerCase(), b = await req.json(), fields = {};
      for (const k of ["affiliation", "affiliation_note", "name", "current_role"]) if (typeof b[k] === "string") fields[k] = k === "current_role" ? b[k].trim().slice(0, 80) : b[k];
      const prof = await doStub(env.PERSON, h).patchProfile(fields);
      const dirFields = {};
      if (fields.affiliation) dirFields.affiliation = fields.affiliation;
      if (fields.name) dirFields.name = fields.name;
      if ("current_role" in fields) dirFields.current_role = fields.current_role;
      const inDir = env.INTERCONTEXT_NETWORK !== "off" && Object.keys(dirFields).length ? await doStub(env.PERSON, "_registry").registryEdit("patch", { handle: h, fields: dirFields }) : null;
      return json({ handle: h, affiliation: prof.affiliation, current_role: prof.current_role || null, note: !!prof.affiliation_note, inDir });

    }
  },
  {
    id: 'admin.redigest.post', path: '/admin/redigest/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/redigest\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, doStub, json, upsertListed }, authorization }) => {

      const h = m[1].toLowerCase();
      const stub = doStub(env.PERSON, h);
      const prof = await stub.profile();
      const d = await stub.digest(true);
      await upsertListed(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, ...prof.venue ? { venue: prof.venue } : {}, focus: prof.focus, blurb: d.blurb }, d.summary);
      return json({ ok: true, handle: h, ...d });

    }
  },
  {
    id: 'admin.rename.post', path: '/admin/rename', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/rename") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, pulse, renameDeps, renameShown }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const r = await renameShown(env, { id: b.id || b.from, to: b.to, contact: b.contact ? String(b.contact) : "", admin: !b.contact && b.admin === true }, renameDeps(env));
      if (r.ok && !r.same && !b.contact) await pulse(env, { kind: "bot", what: "renamed", handle: r.id, text: `handle ${r.from} -> ${r.handle} (operator)` });
      return json(r, r.ok ? 200 : r.error === "not_owner" ? 403 : r.error === "not_found" ? 404 : 409);

    }
  },
  {
    id: 'admin.rename-bulk.post', path: '/admin/rename-bulk', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/rename-bulk") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, RESERVED, doStub, json, renameDeps }, authorization }) => {

      const b = await req.json().catch(() => ({})), pairs = (Array.isArray(b.pairs) ? b.pairs : []).map((x) => ({ id: String(x?.id || "").toLowerCase(), to: String(x?.to || "").toLowerCase() }));
      if (!pairs.length || pairs.length > 400) return json({ error: "pairs: 1 to 400" }, 400);
      const d = renameDeps(env), map = await d.current();
      const dirH = new Set((await env.RL.get("dir", "json").catch(() => null) || []).map((x) => x?.handle)), presets = await env.RL.get("presets", "json").catch(() => null) || {};
      const out = { held: [], refused: [] }, q = [...pairs];
      await Promise.all(Array.from({ length: 8 }, async () => {
        while (q.length) {
          const { id, to } = q.shift();
          const no = (why) => out.refused.push({ id, to, why });
          if (!/^[a-z][a-z0-9-]{2,23}$/.test(to) || RESERVED.has(to) || to === id) { no("bad_handle"); continue; }
          if (map.byShown?.[to] && map.byShown[to] !== id) { no("shown"); continue; }
          if (map.byShown?.[to] === id && map.shown?.[id] === to) continue;
          if (dirH.has(to) || presets[to] || map.shown?.[to] !== undefined || await env.RL.get(`unlisted:${to}`)) { no("taken"); continue; }
          try {
            if (!await d.isBot(id)) { no("not_found"); continue; }
            if (await d.isBot(to)) { no("bot"); continue; }
          } catch {
            no("profile_check_unavailable");
            continue;
          }
          if (!b.dry && d.identity) { const r = await d.identity("holdHandle", { handle: to, for: id }).catch((e) => ({ ok: false, error: String(e?.message || e) })); if (r && r.ok === false) { no(r.error || "held"); continue; } }
          out.held.push({ id, to });
        }
      }));
      if (b.dry || !out.held.length) return json({ dry: !!b.dry, ok: out.held.length, refused: out.refused });
      const r = await doStub(env.PERSON, "_registry").registryEdit("shownMany", { pairs: out.held });
      return json({ written: r.done, refused: [...out.refused, ...(r.refused || []).map((x) => ({ ...x, why: x.error }))] });

    }
  },
  {
    id: 'admin.handles.get', path: '/admin/handles', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/handles") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json({ stored: await doStub(env.PERSON, "_registry").registryEdit("handles", {}), published: await env.RL.get("handles", "json") });
    }
  },
  {
    id: 'admin.agent.build-provenance.get', path: '/admin/agent/:handle/build-provenance', methods: ['GET'], auth: 'admin',
    match: (url) => { const match = url.pathname.match(/^\/admin\/agent\/([a-z][a-z0-9-]{2,23})\/build-provenance$/); return match ? { handle: match[1] } : null; },
    handle: async ({ params: { handle }, dependencies: { env, doStub } }) => {
      const headers = { 'cache-control': 'no-store' };
      const profile = await profileOrNull(() => doStub(env.PERSON, handle).profile()).catch(() => undefined);
      if (profile === undefined) return Response.json({ error: 'profile_check_unavailable' }, { status: 503, headers });
      const { opt_in: optIn, operationId } = profile?.verification || {};
      if (profile?.handle !== handle || typeof optIn !== 'string' || !optIn || optIn.length > 512 ||
          (operationId !== undefined && (typeof operationId !== 'string' || !operationId || operationId.length > 128))) {
        return Response.json({ error: 'build_provenance_missing' }, { status: 404, headers });
      }
      return Response.json({ handle, optIn, ...(operationId === undefined ? {} : { operationId }) }, { headers });
    }
  },
  {
    // a bot's own material as PUT /admin/agent takes it (12-01, the user: "认领合并": one person's two bots made one, the
    // material of one written into the other); read-only, operator only
    id: 'admin.agent.doc.get', path: '/admin/agent/:handle/doc', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const m = url.pathname.match(/^\/admin\/agent\/([\w-]+)\/doc$/); return m ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, doStub, json }, authorization }) => {
      const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h), prof = await stub.profile().catch(() => null);
      if (!prof) return json({ error: "not_found" }, 404);
      const sources = (await stub.sourcesWhole().catch(() => [])).map(({ label, text, url: u, kind, at }) => ({ label, text, ...u ? { url: u } : {}, ...kind ? { kind } : {}, ...at ? { at } : {} }));
      const keep = ["name", "affiliation", "city", "focus", "current_role", "links", "event"];
      return json({ handle: h, ...Object.fromEntries(keep.filter((k) => prof[k] != null).map((k) => [k, prof[k]])), sources });
    }
  },
  {
    id: 'admin.agent.delete', path: '/admin/agent/:handle', methods: ["DELETE"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/agent\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, ctx, doStub, json, projectLog, registry, removeFromDirectory }, authorization }) => {

      // ?keep_handle=1, the test environment only (11-23, testing for the user: tom's bot cleared so he sets it up and
      // claims it again): the bot, its bindings and the pages that vouched for it (agentof:<contact>) go, the handle is
      // not retired, and what was prepared for him stays (unlisted:<h>, the wanted code), so the claim rebuilds from it
      const h = m[1].toLowerCase(), keep = url.searchParams.get("keep_handle") === "1";
      if (keep && env.RELAY_ENV !== "staging") return json({ error: "keep_handle is for the test environment only" }, 403);
      if (env.IDENTITY) {
        const retired = await registry(env).call("retireHandle", { handle: h, keep });
        if (!retired.ok) return json({ error: "identity_unavailable" }, 503);
      }
      await removeFromDirectory(env, h);
      await doStub(env.PERSON, h).wipe();
      // their own log goes with the bot
      if (env.CONTACT) try { await doStub(env.CONTACT, `self|${h}`).plogWipe(); } catch (e) { projectLog.error("person log wipe", 8740, e); }
      const vouched = [];
      if (keep) {
        let cursor;
        do {
          const l = await env.RL.list({ prefix: "agentof:", cursor });
          for (const k of l.keys) if (await env.RL.get(k.name) === h) { await env.RL.delete(k.name); vouched.push(k.name); }
          cursor = l.list_complete ? null : l.cursor;
        } while (cursor);
      }
      return json({ ok: true, removed: m[1], ...keep ? { handle_kept: true, vouched_removed: vouched } : {} });

    }
  },
];
export function matchAdminHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
