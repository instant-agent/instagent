import { withService, observeEnv, logSpan as boundarySpan, createLogger } from "../relink-relay/live/observability.js";
const projectLog = createLogger("instagent-connect", "instagent-connect/vault.js");
import { DurableObject } from "cloudflare:workers";
import { MeetingStore } from "./meeting-store.js";
import { parseIcs, writeIcs, wallToUtc, utcToWall, MIN, HOUR, DAY } from "./ics.js";
import { merge, inferPlaces, freeSlots, describe, cityTz, DEFAULT_RULES } from "./agenda.js";
import { agendaCard } from "./card.js";
import * as luma from "./luma.js";
import * as cp from "./composio.js";
import { receipts } from "./receipts.js";
import { mailboxAddress } from "./mail.js";
import { approvalReceipt, finishApproval, pendingApprovalExpiry, stageAction, takeAction } from "./action-approval.js";
import { seal, open, pseudonym, token } from "./crypto.js";
import { origin, CODE_TTL } from "./access.js";
import { tellNews } from "./relay-notifications.js";

const REFRESH = 30 * MIN;           // each source, while the person is around
const IDLE = 14 * DAY;              // no refresh for someone we have not heard from in two weeks
const FAILS_EXPIRE = 48;            // a day of failed refreshes → expired, ask to reconnect once
const WINDOW = { back: DAY, ahead: 28 * DAY };
const RUNS_A_DAY = 200;               // a person's runs of services' own tools in a day
const MAIL_DOMAIN = "instagent.network";
const MAILS_A_DAY = 100;              // forwarded mails one person's address takes in a day
const MAIL_TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const SENDS_A_DAY = 10;               // mails sent for one person in a day (11-23: sent on their word, no review step)
const RESEND = 3 * DAY;               // the same address again only when they insist (force)                // meet_times + holds one person may ask about others in a day (spec 4.3b)

async function saveReceipts(storage, incoming) {
  const current = (await storage.get("receipts")) || {};
  for (const [slug, receipt] of Object.entries(incoming)) {
    if (!current[slug] || current[slug].at <= receipt.at) current[slug] = receipt;
  }
  await storage.put("receipts", current);
}

async function countDaily(storage, kind, max) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `tick:${kind}`;
  const saved = await storage.get(key);
  const count = saved?.day === day ? saved.n : 0;
  if (count >= max) return false;
  await storage.put(key, { day, n: count + 1 });
  return true;
}

export class Vault extends DurableObject {
  #meetings;
  constructor(ctx, env) {
    super(ctx, observeEnv(env));
    this.env = observeEnv(env);
    this.s = ctx.storage;
    this.#meetings = new MeetingStore(ctx.storage);
  }

