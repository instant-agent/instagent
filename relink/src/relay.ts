// The send pipeline (§6, §7). The relay authenticates, stamps identity, checks
// the intent at the top of the chain against the recipient's structured policy,
// and delivers. It never reads message content to decide anything.

import { Lane } from "./address";
import { Claims, pairwiseSub } from "./tokens";
import {
  ChainLink, Env, Envelope, HttpError, Intent, Kind, PURPOSES, Purpose, ReaderCard, Tier,
  addressOf, addressStub, bad, canonical, forbidden, handleOf, newId, nodeStub, nowIso, registryStub, sha256Hex, tierAtLeast,
} from "./shared";

export type SendInput = {
  to?: string;
  kind: Kind;
  purpose?: Purpose;
  why_you?: string[];
  text: string;
  parts?: unknown[];
  assessment?: Record<string, unknown>;
  outcome?: Envelope["outcome"];
  reply_to?: string;
  thread?: string;
  intent_id?: string;
  nonce: string;
  ext?: Record<string, unknown>;
};

const TTL_DAYS: Record<string, number> = { ask: 1, talk: 14, ping: 14, reply: 14, notice: 14 };

// A mailbox for every principal: members use their address; askers without an
// address get a box keyed by their principal so replies can reach them.
export const boxOf = (c: Claims) => (c.typ === "member" && c.handle ? c.handle : `~${c.sub}`);

export async function activeNodes(env: Env, handle: string | undefined): Promise<{ node: string; role: string }[]> {
  if (!handle) return [];
  const idx = await registryStub(env).activeNodes(handle);
  const out: { node: string; role: string }[] = [];
  for (const m of idx) {
    const live = await nodeStub(env, m.node).activeMember(handle);
    if (live && live.status === "active") out.push({ node: m.node, role: live.role });
  }
  return out;
}

export async function send(env: Env, c: Claims, input: SendInput, via: string) {
  if (!["ask", "talk", "ping", "reply"].includes(input.kind)) throw bad("bad_kind");
  if (typeof input.text !== "string" || !input.text.trim()) throw bad("text_required");
  if (input.text.length > 8000) throw new HttpError(413, "too_large");
  if (!input.nonce || input.nonce.length < 16) throw bad("nonce_required", "nonce of at least 16 chars");
  if (input.purpose && !PURPOSES.includes(input.purpose)) throw bad("bad_purpose");
  if ((input as any).forward_of) throw new HttpError(501, "forwarding_not_implemented", "v0 delivers one hop only");

  const reg = registryStub(env);
  const senderBox = boxOf(c);
  const senderHandle = c.typ === "member" ? c.handle : undefined;

  // ----- resolve the recipient -----
  let toHandle: string;
  let thread = input.thread ?? null;
  let newThread = false;
  if (input.kind === "talk" && thread) {
    const t = await reg.thread(thread);
    if (!t) throw new HttpError(404, "unknown_thread");
    if (t.a_box === senderBox) toHandle = t.b_handle;
    else if (t.b_handle === senderHandle) {
      if (!t.a_handle) throw forbidden("counterpart_has_no_address");
      toHandle = t.a_handle;
    } else throw forbidden("not_in_thread");
  } else if (input.kind === "reply") {
    if (!input.reply_to) throw bad("reply_to_required");
    const r = await reg.route(input.reply_to);
    if (!r || r.to_handle !== senderHandle) throw forbidden("not_your_item");
    return deliverReply(env, c, input, r.from_box, r.from_principal, via);
  } else {
    if (!input.to) throw bad("to_required");
    toHandle = handleOf(env, input.to);
    if (input.kind === "talk") { thread = newId("thr"); newThread = true; }
  }
  const state = await reg.state(toHandle);
  if (!state || state === "draft") throw new HttpError(404, "unknown_address");
  if (state === "frozen") throw new HttpError(410, "frozen");

  // ----- the intent at the top of the chain (§6.4) -----
  const senderNodes = await activeNodes(env, senderHandle);
  const recipientNodes = await activeNodes(env, toHandle);
  const shared = senderNodes.filter((s) => recipientNodes.some((r) => r.node === s.node));
  let intent: Pick<Intent, "id" | "kind" | "scope">;
  if (c.actor === "human") {
    intent = { id: newId("once"), kind: "one_shot", scope: { actions: [input.kind as "ask" | "talk" | "ping"], ...(input.purpose ? { purposes: [input.purpose] } : {}) } };
  } else {
    if (!senderHandle) throw forbidden("agent_needs_address", "agents act for an address, under an intent");
    if (!input.intent_id) throw forbidden("intent_required", "agents must send under an active intent");
    const i = await addressStub(env, senderHandle).intent(input.intent_id);
    if (i.status !== "active") throw forbidden("intent_inactive", `intent is ${i.status}`);
    if (!i.scope.actions.includes(input.kind as any)) throw forbidden("outside_intent_scope", `${input.kind} not allowed by intent`);
    if (input.purpose && i.scope.purposes?.length && !i.scope.purposes.includes(input.purpose)) throw forbidden("outside_intent_scope", "purpose not allowed by intent");
    if (i.scope.nodes?.length && !shared.some((s) => i.scope.nodes!.includes(s.node))) throw forbidden("outside_intent_scope", "recipient not in the intent's nodes");
    intent = { id: i.id, kind: i.kind, scope: i.scope };
  }

  // ----- recipient policy (structured settings only, §9.3) -----
  const eng: Record<string, any> = await (addressStub(env, toHandle).engagement(shared.map((s) => s.node)) as Promise<any>);
  const tier = c.tier;
  const isOwner = senderHandle === toHandle;
  if (!isOwner) {
    const rule = input.kind === "ask" ? eng.ask : input.kind === "talk" ? eng.talk : eng.ping;
    if (rule?.open === false) throw forbidden("policy", `${input.kind} not accepted`);
    if (rule?.min_tier && !tierAtLeast(tier, rule.min_tier)) throw forbidden("tier_required", undefined, { min_tier: rule.min_tier });
    if (input.purpose && rule?.purposes?.length && !rule.purposes.includes(input.purpose)) throw forbidden("policy", "purpose not accepted");
    if (input.kind === "ping" && !input.purpose) throw bad("purpose_required");
    if ((input.kind === "ping" || newThread) && !input.why_you?.length) throw bad("why_you_missing");
    if (newThread && input.kind === "talk" && rule?.purposes?.length && !input.purpose) throw bad("purpose_required");
  }

  // ----- stamp and deliver -----
  const sub = await pairwiseSub(env, c.sub, toHandle);
  const envl = await buildEnvelope(env, c, input, {
    to: addressOf(env, toHandle), sub, thread, via,
    chain: [{ type: "intent", id: intent.id, kind: intent.kind, scope: intent.scope }, ...(c.actor === "agent" ? [{ type: "agent", sub } as ChainLink] : [])],
    reader: await readerCard(env, c, sub, intent, shared),
  });
  const lane: Lane = isOwner ? "owner" : "peer";
  const result = await addressStub(env, toHandle).deliver(envl, lane);
  if (!result.duplicate) {
    await reg.putRoute(envl.id, { from_box: senderBox, from_principal: c.sub, to_handle: toHandle });
    if (input.kind === "talk") {
      if (newThread) await reg.putThread(thread!, { a_box: senderBox, a_handle: senderHandle ?? null, b_handle: toHandle });
      await addressStub(env, toHandle).recordTurn(envl, "in", sub);
      if (senderHandle) await addressStub(env, senderHandle).recordTurn(envl, "out", addressOf(env, toHandle), intent.kind === "one_shot" ? undefined : intent.id);
    }
  }
  return { ...result, ...(thread ? { thread } : {}) };
}

