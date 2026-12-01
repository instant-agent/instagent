// resend-archive (11-30): our own copy of Resend's data about our mail, kept past Resend's retention.
// Tables in archive.sql (email = 发送表, email_event = 状态表, behavior = 用户行为, sync_state).
// Filled three ways: the webhook (every event as it arrives), the Resend API (GET /emails every 10 minutes,
// fills what the webhook missed; needs RESEND_READ_KEY, a full-access key), and neurip-mail's own tracking
// (neu.rip link opens / chat / confirm, unsubscribes). Mail bodies are never stored: they carry sign-in links.

const iso = (ms = Date.now()) => new Date(ms).toISOString();
const STATUS = { sent: "sent", delivered: "delivered", delivery_delayed: "delayed", bounced: "bounced", complained: "complained", failed: "failed", suppressed: "suppressed" };
const FINAL = ["bounced", "complained", "failed", "suppressed"];
// Resend's API gives "2026-11-23 09:53:47.648000+00", webhooks give ISO: store ISO
const isoOf = (v) => { if (!v) return null; const t = Date.parse(String(v).replace(" ", "T").replace(/\.(\d{3})\d*/, ".$1").replace(/\+00$/, "Z")); return Number.isFinite(t) ? iso(t) : String(v); };
const lower = (v) => (typeof v === "string" ? v.toLowerCase() : null);
const firstTo = (to) => lower(Array.isArray(to) ? to[0] : to);
const tagsObj = (t) => (Array.isArray(t) ? Object.fromEntries(t.filter((x) => x && x.name).map((x) => [x.name, x.value])) : t && typeof t === "object" ? t : null);

// what neurip-mail knows about a Resend id (null for mail sent from elsewhere on the team)
async function ours(env, rid) {
  return env.DB.prepare("SELECT id, batch, invitee_id, variant, test FROM send WHERE resend_id=?").bind(rid).first();
}

// make sure the email row exists; fill what we know from the event / API object and from our send table
async function upsertEmail(env, rid, d, synced = false) {
  const s = await ours(env, rid);
  const to = Array.isArray(d.to) ? d.to : d.to ? [d.to] : [];
  const tags = tagsObj(d.tags);
  await env.ARC.prepare(`INSERT INTO email (resend_id, from_addr, to_addr, to_all, cc, bcc, reply_to, subject, created_at, tags, source, send_id, batch, invitee_id, variant, test, status, first_seen, api_synced_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'sent',?,?)
    ON CONFLICT(resend_id) DO UPDATE SET
      from_addr=COALESCE(email.from_addr, excluded.from_addr), to_addr=COALESCE(email.to_addr, excluded.to_addr), to_all=COALESCE(email.to_all, excluded.to_all),
      cc=COALESCE(email.cc, excluded.cc), bcc=COALESCE(email.bcc, excluded.bcc), reply_to=COALESCE(email.reply_to, excluded.reply_to),
      subject=COALESCE(email.subject, excluded.subject), created_at=COALESCE(email.created_at, excluded.created_at), tags=COALESCE(email.tags, excluded.tags),
      source=excluded.source, send_id=COALESCE(excluded.send_id, email.send_id), batch=COALESCE(excluded.batch, email.batch),
      invitee_id=COALESCE(excluded.invitee_id, email.invitee_id), variant=COALESCE(excluded.variant, email.variant), test=COALESCE(excluded.test, email.test),
      api_synced_at=COALESCE(excluded.api_synced_at, email.api_synced_at)`)
    .bind(rid, d.from || null, firstTo(to), to.length > 1 ? JSON.stringify(to) : null, d.cc?.length ? JSON.stringify(d.cc) : null, d.bcc?.length ? JSON.stringify(d.bcc) : null,
      d.reply_to?.length ? JSON.stringify(d.reply_to) : null, d.subject || null, isoOf(d.created_at), tags ? JSON.stringify(tags) : null,
      s ? "neurip-mail" : "other", s?.id || null, s?.batch || tags?.batch || null, s?.invitee_id || tags?.who || null, s?.variant || tags?.variant || null,
      s ? s.test : tags?.kind === "test" ? 1 : null, iso(), synced ? iso() : null).run();
  return s;
}