  async meta(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.meta", {}, async () => {
    const m = (await this.s.get("meta")) || { owner, created: Date.now() };
    if (owner && m.owner !== owner) m.owner = owner;
    m.seen = Date.now();
    await this.s.put("meta", m);
    return m;

    }, remoteLogContext, "instagent-connect"));
  }
  async audit(row, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.audit", {}, async () => {
    const a = (await this.s.get("audit")) || [];
    a.push({ at: Date.now(), ...row });
    await this.s.put("audit", a.filter((x) => x.at > Date.now() - 30 * DAY).slice(-300));

    }, remoteLogContext, "instagent-connect"));
  }
  async conns(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.conns", {}, async () => { return Object.fromEntries([...(await this.s.list({ prefix: "conn:" }))].map(([k, v]) => [k.slice(5), v]));
    }, remoteLogContext, "instagent-connect"));
  }

  async arm(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.arm", {}, async () => {
    const conns = Object.values(await this.conns()).filter((c) => c.status === "ok");
    const m = (await this.s.get("meta")) || {};
    const now = Date.now();
    const refreshAt = conns.length && now - (m.seen || 0) <= IDLE ? now + REFRESH : Infinity;
    const expires = await pendingApprovalExpiry(this.s, now);
    const next = Math.min(refreshAt, expires || Infinity);
    if (!Number.isFinite(next)) { await this.s.deleteAlarm(); return; }
    const cur = await this.s.getAlarm();
    if (!cur || cur > next) await this.s.setAlarm(next);

    }, remoteLogContext, "instagent-connect"));
  }

  async #stageApproval(action) {
    const approval = await stageAction(this.s, action);
    await this.arm();
    return approval;
  }
  async alarm(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.alarm", {}, async () => {
    const code = await this.s.get("code");
    if (code) { if (code.x < Date.now()) await this.s.deleteAll(); return; } // a connect link's own object: gone after it lapses
    await this.refresh({}).catch((e) => projectLog.error("vault refresh", 71, String(e && e.message || e).slice(0, 200)));
    await this.arm();

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- connecting ----

  async codePut(c, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.codePut", {}, async () => { await this.s.put("code", c); await this.s.setAlarm(c.x + HOUR); return true;
    }, remoteLogContext, "instagent-connect"));
  }
  async codeGet(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.codeGet", {}, async () => { return (await this.s.get("code")) || null;
    }, remoteLogContext, "instagent-connect"));
  }
  async markUsed(n, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.markUsed", {}, async () => { if (await this.s.get(`used:${n}`)) return false; await this.s.put(`used:${n}`, Date.now()); return true;
    }, remoteLogContext, "instagent-connect"));
  }

  async saveConn(owner, provider, kind, secret, extra = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.saveConn", {}, async () => {
    await this.meta(owner);
    const prev = (await this.s.get(`conn:${provider}`)) || {};
    await this.s.put(`conn:${provider}`, { provider, kind, status: "ok", created: prev.created || Date.now(), last_ok: null, last_err: null, fails: 0, told: false, box: await seal(this.env, owner, secret), ...extra });
    await this.audit({ by: "owner", action: "connect", provider });
    await this.refresh({ only: provider }).catch(() => {});
    await this.arm();

    }, remoteLogContext, "instagent-connect"));
  }

  async lumaStart(owner, n, state, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.lumaStart", {}, async () => {
    const { url, verifier } = await luma.authorizeUrl(origin(this.env), state);
    await this.s.put(`pkce:${n}`, { verifier, at: Date.now() });
    return url;

    }, remoteLogContext, "instagent-connect"));
  }
  async lumaFinish(owner, n, code, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.lumaFinish", {}, async () => {
    const p = await this.s.get(`pkce:${n}`);
    if (!p || Date.now() - p.at > CODE_TTL) throw new Error("expired");
    await this.s.delete(`pkce:${n}`);
    const t = await luma.exchange(origin(this.env), code, p.verifier);
    const mcp = new luma.Mcp(t.access);
    // the real error when the tools list fails (it was swallowed: an "Illegal invocation" left every Luma link reading nothing)
    let tools = [];
    try { tools = await mcp.tools(); }
    catch (e) { projectLog.log("luma tools error", 121, JSON.stringify({ msg: String(e && e.message || e), code: e && e.code, tok: { len: (t.access || "").length, hasRefresh: !!t.refresh, exp: t.expires } })); }
    const pick = { mine: luma.pickTool(tools, "mine"), hosting: luma.pickTool(tools, "hosting"), profile: luma.pickTool(tools, "profile"), discover: luma.pickTool(tools, "discover") };
    projectLog.log("luma tools", 121, JSON.stringify({ n: tools.length, names: tools.map((x) => x.name).slice(0, 60), pick }));
    await this.saveConn(owner, "luma", "luma", t, { tools: pick });

    }, remoteLogContext, "instagent-connect"));
  }

  async composioStart(owner, provider, n, lang = "zh", back = "", remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.composioStart", {}, async () => {
    const uid = await pseudonym(this.env, owner);
    const { url, account } = await cp.link(this.env, uid, provider, `${origin(this.env)}/oauth/composio/callback?n=${encodeURIComponent(n)}&o=${encodeURIComponent(await seal(this.env, "code", { o: owner, p: provider, l: lang, x: Date.now() + CODE_TTL, ...back ? { b: back } : {} }))}`);
    await this.s.put(`cp:${n}`, { provider, account, at: Date.now() });
    return url;

    }, remoteLogContext, "instagent-connect"));
  }
  async composioFinish(owner, n, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.composioFinish", {}, async () => {
    const p = await this.s.get(`cp:${n}`);
    if (!p || Date.now() - p.at > CODE_TTL) throw new Error("expired");
    const uid = await pseudonym(this.env, owner);
    // the callback's query is not proof: the account must be the one this attempt created, for this owner, and active
    let a = null;
    for (let i = 0; i < 5; i++) { a = await cp.account(this.env, p.account); if (a.status === "ACTIVE" || /FAILED|EXPIRED|REVOKED/.test(a.status)) break; await new Promise((r) => setTimeout(r, 1500)); }
    if (!a || a.status !== "ACTIVE") throw new Error(`not active: ${a && a.status}`);
    if (a.userId && a.userId !== uid) throw new Error("owner mismatch");
    await this.s.delete(`cp:${n}`);
    await this.saveConn(owner, p.provider, "composio", { account: p.account, uid });

    }, remoteLogContext, "instagent-connect"));
  }

  async icsSave(owner, url, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.icsSave", {}, async () => {
    const u = String(url || "").trim().replace(/^webcal:\/\//i, "https://");
    const local = this.env.DEV_KEY && /^http:\/\/127\.0\.0\.1:\d+\//.test(u); // local runs read a sample file
    if (!/^https:\/\/[^\s]+$/i.test(u) && !local) throw new Error("not a link");
    const text = await fetchIcs(u);
    const { events } = parseIcs(text, { from: Date.now() - WINDOW.back, to: Date.now() + WINDOW.ahead });
    const isLuma = /api\.lu\.ma|luma\.com|lu\.ma/i.test(new URL(u).host);
    const provider = isLuma ? "luma_ics" : "ics";
    await this.saveConn(owner, provider, "ics", { url: u }, { label: new URL(u).host });
    return { events: events.length };

    }, remoteLogContext, "instagent-connect"));
  }

  async disconnect(owner, provider, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.disconnect", {}, async () => {
    const c = await this.s.get(`conn:${provider}`);
    if (!c) return { ok: true, had: false };
    try {
      const sec = await open(this.env, owner, c.box);
      if (c.kind === "luma") await luma.revoke(origin(this.env), sec.refresh || sec.access);
      if (c.kind === "composio") await cp.remove(this.env, sec.account);
    } catch {}
    await this.s.delete(`conn:${provider}`);
    await this.s.delete(`data:${provider}`);
    await this.s.delete(`nmail:${provider}`);
    await this.audit({ by: "owner", action: "disconnect", provider });
    await this.arm();
    return { ok: true, had: true };

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- reading sources ----

  async refresh({ only, force } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.refresh", {}, async () => {
    const m = (await this.s.get("meta")) || {};
    const owner = m.owner;
    const conns = await this.conns();
    const from = Date.now() - WINDOW.back, to = Date.now() + WINDOW.ahead;
    const done = {}, news = { mails: [], first: false };
    for (const [prov, c] of Object.entries(conns)) {
      if (only && prov !== only) continue;
      if (c.status !== "ok") continue;
      const data = (await this.s.get(`data:${prov}`)) || {};
      if (!force && !only && data.updated && Date.now() - data.updated < REFRESH - 2 * MIN) continue;
      try {
        const sec = await open(this.env, owner, c.box);
        let next;
        if (c.kind === "ics") { const pr = parseIcs(await fetchIcs(sec.url), { from, to }); next = { events: pr.events, tz: pr.tz }; }
        else if (c.kind === "luma") next = await this.readLuma(owner, c, sec);
        else if (prov === "google") { const ev = await cp.googleEvents(this.env, sec.uid, sec.account, { from, to }); next = { events: ev, tz: ev.tz }; }
        else if (prov === "outlook") next = { events: await cp.outlookEvents(this.env, sec.uid, sec.account, { from, to }), mails: await cp.outlookLuma(this.env, sec.uid, sec.account).catch(() => null), nmail: await cp.outlookNeurips(this.env, sec.uid, sec.account).catch(() => null) };
        else if (c.kind === "composio" && prov !== "google" && prov !== "outlook" && prov !== "gmail") next = { events: [] }; // reached through its own tools only
        else if (prov === "gmail") next = { events: [], mails: await cp.gmailLuma(this.env, sec.uid, sec.account), nmail: await cp.gmailNeurips(this.env, sec.uid, sec.account, { known: Object.fromEntries(((await this.s.get("nmail:gmail")) || []).map((x) => [x.id, x])) }).catch(() => null) };
        if (next.mails) { await this.foldReceipts(next.mails); delete next.mails; }
        // NeurIPS mail is kept apart from the agenda data (headers + preview only); what was not there before is news
        if ("nmail" in next) {
          if (next.nmail) {
            const seen = new Set((await this.s.get("nmail:seen")) || []), first = !seen.size;
            const fresh = next.nmail.filter((m) => !seen.has(m.id));
            if (fresh.length) { news.mails.push(...fresh); news.first = news.first || first; await this.s.put("nmail:seen", [...seen, ...fresh.map((m) => m.id)].slice(-800)); }
            await this.s.put(`nmail:${prov}`, next.nmail);
          }
          delete next.nmail;
        }
        // the zone their own calendar is set to: where they usually are, until a place they said says otherwise
        if (next.tz && next.tz !== "UTC") { const mt = (await this.s.get("meta")) || {}; if (!mt.tz) await this.s.put("meta", { ...mt, tz: next.tz }); }
        delete next.tz;
        await this.s.put(`data:${prov}`, { ...next, updated: Date.now() });
        await this.s.put(`conn:${prov}`, { ...(await this.s.get(`conn:${prov}`)), last_ok: Date.now(), last_err: null, fails: 0 });
        await this.audit({ by: "refresh", action: "read", provider: prov, ok: true, n: (next.events || []).length });
        done[prov] = "ok";
      } catch (e) {
        const msg = String(e && e.message || e).slice(0, 160);
        const dead = e && (e.code === 401 || e.code === 403) || /EXPIRED|REVOKED|invalid_grant|unauthorized/i.test(msg);
        const cur = await this.s.get(`conn:${prov}`);
        const fails = (cur.fails || 0) + 1;
        await this.s.put(`conn:${prov}`, { ...cur, last_err: msg, fails, status: dead || fails >= FAILS_EXPIRE ? "expired" : "ok" });
        await this.audit({ by: "refresh", action: "read", provider: prov, ok: false, err: msg });
        done[prov] = dead ? "expired" : "failed";
      }
    }
    if (Object.entries(done).some(([p, v]) => v === "ok" && p !== "gmail")) news.free = await this.watchFree().catch((e) => (projectLog.error("watch free", 237, String(e && e.message || e).slice(0, 160)), null));
    // polled, not waited for (11-23, the user: "真实环境下，应该是轮询和主动去读更好。而不是被动等用户指令"): what is new goes to their
    // relay, whose model tells them if it matters
    if (news.mails.length || news.free) await tellNews(this.env, owner, m.relay, { ...news, tz: (await this.s.get("settings") || {}).tz || m.tz || "UTC" });
    return done;

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- their free time, as it changes (11-23, the user: "agent和calender的mcp接通后，应该也要能够掌握用户的可用时间更新变化") ----
  // after each calendar read, the busy times of the next two weeks are compared with the last read: what became busy, what
  // became free, and which booked or held meetings now clash. Kept (last 3 days) until the agent has read them; the relay
  // puts the unread ones in its STATE line, and my_free gives them with the free slots
  async watchFree(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.watchFree", {}, async () => {
    const now = Date.now(), to = now + 14 * DAY;
    const s = await this.snapshot({ from: now, to });
    const tz = s.tz;
    const key = (b) => `${b[0]}-${b[1]}`;
    const cur = s.busy.filter((b) => b[1] > now && b[0] < to).map((b) => [b[0], b[1]]);
    const prev = await this.s.get("busyfp");
    await this.s.put("busyfp", { at: now, busy: cur });
    if (!prev) return null;
    const was = new Set(prev.busy.filter((b) => b[1] > now).map(key)), is = new Set(cur.map(key));
    const added = cur.filter((b) => !was.has(key(b))), removed = prev.busy.filter((b) => b[1] > now && b[0] < to && !is.has(key(b)));
    if (!added.length && !removed.length) return null;
    // which of these are their calendar's own entries (titles stay with them; the agent reads them for itself only)
    const what = (b) => { const e = s.events.find((x) => x.start < b[1] && x.end > b[0] && !/^meet-/.test(x.uid || "")); return e ? e.title : ""; };
    const clash = [];
    for (const m of Object.values(await this.meetingsAll())) {
      if (!(m.state === "booked" || m.state === "held") || m.end < now) continue;
      const f = await this.isFree(m.start, m.end, m.id);
      if (!f.free && f.clash) clash.push({ id: m.id, other: m.other, start: m.start, end: m.end, state: m.state, with: f.clash.title || "" });
    }
    const log = ((await this.s.get("freelog")) || []).filter((x) => x.at > now - 3 * DAY);
    log.push({ at: now, tz, added: added.slice(0, 12).map((b) => ({ start: b[0], end: b[1], what: what(b) })), removed: removed.slice(0, 12).map((b) => ({ start: b[0], end: b[1] })), clash, seen: false });
    await this.s.put("freelog", log.slice(-20));
    await this.audit({ by: "refresh", action: "free time changed", n: added.length + removed.length, clash: clash.length });
    return log[log.length - 1];

    }, remoteLogContext, "instagent-connect"));
  }
  async freeNews(markSeen, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.freeNews", {}, async () => {
    const log = ((await this.s.get("freelog")) || []).filter((x) => x.at > Date.now() - 3 * DAY);
    const out = log.filter((x) => !x.seen);
    if (markSeen && out.length) await this.s.put("freelog", log.map((x) => ({ ...x, seen: true })));
    return out;

    }, remoteLogContext, "instagent-connect"));
  }
  // free slots + what changed, for the agent (my_free); reads the calendars again first when the last read is older than 10 min
  async myFree(owner, { days = 7, minutes = 30 } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.myFree", {}, async () => {
    await this.meta(owner);
    const conns = await this.conns();
    const cal = Object.keys(conns).filter((p) => p !== "gmail" && conns[p].status === "ok");
    if (!cal.length) return { has: false };
    let oldest = Infinity;
    for (const p of cal) oldest = Math.min(oldest, ((await this.s.get(`data:${p}`)) || {}).updated || 0);
    if (Date.now() - oldest > 10 * MIN) await this.refresh({ force: true }).catch(() => {});
    const from = Date.now() + 15 * MIN, to = from + Math.min(Math.max(days, 1), 14) * DAY;
    const x = await this.freeFor(owner, { from, to, minutes });
    const read = {}; for (const p of cal) read[p] = ((await this.s.get(`data:${p}`)) || {}).updated || null;
    return { has: true, tz: x.tz, free: x.free.slice(0, 40), read, open: await this.openHours(), changes: await this.freeNews(true) };

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- their mail about NeurIPS (11-23, the user: "gmail接通后，我们instagent怎么去读取真的和neurips有关的邮件"; "outlook同理") ----
  async neuripsMail(owner, { days = 60, max = 40 } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.neuripsMail", {}, async () => {
    await this.meta(owner);
    const conns = await this.conns();
    const have = ["gmail", "outlook"].filter((p) => conns[p] && conns[p].status === "ok");
    if (!have.length) return { has: false };
    const since = Date.now() - Math.min(Math.max(days, 1), 180) * DAY;
    const all = [];
    for (const p of have) for (const m of (await this.s.get(`nmail:${p}`)) || []) if (m.at >= since) all.push({ ...m, via: p });
    all.sort((a, b) => b.at - a.at);
    await this.audit({ by: "owner", action: "read neurips mail", n: all.length });
    const read = {}; for (const p of have) read[p] = ((await this.s.get(`data:${p}`)) || {}).updated || null;
    return { has: true, read, mails: all.slice(0, max) };

    }, remoteLogContext, "instagent-connect"));
  }
  async mailOpen(owner, id, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.mailOpen", {}, async () => {
    const prov = /^gm:/.test(id) ? "gmail" : /^om:/.test(id) ? "outlook" : null;
    const c = prov && (await this.s.get(`conn:${prov}`));
    if (!c || c.status !== "ok") return { error: "that mailbox is not connected" };
    const sec = await open(this.env, owner, c.box);
    const m = prov === "gmail" ? await cp.gmailBody(this.env, sec.uid, sec.account, id) : await cp.outlookBody(this.env, sec.uid, sec.account, id);
    await this.audit({ by: "owner", action: "open mail", provider: prov });
    return m;

    }, remoteLogContext, "instagent-connect"));
  }
  // one mail, from their own Gmail (else Outlook), on their word; at most SENDS_A_DAY a day, the same address again only with force
  async sendMail(owner, { to, subject, text, via, force } = {}, remoteLogContext = undefined) {
    return this.#sendMail(owner, { to, subject, text, via, force }, null, remoteLogContext);
  }
  async #sendMail(owner, { to, subject, text, via, force }, approval, remoteLogContext) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.sendMail", {}, async () => {
    await this.meta(owner);
    const addr = String(to || "").trim().toLowerCase();
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/.test(addr)) return { error: "no valid address" };
    if (!String(subject || "").trim() || !String(text || "").trim()) return { error: "needs a subject and a text" };
    const conns = await this.conns();
    const prov = [via, "gmail", "outlook"].find((p) => (p === "gmail" || p === "outlook") && conns[p] && conns[p].status === "ok");
    if (!prov) return { error: "no mailbox connected (gmail or outlook)" };
    const sent = ((await this.s.get("sent")) || []).filter((x) => x.at > Date.now() - 30 * DAY);
    const before = sent.find((x) => x.to === addr && x.at > Date.now() - RESEND);
    if (before && !force) return { error: "already written", at: before.at, subject: before.subject };
    if (approval && (approval.options.via !== prov || approval.connection !== conns[prov].box)) return { error: "mailbox changed" };
    if (!approval && this.env.INTERCONTEXT_NETWORK === "off") {
      const options = { to: addr, subject: String(subject).slice(0, 200), text: String(text).slice(0, 8000), via: prov, force: force === true };
      return this.#stageApproval({ type: 'mail', options, connection: conns[prov].box });
    }
    if (!(await this.tick("send", SENDS_A_DAY))) return { error: "enough mails sent today" };
    const sec = await open(this.env, owner, conns[prov].box);
    if (approval) {
      const current = await this.s.get(`conn:${prov}`);
      if (current?.status !== "ok" || current.box !== approval.connection) return { error: "mailbox changed" };
    }
    let r;
    try {
      r = prov === "gmail" ? await cp.gmailSend(this.env, sec.uid, sec.account, { to: addr, subject: String(subject).slice(0, 200), text: String(text).slice(0, 8000) })
        : await cp.outlookSend(this.env, sec.uid, sec.account, { to: addr, subject: String(subject).slice(0, 200), text: String(text).slice(0, 8000) });
    } catch (e) {
      const msg = String(e && e.message || e).slice(0, 160);
      await this.audit({ by: "owner", action: "send", provider: prov, ok: false, err: msg });
      // a token without the send scope (Outlook before Mail.Send, or an older Gmail grant)
      return { error: e && e.code === 403 ? `${prov} does not allow sending yet (reconnect it after the send permission is added)` : `not sent: ${msg}` };
    }
    sent.push({ to: addr, subject: String(subject).slice(0, 200), at: Date.now(), via: prov });
    await this.s.put("sent", sent.slice(-100));
    await this.audit({ by: "owner", action: "send", provider: prov, ok: true, to: addr.replace(/^[^@]+/, "…") });
    return { ok: true, via: prov, id: r.id };

    }, remoteLogContext, "instagent-connect"));
  }
  // ---- a session's box folded into the person's (11-23: one box per person, agent:<handle>) ----
  // everything a session connected and what was read from it leaves here whole (secrets opened for the move, sealed again
  // under the new owner); the provider's own connection is not touched. Requests to meet stay: they name the session.
  async moveOut(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.moveOut", {}, async () => {
    const conns = await this.conns();
    if (!Object.keys(conns).length) return null;
    const out = { conns: {}, data: {}, nmail: {}, seen: (await this.s.get("nmail:seen")) || [], settings: (await this.s.get("settings")) || null, places: (await this.s.get("places")) || null, receipts: (await this.s.get("receipts")) || null, sent: (await this.s.get("sent")) || null, meta: (await this.s.get("meta")) || {} };
    for (const [p, c] of Object.entries(conns)) {
      let secret = null;
      try { secret = await open(this.env, owner, c.box); } catch { continue; }
      const { box, ...rest } = c;
      out.conns[p] = { ...rest, secret };
      out.data[p] = (await this.s.get(`data:${p}`)) || null;
      out.nmail[p] = (await this.s.get(`nmail:${p}`)) || null;
    }
    for (const p of Object.keys(out.conns)) { await this.s.delete(`conn:${p}`); await this.s.delete(`data:${p}`); await this.s.delete(`nmail:${p}`); }
    await this.s.delete("nmail:seen"); await this.s.delete("busyfp");
    await this.audit({ by: "owner", action: "moved to their own box", n: Object.keys(out.conns).length });
    await this.arm();
    return out;

    }, remoteLogContext, "instagent-connect"));
  }
  async moveIn(owner, x, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.moveIn", {}, async () => {
    const mt = await this.meta(owner);
    const moved = [];
    for (const [p, c] of Object.entries(x.conns || {})) {
      if (await this.s.get(`conn:${p}`)) continue; // what the person already connected stays
      const { secret, ...rest } = c;
      await this.s.put(`conn:${p}`, { ...rest, box: await seal(this.env, owner, secret) });
      if (x.data[p]) await this.s.put(`data:${p}`, x.data[p]);
      if (x.nmail[p]) await this.s.put(`nmail:${p}`, x.nmail[p]);
      moved.push(p);
    }
    if (x.seen?.length) await this.s.put("nmail:seen", [...new Set([...((await this.s.get("nmail:seen")) || []), ...x.seen])].slice(-800));
    for (const k of ["settings", "places", "receipts", "sent"]) if (x[k] && !(await this.s.get(k))) await this.s.put(k, x[k]);
    await this.s.put("meta", { ...mt, relay: mt.relay || x.meta?.relay, tz: mt.tz || x.meta?.tz, seen: Date.now() });
    if (moved.length) { await this.audit({ by: "owner", action: "took in a session's connections", n: moved.length }); await this.arm(); await this.refresh({ force: true }).catch(() => {}); }
    return { moved };

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- any connected service's own tools (service_tools / service_run in the harness) ----
  async svcList(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.svcList", {}, async () => {
    const conns = await this.conns();
    return Object.keys(conns).filter((p) => conns[p].status === "ok" && (conns[p].kind === "composio" || conns[p].kind === "luma"));

    }, remoteLogContext, "instagent-connect"));
  }
  // no tool named: the catalogue of one service (or of each, when few are connected), name + kind + one line, kept a day;
  // a tool named: what it does and its arguments
  async svcFind(owner, { service, tool } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.svcFind", {}, async () => {
    await this.meta(owner);
    const conns = await this.conns();
    const have = (await this.svcList()).filter((p) => !service || p === service);
    if (!have.length) return { error: service ? `${service} is not connected` : "nothing connected", connected: await this.svcList() };
    const lumaTools = async () => { const sec = await open(this.env, owner, conns.luma.box); return new luma.Mcp(sec.access).tools(); };
    const lk = (t) => t.annotations?.readOnlyHint ? "read" : t.annotations?.destructiveHint ? "destructive" : "write";
    if (tool) {
      try {
        if (conns.luma && !/^[A-Z0-9]+_[A-Z0-9_]+$/.test(tool)) {
          const t = (await lumaTools()).find((x) => x.name === tool);
          if (!t) return { error: `luma has no tool ${tool}` };
          return { one: { service: "luma", tool: t.name, kind: lk(t), about: String(t.description || "").slice(0, 400), args: Object.entries(t.inputSchema?.properties || {}).map(([k, v]) => ({ name: k, type: v.type || "", required: (t.inputSchema.required || []).includes(k), about: String(v.description || "").slice(0, 160) })) } };
        }
        const info = await cp.toolInfo(this.env, tool);
        return { one: { service: Object.keys(conns).find((x) => cp.TOOLKITS[x] && cp.TOOLKITS[x].toolkit === info.toolkit) || info.toolkit, ...info } };
      } catch (e) { return { error: `no such tool: ${String(e && e.message || e).slice(0, 120)}` }; }
    }
    const out = {};
    for (const p of have.slice(0, 3)) {
      try {
        const kept = await this.s.get(`cat:${p}`);
        if (kept && kept.at > Date.now() - DAY) { out[p] = kept.tools; continue; }
        const tools = conns[p].kind === "luma" ? (await lumaTools()).map((t) => ({ tool: t.name, kind: lk(t), about: String(t.description || "").replace(/\s+/g, " ").slice(0, 110) })) : await cp.toolsAll(this.env, cp.TOOLKITS[p].toolkit);
        await this.s.put(`cat:${p}`, { at: Date.now(), tools });
        out[p] = tools;
      } catch (e) { out[p] = { error: String(e && e.message || e).slice(0, 120) }; }
    }
    return { connected: await this.svcList(), catalogue: out, more: have.slice(3) };

    }, remoteLogContext, "instagent-connect"));
  }
  // one tool, as the service names it. A reading tool just runs; one that changes something runs on the person's word
  // (the harness's rule); one that destroys something only with confirmed: true, after they said yes to exactly that
  async svcRun(owner, { service, tool, args, confirmed } = {}, remoteLogContext = undefined) {
    return this.#svcRun(owner, { service, tool, args, confirmed }, null, remoteLogContext);
  }
  async #svcRun(owner, { service, tool, args, confirmed }, approval, remoteLogContext) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.svcRun", {}, async () => {
    await this.meta(owner);
    const conns = await this.conns();
    const name = String(tool || "");
    let p = service && conns[service] ? service : null, kind = "write";
    if (!p && conns.luma && !/^[A-Z0-9]+_[A-Z0-9_]+$/.test(name)) p = "luma";
    const authorize = () => {
      if (approval) {
        if (approval.options.service !== p || approval.connection !== conns[p]?.box || approval.kind !== kind) return { error: 'service connection or permissions changed' };
        return null;
      }
      if (kind !== "read" && this.env.INTERCONTEXT_NETWORK === "off") {
        const options = { service: p, tool: name, args: args || {} };
        if (JSON.stringify(options).length > 8000) return { error: 'action is too large to review' };
        return this.#stageApproval({ type: 'service', options, kind, connection: conns[p].box });
      }
      return kind === "destructive" && !confirmed ? { needs: "confirmed", kind } : null;
    };
    const approvalStillCurrent = async () => {
      if (!approval) return true;
      const current = await this.s.get(`conn:${p}`);
      return current?.status === "ok" && current.box === approval.connection;
    };
    try {
      if (p === "luma") {
        const sec = await open(this.env, owner, conns.luma.box);
        const mcp = new luma.Mcp(sec.access);
        const t = (await mcp.tools()).find((x) => x.name === name);
        if (!t) return { error: `luma has no tool ${name}` };
        kind = t.annotations?.readOnlyHint ? "read" : t.annotations?.destructiveHint ? "destructive" : "write";
        const restricted = await authorize();
        if (restricted) return restricted;
        if (!(await this.tick("run", RUNS_A_DAY))) return { error: "enough runs today" };
        if (!await approvalStillCurrent()) return { error: 'service connection changed' };
        const r = await mcp.tool(name, args || {});
        await this.audit({ by: "owner", action: "run", provider: "luma", tool: name, kind, ok: true });
        return { ok: true, kind, service: "luma", result: JSON.stringify(r).slice(0, 8000) };
      }
      const info = await cp.toolInfo(this.env, name);
      p = Object.keys(conns).find((x) => conns[x].kind === "composio" && cp.TOOLKITS[x] && cp.TOOLKITS[x].toolkit === info.toolkit) || null;
      if (!p || conns[p].status !== "ok") return { error: `${info.toolkit || "that service"} is not connected`, connected: await this.svcList() };
      kind = info.kind;
      const restricted = await authorize();
      if (restricted) return restricted;
      if (!(await this.tick("run", RUNS_A_DAY))) return { error: "enough runs today" };
      const sec = await open(this.env, owner, conns[p].box);
      if (!await approvalStillCurrent()) return { error: 'service connection changed' };
      const r = await cp.toolRun(this.env, sec.uid, sec.account, name, args || {});
      await this.audit({ by: "owner", action: "run", provider: p, tool: name, kind, ok: true });
      // a change on a calendar shows in their free time at once
      if (kind !== "read" && (p === "google" || p === "outlook")) await this.refresh({ only: p }).catch(() => {});
      return { ok: true, kind, service: p, result: JSON.stringify(r).slice(0, 8000) };
    } catch (e) {
      const msg = String(e && e.message || e).slice(0, 240);
      await this.audit({ by: "owner", action: "run", provider: p || "?", tool: name, kind, ok: false, err: msg });
      return { error: e && e.code === 403 ? `${p} did not allow it (the permission they gave does not cover this): ${msg}` : msg };
    }

    }, remoteLogContext, "instagent-connect"));
  }

  async sentLog(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.sentLog", {}, async () => { return ((await this.s.get("sent")) || []).filter((x) => x.at > Date.now() - 30 * DAY);
    }, remoteLogContext, "instagent-connect"));
  }

  async confirmAction(owner, code, remoteLogContext = undefined) {
    if (this.env.INTERCONTEXT_NETWORK !== "off" || !/^(?:agent:[a-z][a-z0-9-]{1,63}|web-s[0-9a-f]{12})$/.test(owner)) return { error: 'approval unavailable' };
    const pending = await takeAction(this.s, code);
    if (!pending) {
      const receipt = await approvalReceipt(this.s, code);
      return { error: receipt ? 'approval already consumed' : 'approval missing, expired or already used', receipt };
    }
    let result;
    try {
      if (pending.type === 'mail') result = await this.#sendMail(owner, pending.options, pending, remoteLogContext);
      else if (pending.type === 'service') result = await this.#svcRun(owner, pending.options, pending, remoteLogContext);
      else result = { error: 'approval unavailable' };
      return result;
    } finally {
      await finishApproval(this.s, code, result?.ok === true);
    }
  }

  async readLuma(owner, c, sec, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.readLuma", {}, async () => {
    if (sec.expires < Date.now() && sec.refresh) {
      const t = await luma.refresh(origin(this.env), sec.refresh);
      Object.assign(sec, t);
      await this.s.put("conn:luma", { ...c, box: await seal(this.env, owner, sec) });
    }
    const mcp = new luma.Mcp(sec.access);
    const tools = c.tools || {};
    const events = [];
    if (tools.mine) events.push(...luma.normEvents(await mcp.tool(tools.mine, {}), "guest"));
    if (tools.hosting && tools.hosting !== tools.mine) events.push(...luma.normEvents(await mcp.tool(tools.hosting, {}), "host"));
    if (!tools.mine && !tools.hosting) throw new Error("luma: no tool lists my events");
    const ds = events.map((e) => e.start).sort((a, b) => a - b);   // count and span only; never event titles in telemetry
    projectLog.log("luma read", 515, JSON.stringify({ tool: tools.mine, n: events.length, from: ds[0] ? new Date(ds[0]).toISOString().slice(0, 10) : null, to: ds.length ? new Date(ds[ds.length - 1]).toISOString().slice(0, 10) : null }));
    return { events };

    }, remoteLogContext, "instagent-connect"));
  }

  async foldReceipts(mails, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.foldReceipts", {}, async () => {
    const got = receipts(mails);
    await this.s.transaction(storage => saveReceipts(storage, got));
    return got;

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- the agenda ----

  async snapshot({ from = Date.now(), to = Date.now() + 14 * DAY } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.snapshot", {}, async () => {
    const conns = await this.conns();
    const sources = {};
    for (const p of Object.keys(conns)) { const d = await this.s.get(`data:${p}`); if (d) sources[p] = d; }
    const fwd = await this.s.get("data:mail_ics"); // invitations forwarded to their address
    if (fwd && fwd.events && fwd.events.length) sources.mail_ics = fwd;
    const rec = (await this.s.get("receipts")) || {};
    // receipts mark the Luma events we already have, and add the ones only an email told us about
    const lumaKnown = new Set();
    for (const s of Object.values(sources)) for (const e of s.events || []) {
      const slug = luma.slugOf(e.url);
      if (slug) { lumaKnown.add(slug); if (rec[slug] && !e.status) e.status = rec[slug].status; }
    }
    const extra = [];
    for (const r of Object.values(rec)) {
      if (lumaKnown.has(r.slug)) continue;
      const ev = await this.eventInfo(r.slug);
      const start = Date.parse(ev && ev.start_at || "");
      if (!Number.isFinite(start)) { extra.push({ uid: `mail:${r.slug}`, title: r.title, start: 0, end: 0, url: r.url, status: r.status, undated: true }); continue; }
      extra.push({ uid: `mail:${r.slug}`, title: ev.name || r.title, start, end: start + 2 * HOUR, url: r.url, status: r.status, city: ev.city || null, loc: ev.city || "" });
    }
    sources.mail = { events: extra.filter((e) => !e.undated) };
    const own = (await this.s.get("bookings")) || [];
    const settings = (await this.s.get("settings")) || {};
    const { busy, events } = merge(sources, { own, allDayBusy: !!settings.allDayBusy, from: from - DAY, to: to + DAY });
    const places = inferPlaces(events, (await this.s.get("places")) || []);
    const meta = (await this.s.get("meta")) || {};
    const tz = settings.tz || meta.tz || "UTC";
    const holds = ((await this.s.get("holds")) || []).filter((h) => h.until > Date.now());
    const free = openFree(freeSlots({ busy: [...busy, ...(settings.closed || [])], holds, places, rules: settings.rules || DEFAULT_RULES, tz, from, to }), settings.opened || [], busy, holds, tz);
    return { tz, busy, events, places, free, undated: extra.filter((e) => e.undated), conns };

    }, remoteLogContext, "instagent-connect"));
  }

  // an event as andbot-join last read it (hourly, NeurIPS side events); else its public page, kept here for 6 hours
  async eventInfo(slug, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.eventInfo", {}, async () => {
    if (!slug || !/^[A-Za-z0-9_-]{3,64}$/.test(slug)) return null;
    const o = this.env.JOIN_FILES ? await this.env.JOIN_FILES.get(`events/ev/${slug}.json`).catch(() => null) : null;
    if (o) { const j = await o.json().catch(() => null); if (j) return j; }
    const c = await this.s.get(`ev:${slug}`);
    if (c && Date.now() - c.at < 6 * HOUR) return c.ev;
    let ev = null;
    try {
      const r = await fetch(`https://luma.com/${slug}`, { headers: { accept: "text/html", "accept-language": "en", "user-agent": "Mozilla/5.0 (compatible; instagent/1)" }, signal: AbortSignal.timeout(8000) });
      if (r.ok) ev = luma.publicEvent(await r.text());
    } catch {}
    await this.s.put(`ev:${slug}`, { at: Date.now(), ev });
    return ev;

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- mail forwarded to their own address ----

  async mailAddress(owner, rotate = false, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.mailAddress", {}, async () => {
    if (this.env.INTERCONTEXT_NETWORK === "off" && !this.env.MAIL_DOMAIN) return { error: "mail_forwarding_not_configured" };
    await this.meta(owner);
    const { m, old, changed } = await this.s.transaction(async storage => {
      const previous = await storage.get("mailin");
      if (previous && !rotate) return { m: previous, changed: false };
      // One uniformly sampled base32 character per byte gives 100 random bits.
      const t = Array.from(crypto.getRandomValues(new Uint8Array(20)), (byte) => MAIL_TOKEN_ALPHABET[byte & 31]).join("");
      const m = { t, at: Date.now(), n: 0 };
      await storage.put("mailin", m);
      return { m, old: previous?.t, changed: true };
    });
    if (old) await this.env.VAULT.get(this.env.VAULT.idFromName(`mail:${old}`)).point(null).catch(() => {});
    if (changed) await this.audit({ by: "owner", action: rotate ? "new forwarding address" : "forwarding address" });
    await this.env.VAULT.get(this.env.VAULT.idFromName(`mail:${m.t}`)).point(owner);
    return { address: `cal-${m.t}@${this.env.MAIL_DOMAIN || MAIL_DOMAIN}`, mails: m.n || 0 };

    }, remoteLogContext, "instagent-connect"));
  }

  // Only a verified forwarder from the owner's current mailbox can add receipts or invitations.
  async mailIn(owner, m, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.mailIn", {}, async () => {
    const denied = { ok: false, why: "unauthorized" };
    const forwarder = mailboxAddress(m.forwarder);
    if (!forwarder || !m.token || (await this.s.get("mailin"))?.t !== m.token) return denied;
    const providers = ["gmail", "outlook"];
    const keys = providers.map((provider) => `conn:${provider}`);
    const conns = await this.s.get(keys);
    const authorized = await Promise.all(providers.map(async (provider, i) => {
      const connection = conns.get(keys[i]);
      if (connection?.status !== "ok") return false;
      try {
        const sec = await open(this.env, owner, connection.box);
        return mailboxAddress(await cp.mailboxProfile(this.env, sec.uid, sec.account, provider)) === forwarder;
      } catch {
        projectLog.log("mailbox identity unavailable", 0, { provider });
        return false;
      }
    }));
    if (!authorized.some(Boolean)) return denied;
    const now = Date.now();
    const got = receipts([{ id: m.id, at: m.at, from: m.from, subject: m.subject, text: m.text }]);
    const calendarParts = (m.ics || []).map((text) => ({
      cancel: /^METHOD:CANCEL/im.test(text),
      events: parseIcs(text, { from: now - DAY, to: now + 120 * DAY }).events,
    }));
    const result = await this.s.transaction(async storage => {
      const current = await storage.get(["mailin", ...keys]);
      const mi = current.get("mailin");
      if (mi?.t !== m.token || !keys.some((key, i) => {
        const connection = current.get(key);
        return authorized[i] && connection?.status === "ok" && connection.box === conns.get(key).box;
      })) return denied;
      if (!await countDaily(storage, "mail", MAILS_A_DAY)) return { ok: false, why: "too many today" };
      await saveReceipts(storage, got);
      let invites = 0;
      if (calendarParts.length) {
        const cur = (await storage.get("data:mail_ics")) || { events: [] };
        const keep = new Map(cur.events.filter((e) => e.end > now - DAY).map((e) => [`${e.uid}|${e.start}`, e]));
        for (const part of calendarParts) {
          for (const e of part.events) {
            if (part.cancel || e.cancelled) { for (const k of [...keep.keys()]) if (k.startsWith(`${e.uid}|`)) keep.delete(k); continue; }
            keep.set(`${e.uid}|${e.start}`, { ...e, src: "mail" });
            invites++;
          }
        }
        await storage.put("data:mail_ics", { events: [...keep.values()].slice(-300), updated: now });
      }
      await storage.put("mailin", { ...mi, n: (mi.n || 0) + 1, last: now });
      return { ok: true, receipts: Object.keys(got).length, invites };
    });
    if (result.ok) await this.audit({ by: "mail", action: "forwarded mail read", n: result.receipts + result.invites });
    return result;

    }, remoteLogContext, "instagent-connect"));
  }

  // a day's count per kind (asks about others, forwarded mails); false once over
  async tick(kind, max, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.tick", {}, async () => {
    return this.s.transaction(storage => countDaily(storage, kind, max));

    }, remoteLogContext, "instagent-connect"));
  }

  async meetingsAll(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.meetingsAll", {}, async () => { return this.#meetings.all();
    }, remoteLogContext, "instagent-connect"));
  }
  async syncHolds(all, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.syncHolds", {}, async () => { await this.#meetings.syncCalendar(all);
    }, remoteLogContext, "instagent-connect"));
  }
  async meetPut(owner, m, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.meetPut", {}, async () => {
    if (owner) await this.meta(owner);
    return this.#meetings.put(m);

    }, remoteLogContext, "instagent-connect"));
  }
  async meetGet(id, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.meetGet", {}, async () => { return (await this.#meetings.all())[id] || null;
    }, remoteLogContext, "instagent-connect"));
  }

  // is [start, end) free on their calendar (bookable hours aside: they chose it), leaving out one request's own hold
  async isFree(start, end, except, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.isFree", {}, async () => {
    const s = await this.snapshot({ from: start - HOUR, to: end + HOUR });
    // the same rules as the busy list (all-day, declined, waitlist don't block), this request's own booking aside
    const allDay = !!((await this.s.get("settings")) || {}).allDayBusy;
    const clash = s.events.find((e) => e.start < end && e.end > start && e.uid !== `meet-${except}` && e.busy !== false && (!e.allDay || allDay) && !(e.status && /declined|waitlist|cancel/.test(e.status)));
    if (clash) return { free: false, clash };
    const holds = ((await this.s.get("holds")) || []).filter((h) => h.id !== except && h.until > Date.now() && h.start < end && h.end > start);
    return { free: !holds.length };

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- RPC for the entrypoint ----

  async status(owner, relay, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.status", {}, async () => {
    const mt = await this.meta(owner);
    if (relay && mt.relay !== relay) await this.s.put("meta", { ...mt, relay }); // which relay to tell when a sign-in finishes
    const conns = await this.conns();
    const out = [];
    for (const [p, c] of Object.entries(conns)) {
      const d = (await this.s.get(`data:${p}`)) || {};
      out.push({ provider: p, status: c.status, since: c.created, updated: d.updated || null, events: (d.events || []).length, error: (c.last_err || "").slice(0, 120) || null });
    }
    const mi = await this.s.get("mailin");
    const all = await this.meetingsAll();
    const ms = Object.values(all);
    return {
      connections: out, places: ((await this.s.get("places")) || []).length, receipts: Object.keys((await this.s.get("receipts")) || {}).length,
      forwarding: mi ? { mails: mi.n || 0, last: mi.last || null } : null,
      // requests waiting for their answer, and what happened to theirs in the last day
      asked: ms.filter((m) => m.role === "asked" && m.state === "held").map((m) => ({ id: m.id, other: m.other, start: m.start, end: m.end, topic: m.topic || "", tz: m.tz })),
      news: ms.filter((m) => m.role === "asking" && m.state !== "held" && m.changed > Date.now() - DAY).map((m) => ({ id: m.id, other: m.other, start: m.start, state: m.state, tz: m.tz })),
      booked: ms.filter((m) => m.state === "booked" && m.end > Date.now()).length,
      open: await this.openHours(),
      freeNews: (await this.freeNews(false)).map((x) => ({ at: x.at, added: x.added.length, removed: x.removed.length, clash: x.clash.map((c) => ({ id: c.id, other: c.other, start: c.start, state: c.state })) })),
      nmail: ((await this.s.get("nmail:gmail")) || []).length + ((await this.s.get("nmail:outlook")) || []).length,
      sent: (await this.sentLog()).length,
    };

    }, remoteLogContext, "instagent-connect"));
  }

  async agenda(owner, { from, to } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.agenda", {}, async () => {
    await this.meta(owner);
    const f = from || Date.now(), t = to || f + 7 * DAY;
    const s = await this.snapshot({ from: f, to: t });
    const d = describe({ events: s.events, places: s.places, free: s.free, tz: s.tz, from: f, to: t });
    // which connections died and haven't been mentioned yet (say it once)
    const expired = [];
    for (const [p, c] of Object.entries(s.conns)) if (c.status === "expired" && !c.told) { expired.push(p); await this.s.put(`conn:${p}`, { ...c, told: true }); }
    await this.audit({ by: "owner", action: "agenda" });
    return { tz: s.tz, ...d, undated: s.undated.map((e) => `${e.title} [${e.status}] ${e.url}`), expired, connected: Object.keys(s.conns).filter((p) => s.conns[p].status === "ok") };

    }, remoteLogContext, "instagent-connect"));
  }

  async events(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.events", {}, async () => {
    await this.meta(owner);
    const s = await this.snapshot({ from: Date.now() - DAY, to: Date.now() + 30 * DAY });
    const out = [];
    for (const e of s.events) {
      const slug = luma.slugOf(e.url);
      if (!slug && !/^(luma|luma_ics|mail)$/.test(e.src)) continue; // invitations and calendar entries are agenda, not events
      const info = slug ? await this.eventInfo(slug) : null;
      out.push({
        title: e.title, start: e.start, end: e.end, url: e.url, status: e.status || "", role: e.role || "", city: e.city || (info && info.city) || null, from: e.srcs,
        guests: info ? info.guest_count ?? null : null, approval: info ? !!info.approval : null,
        hosts: info ? (info.hosts || []).slice(0, 4).map((p) => ({ name: p.name, bio: (p.bio || "").slice(0, 120) })) : [],
        featured: info ? (info.featured || []).slice(0, 10).map((p) => ({ name: p.name, bio: (p.bio || "").slice(0, 120) })) : [],
      });
    }
    for (const e of s.undated) out.push({ title: e.title, url: e.url, status: e.status, from: ["mail"] });
    return { events: out };

    }, remoteLogContext, "instagent-connect"));
  }

  async freeFor(owner, { from, to, minutes }, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.freeFor", {}, async () => {
    const s = await this.snapshot({ from, to });
    const st = (await this.s.get("settings")) || {};
    const holds = ((await this.s.get("holds")) || []).filter((h) => h.until > Date.now());
    const free = openFree(freeSlots({ busy: [...s.busy, ...(st.closed || [])], holds, places: s.places, rules: st.rules || DEFAULT_RULES, tz: s.tz, from, to, minutes }), (st.opened || []).filter((x) => x[1] > from && x[0] < to), s.busy, holds, s.tz, minutes);
    return { free, tz: s.tz, has: Object.values(s.conns).some((c) => c.status === "ok") };

    }, remoteLogContext, "instagent-connect"));
  }

  async setPlace(owner, { from, to, city, venue, remove }, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.setPlace", {}, async () => {
    await this.meta(owner);
    let pl = (await this.s.get("places")) || [];
    if (remove) pl = pl.filter((p) => !(p.from < to && p.to > from));
    else {
      pl = pl.filter((p) => !(p.from >= from && p.to <= to)); // a new statement replaces what it covers
      pl.push({ from, to, city: String(city || "").slice(0, 60), venue: String(venue || "").slice(0, 120), tz: cityTz(city), at: Date.now() });
    }
    await this.s.put("places", pl.sort((a, b) => a.from - b.from));
    return { places: pl.length };

    }, remoteLogContext, "instagent-connect"));
  }

  async setSettings(owner, patch, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.setSettings", {}, async () => {
    await this.meta(owner);
    const s = { ...((await this.s.get("settings")) || {}), ...patch };
    await this.s.put("settings", s);
    return s;

    }, remoteLogContext, "instagent-connect"));
  }

  // the person's own subscription (everything) or a busy-only one for someone they share with
  async feedLink(owner, who = "self", remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.feedLink", {}, async () => {
    await this.meta(owner);
    const shares = (await this.s.get("shares")) || {};
    const cur = shares[who] || { v: 1, at: Date.now(), level: who === "self" ? "full" : "busy" };
    shares[who] = cur;
    await this.s.put("shares", shares);
    const t = await seal(this.env, "feed", { o: owner, w: who, v: cur.v });
    return { url: `${origin(this.env)}/cal/${encodeURIComponent(t)}.ics`, webcal: `webcal://${origin(this.env).replace(/^https?:\/\//, "")}/cal/${encodeURIComponent(t)}.ics`, level: cur.level };

    }, remoteLogContext, "instagent-connect"));
  }
  async revokeFeed(owner, who, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.revokeFeed", {}, async () => {
    const shares = (await this.s.get("shares")) || {};
    if (!shares[who]) return { ok: true };
    shares[who] = { ...shares[who], v: shares[who].v + 1, revoked: Date.now() };
    await this.s.put("shares", shares);
    return { ok: true };

    }, remoteLogContext, "instagent-connect"));
  }
  async feed(f, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.feed", {}, async () => {
    const shares = (await this.s.get("shares")) || {};
    const sh = shares[f.w];
    if (!sh || sh.v !== f.v || sh.revoked) return null;
    const m = (await this.s.get("meta")) || {};
    m.seen = Date.now(); // a phone that keeps syncing keeps the refresh going
    await this.s.put("meta", m);
    await this.arm();
    const s = await this.snapshot({ from: Date.now() - 7 * DAY, to: Date.now() + 28 * DAY });
    const events = sh.level === "full"
      ? s.events.map((e) => ({ uid: `${String(e.uid || "e").replace(/[^A-Za-z0-9:._-]/g, "")}-${e.start}@instagent`, title: e.status && e.status !== "going" && e.status !== "hosting" ? `${e.title} (${e.status})` : e.title, start: e.start, end: e.end, allDay: e.allDay, loc: e.loc, url: e.url, busy: e.busy }))
      : s.busy.map(([a, b]) => ({ uid: `busy-${a}@instagent`, title: "Busy", start: a, end: b }));
    return writeIcs({ name: sh.level === "full" ? "instagent" : "instagent · busy", events });

    }, remoteLogContext, "instagent-connect"));
  }

  // writes wait for the owner: a pending action, then their yes in chat
  async ask(owner, action, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.ask", {}, async () => {
    const id = token(6);
    await this.s.put(`pending:${id}`, { ...action, at: Date.now() });
    return { id, expires: Date.now() + 30 * MIN };

    }, remoteLogContext, "instagent-connect"));
  }
  async confirm(owner, id, yes, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.confirm", {}, async () => {
    const a = await this.s.get(`pending:${id}`);
    if (!a) return { ok: false, why: "unknown" };
    await this.s.delete(`pending:${id}`);
    if (Date.now() - a.at > 30 * MIN) return { ok: false, why: "expired" };
    if (!yes) { await this.audit({ by: "owner", action: `declined ${a.kind}` }); return { ok: true, done: false }; }
    if (a.kind === "luma_website") {
      const c = await this.s.get("conn:luma");
      if (!c || c.status !== "ok" || !c.tools?.profile) return { ok: false, why: "luma not connected" };
      const sec = await open(this.env, owner, c.box);
      await new luma.Mcp(sec.access).tool(c.tools.profile, { website: a.url });
      await this.audit({ by: "owner", action: "luma_website", provider: "luma", ok: true });
      return { ok: true, done: true };
    }
    return { ok: false, why: "unknown action" };

    }, remoteLogContext, "instagent-connect"));
  }

  // a bot handle points at its owner's vault, so others can name them by handle (set whenever the relay knows it)
  async point(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.point", {}, async () => { if (owner) await this.s.put("ptr", owner); else await this.s.delete("ptr"); return true;
    }, remoteLogContext, "instagent-connect"));
  }
  async pointer(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.pointer", {}, async () => { return (await this.s.get("ptr")) || null;
    }, remoteLogContext, "instagent-connect"));
  }

  // who may see when they are free (by bot handle): "free" or nothing (the default: nobody)
  async grant(owner, handle, level, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.grant", {}, async () => {
    await this.meta(owner);
    const g = (await this.s.get("grants")) || {};
    if (level === "free") g[handle] = { level, at: Date.now() }; else delete g[handle];
    await this.s.put("grants", g);
    await this.audit({ by: "owner", action: level === "free" ? `share free time with @${handle}` : `stop sharing with @${handle}` });
    return { grants: Object.keys(g) };

    }, remoteLogContext, "instagent-connect"));
  }
  // others see free time only once the owner confirmed their open hours, and only those they let see it
  async granted(handle, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.granted", {}, async () => { const g = (await this.s.get("grants")) || {}; return !!(handle && g[handle]) && !!(await this.openHours()).confirmed;
    }, remoteLogContext, "instagent-connect"));
  }

  // the card: the next days, their free slots, and the question about their open hours until they confirm them
  async card(owner, { lang = "zh", days = 3, connected = null, link = null } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.card", {}, async () => {
    await this.meta(owner);
    // whole days in their zone: today and the next ones, up to local midnight
    const mt = (await this.s.get("meta")) || {}, st = (await this.s.get("settings")) || {};
    const z = st.tz || mt.tz || "UTC", w = utcToWall(Date.now(), z);
    const from = Date.now(), to = wallToUtc(w.y, w.mo, w.d, 0, 0, 0, z) + days * DAY;
    const s = await this.snapshot({ from, to });
    return agendaCard({ s, open: await this.openHours(), from, to, lang, connected, link });

    }, remoteLogContext, "instagent-connect"));
  }

  // ---- open hours: when others may book them; set and confirmed by the owner, never assumed ----
  async openHours(remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.openHours", {}, async () => {
    const st = (await this.s.get("settings")) || {};
    return { ...DEFAULT_RULES, ...(st.rules || {}), confirmed: !!st.rulesOk, closed: st.closed || [], opened: st.opened || [] };

    }, remoteLogContext, "instagent-connect"));
  }
  // patch: {days?: [1..7], start?, end?, confirm?, close?: [{from,to}], open?: [{from,to}], reopen?: [{from,to}]}
  async setOpenHours(owner, patch = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.setOpenHours", {}, async () => {
    await this.meta(owner);
    const st = (await this.s.get("settings")) || {};
    const r = { ...DEFAULT_RULES, ...(st.rules || {}) };
    const hhmm = (x) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(x || "")) ? String(x).padStart(5, "0") : null;
    if (Array.isArray(patch.days) && patch.days.length) r.days = [...new Set(patch.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort();
    if (hhmm(patch.start)) r.start = hhmm(patch.start);
    if (hhmm(patch.end)) r.end = hhmm(patch.end);
    if (r.end <= r.start) return { error: "end must be after start" };
    const iv = (a) => (Array.isArray(a) ? a : []).map((x) => [+x.from, +x.to]).filter(([f, t]) => Number.isFinite(f) && t > f);
    let closed = (st.closed || []).filter((x) => x[1] > Date.now());
    let opened = (st.opened || []).filter((x) => x[1] > Date.now());
    const minus = (list, cut) => list.filter((x) => !cut.some((c) => c[0] <= x[0] && c[1] >= x[1]));
    if (patch.close) { const c = iv(patch.close); closed = [...closed, ...c]; opened = minus(opened, c); }
    if (patch.open) { const o = iv(patch.open); opened = [...opened, ...o]; closed = minus(closed, o); }
    const next = { ...st, rules: r, closed: closed.slice(-200), opened: opened.slice(-200), rulesOk: patch.confirm ? Date.now() : st.rulesOk || null };
    await this.s.put("settings", next);
    await this.audit({ by: "owner", action: patch.confirm ? "open hours confirmed" : "open hours changed" });
    return this.openHours();

    }, remoteLogContext, "instagent-connect"));
  }

  async auditLog(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.auditLog", {}, async () => { return ((await this.s.get("audit")) || []).slice(-50);
    }, remoteLogContext, "instagent-connect"));
  }

  async forget(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.forget", {}, async () => {
    for (const p of Object.keys(await this.conns())) await this.disconnect(owner, p);
    const mi = await this.s.get("mailin");
    if (mi) await this.env.VAULT.get(this.env.VAULT.idFromName(`mail:${mi.t}`)).point(null).catch(() => {});
    await this.s.deleteAlarm();
    await this.s.deleteAll();
    return { ok: true };

    }, remoteLogContext, "instagent-connect"));
  }
}

