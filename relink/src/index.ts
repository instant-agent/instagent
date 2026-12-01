// relink — the and.bot protocol server (spec/andbot-v0.md).
//
// The relay is a registry: it resolves addresses, checks permissions (tokens,
// node memberships via event codes, intents, tiers) and serves the context those
// permissions allow. It never judges fit; agents do that by talking (§9.6).
//
//   public     GET  /.well-known/andbot.json
//              GET  /n/:node/node.json
//              GET  /a/:handle/.well-known/{agent-card,andbot-credential,andbot-beacon,andbot-evidence}.json
//              (same paths on <handle>.and.bot once wildcard DNS is on)
//   discovery  GET  /v0/find
//   send       POST /v0/send            ask | talk | ping | reply
//              POST /a2a/:handle        A2A JSON-RPC message/send → envelope
//   owner      /v0/me/...               credential, beacon, evidence, node layers, intents, interests,
//                                       mailbox claim/ack, dialogues, watches, node join
//   asker      POST /v0/inbox/{claim,ack}
//   nodes      GET  /v0/nodes/:node/events
//   issuer     /admin/...               test-period issuance (x-admin-key)

import { AddressDO } from "./address";
import { HostedAgentDO } from "./agent/hosted";
import { RelayClient } from "./agent/client";
import { chooseLLM } from "./agent/llm";
import { onboard } from "./agent/onboard";
import { assignIntent, resetExperiment } from "./agent/experiment";
import { assignInterest } from "./agent/social";
import { NodeDO, NodeDescriptor, isStrongAdmission, nodeIdOk } from "./node";
import { RegistryDO } from "./registry";
import { SendInput, activeNodes, boxOf, notify, send } from "./relay";
import {
  CONTEXT_KINDS, Env, HANDLE_RE, HttpError, Stub, fromError, RESERVED, addressOf, addressStub, bad, forbidden, json, newId, nodeStub, notFound, nowIso, registryStub,
} from "./shared";
import { Claims, claimsFrom, needScope, signDoc, signToken } from "./tokens";

export { AddressDO, NodeDO, RegistryDO, HostedAgentDO };

const ALL_SCOPES = ["credential:read", "credential:write", "mailbox:read", "snapshot:write", "endpoint:bind"];

export default {
  fetch: (req: Request, env: Env) => handleRequest(req, env),
};

