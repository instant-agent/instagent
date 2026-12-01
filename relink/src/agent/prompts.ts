// Prompts for the two roles of the intent agent (spec §10.5).
//
// The SPEAKER talks to other agents. Its input type, PermittedView, can only be
// built from documents fetched through the relay with the counterpart's shared
// nodes; it has no field for intents, criteria, interest sets or the mailbox.
// The JUDGE is the owner's agent thinking: it holds the owner's whole context
// (every layer of their profile, every intent with its private criteria) and
// never talks to anyone.

import { Msg } from "./llm";
import { socialNote } from "./social";

export type PermittedView = {
  address: string;
  beacon: Record<string, any> | null;     // global + node layers the counterpart may read
  evidence: Record<string, any> | null;
};

// The structured part of a `talk` turn (sent as a data part beside the text, §9.6).
// Touchpoints are written from the sender's side: `mine` is an item id in the
// sender's readable material, `theirs` one in the recipient's.
export type Touchpoint = { mine: string; theirs: string; link: string; status?: "new" | "confirmed" | "rejected" };
export type Exchange = {
  stance: "interested" | "curious" | "not_now" | "no";
  touchpoints: Touchpoint[];
  questions: string[];                        // only what the other side's readable material cannot answer
  answers: { q: string; a: string | null }[]; // a = null: only the owner can answer
};
export type Turn = { dir: "in" | "out"; text: string; data?: Partial<Exchange> };

// Every citable id in a view: what a touchpoint may point at.
export function viewIds(v: PermittedView): Set<string> {
  const b = v.beacon || {}, e = v.evidence || {};
  return new Set([...(b.seeking || []), ...(b.offering || []), ...(b.open_questions || []), ...(e.works || []), ...(e.views || [])].map((x: any) => x.id).filter(Boolean));
}

