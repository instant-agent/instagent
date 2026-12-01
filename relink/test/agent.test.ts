import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

// The hosted intent agent, end to end, with the deterministic mock LLM:
// two owners in one node, each with an event intent; their agents find each
// other in keep mode, talk, and each reports a proposal to its own owner.

async function call(method: string, path: string, opts: { token?: string; body?: unknown; admin?: boolean } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.admin) headers["x-admin-key"] = "test-admin";
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await SELF.fetch(`https://relay.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* text */ }
  return { status: res.status, data };
}
const admin = (method: string, path: string, body?: unknown) => call(method, path, { admin: true, body });

const CANARY_CRITERIA = "CANARY-CRITERIA-7f3a";
const CANARY_OTHER_NODE = "CANARY-OTHERNODE-91bd";
const CANARY_PRIVATE_SEEKING = "CANARY-SILENT-22c0";

async function setup() {
  const s = Math.random().toString(36).slice(2, 7);
  const node = `np-${s}`, other = `side-${s}`;
  const h = { alice: `alice-${s}`, bob: `bob-${s}` };
  const tok: Record<string, { owner_token: string }> = {};
  for (const [k, handle] of Object.entries(h)) tok[k] = (await admin("POST", "/admin/addresses", { handle, name: k })).data;

  for (const n of [node, other]) await admin("POST", "/admin/nodes", { id: n, name: n, window: { from: "2026-01-01", to: "2099-12-31" } });
  const join = async (k: string, n: string) => {
    const code = (await admin("POST", `/admin/nodes/${n}/codes`, { type: "personal", role: "author", expires_at: "2099-01-01T00:00:00Z", bound_to: h[k as keyof typeof h] })).data.codes[0];
    expect((await call("POST", "/v0/me/nodes/join", { token: tok[k].owner_token, body: { code } })).status).toBe(200);
  };
  await join("alice", node); await join("bob", node); await join("alice", other);

  for (const k of ["alice", "bob"]) {
    const r = await call("PUT", "/v0/me/beacon", {
      token: tok[k].owner_token,
      body: {
        name: k, headline: `${k} works on agent evaluation`,
        themes: [{ label: "agent evaluation", source: "works" }],
        seeking: [{ id: "s1", purpose: "collab", topic: "live-site agent evaluation", source: "owner" }],
        offering: [{ id: "o1", what: `${k}'s benchmark harness`, source: "owner" }],
        open_questions: [{ id: "q1", text: "How to evaluate memory without leakage?", source: "owner" }],
        engagement: { talk: { open: true, purposes: ["collab"] } },
      },
    });
    expect(r.status).toBe(200);
    await call("PUT", "/v0/me/evidence", { token: tok[k].owner_token, body: { works: [{ id: "paper:np/1", title: `${k}'s paper`, tldr: "A benchmark for live-site agents." }] } });
    await call("PUT", `/v0/me/nodes/${node}/layer`, { token: tok[k].owner_token, body: { beacon: { presence: [{ event: "NeurIPS", from: "2026-12-02", to: "2026-12-07", slots: [`${k} poster Wed 11:00`] }] } } });
    const intent = await call("POST", "/v0/me/intents", {
      token: tok[k].owner_token,
      body: { kind: "event", node, title: "Find evaluation collaborators", seeking: ["s1"], scope: { actions: ["read", "ask", "watch", "talk"], purposes: ["collab"] }, criteria: { must: [CANARY_CRITERIA] } },
    });
    expect(intent.status).toBe(201);
  }
  // Alice also has material that Bob may not read: another node's layer, and a silent intent.
  await call("PUT", `/v0/me/nodes/${other}/layer`, { token: tok.alice.owner_token, body: { beacon: { open_questions: [{ id: "q9", text: CANARY_OTHER_NODE, source: "owner" }] } } });
  await call("POST", "/v0/me/intents", { token: tok.alice.owner_token, body: { kind: "standing", title: CANARY_PRIVATE_SEEKING, publish: "silent", scope: { actions: ["read"] } } });

  for (const k of ["alice", "bob"]) expect((await admin("POST", `/admin/agents/${h[k as keyof typeof h]}/host`, { tick_seconds: 0, budget: { assess: 5, open: 1 } })).status).toBe(201);
  return { h, tok, node };
}