// Also used in-process by the hosted agent (src/agent), which reaches the relay
// only through this HTTP surface.
export async function handleRequest(req: Request, env: Env): Promise<Response> {
  {
    try {
      return await route(req, env);
    } catch (e: any) {
      const h = fromError(e);
      if (h) return json({ error: h.code, message: h.detail, ...h.extra }, h.status);
      console.error(e);
      return json({ error: "internal", message: String(e?.message || e) }, 500);
    }
  }
}

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  let p = url.pathname;
  const m = req.method;

  // <handle>.and.bot → /a/<handle>/...
  const host = url.hostname.toLowerCase();
  const sub = host.endsWith(`.${env.ISSUER_DOMAIN}`) ? host.slice(0, -(env.ISSUER_DOMAIN.length + 1)) : null;
  if (sub && HANDLE_RE.test(sub) && !RESERVED.has(sub)) {
    if (p.startsWith("/.well-known/")) p = `/a/${sub}${p}`;
    else if (p === "/" && m === "POST") p = `/a2a/${sub}`;
  }

  if (p === "/.well-known/andbot.json") return json(issuerMetadata(env));

  let r: RegExpMatchArray | null;

  // ---------- public per-address documents (§3.3, §9.3, §9.4) ----------
  if ((r = p.match(/^\/a\/([a-z0-9-]+)\/\.well-known\/([a-z-]+)\.json$/)) && m === "GET") {
    const [, h, doc] = r;
    await requireReachable(env, h);
    const stub = addressStub(env, h);
    const claims = await claimsFrom(env, req);
    const nodes = await readableNodes(env, claims, url.searchParams.get("node"));
    if (doc === "agent-card") return json(await agentCard(env, h, url));
    if (doc === "andbot-credential") return json(await publicCredential(env, h));
    if (doc === "andbot-beacon") {
      const b = await stub.readableBeacon(nodes);
      if (!b) throw notFound("no_beacon");
      return json(await signDoc(env, b));
    }
    if (doc === "andbot-evidence") return json(await stub.readableEvidence(nodes));
    throw notFound();
  }

  // ---------- nodes ----------
  if ((r = p.match(/^\/n\/([a-z0-9-]+)\/node\.json$/)) && m === "GET") {
    const d = (await nodeStub(env, r[1]).descriptor()) as NodeDescriptor;
    const claims = await claimsFrom(env, req);
    const member = claims?.handle && (await nodeStub(env, r[1]).activeMember(claims.handle));
    // Event context (schedule, tracks) is for members (§11.1).
    return json(member ? d : { ...d, context: undefined });
  }
  if ((r = p.match(/^\/v0\/nodes\/([a-z0-9-]+)\/events$/)) && m === "GET") {
    const c = await claimsFrom(env, req);
    if (!c?.handle || !(await nodeStub(env, r[1]).activeMember(c.handle))) throw forbidden("not_a_member");
    return json({ events: await nodeStub(env, r[1]).events(Number(url.searchParams.get("since") || 0)) });
  }

  // ---------- discovery (§9.9) ----------
  if (p === "/v0/find" && m === "GET") {
    const c = await claimsFrom(env, req);
    const viewer = (await activeNodes(env, c?.handle)).map((n) => n.node);
    const node = url.searchParams.get("node") || undefined;
    if (node && !viewer.includes(node)) throw forbidden("not_a_member", "node membership lists are for co-members");
    const results = await registryStub(env).find({
      q: url.searchParams.get("q") || undefined,
      purpose: url.searchParams.get("purpose") || undefined,
      role: url.searchParams.get("role") || undefined,
      theme: url.searchParams.get("theme") || undefined,
      node, viewerNodes: viewer, exclude: c?.handle, limit: Number(url.searchParams.get("limit") || 20),
    });
    return json({ results: results.map((x) => ({ address: addressOf(env, x.handle), beacon: x.beacon })) });
  }

  // ---------- send (§6) ----------
  if (p === "/v0/send" && m === "POST") {
    const c = await needClaims(env, req);
    return json(await send(env, c, await req.json<SendInput>(), "api"), 202);
  }
  if ((r = p.match(/^\/a2a\/([a-z0-9-]+)$/)) && m === "POST") return a2a(env, req, r[1]);

  // ---------- askers' inbox ----------
  if (p === "/v0/inbox/claim" && m === "POST") {
    const c = await needClaims(env, req);
    const b = await req.json<any>().catch(() => ({}));
    return json(await addressStub(env, boxOf(c)).claim(b.limit, b.lease_seconds));
  }
  if (p === "/v0/inbox/ack" && m === "POST") {
    const c = await needClaims(env, req);
    const b = await req.json<any>();
    return json(await addressStub(env, boxOf(c)).ack(b.id, b.lease_id, b.disposition, b.intent));
  }

  // ---------- owner API (§8.2 owner tools) ----------
  if (p.startsWith("/v0/me/")) return me(req, env, url, p.slice("/v0/me".length), m);

  // ---------- issuer / test-period admin ----------
  if (p.startsWith("/admin/")) {
    if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) throw new HttpError(401, "unauthorized");
    return admin(req, env, p.slice("/admin".length), m);
  }

  throw notFound();
}

// ======================================================================
// owner API
// ======================================================================

