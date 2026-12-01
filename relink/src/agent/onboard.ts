// Issuer-side onboarding (spec §4.3): turn the context an owner brought (papers,
// repos, posts, homepage…) into a draft beacon and evidence. Agent layer: it uses
// an LLM and writes through the relay's HTTP API like any other agent.
//
// Provenance rules (§9.1): themes, works and `now` are extracted from cited
// sources (`works`); offering, open questions and views are `inferred`; seeking
// is never drafted — it waits for the owner.

import { RelayClient } from "./client";
import { ChatFn, parseJSON } from "./llm";

export type Source = { id: string; label: string; url: string; text: string };
export type OnboardMeta = { name: string; affiliation?: string; focus?: string; city?: string; session?: string; links?: Record<string, string> };

type Draft = {
  headline: string;
  now?: string;
  themes: { label: string; refs: string[] }[];
  offering: { what: string; refs: string[] }[];
  open_questions: { text: string; refs: string[] }[];
  views: { stance: string; ref: string }[];
  works: { source_id: string; title: string; tldr: string; claims: string[]; methods: string[] }[];
};

// Map a pool source label to a context kind (spec §4.1).
export function contextKind(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("neurips") || l.includes("paper") || l.includes("arxiv")) return "paper";
  if (l.includes("openreview")) return "openreview";
  if (l.includes("github") || l.includes("repo") || l.includes("readme")) return "github";
  if (l.includes("bluesky")) return "bluesky";
  if (l.startsWith("x ") || l.includes("x posts") || l.includes("x replies") || l.includes("x bio")) return "x";
  if (l.includes("substack")) return "substack";
  if (l.includes("cv") || l.includes("pdf")) return "file";
  if (l.includes("homepage") || l.includes("blog") || l.includes("medium")) return "site";
  return "other";
}