// one status event onto the email row: first times, counts, and a status that a later "delivered" never undoes
async function applyEvent(env, rid, type, ts, d) {
  const st = STATUS[type];
  const sets = ["last_event=?", "last_event_at=?"], vals = [type, ts];
  // status only moves forward: sent < delayed < delivered < bounced/complained/failed/suppressed (a complaint still wins over a bounce)
  if (st) { sets.push(`status=CASE WHEN status IN (${FINAL.map(() => "?").join(",")}) AND ? <> 'complained' THEN status
      WHEN ?='sent' AND status IS NOT NULL THEN status WHEN ?='delayed' AND status='delivered' THEN status ELSE ? END`); vals.push(...FINAL, st, st, st, st); }
  if (type === "delivered") { sets.push("delivered_at=COALESCE(delivered_at,?)"); vals.push(ts); }
  if (type === "opened") { sets.push("opened_at=COALESCE(opened_at,?)", "open_count=open_count+1"); vals.push(ts); }
  if (type === "clicked") { sets.push("clicked_at=COALESCE(clicked_at,?)", "click_count=click_count+1"); vals.push(ts); }
  if (type === "bounced") { sets.push("bounced_at=COALESCE(bounced_at,?)", "bounce_type=?"); vals.push(ts, [d?.bounce?.type, d?.bounce?.subType].filter(Boolean).join("/") || null); }
  if (type === "complained") { sets.push("complained_at=COALESCE(complained_at,?)"); vals.push(ts); }
  if (type === "failed" || type === "suppressed") { sets.push("failed_at=COALESCE(failed_at,?)"); vals.push(ts); }
  await env.ARC.prepare(`UPDATE email SET ${sets.join(",")} WHERE resend_id=?`).bind(...vals, rid).run();
}

