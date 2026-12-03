
// A contact's own transcript links. The caller supplies the turn currently being processed.
export class ThreadMemory {
  constructor(sql, isEnabled, currentTurn) {
    this.sql = sql;
    this.isEnabled = isEnabled;
    this.currentTurn = currentTurn;
  }

  memEdge(o) {
    if (!this.isEnabled() || !o?.node || !String(o.text || "").trim()) return;
    const ref = [...new Set((o.ref || []).map((x) => String(x || "")).filter(Boolean))].slice(0, 16);
    this.sql.exec("INSERT INTO mem (at, layer, kind, node, name, rel, text, t, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", Date.now(), o.layer || "exchange", o.kind || "person", String(o.node), String(o.name || "").slice(0, 160), String(o.rel || ""), String(o.text).replace(/\s+/g, " ").trim().slice(0, 400), +o.t || 0, ref.length ? JSON.stringify(ref) : "");
  }
  memNote(handle, name, rel, text, t, ref) { this.memEdge({ layer: "exchange", kind: "person", node: handle, name, rel, text, t, ref }); }
  memProgramme(args, r) {
    if (!this.isEnabled() || !r) return;
    const ids = (Array.isArray(r.items) ? r.items : []).map((i) => i?.id).filter(Boolean).slice(0, 12), t = this.currentTurn() || 0;
    if (args?.q || args?.id) this.memEdge({ layer: "public", kind: "lookup", node: `p:${t}:${String(args.q || args.id).slice(0, 40)}`, name: String(args.q || args.id).slice(0, 160), rel: "looked up", text: `${String(args.q || args.id).slice(0, 160)}${args.venue ? ` (${args.venue})` : ""}`, t, ref: ids });
  }
}
