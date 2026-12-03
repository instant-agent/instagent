import { withTimeout } from "./model-client.js";
import { resolveRoute } from './http-routing.js';
import { profileOrNull, requireProfile } from './context/profile-read.js';
import { MAX_IDENTITY_CONTACT_LENGTH } from './identity-store.mjs';
import { failureStep, logEvent } from './observability.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'admin.chat-material.get', path: '/admin/chat-material/:handle', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/chat-material\/(c_[\w-]{6,40})$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json }, authorization }) => {

      const contact = await env.RL.get(`roomc:${m[1]}`);
      if (!contact || !env.JOIN || !env.JOIN_CLAIM_KEY) return json({ error: "not_found" }, 404);
      const r = await env.JOIN.fetch(new Request(`https://join/join/api/im/material?contact=${encodeURIComponent(contact)}`, { headers: { "x-claim-key": env.JOIN_CLAIM_KEY } }));
      const b = await r.json().catch(() => ({ error: "bad_reply" }));
      return json({ key: m[1], same: b.draft ? `c_${b.draft}` === m[1] : null, ...b }, r.status);

    }
  },
  {
    id: 'admin.jev.post', path: '/admin/jev', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/jev") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, json }, authorization }) => {

      const b = await req.json().catch(() => null);
      if (!b || typeof b.state !== "string" || !b.questions || typeof b.questions !== "object" || Object.keys(b.questions).length > 80) return json({ error: "state (text) and questions (at most 80) needed" }, 400);
      const r = await withTimeout(env.BIO_LLM.decide({ model: "typesafe/jev-1.13", state: b.state.slice(0, 12e4), questions: b.questions }), 3e4, "jev admin").catch((e) => ({ ok: false, status: 504, error: String(e?.message || e) }));
      return json(r, r?.ok ? 200 : 502);

    }
  },
  {
    id: 'admin.owner.attach', path: '/admin/owner/attach', methods: ['POST'], auth: 'admin',
    match: (url) => url.pathname === '/admin/owner/attach' ? {} : null,
    handle: async ({ request, dependencies: { env, registry, json } }) => {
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
        if (RESERVED.has(handle)) return json({ exists: true, live: false });
        const names = await renameDeps(env).current();
        const owner = names.byShown[handle] || handle;
        if (env.IDENTITY) {
          const status = await registry(env).call("handleStatus", { handle: owner });
          if (!status.ok) return json({ error: "identity_unavailable" }, 503);
          if (status.retired) return json({ exists: true, live: false });
        }
        const live = await doStub(env.PERSON, owner).hasProfile();
        return json({ exists: !!(live || names.byShown[handle] || names.shown[handle]), live });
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
    handle: async ({ request: req, url, params: { wc }, dependencies: { env, doStub, json }, authorization }) => {

      const link = doStub(env.CONTACT, "_wecom_link");
      return json(wc[1] === "start" ? await link.wecomStart() : wc[1] === "stop" ? await link.wecomStop() : await link.wecomStatus());

    }
  },
  {
    id: 'admin.accent.post', path: '/admin/accent/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const acm = p.match(/^\/admin\/accent\/([\w-]+)$/);
      return (acm) ? { acm } : null;
    },
    handle: async ({ request: req, url, params: { acm }, dependencies: { env, json, makeAccent }, authorization }) => {

      return json(await makeAccent(env, acm[1].toLowerCase(), String((await req.json().catch(() => ({}))).accent || "")));
    }
  },
  {
    id: 'admin.pfig.post', path: '/admin/pfig/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pfm = p.match(/^\/admin\/pfig\/([\w-]+)$/);
      return (pfm) ? { pfm } : null;
    },
    handle: async ({ request: req, url, params: { pfm }, dependencies: { env, json, makePersonFig }, authorization }) => {

      return json(await makePersonFig(env, pfm[1].toLowerCase()));
    }
  },
  {
    id: 'admin.ask.post', path: '/admin/ask/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const aq = p.match(/^\/admin\/ask\/([\w-]+)$/);
      return (aq) ? { aq } : null;
    },
    handle: async ({ request: req, url, params: { aq }, dependencies: { env, askPerson, json, personModel }, authorization }) => {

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
    handle: async ({ request: req, url, params: { }, dependencies: { env, json }, authorization }) => {

      const l = await env.RL.list({ prefix: "photo:meta:" });
      return json(l.keys.map((k) => k.name.slice(11)));

    }
  },
  {
    id: 'admin.stash-token.post', path: '/admin/stash-token', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/stash-token") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, json }, authorization }) => {

      const t = crypto.randomUUID().replace(/-/g, "");
      await env.RL.put(`stashtok:${t}`, "1", { expirationTtl: 3600 });
      return json({ token: t, ttl: 3600 });

    }
  },
  {
    id: 'admin.stash.any', path: '/admin/stash/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const st = p.match(/^\/admin\/stash\/([\w.-]+)$/); return (st) ? { st } : null; },
    handle: async ({ request: req, url, params: { st }, dependencies: { env }, authorization }) => {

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
    handle: async ({ request: req, url, params: { }, dependencies: { CHAT_PAGE }, authorization }) => {

      return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
  },
  {
    id: 'admin.grant.get', path: '/admin/grant/:handle', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pg = p.match(/^\/admin\/grant\/([\w-]+)$/);
      return (pg) ? { pg } : null;
    },
    handle: async ({ request: req, url, params: { pg }, dependencies: { env, json }, authorization }) => {

      return json(await env.RL.get(`grant:${pg[1].toLowerCase()}`, "json"));
    }
  },
  {
    id: 'admin.grant.put', path: '/admin/grant/:handle', methods: ["PUT"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pg = p.match(/^\/admin\/grant\/([\w-]+)$/);
      return (pg) ? { pg } : null;
    },
    handle: async ({ request: req, url, params: { pg }, dependencies: { env, json }, authorization }) => {

      const b = await req.json().catch(() => undefined), h = pg[1].toLowerCase();
      if (b === null) { await env.RL.delete(`grant:${h}`); return json({ handle: h, grant: null }); }
      if (!["open", "standard", "quiet"].includes(b?.preset)) return json({ error: "preset: open | standard | quiet" }, 400);
      const cur = await env.RL.get(`grant:${h}`, "json") || {};
      await env.RL.put(`grant:${h}`, JSON.stringify({ ...cur, preset: b.preset }));
      return json({ handle: h, grant: { ...cur, preset: b.preset } });

    }
  },
  {
    id: 'admin.forget.post', path: '/admin/forget', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/forget") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, doStub, forgetContact, json, registry }, authorization }) => {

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
    handle: async ({ request: req, url, params: { }, dependencies: { env, doStub, json, legacyOwner, registry }, authorization }) => {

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
  {
    id: 'admin.agent.put', path: '/admin/agent/:handle', methods: ["PUT"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/agent\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json, registry }, authorization }) => {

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
  },
  {
    id: 'admin.list.post', path: '/admin/list/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/list\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json }, authorization }) => {

      const handle = m[1].toLowerCase(), person = doStub(env.PERSON, handle);
      return await person.confirmPersonalPage() ? json({ ok: true, handle, listed: false }) : json({ error: "not_found" }, 404);
    }
  },
  {
    id: 'admin.style.any', path: '/admin/style/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/style\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json }, authorization }) => {

      const h = m[1].toLowerCase(), stub = doStub(env.PERSON, h), prof = await stub.profile();
      return json({ handle: h, name: prof.name, card: await stub.style(prof.name, req.method === "POST" && url.searchParams.get("only") !== "persona"), persona: await stub.persona(req.method === "POST") });

    }
  },
  {
    id: 'admin.resetcode.post', path: '/admin/resetcode/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/resetcode\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, json }, authorization }) => {

      if (env.RELAY_ENV !== "staging") return json({ error: "test environment only" }, 403);
      const h = m[1].toLowerCase(), A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => A[x % A.length]).join("");
      await env.RL.put(`resetcode:${code}`, JSON.stringify({ handle: h, at: Date.now() }), { expirationTtl: 7 * 86400 });
      return json({ handle: h, code, send: `reset:${code}`, expires: new Date(Date.now() + 7 * 864e5).toISOString() });

    }
  },
  {
    id: 'admin.profile.patch', path: '/admin/profile/:handle', methods: ["PATCH"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/profile\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json }, authorization }) => {

      const h = m[1].toLowerCase(), b = await req.json(), fields = {};
      for (const k of ["affiliation", "affiliation_note", "name", "current_role"]) if (typeof b[k] === "string") fields[k] = k === "current_role" ? b[k].trim().slice(0, 80) : b[k];
      const prof = await doStub(env.PERSON, h).patchProfile(fields);
      const dirFields = {};
      if (fields.affiliation) dirFields.affiliation = fields.affiliation;
      if (fields.name) dirFields.name = fields.name;
      if ("current_role" in fields) dirFields.current_role = fields.current_role;
      const inDir = null;
      return json({ handle: h, affiliation: prof.affiliation, current_role: prof.current_role || null, note: !!prof.affiliation_note, inDir });

    }
  },
  {
    id: 'admin.redigest.post', path: '/admin/redigest/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; const m = p.match(/^\/admin\/redigest\/([\w-]+)$/); return ((m)) ? { m } : null; },
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json }, authorization }) => {

      const h = m[1].toLowerCase();
      const stub = doStub(env.PERSON, h);
      const d = await stub.digest(true);
      return json({ ok: true, handle: h, ...d });

    }
  },
  {
    id: 'admin.rename.post', path: '/admin/rename', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/rename") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, json, pulse, renameDeps, renameShown }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const r = await renameShown(env, { id: b.id || b.from, to: b.to, contact: b.contact ? String(b.contact) : "", admin: !b.contact && b.admin === true }, renameDeps(env));
      if (r.ok && !r.same && !b.contact) await pulse(env, { kind: "bot", what: "renamed", handle: r.id, text: `handle ${r.from} -> ${r.handle} (operator)` });
      return json(r, r.ok ? 200 : r.error === "not_owner" ? 403 : r.error === "not_found" ? 404 : 409);

    }
  },
  {
    id: 'admin.rename-bulk.post', path: '/admin/rename-bulk', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/rename-bulk") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, RESERVED, doStub, json, renameDeps }, authorization }) => {

      const b = await req.json().catch(() => ({})), pairs = (Array.isArray(b.pairs) ? b.pairs : []).map((x) => ({ id: String(x?.id || "").toLowerCase(), to: String(x?.to || "").toLowerCase() }));
      if (!pairs.length || pairs.length > 400) return json({ error: "pairs: 1 to 400" }, 400);
      const d = renameDeps(env), map = await d.current();

      const out = { held: [], refused: [] }, q = [...pairs];
      await Promise.all(Array.from({ length: 8 }, async () => {
        while (q.length) {
          const { id, to } = q.shift();
          const no = (why) => out.refused.push({ id, to, why });
          if (!/^[a-z][a-z0-9-]{2,23}$/.test(to) || RESERVED.has(to) || to === id) { no("bad_handle"); continue; }
          if (map.byShown?.[to] && map.byShown[to] !== id) { no("shown"); continue; }
          if (map.byShown?.[to] === id && map.shown?.[id] === to) continue;
          if (map.shown?.[to] !== undefined) { no("taken"); continue; }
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
    handle: async ({ request: req, url, params: { }, dependencies: { env, doStub, json }, authorization }) => {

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
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json }, authorization }) => {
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
    handle: async ({ request: req, url, params: { m }, dependencies: { env, doStub, json, projectLog, registry }, authorization }) => {

      // ?keep_handle=1, the test environment only (11-23, testing for the user: tom's bot cleared so he sets it up and
      // claims it again): the bot, its bindings and the pages that vouched for it (agentof:<contact>) go, the handle is
      // not retired, and what was prepared for him stays (unlisted:<h>, the wanted code), so the claim rebuilds from it
      const h = m[1].toLowerCase(), keep = url.searchParams.get("keep_handle") === "1";
      if (keep && env.RELAY_ENV !== "staging") return json({ error: "keep_handle is for the test environment only" }, 403);
      if (env.IDENTITY) {
        const retired = await registry(env).call("retireHandle", { handle: h, keep });
        if (!retired.ok) return json({ error: "identity_unavailable" }, 503);
      }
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
