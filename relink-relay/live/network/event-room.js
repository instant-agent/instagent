import { createLogger, traceContext, logSpan, linkQueuedTraces } from "../observability.js";
import { readDirectorySnapshot } from "../dir-store.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/network/event-room.js");
import {
  ACTIVE_MS, EROOM, FULL, asksText, batchesOf, eroomQueue, eroomTurn, liveAsks, ownerOf as roomOwnerOf,
  ownerPass, passLines, roomLine
} from "../event-room.js";
import { isChatKey } from "./ranking.js";

const OWNER_GAP = 10 * 6e4;
const uniqPeople = (fly) => [...new Set(fly.flatMap((f) => f.events.flatMap((e) => [e.h, ...e.pairOther ? [e.pairOther] : []])))];

// The _eroom object's queue and owner passes share an alarm and one write queue.
// Keep one scheduler per live object so overlapping turns see each other's reservations.
export class EventRoomScheduler {
  constructor(storage, env, { matching, presets, record }) {
    this.storage = storage;
    this.env = env;
    this.matching = matching;
    this.presets = presets;
    this.record = record;
    this.commitQueue = Promise.resolve();
  }

  commit(write) {
    const result = this.commitQueue.then(write, write);
    this.commitQueue = result.catch(() => {});
    return result;
  }

