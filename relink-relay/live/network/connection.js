import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/network/connection.js");
import { isChatKey } from "./ranking.js";

const CONN_TTL = 7 * 864e5;
const GREETING_DELAY = 5 * 6e4;
// What goes with a request to meet is passed on as written, however long (11-29, the user, on a note cut at 400
// characters mid-sentence: "这东西能想多长多长啊…这不就是转个话过去吗"). NOTE_GUARD is not a length for writing to: it only
// keeps one record from growing without end.
export const NOTE_GUARD = 20000;

// Each conn|a|b Durable Object owns exactly one connection record. This module
// preserves its persisted shape, including records written before own_note.
export class ConnectionPair {
  // changed(c): every write of the pair's state, so each side's connection log hears of it (emitConnectionChange)
  constructor(storage, record, changed = async () => {}) {
    this.storage = storage;
    this.record = record;
    this.changed = changed;
  }

  async get() {
    return await this.storage.get("c") || null;
  }

  async clear() {
    await this.storage.delete("c");
    return true;
  }

  async saveGreeting(greeting) {
    const pair = await this.get();
    if (!pair) return;
    pair.hi = { ...pair.hi, ...greeting };
    await this.storage.put("c", pair);
  }

  async markSpoken(by) {
    const pair = await this.get();
    if (!pair || pair.said) return;
    pair.said = Date.now();
    pair.saidBy = by;
    await this.storage.put("c", pair);
  }

  // What passed between the two of them, for the person sheet's thread (11-27, the user: accepting lets them write to the
  // person directly): each line passed on, by whom, when, and what became of it (sent now, or held for their next visit).
  // The knock's note is the pair's own field and is not copied here. At most 200 lines; read marks per side.
  async addLine(by, text, kind = "sent") {
    const lines = await this.storage.get("lines") || [], id = (lines.at(-1)?.id || 0) + 1;
    lines.push({ id, by, text: String(text || "").slice(0, 1000), at: Date.now(), kind });
    await this.storage.put("lines", lines.slice(-200));
    return id;
  }
  async lines(since = 0, readBy = null, withState = false) {
    const lines = (await this.storage.get("lines") || []).filter((x) => x.id > since);
    if (readBy && lines.length) {
      try { await this.readMark(readBy, lines.at(-1).id); }
      catch (error) {
        projectLog.error("connection read mark", 0, error);
        return withState ? { lines } : lines;
      }
    }
    if (withState && readBy) {
      const state = await this.lineState(readBy, "summary").catch(() => null);
      return { lines, state };
    }
    return lines;
  }
  async readMark(by, through) {
    const last = through ?? (await this.storage.get("lines") || []).at(-1)?.id ?? 0;
    const key = `read:${by}`, current = await this.storage.get(key) || 0;
    if (last <= current) return current;
    // An older poll finishing late must never move a newer device's read marker backwards.
    return this.storage.transaction(async (tx) => {
      const previous = await tx.get(key) || 0;
      if (last > previous) await tx.put(key, last);
      return Math.max(previous, last);
    });
  }
  // the last line and how many of the other's lines this side has not read
  async lineState(by, detail) {
    const key = `read:${by}`, values = await this.storage.get(["lines", key]);
    const lines = values.get("lines") || [], read = values.get(key) || 0, last = lines.at(-1);
    const unread = lines.filter((x) => x.by !== by && x.id > read).length;
    if (detail === "summary") return { unread, latest: last?.id || 0, read };
    return {
      last: last ? { by: last.by, text: last.text, at: last.at } : null,
      unread,
      ...detail === "full" ? { latest: last?.id || 0, read } : {},
    };
  }

  async armGreeting() {
    const due = Date.now() + GREETING_DELAY;
    await this.storage.put("cgreet", { due });
    const current = await this.storage.getAlarm();
    if (!current || current > due) await this.storage.setAlarm(due);
  }

  // Only this object may claim the reminder. Its delivery is routed through
  // each participant's own contact thread.
  async greetIfDue(deliver) {
    const reminder = await this.storage.get("cgreet");
    const pair = await this.get();
    if (reminder?.due > Date.now() + 1e3) {
      await this.storage.setAlarm(reminder.due);
      return "armed";
    }
    await this.storage.delete("cgreet");
    if (!pair || pair.state !== "open" || pair.said || pair.greeted || !pair.from || !pair.to) return "skip";
    pair.greeted = Date.now();
    await this.storage.put("c", pair);
    await deliver(pair);
    return "sent";
  }

