import { DurableObject } from "cloudflare:workers";
import {
  ACTIONS, ContextEntry, Credential, CredentialState, Env, Envelope, HttpError, Intent, Membership, PURPOSES,
  bad, newId, nowIso,
} from "./shared";

// One Durable Object per address. It is the owner's store: credential, beacon,
// evidence, node layers, intents and interest sets, mailbox, dialogues, watchers.
// Nothing about one owner lives in another owner's store, and full context never
// goes to the registry (only the global beacon does).

export const LANES = { owner: 0, peer: 1, background: 2 } as const;
export type Lane = keyof typeof LANES;
export const DISPOSITIONS = ["answered", "declined", "digest", "escalated"] as const;

const LEASE_DEFAULT = 120, LEASE_MAX = 900;

export class AddressDO extends DurableObject<Env> {
  sql: SqlStorage;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS intents (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS interests (
          intent_id TEXT NOT NULL, address TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, updated_at TEXT NOT NULL,
          PRIMARY KEY (intent_id, address)
        );
        CREATE TABLE IF NOT EXISTS mailbox (
          id TEXT PRIMARY KEY, lane INTEGER NOT NULL, kind TEXT NOT NULL, env TEXT NOT NULL, state TEXT NOT NULL,
          lease_id TEXT, lease_until INTEGER, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, disposition TEXT
        );
        CREATE INDEX IF NOT EXISTS mailbox_q ON mailbox (state, lane, created_at);
        CREATE TABLE IF NOT EXISTS dedupe (
          from_sub TEXT NOT NULL, nonce TEXT NOT NULL, digest TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (from_sub, nonce)
        );
        CREATE TABLE IF NOT EXISTS dialogues (
          thread TEXT PRIMARY KEY, counterpart TEXT NOT NULL, opened_by TEXT NOT NULL, intent_id TEXT,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, outcome TEXT
        );
        CREATE TABLE IF NOT EXISTS turns (
          thread TEXT NOT NULL, seq INTEGER NOT NULL, dir TEXT NOT NULL, env TEXT NOT NULL, PRIMARY KEY (thread, seq)
        );
        CREATE TABLE IF NOT EXISTS watchers (handle TEXT PRIMARY KEY, since TEXT NOT NULL);
      `);
    });
  }

  // ---------- credential (§4) ----------

  async create(c: { handle: string; address: string; issuer: string; name?: string; state: CredentialState }) {
    if (await this.ctx.storage.get("credential")) throw new HttpError(409, "address_exists");
    const t = nowIso();
    const cred: Credential = {
      address: c.address, handle: c.handle, issuer: c.issuer, state: c.state, name: c.name,
      issued_at: t, updated_at: t, context: [], reach: [], nodes: [], endpoint: { mode: "hosted" }, level: "L0",
    };
    await this.ctx.storage.put("credential", cred);
    return cred;
  }

  async credential(): Promise<Credential> {
    const c = await this.ctx.storage.get<Credential>("credential");
    if (!c) throw new HttpError(404, "unknown_address");
    return c;
  }

  private async saveCredential(c: Credential) {
    c.updated_at = nowIso();
    await this.ctx.storage.put("credential", c);
    return c;
  }

  async addContext(e: Omit<ContextEntry, "id"> & { id?: string }) {
    const c = await this.credential();
    if (c.state === "frozen") throw new HttpError(410, "frozen");
    const entry: ContextEntry = { id: e.id || newId("ctx"), kind: e.kind, ref: e.ref ?? null, status: e.status, proof: e.proof ?? null };
    c.context = [...c.context.filter((x) => x.id !== entry.id), entry];
    return this.promote(await this.saveCredential(c));
  }

  async addReach(r: { type: string; target: string; proof?: Credential["reach"][number]["proof"] }) {
    const c = await this.credential();
    c.reach = [...c.reach.filter((x) => x.type !== r.type), r];
    return this.promote(await this.saveCredential(c));
  }

  async setEndpoint(e: Credential["endpoint"]) {
    const c = await this.credential();
    c.endpoint = e;
    return this.saveCredential(c);
  }

  async setState(state: CredentialState) {
    const c = await this.credential();
    c.state = state;
    return this.saveCredential(c);
  }

  // addressed → visible once any context or reach entry carries a proof (§4.2).
  private async promote(c: Credential) {
    if (c.state === "addressed" && [...c.context, ...c.reach].some((x) => x.proof)) {
      c.state = "visible";
      await this.saveCredential(c);
    }
    return c;
  }

  async addMembership(m: Membership) {
    const c = await this.credential();
    c.nodes = [...c.nodes.filter((x) => x.node !== m.node), m];
    return this.saveCredential(c);
  }

  // ---------- beacon, evidence, node layers (§9.3, §9.4, §11.3) ----------

  async putBeacon(b: Record<string, any>) {
    validateBeacon(b);
    const c = await this.credential();
    const beacon = { v: "andbot/0", ...b, address: c.address, updated_at: nowIso() };
    await this.ctx.storage.put("beacon", beacon);
    return { beacon, watchers: this.watcherList() };
  }

  async beacon(): Promise<Record<string, any> | null> {
    return (await this.ctx.storage.get<Record<string, any>>("beacon")) ?? null;
  }

  async putEvidence(e: Record<string, any>) {
    if (typeof e !== "object" || !e) throw bad("bad_evidence");
    for (const k of ["works", "views", "open_questions"]) if (e[k] && !Array.isArray(e[k])) throw bad("bad_evidence", `${k} must be an array`);
    for (const w of e.works || []) if (!w.id) throw bad("bad_evidence", "every work needs an id");
    await this.ctx.storage.put("evidence", { ...e, updated_at: nowIso() });
  }

  async evidence() {
    return (await this.ctx.storage.get<Record<string, any>>("evidence")) ?? { works: [], views: [], open_questions: [] };
  }

  async putNodeLayer(node: string, layer: { beacon?: Record<string, any>; evidence?: Record<string, any> }) {
    if (layer.beacon) validateBeacon(layer.beacon, true);
    await this.ctx.storage.put(`node:${node}`, { ...layer, updated_at: nowIso() });
    return { watchers: this.watcherList() };
  }

  async nodeLayer(node: string) {
    return (await this.ctx.storage.get<{ beacon?: Record<string, any>; evidence?: Record<string, any> }>(`node:${node}`)) ?? null;
  }

  // The beacon a reader may see: global, plus the node layers of `nodes` (already
  // permission-checked by the caller), each node-only item tagged with its audience.
  async readableBeacon(nodes: string[]) {
    const g = await this.beacon();
    if (!g) return null;
    const out: Record<string, any> = structuredClone(g);
    for (const n of nodes) {
      const l = (await this.nodeLayer(n))?.beacon;
      if (!l) continue;
      for (const k of ["seeking", "offering", "open_questions", "presence", "themes"]) {
        if (Array.isArray(l[k])) out[k] = [...(out[k] || []), ...l[k].map((x: any) => ({ ...x, audience: `node:${n}` }))];
      }
      if (l.engagement) out.node_engagement = { ...(out.node_engagement || {}), [n]: l.engagement };
    }
    return out;
  }

  async readableEvidence(nodes: string[]) {
    const g = await this.evidence();
    const out: Record<string, any> = structuredClone(g);
    for (const n of nodes) {
      const l = (await this.nodeLayer(n))?.evidence;
      if (!l) continue;
      for (const k of ["works", "views", "open_questions"]) {
        if (Array.isArray(l[k])) out[k] = [...(out[k] || []), ...l[k].map((x: any) => ({ ...x, audience: `node:${n}` }))];
      }
    }
    return out;
  }

  // Engagement settings that apply to a sender: node-level settings of a shared node win (§11.4).
  async engagement(sharedNodes: string[]): Promise<Record<string, any>> {
    const g = (await this.beacon())?.engagement || {};
    for (const n of sharedNodes) {
      const e = (await this.nodeLayer(n))?.beacon?.engagement;
      if (e) return { ...g, ...e };
    }
    return g;
  }

  // ---------- intents and interest sets (§10) ----------

  async putIntent(i: Partial<Intent>, now = nowIso()): Promise<Intent> {
    const intent = validateIntent(i);
    const existing = this.sql.exec<{ created_at: string }>("SELECT created_at FROM intents WHERE id = ?", intent.id).toArray()[0];
    intent.created_at = existing?.created_at || now;
    this.sql.exec(
      `INSERT INTO intents (id, kind, status, body, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, status = excluded.status, body = excluded.body`,
      intent.id, intent.kind, intent.status, JSON.stringify(intent), intent.created_at,
    );
    return intent;
  }

  async setIntentStatus(id: string, status: Intent["status"]) {
    const i = await this.intent(id);
    i.status = status;
    return this.putIntent(i);
  }

  async intent(id: string): Promise<Intent> {
    const r = this.sql.exec<{ body: string }>("SELECT body FROM intents WHERE id = ?", id).toArray()[0];
    if (!r) throw new HttpError(404, "unknown_intent");
    const i = JSON.parse(r.body) as Intent;
    if (i.status === "active" && i.until && `${i.until}T23:59:59.999Z` < nowIso()) {
      i.status = "expired";
      await this.putIntent(i);
    }
    return i;
  }

  async intents() {
    const ids = this.sql.exec<{ id: string }>("SELECT id FROM intents ORDER BY created_at").toArray().map((r) => r.id);
    return Promise.all(ids.map((id) => this.intent(id)));
  }

  putInterest(intentId: string, e: { address: string; state: string; assessment?: unknown; refs?: string[] }) {
    const states = ["candidate", "watching", "asked", "talking", "proposed", "introduced", "dropped"];
    if (!states.includes(e.state)) throw bad("bad_interest_state");
    const t = nowIso();
    this.sql.exec(
      `INSERT INTO interests (intent_id, address, state, body, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(intent_id, address) DO UPDATE SET state = excluded.state, body = excluded.body, updated_at = excluded.updated_at`,
      intentId, e.address, e.state, JSON.stringify({ ...e, updated_at: t }), t,
    );
  }

  interests(intentId: string) {
    return this.sql.exec<{ body: string }>("SELECT body FROM interests WHERE intent_id = ? ORDER BY updated_at DESC", intentId)
      .toArray().map((r) => JSON.parse(r.body));
  }

  // ---------- mailbox (§7) ----------

  // Idempotent on (from.sub, nonce): same digest → original result; different digest → 409.
  deliver(env: Envelope, lane: Lane): { id: string; state: string; duplicate?: boolean } {
    const prior = this.sql.exec<{ digest: string; result: string }>(
      "SELECT digest, result FROM dedupe WHERE from_sub = ? AND nonce = ?", env.from.sub, env.nonce,
    ).toArray()[0];
    if (prior) {
      if (prior.digest !== env.digest) throw new HttpError(409, "nonce_reuse");
      return { ...JSON.parse(prior.result), duplicate: true };
    }
    // Coalesce repeated pings from the same sender with the same purpose (§7.4).
    if (env.kind === "ping") {
      const dup = this.sql.exec<{ id: string; env: string }>(
        "SELECT id, env FROM mailbox WHERE kind = 'ping' AND state IN ('queued','leased') AND json_extract(env, '$.from.sub') = ? AND json_extract(env, '$.purpose') = ?",
        env.from.sub, env.purpose ?? null,
      ).toArray()[0];
      if (dup) {
        const e = JSON.parse(dup.env);
        e.ext = { ...(e.ext || {}), repeats: ((e.ext?.repeats as number) || 1) + 1 };
        this.sql.exec("UPDATE mailbox SET env = ? WHERE id = ?", JSON.stringify(e), dup.id);
        const result = { id: dup.id, state: "queued", merged: true };
        this.sql.exec("INSERT INTO dedupe (from_sub, nonce, digest, result) VALUES (?, ?, ?, ?)", env.from.sub, env.nonce, env.digest, JSON.stringify(result));
        return result;
      }
    }
    this.sql.exec(
      "INSERT INTO mailbox (id, lane, kind, env, state, created_at, expires_at) VALUES (?, ?, ?, ?, 'queued', ?, ?)",
      env.id, LANES[lane], env.kind, JSON.stringify(env), env.created_at, env.expires_at,
    );
    const result = { id: env.id, state: "queued" };
    this.sql.exec("INSERT INTO dedupe (from_sub, nonce, digest, result) VALUES (?, ?, ?, ?)", env.from.sub, env.nonce, env.digest, JSON.stringify(result));
    return result;
  }

  claim(limit = 10, leaseSeconds = LEASE_DEFAULT) {
    const now = Date.now();
    const nowS = new Date(now).toISOString();
    this.sql.exec("UPDATE mailbox SET state = 'expired' WHERE state IN ('queued','leased') AND expires_at < ?", nowS);
    const lease = Math.min(Math.max(leaseSeconds, 10), LEASE_MAX);
    const rows = this.sql.exec<{ id: string; lane: number; env: string }>(
      `SELECT id, lane, env FROM mailbox
       WHERE state = 'queued' OR (state = 'leased' AND lease_until < ?)
       ORDER BY lane, created_at LIMIT ?`, now, Math.min(Math.max(limit, 1), 100),
    ).toArray();
    const leaseId = newId("lease");
    for (const r of rows) this.sql.exec("UPDATE mailbox SET state = 'leased', lease_id = ?, lease_until = ? WHERE id = ?", leaseId, now + lease * 1000, r.id);
    return {
      lease_id: leaseId,
      lease_until: new Date(now + lease * 1000).toISOString(),
      items: rows.map((r) => ({ id: r.id, lane: Object.keys(LANES)[r.lane], envelope: JSON.parse(r.env) })),
    };
  }

  ack(id: string, leaseId: string, disposition: string, intentId?: string) {
    if (!DISPOSITIONS.includes(disposition as any)) throw bad("bad_disposition");
    const r = this.sql.exec<{ state: string; lease_id: string | null; lease_until: number | null }>(
      "SELECT state, lease_id, lease_until FROM mailbox WHERE id = ?", id,
    ).toArray()[0];
    if (!r) throw new HttpError(404, "unknown_item");
    if (r.state === "done") return { id, state: "done" };
    if (r.state !== "leased" || r.lease_id !== leaseId) throw new HttpError(409, "not_leased");
    if ((r.lease_until ?? 0) < Date.now()) throw new HttpError(409, "lease_expired");
    this.sql.exec("UPDATE mailbox SET state = 'done', disposition = ? WHERE id = ?",
      JSON.stringify({ disposition, intent: intentId ?? null }), id);
    return { id, state: "done", disposition, intent: intentId ?? null };
  }

  mailboxItem(id: string): Envelope | null {
    const r = this.sql.exec<{ env: string }>("SELECT env FROM mailbox WHERE id = ?", id).toArray()[0];
    return r ? JSON.parse(r.env) : null;
  }

  pending() {
    return this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM mailbox WHERE state = 'queued'").one().n;
  }

  // ---------- dialogues (§9.6) ----------

  recordTurn(env: Envelope, dir: "in" | "out", counterpart: string, intentId?: string) {
    const thread = env.thread!;
    const t = nowIso();
    const d = this.sql.exec<{ thread: string }>("SELECT thread FROM dialogues WHERE thread = ?", thread).toArray()[0];
    if (!d) {
      this.sql.exec("INSERT INTO dialogues (thread, counterpart, opened_by, intent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        thread, counterpart, dir === "out" ? "me" : "them", intentId ?? null, t, t);
    } else this.sql.exec("UPDATE dialogues SET updated_at = ? WHERE thread = ?", t, thread);
    if (env.outcome) {
      const cur = this.sql.exec<{ outcome: string | null }>("SELECT outcome FROM dialogues WHERE thread = ?", thread).one().outcome;
      const o = cur ? JSON.parse(cur) : {};
      o[dir === "out" ? "mine" : "theirs"] = env.outcome;
      this.sql.exec("UPDATE dialogues SET outcome = ? WHERE thread = ?", JSON.stringify(o), thread);
    }
    const seq = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM turns WHERE thread = ?", thread).one().n;
    this.sql.exec("INSERT INTO turns (thread, seq, dir, env) VALUES (?, ?, ?, ?)", thread, seq, dir, JSON.stringify(env));
  }

  dialogueCounterpart(thread: string): string | null {
    return this.sql.exec<{ counterpart: string }>("SELECT counterpart FROM dialogues WHERE thread = ?", thread).toArray()[0]?.counterpart ?? null;
  }

  dialogues(since?: string) {
    return this.sql.exec<{ thread: string; counterpart: string; opened_by: string; intent_id: string | null; created_at: string; updated_at: string; outcome: string | null }>(
      "SELECT * FROM dialogues WHERE updated_at > ? ORDER BY updated_at DESC", since || "",
    ).toArray().map((d) => ({ ...d, outcome: d.outcome ? JSON.parse(d.outcome) : null }));
  }

  dialogue(thread: string) {
    return this.sql.exec<{ seq: number; dir: string; env: string }>("SELECT seq, dir, env FROM turns WHERE thread = ? ORDER BY seq", thread)
      .toArray().map((t) => ({ seq: t.seq, dir: t.dir, envelope: JSON.parse(t.env) }));
  }

  // ---------- watchers (§9.8) ----------

  watch(handle: string) {
    this.sql.exec("INSERT OR IGNORE INTO watchers (handle, since) VALUES (?, ?)", handle, nowIso());
  }
  unwatch(handle: string) {
    this.sql.exec("DELETE FROM watchers WHERE handle = ?", handle);
  }
  watcherList() {
    return this.sql.exec<{ handle: string }>("SELECT handle FROM watchers").toArray().map((r) => r.handle);
  }

  async wipeForFreeze() {
    await this.ctx.storage.delete(["beacon", "evidence"]);
    this.sql.exec("UPDATE mailbox SET state = 'expired' WHERE state IN ('queued','leased')");
  }
}

// ---------- validation ----------

export function validateBeacon(b: Record<string, any>, nodeLayer = false) {
  if (!b || typeof b !== "object") throw bad("bad_beacon");
  if (!nodeLayer && (typeof b.headline !== "string" || !b.headline.trim())) throw bad("bad_beacon", "headline required");
  if (typeof b.headline === "string" && b.headline.length > 200) throw bad("bad_beacon", "headline over 200 chars");
  for (const k of ["themes", "seeking", "offering", "open_questions", "presence", "not_seeking"]) {
    if (b[k] !== undefined && !Array.isArray(b[k])) throw bad("bad_beacon", `${k} must be an array`);
  }
  for (const t of b.themes || []) if (!t?.label || !["owner", "works", "inferred"].includes(t.source)) throw bad("bad_beacon", "theme needs label and source");
  for (const s of b.seeking || []) {
    if (!s?.id || !s.topic || !PURPOSES.includes(s.purpose)) throw bad("bad_beacon", "seeking needs id, purpose, topic");
    // An inferred seeking is never published until the owner confirms it (§9.1).
    if (s.source !== "owner" && s.source !== "works") throw bad("unconfirmed_seeking", `seeking ${s.id} must be owner-confirmed`);
    if (s.aspect !== undefined && !/^[a-z0-9-]{1,40}$/.test(s.aspect)) throw bad("bad_beacon", "aspect must be a node aspect id");
  }
  for (const o of b.offering || []) if (!o?.id || !o.what || !["owner", "works", "inferred"].includes(o.source)) throw bad("bad_beacon", "offering needs id, what, source");
  for (const q of b.open_questions || []) if (!q?.id || !q.text) throw bad("bad_beacon", "open question needs id and text");
  if (JSON.stringify(b).length > 8 * 1024 && !nodeLayer) throw bad("beacon_too_large", "beacon must stay under 8 KiB");
}

export function validateIntent(i: Partial<Intent>): Intent {
  if (!i || typeof i !== "object") throw bad("bad_intent");
  const kind = i.kind;
  if (!kind || !["one_shot", "event", "standing"].includes(kind)) throw bad("bad_intent", "kind must be one_shot, event or standing");
  if (kind === "event" && !i.node) throw bad("bad_intent", "event intents need a node");
  const scope = i.scope;
  if (!scope || !Array.isArray(scope.actions) || !scope.actions.length) throw bad("bad_intent", "scope.actions required");
  for (const a of scope.actions) if (!ACTIONS.includes(a)) throw bad("bad_intent", `unknown action ${a}`);
  for (const p of scope.purposes || []) if (!PURPOSES.includes(p)) throw bad("bad_intent", `unknown purpose ${p}`);
  if (kind === "event") scope.nodes = [...new Set([...(scope.nodes || []), i.node!])];
  return {
    id: i.id || newId("i"),
    kind,
    node: i.node,
    title: i.title,
    seeking: i.seeking,
    offering: i.offering,
    publish: i.publish ?? "global",
    scope,
    criteria: listsOf(i.criteria),
    until: i.until,
    status: i.status ?? "active",
  };
}

// Private criteria are lists; a model or client that writes one item as a bare string is normalised.
function listsOf(c: Intent["criteria"]): Intent["criteria"] {
  if (!c || typeof c !== "object") return undefined;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(c)) if (v != null) out[k] = (Array.isArray(v) ? v : [v]).map(String);
  return out as Intent["criteria"];
}