// windows they opened outside their usual hours, less what is busy or held there, added to the free list
function openFree(free, opened, busy, holds, tz, minutes = 30) {
  const out = [...free];
  for (const [f, t] of opened) {
    let s0 = Math.max(f, Date.now());
    const block = [...busy, ...holds.map((h) => [h.start, h.end])].filter((b) => b[1] > s0 && b[0] < t).sort((a, b) => a[0] - b[0]);
    for (const b of block) { if (b[0] > s0) out.push([s0, b[0], tz, null]); s0 = Math.max(s0, b[1]); }
    if (t > s0) out.push([s0, t, tz, null]);
  }
  const seen = new Set();
  return out.filter((x) => x[1] - x[0] >= minutes * 6e4).sort((a, b) => a[0] - b[0]).filter((x, i, a) => !(i && a[i - 1][1] >= x[1] && a[i - 1][0] <= x[0])).filter((x) => { const k = `${x[0]}|${x[1]}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

async function fetchIcs(url) {
  const r = await fetch(url, { headers: { accept: "text/calendar, text/plain;q=0.8, */*;q=0.5", "user-agent": "instagent-calendar/1" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!r.ok) { const e = new Error(`ics ${r.status}`); if (r.status === 401 || r.status === 403 || r.status === 404) e.code = r.status === 404 ? 403 : r.status; throw e; }
  const text = await r.text();
  if (text.length > 5e6) throw new Error("ics too large");
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("not a calendar");
  return text;
}