  async knock(from, to, note, who, match = null, ttl = 0, own = true) {
    const c = await this.get() || { state: "none" };
    const now = Date.now();
    if (c.state === "blocked") return { blocked: true };
    if (c.state === "open") return { already: "open" };
    // they said no (or ended it): a new knock from the same side goes nowhere, silently
    if (c.state === "closed" && c.by === to && c.how !== "close" && now - (c.closedAt || c.at || 0) < 30 * 864e5) return { blocked: true };
    const live = c.state === "knock" && c.expires > now;
    // before they accept, one message of the asker's own goes with the request (11-23, the user: "在没有接通前，可能只能发一次
    // 留言吧。这个规则可以明确一下"; it was five since 11-05): the note sent with the knock, or, when the knock had only
    // what the network took from their setup, one added after it. Once connected, no limit
    if (live && c.from === from) {
      const add = String(note || "").trim().slice(0, NOTE_GUARD);
      if (!add || add === String(c.note || "").trim() || (c.notes || []).includes(add)) return { already: "knock" };
      const used = (c.own_note ?? !!String(c.note || "").trim() ? 1 : 0) + (c.notes || []).length;
      if (used >= 1) return { already: "knock", full: true };
      c.notes = [...c.notes || [], add];
      c.note = [String(c.note || "").trim(), add].filter(Boolean).join("\n");
      await this.storage.put("c", c);
      await this.changed(c, from);
      return { followup: true, left: 0, c };
    }
    if (live && c.from === to) {
      Object.assign(c, { state: "open", opened: now, mutual: true, who: { ...c.who, [from]: who } });
      await this.storage.put("c", c);
      await this.armGreeting();
      await this.changed(c, from);
      await this.record({ kind: "conn", what: "open", a: to, b: from, mutual: true, match: !!c.match });
      return { mutual: true, c };
    }
    const n = { state: "knock", from, to, note: String(note || "").slice(0, NOTE_GUARD), own_note: !!own && !!String(note || "").trim(), at: now, expires: now + (ttl || CONN_TTL), who: { ...c.who, [from]: who }, shared: c.shared || {}, ...match ? { match } : {} };
    await this.storage.put("c", n);
    await this.changed(n, from);
    // every request to meet and every connection on the ops board (11-05, the user: "把我们现在这个匹配和他们相互到底建联的
    // 情况，包括双方建联的数量，加到 Dashboard 里面"): a pair's state lives only on its own object, so this is the count
    await this.record({ kind: "conn", what: "knock", a: from, b: to, match: !!match });
    return { knocked: true, c: n };
  }
  // two members of the same gathering (11-27, the user: "那个参加一个cluster 人应该就自动全部连上了"): opened as a
  // connection with nothing to accept; never over a block, and never over a no either of them said to the other
  async joinOpen(a, b, who, via) {
    const c = await this.get() || { state: "none" };
    if (c.state === "open") return { already: "open" };
    if (c.state === "blocked") return { blocked: true };
    if (c.state === "closed" && !c.withdrawn) return { closed: true };
    const now = Date.now();
    const n = { ...c.state === "knock" ? c : {}, state: "open", from: c.state === "knock" ? c.from : a, to: c.state === "knock" ? c.to : b, at: c.at || now, opened: now, via, who: { ...c.who || {}, ...who }, shared: c.shared || {} };
    delete n.expires; delete n.later;
    await this.storage.put("c", n);
    await this.changed(n, a);
    await this.record({ kind: "conn", what: "open", a: n.from, b: n.to, via });
    return { opened: true, c: n };
  }
  async respond(by, act) {
    const c = await this.get();
    if (!c) return { none: true };
    // Check at the state owner as well as in lists: a previously rendered card
    // remains clickable after its request expires. Legacy records without a TTL
    // retain their existing behavior.
    if (act === "accept" && c.state === "knock" && Number.isFinite(c.expires) && c.expires <= Date.now()) return { c, unchanged: true, expired: true };
    if (act === "accept" && c.state === "knock") Object.assign(c, { state: "open", opened: Date.now() });
    else if (act === "decline" && c.state === "knock") Object.assign(c, { state: "closed", by, how: "decline", closedAt: Date.now() });
    else if (act === "close" && c.state === "open") Object.assign(c, { state: "closed", by, how: "close", closedAt: Date.now() });
    else if (act === "block") Object.assign(c, { state: "blocked", by });
    else if (act === "later" && c.state === "knock") c.later = Date.now();
    else if (act === "withdraw" && c.state === "knock" && c.from === by) Object.assign(c, { state: "closed", by, closedAt: Date.now(), withdrawn: true });
    else return { c, unchanged: true };
    await this.storage.put("c", c);
    if (act === "accept") await this.armGreeting();
    await this.changed(c, by);
    if (["accept", "decline", "later"].includes(act)) await this.record({ kind: "conn", what: act === "accept" ? "open" : act, a: c.from, b: c.to, by });
    return { c };
  }
  async share(by, kind) {
    const c = await this.get();
    if (!c) return null;
    c.shared = { ...c.shared, [by]: [...new Set([...c.shared?.[by] || [], kind])] };
    if (c.state === "knock" && c.to === by) Object.assign(c, { state: "open", opened: Date.now() });
    c.said = c.said || Date.now();
    await this.storage.put("c", c);
    await this.changed(c, by);
    return c;
  }
}

