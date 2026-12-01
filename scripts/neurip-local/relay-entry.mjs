// LOCAL ONLY, NEVER DEPLOY. The relay as production runs it (relink-relay/live/index.js), plus two routes for a local
// stack: /__local/seed writes the fictional fixture through the relay's own objects, /__local/session makes a browser
// session that owns the fixture's bot. Both answer only when LOCAL_DEV = "on" (relay.local.toml) and only to the local
// site Worker, which strips /api/__local/ from browsers (site-entry.mjs).
import relay, { AgendaHook, ContactThread, IdentityRegistry, PersonAgent, RateCount } from "../../relink-relay/live/index.js";
import { connPair } from "../../relink-relay/live/network/connection.js";
import { CONNECTIONS, OWNER, PEOPLE, VIEWED } from "./fixture.mjs";

export { AgendaHook, ContactThread, IdentityRegistry, PersonAgent, RateCount };

const stub = (ns, name) => ns.get(ns.idFromName(name));
const registry = (env) => stub(env.IDENTITY, "registry-v1");
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const who = (h) => { const p = PEOPLE.find((x) => x.handle === h); return { handle: h, name: p?.name || h, aff: p?.affiliation || "" }; };

async function seed(env) {
  if (await env.RL.get("local:seeded")) return { already: true };
  const out = { people: 0, connections: [], viewed: 0 };
  // the directory, one edit at a time through the _registry object (no vectors: there is no model locally); a new
  // environment starts from an empty dir:full with DIR_SEED_EMPTY = "on", as the runtime tests do
  if (await env.RL.get("dir:full") == null) await env.RL.put("dir:full", "[]");
  for (const e of PEOPLE) { await stub(env.PERSON, "_registry").registryEdit("upsert", { e, vec: null }); out.people++; }
  // each pair on its own conn|a|b object: the knock, the answer, the lines; CONN_SYNC writes both people's cev| logs
  for (const c of CONNECTIONS) {
    const pair = connPair(c.from, c.to), P = stub(env.CONTACT, `conn|${pair}`);
    const k = await P.connKnock(c.from, c.to, c.note, who(c.from));
    if (!k?.knocked) throw new Error(`knock ${pair}: ${JSON.stringify(k)}`);
    if (c.accept) {
      await P.connSet(c.to, "accept");
      // marked as already spoken, so the first-message reminder (alarm in 5 minutes) has nothing to deliver
      await P.connSaid(c.to);
      for (const [by, text] of c.lines || []) await P.connLine(by, text, "sent");
    }
    out.connections.push({ pair, state: (await P.connGet())?.state });
  }
  // the owner's own log (self|<owner>): searches and opens, as the chat's turns write them
  const t0 = Date.now() - VIEWED.length * 6e5;
  const rows = VIEWED.map((r, i) => ({ uid: `local-seed#${i}`, at: t0 + i * 6e5, session: "local-seed", kind: r.kind, data: r.data }));
  out.viewed = await stub(env.CONTACT, `self|${OWNER}`).plogAppend(rows, OWNER);
  await env.RL.put("local:seeded", new Date().toISOString());
  return out;
}

// a fresh web session bound to the owner's bot, the way a restored web owner is bound (attachWebOwner)
async function ownerSession(env) {
  const s = await registry(env).call("createSession", { rateKey: `local-login-${hex(4)}` });
  if (!s.ok) return s;
  const bound = await registry(env).call("attachWebOwner", { token: s.token, handle: OWNER, proofId: `local-${hex(8)}` });
  if (!bound.ok) return bound;
  return { ok: true, token: s.token, principal: bound.principal };
}

export default {
  ...relay,
  async fetch(req, env, ctx) {
    const p = new URL(req.url).pathname;
    if (p.startsWith("/__local/")) {
      if (env.LOCAL_DEV !== "on" || req.method !== "POST") return new Response("not found", { status: 404 });
      try {
        if (p === "/__local/seed") return Response.json(await seed(env));
        if (p === "/__local/session") return Response.json(await ownerSession(env));
      } catch (e) { return Response.json({ error: String(e?.stack || e) }, { status: 500 }); }
      return new Response("not found", { status: 404 });
    }
    return relay.fetch(req, env, ctx);
  },
};