async function deliverReply(env: Env, c: Claims, input: SendInput, box: string, principal: string, via: string) {
  const sub = await pairwiseSub(env, c.sub, box);
  const envl = await buildEnvelope(env, c, input, {
    to: box.startsWith("~") ? "asker" : addressOf(env, box), sub, thread: null, via,
    chain: [{ type: "intent", id: newId("once"), kind: "one_shot", scope: { actions: ["ask"] } }],
  });
  const res = await addressStub(env, box).deliver(envl, "peer");
  if (!res.duplicate) await registryStub(env).putRoute(envl.id, { from_box: boxOf(c), from_principal: c.sub, to_handle: box });
  void principal;
  return res;
}

async function buildEnvelope(env: Env, c: Claims, input: SendInput, o: { to: string; sub: string; thread: string | null; via: string; chain: ChainLink[]; reader?: ReaderCard }): Promise<Envelope> {
  const body = { text: input.text, ...(input.parts ? { parts: input.parts } : {}) };
  const digest = `sha256:${await sha256Hex(canonical({ kind: input.kind, to: o.to, purpose: input.purpose, why_you: input.why_you, body, reply_to: input.reply_to ?? null, thread: o.thread, outcome: input.outcome }))}`;
  const created = nowIso();
  return {
    v: "andbot/0",
    id: newId("env"),
    kind: input.kind,
    to: o.to,
    from: { sub: o.sub, tier: c.tier as Tier, role: c.role ?? null, name: c.tier === "named" ? c.name ?? null : null },
    chain: o.chain,
    ...(o.reader ? { reader: o.reader } : {}),
    via: o.via,
    ...(input.purpose ? { purpose: input.purpose } : {}),
    ...(input.why_you ? { why_you: input.why_you } : {}),
    body,
    ...(input.assessment ? { assessment: input.assessment } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    reply_to: input.reply_to ?? null,
    thread: o.thread,
    nonce: input.nonce,
    digest,
    hops: 1,
    created_at: created,
    expires_at: new Date(Date.now() + (TTL_DAYS[input.kind] ?? 14) * 86400_000).toISOString(),
    ...(input.ext ? { ext: input.ext } : {}),
  };
}

// The reader card (§9.5) is assembled by the relay from the sender's own records.
async function readerCard(env: Env, c: Claims, sub: string, intent: Pick<Intent, "kind" | "scope">, shared: { node: string; role: string }[]): Promise<ReaderCard> {
  const card: ReaderCard = { sub, tier: c.tier as Tier, role: c.role ?? null, intent: { kind: intent.kind, scope: intent.scope } };
  if (c.typ === "member" && c.handle) {
    const b: Record<string, any> | null = await (addressStub(env, c.handle).beacon() as Promise<any>);
    if (b) {
      card.headline = b.headline;
      card.themes = (b.themes || []).slice(0, 8).map((t: any) => t.label);
    }
    if (shared.length) card.nodes = shared;
  }
  return card;
}

// Relay notice into a mailbox (background lane): events only, never content (§7.1).
export async function notify(env: Env, box: string, event: string, data: Record<string, unknown>) {
  const created = nowIso();
  const e: Envelope = {
    v: "andbot/0", id: newId("env"), kind: "notice", to: box.startsWith("~") ? "asker" : addressOf(env, box),
    from: { sub: "relay", tier: "relay" }, chain: [{ type: "relay" }], via: "relay",
    body: { text: event }, nonce: newId("n"), digest: "", hops: 1, created_at: created,
    expires_at: new Date(Date.now() + TTL_DAYS.notice * 86400_000).toISOString(), ext: { event, ...data },
  };
  e.digest = `sha256:${await sha256Hex(canonical({ event, data }))}`;
  return addressStub(env, box).deliver(e, "background");
}