async function addEvent(env, { rid, email, type, ts, source, svix = null, payload = null }) {
  const r = await env.ARC.prepare("INSERT OR IGNORE INTO email_event (resend_id, email, type, ts, source, svix_id, payload, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(rid, email, type, ts, source, svix, payload ? JSON.stringify(payload).slice(0, 4000) : null, iso()).run();
  return !!r.meta.changes;
}

export async function addBehavior(env, { rid, kind, email = null, invitee_id = null, at, last = null, n = 1, detail = null, source, add = false }) {
  if (!env.ARC || !rid) return;
  // add = one more occurrence (webhook opens); otherwise the caller gives the running total (sync from neu.rip)
  await env.ARC.prepare(`INSERT INTO behavior (resend_id, kind, email, invitee_id, first_at, last_at, n, detail, source, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(resend_id, kind) DO UPDATE SET first_at=MIN(behavior.first_at, excluded.first_at), last_at=COALESCE(excluded.last_at, behavior.last_at),
      n=${add ? "behavior.n+1" : "MAX(behavior.n, excluded.n)"}, detail=COALESCE(excluded.detail, behavior.detail), updated_at=excluded.updated_at`)
    .bind(rid, kind, email, invitee_id, at, last || at, n, detail, source, iso()).run();
}

// ---- 1. webhook: every event, the moment it arrives (called after the signature check) ----
export async function archiveWebhook(env, svix, ev) {
  if (!env.ARC) return;
  const d = ev.data || {}, type = String(ev.type || "").replace(/^email\./, ""), rid = d.email_id;
  if (!rid || !type) return;
  const ts = ev.created_at || iso();
  const payload = { ...d }; delete payload.html; delete payload.text; delete payload.headers;
  if (type === "received") { // a reply or a mail to unsubscribe@: its own Resend id, kept as an event only
    await addEvent(env, { rid, email: lower(String(d.from || "").match(/[^<\s]+@[^>\s]+/)?.[0]), type, ts, source: "webhook", svix, payload });
    return;
  }
  const s = await upsertEmail(env, rid, d);
  if (!(await addEvent(env, { rid, email: firstTo(d.to), type, ts, source: "webhook", svix, payload }))) return; // a retry
  await applyEvent(env, rid, type, ts, d);
  if (type === "opened") await addBehavior(env, { rid, kind: "mail_open", email: firstTo(d.to), invitee_id: s?.invitee_id || null, at: ts, source: "resend", add: true });
  if (type === "clicked") await addBehavior(env, { rid, kind: "mail_click", email: firstTo(d.to), invitee_id: s?.invitee_id || null, at: ts, detail: d.click?.link || null, source: "resend", add: true });
}

// ---- 2. Resend API: page GET /emails newest first, back to `days`, fill anything the webhook missed ----
export async function archiveApi(env, { days = 7, maxPages = 20 } = {}) {
  if (!env.ARC) return { error: "ARC not bound" };
  if (!env.RESEND_READ_KEY) return { error: "RESEND_READ_KEY not set (needs a full-access Resend key)" };
  const stop = Date.now() - days * 86400e3;
  let after = null, pages = 0, seen = 0, added = 0, changed = 0;
  while (pages < maxPages) {
    const r = await fetch("https://api.resend.com/emails?limit=100" + (after ? "&after=" + after : ""), { headers: { Authorization: "Bearer " + env.RESEND_READ_KEY, "user-agent": "neurip-mail/1" } });
    if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 1500)); continue; }
    if (!r.ok) return { error: "resend list " + r.status + " " + (await r.text()).slice(0, 200), pages, seen, added, changed };
    const body = await r.json(), list = body.data || [];
    pages++;
    for (const e of list) {
      seen++;
      const before = await env.ARC.prepare("SELECT last_event FROM email WHERE resend_id=?").bind(e.id).first();
      await upsertEmail(env, e.id, e, true);
      if (!before) added++;
      // the API gives only the latest state; record it as an event when it is new to us
      if (e.last_event && (!before || before.last_event !== e.last_event)) {
        const known = await env.ARC.prepare("SELECT 1 FROM email_event WHERE resend_id=? AND type=?").bind(e.id, e.last_event).first();
        if (!known) {
          const ts = iso();
          await addEvent(env, { rid: e.id, email: firstTo(e.to), type: e.last_event, ts, source: "api", payload: { last_event: e.last_event } });
          await applyEvent(env, e.id, e.last_event, ts, {});
          changed++;
        }
      }
    }
    const last = list[list.length - 1];
    if (!body.has_more || !last || Date.parse(last.created_at) < stop) break;
    after = last.id;
    await new Promise((ok) => setTimeout(ok, 600)); // stay well under the team's rate limit
  }
  await setState(env, "api_synced", JSON.stringify({ at: iso(), pages, seen, added, changed }));
  return { ok: true, pages, seen, added, changed };
}