export const connPair = (a, b) => [a, b].sort().join("|");

// ---------- a person's connection log (instance "cev|<pk>", 11-24, the user's Mutual design through main: Mutual and
// Message show the same state, changed anywhere, read by cursor; CONN_SYNC, staging first) ----------
// how one pair looks to one of the two: their direction, a state the page shows, or gone; null = nothing for them to see.
// A no from the other side is never told (connAnswer: "they won't be told"): the asker's item stays waiting
export function connectionView(c, pk) {
  if (!c?.from || !c?.to) return null;
  const dir = pk === c.from ? "out" : pk === c.to ? "in" : null;
  if (!dir) return null;
  const other = dir === "out" ? c.to : c.from, w = c.who?.[other] || {};
  let state = null, gone = false;
  if (c.state === "knock") state = dir === "in" && c.later ? "later" : "wait";
  else if (c.state === "open") state = "open";
  else if (c.state === "closed") {
    if (c.withdrawn) gone = true;
    else if (c.by !== pk) return null;
    else if (c.how === "decline") state = "declined";
    else gone = true;
  } else if (c.state === "blocked") { if (c.by !== pk) return null; gone = true; }
  else return null;
  const handle = w.handle || (String(other).startsWith("c:") || isChatKey(other) ? null : other);
  return { dir, state, gone, other, handle, name: String(w.name || w.own || "").slice(0, 80), aff: String(w.aff || "").slice(0, 120), note: dir === "in" ? String(c.note || "") : "",
    // what the asker wrote with their own request, for the asker's own page (11-29, a browser walk: the first message
    // written with a Knock reached the other side whole and showed nowhere on the sender's): their own words only, never
    // what the network wrote for them from their setup
    ...dir === "out" ? (() => { const mine = [c.own_note ?? !!String(c.note || "").trim() ? String(c.note || "").trim() : "", ...c.notes || []].filter(Boolean); return mine.length ? { sent: mine.join("\n\n") } : {}; })() : {},
    how: c.match ? "card" : String(c.via || "").startsWith("gather:") ? "gather" : "knock", ...String(c.via || "").startsWith("gather:") ? { via: c.via } : {}, at: new Date(c.at || Date.now()).toISOString() };
}

// every change of a pair goes to both people's logs; logFor(pk) is that person's log object. by: who made the change
// (the asker of a knock, the one who answered): on their own side it is already seen and needs no push, wherever they
// made it (Mutual, chat, IM), so it never comes back to them as new (11-25, interface: Accept showed "New" to the actor)
export async function emitConnectionChange(env, c, logFor, by = null) {
  if (env?.CONN_SYNC !== "on" || !c?.from || !c?.to) return;
  const pair = connPair(c.from, c.to);
  await Promise.all([c.from, c.to].map((pk) => {
    const v = connectionView(c, pk);
    return logFor(pk).cevPut(pair, v && by && pk === by ? { ...v, seen: true, notified: true } : v).catch((e) => projectLog.error("cev put", 165, e));
  }));
}
export const connectionBadge = (items) => items.filter((x) => !x.gone && x.dir === "in" && x.state === "wait").length;

