import { DurableObject } from "cloudflare:workers";
import { CredentialState, Env, HttpError } from "./shared";

// The registry: handle uniqueness, the directory of beacons, and the node
// membership index used to scope `find`. It is an index, not a matchmaker (§9.9):
// it filters and retrieves, it never scores fit between two parties.

export type DirEntry = {
  handle: string;
  state: CredentialState;
  beacon: Record<string, any> | null;   // global layer only
  updated_at: string;
};

export type FindQuery = {
  q?: string;
  purpose?: string;
  role?: string;
  theme?: string;
  node?: string;
  viewerNodes: string[];   // nodes the caller is an active member of
  exclude?: string;
  limit?: number;
};

export class RegistryDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS handles (
          handle TEXT PRIMARY KEY, state TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS directory (
          handle TEXT PRIMARY KEY, beacon TEXT, search TEXT, purposes TEXT, roles TEXT, themes TEXT, updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS routes (
          id TEXT PRIMARY KEY, from_box TEXT NOT NULL, from_principal TEXT NOT NULL, to_handle TEXT NOT NULL, at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS threads (
          thread TEXT PRIMARY KEY, a_box TEXT NOT NULL, a_handle TEXT, b_handle TEXT NOT NULL, at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS memberships (
          handle TEXT NOT NULL, node TEXT NOT NULL, role TEXT, strong INTEGER NOT NULL, status TEXT NOT NULL,
          PRIMARY KEY (handle, node)
        );
      `);
    });
  }

  // Handles are never reassigned, including after freezing (§3.1).
  reserve(handle: string, state: CredentialState) {
    const row = this.ctx.storage.sql.exec("SELECT handle FROM handles WHERE handle = ?", handle).toArray()[0];
    if (row) throw new HttpError(409, "handle_taken");
    this.ctx.storage.sql.exec("INSERT INTO handles (handle, state, created_at) VALUES (?, ?, ?)", handle, state, new Date().toISOString());
  }

  setState(handle: string, state: CredentialState) {
    this.ctx.storage.sql.exec("UPDATE handles SET state = ? WHERE handle = ?", state, handle);
  }

  state(handle: string): CredentialState | null {
    const r = this.ctx.storage.sql.exec<{ state: string }>("SELECT state FROM handles WHERE handle = ?", handle).toArray()[0];
    return (r?.state as CredentialState) ?? null;
  }

  putBeacon(handle: string, beacon: Record<string, any>) {
    const themes = (beacon.themes || []).map((t: any) => String(t.label || t)).join("|").toLowerCase();
    const purposes = [...(beacon.seeking || []), ...(beacon.offering || [])].map((s: any) => s.purpose).filter(Boolean).join("|");
    const roles = [...(beacon.seeking || []).flatMap((s: any) => s.who?.roles || []), ...(beacon.offering || []).flatMap((o: any) => o.to?.roles || [])].join("|").toLowerCase();
    const search = [
      beacon.name, beacon.headline, beacon.affiliation, beacon.now?.text, themes,
      ...(beacon.seeking || []).map((s: any) => `${s.topic} ${s.detail || ""}`),
      ...(beacon.offering || []).map((o: any) => o.what),
      ...(beacon.open_questions || []).map((q: any) => q.text),
    ].filter(Boolean).join(" \n ").toLowerCase();
    this.ctx.storage.sql.exec(
      `INSERT INTO directory (handle, beacon, search, purposes, roles, themes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET beacon = excluded.beacon, search = excluded.search, purposes = excluded.purposes,
         roles = excluded.roles, themes = excluded.themes, updated_at = excluded.updated_at`,
      handle, JSON.stringify(beacon), search, purposes, roles, themes, beacon.updated_at || new Date().toISOString(),
    );
  }

  setMembership(handle: string, node: string, role: string, strong: boolean, status: string) {
    this.ctx.storage.sql.exec(
      `INSERT INTO memberships (handle, node, role, strong, status) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(handle, node) DO UPDATE SET role = excluded.role, strong = excluded.strong, status = excluded.status`,
      handle, node, role, strong ? 1 : 0, status,
    );
  }

  activeNodes(handle: string): { node: string; role: string; strong: boolean }[] {
    return this.ctx.storage.sql.exec<{ node: string; role: string; strong: number }>(
      "SELECT node, role, strong FROM memberships WHERE handle = ? AND status = 'active'", handle,
    ).toArray().map((r) => ({ node: r.node, role: r.role, strong: !!r.strong }));
  }

  // Can `viewerNodes` see `handle` in the directory? Network-visible, or admitted
  // into a shared node by a personal code or proof (§11.2, §11.4).
  listable(handle: string, viewerNodes: string[]): boolean {
    if (this.state(handle) === "visible") return true;
    if (!viewerNodes.length || this.state(handle) !== "addressed") return false;
    const q = `SELECT 1 FROM memberships WHERE handle = ? AND status = 'active' AND strong = 1 AND node IN (${viewerNodes.map(() => "?").join(",")})`;
    return this.ctx.storage.sql.exec(q, handle, ...viewerNodes).toArray().length > 0;
  }

  // Routing records: who sent an envelope, so replies can find their way back
  // without the recipient ever learning the sender's address. Relay-only (§11 privacy).
  putRoute(id: string, r: { from_box: string; from_principal: string; to_handle: string }) {
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO routes (id, from_box, from_principal, to_handle, at) VALUES (?, ?, ?, ?, ?)",
      id, r.from_box, r.from_principal, r.to_handle, new Date().toISOString());
  }
  route(id: string) {
    return this.ctx.storage.sql.exec<{ from_box: string; from_principal: string; to_handle: string }>(
      "SELECT from_box, from_principal, to_handle FROM routes WHERE id = ?", id).toArray()[0] ?? null;
  }
  putThread(thread: string, t: { a_box: string; a_handle: string | null; b_handle: string }) {
    this.ctx.storage.sql.exec("INSERT INTO threads (thread, a_box, a_handle, b_handle, at) VALUES (?, ?, ?, ?, ?)",
      thread, t.a_box, t.a_handle, t.b_handle, new Date().toISOString());
  }
  thread(thread: string) {
    return this.ctx.storage.sql.exec<{ a_box: string; a_handle: string | null; b_handle: string }>(
      "SELECT a_box, a_handle, b_handle FROM threads WHERE thread = ?", thread).toArray()[0] ?? null;
  }

  find(f: FindQuery): DirEntry[] {
    const where: string[] = [];
    const args: unknown[] = [];
    // Scope: visible addresses, plus strongly-admitted co-members of the caller's nodes.
    const scope = ["h.state = 'visible'"];
    if (f.viewerNodes.length) {
      scope.push(`(h.state = 'addressed' AND EXISTS (SELECT 1 FROM memberships m WHERE m.handle = h.handle AND m.status = 'active' AND m.strong = 1 AND m.node IN (${f.viewerNodes.map(() => "?").join(",")})))`);
      args.push(...f.viewerNodes);
    }
    where.push(`(${scope.join(" OR ")})`);
    if (f.node) {
      where.push("EXISTS (SELECT 1 FROM memberships m2 WHERE m2.handle = h.handle AND m2.node = ? AND m2.status = 'active')");
      args.push(f.node);
    }
    if (f.exclude) { where.push("h.handle != ?"); args.push(f.exclude); }
    if (f.purpose) { where.push("instr('|' || d.purposes || '|', ?) > 0"); args.push(`|${f.purpose}|`); }
    if (f.role) { where.push("instr(d.roles, ?) > 0"); args.push(f.role.toLowerCase()); }
    if (f.theme) { where.push("instr(d.themes, ?) > 0"); args.push(f.theme.toLowerCase()); }
    for (const term of (f.q || "").toLowerCase().split(/\s+/).filter((t) => t.length > 1)) {
      where.push("instr(d.search, ?) > 0");
      args.push(term);
    }
    // Order: recency only. Never popularity (§9.9).
    const sql = `SELECT h.handle, h.state, d.beacon, d.updated_at FROM handles h JOIN directory d ON d.handle = h.handle
                 WHERE ${where.join(" AND ")} ORDER BY d.updated_at DESC LIMIT ?`;
    args.push(Math.min(f.limit ?? 20, 100));
    return this.ctx.storage.sql.exec<{ handle: string; state: string; beacon: string; updated_at: string }>(sql, ...args).toArray()
      .map((r) => ({ handle: r.handle, state: r.state as CredentialState, beacon: r.beacon ? JSON.parse(r.beacon) : null, updated_at: r.updated_at }));
  }
}