// ---- 3. our own tracking onto the archive: neu.rip link opens / chat / confirm (after syncOpens) ----
export async function archiveBehavior(env, days = 45) {
  if (!env.ARC) return { error: "ARC not bound" };
  const since = Date.now() - days * 86400e3;
  const rows = (await env.DB.prepare(`SELECT resend_id, email, invitee_id, link_open_at, link_opens, link_scans, link_kind, chat_at, confirm_at FROM send
    WHERE resend_id IS NOT NULL AND sent_at>? AND (link_open_at IS NOT NULL OR link_scans>0 OR chat_at IS NOT NULL OR confirm_at IS NOT NULL)`).bind(since).all()).results;
  let n = 0;
  for (const r of rows) {
    const b = { rid: r.resend_id, email: r.email, invitee_id: r.invitee_id, source: "neu.rip" };
    if (r.link_open_at) { await addBehavior(env, { ...b, kind: "link_open", at: iso(r.link_open_at), n: r.link_opens || 1, detail: r.link_kind }); n++; }
    if (r.link_scans > 0) { await addBehavior(env, { ...b, kind: "link_scan", at: iso(r.link_open_at || Date.now()), n: r.link_scans }); n++; }
    if (r.chat_at) { await addBehavior(env, { ...b, kind: "chat", at: iso(r.chat_at) }); n++; }
    if (r.confirm_at) { await addBehavior(env, { ...b, kind: "confirm", at: iso(r.confirm_at) }); n++; }
  }
  await setState(env, "behavior_synced", JSON.stringify({ at: iso(), sends: rows.length, rows: n }));
  return { ok: true, sends: rows.length, rows: n };
}

// ---- once: what neurip-mail already holds (send + event) into the archive ----
export async function archiveMigrate(env) {
  if (!env.ARC) return { error: "ARC not bound" };
  const sends = (await env.DB.prepare("SELECT * FROM send WHERE resend_id IS NOT NULL").all()).results;
  for (const s of sends) {
    await upsertEmail(env, s.resend_id, { to: [s.email], subject: s.subject, created_at: iso(s.sent_at), from: "Peng <yipeng@neu.rip>" });
    await addEvent(env, { rid: s.resend_id, email: s.email, type: "sent", ts: iso(s.sent_at), source: "migrated" });
    await applyEvent(env, s.resend_id, "sent", iso(s.sent_at), {});
    if (s.mail_open_at) await addBehavior(env, { rid: s.resend_id, kind: "mail_open", email: s.email, invitee_id: s.invitee_id, at: iso(s.mail_open_at), n: s.mail_opens || 1, source: "resend" });
  }
  const evs = (await env.DB.prepare("SELECT e.*, s.email FROM event e LEFT JOIN send s ON s.id=e.send_id WHERE e.resend_id IS NOT NULL ORDER BY e.at").all()).results;
  let n = 0;
  for (const e of evs) {
    const type = String(e.type).replace(/^email\./, ""), ts = iso(e.at);
    let detail = null; try { detail = JSON.parse(e.detail || "null"); } catch {}
    if (type === "received") { await addEvent(env, { rid: e.resend_id, email: detail?.from || null, type, ts, source: "migrated", svix: e.id, payload: detail }); continue; }
    if (await addEvent(env, { rid: e.resend_id, email: e.email, type, ts, source: "migrated", svix: e.id, payload: detail })) {
      await upsertEmail(env, e.resend_id, { to: e.email ? [e.email] : detail?.to });
      await applyEvent(env, e.resend_id, type, ts, detail || {}); n++;
    }
  }
  return { ok: true, sends: sends.length, events: n };
}

async function setState(env, k, v) {
  await env.ARC.prepare("INSERT INTO sync_state (k,v,updated_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at").bind(k, v, iso()).run();
}

// a look at the archive for /ops and GET /admin/archive
export async function archiveStats(env) {
  if (!env.ARC) return { error: "ARC not bound" };
  const one = (q) => env.ARC.prepare(q).first();
  return {
    emails: await one("SELECT COUNT(*) n, SUM(source='neurip-mail') ours, MIN(created_at) first, MAX(created_at) last FROM email"),
    status: (await env.ARC.prepare("SELECT status, COUNT(*) n FROM email GROUP BY status").all()).results,
    events: (await env.ARC.prepare("SELECT source, type, COUNT(*) n FROM email_event GROUP BY source, type ORDER BY source, n DESC").all()).results,
    behavior: (await env.ARC.prepare("SELECT kind, COUNT(*) people, SUM(n) times FROM behavior GROUP BY kind").all()).results,
    sync: (await env.ARC.prepare("SELECT k, v, updated_at FROM sync_state").all()).results,
  };
}