async function me(req: Request, env: Env, url: URL, p: string, m: string): Promise<Response> {
  const c = await needClaims(env, req);
  if (c.typ !== "member" || !c.handle) throw forbidden("member_token_required");
  const h = c.handle;
  const stub = addressStub(env, h);
  const body = async <T = any>() => req.json<T>();
  let r: RegExpMatchArray | null;

  if (p === "/credential" && m === "GET") { needScope(c, "credential:read", h); return json(await stub.credential()); }

  if (p === "/context" && m === "POST") {
    needScope(c, "credential:write", h);
    const b = await body();
    if (!CONTEXT_KINDS.includes(b.kind)) throw bad("bad_context_kind", `one of ${CONTEXT_KINDS.join(", ")}`);
    // Local folders and coding sessions: the reference is a label; raw content stays with the owner.
    const ref = ["local_folder", "claude_code_sessions", "codex_sessions"].includes(b.kind) ? (b.label ?? b.kind) : (b.ref ?? null);
    return json(await stub.addContext({ kind: b.kind, ref, status: "received", proof: null }));
  }

  if (p === "/beacon" && m === "PUT") {
    needScope(c, "credential:write", h);
    const old = await stub.beacon();
    const { beacon, watchers } = await stub.putBeacon(await body());
    const cred = await stub.credential();
    const signed = await signDoc(env, beacon);
    await registryStub(env).putBeacon(h, signed);
    await announceBeaconChange(env, h, old, beacon, watchers);
    void cred;
    return json(signed);
  }
  if (p === "/evidence" && m === "PUT") { needScope(c, "snapshot:write", h); await stub.putEvidence(await body()); return json({ ok: true }); }

  if ((r = p.match(/^\/nodes\/([a-z0-9-]+)\/layer$/)) && m === "PUT") {
    needScope(c, "credential:write", h);
    if (!(await nodeStub(env, r[1]).activeMember(h))) throw forbidden("not_a_member");
    const { watchers } = await stub.putNodeLayer(r[1], await body());
    for (const w of watchers) if ((await activeNodes(env, w)).some((n) => n.node === r![1])) await notify(env, w, "beacon.updated", { address: addressOf(env, h), node: r[1] });
    return json({ ok: true });
  }
  if (p === "/nodes/join" && m === "POST") {
    needScope(c, "credential:write", h);
    const { code } = await body();
    if (typeof code !== "string") throw bad("code_required");
    const nodeId = code.slice(0, code.lastIndexOf("-"));
    if (!nodeIdOk(nodeId)) throw forbidden("invalid_code");
    const mem = await nodeStub(env, nodeId).redeem(code, h);
    await stub.addMembership(mem);
    await registryStub(env).setMembership(h, nodeId, mem.role, isStrongAdmission(mem.via), mem.status);
    return json(mem);
  }

  if (p === "/endpoint" && m === "PUT") { needScope(c, "endpoint:bind", h); return json(await stub.setEndpoint(await body())); }

  // intents (§10)
  if (p === "/intents" && m === "GET") { needScope(c, "credential:read", h); return json({ intents: await stub.intents() }); }
  if (p === "/intents" && m === "POST") {
    needScope(c, "credential:write", h);
    const b = await body();
    if (b.kind === "event" && !(await nodeStub(env, b.node).activeMember(h))) throw forbidden("not_a_member", "event intents need node membership");
    return json(await stub.putIntent({ ...b, id: undefined }), 201);
  }
  if ((r = p.match(/^\/intents\/([\w-]+)$/))) {
    if (m === "GET") { needScope(c, "credential:read", h); return json(await stub.intent(r[1])); }
    if (m === "PATCH") {
      needScope(c, "credential:write", h);
      const cur = await stub.intent(r[1]);
      return json(await stub.putIntent({ ...cur, ...(await body()), id: cur.id, kind: cur.kind }));
    }
  }
  if ((r = p.match(/^\/intents\/([\w-]+)\/(pause|resume|close)$/)) && m === "POST") {
    needScope(c, "credential:write", h);
    return json(await stub.setIntentStatus(r[1], r[2] === "pause" ? "paused" : r[2] === "resume" ? "active" : "done"));
  }
  if ((r = p.match(/^\/intents\/([\w-]+)\/interests$/))) {
    await stub.intent(r[1]);
    if (m === "GET") { needScope(c, "credential:read", h); return json({ interests: await stub.interests(r[1]) }); }
    if (m === "PUT") { needScope(c, "credential:write", h); await stub.putInterest(r[1], await body()); return json({ ok: true }); }
  }

  // mailbox (§7)
  if (p === "/mailbox/claim" && m === "POST") {
    needScope(c, "mailbox:read", h);
    const b = await req.json<any>().catch(() => ({}));
    return json(await stub.claim(b.limit, b.lease_seconds));
  }
  if (p === "/mailbox/ack" && m === "POST") {
    needScope(c, "mailbox:read", h);
    const b = await body();
    return json(await stub.ack(b.id, b.lease_id, b.disposition, b.intent));
  }

  // dialogues (§9.6): the owner can read everything their agent said
  if (p === "/dialogues" && m === "GET") { needScope(c, "mailbox:read", h); return json({ dialogues: await stub.dialogues(url.searchParams.get("since") || undefined) }); }
  if ((r = p.match(/^\/dialogues\/([\w-]+)$/)) && m === "GET") { needScope(c, "mailbox:read", h); return json({ turns: await stub.dialogue(r[1]) }); }

  // watching (§9.8)
  if (p === "/watch" && m === "POST") {
    needScope(c, "credential:write", h);
    const { address } = await body();
    const target = String(address || "").replace(`.${env.ISSUER_DOMAIN}`, "");
    const viewer = (await activeNodes(env, h)).map((n) => n.node);
    if (!(await registryStub(env).listable(target, viewer))) throw new HttpError(404, "unknown_address");
    await addressStub(env, target).watch(h);
    return json({ ok: true, watching: addressOf(env, target) });
  }
  if ((r = p.match(/^\/watch\/([a-z0-9-]+)$/)) && m === "DELETE") {
    needScope(c, "credential:write", h);
    await addressStub(env, r[1]).unwatch(h);
    return json({ ok: true });
  }

  throw notFound();
}

