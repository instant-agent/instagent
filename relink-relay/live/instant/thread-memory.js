import { recallRender, recallWant } from "../ctx-judge.js";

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
  // what passed between them and one node, whole and in order (11-24, the user: "来往完全可以按节点之间去存。这样就切得很清楚"):
  // the exchange is partitioned by node, so "what passed between me and X" is one read and nothing of Y is in it. The
  // partition is the node key on the edges; the rows themselves are the transcript's (each turn with that node: their
  // message and what was answered to it), never copied. It stays on the asker's side: their words about someone are
  // not that person's to read.
  threadOf(node, max = 9000) {
    if (!this.isEnabled()) return "";
    const sql = this.sql, uid = this.currentTurn() || 1e15;
    const ts = sql.exec("SELECT DISTINCT t FROM mem WHERE node = ? AND t > 0 AND rel != 'shown' ORDER BY t", String(node)).toArray().map((r) => r.t).filter((t) => t < uid);
    if (!ts.length) return "";
    const ids = new Set();
    for (const t of ts) { ids.add(t); for (const n of sql.exec("SELECT id, role FROM items WHERE id > ? AND id < ? ORDER BY id LIMIT 6", t, uid).toArray()) { if (n.role === "user") break; if (n.role !== "tool") ids.add(n.id); } }
    const list = [...ids].sort((a, b) => a - b).slice(-40), rows = sql.exec(`SELECT id, at, role, who, text FROM items WHERE id IN (${list.map(() => "?").join(",")}) ORDER BY id`, ...list).toArray();
    // whole when it fits; when not, the newest turns whole and a line saying how many earlier ones there are
    let out = recallRender(rows, [], 1e9);
    if (out.length > max) { let k = 0; while (k < rows.length - 2 && recallRender(rows.slice(k), [], 1e9).length > max) k++; out = `(${k} earlier rows of this thread are in the transcript)\n${recallRender(rows.slice(k), [], max)}`; }
    return out;
  }
  // a programme look-up of the main loop, as a reference: who of the network is behind a session or paper, or what a
  // query returned (ids only; the facts are asked again when needed, the programme changes)
  memProgramme(args, r) {
    if (!this.isEnabled() || !r) return;
    const ids = (Array.isArray(r.items) ? r.items : []).map((i) => i?.id).filter(Boolean).slice(0, 12), t = this.currentTurn() || 0;
    if (args?.related && args.id) this.memEdge({ layer: "public", kind: /^paper:/.test(String(args.id)) ? "paper" : "session", node: String(args.id), name: "", rel: "people in network", text: String(r.info || "").slice(0, 300), t, ref: ids });
    else if (args?.q || args?.id) this.memEdge({ layer: "public", kind: "lookup", node: `p:${t}:${String(args.q || args.id).slice(0, 40)}`, name: String(args.q || args.id).slice(0, 160), rel: "looked up", text: `${String(args.q || args.id).slice(0, 160)}${args.venue ? ` (${args.venue})` : ""}`, t, ref: ids });
  }
  // the part of the graph a question touches: the nodes its names and words pick, their edges, and one hop along ref in
  // both directions (the search that showed a person, the people behind a session, the session someone was found behind)
  memRead(terms = [], names = []) {
    if (!this.isEnabled()) return { text: "", ts: [], seeds: [], top: null };
    const sql = this.sql, score = new Map(), low = (x) => String(x).toLowerCase();
    const add = (rows, w) => { for (const r of rows) score.set(r.node, (score.get(r.node) || 0) + w); };
    for (const n of names) add(sql.exec("SELECT DISTINCT node FROM mem WHERE kind IN ('person', 'agent') AND (instr(lower(node), ?) > 0 OR instr(lower(name), ?) > 0) LIMIT 6", low(n).replace(/\s+/g, ""), low(n)).toArray(), 3);
    for (const w of terms) { add(sql.exec("SELECT DISTINCT node FROM mem WHERE instr(lower(name), ?) > 0 LIMIT 8", low(w)).toArray(), 2); add(sql.exec("SELECT DISTINCT node FROM mem WHERE instr(lower(text), ?) > 0 LIMIT 8", low(w)).toArray(), 1); }
    const seeds = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n);
    // what they said about themselves is part of every read: a question about "my goal" or "what I said at the start"
    // matches no word of the goal itself
    const selfRows = sql.exec("SELECT rel, text, t FROM mem WHERE node = 'self' AND rel = 'said' ORDER BY id LIMIT 12").toArray();
    const selfText = selfRows.length ? `What they said about themselves, in order:\n${selfRows.map((r) => `  - ${r.text}${r.t ? ` [row ${r.t}]` : ""}`).join("\n")}` : "";
    // their people searches, in order, with who each drew: "my first search" or "the second one" matches no word of
    // the search, and its people may have left every list the session record keeps (11-25, the multi-hop run)
    const nameOf = (h) => String(sql.exec("SELECT name FROM mem WHERE node = ? AND name != '' LIMIT 1", h).toArray()[0]?.name || "");
    const searchRows = sql.exec("SELECT text, t, ref FROM mem WHERE kind = 'search' AND rel = 'searched' ORDER BY id LIMIT 30").toArray();
    const drew = (r) => { try { return (r.ref ? JSON.parse(r.ref) : []).slice(0, 12).map((h) => `${nameOf(h) || h} (@${h})`).join(", "); } catch { return ""; } };
    const searchText = searchRows.length ? `Their people searches, in order, each with who it drew (the session record ties a search's number to its row):\n${searchRows.map((r) => `  -${r.t ? ` [row ${r.t}]` : ""} "${r.text}": ${drew(r)}`).join("\n")}` : "";
    const lead = [selfText, searchText].filter(Boolean).join("\n");
    // (the turns where they spoke of themselves are read back whole with every read, not only when nothing else matched:
    // their own words, where the note is a paraphrase)
    const selfTs = selfRows.map((r) => r.t).filter(Boolean).slice(0, 3);
    if (!seeds.length) return { text: lead, ts: selfRows.map((r) => r.t).filter(Boolean).slice(0, 4), seeds: [], top: null };
    const edges = (node, n) => sql.exec("SELECT layer, kind, node, name, rel, text, t, ref FROM mem WHERE node = ? ORDER BY id DESC LIMIT ?", node, n).toArray().reverse();
    const refs = (r) => { try { return r.ref ? JSON.parse(r.ref) : []; } catch { return []; } };
    const head = (rows) => { const r = rows.find((x) => x.name) || rows[0]; return r.kind === "person" || r.kind === "agent" ? `@${r.node}${r.name ? ` (${r.name})` : ""}` : r.kind === "self" ? "They themselves" : `${r.kind} ${r.name ? `"${r.name}"` : ""} [${r.node}]`; };
    const line = (r) => `  - ${r.rel}: ${r.text}${r.t ? ` [row ${r.t}]` : ""}${refs(r).length ? ` (with: ${refs(r).slice(0, 10).join(", ")})` : ""}`;
    const out = [], ts = [], hop = new Set();
    for (const n of seeds) {
      const rows = edges(n, 12);
      out.push(`${head(rows)}:\n${rows.map(line).join("\n")}`);
      for (const r of rows) { if (r.t && r.rel !== "shown") ts.push(r.t); for (const x of refs(r)) hop.add(x); }
      for (const r of sql.exec("SELECT DISTINCT node FROM mem WHERE instr(ref, ?) > 0 LIMIT 6", JSON.stringify(n)).toArray()) hop.add(r.node);
    }
    const near = [...hop].filter((n) => !seeds.includes(n)).slice(0, 8).map((n) => edges(n, 4)).filter((rows) => rows.length);
    if (near.length) out.push(`One step away (what those are tied to):\n${near.map((rows) => `${head(rows)}:\n${rows.map(line).join("\n")}`).join("\n")}`);
    for (const rows of near) for (const r of rows) if (r.t && r.rel !== "shown") ts.push(r.t);
    const best = [...score.entries()].sort((a, b) => b[1] - a[1]);
    if (lead) out.unshift(lead);
    return { text: out.join("\n").slice(0, 9e3), ts: [...new Set([...selfTs, ...[...new Set(ts)].slice(-8)])], seeds, top: best[0] && best[0][1] >= 3 && (!best[1] || best[0][1] > best[1][1]) && /^(person|agent|session|paper)$/.test(String(sql.exec("SELECT kind FROM mem WHERE node = ? LIMIT 1", best[0][0]).toArray()[0]?.kind || "")) ? best[0][0] : null };
  }
  // the transcript rows a question about the conversation is about (ctx-judge.js recallWant / recallRender): the rows
  // the session record points at, and the rows that hold the judgment's search words, each with the answer that
  // followed it; read from the contact's own table, no model. held: told what was read, for the turn's trace
  recallRead(j, CS, held = () => {}) {
    const want = recallWant(j, CS) || (j?.action === "recall" && j.names?.length ? { ids: [], terms: [] } : null);
    if (!want) return "";
    const sql = this.sql, uid = this.currentTurn() || 1e15, score = new Map();
    const mem = j?.action === "recall" || j?.recall_terms?.length ? this.memRead(want.terms, j.names || []) : { text: "", ts: [], seeds: [], top: null };
    // one node stands out (they name it, or every word points at it): its whole thread, what passed between them and it
    const thread = mem.top ? this.threadOf(mem.top) : "";
    if (thread) { const tx = `FROM THE CONVERSATION'S MEMORY (what happened with whom and what, each with its row):\n${mem.text}\n\nEVERYTHING THAT PASSED BETWEEN THEM AND ${mem.top}, in order:\n${thread}`; held({ tool: "recall", by: "recallRead", terms: want.terms, pointers: want.ids.length, memory: mem.text.length, thread: mem.top, chars: tx.length }); return tx; }
    for (const id of [...want.ids, ...mem.ts]) score.set(id, (score.get(id) || 0) + 2);
    for (const w of want.terms) for (const r of sql.exec("SELECT id FROM items WHERE id < ? AND role != 'tool' AND instr(lower(text), ?) > 0 ORDER BY id DESC LIMIT 12", uid, String(w).toLowerCase()).toArray()) score.set(r.id, (score.get(r.id) || 0) + 1);
    const top = [...score.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, 6).map(([id]) => id);
    if (!top.length) return mem.text ? `FROM THE CONVERSATION'S MEMORY (what happened with whom and what, each with its row):\n${mem.text}` : "";
    // each hit with its turn: a user row with what was answered to it, an answer with the message it answered
    const ids = new Set();
    for (const id of top) {
      const r = sql.exec("SELECT id, role FROM items WHERE id = ?", id).toArray()[0];
      if (!r) continue;
      ids.add(id);
      if (r.role === "user") for (const n of sql.exec("SELECT id, role FROM items WHERE id > ? AND id < ? ORDER BY id LIMIT 4", id, uid).toArray()) { if (n.role === "user") break; if (n.role !== "tool") ids.add(n.id); }
      else { const u = sql.exec("SELECT id FROM items WHERE id < ? AND role = 'user' ORDER BY id DESC LIMIT 1", id).toArray()[0]; if (u) ids.add(u.id); }
    }
    const list = [...ids].sort((a, b) => a - b).slice(0, 14), rows = sql.exec(`SELECT id, at, role, who, text FROM items WHERE id IN (${list.map(() => "?").join(",")}) ORDER BY id`, ...list).toArray();
    const text = `${mem.text ? `FROM THE CONVERSATION'S MEMORY (what happened with whom and what, each with its row):\n${mem.text}\n\nTHE TURNS THEMSELVES:\n` : ""}${recallRender(rows, want.terms)}`;
    held({ tool: "recall", by: "recallRead", terms: want.terms, pointers: want.ids.length, memory: mem.text.length, rows: rows.length, chars: text.length });
    return text;
  }
}