const tick = (h: string) => admin("POST", `/admin/agents/${h}/tick`);

describe("hosted intent agents at an event", () => {
  it("find each other, talk, and each propose to their own owner", async () => {
    const { h, tok } = await setup();

    // Bob's agent goes first: keep mode finds Alice in the node and opens a dialogue.
    const b1 = await tick(h.bob);
    expect(b1.data).toMatchObject({ opened: 1 });
    // Alice's agent: receives the opening turn and continues; its own keep mode sees Bob is already in a dialogue? It opens one too, at most.
    await tick(h.alice);
    // Back and forth until both sides have closed.
    for (let i = 0; i < 4; i++) { await tick(h.bob); await tick(h.alice); }

    const bobOut = (await admin("GET", `/admin/agents/${h.bob}/outbox`)).data.outbox;
    const aliceOut = (await admin("GET", `/admin/agents/${h.alice}/outbox`)).data.outbox;
    expect(bobOut.some((o: any) => o.kind === "proposal")).toBe(true);
    expect(aliceOut.some((o: any) => o.kind === "proposal")).toBe(true);

    // Owners can read every turn their agent took part in.
    const dialogues = (await call("GET", "/v0/me/dialogues", { token: tok.bob.owner_token })).data.dialogues;
    const opened = dialogues.find((d: any) => d.opened_by === "me");
    expect(opened.outcome.mine.decision).toBe("propose");
    expect(opened.outcome.theirs.decision).toBe("propose");

    // Bob's interest set records the outcome for Alice.
    const intents = (await call("GET", "/v0/me/intents", { token: tok.bob.owner_token })).data.intents;
    const ev = intents.find((i: any) => i.kind === "event");
    const interests = (await call("GET", `/v0/me/intents/${ev.id}/interests`, { token: tok.bob.owner_token })).data.interests;
    expect(interests.find((x: any) => x.address === `${h.alice}.and.bot`).state).toBe("proposed");
  });

  it("never puts what the counterpart may not read into the speaker's context (canary)", async () => {
    const { h } = await setup();
    await tick(h.bob);
    for (let i = 0; i < 3; i++) { await tick(h.alice); await tick(h.bob); }

    const speaker = (await admin("GET", `/admin/agents/${h.alice}/prompts?role=speaker`)).data.prompts as { content: string }[];
    const judge = (await admin("GET", `/admin/agents/${h.alice}/prompts?role=judge-step`)).data.prompts as { content: string }[];
    expect(speaker.length).toBeGreaterThan(0);
    // The judge is the owner's agent: it sees the private criteria and every layer of its own owner...
    expect(judge.some((p) => p.content.includes(CANARY_CRITERIA))).toBe(true);
    expect(judge.some((p) => p.content.includes(CANARY_OTHER_NODE))).toBe(true);
    expect(judge.some((p) => p.content.includes("THE OWNER") && p.content.includes("alice's benchmark harness"))).toBe(true);
    // ...and the speaker never does, nor the other node's layer, nor a silent intent.
    for (const p of speaker) {
      expect(p.content).not.toContain(CANARY_CRITERIA);
      expect(p.content).not.toContain(CANARY_OTHER_NODE);
      expect(p.content).not.toContain(CANARY_PRIVATE_SEEKING);
    }
    // The shared node's layer is fair game, and does reach the speaker.
    expect(speaker.some((p) => p.content.includes("alice poster Wed 11:00"))).toBe(true);
  });

  it("answers an ask from the public layer and replies to an asker with no address", async () => {
    const { h } = await setup();
    const asker = (await admin("POST", "/admin/tokens", { tier: "role_verified", role: "researcher" })).data.token;
    await call("POST", "/v0/send", { token: asker, body: { kind: "ask", to: `${h.alice}.and.bot`, text: "What is q1 about?", nonce: "ask-nonce-0000000001" } });
    await tick(h.alice);
    const inbox = (await call("POST", "/v0/inbox/claim", { token: asker, body: {} })).data.items;
    expect(inbox[0].envelope.kind).toBe("reply");
    expect(inbox[0].envelope.body.text).toContain("[mock speaker]");
    const speaker = (await admin("GET", `/admin/agents/${h.alice}/prompts?role=speaker`)).data.prompts as { content: string }[];
    // An asker shares no node with Alice: the speaker answering them sees the global layer only.
    // (Other speaker prompts in this tick are Alice's own keep-mode openings to co-members.)
    const answering = speaker.filter((p) => p.content.includes("What is q1 about?"));
    expect(answering).toHaveLength(1);
    expect(answering[0].content).not.toContain("alice poster Wed 11:00");
  });
});