// ======================================================================
// issuer (test period)
// ======================================================================

async function admin(req: Request, env: Env, p: string, m: string): Promise<Response> {
  const hostedStub = (e: Env, h: string) => e.HOSTED.getByName(h) as unknown as Stub<HostedAgentDO>;
  const b = m === "GET" || m === "DELETE" ? {} : await req.json<any>().catch(() => ({}));
  let r: RegExpMatchArray | null;

  if (p === "/addresses" && m === "POST") {
    const handle = String(b.handle || "").toLowerCase();
    if (!HANDLE_RE.test(handle) || RESERVED.has(handle)) throw bad("bad_handle");
    const state = b.state === "draft" ? "draft" : "addressed";
    await registryStub(env).reserve(handle, state);
    const cred = await addressStub(env, handle).create({ handle, address: addressOf(env, handle), issuer: env.ISSUER, name: b.name, state });
    const base = { sub: `h:${handle}`, typ: "member" as const, handle, scopes: ALL_SCOPES, tier: (b.tier || "role_verified"), role: b.role ?? null, name: b.name ?? null };
    return json({
      credential: cred,
      owner_token: await signToken(env, { ...base, actor: "human" }),
      agent_token: await signToken(env, { ...base, actor: "agent" }),
    }, 201);
  }
  if ((r = p.match(/^\/addresses\/([a-z0-9-]+)\/proof$/)) && m === "POST") {
    const stub = addressStub(env, r[1]);
    const proof = { method: b.method || "admin", at: nowIso() };
    const cred = b.reach
      ? await stub.addReach({ type: b.reach.type, target: b.reach.target, proof })
      : await stub.addContext({ id: b.context_id, kind: b.kind || "other", ref: b.ref ?? null, status: "processed", proof });
    await registryStub(env).setState(r[1], cred.state);
    return json(cred);
  }
  if ((r = p.match(/^\/addresses\/([a-z0-9-]+)\/freeze$/)) && m === "POST") {
    const stub = addressStub(env, r[1]);
    await stub.setState("frozen");
    await stub.wipeForFreeze();
    await registryStub(env).setState(r[1], "frozen");
    return json({ ok: true, frozen: r[1] });
  }
  if (p === "/tokens" && m === "POST") {
    const claims: Omit<Claims, "exp"> = {
      sub: b.sub || `u:${newId("asker")}`, typ: b.typ === "member" ? "member" : "asker", actor: b.actor === "agent" ? "agent" : "human",
      handle: b.handle, scopes: b.scopes, tier: b.tier || "anonymous", role: b.role ?? null, name: b.name ?? null,
    };
    return json({ token: await signToken(env, claims), claims });
  }
  // hosted intent agents (test period): host, run a tick, read what the owner would be told
  if ((r = p.match(/^\/agents\/([a-z0-9-]+)\/host$/)) && m === "POST") {
    const h = r[1];
    await requireReachable(env, h);
    const agent_token = await signToken(env, { sub: `h:${h}`, typ: "member", actor: "agent", handle: h, scopes: ALL_SCOPES, tier: b.tier || "role_verified", role: b.role ?? null });
    return json(await hostedStub(env, h).host({ handle: h, address: addressOf(env, h), agent_token, tick_seconds: b.tick_seconds ?? 300, max_turns: b.max_turns, budget: b.budget }), 201);
  }
  // issuer onboarding: draft beacon + evidence from the sources an owner brought (§4.3)
  if ((r = p.match(/^\/onboard\/([a-z0-9-]+)$/)) && m === "POST") {
    const h = r[1];
    await requireReachable(env, h);
    const token = await signToken(env, { sub: `h:${h}`, typ: "member", actor: "agent", handle: h, scopes: ALL_SCOPES, tier: "role_verified" });
    const relay = new RelayClient((q) => handleRequest(q, env), token);
    return json(await onboard(chooseLLM(env as any), relay, h, b.meta, b.sources || [], b.node));
  }
  // test period: the operator gives a test address an intent, to observe agent behaviour
  if ((r = p.match(/^\/experiment\/(intent|interest|reset)\/([a-z0-9-]+)$/)) && m === "POST") {
    const h = r[2];
    const token = await signToken(env, { sub: `h:${h}`, typ: "member", actor: "human", handle: h, scopes: ALL_SCOPES, tier: "role_verified" });
    const relay = new RelayClient((q) => handleRequest(q, env), token);
    if (r[1] === "reset") return json(await resetExperiment(relay, h));
    if (r[1] === "interest") return json(await assignInterest(chooseLLM(env as any), relay, h, b.node, b.aspect, b.style, b.city, b.parties || [], b.hints || {}));
    return json(await assignIntent(chooseLLM(env as any), relay, h, b.node, b.aspect, b.style));
  }
  if ((r = p.match(/^\/agents\/([a-z0-9-]+)\/tick$/)) && m === "POST") return json(await hostedStub(env, r[1]).tick());
  if ((r = p.match(/^\/agents\/([a-z0-9-]+)\/outbox$/)) && m === "GET") return json({ outbox: await hostedStub(env, r[1]).ownerOutbox() });
  if ((r = p.match(/^\/agents\/([a-z0-9-]+)\/prompts$/)) && m === "GET") {
    if (env.LLM_MODE !== "mock") throw forbidden("mock_only");
    return json({ prompts: await hostedStub(env, r[1]).debugPrompts(new URL(req.url).searchParams.get("role") || undefined) });
  }
  if (p === "/nodes" && m === "POST") {
    const d = b as Partial<NodeDescriptor> & { id: string };
    if (!nodeIdOk(d.id)) throw bad("bad_node_id");
    return json(await nodeStub(env, d.id).init({ operator: env.ISSUER, after_window: "alumni_read", roles: ["author", "attendee", "organizer"], admission: ["code:shared", "code:personal"], ...d } as NodeDescriptor), 201);
  }
  if ((r = p.match(/^\/nodes\/([a-z0-9-]+)\/codes$/)) && m === "POST") return json({ codes: await nodeStub(env, r[1]).mintCodes(b) }, 201);
  if ((r = p.match(/^\/nodes\/([a-z0-9-]+)\/context$/)) && m === "PUT") return json(await nodeStub(env, r[1]).updateContext(b));
  if ((r = p.match(/^\/nodes\/([a-z0-9-]+)\/aspects$/)) && m === "PUT") return json(await nodeStub(env, r[1]).setAspects(b.aspects));
  if ((r = p.match(/^\/nodes\/([a-z0-9-]+)\/revoke$/)) && m === "POST") {
    const affected = await nodeStub(env, r[1]).revokeCode(b.code);
    for (const h of affected) await registryStub(env).setMembership(h, r[1], "attendee", false, "pending");
    return json({ ok: true, downgraded: affected.length });
  }
  if ((r = p.match(/^\/nodes\/([a-z0-9-]+)\/admit$/)) && m === "POST") {
    const mem = await nodeStub(env, r[1]).admitByProof(b.handle, b.method, b.role);
    await addressStub(env, b.handle).addMembership(mem);
    await registryStub(env).setMembership(b.handle, r[1], mem.role, true, mem.status);
    return json(mem);
  }
  throw notFound();
}

