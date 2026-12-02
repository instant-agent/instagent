// One log of a person's own behaviour in the network, across every device and channel bound to them (11-25, the user:
// "这个需要，这样才好基于人的持续行为做更好的networking 推荐？换设备的应该按用户归一"). It lives in a CONTACT-class
// object addressed `self|<handle>`, never in the PERSON object (their bot, which answers other people): a record of whom
// someone looked at stays on their own side. Being viewed or asked for never changes the viewed person's anything.
//
// rows   one per event: seq (this log's order), uid (the writer's own id for the row, so a move retried never doubles),
//        at, session (the contact it happened in), kind, data (JSON)
//        kind: search | page | grid | open | knock | rule | self
// counts one per person they opened or asked about: opens, first and last time, last source. Kept when old rows go.
// Rows older than KEEP_MS are dropped on append; rules stay in the latest rule rows until dropped (the reader folds them).
//
// A contact that is nobody's yet keeps its rows in its own object (plog_pending) and hands them over once it is bound.
export const KEEP_MS = 90 * 864e5;
export const KINDS = ["search", "page", "grid", "open", "knock", "rule", "self", "shown"];
// how many people one person's "viewed" keeps; shown-only ones go first, an opened one never makes room for a shown one
export const VIEWED_CAP = 500;

export function personLogTables(sql) {
  personLogTables0(sql);
  // (11-25, the user via interface: "agent 碰过的就可以算 viewed": the people the agent put in front of them count too,
  // as shown; opened wins once it happens)
  const cols = sql.exec("PRAGMA table_info(plog_count)").toArray().map((c) => c.name);
  for (const [c, t] of [["shown_n", "INTEGER DEFAULT 0"], ["first_shown", "INTEGER"], ["last_shown", "INTEGER"], ["shown_source", "TEXT"], ["knocked_at", "INTEGER"]]) if (!cols.includes(c)) sql.exec(`ALTER TABLE plog_count ADD COLUMN ${c} ${t}`);
}
function personLogTables0(sql) {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS plog (seq INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT UNIQUE, at INTEGER, session TEXT, kind TEXT, data TEXT);
    CREATE INDEX IF NOT EXISTS plog_at ON plog (at);
    CREATE INDEX IF NOT EXISTS plog_kind ON plog (kind, seq);
    CREATE TABLE IF NOT EXISTS plog_count (who TEXT PRIMARY KEY, opens INTEGER, first_at INTEGER, last_at INTEGER, last_source TEXT);
    CREATE TABLE IF NOT EXISTS plog_pending (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, data TEXT);
  `);
}

const clean = (r) => r && KINDS.includes(r.kind) && r.data && typeof r.data === "object" ? r : null;

// the person's own log (in `self|<handle>`)
export class PersonLog {
  constructor(sql, now = () => Date.now(), owner = "") { this.sql = sql; this.now = now; this.owner = String(owner || ""); }
  // rows: [{uid, at, session, kind, data}]; returns how many were new
  append(rows) {
    let n = 0;
    for (const r0 of Array.isArray(rows) ? rows.slice(0, 200) : []) {
      const r = clean(r0);
      if (!r || !r.uid) continue;
      const at = +r.at || this.now(), data = JSON.stringify(r.data).slice(0, 4000);
      const before = this.sql.exec("SELECT COUNT(*) AS c FROM plog WHERE uid = ?", String(r.uid)).toArray()[0]?.c || 0;
      if (before) continue;
      this.sql.exec("INSERT INTO plog (uid, at, session, kind, data) VALUES (?, ?, ?, ?, ?)", String(r.uid).slice(0, 120), at, String(r.session || "").slice(0, 80), r.kind, data);
      n++;
      // the people the agent put in front of them: a search's cards (as sent), a programme answer's people, the
      // network's own picks; never themselves
      const shown = r.kind === "search" || r.kind === "page" ? (r.data.drawn || []).map((h, i) => [h, { kind: "search", query: String(r.data.need || "").slice(0, 120), n: i + 1, ...r.data.why?.[h] ? { why: String(r.data.why[h]).slice(0, 140) } : {} }])
        : r.kind === "grid" ? (r.data.drawn || []).map((h) => [h, { kind: "answer", from: r.data.from || null }])
        : r.kind === "shown" ? (r.data.who || []).map((h) => { const { why, ...f } = r.data.from || { kind: "pick" }; return [h, { ...f, ...why?.[h] ? { why: String(why[h]).slice(0, 140) } : {} }]; }) : [];
      for (const [h0, from] of shown) {
        const h = String(h0 || "").slice(0, 80);
        if (!h || h === this.owner) continue;
        const c = this.sql.exec("SELECT who FROM plog_count WHERE who = ?", h).toArray()[0];
        if (c) this.sql.exec("UPDATE plog_count SET shown_n = COALESCE(shown_n, 0) + 1, first_shown = MIN(COALESCE(first_shown, ?), ?), last_shown = MAX(COALESCE(last_shown, 0), ?), shown_source = CASE WHEN ? >= COALESCE(last_shown, 0) THEN ? ELSE shown_source END WHERE who = ?", at, at, at, at, JSON.stringify(from).slice(0, 700), h);
        else this.sql.exec("INSERT INTO plog_count (who, opens, first_at, last_at, last_source, shown_n, first_shown, last_shown, shown_source) VALUES (?, 0, NULL, NULL, NULL, 1, ?, ?, ?)", h, at, at, JSON.stringify(from).slice(0, 700));
      }
      // a request to meet them: the strongest level, with its time (main, 11-25)
      if (r.kind === "knock" && r.data.to && String(r.data.to) !== this.owner) {
        const who = String(r.data.to).slice(0, 80);
        if (this.sql.exec("SELECT who FROM plog_count WHERE who = ?", who).toArray()[0]) this.sql.exec("UPDATE plog_count SET knocked_at = MAX(COALESCE(knocked_at, 0), ?) WHERE who = ?", at, who);
        else this.sql.exec("INSERT INTO plog_count (who, opens, shown_n, knocked_at) VALUES (?, 0, 0, ?)", who, at);
      }
      if (r.kind === "open" && r.data.who) {
        const who = String(r.data.who).slice(0, 80), src = JSON.stringify(r.data.from || {}).slice(0, 300);
        const c = this.sql.exec("SELECT opens, first_at FROM plog_count WHERE who = ?", who).toArray()[0];
        if (c) this.sql.exec("UPDATE plog_count SET opens = ?, last_at = MAX(COALESCE(last_at, 0), ?), first_at = MIN(COALESCE(first_at, ?), ?), last_source = CASE WHEN ? >= COALESCE(last_at, 0) THEN ? ELSE last_source END WHERE who = ?", c.opens + 1, at, at, at, at, src, who);
        else this.sql.exec("INSERT INTO plog_count (who, opens, first_at, last_at, last_source) VALUES (?, 1, ?, ?, ?)", who, at, at, src);
      }
    }
    this.sql.exec("DELETE FROM plog WHERE at < ? AND kind != 'rule'", this.now() - KEEP_MS);
    // at most VIEWED_CAP people: the oldest shown-only ones go; opened ones are never pushed out by shown ones
    const over = (this.sql.exec("SELECT COUNT(*) AS c FROM plog_count").toArray()[0]?.c || 0) - VIEWED_CAP;
    if (over > 0) this.sql.exec("DELETE FROM plog_count WHERE who IN (SELECT who FROM plog_count WHERE COALESCE(opens, 0) = 0 AND knocked_at IS NULL ORDER BY last_shown ASC LIMIT ?)", over);
    return n;
  }
  // the rows of one session (or all), in order: what "two searches back" counts on
  rows({ session = null, kinds = null, since = 0, limit = 500 } = {}) {
    const ks = Array.isArray(kinds) ? kinds.filter((k) => KINDS.includes(k)) : null;
    const where = ["seq > ?"], args = [+since || 0];
    if (session) { where.push("session = ?"); args.push(String(session)); }
    if (ks?.length) where.push(`kind IN (${ks.map(() => "?").join(",")})`), args.push(...ks);
    return this.sql.exec(`SELECT seq, at, session, kind, data FROM plog WHERE ${where.join(" AND ")} ORDER BY seq DESC LIMIT ?`, ...args, Math.min(+limit || 500, 2000)).toArray().reverse().map((r) => ({ ...r, data: JSON.parse(r.data || "{}") }));
  }
  // "Viewed": the people they opened or asked about, newest first (opened only, never a card merely shown)
  // level: opened (they opened or asked about the person) wins over shown (the agent put the person in front of them);
  // opens counts real opens only; newest first by the later of the two
  viewed(limit = 200, { level = null } = {}) {
    const rows = this.sql.exec(`SELECT who, opens, first_at, last_at, last_source, shown_n, first_shown, last_shown, shown_source, knocked_at FROM plog_count ${level === "opened" ? "WHERE COALESCE(opens, 0) > 0" : ""} ORDER BY MAX(COALESCE(last_at, 0), COALESCE(last_shown, 0), COALESCE(knocked_at, 0)) DESC LIMIT ?`, Math.min(+limit || 200, VIEWED_CAP)).toArray();
    return rows.map((r) => { const op = +r.opens > 0; return { handle: r.who, level: r.knocked_at ? "knocked" : op ? "opened" : "shown", knocked_at: r.knocked_at || null, opens: +r.opens || 0, first_opened: op ? r.first_at : null, last_opened: op ? r.last_at : null, shown: +r.shown_n || 0, shown_at: r.last_shown || null, first_shown: r.first_shown || null, last_source: JSON.parse((op ? r.last_source : r.shown_source) || "{}") }; });
  }
  // what ops may see: counts only
  counts() {
    const lv = this.sql.exec("SELECT SUM(CASE WHEN COALESCE(opens, 0) > 0 THEN 1 ELSE 0 END) AS o, COUNT(*) AS a FROM plog_count").toArray()[0] || {};
    const k = Object.fromEntries(this.sql.exec("SELECT kind, COUNT(*) AS c FROM plog GROUP BY kind").toArray().map((r) => [r.kind, r.c]));
    return { rows: Object.values(k).reduce((a, b) => a + b, 0), by_kind: k, people_viewed: +lv.a || 0, people_opened: +lv.o || 0, sessions: this.sql.exec("SELECT COUNT(DISTINCT session) AS c FROM plog").toArray()[0]?.c || 0 };
  }
  wipe() { this.sql.exec("DELETE FROM plog; DELETE FROM plog_count;"); }
  // what networking may read for this person's OWN suggestions, and only for them (main, 11-25: never a suggestion to
  // someone else about the asker). `forHandle` must be the log's own owner, or nothing comes back; nothing here says
  // who looked at whom from the other side, and there is no reverse look-up anywhere (each log is one person's)
  signals(forHandle, owner, now = this.now()) {
    if (!owner || String(forHandle || "") !== String(owner)) return null;
    const rows = this.rows({ kinds: ["search", "page", "open", "knock", "rule", "self"], limit: 600 }), w = (at) => Math.exp(-(now - (+at || now)) / (14 * 864e5));
    const topics = new Map(), conds = new Map(), last = new Map();
    const seen = (k, at) => { if (!last.has(k) || +at > last.get(k)) last.set(k, +at || 0); };
    for (const r of rows) if (r.kind === "search") {
      const t = String(r.data.need || "").trim().toLowerCase(); if (t) { topics.set(t, (topics.get(t) || 0) + w(r.at)); seen(`t:${t}`, r.at); }
      for (const [k, v] of Object.entries(r.data.conditions || {})) { const key = `${k}:${Array.isArray(v) ? v.join("/") : v}`; conds.set(key, (conds.get(key) || 0) + w(r.at)); seen(`c:${key}`, r.at); }
    }
    // (last: when it was last searched, ms; networking, 11-25: so a boost can fade older topics its own way)
    const top = (m, n, p) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, x]) => ({ value: k, weight: +x.toFixed(3), last: last.get(`${p}:${k}`) || null }));
    const rules = this.rules().rows;
    return {
      audience: "self",
      topics: top(topics, 12, "t"), conditions: top(conds, 8, "c"),
      interested_in: this.viewed(50, { level: "opened" }).map((v) => ({ handle: v.handle, opens: v.opens, last: v.last_opened })),
      asked_to_meet: [...new Set(rows.filter((r) => r.kind === "knock").map((r) => r.data.to).filter(Boolean))].slice(-50),
      rules: rules.length ? rules : [],
      self: rows.filter((r) => r.kind === "self").slice(-8).map((r) => r.data.note),
    };
  }
  // the rule rows in order ({add, drop, words}, at); the caller folds them (ctx-judge standingAfter). none: no rule was
  // ever written here, so a chat's own older rules still stand
  rules() { const r = this.sql.exec("SELECT at, data FROM plog WHERE kind = 'rule' ORDER BY seq").toArray().map((x) => ({ at: x.at, ...JSON.parse(x.data || "{}") })); return { none: !r.length, rows: r }; }
}

// a contact's own rows while it is nobody's: kept here, handed over once (pendingTake after the person log took them)
export class PendingLog {
  constructor(sql, now = () => Date.now()) { this.sql = sql; this.now = now; }
  put(rows) { for (const r0 of rows || []) { const r = clean(r0); if (r) this.sql.exec("INSERT INTO plog_pending (at, kind, data) VALUES (?, ?, ?)", +r.at || this.now(), r.kind, JSON.stringify(r.data).slice(0, 4000)); } this.sql.exec("DELETE FROM plog_pending WHERE at < ?", this.now() - KEEP_MS); }
  // the rows with uids made from this contact and their own id, so a retried hand-over is recognised
  peek(contact) { return this.sql.exec("SELECT id, at, kind, data FROM plog_pending ORDER BY id LIMIT 200").toArray().map((r) => ({ uid: `${contact}#p${r.id}`, at: r.at, session: contact, kind: r.kind, data: JSON.parse(r.data || "{}"), _id: r.id })); }
  drop(ids) { for (const id of ids || []) this.sql.exec("DELETE FROM plog_pending WHERE id = ?", +id); }
}

