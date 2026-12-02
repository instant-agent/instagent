// A gathering someone summons (11-27, the user: "你就是会连接的人可以选邀请，然后别的就空着，其他人就可以被推荐到。这个挑不是必要的。";
// then simpler: "不用空位吧…mutual 的也可以优先…它也不用去填东西，就是一句话…设有多少人都爱设不设，可以设，这样就在mutual里面定着自己发的").
// One line from the owner, a size only if they set one, and whether their Mutuals get it first.
// Joining (11-27, the user: "有很多人报名的情况下，其实就是反选呀…谁来都可以，他也不选，或者就先到先得。我觉得尽量是不要选，如果你要选，
// 你就直接邀约你的 mutual 就好了…summon 可以定向的加人…从你的 mutual 里面定向的加，你也可以从你还没有只是 view 的人里面去定向去邀"):
// nobody screens. Without a size whoever asks is in; with one, first come first served, then a waitlist that moves up
// when someone leaves. Choosing people is the owner's invites only (their Mutuals, or people they viewed).
// One record per gathering, on its own object ("gather|<id>"): who started it, what and when and where, how many, who is
// in, who was invited (connected people only, picked by the owner), who asked to join an open spot, and the small thread
// the members share. Open spots are never filled by the agent reaching out: matching suggests them to people who fit
// (networking), and someone joins at once only when both sides are interested; otherwise the owner lets them in.
// Pure storage: who may do what, and who is told, is decided by the relay around it (index.js).

export const GATHER_MAX = 200;
// a size only when they set one (null: as many as come)
const sizeOf = (x) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= 2 ? Math.min(GATHER_MAX, n) : null; };
export const GATHER_LINES = 300;

// Keep the identity in the delivered text, including digests and restored chat history.
export function gatherInvitation(g, zh) {
  const owner = g.members.find(m => m.pk === g.owner)?.name || g.owner;
  const at = [g.when, g.where].filter(Boolean).join(" · ");
  const count = `${g.members.length}${g.size ? `/${g.size}` : ""}`;
  const line = zh ? `${owner} 邀请你：「${g.title}」${at ? `（${at}）` : ""}，${count} 人。去不去？`
    : `${owner} invites you: "${g.title}"${at ? ` (${at})` : ""}, ${count} in. Going?`;
  return `${line} [[gather:${g.id}]]`;
}

const s = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// Authorize the selection before writing a gathering or sending any invitations.
export async function pickedGatherInvitees(raw, owner, { directory, pair, viewed, mayReach }, { append = false } = {}) {
  if (!Array.isArray(raw)) return { error: "handles" };
  let handles = [...new Set(raw.map(h => String(h || "").replace(/^@/, "").toLowerCase())
    .filter(h => /^[a-z0-9_-]{2,64}$/.test(h) && h !== owner))];
  if (append) handles = handles.slice(0, 50);
  if ((!handles.length && (append || raw.length)) || handles.length > GATHER_MAX) return { error: "handles" };
  const people = [], refused = [];
  let viewedHandles;
  for (const h of handles) {
    if (!await mayReach(h)) { refused.push(h); continue; }
    const c = await pair(h);
    if (c?.state !== "open") {
      viewedHandles ??= new Set((await viewed()).map(x => x.handle));
      if (!viewedHandles.has(h)) { refused.push(h); continue; }
    }
    people.push({ pk: h, name: directory.find(x => x.handle === h)?.name || c?.who?.[h]?.name || h });
  }
  return refused.length ? { error: "not_picked", handles: refused } : { people };
}

const ended = g => !g || g.status === "cancelled" || g.status === "done";
const PROMOTION_ATTEMPTS = 6;
const pending = m => m.promotion && (m.promotion.attempts || 0) < PROMOTION_ATTEMPTS;
const hasRoomAndWaiters = g => !ended(g) && g.asks?.length && (!g.size || g.members.length < g.size);
const admission = (g, pk, rev) => !ended(g) && g.members.find(m => m.pk === pk && m.promotion?.rev === rev);

function fillOpenings(g) {
  const members = new Set(g.members.map(m => m.pk));
  const invited = new Map(g.invited.map(i => [i.pk, i]));
  const at = Date.now();
  g.asks = g.asks.filter(w => {
    if (members.has(w.pk)) return false;
    if (g.size && g.members.length >= g.size) return true;
    members.add(w.pk);
    if (invited.has(w.pk)) invited.get(w.pk).st = "yes";
    g.members.push({ pk: w.pk, name: w.name, at, promotion: { rev: (g.rev || 0) + 1, after: "" } });
    return false;
  });
}