// ======================================================================
// helpers
// ======================================================================

async function needClaims(env: Env, req: Request): Promise<Claims> {
  const c = await claimsFrom(env, req);
  if (!c) throw new HttpError(401, "unauthorized");
  return c;
}

async function requireReachable(env: Env, h: string) {
  const s = await registryStub(env).state(h);
  if (!s || s === "draft") throw new HttpError(404, "unknown_address");
  if (s === "frozen") throw new HttpError(410, "frozen");
}

// Which node layers may this caller read? Only nodes it is an active member of (§11.3).
async function readableNodes(env: Env, c: Claims | null, requested: string | null): Promise<string[]> {
  if (!requested) return [];
  const mine = (await activeNodes(env, c?.handle)).map((n) => n.node);
  const want = requested.split(",").map((s) => s.trim()).filter(Boolean);
  const denied = want.filter((n) => !mine.includes(n));
  if (denied.length) throw forbidden("not_a_member", `no active membership in ${denied.join(", ")}`);
  return want;
}

function issuerMetadata(env: Env) {
  return {
    issuer: env.ISSUER,
    protocol: "https://and.bot/ext/v0",
    jwks_uri: `${env.ISSUER}/.well-known/jwks.json`,
    mcp_endpoint: `${env.ISSUER}/mcp`,
    registry: `${env.ISSUER}/v0/find`,
    relay_connect: `${env.ISSUER.replace(/^http/, "ws")}/connect`,
  };
}

