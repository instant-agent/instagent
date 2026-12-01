// The NeurIPS invitees' contact candidates (docs/INVITEE-CONTEXT.md §4, §6): read from the private D1 for one person at
// a time, on the word of a page that checked that person's own invitation. Nothing here searches, lists or answers for
// anyone else: every call names one invitee, values leave masked unless the call is reveal or seed, and each read of
// a full value is logged as an operation (never the value).
import { bindInviteeHandle } from "./invitee-handle.js";
import { contactKey } from "../../relink-relay/live/context/share.js";

// the ids an invitation names (neurips-site inviteOf): an author's p<id>, a portal / attendee entry's a<12 hex>, and
// someone invited by their own address h<handle> (profiles.js; 11-29, docs/INVITEE-CONTEXT.md §12.5)
export const INVITEE_ID = /^(?:p\d{1,9}|a[0-9a-f]{12}|h[a-z0-9][a-z0-9-]{1,29})$/;
export const KINDS = ["email", "phone", "wechat", "whatsapp"];
const ORDER = ["prepared", "invited", "opened", "accepted"];

export function maskValue(kind, value) {
  const v = String(value || "");
  if (kind === "email") {
    const [user, domain] = v.split("@");
    return domain ? `${user.slice(0, 1)}•••@${domain}` : "•••";
  }
  const digits = v.replace(/\D/g, "");
  return digits.length > 4 ? `${v.startsWith("+") ? "+" : ""}${digits.slice(0, v.startsWith("+") ? 2 : 0)}•••${digits.slice(-2)}` : "•••";
}

// the invitation's person ({kind: "p", id} | {kind: "a", id: "att:<12>"} | {kind: "h", handle}) as an invitee id
export function inviteeIdOf(inv) {
  if (!inv) return "";
  if (inv.kind === "p" && /^\d{1,9}$/.test(String(inv.id))) return `p${inv.id}`;
  if (inv.kind === "a") { const m = String(inv.id || "").match(/^att:([0-9a-f]{12})$/); return m ? `a${m[1]}` : ""; }
  if (inv.kind === "h" && /^[a-z0-9][a-z0-9-]{1,29}$/.test(String(inv.handle || ""))) return `h${inv.handle}`;
  return "";
}