async function wakeBy(storage, due) {
  const alarm = await storage.getAlarm();
  if (alarm == null || due < alarm) await storage.setAlarm(due);
}

export class Gathering {
  constructor(storage, capacityPromotion = () => false) {
    this.storage = storage;
    this.capacityPromotion = capacityPromotion;
  }

  async get() {
    return await this.storage.get("g") || null;
  }

  // o: {id, owner: {pk, name}, title, size?, mutuals_first?, invite: [{pk, name}] (their Mutuals, when first), node}
  async create(o) {
    if (await this.get()) return { error: "exists" };
    const size = sizeOf(o.size);
    const g = { id: o.id, node: o.node || "", owner: o.owner.pk, title: s(o.title, 120), when: s(o.when, 80), where: s(o.where, 120), size, mutuals_first: !!o.mutuals_first, ...o.sim === true ? { sim: true, ...(o.simFor ? { simFor: o.simFor } : {}) } : {}, status: "open",
      members: [{ pk: o.owner.pk, name: s(o.owner.name, 80), at: Date.now() }],
      invited: (o.invite || []).filter((x) => x.pk !== o.owner.pk).slice(0, 200).map((x) => ({ pk: x.pk, name: s(x.name, 80), st: "wait", at: Date.now() })),
      asks: [], at: Date.now(), rev: 1 };
    await this.storage.put("g", g);
    return { g };
  }

  async save(g, storage = this.storage) {
    g.rev = (g.rev || 0) + 1;
    const open = g.size ? g.size - g.members.length : 1;
    if (g.status === "open" && open <= 0) g.status = "full";
    else if (g.status === "full" && open > 0) g.status = "open";
    await storage.put("g", g);
    return g;
  }

  // the owner changes what, when, where or how many (never below who is already in)
  async update(by, o) {
    return this.storage.transaction(async tx => {
      const g = await tx.get("g");
      if (!g) return { error: "none" };
      if (by !== g.owner) return { error: "not_owner" };
      if (ended(g)) return { error: g.status };
      if (o.title != null && s(o.title, 120)) g.title = s(o.title, 120);
      if (o.when != null) g.when = s(o.when, 80);
      if (o.where != null) g.where = s(o.where, 120);
      if (o.size !== undefined) {
        const size = sizeOf(o.size);
        g.size = size ? Math.max(size, g.members.length) : null;
        if (await this.capacityPromotion(g.owner)) {
          // An explicit capacity update can retry a previously exhausted admission.
          for (const m of g.members) if (m.promotion && !pending(m)) {
            delete m.promotion.attempts;
            delete m.promotion.retryAt;
          }
          if (hasRoomAndWaiters(g)) fillOpenings(g);
        }
      }
      if (g.members.some(pending)) await wakeBy(tx, Date.now() + 1000);
      return { g: await this.save(g, tx) };
    });
  }

  // Older versions could leave seats open with a waitlist. Recheck the current record inside
  // the transaction so a new arrival cannot overwrite a concurrent change to the capacity.
  async forAdmission() {
    const g = await this.get();
    if (!hasRoomAndWaiters(g) || !await this.capacityPromotion(g.owner)) return g;
    return this.storage.transaction(async tx => {
      const live = await tx.get("g");
      if (!hasRoomAndWaiters(live)) return live;
      fillOpenings(live);
      await wakeBy(tx, Date.now() + 1000);
      return this.save(live, tx);
    });
  }

  // Process one admission per tick. Earlier members are its peers; anyone joining later connects
  // from their own admission. A key cursor survives removal and the pair object accepts replays.
  async deliverPromotions(effects, limit = 8) {
    const g = await this.get();
    if (ended(g)) return;
    const at = g.members.findIndex(m => pending(m) && !(m.promotion.retryAt > Date.now()));
    if (at < 0) return;
    const { pk, promotion } = g.members[at];
    try {
      await this.deliverSlice(g, at, effects, limit);
    } catch (err) {
      await this.storage.transaction(async tx => {
        const live = await tx.get("g"), m = admission(live, pk, promotion.rev);
        if (!m || m.promotion.after !== promotion.after) return;
        const attempts = (m.promotion.attempts || 0) + 1;
        Object.assign(m.promotion, { attempts, retryAt: Date.now() + 1000 * 2 ** (attempts - 1) });
        await tx.put("g", live);
      });
      throw err;
    }
  }