async function publicCredential(env: Env, h: string) {
  const c = await addressStub(env, h).credential();
  const b = await addressStub(env, h).beacon();
  return signDoc(env, {
    address: c.address, handle: c.handle, issuer: c.issuer, state: c.state,
    reach: c.reach.map((x) => ({ type: x.type, target: x.target })),
    public_layer: { summary: b?.headline ?? null, purposes: [...new Set((b?.seeking || []).map((s: any) => s.purpose))] },
    proven_context: [...new Set(c.context.filter((x) => x.proof).map((x) => x.kind))],
    level: c.level,
  });
}

async function agentCard(env: Env, h: string, url: URL) {
  const c = await addressStub(env, h).credential();
  const b = await addressStub(env, h).beacon();
  return {
    name: `${c.name || h} (agent)`,
    description: b?.headline || `Agent for ${c.address}`,
    supportedInterfaces: [{ url: `${url.origin}/a2a/${h}`, protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
    provider: { organization: "and.bot", url: env.ISSUER },
    version: "0.1.0",
    capabilities: {
      streaming: false, pushNotifications: false,
      extensions: [{
        uri: "https://and.bot/ext/v0", required: false,
        params: { handle: h, issuer: env.ISSUER, credential: `${url.origin}/a/${h}/.well-known/andbot-credential.json`, accepts: ["ask", "talk", "ping"], min_tier: b?.engagement?.talk?.min_tier ?? "anonymous" },
      }],
    },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      { id: "ask", name: "Ask about their work", description: "Answers from the public layer, with citations", tags: ["q&a"] },
      { id: "talk", name: "Agent dialogue", description: "Multi-turn dialogue to work out fit, bounded by what you may read", tags: ["andbot"] },
      { id: "intent-ping", name: "Leave a request", description: "A request queued for the owner's decision", tags: ["mailbox"] },
    ],
  };
}

// Watchers learn which beacon items changed, never the content (§9.8, §7.1).
async function announceBeaconChange(env: Env, h: string, old: Record<string, any> | null, now: Record<string, any>, watchers: string[]) {
  if (!watchers.length) return;
  const changed: string[] = [];
  for (const k of ["seeking", "offering", "open_questions", "presence"]) {
    const before = new Map((old?.[k] || []).map((x: any) => [x.id ?? JSON.stringify(x), JSON.stringify(x)]));
    for (const x of now[k] || []) {
      const id = x.id ?? JSON.stringify(x);
      if (before.get(id) !== JSON.stringify(x)) changed.push(`${k}:${x.id ?? "?"}`);
    }
  }
  if (JSON.stringify(old?.now) !== JSON.stringify(now.now)) changed.push("now");
  if (!changed.length) return;
  for (const w of watchers) await notify(env, w, "beacon.updated", { address: addressOf(env, h), changed });
}

// A2A binding (§8.1): message/send → envelope through the same pipeline.
async function a2a(env: Env, req: Request, h: string): Promise<Response> {
  const rpc = await req.json<any>().catch(() => null);
  const id = rpc?.id ?? null;
  const err = (code: number, message: string) => json({ jsonrpc: "2.0", id, error: { code, message } });
  if (!["SendMessage", "message/send"].includes(rpc?.method)) return err(-32601, "method not found");
  const c = await claimsFrom(env, req).catch(() => null);
  if (!c) return err(-32001, "unauthorized");
  const msg = rpc.params?.message || {};
  const text = (msg.parts || []).map((x: any) => x.text || "").join("\n").trim();
  const ext = msg.metadata?.["https://and.bot/ext/v0"] || rpc.params?.metadata?.["https://and.bot/ext/v0"] || {};
  try {
    const res = await send(env, c, {
      to: addressOf(env, h), kind: ext.kind || "ask", purpose: ext.purpose, why_you: ext.why_you, intent_id: ext.intent_id,
      thread: ext.thread ?? undefined, assessment: ext.assessment, outcome: ext.outcome, text,
      nonce: ext.nonce || msg.messageId || crypto.randomUUID(),
    }, "a2a");
    return json({
      jsonrpc: "2.0", id,
      result: { kind: "message", role: "agent", messageId: crypto.randomUUID(), contextId: msg.contextId,
        parts: [{ kind: "data", data: { "https://and.bot/ext/v0": res } }] },
    });
  } catch (e: any) {
    const h = fromError(e);
    if (h) return err(-32000, h.code);
    throw e;
  }
}
