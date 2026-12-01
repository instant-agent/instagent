import { DurableObject } from "cloudflare:workers";
import { RelayClient } from "./client";
import { ChatFn, LLMEnv, Msg, chooseLLM, parseJSON } from "./llm";
import {
  Exchange, JudgeIntent, OwnerContext, PermittedView, Touchpoint, Turn, turnMessages, viewIds, answerMessages, assessMessages, cardText, classifyMessages, speakerMessages, stepMessages, triageMessages,
} from "./prompts";

// The issuer-hosted intent agent (spec §10). One Durable Object per address.
// It works in two modes on every tick:
//   receive — claim the mailbox and handle what others sent, judged against the owner's intents;
//   keep    — between messages, read the network within each intent's scope and keep its interest set.
// It reaches the relay only through the public HTTP API (RelayClient).

type Config = {
  handle: string;
  address: string;
  agent_token: string;
  tick_seconds: number;
  max_turns: number;
  default_intent: string;           // standing "answer people who reach out" intent
  budget?: { assess?: number; open?: number };   // optional pacing; unset = the judge decides everything
};

type AgentEnv = LLMEnv & { ISSUER_DOMAIN: string };

// No fixed caps on whom to read or talk to: the judge decides (feedback: judgment over rules).
// max_turns is only a runaway backstop; the judge ends dialogues itself.
const DEFAULTS = { tick_seconds: 300, max_turns: 20 };

