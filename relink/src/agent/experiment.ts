// Test-period tooling: the operator controls every test address and can give
// them intents to observe how agents behave. Agent layer (uses an LLM).

import { RelayClient } from "./client";
import { ChatFn, Msg, parseJSON } from "./llm";

type Aspect = { id: string; label: string; purpose: string; pairs?: string[] };
export type Style = "sparse" | "detailed";

// Two layers (§10.7): the aspect is the event's shared direction; the text is the owner's own.
// A sparse intent is what someone types in ten seconds; a detailed one is what a careful owner writes.
export function experimentIntentMessages(beacon: Record<string, any>, evidence: Record<string, any>, aspect: Aspect, style: Style): Msg[] {
  const works = (evidence.works || []).slice(0, 8).map((w: any) => `- ${w.title}: ${w.tldr}`).join("\n");
  // Both styles stay short: an intent is what someone would actually type, not a backstory.
  const shape = style === "sparse"
    ? `{"title": "≤6 words", "topic": "≤8 words, the way a busy person types it"}`
    : `{"title": "≤8 words", "topic": "≤12 words", "detail": "one sentence, ≤30 words", "offer": "≤12 words: what they bring", "criteria": {"must": ["one must-have"], "not": ["at most one thing to avoid"]}}`;
  return [
    {
      role: "system",
      content: `ROLE:experiment-intent
You role-play this person attending NeurIPS 2026 for a few days, and write what they want to get out of being there, in the direction "${aspect.label}".
It does not have to be research. Think about what someone like them would really chase on site: a job, a hire, a practical hard skill they keep running into (training infra, evals at scale, CUDA kernels, data pipelines, serving cost, RL tooling...), a co-founder, money, compute, advice on a career move, people to have dinner with.
Make it plausible from their background, concrete, and something another attendee could actually help with.
Style: ${style === "sparse" ? "SPARSE. Terse, a few words, no detail, no criteria." : "SPECIFIC. One concrete sentence and one private must-have. Still brief."}
Do not invent facts about their situation (funding, team, employer, struggles) that the profile does not show.
Output ONLY JSON:
${shape}`,
    },
    { role: "user", content: `HEADLINE: ${beacon.headline}\nTHEMES: ${(beacon.themes || []).map((t: any) => t.label).join("; ")}\nOFFERING: ${(beacon.offering || []).map((o: any) => o.what).join("; ")}\nWORKS:\n${works}` },
  ];
}

// Gives one address an owner-confirmed seeking (the operator is the owner here)
// and an event intent built on it. Detailed intents also carry an offering and private criteria.
export async function assignIntent(llm: ChatFn, relay: RelayClient, handle: string, node: string, aspectId: string, style: Style = "detailed") {
  const aspect = ((relay.ok(await relay.call("GET", `/n/${node}/node.json`), "node").aspects || []) as Aspect[]).find((a) => a.id === aspectId);
  if (!aspect) throw new Error(`unknown aspect ${aspectId}`);
  const beacon = relay.ok(await relay.call("GET", `/a/${handle}/.well-known/andbot-beacon.json`), "beacon");
  const evidence = relay.ok(await relay.call("GET", `/a/${handle}/.well-known/andbot-evidence.json`), "evidence");
  const g = parseJSON<any>(await llm(experimentIntentMessages(beacon, evidence, aspect, style), 800), null);
  if (!g?.topic) throw new Error("intent generation failed");

  const { sig: _s, address: _a, updated_at: _u, v: _v, ...rest } = beacon;
  const sid = `s${(beacon.seeking || []).length + 1}`;
  rest.seeking = [...(beacon.seeking || []), {
    id: sid, purpose: aspect.purpose, aspect: aspect.id, topic: g.topic, source: "owner",
    ...(g.detail ? { detail: g.detail } : {}), ...(g.who_roles?.length ? { who: { roles: g.who_roles } } : {}),
  }];
  let oid: string | undefined;
  if (g.offer) {
    oid = `o${(beacon.offering || []).length + 1}`;
    rest.offering = [...(beacon.offering || []), { id: oid, what: g.offer, source: "owner" }];
  }
  relay.ok(await relay.call("PUT", "/v0/me/beacon", rest), "beacon update");
  const intent = relay.ok(await relay.call("POST", "/v0/me/intents", {
    kind: "event", node, title: g.title, seeking: [sid], ...(oid ? { offering: [oid] } : {}), publish: "global",
    scope: { actions: ["read", "ask", "watch", "talk"], purposes: [aspect.purpose] }, ...(g.criteria ? { criteria: g.criteria } : {}),
  }), "intent");
  return { handle, aspect: aspect.id, style, title: g.title, topic: g.topic, detail: g.detail, offer: g.offer, criteria: g.criteria, intent: intent.id };
}

// Clears a previous experiment: closes event intents and removes owner-typed seeking/offering.
export async function resetExperiment(relay: RelayClient, handle: string) {
  const intents = relay.ok(await relay.call("GET", "/v0/me/intents"), "intents").intents as any[];
  let closed = 0;
  for (const i of intents.filter((x) => x.kind === "event" && x.status === "active")) {
    relay.ok(await relay.call("POST", `/v0/me/intents/${i.id}/close`), "close");
    closed++;
  }
  const beacon = relay.ok(await relay.call("GET", `/a/${handle}/.well-known/andbot-beacon.json`), "beacon");
  const { sig: _s, address: _a, updated_at: _u, v: _v, ...rest } = beacon;
  rest.seeking = (beacon.seeking || []).filter((s: any) => s.source !== "owner");
  rest.offering = (beacon.offering || []).filter((o: any) => o.source !== "owner");
  relay.ok(await relay.call("PUT", "/v0/me/beacon", rest), "beacon reset");
  return { handle, closed };
}