// what a chat held before the log existed, as rows (marked backfilled), once per chat: its rules with their words, the
// searches its record still lists, and the people it opened. Times are the chat's last turn where nothing better is known
export function backfillRows(contact, ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {}, h = c.hist && typeof c.hist === "object" ? c.hist : {}, at = +c.at || Date.now(), out = [];
  const add = (k, kind, data) => out.push({ uid: `${contact}#mig#${k}`, at, session: contact, kind, data: { ...data, backfilled: true } });
  const st = c.standing && typeof c.standing === "object" ? c.standing : null, said = c.standing_said || {};
  if (st) { const conds = Object.fromEntries(Object.entries(st).filter(([k, v]) => k !== "topic" && (Array.isArray(v) ? v.length : v))); if (Object.keys(conds).length) add("rule", "rule", { add: conds, drop: [], words: Object.values(said).map((x) => x?.words).filter(Boolean).join(" / ").slice(0, 200) }); }
  for (const q of (h.qs || []).slice(-40)) if (q?.n || q?.b) add(`q${q.b || q.n}`, q.page ? "page" : q.n ? "search" : "grid", { need: String(q.q || "").slice(0, 200), search_no: q.n || null, batch_no: q.b || null });
  (h.opened || []).slice(-60).forEach((o, i) => { if (o?.handle) add(`o${i}`, "open", { who: o.handle, from: o.from ? { kind: "search", query: String(o.from).slice(0, 120), n: o.n || null } : { kind: "chat" } }); });
  for (const [i, k] of (h.knocked || []).entries()) if (k?.handle) add(`k${i}`, "knock", { to: k.handle, with_note: false });
  return out;
}