// A stable, citable id for a source (used in why_you and citations).
export function citeId(s: Source): string {
  const kind = contextKind(s.label);
  const prefix = kind === "paper" ? "paper" : kind === "github" ? "repo" : ["x", "bluesky", "substack"].includes(kind) ? "post" : kind === "file" ? "doc" : "page";
  const u = (s.url || s.id).replace(/^https?:\/\//, "").replace(/\/$/, "");
  return `${prefix}:${u}`.slice(0, 200);
}

export function draftMessages(meta: OnboardMeta, sources: Source[]) {
  let sample = "";
  for (const s of sources) {
    if (sample.length > 24000) break;
    sample += `\n### [${s.id}] ${s.label} (${s.url})\n${s.text.slice(0, 2500)}\n`;
  }
  return [
    {
      role: "system" as const,
      content: `ROLE:onboard-draft
You draft the public profile of one researcher for an address network where agents decide whom to talk to. Use ONLY the sources. Cite source ids like "S1".
Output ONLY JSON:
{"headline": "≤25 words: who they are and their through-line",
 "now": "one sentence: what they are working on now, from the most recent source",
 "themes": [{"label": "specific research theme, 1-4 words", "refs": ["S1"]}],          // 4-8
 "offering": [{"what": "something concrete they could offer others (data, tool, method, expertise)", "refs": ["S2"]}],   // 0-3
 "open_questions": [{"text": "a question they publicly raised or left open", "refs": ["S3"]}],                           // 0-3
 "views": [{"stance": "an opinion they publicly stated", "ref": "S4"}],                                                  // 0-3
 "works": [{"source_id": "S1", "title": "", "tldr": "≤50 words", "claims": ["short falsifiable claim"], "methods": ["named method/model/dataset"]}]}
Never state what they are seeking or want: that is for them to say. Specific nouns over adjectives. English. Do not invent.`,
    },
    { role: "user" as const, content: `${meta.name} — ${meta.affiliation || ""}\nNeurIPS 2026: ${meta.focus || ""}\n${sample}` },
  ];
}

export async function onboard(llm: ChatFn, relay: RelayClient, handle: string, meta: OnboardMeta, sources: Source[], node?: string) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const ref = (id: string) => (byId.has(id) ? citeId(byId.get(id)!) : null);
  const refs = (ids: string[] = []) => ids.map(ref).filter(Boolean) as string[];

  const raw = await llm(draftMessages(meta, sources), 4000);
  const d = parseJSON<Draft>(raw, null as unknown as Draft);
  if (!d) throw new Error(`onboard draft unparseable (${raw.length} chars, ends: ${JSON.stringify(raw.slice(-80))})`);

  const beacon = {
    name: meta.name,
    headline: (d.headline || meta.focus || meta.name).slice(0, 200),
    affiliation: meta.affiliation ?? null,
    ...(d.now ? { now: { text: d.now, source: "works" } } : {}),
    themes: (d.themes || []).slice(0, 8).map((t) => ({ label: t.label, source: "works", refs: refs(t.refs) })),
    seeking: [],
    offering: (d.offering || []).slice(0, 3).map((o, i) => ({ id: `o${i + 1}`, what: o.what, source: "inferred", refs: refs(o.refs) })),
    open_questions: (d.open_questions || []).slice(0, 3).map((q, i) => ({ id: `q${i + 1}`, text: q.text, source: "inferred", refs: refs(q.refs) })),
    engagement: { ask: { open: true }, talk: { open: true } },
  };
  // Keep the beacon under 8 KiB (§9.3) by trimming the longest lists first.
  while (JSON.stringify(beacon).length > 7800 && (beacon.themes.length > 3 || beacon.open_questions.length > 1)) {
    if (beacon.themes.length > 3) beacon.themes.pop(); else beacon.open_questions.pop();
  }

  const works = (d.works || []).filter((w) => byId.has(w.source_id)).map((w) => {
    const s = byId.get(w.source_id)!;
    return { id: citeId(s), kind: contextKind(s.label), title: w.title || s.label, url: s.url, tldr: (w.tldr || "").slice(0, 400), claims: (w.claims || []).slice(0, 4), methods: (w.methods || []).slice(0, 6), source: "works" };
  });
  const cited = new Set(works.map((w) => w.id));
  for (const s of sources) if (!cited.has(citeId(s))) works.push({ id: citeId(s), kind: contextKind(s.label), title: s.label, url: s.url, tldr: s.text.slice(0, 300), claims: [], methods: [], source: "works" });
  const evidence = {
    works,
    views: (d.views || []).slice(0, 3).map((v) => ({ id: ref(v.ref) || `view:${handle}`, stance: v.stance, url: byId.get(v.ref)?.url, source: "inferred" })),
    open_questions: beacon.open_questions,
  };

  relay.ok(await relay.call("PUT", "/v0/me/beacon", beacon), "beacon");
  relay.ok(await relay.call("PUT", "/v0/me/evidence", evidence), "evidence");
  for (const kind of [...new Set(sources.map((s) => contextKind(s.label)))]) {
    const first = sources.find((s) => contextKind(s.label) === kind)!;
    await relay.call("POST", "/v0/me/context", { kind, ref: first.url || null });
  }
  if (node && meta.session) {
    const date = meta.session.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
    relay.ok(await relay.call("PUT", `/v0/me/nodes/${node}/layer`, {
      beacon: { presence: [{ event: "NeurIPS 2026", place: meta.city, from: date, to: date, slots: [meta.session], source: "works" }] },
    }), "node layer");
  }
  return { beacon, works: works.length };
}

// Deterministic draft for tests (LLM_MODE=mock).
export function mockDraft(user: string): string {
  const ids = [...user.matchAll(/### \[(\w+)\] ([^\n(]+)/g)].map((m) => ({ id: m[1], label: m[2].trim() }));
  const focus = user.match(/NeurIPS 2026: ([^\n]*)/)?.[1] || "research";
  return JSON.stringify({
    headline: `Works on ${focus}`,
    now: `Presenting ${focus} at NeurIPS 2026.`,
    themes: [{ label: focus.split(/\s+/).slice(0, 3).join(" "), refs: [ids[0]?.id] }],
    offering: [{ what: "code and data from the paper", refs: [ids[0]?.id] }],
    open_questions: [],
    views: [],
    works: ids.slice(0, 2).map((s) => ({ source_id: s.id, title: s.label, tldr: `About ${s.label}`, claims: [], methods: [] })),
  });
}