  async deliverSlice(g, at, { connect, inbox, tell }, limit) {
    const member = g.members[at], mark = member.promotion;
    const peers = g.members.slice(0, at).map(m => m.pk).filter(pk => pk > mark.after).sort();
    let after = mark.after;
    for (const pk of peers.slice(0, limit)) {
      const live = await this.get();
      if (!admission(live, member.pk, mark.rev)) return;
      const peer = live.members.find(m => m.pk === pk);
      if (peer) await connect(live, member, peer);
      after = pk;
    }
    const finished = peers.length <= limit;
    if (finished) {
      const live = await this.get();
      if (!admission(live, member.pk, mark.rev)) return;
      await inbox(live, member.pk);
    }
    const accepted = await this.storage.transaction(async tx => {
      const live = await tx.get("g");
      const m = admission(live, member.pk, mark.rev);
      if (!m || m.promotion.after !== mark.after) return;
      if (finished) delete m.promotion;
      else m.promotion = { rev: mark.rev, after };
      await tx.put("g", live);
      return live;
    });
    // The inbox is durable. Claim the optional channel notification before dispatch so an
    // unknown delivery receipt or an alarm replay cannot send a second message.
    if (finished && accepted) await tell(accepted, member.pk);
  }

  // A promotion tick can wake earlier than the one-hour reminder on the same object.
  async scheduleNext() {
    await this.storage.transaction(async tx => {
      const g = await tx.get("g"), reminder = await tx.get("remind");
      let due = reminder?.due ?? Infinity;
      if (!ended(g)) for (const m of g.members) if (pending(m)) {
        due = Math.min(due, Math.max(Date.now() + 1000, m.promotion.retryAt || 0));
      }
      if (Number.isFinite(due)) await wakeBy(tx, due);
    });
  }

  // an invited person answers: go puts them in (when there is room), not keeps them out
  async answer(pk, act) {
    const g = act === "go" ? await this.forAdmission() : await this.get();
    if (!g) return { error: "none" };
    const inv = g.invited.find((x) => x.pk === pk);
    if (!inv) return { error: "not_invited" };
    if (["cancelled", "done"].includes(g.status)) return { error: g.status };
    if (act === "go") {
      if (g.members.some((m) => m.pk === pk)) return { g, kind: "in", already: true };
      if (g.size && g.members.length >= g.size) return { error: "full" };
      inv.st = "yes";
      if (g.asks?.some(w => w.pk === pk)) g.asks = g.asks.filter(w => w.pk !== pk);
      g.members.push({ pk, name: inv.name, at: Date.now() });
    } else inv.st = "no";
    return { g: await this.save(g), kind: act === "go" ? "in" : "no" };
  }

  // someone asks to join: in while there is room (first come, first served), else on the waitlist; nobody screens
  async ask(who, note) {
    const g = await this.forAdmission();
    if (!g) return { error: "none" };
    if (["cancelled", "done"].includes(g.status)) return { error: g.status };
    if (g.members.some((m) => m.pk === who.pk)) return { g, kind: "in", already: true };
    g.asks ||= [];
    if (g.size && g.members.length >= g.size) {
      if (g.asks.some((x) => x.pk === who.pk)) return { g, kind: "waiting" };
      g.asks.push({ pk: who.pk, name: s(who.name, 80), note: s(note, 200), at: Date.now() });
      return { g: await this.save(g), kind: "waiting" };
    }
    const inv = g.invited.find((x) => x.pk === who.pk);
    if (inv) inv.st = "yes";
    g.asks = g.asks.filter((x) => x.pk !== who.pk);
    g.members.push({ pk: who.pk, name: s(who.name, 80), at: Date.now() });
    return { g: await this.save(g), kind: "in" };
  }

  // the owner invites people they picked (the relay checks each is a Mutual or someone they viewed); new ones only
  async invite(by, people) {
    const g = await this.get();
    if (!g) return { error: "none" };
    if (by !== g.owner) return { error: "not_owner" };
    if (["cancelled", "done"].includes(g.status)) return { error: g.status };
    const added = [];
    for (const x of people || []) {
      if (x.pk === g.owner || g.members.some((m) => m.pk === x.pk)) continue;
      const cur = g.invited.find((i) => i.pk === x.pk);
      if (cur?.st === "wait") continue;
      if (cur) Object.assign(cur, { st: "wait", at: Date.now() }); else g.invited.push({ pk: x.pk, name: s(x.name, 80), st: "wait", at: Date.now() });
      added.push(x.pk);
    }
    if (!added.length) return { g, added };
    return { g: await this.save(g), added };
  }

