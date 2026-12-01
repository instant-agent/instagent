// Social (interest) mode of the test-period experiment: the same people, nothing
// about research. The operator gives a test address an off-hours interest in one
// city of the conference, and the agents look for company. Agent layer (uses an LLM).

import { RelayClient } from "./client";
import { ChatFn, Msg, parseJSON } from "./llm";
import type { JudgeIntent } from "./prompts";

type Aspect = { id: string; label: string; purpose: string; pairs?: string[] };
type Style = "sparse" | "detailed";
export type Party = { id: string; name: string; city?: string; night?: string; host?: string; vibe?: string; tags?: string[] };

const CITY_NAMES: Record<string, string> = { atlanta: "Atlanta", sydney: "Sydney", paris: "Paris" };

// What the person wants from the evenings of the week, written from the few personal
// hints a public profile carries (where they live, what they post about), never from
// their papers. Parties are picked from the list by id so two agents can match on them.
export type Hints = { affiliation?: string; session?: string; posts?: string; home?: string };

export function experimentInterestMessages(beacon: Record<string, any>, evidence: Record<string, any>, aspect: Aspect, style: Style, city: string, parties: Party[], hints: Hints = {}): Msg[] {
  const views = (evidence.views || []).slice(0, 6).map((v: any) => `- ${v.stance}`).join("\n");
  const posts = (hints.posts || "").slice(0, 2500);
  const list = parties.slice(0, 40).map((p) => `${p.id}: ${p.name}${p.night ? ` (${p.night})` : ""}${p.vibe ? ` — ${p.vibe}` : ""}`).join("\n");
  const shape = style === "sparse"
    ? `{"title": "≤6 words", "topic": "≤10 words, the way a busy person types it", "parties": ["up to 2 party ids from the list, or none"], "evenings": ["dates like 2026-12-08 they keep free, 1-3"]}`
    : `{"title": "≤8 words", "topic": "≤12 words", "detail": "one sentence, ≤30 words, concrete: a place, a time, a pace, a dish", "offer": "≤12 words: what they bring (knows the city, has a car, a table booked, a route)", "parties": ["up to 3 party ids from the list, or none"], "evenings": ["dates they keep free, 1-3"], "criteria": {"must": ["one must-have about the company or the plan"], "not": ["at most one thing to avoid"]}}`;
  return [
    {
      role: "system",
      content: `ROLE:experiment-interest
You role-play this person in ${CITY_NAMES[city] || city} for the week of NeurIPS 2026 (6 to 12 December), off the clock. Write what they would want to do in the evenings or a free afternoon, in the direction "${aspect.label}".
Nothing about research, papers, hiring or collaboration: this is about company, food, the city, moving, music, rest, home.
Use only the personal hints the profile gives (where they are based, where they come from, what they post about besides work, how they talk). Where it gives none, pick something ordinary and plausible for a visitor, and keep it modest. Do not invent biography.
${hints.session ? `They present a poster at ${hints.session}; keep that slot busy and pick free evenings on other days.` : ""}
If parties are listed, choose the ones this person would really go to, by id; choose none if none fit.
Style: ${style === "sparse" ? "SPARSE. Terse, a few words, no detail, no criteria." : "SPECIFIC. One concrete sentence and one private must-have. Still brief."}
Output ONLY JSON:
${shape}`,
    },
    {
      role: "user",
      content: `HEADLINE: ${beacon.headline}\nAFFILIATION: ${hints.affiliation || ""}\nBASED: ${beacon.now?.text || hints.home || ""}\nVIEWS:\n${views || "- (none)"}\nRECENT POSTS (own words):\n${posts || "(none)"}\nCITY: ${CITY_NAMES[city] || city}\nPARTIES:\n${list || "(none listed)"}`,
    },
  ];
}