describe("issuer onboarding", () => {
  it("drafts a beacon from sources with provenance, and never drafts seeking", async () => {
    const s = Math.random().toString(36).slice(2, 7);
    const handle = `pool-${s}`, node = `np-${s}`;
    await admin("POST", "/admin/addresses", { handle, name: "Pool Person" });
    await admin("POST", "/admin/nodes", { id: node, name: node, window: { from: "2026-01-01", to: "2099-12-31" } });
    expect((await admin("POST", `/admin/nodes/${node}/admit`, { handle, method: "program_listing", role: "author" })).status).toBe(200);
    const r = await admin("POST", `/admin/onboard/${handle}`, {
      node,
      meta: { name: "Pool Person", affiliation: "UMass", focus: "Blackboard multi-agent data discovery", city: "Atlanta", session: "Atlanta Poster Session 5 · 2026-12-11T07:00" },
      sources: [
        { id: "S1", label: "NeurIPS 2026 paper (title + abstract)", url: "https://neurips.cc/virtual/2026/poster/1", text: "Blackboard systems for data lakes." },
        { id: "S2", label: "Repo README: grepseek", url: "https://github.com/x/grepseek", text: "A grep-based search agent." },
        { id: "S3", label: "x posts (own)", url: "https://x.com/x", text: "Posts." },
      ],
    });
    expect(r.status).toBe(200);
    const beacon = (await call("GET", `/a/${handle}/.well-known/andbot-beacon.json`)).data;
    expect(beacon.seeking).toEqual([]);
    expect(beacon.themes[0]).toMatchObject({ source: "works", refs: ["paper:neurips.cc/virtual/2026/poster/1"] });
    expect(beacon.offering[0].source).toBe("inferred");
    const ev = (await call("GET", `/a/${handle}/.well-known/andbot-evidence.json`)).data;
    expect(ev.works.map((w: any) => w.id)).toEqual(["paper:neurips.cc/virtual/2026/poster/1", "repo:github.com/x/grepseek", "post:x.com/x"]);
    const cred = (await call("GET", `/a/${handle}/.well-known/andbot-credential.json`)).data;
    expect(cred.state).toBe("addressed");   // admitted to the node, not yet proven to the network
  });
});

