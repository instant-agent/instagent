import { modelStreamChunks } from "./model-client.js";
import { resolveRoute } from './http-routing.js';
import { readDirectorySnapshot, withLife } from './dir-store.js';
import { TEST_CODES_OBJECT, testCodesRoute } from './instant/test-codes.js';
import { operatorLoopAllowed, operatorNoticeSent, NOT_IN_TEST } from './instant/test-reach.js';
import { photoUrl } from './instant/photo-url.js';
import { reachFor, nodeState, eventsOf, NODE_DEFAULT } from './network/scope.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  // silenced web visitors (chatLocked): GET lists the locks and the last 200 silenced messages; POST {contact | ip,
  // unlock?} locks or unlocks one
  {
    id: 'admin.deny', path: '/admin/deny', methods: null, auth: 'admin',
    match: url => url.pathname === '/admin/deny' ? {} : null,
    handle: async ({ request: req, dependencies: { env, json } }) => {
      if (req.method === "POST") {
        const d = await req.json().catch(() => ({})), ip = String(d.ip || "").trim(), c = String(d.contact || "");
        const k = ip ? `deny:ip:${ip}` : /^web-[a-z0-9]{6,16}$/.test(c) ? `deny:c:${c}` : null;
        if (!k) return json({ error: "contact or ip required" }, 400);
        if (d.unlock) { await env.RL.delete(k); await env.RL.delete(ip ? `probe:ip:${ip}` : `probe:c:${c}`); }
        else await env.RL.put(k, JSON.stringify({ at: Date.now(), by: "admin" }), { expirationTtl: 30 * 86400 });
        return json({ ok: true, key: k, locked: !d.unlock });
      }
      const l = await env.RL.list({ prefix: "deny:" });
      return json({ locked: await Promise.all(l.keys.filter((x) => x.name !== "deny:log").map(async (x) => ({ key: x.name, ...JSON.parse(await env.RL.get(x.name) || "{}") }))), silenced: await env.RL.get("deny:log", "json") || [] });
    },
  },
  {
    id: 'admin.judge-parts.post', path: '/admin/judge-parts', methods: ['POST'], auth: 'admin',
    match: url => url.pathname === '/admin/judge-parts' ? {} : null,
    handle: async ({ request: req, dependencies: { env, PEOPLE_DIMS, PEOPLE_QUIET_DIMS, json, llmJSON, judgeMessages, routerModel, parseJudge } }) => {
      if (env.RELAY_ENV !== "staging") return json({ error: "test_only" }, 403);
      const b = await req.json().catch(() => ({})), text = String(b.text || "").slice(0, 800), t0 = Date.now();
      if (!text) return json({ error: "text required" }, 400);
      const dims = PEOPLE_DIMS.filter((d) => !PEOPLE_QUIET_DIMS.includes(d)), CS = { node: "neurips-2026", last: { kind: "none", items: [] } };
      const o = await llmJSON(env, judgeMessages(CS, text, { dims, bare: env.BARE_SUBJECT === "on" || b.bare === true }), { tag: "judge-parts", max: 900, model: routerModel(env), tries: 2, check: (v) => v && typeof v === "object" && typeof v.action === "string" ? "" : "an object with refers_to and action is needed" }).catch((e) => ({ error: String(e?.message || e).slice(0, 200) }));
      if (o?.error) return json({ ms: Date.now() - t0, error: o.error }, 502);
      const j = parseJudge(o, CS, text, { dims });
      const finds = j.subtasks.filter((t) => t.action === "new_find");
      // one entry per find_people call the harness would make: each subtask's parts, else the single search's
      const parts = finds.length > 1 ? finds.map((t) => t.parts || []) : ["new_find", "refine", "more"].includes(j.action) || finds.length ? [j.parts || finds[0]?.parts || []] : [];
      return json({ ms: Date.now() - t0, action: j.action, filter_delta: j.filter_delta, parts, meal: finds.length > 1 ? finds.map((t) => t.meal || "") : j.meal || finds[0]?.meal || "", cuisine: finds.length > 1 ? finds.map((t) => t.cuisine || "") : j.cuisine || finds[0]?.cuisine || "", subtasks: j.subtasks.map((t) => ({ action: t.action, text: t.text })), raw: o });

    },
  },
  {
    id: 'admin.card-eval.post', path: '/admin/card-eval', methods: ['POST'], auth: 'admin',
    match: url => url.pathname === '/admin/card-eval' ? {} : null,
    handle: async ({ request: req, dependencies: { env, json, doStub, find, bioJSON, textModel, CARD_DATA_SHAPE, cleanCard, POINTS_SYS, CARD_DATA_SYS, cardProblems, CARD_OTHER_SYS, otherProblems, pointsProblem, POINTS_CHECK_SYS, POINTS_CHECK_SHAPE, DECK_SYS, DECK_OTHER_SYS, DECK_SHAPE, fitVerdict } }) => {
      if (env.RELAY_ENV !== "staging") return json({ error: "test_only" }, 403);
      const b = await req.json().catch(() => ({})), query = String(b.query || "").slice(0, 400), me = String(b.viewer || "").toLowerCase(), zh = b.zh !== false, t0 = Date.now();
      if (!query) return json({ error: "query required" }, 400);
      const viewer = me ? await Promise.all([doStub(env.PERSON, me).profile().catch(() => null), env.RL.get(`selfrole:${me}`).catch(() => null)]).then(([p2, r]) => p2 ? `${p2.name}${p2.affiliation ? `, ${p2.affiliation}` : ""}${r ? ` (in their own words: ${r})` : ""}${p2.focus ? `\nWorks on: ${String(p2.focus).slice(0, 400)}` : ""}` : "") : "";
      // the people the viewer would reach, as a live search does (11-30: with no reach the eval searched every event, and 3 of
      // its 10 NeurIPS subjects were AIE Shanghai people and sims); b.node names the event, else the viewer's, else the default
      const reach = await (async () => {
        const ns = await nodeState(env), evs = b.node ? [String(b.node)] : me ? eventsOf(ns, me) : [];
        return reachFor(env, { self: me || null, events: (evs.length ? evs : [NODE_DEFAULT]).filter((id) => ns.ids.includes(id)), follows: [] });
      })().catch(() => null);
      const f = await find(env, { query, exclude: me ? [me] : [], lang: zh ? "zh" : "en", onPart: async () => {}, onStatus: () => {}, quiet: true, ...reach ? { flags: { reach: reach.findReach || reach } } : {} });
      const ms = (f.material || []).filter((m) => m.handle && m.handle !== me).slice(0, Math.min(6, +b.n || 6));
      // eval only (11-29, card titles): title_rule is a candidate headline rule, written into the live card prompt in place
      // of its verdict line for a "try" column, with its own repair and deck pass; production cards never read it. lean
      // runs only the live ("other") and "try" columns, without the points checks
      const rule = String(b.title_rule || "").slice(0, 3000), lean = b.lean === true;
      const sysTry = rule ? CARD_OTHER_SYS("work", zh, !!viewer).replace(/\n- verdict: [^\n]*/, `\n- verdict: the card's headline, ${rule}`) : "";
      const overLine = (v) => { const t = String(v || "").trim(); return !t || [...t].length > (/[\u3400-\u9fff]/.test(t) ? 16 : 32); };
      const M = (sys, user, tag, shape) => bioJSON(env, { model: textModel(env), max_tokens: 700, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }, { tag, ...shape ? { schema: shape } : {}, ms: 2e4 }).catch((e) => ({ error: String(e?.message || e).slice(0, 160) }));
      const people = await Promise.all(ms.map(async (m) => {
        const ch = await env.RL.get(`pchar:${m.handle}`, "json").catch(() => null);
        const material = [m.why && `Why they came up: ${m.why}`, m.evidence?.length && `From their own material:\n${m.evidence.join("\n")}`, m.blurb && `Profile: ${m.blurb}`, m.focus && `Focus: ${m.focus}`, m.seeks && `Looking for: ${m.seeks}`, ch?.text && `Character file:\n${String(ch.text).slice(0, 4000)}`].filter(Boolean).join("\n\n");
        const user = `Request: ${query}\n\n${viewer ? `THE VIEWER: ${viewer}\n\n` : ""}This person: ${m.name}${m.affiliation ? `, ${m.affiliation}` : ""}\n\n${material}`;
        const userCur = `Request: ${query}\n\n${viewer ? `You, the viewer (always written to as "you", never by this name): ${viewer}\n\n` : ""}This person: ${m.name}${m.affiliation ? `, ${m.affiliation}` : ""}\n\n${material}`;
        const recalled = [m.why && `Why the matcher picked them: ${m.why}`, m.evidence?.length && `Recalled from their own material for this request:\n${m.evidence.join("\n")}`, m.focus && `NeurIPS 2026: ${m.focus}`, m.seeks && `Notes:${m.seeks}`].filter(Boolean).join("\n\n");
        const write = async (sys, u, tag, probs) => {
          let j = await M(sys, u, tag, CARD_DATA_SHAPE), fixed = 0;
          const bad = j && !j.error ? probs(j) : [];
          if (bad.length) { const j3 = await bioJSON(env, { model: textModel(env), max_tokens: 700, messages: [{ role: "system", content: sys }, { role: "user", content: u }, { role: "assistant", content: JSON.stringify(j) }, { role: "user", content: `Fix and answer the whole JSON again: ${bad.join("; ")}.` }] }, { tag: `${tag}-fix`, schema: CARD_DATA_SHAPE, ms: 2e4 }).catch(() => null); if (j3 && probs(j3).length < bad.length) { j = j3; fixed = 1; } }
          const c = cleanCard(j, "work") || { verdict: "", points: [], badges: [] };
          return { ...c, raw_verdict: String(j?.verdict || ""), fixed, problems: bad };
        };
        if (lean) {
          const [other, tryC] = await Promise.all([
            write(CARD_OTHER_SYS("work", zh, !!viewer), user, "card-eval-other", (j) => otherProblems(j, zh)),
            rule ? write(sysTry, user, "card-eval-try", (j) => [...otherProblems(j, zh).filter((x) => !/^the verdict/.test(x)), ...overLine(j?.verdict) ? [`the verdict "${String(j?.verdict || "").slice(0, 80)}" runs past one line on the card: at most 32 characters in English or 16 in Chinese, keeping the named thing and its detail`] : []]) : null,
          ]);
          if (tryC && !tryC.verdict && tryC.raw_verdict) tryC.verdict = tryC.raw_verdict;
          return { handle: m.handle, name: m.name, aff: m.affiliation || "", other, ...tryC ? { try: tryC } : {} };
        }
        const [aie, cur, other, fix0] = await Promise.all([
          M(POINTS_SYS(zh), `Request: ${query}\n\n${recalled}\n\nCharacter file:\n${ch?.text || ""}`, "card-eval-aie").then((j) => ({ verdict: String(j?.why || ""), points: [...Array.isArray(j?.points) ? j.points : [], ...j?.person ? [j.person] : []].map(String), badges: [] })),
          write(CARD_DATA_SYS("work", zh, !!viewer), userCur, "card-eval-cur", (j) => cardProblems(cleanCard(j, "work") || { points: j?.points || [], verdict: j?.verdict }, j, m.name, "work")),
          write(CARD_OTHER_SYS("work", zh, !!viewer), user, "card-eval-other", (j) => otherProblems(j, zh)),
          write(CARD_OTHER_SYS("work", zh, !!viewer, true), user, "card-eval-fix", (j) => otherProblems(j, zh)),
        ]);
        // eval only (11-28, the user: "四个点尽量不要重复。对技术的描述要具体"): the fix column is written with POINTS_RULE, then
        // read by a model for repeated or unspecific points and repaired once when that finds fewer; both columns get the reading
        const ask = (u) => bioJSON(env, { model: textModel(env), max_tokens: 400, messages: [{ role: "system", content: POINTS_CHECK_SYS }, { role: "user", content: u }] }, { tag: "card-eval-points", schema: POINTS_CHECK_SHAPE, ms: 15e3 });
        const read = (c) => pointsProblem(ask, { verdict: c.raw_verdict || c.verdict, points: c.points }, zh);
        const [r0, rOld] = await Promise.all([read(fix0), read(other)]);
        let fix = { ...fix0, points_fix: "" }, rNew = r0;
        if (r0.fix) {
          const j4 = await bioJSON(env, { model: textModel(env), max_tokens: 700, messages: [{ role: "system", content: CARD_OTHER_SYS("work", zh, !!viewer, true) }, { role: "user", content: user }, { role: "assistant", content: JSON.stringify({ verdict: fix0.raw_verdict || fix0.verdict, points: fix0.points, badges: fix0.badges, written: true }) }, { role: "user", content: `Fix and answer the whole JSON again: ${r0.fix}.` }] }, { tag: "card-eval-points-fix", schema: CARD_DATA_SHAPE, ms: 2e4 }).catch(() => null);
          const c4 = cleanCard(j4, "work");
          const r4 = c4 ? await read({ ...c4, raw_verdict: String(j4.verdict || "") }) : null;
          const n = (r) => r.repeats.length + r.vague.length, before = otherProblems({ verdict: fix0.raw_verdict || fix0.verdict, points: fix0.points }, zh).length;
          if (c4 && n(r4) < n(r0) && otherProblems(j4, zh).length <= before) { fix = { ...c4, raw_verdict: String(j4.verdict || ""), fixed: (fix0.fixed || 0) + 1, problems: [...fix0.problems || [], r0.fix], points_fix: r0.fix }; rNew = r4; }
          else fix = { ...fix0, points_fix: `${r0.fix} (repair not kept)` };
        }
        other.check = { repeats: rOld.repeats, vague: rOld.vague };
        fix.check = { repeats: rNew.repeats, vague: rNew.vague, first: { repeats: r0.repeats.length, vague: r0.vague.length } };
        return { handle: m.handle, name: m.name, aff: m.affiliation || "", aie, cur, other, fix };
      }));
      // each set's headlines against each other, as the live deck pass does
      const deckTry = rule ? `You edit the headlines on a set of person cards shown together. Each headline is about that person only and never about the reader (no "you", "your", 你): ${rule} Rewrite any headline that is blank, over one line, or shares a frame or opening words with another one in the set; keep the others exactly. Output ONLY JSON {"verdicts": [{"handle": "...", "verdict": "..."}]} with every handle. Language: ${zh ? "Chinese" : "English"}.` : "";
      for (const [k, sys] of lean ? [["other", DECK_OTHER_SYS(zh)], ...rule ? [["try", deckTry]] : []] : [["cur", DECK_SYS(zh)], ["other", DECK_OTHER_SYS(zh)], ["fix", DECK_OTHER_SYS(zh)]]) {
        const live = people.filter((x) => x[k]?.points?.length);
        if (live.length < 2) continue;
        const d = await bioJSON(env, { model: textModel(env), max_tokens: 700, messages: [{ role: "system", content: sys }, { role: "user", content: `Request: ${query.slice(0, 300)}\n\n${live.map((x) => `${x.handle} | verdict: ${x[k].verdict || "(blank)"} | their detail: ${x[k].points.slice(1).join(" ").slice(0, 240)}`).join("\n")}` }] }, { tag: `card-eval-deck-${k}`, schema: DECK_SHAPE, ms: 2e4 }).catch(() => null);
        for (const v of d?.verdicts || []) { const x = live.find((y) => y.handle === v.handle), t = fitVerdict(v.verdict); if (x && t) { x[k].deck_verdict = t; if (t !== x[k].verdict) x[k].verdict = t; } }
      }
      return json({ query, viewer, ms: Date.now() - t0, n: people.length, people });

    },
  },
  {
    id: 'admin.dir-fts.post', path: '/admin/dir-fts', methods: ['POST'], auth: 'admin',
    match: url => url.pathname === '/admin/dir-fts' ? {} : null,
    handle: async ({ request: req, dependencies: { env, json, dirFtsRebuild } }) => {
      return json(await dirFtsRebuild(env));
    },
  },
  {
    id: 'admin.people-joins.post', path: '/admin/people-joins', methods: ['POST'], auth: 'admin',
    match: url => url.pathname === '/admin/people-joins' ? {} : null,
    handle: async ({ dependencies: { env, json, peopleJoinCron } }) => json(await peopleJoinCron(env)),
  },
  {
    id: 'admin.broadcast.post', path: '/admin/broadcast', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/broadcast") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, BCAST_BATCH, BCAST_MAX, bcastLine, bcastPick, bcastPreview, bcastText, json, presetsAll, pulse, pulseText }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      if (!bcastText(b.text, true) && !bcastText(b.text, false)) return json({ error: "text required" }, 400);
      const node = /^[a-z0-9-]{3,40}$/.test(b.node || "") ? b.node : "";
      const known = node ? await env.RL.get(`node:${node}:members`, "json") || [] : [];
      const handles = (Array.isArray(b.handles) ? b.handles : []).map((x) => String(x).toLowerCase().replace(/^@/, "").trim()).filter(Boolean);
      if (!handles.length && !node) return json({ error: "node or handles required" }, 400);
      const members = handles.length ? handles.map((h) => known.find((x) => x.handle === h) || { handle: h }) : known;
      const chosen = bcastPick(members, b.where || {}), presets = await presetsAll(env);
      const people = [], skipped = { preset: [], no_contact: [], over_limit: Math.max(0, chosen.length - BCAST_MAX) };
      for (const x of chosen.slice(0, BCAST_MAX)) {
        if (presets[x.handle]) { skipped.preset.push(x.handle); continue; }
        if (!await env.RL.get(`ownerc:${x.handle}`)) { skipped.no_contact.push(x.handle); continue; }
        people.push(x);
      }
      const pv = bcastPreview(people, skipped);
      if (b.send !== true) return json({ dry: true, ...pv, looks_like: { zh: bcastLine(b.text, true, b.from), en: bcastLine(b.text, false, b.from) } });
      const id = "b" + Date.now().toString(36);
      await env.RL.put(`bcast:${id}`, JSON.stringify({ id, at: Date.now(), node, text: b.text, from: b.from || null, todo: people.map((x) => x.handle), sent: {}, failed: {} }), { expirationTtl: 30 * 86400 });
      const q = await env.RL.get("bcast:queue", "json") || [];
      await env.RL.put("bcast:queue", JSON.stringify([...q, id]));
      // the sends so far, newest first, for /ops/send
      const recent = await env.RL.get("bcast:recent", "json") || [];
      await env.RL.put("bcast:recent", JSON.stringify([id, ...recent].slice(0, 30)));
      await pulse(env, { kind: "bcast", node, id, n: people.length, text: pulseText(bcastText(b.text, true) || bcastText(b.text, false), 120) });
      return json({ ok: true, id, ...pv, minutes: Math.ceil(people.length / BCAST_BATCH) });

    }
  },
  {
    id: 'admin.broadcast.any', path: '/admin/broadcast/:broadcast', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const bm = p.match(/^\/admin\/broadcast\/(b[a-z0-9]{4,16})$/);
      return (bm) ? { bm } : null;
    },
    handle: async ({ request: req, url, params: { bm }, dependencies: { env, ctx, json }, authorization }) => {

      const rec = await env.RL.get(`bcast:${bm[1]}`, "json");
      if (!rec) return json({ error: "not found" }, 404);
      if (req.method === "DELETE" && rec.todo.length) { rec.stopped = Date.now(); rec.left = rec.todo.length; rec.todo = []; await env.RL.put(`bcast:${rec.id}`, JSON.stringify(rec), { expirationTtl: 30 * 86400 }); }
      const by = {};
      for (const v of Object.values(rec.sent)) by[v] = (by[v] || 0) + 1;
      return json({ id: rec.id, at: rec.at, node: rec.node, waiting: rec.todo.length, sent: Object.keys(rec.sent).length, by_way: by, failed: rec.failed, done: rec.done || null, stopped: rec.stopped || null });

    }
  },
  {
    id: 'admin.autobuild.post', path: '/admin/autobuild', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/autobuild") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, wxkfJoinCall }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const contact = String(b.contact || "");
      if (!/^[\w@.+:-]{3,80}$/.test(contact)) return json({ error: "contact required" }, 400);
      return json(await wxkfJoinCall(env, "im/confirm", { contact, auto: true }).catch((e) => ({ error: String(e?.message || e) })));

    }
  },
  {
    id: 'admin.rewant.post', path: '/admin/rewant', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/rewant") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const contact = String(b.contact || "");
      if (!/^[\w@.+:-]{3,80}$/.test(contact)) return json({ error: "contact required" }, 400);
      return json(await doStub(env.CONTACT, contact + "|enam").rewantOwn(contact));

    }
  },
  {
    id: 'admin.wxrebundle.post', path: '/admin/wxrebundle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/wxrebundle") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, IM_NODE, connContactOf, connThread, connZh, json }, authorization }) => {

      const b = await req.json().catch(() => ({})), node = env.IM_NODE || IM_NODE;
      const hs = Array.isArray(b.handles) ? b.handles.map((x) => String(x).toLowerCase()) : b.all ? (await env.RL.get(`node:${node}:members`, "json").catch(() => null) || []).map((m) => m.handle).filter(Boolean) : [];
      const out = {};
      for (const h of hs.slice(0, 300)) {
        const c = await connContactOf(env, h).catch(() => null);
        if (!c || !/^web-k/.test(c)) continue;
        const room = await connThread(env, c).wxRoom().catch(() => -1);
        // b.one: one picture of their strongest cards for whoever has a message left (wxOne); else the rhythm, room for two
        if (room < (b.one ? 1 : 2)) { out[h] = { room }; continue; }
        if (b.dry) { out[h] = { room, ...b.one ? { strong: await connThread(env, c).wxStrong(c, h).catch(() => -1) } : {} }; continue; }
        out[h] = { room, sent: await (b.one ? connThread(env, c).wxOne(c, h, await connZh(env, h)) : connThread(env, c).wxBacklog(c, h, await connZh(env, h))).catch((e) => String(e?.message || e).slice(0, 120)) };
      }
      return json({ count: Object.keys(out).length, out });

    }
  },
  {
    id: 'admin.prep-offer.post', path: '/admin/prep-offer', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/prep-offer") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, FINDER, doStub, json }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const contact = String(b.contact || ""), prep = String(b.prep || "").toLowerCase(), text = String(b.text || "").trim().slice(0, 1500);
      if (!/^[\w@.+:-]{3,80}$/.test(contact) || !/^[a-z][a-z0-9-]{1,40}$/.test(prep) || !text) return json({ error: "contact, prep and text required" }, 400);
      const labels = (await doStub(env.PERSON, prep).sourcesWhole()).map((x) => String(x.label || "")).filter(Boolean).slice(0, 6);
      const t = doStub(env.CONTACT, contact + "|enam");
      await t.prepOfferSet({ prep, labels, at: Date.now() });
      return json({ ok: true, labels, via: contact.startsWith("web-") ? await t.connDeliver(contact, text, null) : await doStub(env.CONTACT, contact).send(contact, text, FINDER) });

    }
  },
  {
    id: 'admin.rekeep.post', path: '/admin/rekeep', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/rekeep") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const contact = String(b.contact || "");
      if (!/^[\w@.+:-]{3,80}$/.test(contact)) return json({ error: "contact required" }, 400);
      return json(await doStub(env.CONTACT, contact + "|enam").rekeepOwn(contact));

    }
  },
  {
    id: 'admin.link.post', path: '/admin/link', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/link") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, registry }, authorization }) => {

      const b = await req.json().catch(() => ({})), h = String(b.handle || "").toLowerCase();
      if (!/^[a-z][a-z0-9-]{2,29}$/.test(h)) return json({ error: "bad_handle" }, 400);
      if (!env.IDENTITY) return json({ error: "identity_off" }, 409);
      const r = await registry(env).call("offer", { handle: h });
      return json(r.ok ? { handle: h, code: r.code, expires: new Date(r.expiresAt).toISOString() } : { error: r.error }, r.ok ? 200 : 409);

    }
  },
  {
    id: 'admin.tgsend.post', path: '/admin/tgsend', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/tgsend") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, TG_BASE, TG_TALKS, json, tgSendWaiting }, authorization }) => {
      {
        const b = await req.json().catch(() => ({})), t = TG_TALKS.find((x) => x.id === String(b.talk || ""));
        if (!t) return json({ error: "unknown talk" }, 400);
        const k = `tgwant:${t.id}`, list = await env.RL.get(k, "json").catch(() => null) || [], url = `${TG_BASE}${t.id}.md`;
        if (b.dry) return json({ talk: t.id, waiting: list.length, url });
        const r = await tgSendWaiting(env, t);
        return r.up ? json({ talk: t.id, sent: r.sent }) : json({ error: "file not up yet", url }, 409);
      }
    }
  },
  {
    id: 'admin.servicetest.post', path: '/admin/servicetest', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/servicetest") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, jevService, json }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      try { return json(await jevService(env, b.conversation || [], String(b.text || ""))); } catch (e) { return json({ error: String(e?.message || e) }, 502); }

    }
  },
  {
    id: 'admin.testcodes.any', path: '/admin/testcodes/:code?', methods: null, auth: 'admin',
    match: url => {
      const match = url.pathname.match(/^\/admin\/testcodes(?:\/([A-Za-z0-9-]{4,40}))?$/);
      return match ? { code: match[1] } : null;
    },
    handle: async ({ request, params: { code }, dependencies: { env, doStub, json } }) => {
      const body = request.method === 'POST' ? await request.json().catch(() => ({})) : null;
      const [status, result] = await testCodesRoute(env, () => doStub(env.CONTACT, TEST_CODES_OBJECT), request.method, code, body, request.headers.get('Idempotency-Key'));
      return json(result, status);
    }
  },
  {
    id: 'admin.notify.post', path: '/admin/notify', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/notify") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, FINDER, doStub, json, wxkfJoinCall }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const contact = String(b.contact || "");
      let text = String(b.text || "").trim().slice(0, 1500);
      if (!contact || !text) return json({ error: "contact and text required" }, 400);
      const web = contact.startsWith("web-");
      if (!web && !await operatorLoopAllowed(env, contact)) return json(NOT_IN_TEST, 409);
      // review: true puts their review page's link under the text (11-05, the user: "你应该直接把 review 页面给他")
      if (b.review === true) {
        const r = await wxkfJoinCall(env, "im/review", { contact }).catch((e) => ({ error: String(e?.message || e) }));
        if (!r?.url) return json({ error: `no review link: ${r?.error || "none"}` }, 409);
        text = `${text}\n${r.url}`;
      }
      // the message asks how what they gave relates to them (andbot-join, 11-02): their next words are the answer
      if (b.relateAsk) await doStub(env.CONTACT, contact + "|enam").obSet({ relateAsk: Date.now() }).catch(() => { });
      // Production notices still count as setup activity. An operator test on staging must
      // not schedule a later nudge which would use the ordinary delivery fallback.
      if (env.RELAY_ENV !== "staging") await doStub(env.CONTACT, contact + "|enam").nudgeArm(contact).catch(() => { });
      if (web) {
        const thread = doStub(env.CONTACT, contact + "|enam");
        if (env.RELAY_ENV !== "staging") return json({ ok: true, via: await thread.connDeliver(contact, text, null) });
        // Do not fall back to older RPCs, which cannot verify private destinations.
        let via;
        try { via = await thread.operatorPrivateNotice(contact, text); }
        catch { return json({ error: "test notice unavailable" }, 503); }
        if (via === "not_in_test") return json(NOT_IN_TEST, 409);
        if (!operatorNoticeSent(via)) return json({ error: "test notice not sent" }, 503);
        return json({ ok: true, via });
      }
      return json({ ok: true, message_id: await doStub(env.CONTACT, contact).send(contact, text, FINDER) });

    }
  },
  {
    id: 'admin.matchpics.any', path: '/admin/matchpics/:key', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const mpm = p.match(/^\/admin\/matchpics\/(.+)$/);
      return (mpm) ? { mpm } : null;
    },
    handle: async ({ request: req, url, params: { mpm }, dependencies: { env, ctx, connThread, json }, authorization }) => {

      const c = decodeURIComponent(mpm[1]), t = connThread(env, c);
      if (req.method !== "POST") return json(await t.matchPicsLog());
      const b = await req.json();
      const stagingSend = b.send && env.RELAY_ENV === "staging";
      // A distinct RPC fails closed if the object is still running an older version.
      if (stagingSend) {
        try { if (await t.operatorLoopMediaAllowed() !== true) return json(NOT_IN_TEST, 409); }
        catch { return json(NOT_IN_TEST, 409); }
      }
      return json(await t.matchPics(c, { people: (b.people || []).slice(0, 4) }, async (media) => {
        if (!b.send) return media;
        if (stagingSend) return t.operatorLoopMedia(media);
        return t.loopMedia(media);
      }));

    }
  },
  {
    id: 'admin.sendtest.post', path: '/admin/sendtest', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/sendtest") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, FINDER, doStub, json }, authorization }) => {

      const b = await req.json();
      const contact = String(b.contact || "");
      if (!contact || contact.startsWith("web-")) return json({ error: "contact required" }, 400);
      const media = (Array.isArray(b.media) ? b.media : []).filter((u) => /^https:\/\//.test(u)).slice(0, 10);
      if (!await operatorLoopAllowed(env, contact)) return json(NOT_IN_TEST, 409);
      const id = await doStub(env.CONTACT, contact).send(contact, String(b.text || "").slice(0, 3800), FINDER, media);
      return json({ ok: true, message_id: id, media: media.length });

    }
  },
  {
    id: 'admin.deckfont.post', path: '/admin/deckfont/:token/:weight', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const dfp = p.match(/^\/admin\/deckfont\/([a-f0-9]{10,24})\/(300|400|700)$/);
      return (dfp) ? { dfp } : null;
    },
    handle: async ({ request: req, url, params: { dfp }, dependencies: { env, ctx, json }, authorization }) => {

      await env.RL.put(`deckfont:${dfp[1]}:${dfp[2]}`, await req.arrayBuffer(), { expirationTtl: 90 * 86400 });
      return json({ ok: true });

    }
  },
  {
    id: 'admin.photo.any', path: '/admin/photo/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const ap = p.match(/^\/admin\/photo\/([\w-]+)$/);
      return (ap) ? { ap } : null;
    },
    handle: async ({ request: req, url, params: { ap }, dependencies: { env, doStub, json }, authorization }) => {

      const h = ap[1];
      if (req.method !== "POST" && req.method !== "DELETE") return json({ handle: h, photo: await env.RL.get(`photo:meta:${h}`, "json") });
      const bytes = req.method === "POST" ? await req.arrayBuffer() : null;
      if (bytes && (bytes.byteLength < 2e3 || bytes.byteLength > 1e6)) return json({ error: "expect a JPEG of 2 KB to 1 MB" }, 400);
      const result = await doStub(env.PERSON, h).setFace(h, {
        kind: "photo", bytes, ifAbsent: req.headers.get("x-if-absent") === "1", crawlHash: req.headers.get("x-crawl-sha256"),
        photoKind: req.headers.get("x-photo-kind") || "homepage", page: req.headers.get("x-photo-page") || "",
      });
      return json(result.token ? { ...result, url: photoUrl(env, result.token) } : result);

    }
  },
  {
    id: 'admin.cards.post', path: '/admin/cards', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/cards") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, makeCards }, authorization }) => {

      return json(await makeCards(env, await req.json()));
    }
  },
  {
    id: 'admin.points.post', path: '/admin/points/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const ptm = p.match(/^\/admin\/points\/([\w-]+)$/);
      return (ptm) ? { ptm } : null;
    },
    handle: async ({ request: req, url, params: { ptm }, dependencies: { env, ctx, POINTS_SYS, find, json, textModel, wellFormed }, authorization }) => {

      const b = await req.json(), h = ptm[1].toLowerCase(), ch = await env.RL.get(`pchar:${h}`, "json"), t0 = Date.now();
      let recalled = "";
      if (b.full) {
        const f = await find(env, { query: String(b.query || ""), lang: "zh", quiet: true });
        const m = (f.material || []).find((x) => x.handle === h);
        if (m) recalled = [m.why && `Why the matcher picked them: ${m.why}`, m.evidence?.length && `Recalled from their own material for this request:\n${m.evidence.join("\n")}`, m.focus && `NeurIPS 2026: ${m.focus}`, m.seeks && `Notes:${m.seeks}`].filter(Boolean).join("\n\n");
      }
      const content = `Request: ${b.query || ""}\n\n${recalled}\n\nCharacter file:\n${ch?.text || ""}`;
      const r = await env.BIO_LLM.chat({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {}, model: textModel(env), max_tokens: 1000, messages: wellFormed([{ role: "system", content: POINTS_SYS(true) }, { role: "user", content }]) }).catch((e) => ({ error: String(e?.message || e) }));
      return json({ ms: Date.now() - t0, ok: r?.ok, status: r?.status, error: r?.error, text: r?.text, len: (r?.text || "").length, recalled_len: recalled.length, recalled: recalled.slice(0, 3000) });

    }
  },
  {
    id: 'admin.identity.any', path: '/admin/identity/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const idm = p.match(/^\/admin\/identity\/([\w-]+)$/);
      return (idm) ? { idm } : null;
    },
    handle: async ({ request: req, url, params: { idm }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json({ handle: idm[1], ...(await doStub(env.PERSON, idm[1].toLowerCase()).identity()) });
    }
  },
  {
    id: 'admin.figlib.any', path: '/admin/figlib/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const flm = p.match(/^\/admin\/figlib\/([\w-]+)$/);
      return (flm) ? { flm } : null;
    },
    handle: async ({ request: req, url, params: { flm }, dependencies: { env, ctx, FIG_TYPES, doStub, embedDocs, figCheck, figText, figWho, json }, authorization }) => {

      const h = flm[1].toLowerCase(), stub = doStub(env.PERSON, h);
      if (req.method === "GET") return json(await stub.figList());
      // DELETE ?ids=a,b removes only those (11-03: a library cleaned of what is not their own work)
      if (req.method === "DELETE" && url.searchParams.get("ids")) {
        const ids = await stub.figDelete(url.searchParams.get("ids").split(",").map((x) => x.trim()).filter(Boolean));
        for (const id of ids) { await env.RL.delete(`figimg:${h}:${id}`); await env.RL.delete(`figgif:${h}:${id}`); }
        const base = await env.RL.get(`pfig:${h}`, "json").catch(() => null);
        if (base && ids.includes(base.id)) await env.RL.delete(`pfig:${h}`);
        return json({ handle: h, removed: ids, base_removed: !!(base && ids.includes(base.id)) });
      }
      if (req.method === "DELETE") {
        const ids = await stub.figReset();
        for (const id of ids) { await env.RL.delete(`figimg:${h}:${id}`); await env.RL.delete(`figgif:${h}:${id}`); }
        return json({ handle: h, cleared: ids.length });
      }
      if (req.method === "POST") {
        const b = await req.json();
        const jpg = Uint8Array.from(atob(String(b.jpg || "")), (c) => c.charCodeAt(0));
        if (jpg.length < 2e3 || jpg.length > 4e6) return json({ error: "expect a JPEG of 2 KB to 4 MB" }, 400);
        const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", jpg))].slice(0, 6).map((x) => x.toString(16).padStart(2, "0")).join("");
        const crawlHash = /^[a-f0-9]{64}$/.test(b.crawl_sha256 || "") ? b.crawl_sha256 : "";
        if ((await stub.figList()).some((x) => x.id === id || (crawlHash && x.crawl_sha256 === crawlHash))) return json({ id, dup: true });
        // a record judged before (b.record: restoring what was removed on 11-03) needs no second look
        const v = b.record && b.record.type ? { ...b.record, terms: b.record.terms || [], what: b.record.shows || "", keep: FIG_TYPES.includes(b.record.type) } : await figCheck(env, b.thumb || b.jpg, { ...b, who: b.who || await figWho(env, h) });
        if (!v.keep) return json({ id, keep: false, rejected: true, type: v.type, what: v.what || "" });
        const gif = b.gif ? Uint8Array.from(atob(String(b.gif)), (c) => c.charCodeAt(0)) : null;
        await env.RL.put(`figimg:${h}:${id}`, jpg);
        if (gif && gif.length < 2e7) await env.RL.put(`figgif:${h}:${id}`, gif);
        const entry = { id, src: String(b.src || "").slice(0, 400), label: String(b.label || "").slice(0, 160), kind: String(b.kind || "").slice(0, 20), type: v.type, title: String(v.title || "").slice(0, 120), project: String(v.project || "").slice(0, 120), shows: String(v.shows || v.what || "").slice(0, 300), claim: String(v.claim || "").slice(0, 300), terms: v.terms || [], who: v.who || [], is_self: !!v.is_self, cue: v.cue || "", caption: String(b.caption || "").slice(0, 500), page: String(b.page || "").slice(0, 200), what: String(v.what || "").slice(0, 300), w: +b.w || 0, h: +b.h || 0, gif: !!(gif && gif.length < 2e7), at: (/* @__PURE__ */ new Date()).toISOString() };
        if (crawlHash) entry.crawl_sha256 = crawlHash;
        const [vec] = await embedDocs(env, [figText(entry)]);
        return json({ ...entry, keep: true, ...(await stub.figAdd(entry, vec)) });
      }

    }
  },
  {
    id: 'admin.figaudit.post', path: '/admin/figaudit/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const fam = p.match(/^\/admin\/figaudit\/([\w-]+)$/);
      return (fam) ? { fam } : null;
    },
    handle: async ({ request: req, url, params: { fam }, dependencies: { env, ctx, FIG_SYS, FIG_TYPES, bioJSON, doStub, embedDocs, figText, figWho, json, shape, textModel }, authorization }) => {

      const h = fam[1].toLowerCase(), stub = doStub(env.PERSON, h), lib = await stub.figList(), who = await figWho(env, h);
      if (!lib.length) return json({ handle: h, before: 0, verdicts: [] });
      const rows = lib.map((x) => `${x.id} | from: ${String(x.label || "").slice(0, 100)} (${String(x.src || "").slice(0, 120)}) | ${x.title || ""} | shows: ${String(x.shows || x.what || "").slice(0, 240)}${x.claim ? ` | claim: ${String(x.claim).slice(0, 160)}` : ""}${x.caption ? ` | caption: ${String(x.caption).slice(0, 120)}` : ""}`);
      let j;
      try {
        j = await bioJSON(env, {
          model: url.searchParams.get("model") || textModel(env), max_tokens: 6000, messages: [
            { role: "system", content: `${FIG_SYS.split("Also (English")[0]}\nYou are given the records of figures already in this person's library, not the images. For each, give its type, who is shown, is_self and cue by the rule above.\nOutput ONLY JSON {"figs": [{"id": "...", "type": "...", "who": ["..."], "is_self": false, "cue": "..."}]}` },
            { role: "user", content: `Whose library: ${who}\n\nFigures:\n${rows.join("\n")}` }
          ]
        }, { tag: "figaudit", ms: 12e4, schema: shape({ figs: [{ id: "string", type: "string", who: ["string"], is_self: "boolean", cue: "string" }] }) });
      } catch (e) { return json({ handle: h, error: String(e?.message || e) }, 502); }
      const by = new Map((j.figs || []).map((f) => [String(f.id), f]));
      const verdicts = lib.map((x) => { const f = by.get(x.id) || {}; return { id: x.id, title: x.title || "", shows: String(x.shows || x.what || "").slice(0, 200), src: x.src || "", type: f.type || "unjudged", who: Array.isArray(f.who) ? f.who.map(String).slice(0, 8) : [], is_self: !!f.is_self, cue: String(f.cue || "").slice(0, 160) }; });
      const drop = verdicts.filter((v) => v.type === "others_post" || v.type === "junk").map((v) => v.id);
      let removed = [], updated = 0, base_removed = false;
      if (url.searchParams.get("apply") === "1") {
        for (const v of verdicts) {
          if (!FIG_TYPES.includes(v.type)) continue;
          const x = lib.find((y) => y.id === v.id), { indexed, ...old } = x, entry = { ...old, type: v.type, who: v.who, is_self: v.is_self, cue: v.cue };
          const [vec] = await embedDocs(env, [figText(entry)]);
          await stub.figUpdate(entry, vec); updated++;
        }
        if (drop.length) {
          removed = await stub.figDelete(drop);
          for (const id of removed) { await env.RL.delete(`figimg:${h}:${id}`); await env.RL.delete(`figgif:${h}:${id}`); }
          const base = await env.RL.get(`pfig:${h}`, "json").catch(() => null);
          if (base && removed.includes(base.id)) { await env.RL.delete(`pfig:${h}`); base_removed = true; }
        }
      }
      const types = {}; for (const v of verdicts) if (!drop.includes(v.id)) types[v.type] = (types[v.type] || 0) + 1;
      return json({ handle: h, who, before: lib.length, drop: drop.length, after: lib.length - removed.length, removed: removed.length, updated, types, base_removed, verdicts });

    }
  },
  {
    id: 'admin.figindex.post', path: '/admin/figindex/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const fxm = p.match(/^\/admin\/figindex\/([\w-]+)$/);
      return (fxm) ? { fxm } : null;
    },
    handle: async ({ request: req, url, params: { fxm }, dependencies: { env, ctx, b64, doStub, embedDocs, figCheck, figText, json }, authorization }) => {

      const h = fxm[1].toLowerCase(), stub = doStub(env.PERSON, h), limit = +(url.searchParams.get("limit") || 20), force = url.searchParams.get("force") === "1";
      const todo = (await stub.figList()).filter((x) => force || !x.title || !x.indexed);
      let done = 0, failed = 0;
      for (const x of todo.slice(0, limit)) {
        try {
          const buf = await env.RL.get(`figimg:${h}:${x.id}`, "arrayBuffer");
          if (!buf) { failed++; continue; }
          const v = await figCheck(env, b64(buf), x);
          const { indexed, ...old } = x;
          const entry = { ...old, type: v.type === "junk" ? old.type || "work" : v.type, title: String(v.title || "").slice(0, 120), project: String(v.project || "").slice(0, 120), shows: String(v.shows || v.what || old.what || "").slice(0, 300), claim: String(v.claim || "").slice(0, 300), terms: v.terms || [], what: String(v.what || old.what || "").slice(0, 300) };
          const [vec] = await embedDocs(env, [figText(entry)]);
          await stub.figUpdate(entry, vec); done++;
        } catch (e) { failed++; }
      }
      return json({ handle: h, done, failed, remaining: Math.max(0, todo.length - limit) });

    }
  },
  {
    id: 'admin.streamtest.post', path: '/admin/streamtest', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/streamtest") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, textModel }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      const stream = env.BIO_LLM.chatStream({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {}, messages: [{ role: "user", content: String(b.q || "Say hello in five words.") }], max_tokens: +b.max || 60, model: textModel(env), end_marker: true });
      let raw = "";
      for await (const chunk of modelStreamChunks(stream)) raw += chunk;
      return json({ tail: raw.slice(-60).replace(/\u0000/g, "\\0"), length: raw.length });

    }
  },
  {
    id: 'admin.grep.any', path: '/admin/grep/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const grm = p.match(/^\/admin\/grep\/([\w-]+)$/);
      return (grm) ? { grm } : null;
    },
    handle: async ({ request: req, url, params: { grm }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json(await doStub(env.PERSON, grm[1].toLowerCase()).textSearch(url.searchParams.get("q") || "", +(url.searchParams.get("k") || 20)));
    }
  },
  {
    id: 'admin.resume.post', path: '/admin/resume', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/resume") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, resumeText }, authorization }) => {

      const b = await req.json();
      return json({ text: await resumeText(env, b.messages || [], String(b.sofar || ""), 700, true, b.model) });

    }
  },
  {
    id: 'admin.figpick.post', path: '/admin/figpick/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const fpm = p.match(/^\/admin\/figpick\/([\w-]+)$/);
      return (fpm) ? { fpm } : null;
    },
    handle: async ({ request: req, url, params: { fpm }, dependencies: { env, ctx, json, pickFigures }, authorization }) => {

      const b = await req.json();
      return json(await pickFigures(env, fpm[1].toLowerCase(), String(b.question || ""), String(b.answer || ""), { aid: String(b.aid || "") }));

    }
  },
  {
    id: 'admin.figimg.any', path: '/admin/figimg/:handle/:figure.:format', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const fim = p.match(/^\/admin\/figimg\/([\w-]+)\/([a-f0-9]{12})\.(jpg|gif)$/);
      return (fim) ? { fim } : null;
    },
    handle: async ({ request: req, url, params: { fim }, dependencies: { env, ctx, json }, authorization }) => {

      const f = await env.RL.get(`${fim[3] === "gif" ? "figgif" : "figimg"}:${fim[1]}:${fim[2]}`, "arrayBuffer");
      return f ? new Response(f, { headers: { "content-type": fim[3] === "gif" ? "image/gif" : "image/jpeg" } }) : json({ error: "not found" }, 404);

    }
  },
  {
    id: 'admin.endpoint.any', path: '/admin/endpoint/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const epm = p.match(/^\/admin\/endpoint\/([\w-]+)$/);
      return (epm) ? { epm } : null;
    },
    handle: async ({ request: req, url, params: { epm }, dependencies: { env, ctx, ENDPOINT_PROTOCOLS, json, withTimeout }, authorization }) => {

      const h = epm[1].toLowerCase();
      if (req.method === "DELETE") { await env.RL.delete(`endpoint:${h}`); return json({ handle: h, endpoint: null }); }
      if (req.method === "PUT") {
        const b = await req.json();
        if (!/^https:\/\//.test(String(b.url || "")) || !ENDPOINT_PROTOCOLS.includes(b.protocol)) return json({ error: `need an https url and a protocol: ${ENDPOINT_PROTOCOLS.join(", ")}` }, 400);
        const ep = { url: String(b.url), protocol: b.protocol, ...b.system ? { system: String(b.system).slice(0, 2e4) } : {}, ...b.system_extra ? { system_extra: String(b.system_extra).slice(0, 2e3) } : {}, ...b.system_from?.url ? { system_from: { url: String(b.system_from.url), var: String(b.system_from.var || "SYSTEM_PROMPT") } } : {}, ...b.model ? { model: String(b.model) } : {}, ...b.max_tokens ? { max_tokens: +b.max_tokens } : {}, ...b.timeout_ms ? { timeout_ms: +b.timeout_ms } : {}, ...b.cards === false ? { cards: false } : {}, ...b.site ? { site: String(b.site) } : {}, at: (/* @__PURE__ */ new Date()).toISOString() };
        await env.RL.put(`endpoint:${h}`, JSON.stringify(ep));
        // the bot's own colour for its cards: given, or read from its page (theme-color, else an accent CSS variable)
        let accent = /^#[0-9a-f]{6}$/i.test(b.accent || "") ? b.accent : "";
        if (!accent && ep.site) {
          const html = await withTimeout(fetch(ep.site, { headers: { "user-agent": "Mozilla/5.0 and.bot" } }), 1e4, "site").then((r) => r.ok ? r.text() : "").catch(() => "");
          accent = (html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{6})/i) || html.match(/--(?:accent|primary|brand|theme)(?:-color)?\s*:\s*(#[0-9a-f]{6})\b/i) || [])[1] || "";
        }
        if (accent) await env.RL.put(`accent:${h}`, accent.toLowerCase());
        return json({ handle: h, endpoint: ep, accent: accent || null });
      }
      return json({ handle: h, endpoint: await env.RL.get(`endpoint:${h}`, "json") });

    }
  },
  {
    id: 'admin.pronoun.any', path: '/admin/pronoun/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pnm = p.match(/^\/admin\/pronoun\/([\w-]+)$/);
      return (pnm) ? { pnm } : null;
    },
    handle: async ({ request: req, url, params: { pnm }, dependencies: { env, ctx, json, pronounOf }, authorization }) => {

      const h = pnm[1].toLowerCase();
      if (req.method === "DELETE") { await env.RL.delete(`pronoun:${h}`); return json({ handle: h, pronoun: null }); }
      if (req.method === "PUT") { const b = await req.json(); if (!b.zh) return json({ error: "need zh (and en)" }, 400); const v = { zh: String(b.zh).slice(0, 4), en: String(b.en || "").slice(0, 12), basis: String(b.basis || "confirmed by the network operator").slice(0, 120), at: (/* @__PURE__ */ new Date()).toISOString() }; await env.RL.put(`pronoun:${h}`, JSON.stringify(v)); return json({ handle: h, pronoun: v }); }
      return json({ handle: h, pronoun: await pronounOf(env, h) });

    }
  },
  {
    id: 'admin.topictest.post', path: '/admin/topictest', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/topictest") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, jevTopic, json, recentRounds }, authorization }) => {

      const b = await req.json(), pool = await env.RL.get("dir", "json") || [], t0 = Date.now();
      try { const rounds = recentRounds(b.route?.log || [], pool); return json({ ms: Date.now() - t0, goes_on: await jevTopic(env, String(b.text || ""), rounds), rounds, ms_total: Date.now() - t0 }); } catch (e) { return json({ error: String(e?.message || e) }, 500); }

    }
  },
  {
    id: 'admin.lookpick.post', path: '/admin/lookpick', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/lookpick") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, jevPick, json }, authorization }) => {

      const b = await req.json();
      try { return json(await jevPick(env, String(b.question || ""), String(b.asked || "").toLowerCase(), (b.others || []).map((h) => String(h).toLowerCase()), b.conversation || [], b.split !== false)); } catch (e) { return json({ error: String(e?.message || e) }, 500); }

    }
  },
  {
    id: 'admin.llmprobe.post', path: '/admin/llmprobe', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/llmprobe") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, llm }, authorization }) => {

      const b = await req.json(), t0 = Date.now();
      try { return json({ ms: Date.now() - t0, text: await llm(env, [{ role: "user", content: String(b.q || "Which model are you? Reply with only your model name and version.") }], 200, false, String(b.model || ""), true) }); } catch (e) { return json({ error: String(e?.message || e) }, 500); }

    }
  },
  {
    id: 'admin.expand.post', path: '/admin/expand', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/expand") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, expandNeed, json, looseJSON }, authorization }) => {

      const b = await req.json(), t0 = Date.now();
      try { return json({ ms: Date.now() - t0, ...await expandNeed(env, String(b.query || ""), b.model || null, looseJSON), ms_total: Date.now() - t0 }); } catch (e) { return json({ ms: Date.now() - t0, error: String(e?.message || e) }, 500); }

    }
  },
  {
    id: 'admin.digest.get', path: '/admin/digest/:handle', methods: ["GET"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const dgm = p.match(/^\/admin\/digest\/([\w-]+)$/);
      return (dgm) ? { dgm } : null;
    },
    handle: async ({ request: req, url, params: { dgm }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json(await doStub(env.PERSON, dgm[1].toLowerCase()).digest());
    }
  },
  {
    id: 'admin.catalog.any', path: '/admin/catalog/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const ctm = p.match(/^\/admin\/catalog\/([\w-]+)$/);
      return (ctm) ? { ctm } : null;
    },
    handle: async ({ request: req, url, params: { ctm }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      return json(await doStub(env.PERSON, ctm[1].toLowerCase()).catalog(req.method === "POST", url.searchParams.get("dry") === "1"));
    }
  },
  {
    id: 'admin.evalprompt.post', path: '/admin/evalprompt/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const evm = p.match(/^\/admin\/evalprompt\/([\w-]+)$/);
      return (evm) ? { evm } : null;
    },
    handle: async ({ request: req, url, params: { evm }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const b = await req.json(); return json(await doStub(env.PERSON, evm[1].toLowerCase()).evalPrompts(String(b.question || ""), b.kind));
    }
  },
  {
    id: 'admin.harness.post', path: '/admin/harness', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/harness") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, connThread, json }, authorization }) => {

      if (env.RELAY_ENV !== "staging") return json({ error: "test_only" }, 403);
      const b = await req.json().catch(() => ({})), c = String(b.contact || "");
      if (!/^[\w@.+:|-]{3,80}$/.test(c)) return json({ error: "bad_contact" }, 400);
      return json(await connThread(env, c).hSet(b.on !== false));

    }
  },
  {
    id: 'admin.routetest.post', path: '/admin/routetest', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/routetest") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, json, routerModel }, authorization }) => {

      const b = await req.json(), pool = await env.RL.get("dir", "json") || [];
      const me = b.me ? { handle: b.me, name: pool.find((a) => a.handle === b.me)?.name || b.me, affiliation: pool.find((a) => a.handle === b.me)?.affiliation || "" } : null;
      const t0 = Date.now();
      try {
        const st = doStub(env.CONTACT, `routetest:${Math.floor(Math.random() * 8)}`);
        const d = /typesafe\/jev/.test(b.model || "") ? await st.jevDecide(String(b.text || ""), b.route || { log: [] }, pool, me, b.model) : await st.decide(String(b.text || ""), null, b.route || { log: [] }, pool, me, b.model === "hybrid" ? null : b.model || null, +b.max_tokens || 400);
        return json({ ms: Date.now() - t0, model: b.model || routerModel(env), decision: d });
      } catch (e) { return json({ ms: Date.now() - t0, model: b.model, error: String(e?.message || e) }, 500); }

    }
  },
  {
    id: 'admin.evaljudge.post', path: '/admin/evaljudge', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/evaljudge") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, llm, looseJSON }, authorization }) => {

      const b = await req.json();
      const t = await llm(env, [{ role: "system", content: `You judge which of two chat replies sounds more like one specific person answering for themself. You get what is known about the person (their voice card, measured from their own posts, if they have one, and their roles), the question, and replies A and B. Judge only voice and individuality: does it sound like this particular person (tone, rhythm, how they open, what they care about, register fitting their roles), or like a generic assistant? Ignore which is longer. Output ONLY JSON {"more_like":"A|B|same","a":1-5,"b":1-5,"generic_a":true|false,"generic_b":true|false,"why":"one sentence"}` }, { role: "user", content: `PERSON: ${b.name}\nRoles: ${b.roles || "-"}\nVoice card: ${b.card || "(none: no sample of their own conversational writing)"}\n\nQUESTION: ${b.question}\n\nREPLY A:\n${b.a}\n\nREPLY B:\n${b.b}` }], 300).catch(() => "{}");
      try { return json(looseJSON(t)); } catch { return json({ error: t.slice(0, 200) }); }

    }
  },
  {
    id: 'admin.prompt.any', path: '/admin/prompt/:handle', methods: null, auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const prm = p.match(/^\/admin\/prompt\/([\w-]+)$/);
      return (prm) ? { prm } : null;
    },
    handle: async ({ request: req, url, params: { prm }, dependencies: { env, ctx, doStub, json }, authorization }) => {

      const st = doStub(env.PERSON, prm[1].toLowerCase());
      if (req.method === "PUT") return json(await st.setOwnerNotes(String((await req.json()).text || "")));
      if (req.method === "DELETE") return json(await st.setOwnerNotes(""));
      return json(await st.selfPrompt(req.method === "POST"));

    }
  },
  {
    id: 'admin.look.post', path: '/admin/look/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const lkm = p.match(/^\/admin\/look\/([\w-]+)$/);
      return (lkm) ? { lkm } : null;
    },
    handle: async ({ request: req, url, params: { lkm }, dependencies: { env, ctx, json, makeLook }, authorization }) => {

      return json(await makeLook(env, lkm[1].toLowerCase()));
    }
  },
  {
    id: 'admin.looks.post', path: '/admin/looks', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/looks") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json }, authorization }) => {

      const out = {};
      let cursor = void 0, seen = 0;
      do {
        const l = await env.RL.list({ prefix: "look:", cursor });
        for (const k of l.keys) { seen++; const v = await env.RL.get(k.name, "json"); if (v && /^(woman|man)$/.test(v.presents)) out[k.name.slice(5)] = v.presents; }
        cursor = l.list_complete ? void 0 : l.cursor;
      } while (cursor);
      await env.RL.put("dir:look", JSON.stringify(out));
      const idn = await env.RL.get("dir:identity", "json") || {};
      const both = Object.keys(out).filter((h) => idn[h]?.gender);
      const agree = both.filter((h) => (idn[h].gender === "female") === (out[h] === "woman")).length;
      return json({ read: seen, decided: Object.keys(out).length, with_written_gender: both.length, agree_with_written: agree });

    }
  },
  {
    id: 'admin.generic.post', path: '/admin/generic/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pgm = p.match(/^\/admin\/generic\/([\w-]+)$/);
      return (pgm) ? { pgm } : null;
    },
    handle: async ({ request: req, url, params: { pgm }, dependencies: { env, ctx, json, makeGeneric }, authorization }) => {

      return json(await makeGeneric(env, pgm[1].toLowerCase()));
    }
  },
  {
    id: 'admin.personal.post', path: '/admin/personal/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pcp = p.match(/^\/admin\/personal\/([\w-]+)$/);
      return (pcp) ? { pcp } : null;
    },
    handle: async ({ request: req, url, params: { pcp }, dependencies: { env, ctx, json, makePersonal }, authorization }) => {

      return json(await makePersonal(env, pcp[1].toLowerCase()));
    }
  },
  {
    id: 'admin.eval-judge.post', path: '/admin/eval-judge', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/eval-judge") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, json, llmJSON }, authorization }) => {

      const b = await req.json().catch(() => ({})), q = String(b.query || "").slice(0, 400), ps = (Array.isArray(b.people) ? b.people : []).slice(0, 25);
      if (!q || !ps.length) return json({ error: "query and people required" }, 400);
      const sys = `You judge a people search at a research conference. For the request and each person, answer from what their own material below says, never from guesses about their name, school or field: "yes" when it states they fit the request (the topic, hobby, place, school, what they seek or offer, their stage), "partial" when it states something close, "no" otherwise. Quote the words that decide it (at most 20 words), "" for no. Output ONLY JSON {"people":[{"handle":"…","v":"yes"|"partial"|"no","quote":"…"}]}, every person once.`;
      const user = `Request: ${q}\n\n${ps.map((x) => `@${String(x.handle || "")}\n${String(x.text || "").slice(0, 2600)}`).join("\n\n---\n\n")}`;
      const r = await llmJSON(env, [{ role: "system", content: sys }, { role: "user", content: user }], { max: 3000, tag: "eval-judge" }).catch((e) => ({ error: String(e?.message || e) }));
      return json(r);

    }
  },
  {
    id: 'admin.relabel-items.post', path: '/admin/relabel-items', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/relabel-items") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, ITEM_DIMS, json, llmJSON }, authorization }) => {

      const b = await req.json().catch(() => ({})), it = (Array.isArray(b.items) ? b.items : []).slice(0, 60);
      if (!it.length) return json({ error: "items required" }, 400);
      const sys = `You re-sort items extracted from a person's own pages. Each item was filed as "credential" before the dimensions below existed. Put each into exactly one of these dimensions, defined as:\naward: ${ITEM_DIMS.award}\nexperience: ${ITEM_DIMS.experience}\ncredential: ${ITEM_DIMS.credential}\nWhen the item's quote holds two of these facts (a degree and a GPA, say), split it: one part per fact, each with its own text and the part of the quote that states it, copied exactly. Otherwise keep one part with the item's text and quote unchanged, in the dimension its main fact belongs to. Output ONLY JSON {"items":[{"i":<i>,"parts":[{"dim":"award|experience|credential","text":"…","quote":"…"}]}]}, every item once.`;
      const user = it.map((x) => JSON.stringify({ i: x.i, text: String(x.text || "").slice(0, 400), quote: String(x.quote || "").slice(0, 600) })).join("\n");
      const r = await llmJSON(env, [{ role: "system", content: sys }, { role: "user", content: user }], { max: 6000, tag: "relabel-items" }).catch((e) => ({ error: String(e?.message || e) }));
      return json(r);

    }
  },
  {
    id: 'admin.people-schema.post', path: '/admin/people-schema', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/people-schema") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, PEOPLE_SCHEMA, json }, authorization }) => {

      if (!env.PEOPLE_DB) return json({ error: "people index not bound" }, 501);
      await env.PEOPLE_DB.batch(PEOPLE_SCHEMA.map((s) => env.PEOPLE_DB.prepare(s)));
      const n = await env.PEOPLE_DB.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT handle) AS people FROM people_items").first();
      return json({ ok: true, items: n?.n || 0, people: n?.people || 0 });

    }
  },
  {
    id: 'admin.people-items.post', path: '/admin/people-items', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/people-items") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, PeopleInputError, dropPersonItems, json, writePerson }, authorization }) => {

      if (!env.PEOPLE_DB || !env.PEOPLE_VEC) return json({ error: "people index not bound" }, 501);
      const b = await req.json().catch(() => null);
      if (b && Object.hasOwn(b, "drop")) {
        try { return json(await dropPersonItems(env, b.drop?.handle, b.drop)); }
        catch (e) { if (e instanceof PeopleInputError) return json({ error: e.message }, 400); throw e; }
      }
      if (!Array.isArray(b?.people)) return json({ error: "people must be an array" }, 400);
      const out = [];
      for (const person of b.people.slice(0, 20)) {
        try {
          if (person?.error) throw new PeopleInputError("cannot import a failed extraction");
          const active = typeof person?.active === "boolean" ? person.active : undefined;
          // Pre-revision extraction exports need a fresh read. Direct, operator-authored items keep their existing format.
          const extracted = person?.model !== undefined || person?.used !== undefined || (Array.isArray(person?.items) && person.items.some((i) => i?.src_hash));
          const sourceRevision = extracted ? person.sourceRevision ?? null : person?.sourceRevision;
          out.push(await writePerson(env, person?.handle, person?.items, { active, checkOwner: true, sourceRevision }));
        } catch (e) {
          out.push({ handle: person?.handle ?? null, error: String(e?.message || e) });
        }
      }
      return json({ people: out });

    }
  },
  {
    id: 'admin.find-compare.post', path: '/admin/find-compare', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/find-compare") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, find, indexOn, json }, authorization }) => {

      const b = await req.json().catch(() => ({}));
      // Request-body options choose business behavior only after the admin guard.
      if (b.stack === true) {
        const base = { filters: b.filters || null, shortlistOnly: true };
        const t0 = Date.now(), old = await find({ ...env, FIND_INDEX: "", FIND_STACK: "" }, { query: String(b.query || ""), flags: base }), t1 = Date.now();
        // quiet_ok: test accounts among the candidates too (an eval with sim profiles; admin only)
        const neu = await find(env, { query: String(b.query || ""), flags: { ...base, stack: true, parts: b.parts || [], indexAll: b.all !== false, ...b.quiet_ok === true ? { quietOk: true } : {}, ...b.recall === "all" || b.recall === "side" ? { recall: b.recall } : {}, ...env.RELAY_ENV === "staging" && typeof b.rare === "boolean" ? { rare: b.rare } : {}, ...env.RELAY_ENV === "staging" && typeof b.unfit === "boolean" ? { unfit: b.unfit } : {}, ...env.RELAY_ENV === "staging" && typeof b.pvec === "boolean" ? { pvec: b.pvec } : {}, ...env.RELAY_ENV === "staging" && (b.rerank === "jev" || b.rerank === "sonnet" || b.rerank === "bge") ? { rerank: b.rerank, ...+b.jev_n >= 1 && +b.jev_n <= 30 ? { jevN: Math.floor(+b.jev_n) } : {}, ...b.jev_kind === "grade" || b.jev_kind === "side" ? { jevKind: b.jev_kind } : {}, ...b.jev_ask === "raw" ? { jevAsk: "raw" } : {} } : {}, ...b.meal ? { meal: String(b.meal) } : {}, ...b.cuisine ? { cuisine: String(b.cuisine) } : {}, ...b.tie ? { tieHandle: String(b.tie) } : {} } });
        return json({ old: { ...old, ms: t1 - t0 }, new: { ...neu, ms: Date.now() - t1 } });
      }
      const flags = { filters: b.filters || null, facets: b.facets || [], keywords: b.keywords || [], shortlistOnly: true, indexAll: b.all !== false };
      const t0 = Date.now(), old = await find({ ...env, FIND_INDEX: "", FIND_STACK: "" }, { query: String(b.query || ""), flags }), t1 = Date.now();
      const on = { ...env, FIND_INDEX: "on", FIND_STACK: "" }, neu = indexOn(on) ? await find(on, { query: String(b.query || ""), flags }) : null;
      return json({ old: { ...old, ms: t1 - t0 }, new: neu ? { ...neu, ms: Date.now() - t1 } : { error: "people index not bound" } });

    }
  },
  {
    id: 'admin.dir-life.post', path: '/admin/dir-life', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/dir-life") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, doStub, embedDocs, json, lifeKey, lifeOf }, authorization }) => {

      const b = await req.json().catch(() => ({})), n = Math.min(300, Math.max(1, +b.n || 200));
      const all = await readDirectorySnapshot(env) || [];
      const todo = all.map((e) => ({ e, t: lifeOf(e) })).filter((x) => x.t && x.e.lk !== lifeKey(x.t));
      const go = todo.slice(0, n), items = [];
      for (let i = 0; i < go.length; i += 100) {
        const vs = await embedDocs(env, go.slice(i, i + 100).map((x) => x.t));
        vs.forEach((v, j) => { const x = go[i + j]; if (v?.length) items.push({ handle: x.e.handle, lk: lifeKey(x.t), lvec: Array.from(v) }); });
      }
      const done = items.length ? await doStub(env.PERSON, "_registry").registryEdit("life", { items }) : 0;
      return json({ with_life: all.filter((e) => lifeOf(e)).length, made: done, left: Math.max(0, todo.length - done) });

    }
  },
  {
    // life lines that only say what is not known (11-27, the user's true-state rule: sparse stays empty, never padded; the
    // eval found "No hobbies, pets … in their material" counted as something said about their life): a model keeps every
    // stated fact word for word and drops only sentences about what is missing; '' when nothing is left. dry (the default)
    // reports what would change; write sets the directory entry and the person's digest, then /admin/dir-life remakes
    // the life vectors of lines that changed
    id: 'admin.life-clean.post', path: '/admin/life-clean', methods: ["POST"], auth: 'admin',
    match: (url) => url.pathname === "/admin/life-clean" ? {} : null,
    handle: async ({ request: req, dependencies: { env, doStub, json, llmJSON, lifeOf } }) => {
      const b = await req.json().catch(() => ({})), dry = b.write !== true;
      const all = (await readDirectorySnapshot(env) || []).filter((e) => lifeOf(e));
      const from = Math.max(0, +b.from || 0), n = Math.min(400, Math.max(1, +b.n || 200)), go = all.slice(from, from + n);
      const SYS = "Each line below is what a person's own material shows about their life outside work. Rewrite each line keeping every stated fact exactly as written, and remove only (a) the sentences or clauses that say something is missing, unknown or not mentioned (e.g. 'No hobbies, pets or travel in their material', 'Nothing else about hobbies'), and (b) guesses drawn from a name, an origin or an affiliation rather than stated by the person (e.g. 'Chinese name suggests Mandarin'). If nothing stated remains, return ''. Never add, infer or reword facts. Output ONLY JSON {\"lines\":{\"<handle>\":\"<line>\"}} with every handle.";
      const changed = [], errs = [];
      for (let i = 0; i < go.length; i += 40) {
        const batch = go.slice(i, i + 40);
        const j = await llmJSON(env, [{ role: "system", content: SYS }, { role: "user", content: batch.map((e) => `@${e.handle}: ${lifeOf(e)}`).join("\n") }], { tag: "life-clean", max: 4000, model: env.LIFE_CLEAN_MODEL || "anthropic/claude-haiku-5.5", tries: 2 }).catch((e) => (errs.push(String(e?.message || e).slice(0, 120)), null));
        const L = j?.lines && typeof j.lines === "object" ? j.lines : {};
        for (const e of batch) {
          const v = L[e.handle] ?? L[`@${e.handle}`];
          if (typeof v !== "string") continue;
          const now = lifeOf(e), next = v.trim();
          // only ever shorter: a model that adds words is not taken
          if (next !== now && next.length < now.length) changed.push({ handle: e.handle, from: now, to: next });
        }
      }
      let written = 0, digests = 0;
      if (!dry && changed.length) {
        const byH = new Map(all.map((e) => [e.handle, e]));
        written = await doStub(env.PERSON, "_registry").registryEdit("blurbs", { items: changed.map((c) => ({ handle: c.handle, blurb: withLife(byH.get(c.handle).blurb, c.to) })) });
        for (const c of changed) if (await doStub(env.PERSON, c.handle).setLife(c.to).catch(() => false)) digests++;
      }
      return json({ dry, with_life: all.length, from, n: go.length, next: from + n < all.length ? from + n : null, changed: changed.length, emptied: changed.filter((c) => !c.to).length, written, digests, errors: errs, sample: changed.slice(0, b.sample ?? 8) });
    }
  },
  {
    id: 'admin.attrs.post', path: '/admin/attrs', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/admin/attrs") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, buildAttrs, json, llmJSON }, authorization }) => {

      const b = await req.json().catch(() => ({})), all = await readDirectorySnapshot(env) || [];
      // handles: [..] remakes just those people (with force), e.g. after a field count found some written wrong
      if (Array.isArray(b.handles)) { const want = new Set(b.handles.slice(0, 120).map((h) => String(h).toLowerCase())); const es = all.filter((e) => want.has(e.handle)); return json({ handles: es.length, total: all.length, ...await buildAttrs(env, es.map(({ vec: _v, ...e }) => e), b.force === true, llmJSON) }); }
      const from = Math.max(0, +b.from || 0), n = Math.min(120, Math.max(1, +b.n || 40));
      return json({ from, n, total: all.length, next: from + n < all.length ? from + n : null, ...await buildAttrs(env, all.slice(from, from + n).map(({ vec: _v, ...e }) => e), b.force === true, llmJSON) });

    }
  },
  {
    id: 'admin.pcard.post', path: '/admin/pcard/:handle', methods: ["POST"], auth: 'admin',
    match: (url, req, { env }) => {
      const p = url.pathname; const pcm = p.match(/^\/admin\/pcard\/([\w-]+)$/);
      return (pcm) ? { pcm } : null;
    },
    handle: async ({ request: req, url, params: { pcm }, dependencies: { env, ctx, json, makeCharacter }, authorization }) => {

      return json(await makeCharacter(env, pcm[1].toLowerCase()));
    }
  },
];
export function matchAdminToolsHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