// Gives one address an owner-confirmed social seeking (the operator is the owner here)
// and an event intent built on it, tagged mode=social so the judge changes register.
export async function assignInterest(llm: ChatFn, relay: RelayClient, handle: string, node: string, aspectId: string, style: Style = "detailed", city = "atlanta", parties: Party[] = [], hints: Hints = {}) {
  const aspect = ((relay.ok(await relay.call("GET", `/n/${node}/node.json`), "node").aspects || []) as Aspect[]).find((a) => a.id === aspectId);
  if (!aspect) throw new Error(`unknown aspect ${aspectId}`);
  const beacon = relay.ok(await relay.call("GET", `/a/${handle}/.well-known/andbot-beacon.json`), "beacon");
  const evidence = relay.ok(await relay.call("GET", `/a/${handle}/.well-known/andbot-evidence.json`), "evidence");
  const g = parseJSON<any>(await llm(experimentInterestMessages(beacon, evidence, aspect, style, city, parties, hints), 800), null);
  if (!g?.topic) throw new Error("interest generation failed");

  const byId = new Map(parties.map((p) => [p.id, p]));
  const picked = (Array.isArray(g.parties) ? g.parties : []).map((id: string) => byId.get(String(id))).filter(Boolean) as Party[];
  const evenings: string[] = (Array.isArray(g.evenings) ? g.evenings : []).map(String).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 3);

  const { sig: _s, address: _a, updated_at: _u, v: _v, ...rest } = beacon;
  const sid = `s${(beacon.seeking || []).length + 1}`;
  const partyText = picked.length ? ` Going to: ${picked.map((p) => `${p.name}${p.night ? ` (${p.night})` : ""}`).join("; ")}.` : "";
  rest.seeking = [...(beacon.seeking || []), {
    id: sid, purpose: "meet", aspect: aspect.id, topic: g.topic, source: "owner",
    detail: `${g.detail ? `${g.detail}` : ""}${partyText}`.trim() || undefined,
  }];
  let oid: string | undefined;
  if (g.offer) {
    oid = `o${(beacon.offering || []).length + 1}`;
    rest.offering = [...(beacon.offering || []), { id: oid, what: g.offer, source: "owner" }];
  }
  // Presence: the city and the evenings kept free, plus the parties by id, so agents can match on them.
  rest.presence = [
    ...(beacon.presence || []).filter((p: any) => !String(p.event || "").startsWith("social:")),
    { event: `social:${city}`, from: "2026-12-06", to: "2026-12-12", slots: [...evenings.map((d) => `free ${d}`), ...picked.map((p) => `party ${p.id} ${p.name}${p.night ? ` ${p.night}` : ""}`)] },
  ];
  relay.ok(await relay.call("PUT", "/v0/me/beacon", rest), "beacon update");
  const intent = relay.ok(await relay.call("POST", "/v0/me/intents", {
    kind: "event", node, title: g.title, seeking: [sid], ...(oid ? { offering: [oid] } : {}), publish: "global",
    scope: { actions: ["read", "ask", "watch", "talk"], purposes: ["meet"], mode: "social", city }, ...(g.criteria ? { criteria: g.criteria } : {}),
  }), "intent");
  return { handle, mode: "social", city, aspect: aspect.id, style, title: g.title, topic: g.topic, detail: g.detail, offer: g.offer, parties: picked.map((p) => p.id), evenings, criteria: g.criteria, intent: intent.id };
}

// Register change for the judge: an intent tagged mode=social is about off-hours
// company, so works and open questions stop being the anchor.
export function socialNote(intent: JudgeIntent | null | undefined): string {
  if (!intent) return "";
  const scope = intent.scope || {};
  if (scope.mode !== "social") return "";
  const city = scope.city ? CITY_NAMES[scope.city] || scope.city : "the conference city";
  return `
SOCIAL MODE: this intent is about company off the clock in ${city}, not research. Judge on: the same city and overlapping free evenings (PRESENCE), the same party or activity, local knowledge, a matching pace or taste, and whether the owner would enjoy their company. Papers, research themes and open questions are not touchpoints here; cite SEEKING, OFFERING, PRESENCE and VIEW items. Keep it light: two short turns are enough. End with "propose" only when there is a concrete plan (a night, a place, a time); otherwise "watch".`;
}