  // the event room's queue (on "_eroom", event-room.js): an update or an arrival with the fingerprint the room last saw
  // is nothing new (11-05, the ops feed 10:58-11:01: the same people "到了 → 没有合适的组合 · 0 秒" every minute, an
  // arrival pushed again with nothing changed ran again); an arrival with the same fingerprint as one queued in the last
  // ARRIVE_GAP is not queued again either (the room's own once-more for one it could not read is not a push).
  // ev.ask (the harness, 11-05): what they said in the chat they are looking for, kept under erask:<h> for every later
  // turn (event-room.js reads it as their intent now) and carried on the event; updates for one person come at most one
  // per UPDATE_GAP, the ones in between merged into the one waiting
  async enqueue(node, ev) {
    const st = this.storage, r = await eroomQueue(this.env, st, node, ev);
    if (!r.queued) return r;
    // a round is running (its watchdog alarm is set): a second one starts beside it after the short wait, for the
    // people not in a turn now; otherwise the alarm brings the round
    // a round, or a slice of the owners pass, is running: a round starts beside it after the short wait
    if (this.activeMembers?.size || this.ownerPassActive) { if (!this.pendingTick) this.pendingTick = setTimeout(() => { this.pendingTick = null; this.runEvents().catch((e) => projectLog.error("eroom", 43, e)); }, EROOM.WAIT_MS); }
    else if (!await st.getAlarm()) await st.setAlarm(Date.now() + EROOM.WAIT_MS);
    return r;
  }
  // turns: batches with nobody in common side by side (event-room.js batchesOf), their commits one at a time (this.commitQueue);
  // a batch is kept under erfly:<id> while its turn runs, so a turn cut off (a deploy, a restart) goes back to the queue
  // once (its tries) instead of being lost; a watchdog alarm brings the object back to do it
  async runEvents() {
    const st = this.storage;
    this.activeMembers ||= new Set();
    // in-flight records of a turn that is not running in this object any more (it restarted): back to the queue once
    if (!this.activeMembers.size) for (const [k, b] of await st.list({ prefix: "erfly:" })) {
      await st.delete(k);
      const left = b.events.filter((e) => (e.tries || 0) < EROOM.TRIES - 1).map((e) => ({ ...e, tries: (e.tries || 0) + 1 }));
      if (left.length) await st.put("erq", [...left, ...await st.get("erq") || []]);
      await this.record({ kind: "room", node: b.node, text: `${left.length ? "重来" : "放弃"}：${b.events.map((e) => e.h).join(", ")}（上一轮没有走完）`, err: "cut off" });
    }
    const serial = (write) => this.commit(write);
    for (let n = 0; n < 20; n++) {
      const q0 = await st.get("erq") || [];
      if (!q0.length) break;
      // an event held back to be tried again later (after) waits for its time
      const q = q0.filter((e) => !(e.after > Date.now()));
      if (!q.length) break;
      const batches = batchesOf(q, EROOM.PARALLEL, this.activeMembers);
      if (!batches.length) break;
      const taken = new Set(batches.flat());
      const fly = batches.map((b) => ({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, node: b[0].node, events: b }));
      // busy before anything is awaited: a tick beside this one never takes these people's in-flight records for a turn
      // cut off, nor their events again
      const mine = uniqPeople(fly);
      for (const h of mine) this.activeMembers.add(h);
      await st.put("erq", q0.filter((e) => !taken.has(e)));
      await st.put(Object.fromEntries(fly.map((f) => [`erfly:${f.id}`, f])));
      await st.setAlarm(Date.now() + 18e4);
      await Promise.all(fly.map(async (f) => {
        const lag = Date.now() - Math.min(...f.events.map((e) => e.at || Date.now()));
        let rec;
        try { rec = await logSpan("event.queue_process", { job_id: f.id }, async () => {
          await linkQueuedTraces(f.events);
          return eroomTurn(this.env, this.matching(), st, f.node, f.events, { serial });
        }, f.events[0]?.logContext); }
        catch (e) { rec = { node: f.node, events: f.events, proposed: [], added: [], ms: 0, err: String(e?.message || e).slice(0, 300) }; projectLog.error("eroom", 85, rec.err); }
        // a turn that failed before it wrote anything goes back once; one that wrote is done
        // someone whose material the room could not read yet (rec.unread: not in the directory or member list yet, KV
        // reads elsewhere lagging a write by up to a minute, or nothing of their bot readable yet; 11-05: heya, austin,
        // alexchang "到了 → 没有合适的组合" the second their bot was built): tried again 1, 2, 4 and 10 minutes later
        // (EROOM.RETRY_MS, late: the tries so far), and on their next update too, which is queued as usual (the user:
        // "不要等资料全部读完…之后每次更新都再碰")
        const unread = f.events.filter((e) => ["arrive", "update"].includes(e.kind) && (rec.unread || []).includes(e.h) && (+e.late || 0) < EROOM.RETRY_MS.length);
        if (!rec.err && unread.length) {
          const wait = (e) => EROOM.RETRY_MS[+e.late || 0];
          rec.retryIn = Math.min(...unread.map(wait));
          await st.put("erq", [...await st.get("erq") || [], ...unread.map((e) => ({ ...e, late: (+e.late || 0) + 1, after: Date.now() + wait(e) }))]);
        }
        if (rec.err && !rec.proposed.length && !rec.added.length) {
          const left = f.events.filter((e) => (e.tries || 0) < EROOM.TRIES - 1).map((e) => ({ ...e, tries: (e.tries || 0) + 1 }));
          if (left.length) await st.put("erq", [...await st.get("erq") || [], ...left]);
        }
        await st.delete(`erfly:${f.id}`);
        // someone who built their own bot just arrived: their own full-context pass against the owners (11-05), once the room
        // could read them (an arrival read later, on a try again, has it then; OWNER_GAP keeps it to one)
        // and someone with no bot yet who said of themselves in the chat (11-06): their pass too, the same way
        for (const e of f.events.filter((x) => (x.kind === "arrive" || x.kind === "update" && isChatKey(x.h)) && (rec.seen || []).includes(x.h) && !(rec.unread || []).includes(x.h))) await this.enqueueOwnerPass(f.node, { only: [e.h], auto: true }).catch(() => null);
        await this.record({ kind: "room", node: f.node, text: roomLine(rec), ms: rec.ms, lag, first: rec.firstCard ?? null, proposed: rec.proposed.length + rec.added.length, err: rec.err || null });
      }));
      for (const h of mine) this.activeMembers.delete(h);
    }
    if (this.activeMembers.size) return;
    const rest = await st.get("erq") || [];
    if (rest.length) await st.setAlarm(Math.max(Date.now() + 1e3, Math.min(...rest.map((e) => e.after || 0))));
    else if ((await st.get("erownq"))?.length) await st.setAlarm(Date.now() + 1e3);
    else await st.deleteAlarm();
  }
  // the owners pass (11-05): {only?: [handle], dry?, auto?}. only: their own pass (a new owner's arrival, a message from
  // an owner: auto, at most once per OWNER_GAP each and not while one for them waits); without it, every owner of the
  // event, those talking now first. Returns the run's id; GET /admin/eroom/ownerpass?id= reads it
  async enqueueOwnerPass(node, o = {}) {
    const st = this.storage, now = Date.now(), deps = this.matching();
    // a message or an arrival within OWNER_GAP of their last pass: nothing to read
    if (o.auto && Array.isArray(o.only) && o.only.length === 1 && now - (await st.get(`erownat:${String(o.only[0]).toLowerCase()}`) || 0) <= OWNER_GAP) return { skipped: "ran just now" };
    const roster = await deps.members(node) || new Map(), presets = await this.presets();
    // a chat copy (c_<draft>) too: everyone real goes (event-room.js realOf, 11-06)
    let only = Array.isArray(o.only) ? o.only.map((h) => String(h).toLowerCase()).filter((h) => isChatKey(h) || roomOwnerOf(h, roster.get(h), presets)) : null;
    if (o.only && !only.length) return { skipped: "not someone real" };
    // not readable yet (no directory or unlisted record with something of them): no pass, and no OWNER_GAP stamp that
    // would keep the real one away (11-05)
    if (o.auto && only) {
      const dir = await readDirectorySnapshot(this.env) || [];
      const ready = await Promise.all(only.map(async (h) => { if (isChatKey(h)) return true; const e = dir.find((x) => x.handle === h) || (await this.env.RL.get(`unlisted:${h}`, "json").catch(() => null))?.entry; return !!(e && (e.blurb || e.focus)); }));
      only = only.filter((h, i) => ready[i]);
      if (!only.length) return { skipped: "not readable yet" };
    }
    const q = await st.get("erownq") || [];
    if (o.auto) {
      const gap = await st.get(only.map((h) => `erownat:${h}`)), waiting = new Set();
      for (const id of q) { const r = await st.get(`erown:${id}`); for (const h of r?.only || []) if (r.state !== "done") waiting.add(h); }
      only = only.filter((h) => !waiting.has(h) && now - (gap.get(`erownat:${h}`) || 0) > OWNER_GAP);
      if (!only.length) return { skipped: "ran just now" };
      await st.put(Object.fromEntries(only.map((h) => [`erownat:${h}`, now])));
    }
    const id = `o${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const run = { id, logContext: traceContext(), node, dry: !!o.dry, ...only ? { only } : {}, auto: !!o.auto, at: now, state: "queued" };
    await st.put(`erown:${id}`, run);
    // a pass the operator asked for goes before automatic ones waiting
    await st.put("erownq", o.auto ? [...q, id] : [id, ...q]);
    if (!await st.getAlarm()) await st.setAlarm(now + 1e3);
    if (!o.auto) await this.record({ kind: "room", node, text: `全量碰撞${o.dry ? "（试跑）" : ""}：排上了${only ? ` ${only.join(", ")}` : "所有自建 bot 的人，正在聊天的先"}` });
    return { id, node, dry: run.dry, queued: q.length };
  }
  // the chat pass (11-05): who has asks kept (erask:<h>) among this event's members with a bot
  async listAskers(node) {
    const st = this.storage, roster = await this.matching().members(node) || new Map(), out = [];
    for (const [k, v] of await st.list({ prefix: "erask:" })) { const h = k.slice(6); if (!isChatKey(h) && roster.has(h) && liveAsks(v).length) out.push({ h, ask: asksText(v) }); }
    return out;
  }
  // one update each, forced (their asks go with it): the chat people's profiles and the owners' asks; the room's queue
  // takes them in its usual batches
  async enqueueProfiles(node, chat = [], askers = []) {
    const st = this.storage, out = { queued: 0, skipped: 0 };
    for (const pr of chat) { const r = await eroomQueue(this.env, st, node, { kind: "update", h: pr.key, chat: pr, force: true }); r.queued ? out.queued++ : out.skipped++; }
    for (const a of askers) { const r = await eroomQueue(this.env, st, node, { kind: "update", h: a.h, force: true }); r.queued ? out.queued++ : out.skipped++; }
    if (out.queued && !await st.getAlarm()) await st.setAlarm(Date.now() + EROOM.WAIT_MS);
    return out;
  }
  async getOwnerPass(id) {
    const st = this.storage;
    if (id) return await st.get(`erown:${id}`) || { error: "not_found" };
    const q = await st.get("erownq") || [];
    return { queue: await Promise.all(q.map(async (x) => { const r = await st.get(`erown:${x}`); return r ? { id: r.id, node: r.node, dry: r.dry, only: r.only, state: r.state, i: r.i || 0, of: r.order?.length || null } : { id: x }; })) };
  }
  async runOwnerPass() {
    const st = this.storage, q = await st.get("erownq") || [];
    if (!q.length) return;
    const run = await st.get(`erown:${q[0]}`);
    if (!run) { await st.put("erownq", q.slice(1)); return this.runOwnerPass(); }
    // a watchdog: a slice cut off (a deploy) is taken up again from the last owner done
    await st.setAlarm(Date.now() + 18e4);
    const serial = (write) => this.commit(write);
    const save = (r) => st.put(`erown:${r.id}`, r);
    const first = !run.order;
    this.ownerPassActive = true;
    let done;
    try {
      done = await logSpan("event.owner_process", { job_id: run.id }, () => ownerPass(this.env, this.matching(), st, run, { serial, save, deadline: Date.now() + FULL.SLICE_MS,
        // a judging group's verdicts stay in the run (GET ?id=); the pulse has the round lines and every written-up group
        // the feed gets one line per person at the end (passLines), each slice stays in the run (GET ?id=)
        onLine: (text) => this.record({ kind: "room", node: run.node, text }) }), run.logContext);
    } catch (e) { projectLog.error("owner pass", 191, e); done = { ...run, state: "done", err: String(e?.message || e).slice(0, 200), order: run.order || [], active: run.active || [], proposals: run.proposals || [] }; }
    finally { this.ownerPassActive = false; }
    await save(done);
    if (first && !done.auto) await this.record({ kind: "room", node: run.node, text: `全量碰撞：${done.order.length} 位自建 bot 的人，其中 ${done.active.length} 位最近 ${Math.round(ACTIVE_MS / 36e5)} 小时在聊天，先跑他们` });
    if (done.state === "done") {
      await st.put("erownq", (await st.get("erownq") || []).filter((x) => x !== run.id));
      for (const text of passLines(done).slice(0, 200)) await this.record({ kind: "room", node: run.node, text });
      const n = Object.keys(done.got || {}).length;
      if (!done.auto) await this.record({ kind: "room", node: run.node, text: `全量碰撞${done.dry ? "（试跑，未发）" : ""}完成：${done.order.length} 位，${done.proposals.length} 条提议，${n} 人有结果 · ${done.turns} 轮` });
    }
    const more = (await st.get("erownq"))?.length || (await st.get("erq"))?.length;
    // a pass of the room itself may be running beside this one, with its watchdog alarm set: that alarm stays
    if (more) await st.setAlarm(Date.now() + 1e3); else if (!this.activeMembers?.size) await st.deleteAlarm();
  }
  async snapshot() { const st = this.storage; return { queue: await st.get("erq") || [], log: (await st.get("erlog") || []).slice(-20) }; }
}