describe("two-layer intents", () => {
  it("serves a node's aspect vocabulary and accepts seeking tagged with an aspect", async () => {
    const { h, tok, node } = await setup();
    const aspects = [{ id: "job-seeking", label: "looking for a job", purpose: "hire", pairs: ["hiring"] }, { id: "hiring", label: "hiring", purpose: "hire" }];
    expect((await admin("PUT", `/admin/nodes/${node}/aspects`, { aspects })).status).toBe(200);
    expect((await call("GET", `/n/${node}/node.json`)).data.aspects).toEqual(aspects);
    expect((await admin("PUT", `/admin/nodes/${node}/aspects`, { aspects: [{ id: "Bad Id", label: "x", purpose: "hire" }] })).status).toBe(400);

    const beacon = { name: "bob", headline: "bob works on agent evaluation", themes: [{ label: "agent evaluation", source: "works" }],
      seeking: [{ id: "s1", purpose: "hire", aspect: "job-seeking", topic: "RL infra job", source: "owner" }] };
    expect((await call("PUT", "/v0/me/beacon", { token: tok.bob.owner_token, body: beacon })).status).toBe(200);
    expect((await call("GET", `/a/${h.bob}/.well-known/andbot-beacon.json`)).data.seeking[0].aspect).toBe("job-seeking");

    // Keep mode screens one-line cards first, then reads the picks in full.
    await tick(h.alice);
    const triage = (await admin("GET", `/admin/agents/${h.alice}/prompts?role=judge-triage`)).data.prompts as { content: string }[];
    expect(triage.some((p) => p.content.includes("SEEKS (job-seeking) RL infra job") && p.content.includes("job-seeking: looking for a job (pairs with hiring)"))).toBe(true);
  });
});

describe("structured dialogue", () => {
  it("exchanges touchpoints and questions as data, keeps the wire to readable ids, and reports to the owner", async () => {
    const { h } = await setup();
    await tick(h.bob);
    for (let i = 0; i < 4; i++) { await tick(h.alice); await tick(h.bob); }
    const bobOut = (await admin("GET", `/admin/agents/${h.bob}/outbox`)).data.outbox as any[];
    const proposal = bobOut.find((o) => o.kind === "proposal");
    const r = JSON.parse(proposal.text);
    expect(r.decision).toBe("propose");
    // Only touchpoints citing what the counterpart may read survive; "private-id" never went out.
    expect(r.touchpoints.map((t: any) => t.mine)).not.toContain("private-id");
    expect(r.touchpoints.some((t: any) => t.mine === "o1" && t.theirs === "q1")).toBe(true);
    // Their question the speaker could not answer from public material reached the owner.
    expect(bobOut.some((o) => o.kind === "question" && JSON.parse(o.text).questions[0].includes("live sites"))).toBe(true);
  });
});

describe("social mode", () => {
  it("assigns an off-hours interest tagged mode=social, with parties in presence", async () => {
    const { node, h, tok } = await setup();
    const aspects = [{ id: "move", label: "a morning run, swim, climb or hike", purpose: "meet", pairs: ["move"] }];
    expect((await admin("PUT", `/admin/nodes/${node}/aspects`, { aspects })).status).toBe(200);
    const parties = [{ id: "p1", name: "Sunrise Run", city: "atlanta", night: "2026-12-08" }, { id: "p2", name: "Late Bar", city: "atlanta", night: "2026-12-09" }];
    const r = await admin("POST", `/admin/experiment/interest/${h.alice}`, { node, aspect: "move", style: "detailed", city: "atlanta", parties });
    expect(r.status).toBe(200);
    expect(r.data.mode).toBe("social");
    expect(r.data.parties).toEqual(["p1"]);
    const beacon = (await call("GET", `/a/${h.alice}/.well-known/andbot-beacon.json`)).data;
    const s = beacon.seeking.find((x: any) => x.aspect === "move");
    expect(s.purpose).toBe("meet");
    expect(s.detail).toContain("Sunrise Run");
    expect(beacon.presence.some((p: any) => p.event === "social:atlanta" && p.slots.some((x: string) => x.startsWith("party p1")))).toBe(true);
    const intents = (await call("GET", "/v0/me/intents", { token: tok.alice.owner_token })).data.intents;
    const i = intents.find((x: any) => x.id === r.data.intent);
    expect(i.scope.mode).toBe("social");
    expect(i.scope.purposes).toEqual(["meet"]);
  });
});
