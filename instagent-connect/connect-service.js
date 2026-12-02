import { withService, observeEnv, logSpan as boundarySpan } from "../relink-relay/live/observability.js";
import { WorkerEntrypoint } from "cloudflare:workers";
import { wallToUtc, MIN, HOUR, DAY } from "./ics.js";
import { propose, cityTz } from "./agenda.js";
import { token } from "./crypto.js";
import { slugOf } from "./luma.js";
import { vault, origin, mintCode, CODE_TTL } from "./access.js";
import { authConfig } from "./composio.js";

const PROVIDERS = ["ics", "luma", "google", "gmail", "outlook", "calendly", "calcom", "eventbrite", "zoom", "googlemeet", "notion", "github", "googledrive", "googledocs", "youtube", "linkedin", "hubspot"];
const ASKS_A_DAY = 20;
const ANSWER = 48 * HOUR;             // after this an unanswered request lapses

// the relay's way in (service binding with entrypoint "Connect"); owner = the relay's contact id

export class Connect extends WorkerEntrypoint {
  constructor(ctx, env) { super(ctx, observeEnv(env)); }

  async link(owner, provider, lang, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.link", {}, async () => {
    if (!PROVIDERS.includes(provider)) return { error: `provider: ${PROVIDERS.join("|")}` };
    if (provider !== "ics" && provider !== "luma" && !this.env.COMPOSIO_API_KEY) return { error: "not available yet" };
    if (provider !== "ics" && provider !== "luma" && !authConfig(this.env, provider)) return { error: `COMPOSIO_${provider.toUpperCase()}_AUTH_CONFIG not set` };
    return { url: `${origin(this.env)}/c/${await mintCode(this.env, owner, provider, lang)}`, expires_minutes: CODE_TTL / MIN };

    }, remoteLogContext, "instagent-connect"));
  }
  async status(owner, handle, relay, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.status", {}, async () => {
    if (handle) await vault(this.env, `bot:${handle}`).point(owner).catch(() => {});
    return vault(this.env, owner).status(owner, relay === "staging" ? "staging" : relay ? "prod" : undefined);

    }, remoteLogContext, "instagent-connect"));
  }
  share(owner, handle, level, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.share", {}, async () => { return vault(this.env, owner).grant(owner, String(handle || "").replace(/^@/, ""), level);
    }, remoteLogContext, "instagent-connect"));
  }

  // a time to meet someone by handle: both calendars only when they let this person see their free time, else only mine
  async meet(owner, me, other, { minutes = 30, days = 7, n = 3 } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.meet", {}, async () => {
    const o = String(other || "").replace(/^@/, "");
    if (!(await vault(this.env, owner).tick("ask", ASKS_A_DAY))) return { slots: [], both: false, why: "too many asks today" };
    const theirs = await vault(this.env, `bot:${o}`).pointer();
    const ok = theirs && me && await vault(this.env, theirs).granted(me);
    if (ok) { const r = await this.propose(owner, theirs, { minutes, days, n }); return { ...r, both: true }; }
    const from = Date.now() + HOUR, to = from + days * DAY;
    const x = await vault(this.env, owner).freeFor(owner, { from, to, minutes });
    if (!x.has) return { slots: [], both: false, why: "no calendar connected" };
    return { slots: propose(x, { free: [[from, to, x.tz, null]] }, { minutes, n }), both: false, why: theirs ? "not shared with you" : "their calendar is not connected" };

    }, remoteLogContext, "instagent-connect"));
  }
  agenda(owner, opts, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.agenda", {}, async () => { return vault(this.env, owner).agenda(owner, opts || {});
    }, remoteLogContext, "instagent-connect"));
  }
  events(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.events", {}, async () => { return vault(this.env, owner).events(owner);
    }, remoteLogContext, "instagent-connect"));
  }
  // dates as YYYY-MM-DD are whole days in that city's own time zone
  place(owner, p = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.place", {}, async () => {
    const tz = cityTz(p.city) || "UTC";
    const at = (d, end) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")); if (!m) return +d; const t = wallToUtc(+m[1], +m[2], +m[3], 0, 0, 0, tz); return end ? t + DAY : t; };
    return vault(this.env, owner).setPlace(owner, { ...p, from: at(p.from), to: at(p.to, true) });

    }, remoteLogContext, "instagent-connect"));
  }
  settings(owner, patch, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.settings", {}, async () => { return vault(this.env, owner).setSettings(owner, patch || {});
    }, remoteLogContext, "instagent-connect"));
  }
  feed(owner, who, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.feed", {}, async () => { return vault(this.env, owner).feedLink(owner, who || "self");
    }, remoteLogContext, "instagent-connect"));
  }
  unshare(owner, who, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.unshare", {}, async () => { return vault(this.env, owner).revokeFeed(owner, who);
    }, remoteLogContext, "instagent-connect"));
  }
  refresh(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.refresh", {}, async () => { return vault(this.env, owner).refresh({ force: true });
    }, remoteLogContext, "instagent-connect"));
  }
  async disconnect(owner, provider, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.disconnect", {}, async () => {
    const v = vault(this.env, owner);
    const r = await v.disconnect(owner, provider);
    if (provider === "luma") { const r2 = await v.disconnect(owner, "luma_ics"); r.had = r.had || r2.had; }
    return r;

    }, remoteLogContext, "instagent-connect"));
  }
  forget(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.forget", {}, async () => { return vault(this.env, owner).forget(owner);
    }, remoteLogContext, "instagent-connect"));
  }
  audit(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.audit", {}, async () => { return vault(this.env, owner).auditLog(owner);
    }, remoteLogContext, "instagent-connect"));
  }
  ask(owner, action, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.ask", {}, async () => { return vault(this.env, owner).ask(owner, action);
    }, remoteLogContext, "instagent-connect"));
  }
  confirm(owner, id, yes, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.confirm", {}, async () => { return vault(this.env, owner).confirm(owner, id, !!yes);
    }, remoteLogContext, "instagent-connect"));
  }
  async mails(owner, list, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.mails", {}, async () => { return vault(this.env, owner).foldReceipts(list || []);
    }, remoteLogContext, "instagent-connect"));
  } // emails forwarded to the bot
  card(owner, opts, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.card", {}, async () => { return vault(this.env, owner).card(owner, opts || {});
    }, remoteLogContext, "instagent-connect"));
  }
  openHours(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.openHours", {}, async () => { return vault(this.env, owner).openHours();
    }, remoteLogContext, "instagent-connect"));
  }
  setOpenHours(owner, patch, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.setOpenHours", {}, async () => { return vault(this.env, owner).setOpenHours(owner, patch || {});
    }, remoteLogContext, "instagent-connect"));
  }
  forwarding(owner, rotate, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.forwarding", {}, async () => { return vault(this.env, owner).mailAddress(owner, !!rotate);
    }, remoteLogContext, "instagent-connect"));
  }
  // a session known to be a person's: its box goes into theirs (agent:<handle>), once
  async adopt(from, to, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.adopt", {}, async () => {
    if (!from || !to || from === to || !/^agent:[a-z][a-z0-9-]{1,30}$/.test(String(to))) return { moved: [] };
    const x = await vault(this.env, from).moveOut(from);
    if (!x) return { moved: [] };
    return vault(this.env, to).moveIn(to, x);

    }, remoteLogContext, "instagent-connect"));
  }
  svcFind(owner, o, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.svcFind", {}, async () => { return vault(this.env, owner).svcFind(owner, o || {});
    }, remoteLogContext, "instagent-connect"));
  }
  svcRun(owner, o, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.svcRun", {}, async () => { return vault(this.env, owner).svcRun(owner, o || {});
    }, remoteLogContext, "instagent-connect"));
  }
  myFree(owner, opts, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.myFree", {}, async () => { return vault(this.env, owner).myFree(owner, opts || {});
    }, remoteLogContext, "instagent-connect"));
  }
  neuripsMail(owner, opts, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.neuripsMail", {}, async () => { return vault(this.env, owner).neuripsMail(owner, opts || {});
    }, remoteLogContext, "instagent-connect"));
  }
  mailOpen(owner, id, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.mailOpen", {}, async () => { return vault(this.env, owner).mailOpen(owner, String(id || ""));
    }, remoteLogContext, "instagent-connect"));
  }
  sendMail(owner, m, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.sendMail", {}, async () => { return vault(this.env, owner).sendMail(owner, m || {});
    }, remoteLogContext, "instagent-connect"));
  }

  confirmAction(owner, code, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.confirmAction", {}, () =>
      vault(this.env, owner).confirmAction(owner, code), remoteLogContext, "instagent-connect"));
  }

  // ---- meetings ----
  // me asks other for [start, start+minutes): held on both sides; the relay tells them (knock / tell) and they answer
  async hold(owner, me, other, { start, minutes = 30, topic = "" } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.hold", {}, async () => {
    const o = String(other || "").replace(/^@/, "");
    const st = +start;
    if (!me) return { error: "they need a bot of their own to ask" };
    if (!o || o === me) return { error: "whom?" };
    if (!Number.isFinite(st) || st < Date.now() + 15 * MIN || st > Date.now() + 60 * DAY) return { error: "start: a time from 15 minutes to 60 days ahead" };
    const end = st + Math.min(Math.max(+minutes || 30, 15), 240) * MIN;
    const mine = vault(this.env, owner);
    if (!(await mine.tick("ask", ASKS_A_DAY))) return { error: "too many asks today" };
    const theirs = await vault(this.env, `bot:${o}`).pointer();
    if (!theirs) return { error: "their calendar is not connected here; ask them in words" };
    if (theirs === owner) return { error: "that is their own bot" };
    const tv = vault(this.env, theirs);
    const f = await mine.isFree(st, end);
    if (!f.free) return { error: `that time is taken on their own calendar${f.clash ? ` (${f.clash.title})` : ""}` };
    // their side is checked only when they let this person see their free time; otherwise they decide on their own
    if (await tv.granted(me)) { const g = await tv.isFree(st, end); if (!g.free) return { error: "that time no longer suits them; ask meet_times again" }; }
    const [mineTz, theirTz] = await Promise.all([mine.freeFor(owner, { from: st, to: end }).then((x) => x.tz).catch(() => "UTC"), tv.freeFor(theirs, { from: st, to: end }).then((x) => x.tz).catch(() => "UTC")]);
    const id = token(6).replace(/[^A-Za-z0-9]/g, "x");
    const at = Date.now(), expires = Math.min(at + ANSWER, st);
    const t = String(topic || "").slice(0, 120);
    await tv.meetPut(null, { id, role: "asked", other: me, peer: owner, start: st, end, topic: t, state: "held", at, expires, tz: theirTz });
    await mine.meetPut(owner, { id, role: "asking", other: o, peer: theirs, start: st, end, topic: t, state: "held", at, expires, tz: mineTz });
    return { id, start: st, end, tz: mineTz, their_tz: theirTz, expires };

    }, remoteLogContext, "instagent-connect"));
  }

  // the asked side answers: yes books it on both sides (checked once more against their calendar), no lets it go
  async answer(owner, id, yes, { force = false } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.answer", {}, async () => {
    const v = vault(this.env, owner);
    const m = await v.meetGet(String(id || ""));
    if (!m || m.role !== "asked") return { error: "no such request" };
    if (m.state !== "held") return { error: `it is ${m.state} already` };
    const peer = vault(this.env, m.peer);
    if (!yes) {
      await v.meetPut(owner, { id: m.id, state: "declined" });
      await peer.meetPut(null, { id: m.id, state: "declined" });
      return { ok: true, state: "declined", other: m.other };
    }
    const f = await v.isFree(m.start, m.end, m.id);
    if (!f.free && !force) return { ok: false, clash: f.clash ? f.clash.title : "another request", other: m.other };
    const p = await peer.meetGet(m.id);
    if (!p || p.state !== "held") { await v.meetPut(owner, { id: m.id, state: p ? p.state : "cancelled" }); return { error: "they took the request back" }; }
    await v.meetPut(owner, { id: m.id, state: "booked" });
    await peer.meetPut(null, { id: m.id, state: "booked" });
    await v.audit({ by: "owner", action: `meeting with @${m.other} booked` });
    return { ok: true, state: "booked", other: m.other, start: m.start, end: m.end, tz: m.tz };

    }, remoteLogContext, "instagent-connect"));
  }

  // either side calls it off (a request not yet answered, or a meeting already booked)
  async cancel(owner, id, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.cancel", {}, async () => {
    const v = vault(this.env, owner);
    const m = await v.meetGet(String(id || ""));
    if (!m) return { error: "no such meeting" };
    if (m.state !== "held" && m.state !== "booked") return { error: `it is ${m.state} already` };
    await v.meetPut(owner, { id: m.id, state: "cancelled" });
    await vault(this.env, m.peer).meetPut(null, { id: m.id, state: "cancelled" });
    return { ok: true, other: m.other, was: m.state };

    }, remoteLogContext, "instagent-connect"));
  }
  async meetings(owner, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.meetings", {}, async () => { return Object.values(await vault(this.env, owner).meetingsAll()).map(({ peer, ...m }) => m);
    }, remoteLogContext, "instagent-connect"));
  }

  // times that suit both: computed here, neither side sees the other's calendar; at most 3 suggestions
  async propose(a, b, { minutes = 30, days = 7, n = 3 } = {}, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.propose", {}, async () => {
    const from = Date.now() + HOUR, to = from + days * DAY;
    const [x, y] = await Promise.all([vault(this.env, a).freeFor(a, { from, to, minutes }), vault(this.env, b).freeFor(b, { from, to, minutes })]);
    if (!x.has && !y.has) return { slots: [], why: "no calendars" };
    const pick = propose(x, y, { minutes, n });
    return { slots: pick, only: !x.has ? "b" : !y.has ? "a" : null };

    }, remoteLogContext, "instagent-connect"));
  }

  // what a registration needs: the event as we read it (questions, approval, hosts) and the link they press themselves
  async prepare(owner, url, remoteLogContext = undefined) {
    return withService("instagent-connect", this.env, () => boundarySpan("rpc.prepare", {}, async () => {
    const slug = slugOf(url);
    if (!slug) return { error: "not a Luma event link" };
    const info = await vault(this.env, owner).eventInfo(slug);
    return { url: `https://luma.com/${slug}`, name: info && info.name || null, start_at: info && info.start_at || null, city: info && info.city || null, approval: info ? !!info.approval : null, phone: info ? info.phone || null : null,
      questions: info ? info.questions || [] : null, note: info ? null : "not read yet; open the link to see its questions" };

    }, remoteLogContext, "instagent-connect"));
  }
}
