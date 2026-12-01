import { DurableObject } from "cloudflare:workers";
import { Env, HttpError, Membership, sha256Hex } from "./shared";

// One Durable Object per node (§11): descriptor, event codes (hashed), members,
// and an append-only event log that agents read by cursor (push is only a hint, §7.1).

export type NodeDescriptor = {
  id: string;
  name: string;
  operator: string;
  window: { from: string; to: string };
  admission: string[];
  roles: string[];
  context?: Record<string, unknown>;
  // The node's shared vocabulary of directions (§10.7): coarse, common to the event.
  // A seeking or offering may carry one; the free text beside it is the owner's own.
  aspects?: Aspect[];
  after_window: "closed" | "alumni_read";
};

export type Aspect = { id: string; label: string; purpose: string; pairs?: string[] };

export type CodeSpec = {
  type: "shared" | "personal";
  role: string;
  count?: number;              // personal: how many codes to mint
  max_redemptions?: number;    // shared: cap
  expires_at: string;
  bound_to?: string;           // personal: the handle (or email) this code was sent to
};

export class NodeDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS codes (
          hash TEXT PRIMARY KEY, type TEXT NOT NULL, role TEXT NOT NULL, max_uses INTEGER NOT NULL,
          used INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL, bound_to TEXT, revoked INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS members (
          handle TEXT PRIMARY KEY, role TEXT NOT NULL, via TEXT NOT NULL, code_hash TEXT, since TEXT NOT NULL, status TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS events (
          seq INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, handle TEXT, at TEXT NOT NULL
        );
      `);
    });
  }

  async init(d: NodeDescriptor) {
    if (await this.ctx.storage.get("descriptor")) throw new HttpError(409, "node_exists");
    await this.ctx.storage.put("descriptor", d);
    return d;
  }

  async descriptor(): Promise<NodeDescriptor> {
    const d = await this.ctx.storage.get<NodeDescriptor>("descriptor");
    if (!d) throw new HttpError(404, "unknown_node");
    return d;
  }

  async updateContext(context: Record<string, unknown>) {
    const d = await this.descriptor();
    d.context = context;
    await this.ctx.storage.put("descriptor", d);
    this.log("node.context_updated", null);
    return d;
  }

  async setAspects(aspects: Aspect[]) {
    if (!Array.isArray(aspects)) throw new HttpError(400, "bad_aspects");
    for (const a of aspects) if (!a?.id || !/^[a-z0-9-]{1,40}$/.test(a.id) || !a.label || !a.purpose) throw new HttpError(400, "bad_aspects", "each aspect needs id, label, purpose");
    const d = await this.descriptor();
    d.aspects = aspects;
    await this.ctx.storage.put("descriptor", d);
    this.log("node.context_updated", null);
    return d;
  }

  // Returns plaintext codes once; only hashes are stored (§11.2).
  async mintCodes(spec: CodeSpec): Promise<string[]> {
    const d = await this.descriptor();
    if (!d.roles.includes(spec.role)) throw new HttpError(400, "unknown_role");
    if (spec.type === "shared" && spec.role !== "attendee") throw new HttpError(400, "shared_code_role", "shared codes grant at most attendee");
    if (spec.type === "shared" && !spec.max_redemptions) throw new HttpError(400, "shared_code_cap_required");
    const n = spec.type === "personal" ? Math.max(1, Math.min(spec.count ?? 1, 1000)) : 1;
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const raw = crypto.getRandomValues(new Uint8Array(16));
      const code = `${d.id}-${[...raw].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20)}`;
      this.ctx.storage.sql.exec(
        "INSERT INTO codes (hash, type, role, max_uses, expires_at, bound_to) VALUES (?, ?, ?, ?, ?, ?)",
        await sha256Hex(code), spec.type, spec.role, spec.type === "personal" ? 1 : spec.max_redemptions!, spec.expires_at, spec.bound_to ?? null,
      );
      out.push(code);
    }
    return out;
  }

  async redeem(code: string, handle: string): Promise<Membership> {
    const d = await this.descriptor();
    const now = new Date().toISOString();
    if (now > `${d.window.to}T23:59:59.999Z`) throw new HttpError(410, "node_closed");
    const hash = await sha256Hex(code);
    const c = this.ctx.storage.sql.exec<{ type: string; role: string; max_uses: number; used: number; expires_at: string; bound_to: string | null; revoked: number }>(
      "SELECT type, role, max_uses, used, expires_at, bound_to, revoked FROM codes WHERE hash = ?", hash,
    ).toArray()[0];
    if (!c || c.revoked) throw new HttpError(403, "invalid_code");
    if (c.expires_at < now) throw new HttpError(403, "code_expired");
    if (c.used >= c.max_uses) throw new HttpError(403, "code_used_up");
    if (c.type === "personal" && c.bound_to && c.bound_to !== handle) throw new HttpError(403, "code_bound_elsewhere");
    const existing = this.member(handle);
    if (existing?.status === "active") return existing;
    const m: Membership = { node: d.id, role: c.role, via: `code:${c.type}`, since: now, status: "active" };
    this.ctx.storage.sql.exec("UPDATE codes SET used = used + 1 WHERE hash = ?", hash);
    this.ctx.storage.sql.exec(
      `INSERT INTO members (handle, role, via, code_hash, since, status) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET role = excluded.role, via = excluded.via, code_hash = excluded.code_hash, since = excluded.since, status = excluded.status`,
      handle, m.role, m.via, hash, m.since, m.status,
    );
    this.log("node.member_joined", handle);
    return m;
  }

  // Admission by proof instead of a code (e.g. OpenReview authorship verified by the issuer).
  async admitByProof(handle: string, method: string, role: string): Promise<Membership> {
    const d = await this.descriptor();
    if (!d.roles.includes(role)) throw new HttpError(400, "unknown_role");
    const m: Membership = { node: d.id, role, via: `proof:${method}`, since: new Date().toISOString(), status: "active" };
    this.ctx.storage.sql.exec(
      `INSERT INTO members (handle, role, via, code_hash, since, status) VALUES (?, ?, ?, NULL, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET role = excluded.role, via = excluded.via, since = excluded.since, status = excluded.status`,
      handle, m.role, m.via, m.since, m.status,
    );
    this.log("node.member_joined", handle);
    return m;
  }

  // Revoking a shared code downgrades the memberships it produced to `pending` (§11.2).
  async revokeCode(code: string): Promise<string[]> {
    const hash = await sha256Hex(code);
    this.ctx.storage.sql.exec("UPDATE codes SET revoked = 1 WHERE hash = ?", hash);
    const affected = this.ctx.storage.sql.exec<{ handle: string }>(
      "SELECT handle FROM members WHERE code_hash = ? AND via = 'code:shared' AND status = 'active'", hash,
    ).toArray().map((r) => r.handle);
    this.ctx.storage.sql.exec("UPDATE members SET status = 'pending' WHERE code_hash = ? AND via = 'code:shared'", hash);
    return affected;
  }

  member(handle: string): Membership | null {
    const r = this.ctx.storage.sql.exec<{ role: string; via: string; since: string; status: string }>(
      "SELECT role, via, since, status FROM members WHERE handle = ?", handle,
    ).toArray()[0];
    return r ? { node: this.ctx.id.name ?? "", role: r.role, via: r.via, since: r.since, status: r.status as Membership["status"] } : null;
  }

  // Active membership, honouring the node window: after it closes, `closed` nodes grant nothing.
  async activeMember(handle: string): Promise<Membership | null> {
    const m = this.member(handle);
    if (!m || m.status !== "active") return null;
    const d = await this.descriptor();
    m.node = d.id;
    if (new Date().toISOString() > `${d.window.to}T23:59:59.999Z`) return d.after_window === "alumni_read" ? { ...m, status: "alumni" } : null;
    return m;
  }

  events(since = 0, limit = 100) {
    return this.ctx.storage.sql.exec<{ seq: number; type: string; handle: string | null; at: string }>(
      "SELECT seq, type, handle, at FROM events WHERE seq > ? ORDER BY seq LIMIT ?", since, Math.min(limit, 500),
    ).toArray();
  }

  private log(type: string, handle: string | null) {
    this.ctx.storage.sql.exec("INSERT INTO events (type, handle, at) VALUES (?, ?, ?)", type, handle, new Date().toISOString());
  }
}

export const isStrongAdmission = (via: string) => via === "code:personal" || via.startsWith("proof:");
export const nodeIdOk = (id: string) => /^[a-z0-9][a-z0-9-]{1,62}$/.test(id);