  // the line read as the facets of the people it is for (the judge's parts: side, must, keywords), for matching to rank on
  // r: {parts, meal} (meal: its food and drink in the owner's words, for the meal check; never a condition on people)
  async setParts(r) {
    const g = await this.get();
    if (!g) return null;
    g.parts = Array.isArray(r?.parts) ? r.parts.slice(0, 4) : [];
    g.meal = String(r?.meal || "").slice(0, 160);
    g.cuisine = String(r?.cuisine || "").slice(0, 120);
    await this.storage.put("g", g);
    return g;
  }

  async leave(pk) {
    const g = await this.get();
    if (!g) return { error: "none" };
    if (["cancelled", "done"].includes(g.status)) return { error: g.status };
    if (pk === g.owner) return { error: "owner" };
    if (!g.members.some((m) => m.pk === pk)) return { error: "not_member" };
    g.members = g.members.filter((m) => m.pk !== pk);
    const inv = g.invited.find((x) => x.pk === pk);
    if (inv) inv.st = "no";
    // the first on the waitlist takes the place
    let moved = null;
    if (g.asks?.length && (!g.size || g.members.length < g.size)) {
      const w = g.asks.shift();
      const invite = g.invited.find(i => i.pk === w.pk);
      if (invite) invite.st = "yes";
      g.members.push({ pk: w.pk, name: w.name, at: Date.now() });
      moved = w.pk;
    }
    return { g: await this.save(g), kind: "left", moved };
  }

  async cancel(by) {
    const g = await this.get();
    if (!g) return { error: "none" };
    if (by !== g.owner) return { error: "not_owner" };
    g.status = "cancelled";
    for (const member of g.members) delete member.promotion;
    await this.storage.delete("remind");
    return { g: await this.save(g), kind: "cancelled" };
  }

  // the members' thread: by is a member's pk, or "agent" for the network's own lines
  async say(by, text) {
    const lines = await this.storage.get("lines") || [], id = (lines.at(-1)?.id || 0) + 1;
    lines.push({ id, by, text: String(text || "").slice(0, 1000), at: Date.now() });
    await this.storage.put("lines", lines.slice(-GATHER_LINES));
    return id;
  }
  async lines(since = 0) {
    return (await this.storage.get("lines") || []).filter((x) => x.id > since);
  }

  // one reminder an hour before a start time that reads as a date
  async armReminder(setAlarm) {
    const g = await this.get(), t = g ? Date.parse(g.when) : NaN;
    if (!g || !Number.isFinite(t) || t - 36e5 <= Date.now() || ["cancelled", "done"].includes(g.status)) { await this.storage.delete("remind"); return null; }
    const due = t - 36e5;
    await this.storage.put("remind", { due, for: t });
    await setAlarm(due);
    return due;
  }
  async reminderDue() {
    const r = await this.storage.get("remind");
    if (!r || r.due > Date.now() + 1e3) return null;
    await this.storage.delete("remind");
    return r;
  }
}

// what one person sees of a gathering: names, never anyone's contact; asks only to the owner
export function gatherView(g, me) {
  if (!g) return null;
  const role = g.owner === me ? "owner" : g.members.some((m) => m.pk === me) ? "member" : g.invited.some((x) => x.pk === me && x.st === "wait") ? "invited" : (g.asks || []).some((x) => x.pk === me) ? "waiting" : null;
  const P = (x) => ({ handle: x.pk.startsWith("c:") ? null : x.pk, name: x.name });
  const base = { id: g.id, line: g.title, title: g.title, when: g.when, where: g.where, size: g.size, status: g.status, owner: g.owner, owner_name: g.members.find((m) => m.pk === g.owner)?.name || g.owner, mine: role, count: g.members.length, open: g.size ? Math.max(0, g.size - g.members.length) : null, mutuals_first: !!g.mutuals_first };
  // someone it was suggested to sees what it is and how many are in, not who (the members did not choose to be shown)
  if (!role) return base;
  return { ...base, members: g.members.map(P), invited: g.invited.map((x) => ({ ...P(x), st: x.st })),
    waitlist: (g.asks || []).map((x) => ({ ...P(x), ...role === "owner" && x.note ? { note: x.note } : {} })) };
}