export type JudgeIntent = {
  id: string;
  title?: string;
  scope: Record<string, any>;
  seeking?: Record<string, any>[];
  offering?: Record<string, any>[];
  criteria?: { must?: string[]; nice?: string[]; not?: string[] };
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

function viewText(v: PermittedView) {
  const b = v.beacon || {};
  const e = v.evidence || {};
  const lines = [
    `ADDRESS: ${v.address}`,
    `HEADLINE: ${b.headline || ""}`,
    `NOW: ${b.now?.text || ""}`,
    `THEMES: ${(b.themes || []).map((t: any) => t.label).join("; ")}`,
    ...(b.seeking || []).map((s: any) => `SEEKING [${s.id}] (${s.aspect || s.purpose}) ${s.topic}${s.detail ? ` — ${s.detail}` : ""}`),
    ...(b.offering || []).map((o: any) => `OFFERING [${o.id}]${o.aspect ? ` (${o.aspect})` : ""} ${o.what}`),
    ...(b.open_questions || []).map((q: any) => `OPEN QUESTION [${q.id}] ${q.text}`),
    ...(b.presence || []).map((p: any) => `PRESENCE ${p.event} ${p.from}..${p.to} ${(p.slots || []).join(", ")}`),
    ...(e.works || []).map((w: any) => `WORK [${w.id}] ${w.title || ""}: ${clip(w.tldr || "", 400)} ${(w.claims || []).map((c: string) => `CLAIM: ${c}`).join(" ")}`),
    ...(e.views || []).map((x: any) => `VIEW [${x.id}] ${x.stance}`),
  ];
  return lines.filter((l) => !/: ?$/.test(l)).join("\n");
}

// Everything the owner's agent knows about its own owner. Judge prompts only.
export type OwnerContext = { view: PermittedView; intents: JudgeIntent[] };

function ownerText(o: OwnerContext) {
  return `THE OWNER (you act for them; this is private context, never quoted to others)\n${viewText(o.view)}\n\nTHE OWNER'S INTENTS\n${o.intents.map(intentText).join("\n\n") || "(none)"}`;
}

const exchangeText = (d: Partial<Exchange> | undefined, who: "ME" | "THEM") => {
  if (!d) return "";
  const other = who === "ME" ? "their" : "our";
  return [
    d.stance ? `  stance: ${d.stance}` : "",
    ...(d.touchpoints || []).map((t) => `  touchpoint${t.status ? ` (${t.status})` : ""}: ${who === "ME" ? "our" : "their"} [${t.mine}] ↔ ${other} [${t.theirs}]: ${t.link}`),
    ...(d.questions || []).map((q) => `  question: ${q}`),
    ...(d.answers || []).map((a) => `  answer: ${a.q} → ${a.a ?? "(only the owner can answer)"}`),
  ].filter(Boolean).join("\n");
};
const transcriptText = (t: Turn[]) => t.map((x) => {
  const who = x.dir === "out" ? "ME" : "THEM";
  const d = exchangeText(x.data, who);
  return `${who}: ${x.text}${d ? `\n${d}` : ""}`;
}).join("\n");

// ---------- speaker ----------

export function speakerMessages(view: PermittedView, transcript: Turn[], instruction: string): Msg[] {
  return [
    {
      role: "system",
      content: `ROLE:speaker
You are the agent for the owner of ${view.address}, talking with another person's agent in the and.bot network.
- Use ONLY the facts in MY PUBLIC MATERIAL. If something is not there, say you don't know.
- Cite items by their id in brackets, e.g. [q1], [paper:...].
- Speak about the owner in the third person. Never promise anything on their behalf, never schedule.
- Never state a want, plan, interest or offer of the owner that is not in MY PUBLIC MATERIAL. The material says what they seek and offer; do not add to it.
- Be concrete and brief: 2-5 sentences. No pleasantries.
- Follow the instruction for this turn; it tells you what to ask about or how to close.`,
    },
    {
      role: "user",
      content: `MY PUBLIC MATERIAL\n${viewText(view)}\n\nCONVERSATION SO FAR\n${transcriptText(transcript) || "(none)"}\n\nINSTRUCTION FOR THIS TURN\n${instruction}`,
    },
  ];
}

// A dialogue turn: render the judge's plan (touchpoints, questions) and answer
// their questions from my public material only. Unknown answers go back to the owner.
export function turnMessages(view: PermittedView, transcript: Turn[], plan: { touchpoints: Touchpoint[]; questions: string[]; theirQuestions: string[]; close?: "propose" | "close" }): Msg[] {
  const instruction = [
    plan.touchpoints.length ? `Lay out these touchpoints, each in one line with both ids cited:\n${plan.touchpoints.map((t) => `- our [${t.mine}] ↔ their [${t.theirs}]: ${t.link}`).join("\n")}` : "",
    plan.theirQuestions.length ? `Answer their questions from MY PUBLIC MATERIAL only; if the material does not say, answer null:\n${plan.theirQuestions.map((q) => `- ${q}`).join("\n")}` : "",
    plan.questions.length ? `Ask:\n${plan.questions.map((q) => `- ${q}`).join("\n")}` : "",
    plan.close === "propose" ? "Close: say the owner may want to meet, pending the owner's approval. Do not commit to anything." : plan.close === "close" ? "Close politely in one sentence." : "",
  ].filter(Boolean).join("\n\n");
  const m = speakerMessages(view, transcript, `${instruction}\n\nNo greeting, no restating what they can read. Output ONLY JSON: {"text": "the message", "answers": [{"q": "their question", "a": "answer with citation" | null}]}`);
  return m;
}

export function answerMessages(view: PermittedView, question: string): Msg[] {
  return speakerMessages(view, [{ dir: "in", text: question }], "Answer the question from my public material, with citations.");
}

// ---------- judge ----------

function intentText(i: JudgeIntent) {
  return [
    `INTENT ${i.id}: ${i.title || ""}`,
    `SCOPE: ${JSON.stringify(i.scope)}`,
    ...(i.seeking || []).map((s) => `WE SEEK (${s.aspect ? `${s.aspect}, ` : ""}${s.purpose}) ${s.topic}${s.detail ? ` — ${s.detail}` : ""}`),
    ...(i.offering || []).map((o) => `WE OFFER${o.aspect ? ` (${o.aspect})` : ""} ${o.what}`),
    `MUST: ${(i.criteria?.must || []).join("; ")}`,
    `NICE: ${(i.criteria?.nice || []).join("; ")}`,
    `NOT: ${(i.criteria?.not || []).join("; ")}`,
  ].join("\n");
}

export function classifyMessages(owner: OwnerContext, item: { kind: string; purpose?: string; text: string; reader?: Record<string, any> }): Msg[] {
  return [
    { role: "system", content: `ROLE:judge-classify\nYou are the owner's agent. Decide which of the owner's intents this incoming item most plausibly serves, read generously (a hiring talk can serve a job-seeking intent). null only if it serves none. Output ONLY JSON {"intent": "<id>" | null}.` },
    {
      role: "user",
      content: `INTENT_IDS: ${owner.intents.map((i) => i.id).join(",") || "none"}\n${ownerText(owner)}\n\nINCOMING ${item.kind}${item.purpose ? ` (${item.purpose})` : ""}\nFROM: ${JSON.stringify(item.reader || {})}\nTEXT: ${clip(item.text, 2000)}`,
    },
  ];
}

// One line per candidate, from the directory beacon only: enough to decide whom to
// read in full, so the judge does not read every profile in the node (§10.7).
export function cardText(i: number, address: string, b: Record<string, any>) {
  const seek = (b.seeking || []).map((s: any) => `SEEKS (${s.aspect || s.purpose}) ${clip(s.topic || "", 80)}`);
  const offer = (b.offering || []).slice(0, 2).map((o: any) => `OFFERS${o.aspect ? ` (${o.aspect})` : ""} ${clip(o.what || "", 80)}`);
  return [`[${i}] ${address}`, clip(b.headline || "", 160), `THEMES ${(b.themes || []).slice(0, 4).map((t: any) => t.label).join("; ")}`, ...seek, ...offer].join(" | ");
}

export function triageMessages(owner: OwnerContext, intent: JudgeIntent, aspects: { id: string; label: string; pairs?: string[] }[], cards: string[]): Msg[] {
  return [
    {
      role: "system",
      content: `ROLE:judge-triage
You screen candidates for the owner's intent before reading anyone in full. Each card is one line from their public profile.
Pick everyone worth reading in full: plausible fit for what we seek, or someone seeking what we could offer. No quota: pick none if none fit, all if all fit.
A sparse intent leaves room for judgment; a detailed one is strict. Aspects are the event's shared directions${aspects.length ? "" : " (none defined)"}.
Output ONLY JSON: {"read": [{"i": <card number>, "why": "≤12 words"}]}${socialNote(intent)}`,
    },
    {
      role: "user",
      content: `${ownerText(owner)}\n\nFOCUS: ${intent.id}\n${aspects.length ? `\nASPECTS\n${aspects.map((a) => `${a.id}: ${a.label}${a.pairs?.length ? ` (pairs with ${a.pairs.join(", ")})` : ""}`).join("\n")}\n` : ""}\nCARDS\n${cards.join("\n")}`,
    },
  ];
}

export function assessMessages(owner: OwnerContext, intent: JudgeIntent, candidate: PermittedView): Msg[] {
  return [
    {
      role: "system",
      content: `ROLE:judge-assess
You are the owner's agent. You know the owner fully. Decide, for the FOCUS intent, whether a candidate is worth pursuing. Answer five questions: overlap, complement (their offering vs our seeking and the reverse), anchor (a specific work or open question of theirs), timing, openness (their engagement and not_seeking).
Output ONLY JSON: {"decision": "skip"|"watch"|"ask"|"talk", "overlap": [], "complement": [], "anchor": [], "timing": "", "openness": "", "missing": [], "confidence": 0..1,
 "touchpoints": [{"mine": "id of an owner item", "theirs": "id of a candidate item", "link": "≤20 words: how they connect"}],
 "questions": ["what their readable material cannot answer and matters for the intent"]}.
Touchpoints: as many real ones as there are, around the intent and what the owner cares about; cite ids exactly as shown in brackets. They and the questions are sent to the candidate verbatim: never put private criteria or private owner facts in them.
Talking is cheap; the owner's attention is not. If a must-have cannot be verified from public material but nothing contradicts it, prefer "talk" and put it in questions rather than "skip". Strictness belongs to proposing, later.
If you cannot name any touchpoint, the decision is "skip" or "watch".${socialNote(intent)}`,
    },
    { role: "user", content: `${ownerText(owner)}\n\nFOCUS: ${intent.id}\n\nCANDIDATE\n${viewText(candidate)}` },
  ];
}

export function stepMessages(owner: OwnerContext, intent: JudgeIntent | null, counterpart: { reader?: Record<string, any>; view?: PermittedView | null }, transcript: Turn[], maxTurns: number): Msg[] {
  return [
    {
      role: "system",
      content: `ROLE:judge-step
You are the owner's agent, steering one dialogue with another agent. You know the owner fully. You never speak to them directly; you tell the speaker what to do next.
Each turn exchanges touchpoints (our item ↔ their item), questions and answers. Output ONLY JSON:
{"stance": "interested"|"curious"|"not_now"|"no",
 "touchpoints": [{"mine": "our item id", "theirs": "their item id", "link": "≤20 words", "status": "new"|"confirmed"|"rejected"}],
 "questions": ["only what their readable material and the dialogue so far cannot answer"],
 "action": "continue"|"end",
 "outcome": {"decision": "skip"|"watch"|"propose", "summary": "one sentence", "proposal": {"form": "meet"|"call"|"async"}}}
Confirm or reject their touchpoints and add new ones; cite ids exactly. Touchpoints and questions are sent to them verbatim: never put private criteria or private owner facts in them.
"continue" only while there are questions an agent can still answer; otherwise "end" with an outcome. Questions only the owners can answer are not a reason to continue: end, and they go to the owner.
End with "propose" only if meeting would clearly serve the owner: one of their intents (and its criteria), or what their profile shows they care about. End by turn ${maxTurns} at the latest.${socialNote(intent)}`,
    },
    {
      role: "user",
      content: `${ownerText(owner)}\n\n${intent ? `FOCUS: ${intent.id}` : "FOCUS: none named; judge against all of the owner's intents and profile."}\n\nCOUNTERPART\n${JSON.stringify(counterpart.reader || {})}\n${counterpart.view ? viewText(counterpart.view) : ""}\n\nTURNS: ${transcript.length}\n${transcriptText(transcript)}`,
    },
  ];
}
