import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const ADMIN = { "x-admin-key": "test-admin", "content-type": "application/json" };
const BASE = "https://relay.test";

async function call(method: string, path: string, opts: { token?: string; body?: unknown; admin?: boolean } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.admin) Object.assign(headers, ADMIN);
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await SELF.fetch(`${BASE}${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, data };
}

let n = 0;
const nonce = () => `nonce-${Date.now()}-${n++}-padding`;
const uniq = () => Math.random().toString(36).slice(2, 7);

async function makeAddress(handle: string, extra: Record<string, unknown> = {}) {
  const r = await call("POST", "/admin/addresses", { admin: true, body: { handle, name: handle, ...extra } });
  expect(r.status).toBe(201);
  return r.data as { owner_token: string; agent_token: string };
}

const beacon = (who: string, extra: Record<string, unknown> = {}) => ({
  name: who,
  headline: `${who} works on agent evaluation`,
  themes: [{ label: "agent evaluation", source: "owner" }],
  seeking: [{ id: "s1", purpose: "collab", topic: "live-site agent evaluation", source: "owner" }],
  offering: [{ id: "o1", what: "production browser traces", source: "owner" }],
  open_questions: [{ id: "q1", text: "How to score memory without leaking context?", source: "owner" }],
  engagement: { talk: { open: true, purposes: ["collab"] } },
  ...extra,
});

// A small NeurIPS-shaped world: a node, three members, one outsider.
async function world() {
  const s = uniq();
  const node = `neurips-${s}`;
  const h = { alice: `alice-${s}`, bob: `bob-${s}`, carol: `carol-${s}`, dave: `dave-${s}` };
  const t = {
    alice: await makeAddress(h.alice), bob: await makeAddress(h.bob),
    carol: await makeAddress(h.carol), dave: await makeAddress(h.dave),
  };
  for (const k of Object.keys(h) as (keyof typeof h)[]) {
    expect((await call("PUT", "/v0/me/beacon", { token: t[k].owner_token, body: beacon(k) })).status).toBe(200);
  }
  const created = await call("POST", "/admin/nodes", { admin: true, body: { id: node, name: "NeurIPS test", window: { from: "2026-01-01", to: "2099-12-31" }, context: { tracks: ["agents"] } } });
  expect(created.status).toBe(201);
  const personal = async (handle: string, role = "author") =>
    (await call("POST", `/admin/nodes/${node}/codes`, { admin: true, body: { type: "personal", role, expires_at: "2099-01-01T00:00:00Z", bound_to: handle } })).data.codes[0] as string;
  const shared = (await call("POST", `/admin/nodes/${node}/codes`, { admin: true, body: { type: "shared", role: "attendee", max_redemptions: 50, expires_at: "2099-01-01T00:00:00Z" } })).data.codes[0] as string;
  for (const k of ["alice", "bob"] as const) {
    const j = await call("POST", "/v0/me/nodes/join", { token: t[k].owner_token, body: { code: await personal(h[k]) } });
    expect(j.status).toBe(200);
    expect(j.data.via).toBe("code:personal");
  }
  expect((await call("POST", "/v0/me/nodes/join", { token: t.carol.owner_token, body: { code: shared } })).data.role).toBe("attendee");
  return { s, node, h, t, shared, personal };
}

describe("addresses and credentials", () => {
  it("serves issuer metadata", async () => {
    const r = await call("GET", "/.well-known/andbot.json");
    expect(r.data.protocol).toBe("https://and.bot/ext/v0");
  });

  it("never reassigns a handle", async () => {
    const h = `taken-${uniq()}`;
    await makeAddress(h);
    expect((await call("POST", "/admin/addresses", { admin: true, body: { handle: h } })).status).toBe(409);
    expect((await call("POST", "/admin/addresses", { admin: true, body: { handle: "auth" } })).data.error).toBe("bad_handle");
  });

  it("rejects an inferred seeking until the owner confirms it", async () => {
    const t = await makeAddress(`inf-${uniq()}`);
    const r = await call("PUT", "/v0/me/beacon", { token: t.owner_token, body: beacon("x", { seeking: [{ id: "s1", purpose: "collab", topic: "t", source: "inferred" }] }) });
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("unconfirmed_seeking");
  });

  it("keeps an addressed credential out of discovery until a proof arrives", async () => {
    const h = `vis-${uniq()}`;
    const t = await makeAddress(h);
    await call("PUT", "/v0/me/beacon", { token: t.owner_token, body: beacon(h, { headline: `unique-${h} researcher` }) });
    let f = await call("GET", `/v0/find?q=unique-${h}`);
    expect(f.data.results).toHaveLength(0);
    const proved = await call("POST", `/admin/addresses/${h}/proof`, { admin: true, body: { kind: "github", ref: "https://github.com/x", method: "oauth" } });
    expect(proved.data.state).toBe("visible");
    f = await call("GET", `/v0/find?q=unique-${h}`);
    expect(f.data.results.map((r: any) => r.address)).toEqual([`${h}.and.bot`]);
    expect(f.data.results[0].beacon.sig).toMatch(/^hs256:/);
  });

  it("accepts local folders and coding sessions as context without their raw content", async () => {
    const t = await makeAddress(`ctx-${uniq()}`);
    const r = await call("POST", "/v0/me/context", { token: t.owner_token, body: { kind: "claude_code_sessions", ref: "/Users/me/.claude/projects/secret", label: "agent infra sessions" } });
    expect(r.status).toBe(200);
    const entry = r.data.context.find((c: any) => c.kind === "claude_code_sessions");
    expect(entry.ref).toBe("agent infra sessions");
    expect(JSON.stringify(r.data)).not.toContain("/Users/me");
  });
});

describe("nodes and event codes", () => {
  it("serves the node layer only to co-members", async () => {
    const w = await world();
    await call("PUT", `/v0/me/nodes/${w.node}/layer`, { token: w.t.alice.owner_token, body: { beacon: { presence: [{ event: "NeurIPS", from: "2026-12-02", to: "2026-12-07", slots: ["Poster #12 Wed 11:00"] }] } } });
    const asBob = await call("GET", `/a/${w.h.alice}/.well-known/andbot-beacon.json?node=${w.node}`, { token: w.t.bob.owner_token });
    expect(asBob.status).toBe(200);
    expect(asBob.data.presence[0].audience).toBe(`node:${w.node}`);
    const asDave = await call("GET", `/a/${w.h.alice}/.well-known/andbot-beacon.json?node=${w.node}`, { token: w.t.dave.owner_token });
    expect(asDave.status).toBe(403);
    const global = await call("GET", `/a/${w.h.alice}/.well-known/andbot-beacon.json`);
    expect(global.data.presence).toBeUndefined();
  });

  it("lists strongly-admitted co-members in find, but not to outsiders", async () => {
    const w = await world();
    const bob = await call("GET", `/v0/find?node=${w.node}`, { token: w.t.bob.owner_token });
    expect(bob.data.results.map((r: any) => r.address)).toContain(`${w.h.alice}.and.bot`);
    // carol came in on a shared code: a member, but not listed to others while only `addressed`
    expect(bob.data.results.map((r: any) => r.address)).not.toContain(`${w.h.carol}.and.bot`);
    expect((await call("GET", `/v0/find?node=${w.node}`, { token: w.t.dave.owner_token })).status).toBe(403);
    const daveGlobal = await call("GET", `/v0/find?q=evaluation`, { token: w.t.dave.owner_token });
    expect(daveGlobal.data.results.map((r: any) => r.address)).not.toContain(`${w.h.alice}.and.bot`);
  });

  it("caps shared codes at attendee and downgrades on revoke", async () => {
    const w = await world();
    const bad = await call("POST", `/admin/nodes/${w.node}/codes`, { admin: true, body: { type: "shared", role: "author", max_redemptions: 5, expires_at: "2099-01-01T00:00:00Z" } });
    expect(bad.data.error).toBe("shared_code_role");
    expect((await call("GET", `/a/${w.h.alice}/.well-known/andbot-beacon.json?node=${w.node}`, { token: w.t.carol.owner_token })).status).toBe(200);
    await call("POST", `/admin/nodes/${w.node}/revoke`, { admin: true, body: { code: w.shared } });
    expect((await call("GET", `/a/${w.h.alice}/.well-known/andbot-beacon.json?node=${w.node}`, { token: w.t.carol.owner_token })).status).toBe(403);
  });

  it("binds personal codes to one address and lets members read the event log", async () => {
    const w = await world();
    const code = await w.personal(w.h.alice);
    const r = await call("POST", "/v0/me/nodes/join", { token: w.t.dave.owner_token, body: { code } });
    expect(r.data.error).toBe("code_bound_elsewhere");
    const ev = await call("GET", `/v0/nodes/${w.node}/events`, { token: w.t.bob.owner_token });
    expect(ev.data.events.filter((e: any) => e.type === "node.member_joined")).toHaveLength(3);
    expect((await call("GET", `/v0/nodes/${w.node}/events`, { token: w.t.dave.owner_token })).status).toBe(403);
  });
});

describe("intents and agent dialogue", () => {
  async function eventIntent(w: Awaited<ReturnType<typeof world>>, who: "alice" | "bob") {
    const r = await call("POST", "/v0/me/intents", {
      token: w.t[who].owner_token,
      body: { kind: "event", node: w.node, title: "find eval collaborators", scope: { actions: ["read", "ask", "watch", "talk"], purposes: ["collab"] }, criteria: { must: ["ran agents on live sites"] } },
    });
    expect(r.status).toBe(201);
    return r.data.id as string;
  }

  it("requires agents to act under an active intent, within its scope", async () => {
    const w = await world();
    const talk = (body: Record<string, unknown>) => call("POST", "/v0/send", { token: w.t.bob.agent_token, body: { kind: "talk", to: `${w.h.alice}.and.bot`, purpose: "collab", why_you: ["q1"], text: "hi", nonce: nonce(), ...body } });
    expect((await talk({})).data.error).toBe("intent_required");
    const intent = await eventIntent(w, "bob");
    expect((await call("POST", "/v0/send", { token: w.t.bob.agent_token, body: { kind: "talk", to: `${w.h.dave}.and.bot`, purpose: "collab", why_you: ["q1"], text: "hi", nonce: nonce(), intent_id: intent } })).data.error).toBe("outside_intent_scope");
    expect((await talk({ intent_id: intent, kind: "ping" })).data.error).toBe("outside_intent_scope");
    expect((await talk({ intent_id: intent, why_you: [] })).data.error).toBe("why_you_missing");
    await call("POST", `/v0/me/intents/${intent}/pause`, { token: w.t.bob.owner_token });
    expect((await talk({ intent_id: intent })).data.error).toBe("intent_inactive");
  });

  it("runs a dialogue: stamped identity, reply by thread, both owners can read it", async () => {
    const w = await world();
    const bobIntent = await eventIntent(w, "bob");
    const aliceIntent = await eventIntent(w, "alice");
    const open = await call("POST", "/v0/send", {
      token: w.t.bob.agent_token,
      body: { kind: "talk", to: `${w.h.alice}.and.bot`, purpose: "collab", why_you: ["q1"], intent_id: bobIntent, text: "We have live traces; do you have a method?", assessment: { decision: "talk", missing: ["academic co-authors?"] }, nonce: nonce() },
    });
    expect(open.status).toBe(202);
    const thread = open.data.thread;

    const claim = await call("POST", "/v0/me/mailbox/claim", { token: w.t.alice.agent_token, body: {} });
    const item = claim.data.items.find((i: any) => i.envelope.kind === "talk");
    const e = item.envelope;
    expect(e.from.sub).toMatch(/^pw_/);
    expect(e.reader.headline).toContain("works on agent evaluation");
    expect(e.reader.nodes[0].node).toBe(w.node);
    expect(e.chain[0]).toMatchObject({ type: "intent", kind: "event" });
    expect(e.chain[0].criteria).toBeUndefined();
    const wire = JSON.stringify(e);
    expect(wire).not.toContain(w.h.bob);           // the recipient never learns the sender's address
    expect(wire).not.toContain("live sites");       // private criteria never leave the owner's side

    // Alice's agent answers by thread alone; the relay routes it back.
    const reply = await call("POST", "/v0/send", {
      token: w.t.alice.agent_token,
      body: { kind: "talk", thread, intent_id: aliceIntent, text: "Yes. Let's meet.", outcome: { decision: "propose", summary: "fit" }, nonce: nonce() },
    });
    expect(reply.status).toBe(202);
    const bobBox = await call("POST", "/v0/me/mailbox/claim", { token: w.t.bob.agent_token, body: {} });
    expect(bobBox.data.items.some((i: any) => i.envelope.thread === thread && i.envelope.outcome?.decision === "propose")).toBe(true);

    // A stranger cannot post into the thread.
    expect((await call("POST", "/v0/send", { token: w.t.carol.owner_token, body: { kind: "talk", thread, text: "me too", nonce: nonce() } })).data.error).toBe("not_in_thread");

    for (const k of ["alice", "bob"] as const) {
      const d = await call("GET", "/v0/me/dialogues", { token: w.t[k].owner_token });
      expect(d.data.dialogues[0].thread).toBe(thread);
      const turns = await call("GET", `/v0/me/dialogues/${thread}`, { token: w.t[k].owner_token });
      expect(turns.data.turns).toHaveLength(2);
    }
    const aliceView = await call("GET", "/v0/me/dialogues", { token: w.t.alice.owner_token });
    expect(aliceView.data.dialogues[0].outcome.mine.decision).toBe("propose");
  });

  it("applies the recipient's structured policy", async () => {
    const w = await world();
    await call("PUT", "/v0/me/beacon", { token: w.t.alice.owner_token, body: beacon("alice", { engagement: { talk: { open: true, min_tier: "named" } } }) });
    const intent = await eventIntent(w, "bob");
    const r = await call("POST", "/v0/send", { token: w.t.bob.agent_token, body: { kind: "talk", to: `${w.h.alice}.and.bot`, purpose: "collab", why_you: ["q1"], intent_id: intent, text: "hi", nonce: nonce() } });
    expect(r.data).toMatchObject({ error: "tier_required", min_tier: "named" });
  });

  it("keeps interest sets owner-only", async () => {
    const w = await world();
    const intent = await eventIntent(w, "bob");
    await call("PUT", `/v0/me/intents/${intent}/interests`, { token: w.t.bob.agent_token, body: { address: `${w.h.alice}.and.bot`, state: "watching", assessment: { decision: "watch" } } });
    const mine = await call("GET", `/v0/me/intents/${intent}/interests`, { token: w.t.bob.owner_token });
    expect(mine.data.interests[0].state).toBe("watching");
    expect((await call("GET", `/v0/me/intents/${intent}/interests`, { token: w.t.alice.owner_token })).status).toBe(404);
  });
});

describe("mailbox semantics", () => {
  it("leases, acks, dedupes and rejects nonce reuse", async () => {
    const w = await world();
    const asker = (await call("POST", "/admin/tokens", { admin: true, body: { tier: "role_verified", role: "recruiter" } })).data.token;
    const body = { kind: "ping", to: `${w.h.alice}.and.bot`, purpose: "hire", why_you: ["q1"], text: "Role on our eval team", nonce: "fixed-nonce-0000001" };
    const a = await call("POST", "/v0/send", { token: asker, body });
    const b = await call("POST", "/v0/send", { token: asker, body });
    expect(b.data).toMatchObject({ id: a.data.id, duplicate: true });
    expect((await call("POST", "/v0/send", { token: asker, body: { ...body, text: "changed" } })).status).toBe(409);

    const c1 = await call("POST", "/v0/me/mailbox/claim", { token: w.t.alice.agent_token, body: { lease_seconds: 60 } });
    const ping = c1.data.items.find((i: any) => i.envelope.kind === "ping");
    expect(ping.lane).toBe("peer");
    expect(ping.envelope.from).toMatchObject({ tier: "role_verified", role: "recruiter", name: null });
    const c2 = await call("POST", "/v0/me/mailbox/claim", { token: w.t.alice.agent_token, body: {} });
    expect(c2.data.items.find((i: any) => i.id === ping.id)).toBeUndefined();   // leased, not redelivered
    expect((await call("POST", "/v0/me/mailbox/ack", { token: w.t.alice.agent_token, body: { id: ping.id, lease_id: "wrong", disposition: "digest" } })).status).toBe(409);
    const ok = await call("POST", "/v0/me/mailbox/ack", { token: w.t.alice.agent_token, body: { id: ping.id, lease_id: c1.data.lease_id, disposition: "escalated" } });
    expect(ok.data.state).toBe("done");

    // Reply finds the asker, who has no address.
    const rep = await call("POST", "/v0/send", { token: w.t.alice.agent_token, body: { kind: "reply", reply_to: ping.id, text: "Forwarded to the owner.", nonce: nonce() } });
    expect(rep.status).toBe(202);
    const inbox = await call("POST", "/v0/inbox/claim", { token: asker, body: {} });
    expect(inbox.data.items[0].envelope.body.text).toBe("Forwarded to the owner.");
  });

  it("requires purpose and why_you on pings", async () => {
    const w = await world();
    const asker = (await call("POST", "/admin/tokens", { admin: true, body: {} })).data.token;
    expect((await call("POST", "/v0/send", { token: asker, body: { kind: "ping", to: `${w.h.alice}.and.bot`, why_you: ["q1"], text: "x", nonce: nonce() } })).data.error).toBe("purpose_required");
    expect((await call("POST", "/v0/send", { token: asker, body: { kind: "ping", to: `${w.h.alice}.and.bot`, purpose: "hire", text: "x", nonce: nonce() } })).data.error).toBe("why_you_missing");
  });
});

describe("watching", () => {
  it("tells watchers what changed, never the content", async () => {
    const w = await world();
    expect((await call("POST", "/v0/me/watch", { token: w.t.bob.owner_token, body: { address: `${w.h.alice}.and.bot` } })).status).toBe(200);
    await call("PUT", "/v0/me/beacon", { token: w.t.alice.owner_token, body: beacon("alice", { seeking: [{ id: "s2", purpose: "speak", topic: "secret new topic", source: "owner" }] }) });
    const box = await call("POST", "/v0/me/mailbox/claim", { token: w.t.bob.agent_token, body: {} });
    const notice = box.data.items.find((i: any) => i.envelope.kind === "notice");
    expect(notice.lane).toBe("background");
    expect(notice.envelope.ext).toMatchObject({ event: "beacon.updated", address: `${w.h.alice}.and.bot` });
    expect(notice.envelope.ext.changed).toContain("seeking:s2");
    expect(JSON.stringify(notice)).not.toContain("secret new topic");
  });
});

describe("A2A binding", () => {
  it("maps message/send to an envelope and serves the agent card", async () => {
    const w = await world();
    const card = await call("GET", `/a/${w.h.alice}/.well-known/agent-card.json`);
    expect(card.data.capabilities.extensions[0].uri).toBe("https://and.bot/ext/v0");
    const asker = (await call("POST", "/admin/tokens", { admin: true, body: {} })).data.token;
    const r = await call("POST", `/a2a/${w.h.alice}`, {
      token: asker,
      body: { jsonrpc: "2.0", id: 1, method: "message/send", params: { message: { messageId: crypto.randomUUID(), parts: [{ kind: "text", text: "What is q1 about?" }] } } },
    });
    expect(r.data.result.parts[0].data["https://and.bot/ext/v0"].state).toBe("queued");
    const unauth = await call("POST", `/a2a/${w.h.alice}`, { body: { jsonrpc: "2.0", id: 2, method: "message/send", params: { message: { parts: [{ kind: "text", text: "x" }] } } } });
    expect(unauth.data.error.message).toBe("unauthorized");
  });
});