// what the page holds for one contact: an opaque reference, never the key (a key spells the value out)
export async function refOf(key) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(key))));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function createContacts(db, { now = () => new Date().toISOString() } = {}) {
  const one = (sql, ...b) => db.prepare(sql).bind(...b).first();
  const all = async (sql, ...b) => (await db.prepare(sql).bind(...b).all()).results || [];
  const log = (id, op) => db.prepare("INSERT INTO contact_access (invitee_id, op, at) VALUES (?, ?, ?)").bind(id, op, now()).run().catch(() => null);
  // the row for an invitation: by its own id, else the person it was merged into (two author records, or a portal
  // entry that joined an author)
  async function resolve(id) {
    if (!INVITEE_ID.test(String(id || ""))) return null;
    const direct = await one("SELECT * FROM invitee WHERE invitee_id = ?", id);
    if (direct) return direct;
    if (id[0] === "p") return one("SELECT * FROM invitee WHERE author_ids LIKE ? LIMIT 1", `%"${id.slice(1)}"%`);
    // an own address's person may be prepared under their author or portal id with the handle written beside it
    if (id[0] === "h") return one("SELECT * FROM invitee WHERE handle = ? LIMIT 1", id.slice(1));
    return one("SELECT * FROM invitee WHERE jobseeker_id = ? LIMIT 1", id.slice(1));
  }
  async function items(row) {
    const rows = await all("SELECT kind, value, key, source, is_invite_target FROM contact_candidate WHERE invitee_id = ?", row.invitee_id);
    const dec = new Map((await all("SELECT key, decision FROM contact_decision WHERE invitee_id = ?", row.invitee_id)).map((r) => [r.key, r.decision]));
    const by = new Map();
    for (const r of rows) {
      if (!KINDS.includes(r.kind)) continue;
      const key = r.key || contactKey(r.kind, r.value);
      const it = by.get(key) || by.set(key, { key, kind: r.kind, value: r.value, sources: [], invite: false }).get(key);
      if (r.source && !it.sources.includes(r.source)) it.sources.push(r.source);
      if (r.is_invite_target) it.invite = true;
    }
    for (const it of by.values()) it.ref = await refOf(it.key);
    return [...by.values()].map((x) => ({ ...x, decision: dec.get(x.key) || "" }))
      .sort((a, b) => Number(b.invite) - Number(a.invite) || (a.kind === "email" ? -1 : 1) - (b.kind === "email" ? -1 : 1) || b.sources.length - a.sources.length);
  }
  const head = (row) => ({ id: row.invitee_id, status: row.status, name: row.name || "", institution: row.institution || "", handle: row.handle || "", seeded: !!row.seeded_at, accepted: row.status === "accepted" });
  const forward = async (row, to, col) => {
    if (ORDER.indexOf(row.status) < 0 || ORDER.indexOf(row.status) >= ORDER.indexOf(to)) return false;
    await db.prepare(`UPDATE invitee SET status = ?, ${col} = COALESCE(${col}, ?), updated_at = ? WHERE invitee_id = ? AND status = ?`).bind(to, now(), now(), row.invitee_id, row.status).run();
    return true;
  };
  async function bindHandle(id, handle) {
    const row = await resolve(id);
    if (!row || !/^[a-z][a-z0-9-]{1,40}$/.test(String(handle || ""))) return null;
    return await bindInviteeHandle(db, row.invitee_id, handle) ? row : null;
  }
  return {
    async bindHandle(id, handle) { return await bindHandle(id, handle) ? { ok: true } : null; },
    // what their page shows them before anything is theirs: each contact masked, where it was found, their own answer
    async candidatesFor(id) {
      const row = await resolve(id);
      if (!row) return null;
      return { invitee: head(row), items: (await items(row)).map(({ value, key, ...x }) => ({ ...x, masked: maskValue(x.kind, value) })) };
    },
    // one value in full, for the person it belongs to
    async reveal(id, ref) {
      const row = await resolve(id);
      if (!row) return null;
      const it = (await items(row)).find((x) => x.ref === String(ref || ""));
      if (!it) return null;
      await log(row.invitee_id, "reveal");
      return { ref: it.ref, kind: it.kind, value: it.value };
    },
    // "this is mine" / "not mine", before the address goes to their agent; kept for the seed
    async decide(id, ref, yes) {
      const row = await resolve(id), it = row && (await items(row)).find((x) => x.ref === String(ref || ""));
      if (!it) return null;
      await db.prepare("INSERT INTO contact_decision (invitee_id, key, decision, at) VALUES (?, ?, ?, ?) ON CONFLICT (invitee_id, key) DO UPDATE SET decision = excluded.decision, at = excluded.at")
        .bind(row.invitee_id, it.key, yes ? "confirmed" : "rejected", now()).run();
      return { ref: it.ref, decision: yes ? "confirmed" : "rejected" };
    },
    async opened(id) { const row = await resolve(id); return row ? { changed: await forward(row, "opened", "opened_at") } : null; },
    async accept(id) { const row = await resolve(id); return row ? { changed: await forward(row, "accepted", "accepted_at"), invitee: head({ ...row, status: "accepted" }) } : null; },
    // everything their agent is given when they accept: full values, with their own answers
    async seedFor(id) {
      const row = await resolve(id);
      if (!row || row.status !== "accepted") return null;
      await log(row.invitee_id, "seed");
      return { invitee: head(row), items: (await items(row)).filter((x) => x.decision !== "rejected").map((x) => ({
        kind: x.kind, value: x.value, origin: x.sources.includes("portal") ? "portal" : x.sources.includes("cv") ? "cv" : "crawl",
        status: x.decision === "confirmed" ? "confirmed" : "candidate", primary: x.invite })), rejected: (await items(row)).filter((x) => x.decision === "rejected").map((x) => ({ kind: x.kind, value: x.value })) };
    },
    async seeded(id, handle) {
      const row = await bindHandle(id, handle);
      if (!row) return null;
      await db.prepare("UPDATE invitee SET seeded_at = ?, updated_at = ? WHERE invitee_id = ? AND handle = ?").bind(now(), now(), row.invitee_id, handle).run();
      return { ok: true };
    },
  };
}
