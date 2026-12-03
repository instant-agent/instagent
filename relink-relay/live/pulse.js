// Local event counters for personal conversations and channel delivery.
export const PULSE_KEEP = 1e6;
const KINDS = new Set(["msg", "out", "tap", "tool", "reply", "bot", "card", "err", "entry", "deny", "open"]);

export function pulseWho(contact) {
  const c = String(contact || "");
  if (!c) return "";
  if (/^web-/.test(c)) return c.slice(0, 12);
  let x = 2166136261;
  for (const ch of c) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); }
  return "c-" + (x >>> 0).toString(36);
}

// phone numbers, emails and long digit runs never reach the feed
export function pulseText(t, n = 240) {
  return String(t || "").replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/\+?\d[\d\s-]{6,}\d/g, "[number]").replace(/\s+/g, " ").trim().slice(0, n);
}

// once for a store while its object lives: every event of the relay comes through pulseAdd, and each ran both statements
const READY = new WeakSet();
export function pulseInit(sql) {
  if (READY.has(sql)) return;
  sql.exec("CREATE TABLE IF NOT EXISTS pulse (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, ch TEXT, who TEXT, d TEXT)");
  sql.exec("CREATE INDEX IF NOT EXISTS pulse_at ON pulse(at)");
  READY.add(sql);
}

export function pulseAdd(sql, e) {
  const { at, kind, ch = "", who = "", ...d } = e || {};
  if (!KINDS.has(kind)) return null;
  pulseInit(sql);
  const t = +at || Date.now(), w = String(who).slice(0, 40), c = String(ch).slice(0, 20);
  sql.exec("INSERT INTO pulse (at, kind, ch, who, d) VALUES (?, ?, ?, ?, ?)", t, kind, c, w, JSON.stringify(d));
  const id = sql.exec("SELECT MAX(id) AS i FROM pulse").toArray()[0].i;
  if (id % 500 === 0) sql.exec("DELETE FROM pulse WHERE id <= ?", id - PULSE_KEEP);
  return id;
}