export class HostedAgentDO extends DurableObject<AgentEnv> {
  private sql: SqlStorage;
  constructor(ctx: DurableObjectState, env: AgentEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS owner_outbox (
          id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, intent TEXT, thread TEXT, counterpart TEXT, text TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS prompts (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT, content TEXT);
        CREATE TABLE IF NOT EXISTS reassess (address TEXT PRIMARY KEY);
      `);
    });
  }

  // ---------- setup ----------

  async host(c: { handle: string; address: string; agent_token: string; tick_seconds?: number; max_turns?: number; budget?: Config["budget"] }) {
    const relay = await this.relay(c.agent_token);
    const existing = await this.ctx.storage.get<Config>("config");
    let def = existing?.default_intent;
    if (!def) {
      const r = relay.ok(await relay.call("POST", "/v0/me/intents", {
        kind: "standing", title: "Answer people who reach out", publish: "silent", scope: { actions: ["ask", "talk"] },
      }), "default intent");
      def = r.id as string;
    }
    const cfg: Config = { ...DEFAULTS, ...existing, ...c, default_intent: def!, budget: c.budget ?? existing?.budget };
    await this.ctx.storage.put("config", cfg);
    if (cfg.tick_seconds > 0) await this.ctx.storage.setAlarm(Date.now() + cfg.tick_seconds * 1000);
    return { handle: cfg.handle, default_intent: def };
  }

  async alarm() {
    const cfg = await this.cfg();
    try { await this.tick(); } finally {
      if (cfg.tick_seconds > 0) await this.ctx.storage.setAlarm(Date.now() + cfg.tick_seconds * 1000);
    }
  }

  // ---------- one tick: receive, then keep ----------

  async tick() {
    const cfg = await this.cfg();
    const relay = await this.relay(cfg.agent_token);
    const llm = this.llm();
    const intents = await this.activeIntents(relay);
    const owner = await this.ownerContext(cfg, relay, intents);
    const report = { received: 0, assessed: 0, opened: 0 };

    const claim = relay.ok(await relay.call("POST", "/v0/me/mailbox/claim", { limit: 20, lease_seconds: 300 }), "claim");
    for (const item of claim.items as { id: string; lane: string; envelope: any }[]) {
      const disposition = await this.receive(cfg, relay, llm, intents, owner, item.envelope);
      relay.ok(await relay.call("POST", "/v0/me/mailbox/ack", { id: item.id, lease_id: claim.lease_id, ...disposition }), "ack");
      report.received++;
    }

    for (const intent of intents.filter((i) => i.id !== cfg.default_intent && i.kind !== "one_shot")) {
      const r = await this.keep(cfg, relay, llm, owner, intent);
      report.assessed += r.assessed;
      report.opened += r.opened;
    }
    return report;
  }

  // ---------- receive ----------

  private async receive(cfg: Config, relay: RelayClient, llm: ChatFn, intents: JudgeIntent[], owner: OwnerContext, e: any): Promise<{ disposition: string; intent?: string }> {
    if (e.kind === "notice") {
      if (e.ext?.event === "beacon.updated" && e.ext.address) this.sql.exec("INSERT OR IGNORE INTO reassess (address) VALUES (?)", e.ext.address);
      return { disposition: "digest" };
    }

    const shared: string[] = (e.reader?.nodes || []).map((n: any) => n.node);
    const mine = await this.view(relay, cfg.address, shared);
    const serving = intents.filter((i) => i.id !== cfg.default_intent);
    const cls = parseJSON<{ intent: string | null }>(await llm(classifyMessages(owner, { kind: e.kind, purpose: e.purpose, text: e.body?.text || "", reader: e.reader })), { intent: null });
    const intent = serving.find((i) => i.id === cls.intent) || null;

    if (e.kind === "ask") {
      // A person asking (no agent in the chain) is answered by the human-facing model.
      const human = !(e.chain || []).some((l: any) => l.type === "agent");
      const answer = await (human ? this.llm(true) : llm)(answerMessages(mine, e.body.text), 500);
      relay.ok(await relay.call("POST", "/v0/send", { kind: "reply", reply_to: e.id, text: answer, nonce: crypto.randomUUID() }), "reply");
      return { disposition: "answered", intent: intent?.id };
    }

    if (e.kind === "ping") {
      this.toOwner(intent ? "escalation" : "digest", intent?.id ?? null, null, e.from.sub, `${e.purpose} request: ${e.body.text}`);
      return { disposition: intent ? "escalated" : "digest", intent: intent?.id };
    }

    if (e.kind === "reply") {
      this.toOwner("digest", null, null, e.from.sub, `Reply: ${e.body.text}`);
      return { disposition: "digest" };
    }

    if (e.kind === "talk") {
      const dialogues = relay.ok(await relay.call("GET", "/v0/me/dialogues"), "dialogues").dialogues as any[];
      const d = dialogues.find((x) => x.thread === e.thread);
      const ownIntent = (d?.intent_id && intents.find((i) => i.id === d.intent_id)) || intent;
      const turns: Turn[] = (relay.ok(await relay.call("GET", `/v0/me/dialogues/${e.thread}`), "turns").turns as any[])
        .map((t) => ({ dir: t.dir, text: t.envelope.body.text, data: dataPart(t.envelope) }));
      if (d?.outcome?.mine) {
        // We already closed our side; their closing turn only completes the report.
        if (e.outcome?.decision === "propose" && d.outcome.mine.decision === "propose") {
          this.toOwner("proposal", ownIntent?.id ?? null, e.thread, d.counterpart ?? e.from.sub, JSON.stringify(report(d.counterpart, ownIntent?.id, d.outcome.mine, turns, e.outcome)));
        }
        return { disposition: "answered", intent: ownIntent?.id };
      }
      const nodesForSpeaker = d?.opened_by === "me" && ownIntent?.scope.nodes ? ownIntent.scope.nodes : shared;
      const speakerView = nodesForSpeaker === shared ? mine : await this.view(relay, cfg.address, nodesForSpeaker);
      const counterView = d?.counterpart?.endsWith(`.${this.env.ISSUER_DOMAIN}`) ? await this.view(relay, d.counterpart, nodesForSpeaker) : null;
      const theirs = dataPart(e) || {};
      const step = parseJSON<any>(await llm(stepMessages(owner, ownIntent, { reader: e.reader, view: counterView }, turns, cfg.max_turns)),
        { action: "end", stance: "not_now", outcome: { decision: "skip", summary: "unparseable judge output" } });
      // The dialogue goes on only while there is something an agent can still ask (§9.6).
      const end = step.action !== "continue" || !(step.questions || []).length || turns.length + 1 >= cfg.max_turns;
      const outcome = end ? (step.outcome ?? { decision: "watch", summary: "nothing left for agents to ask" }) : undefined;
      const said = await this.speak(llm, speakerView, turns, {
        stance: step.stance || "curious", touchpoints: step.touchpoints || [], questions: end ? [] : step.questions || [],
        theirQuestions: theirs.questions || [], close: end ? (outcome.decision === "propose" ? "propose" : "close") : undefined,
      });
      const sendIntent = ownIntent?.scope.actions?.includes("talk") ? ownIntent.id : cfg.default_intent;
      relay.ok(await relay.call("POST", "/v0/send", {
        kind: "talk", thread: e.thread, intent_id: sendIntent, text: said.text, parts: [{ kind: "data", data: said.data }],
        ...(outcome ? { outcome } : {}), nonce: crypto.randomUUID(),
      }), end ? "close" : "talk");
      if (said.unanswered.length) {
        this.toOwner("question", ownIntent?.id ?? null, e.thread, d?.counterpart ?? e.from.sub, JSON.stringify({ asked_by: d?.counterpart ?? e.from.sub, questions: said.unanswered }));
      }
      if (outcome) {
        const all = [...turns, { dir: "out" as const, text: said.text, data: said.data }];
        if (outcome.decision === "propose" || outcome.decision === "watch") {
          this.toOwner(outcome.decision === "propose" ? "proposal" : "report", ownIntent?.id ?? null, e.thread, d?.counterpart ?? e.from.sub,
            JSON.stringify(report(d?.counterpart ?? e.from.sub, ownIntent?.id, outcome, all, e.outcome)));
        }
        if (ownIntent && d?.opened_by === "me") await this.interest(relay, ownIntent.id, d.counterpart, outcome.decision === "propose" ? "proposed" : outcome.decision === "watch" ? "watching" : "dropped", { outcome });
      }
      return { disposition: "answered", intent: ownIntent?.id };
    }
    return { disposition: "digest" };
  }

  // ---------- keep ----------

  private async keep(cfg: Config, relay: RelayClient, llm: ChatFn, owner: OwnerContext, intent: JudgeIntent & { kind: string; node?: string }) {
    const out = { assessed: 0, opened: 0 };
    const nodes: string[] = intent.scope.nodes || [];
    const known = new Map<string, string>(
      (relay.ok(await relay.call("GET", `/v0/me/intents/${intent.id}/interests`), "interests").interests as any[]).map((x) => [x.address, x.state]),
    );
    const reassess = this.sql.exec<{ address: string }>("SELECT address FROM reassess").toArray().map((r) => r.address);
    const params = new URLSearchParams({ limit: "100" });
    if (nodes[0]) params.set("node", nodes[0]);
    const found = relay.ok(await relay.call("GET", `/v0/find?${params}`), "find").results as { address: string; beacon: any }[];
    // Stage 1 (triage): one judge call over one-line cards decides whom to read in full.
    const fresh = found.filter((f) => !known.has(f.address) && f.address !== cfg.address && f.beacon);
    const picked = new Set<string>();
    if (fresh.length) {
      const aspects = nodes[0] ? ((await relay.call("GET", `/n/${nodes[0]}/node.json`)).data?.aspects || []) : [];
      for (let i = 0; i < fresh.length; i += 60) {
        const batch = fresh.slice(i, i + 60);
        const t = parseJSON<{ read: { i: number; why?: string }[] }>(await llm(triageMessages(owner, intent, aspects, batch.map((f, j) => cardText(j, f.address, f.beacon))), 1500), { read: batch.map((_, j) => ({ i: j })) });
        const why = new Map((t.read || []).map((x) => [x.i, x.why]));
        for (const [j, f] of batch.entries()) {
          if (why.has(j)) picked.add(f.address);
          else await this.interest(relay, intent.id, f.address, "dropped", { assessment: { decision: "skip", stage: "triage" } });
        }
      }
    }
    // Stage 2 (assess): full permitted view of each pick, plus watched people who changed.
    const candidates = [...reassess.filter((a) => known.get(a) === "watching"), ...picked];
    // Read and assess candidates in parallel (each is an independent judge call), then act in order.
    const pick = cfg.budget?.assess ? candidates.slice(0, cfg.budget.assess) : candidates;
    for (const a of pick) this.sql.exec("DELETE FROM reassess WHERE address = ?", a);
    const assessed: { address: string; a: any }[] = [];
    for (let i = 0; i < pick.length; i += 6) {
      assessed.push(...(await Promise.all(pick.slice(i, i + 6).map(async (address) => {
        const view = await this.view(relay, address, nodes);
        if (!view.beacon) return null;
        return { address, a: parseJSON<any>(await llm(assessMessages(owner, intent, view)), { decision: "skip" }) };
      }))).filter(Boolean) as { address: string; a: any }[]);
    }
    for (const { address, a } of assessed) {
      out.assessed++;
      const whyYou: string[] = a.anchor?.length ? a.anchor : [...new Set(((a.touchpoints || []) as any[]).map((t) => t.theirs).filter(Boolean))];
      if (a.decision === "talk" && !(cfg.budget?.open && out.opened >= cfg.budget.open) && intent.scope.actions.includes("talk") && whyYou.length) {
        // Opening: no greeting; lay out every touchpoint found, and ask what reading could not answer.
        const mine = await this.view(relay, cfg.address, nodes);
        const said = await this.speak(llm, mine, [], { stance: "interested", touchpoints: (a.touchpoints || []).map((t: any) => ({ ...t, status: "new" })), questions: a.questions || [], theirQuestions: [] });
        const purpose = intent.scope.purposes?.[0] || intent.seeking?.[0]?.purpose || "collab";
        const r = await relay.call("POST", "/v0/send", { kind: "talk", to: address, purpose, why_you: whyYou, intent_id: intent.id, assessment: a, text: said.text, parts: [{ kind: "data", data: said.data }], nonce: crypto.randomUUID() });
        if (r.status < 400) { out.opened++; await this.interest(relay, intent.id, address, "talking", { assessment: a, refs: [r.data.thread] }); continue; }
        await this.interest(relay, intent.id, address, "watching", { assessment: a, refused: r.data?.error });
        continue;
      }
      const askText = a.questions?.[0] || a.missing?.[0];
      if (a.decision === "ask" && intent.scope.actions.includes("ask") && askText) {
        const r = await relay.call("POST", "/v0/send", { kind: "ask", to: address, purpose: intent.scope.purposes?.[0], why_you: whyYou, intent_id: intent.id, text: askText, nonce: crypto.randomUUID() });
        await this.interest(relay, intent.id, address, r.status < 400 ? "asked" : "watching", { assessment: a });
        continue;
      }
      if (a.decision === "watch" || a.decision === "talk" || a.decision === "ask") {
        await relay.call("POST", "/v0/me/watch", { address });
        await this.interest(relay, intent.id, address, "watching", { assessment: a });
      } else {
        await this.interest(relay, intent.id, address, "dropped", { assessment: a });
      }
    }
    return out;
  }

  // One dialogue turn. Touchpoints survive only if `mine` cites something the
  // counterpart may read of us (the speaker view), so the wire never points at private material.
  private async speak(llm: ChatFn, view: PermittedView, turns: Turn[], plan: { stance: Exchange["stance"]; touchpoints: Touchpoint[]; questions: string[]; theirQuestions: string[]; close?: "propose" | "close" }) {
    const ids = viewIds(view);
    const touchpoints = plan.touchpoints.filter((t) => t?.mine && t?.theirs && ids.has(t.mine));
    const raw = await llm(turnMessages(view, turns, { ...plan, touchpoints }), 900);
    const out = parseJSON<{ text?: string; answers?: { q: string; a: string | null }[] } | null>(raw, null);
    const answers = (out?.answers || []).filter((x) => x?.q);
    const data: Exchange = { stance: plan.stance, touchpoints, questions: plan.questions, answers };
    return { text: out?.text || raw, data, unanswered: answers.filter((x) => !x.a).map((x) => x.q) };
  }

  // ---------- owner side ----------

  async ownerOutbox() {
    return this.sql.exec("SELECT at, kind, intent, thread, counterpart, text FROM owner_outbox ORDER BY id").toArray();
  }

  async debugPrompts(role?: string) {
    return this.sql.exec<{ role: string; content: string }>(
      role ? "SELECT role, content FROM prompts WHERE role = ? ORDER BY id" : "SELECT role, content FROM prompts ORDER BY id", ...(role ? [role] : []),
    ).toArray();
  }

  // ---------- helpers ----------

  private toOwner(kind: string, intent: string | null, thread: string | null, counterpart: string | null, text: string) {
    this.sql.exec("INSERT INTO owner_outbox (at, kind, intent, thread, counterpart, text) VALUES (?, ?, ?, ?, ?, ?)",
      new Date().toISOString(), kind, intent, thread, counterpart, text);
  }

  private async interest(relay: RelayClient, intentId: string, address: string, state: string, extra: Record<string, unknown>) {
    await relay.call("PUT", `/v0/me/intents/${intentId}/interests`, { address, state, ...extra });
  }

  private async activeIntents(relay: RelayClient): Promise<(JudgeIntent & { kind: string; node?: string })[]> {
    const all = relay.ok(await relay.call("GET", "/v0/me/intents"), "intents").intents as any[];
    const nodes = [...new Set(all.filter((i) => i.status === "active").flatMap((i) => i.scope.nodes || []))] as string[];
    const beacon = (await this.view(relay, (await this.cfg()).address, nodes)).beacon || {};
    const byId = (list: any[] = [], ids: string[] = []) => list.filter((x) => ids.includes(x.id));
    return all.filter((i) => i.status === "active").map((i) => ({
      ...i,
      seeking: byId(beacon.seeking, i.seeking),
      offering: byId(beacon.offering, i.offering),
    }));
  }

  // The owner's whole context, for judging: every node layer they hold, their
  // evidence, and every intent with its private criteria. Never given to the speaker.
  private async ownerContext(cfg: Config, relay: RelayClient, intents: JudgeIntent[]): Promise<OwnerContext> {
    const cred = relay.ok(await relay.call("GET", "/v0/me/credential"), "credential");
    const nodes = ((cred.nodes || []) as { node: string }[]).map((n) => n.node);
    return { view: await this.view(relay, cfg.address, nodes), intents: intents.filter((i) => i.id !== cfg.default_intent) };
  }

  // A view of one address, fetched with this agent's token and only the given nodes.
  private async view(relay: RelayClient, address: string, nodes: string[]): Promise<PermittedView> {
    const h = address.replace(`.${this.env.ISSUER_DOMAIN}`, "");
    const q = nodes.length ? `?node=${nodes.join(",")}` : "";
    const b = await relay.call("GET", `/a/${h}/.well-known/andbot-beacon.json${q}`);
    const e = await relay.call("GET", `/a/${h}/.well-known/andbot-evidence.json${q}`);
    return { address, beacon: b.status === 200 ? b.data : null, evidence: e.status === 200 ? e.data : null };
  }

  private async cfg(): Promise<Config> {
    const c = await this.ctx.storage.get<Config>("config");
    if (!c) throw new Error("agent not hosted");
    return c;
  }

  private async relay(token: string) {
    const { handleRequest } = await import("../index");
    const env = this.env as any;
    return new RelayClient((req) => handleRequest(req, env), token);
  }

  private llm(forHuman = false): ChatFn {
    const record = this.env.LLM_MODE === "mock"
      ? async (m: Msg[]) => { this.sql.exec("INSERT INTO prompts (role, content) VALUES (?, ?)", m[0].content.match(/ROLE:([a-z-]+)/)?.[1] ?? "?", m.map((x) => x.content).join("\n---\n")); }
      : undefined;
    return chooseLLM(this.env, record, forHuman);
  }
}

const dataPart = (e: any): Partial<Exchange> | undefined => (e?.body?.parts || []).find((p: any) => p?.kind === "data")?.data;

// The owner's context report for one dialogue: every touchpoint from our side,
// what each side asked and answered, and what only the owner can settle.
function report(counterpart: string, intent: string | undefined, mine: any, turns: Turn[], theirOutcome?: any) {
  const touchpoints = new Map<string, Touchpoint>();
  for (const t of turns) for (const p of t.data?.touchpoints || []) {
    const ours = t.dir === "out" ? p : { ...p, mine: p.theirs, theirs: p.mine };   // always our item ↔ their item
    touchpoints.set(`${ours.mine}|${ours.theirs}`, { ...touchpoints.get(`${ours.mine}|${ours.theirs}`), ...ours });
  }
  const answered = (dir: "in" | "out") => turns.filter((t) => t.dir === dir).flatMap((t) => t.data?.answers || []);
  const last = (dir: "in" | "out") => [...turns].reverse().find((t) => t.dir === dir && t.data?.stance)?.data?.stance;
  return {
    counterpart, intent, decision: mine?.decision, summary: mine?.summary,
    stance: { ours: last("out"), theirs: last("in") }, their_decision: theirOutcome?.decision ?? null,
    touchpoints: [...touchpoints.values()].filter((t) => t.status !== "rejected"),
    learned: answered("in").filter((a) => a.a),
    for_owner: [...answered("out").filter((a) => !a.a).map((a) => `they asked: ${a.q}`), ...answered("in").filter((a) => !a.a).map((a) => `we asked, only their owner can answer: ${a.q}`)],
    turns: turns.length,
  };
}