export async function projectConnectionItems(items, project) {
  const result = [];
  for (let i = 0; i < items.length; i += 6) {
    result.push(...await Promise.all(items.slice(i, i + 6).map(project)));
  }
  return result;
}

export function connectionUnread(state) {
  if (!state || ![state.unread, state.latest, state.read].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  return { count: state.unread, latest: state.latest, read: state.read };
}

// The cursor acknowledges exactly this snapshot, including changes made by another device.
export function connectionLogPage(snapshot, since) {
  const full = !Number.isFinite(since) || since <= 0 || since > snapshot.seq;
  const changes = full ? snapshot.items : snapshot.items.filter((item) => item.seq > since);
  const gone = full ? [] : changes.filter((item) => item.gone).map((item) => item.id);
  return {
    cursor: String(snapshot.seq), full, badge: connectionBadge(snapshot.items),
    items: changes.filter((item) => !item.gone),
    ...(gone.length ? { gone } : {}),
    ...(full || since < snapshot.seq ? { skip: snapshot.skip } : {}),
  };
}

// one item per pair, written on every change of that pair as this person may see it; seq is the cursor
export class ConnectionLog {
  constructor(storage) {
    this.storage = storage;
  }

  async put(pair, v) {
    const st = this.storage, k = `i:${pair}`, old = await st.get(k);
    if (!v) return old || null;
    // The gathering owns its revision. Its projections can arrive out of order.
    if (v.kind === "gather" && old?.kind === "gather" && Number.isFinite(v.rev) && Number.isFinite(old.rev) && old.rev > v.rev) return old;
    if (old && ["dir", "state", "note", "sent", "how", "gone", "name", "aff", "kind", "rev"].every((f) => (old[f] ?? null) === (v[f] ?? null))) return old;
    const seq = (await st.get("seq") || 0) + 1, keep = old && old.state === v.state && !old.gone === !v.gone;
    const it = { ...old || {}, ...v, id: pair, seq, at: old && !old.gone ? old.at || v.at : v.at, changed: new Date().toISOString(), seen: keep ? !!old.seen : !!v.seen, notified: keep ? !!old.notified : !!v.notified };
    await st.put({ seq, [k]: it });
    return it;
  }

  async read() {
    const st = this.storage;
    return { seq: await st.get("seq") || 0, items: [...(await st.list({ prefix: "i:" })).values()], skip: await st.get("skip") || [], seeded: !!await st.get("seeded") };
  }

  async seq() {
    return await this.storage.get("seq") || 0;
  }

  // seen (in Message or in Mutual) or notified (pushed to their chat): a change too, so their other device hears of it
  async mark(ids, field) {
    const st = this.storage;
    let seq = await st.get("seq") || 0;
    const put = {};
    for (const id of (ids || []).slice(0, 200)) {
      const it = await st.get(`i:${id}`);
      if (!it || it[field]) continue;
      put[`i:${id}`] = { ...it, [field]: true, seq: ++seq };
    }
    if (Object.keys(put).length) await st.put({ ...put, seq });
    return Object.keys(put).length;
  }

  async skip(h, on = true) {
    const st = this.storage, cur = (await st.get("skip") || []).filter((x) => x !== h);
    const next = on ? [...cur, h].slice(-500) : cur;
    await st.put({ skip: next, seq: (await st.get("seq") || 0) + 1 });
    return next;
  }

  async seeded() {
    await this.storage.put("seeded", new Date().toISOString());
  }

  // a pair wiped on the test environment (/admin/conn/withdraw wipe): gone from the list, as a change, so an open page
  // drops it on its next read instead of showing a pair that no longer exists (11-25, interface's round trip)
  async drop(pair) {
    const st = this.storage, k = `i:${pair}`, it = await st.get(k);
    if (!it || it.gone) return false;
    const seq = (await st.get("seq") || 0) + 1;
    await st.put({ seq, [k]: { ...it, gone: true, seq, changed: new Date().toISOString() } });
    return true;
  }
}
// how to talk to someone once connected, written out (11-05, the user: "在用户最开始加上的时候，要先提示一下：其实只要说
// 对方的名字或者 @ 他的 handle，说的话他就能收到。把这个形式直接写出来"; Lily, connected, kept asking for WeChat)
function connSayTo(h, nm, zh) {
  const n = String(nm || "").trim() || (h ? `@${h}` : zh ? "TA" : "them");
  if (zh) return h ? `想跟 TA 说话，直接说「@${h} ……」或「${n}，……」，你说的话 TA 本人就能收到；TA 回你的话会以 @${h} 开头。` : `想跟 TA 说话，直接说「${n}，……」，你说的话 TA 本人就能收到。`;
  return h ? `To talk to them, just write "@${h} …" or "${n}, …" and your words reach them directly; their replies start with @${h}.` : `To talk to them, just write "${n}, …" and your words reach them directly.`;
}

export async function deliverConnectionGreetings(c, { suggest, contactFor, presetFor, languageFor, threadFor }) {
  const key = connPair(c.from, c.to), w = (pk) => ({ pk, name: c.who?.[pk]?.name, handle: pk.startsWith("c:") || isChatKey(pk) ? null : pk, aff: c.who?.[pk]?.aff, note: pk === c.from ? c.note : "" });
  let hi = c.hi || {};
  if (!hi[c.from] || !hi[c.to]) hi = { ...await suggest(w(c.from), w(c.to), key), ...hi };
  const out = [];
  for (const [pk, other] of [[c.from, c.to], [c.to, c.from]]) {
    const contact = await contactFor(pk).catch(() => null);
    if (!hi[pk] || !contact || await presetFor(pk)) { out.push(`${pk}:none`); continue; }
    const zh = await languageFor(pk), oh = other.startsWith("c:") || isChatKey(other) ? "" : other;
    const on = c.who?.[other]?.name || (oh ? `@${oh}` : zh ? "TA" : "them"), line = connGreetLine(oh, on, hi[pk], zh);
    const text = zh ? `要不要跟 ${on} 说一句话？我已经写好打招呼的内容了：\n\n${line}\n\n回复「是」就发送，或者发你自己想的。` : `Want to say something to ${on}? I've written a hello for you:\n\n${line}\n\nReply "yes" to send it, or write your own.`;
    const t = threadFor(contact);
    await t.connGreetOffer({ pair: key, other, text: hi[pk], at: Date.now() }).catch(() => {});
    out.push(`${pk}:${await t.connDeliver(contact, text, { kind: "nudge", later: true }, null).catch((e) => "error " + String(e?.message || e).slice(0, 60))}`);
  }
  projectLog.log("conn greet", 253, JSON.stringify({ pair: key, out }));
}
// the line after "you're connected": they can talk now, nothing more to confirm, and the first message (hi) to copy, which
// starts as words for them start ("@handle …", or their name), so sent back as it is it goes to them
export function connGreetLine(h, nm, hi, zh) {
  const n = String(nm || "").trim() || (h ? `@${h}` : zh ? "TA" : "them");
  return h ? `@${h} ${hi}` : zh ? `${n}，${hi}` : `${n}, ${hi}`;
}
export function connOpenSay(h, nm, hi, zh) {
  if (!hi) return zh ? `现在就可以直接说话，不用再确认。${connSayTo(h, nm, true)}` : `You can talk right away; there's nothing else to confirm. ${connSayTo(h, nm, false)}`;
  // (the hello is offered where they are, conn:greet: a yes sends it; 11-27, no more "copy this and send it to me")
  return zh ? `现在就可以直接说话。打个招呼？我写好了：\n\n${connGreetLine(h, nm, hi, true)}\n\n回复「是」就发给 TA，或者直接说你想说的。` : `You can talk right away. Say hello? I've written one:\n\n${connGreetLine(h, nm, hi, false)}\n\nReply "yes" to send it, or just say what you'd like to.`;
}