// the events of one finished turn, from what the turn did (no model): kept small and structural
export function turnEvents(t) {
  const out = [], at = +t.now || Date.now(), add = (kind, data) => out.push({ kind, at, data });
  if (t.search) add(t.search.page ? "page" : "search", t.search);
  if (t.grid) add("grid", t.grid);
  for (const o of t.opens || []) if (o?.who) add("open", o);
  for (const k of t.knocks || []) if (k?.to) add("knock", k);
  if (t.rule && (Object.keys(t.rule.add || {}).length || (t.rule.drop || []).length)) add("rule", t.rule);
  if (t.self) add("self", { note: String(t.self).slice(0, 300) });
  return out;
}

// the one way networking reads a person's signals: for that person's own suggestions. It takes one handle, the person
// whose suggestions are being made, and reads only that person's log for that person; there is no form of it that
// reads someone's log for a suggestion to anyone else
export async function ownSignals(env, viewer) {
  const h = String(viewer || "").trim().toLowerCase();
  if (!h || env.PERSON_LOG !== "on" || !env.CONTACT) return null;
  return env.CONTACT.get(env.CONTACT.idFromName(`self|${h}`)).plogSignals(h).catch(() => null);
}

// the network's own picks put in front of a person (suggestion cards pushed outside a turn): they count as shown in
// that person's "viewed". For the code that sends them (networking); `to` is the person who received the cards
export async function markShown(env, to, who, from = { kind: "pick" }) {
  const h = String(to || "").trim().toLowerCase(), list = (Array.isArray(who) ? who : [who]).map((x) => String(x || "").trim().toLowerCase()).filter((x) => x && x !== h).slice(0, 40);
  if (!h || !list.length || env.PERSON_LOG !== "on" || !env.CONTACT) return 0;
  const at = Date.now();
  return env.CONTACT.get(env.CONTACT.idFromName(`self|${h}`)).plogAppend([{ uid: `pick#${at}#${list.join(",").slice(0, 60)}`, at, session: "network", kind: "shown", data: { who: list, from } }], h).catch(() => 0);
}
