// The director of one person's simulation (11-27 design "Staging network simulator" v4, §1, §3, §4). One per person in
// simulation mode, in its own object (ContactThread "simdir|<handle>", storage "simdir"), woken by an alarm.
//
// It holds the person's story and nothing of the network's working: a beat only decides WHEN something happens and WHO
// does it. How it happens is the relay's own paths, through `deps` (index.js simDeps): a request to meet is
// connKnockSend, an answer connAnswer, a line connTell, a dinner the gathering routes, suggestions the matching job.
// So what the person sees is what the real code does with a network that moves.
//
// The opening: five real minutes, one beat every 25-30 s, from joining (two days before the conference) to the evening
// of conference day one. The line is fixed; who appears and what they say is not: the cast is the person's circle (the
// prebuilt accounts nearest to their profile, sim-persona.js circleOf), each acting by its own parameters, and each
// speaking in its own bot's voice from its own material (one model call, only when it speaks to this person).
// A beat waits while the person is typing or being answered: the clock runs at real speed then, and jumps after.
// What the person did first (asked to meet someone, started a dinner) the story does not do again in their place.
//
// After the opening it follows them: a request they sent is answered (accept, decline or silence, by the account's own
// parameters), a yes of theirs gets a first line, a line of theirs an answer; a get-together of theirs is answered by
// the accounts they invited and joined by a few who fit; some of the accounts a search showed them, or whose card they
// opened, come to them. Whatever they start is picked up within seconds, one account after another (REACT_MS), and the
// story's clock goes on to the account's own time as it happens (11-29, the user's walk of peng.neu.rip: a Summon, a
// search and a knock of their own stood still, "现在只有导演自己安排的那几步会动").
// The background: while they are around, about a fifth of their circle is astir among itself (sim-persona.js astir):
// accounts connect with each other, no words and no model; and now and then one they know goes to something real on
// the programme (a session, a side event at the story's hour) with a few of those and asks them along.
//
// Limits: a simulated account reaches only this person (they are in simulation mode: simReach, asked every tick); only
// unclaimed prebuilt accounts act (simActor), and one that someone plays (it has a chat of its own) is left alone;
// spending is counted per person and per day and the director stops at the cap; SIM_DIRECTOR off stops everything.
import { simAt, simWhen, clockNow } from './sim-clock.js';
import { personaOf, reactTo, reachesOut, hosts, astir, seed01 } from './sim-persona.js';

export const DIRECTOR = {
  BEAT_MS: 27e3,        // between two beats of the opening (25-30 s)
  IDLE_MS: 12e3,        // the person silent this long before a beat goes (10-15 s)
  TICK_MS: 4e3,         // how often it looks during the opening
  FOLLOW_TICK_MS: 15e3, // and after it
  FOLLOW_IDLE_MS: 6e4,  // after the opening the clock jumps only when they were idle this long
  SLEEP_MS: 30 * 6e4,   // nothing from them this long: it stops looking until they write again
  REACT_MS: [8e3, 16e3],   // what they start is picked up this long after the one before it
  REACT_TICK_MS: 5e3,      // how often it looks while something is due
  FOUND_HOUR: 4,           // of the accounts they found, at most this many come to them in an hour
  BG_MS: 2 * 6e4,          // one round of the background this often, while they were here in the last BG_AROUND_MS
  BG_AROUND_MS: 10 * 6e4, BG_MAX: 30, BG_EVENT_EVERY: 3,   // every third round is something on the programme
  CIRCLE: 40,
  CAP_PERSON: 5, CAP_DAY: 30,                       // dollars
  COST: { speak: 0.012, hi: 0.02, match: 0.3, card: 0.03 },   // what each kind of call is counted as
};

// The opening. at: real seconds from the start; day/time: the story's moment on the venue's clock; tag: the label's word
export const BEATS = [
  { id: "first",   at: 20,  day: -2, time: "10:30", tag: { zh: "", en: "" } },
  { id: "asked",   at: 45,  day: -2, time: "13:00", tag: { zh: "", en: "" } },
  { id: "taken",   at: 70,  day: -2, time: "16:00", tag: { zh: "", en: "" } },
  { id: "more",    at: 95,  day: -2, time: "21:00", tag: { zh: "晚上", en: "evening" } },
  { id: "morning", at: 120, day: -1, time: "09:00", tag: { zh: "", en: "" } },
  { id: "arrive",  at: 150, day: -1, time: "19:00", tag: { zh: "到达", en: "arrival" } },
  { id: "venue",   at: 180, day: 1,  time: "08:30", tag: { zh: "进场", en: "doors" } },
  { id: "lunch",   at: 210, day: 1,  time: "12:00", tag: { zh: "午休", en: "lunch" } },
  { id: "tonight", at: 240, day: 1,  time: "16:00", tag: { zh: "", en: "" } },
  { id: "table",   at: 270, day: 1,  time: "18:30", tag: { zh: "晚上", en: "evening" } },
  { id: "follow",  at: 300, day: 1,  time: "19:00", tag: { zh: "", en: "" } },
];

// ---- what an account is told when it speaks (its own bot answers, in its own voice, from its own material) ----
const who = (p) => `${p.name}${p.aff ? ` (${p.aff})` : ""}: ${String(p.blurb || "").slice(0, 600)}`;
const lang = (zh) => zh ? "Write in 简体中文." : "Write in English.";
const RULES = "Speak as yourself, first person, the way you would type it to a peer. Only what your own material supports: never invent a paper, a result, a job, a place you are staying or a plan you do not have. No greeting formula, no sign-off, no mention of being an agent or a bot. You are the writer and the person described above is the one you write to: address them as you, never write your own name or @handle, and never word it as a third person asking to meet you. No source marks like [S1].";
export const SAY = {
  // the note that goes with a request to meet them
  note: (me, when, zh) => `[Not a question from a visitor: you are reaching out yourself.] It is ${when}. You would like to meet this person at the conference:\n${who(me)}\nWrite the note that goes with your request to meet them: one or two sentences, concrete about what in your own work or interests makes you want to talk to them. ${RULES} ${lang(zh)} Only the note.`,
  // a note that is a concrete question for them
  ask: (me, when, zh) => `[Not a question from a visitor: you are reaching out yourself.] It is ${when}. You looked at this person's profile and want to ask them something specific:\n${who(me)}\nWrite the note that goes with your request to meet them: one sentence on why, then ONE concrete question about their work that you would really want answered. ${RULES} ${lang(zh)} Only the note.`,
  // a note from someone who came through a person they both know
  via: (me, friend, when, zh) => `[Not a question from a visitor: you are reaching out yourself.] It is ${when}. ${friend} is connected with you and with this person, and you noticed them through ${friend}:\n${who(me)}\nWrite the note that goes with your request to meet them: one or two sentences, saying you came across them through ${friend} and what you would like to talk about. ${RULES} ${lang(zh)} Only the note.`,
  // the next line after they took your request: it builds on the note, never repeats it
  taken: (me, mine, when, zh) => `[Not a question from a visitor: you are writing to someone who just accepted your request to meet.] It is ${when}. They are:\n${who(me)}\nThe note you sent with your request: "${String(mine)}"\nThey accepted. Write your next message to them: one or two sentences that go on from the note (a concrete next step, or the one thing you would ask first). Do not say the note again. ${RULES} ${lang(zh)}`,
  // the first line after they connected
  open: (me, their, when, zh) => `[Not a question from a visitor: you are writing to someone you just connected with.] It is ${when}. You are now connected with:\n${who(me)}\n${their ? `What they wrote to you: "${String(their).slice(0, 400)}"\n` : ""}Write your first message to them: one or two sentences, ${their ? "answering what they wrote and " : ""}asking one concrete thing about their work. ${RULES} ${lang(zh)} Only the message.`,
  // an answer to what they just wrote
  reply: (me, lines, when, zh) => `[Not a question from a visitor: this is your own conversation with someone you are connected with.] It is ${when}. You are talking with:\n${who(me)}\nThe conversation so far (oldest first):\n${lines}\nWrite your next message: one to three sentences, answering their last message. ${RULES} ${lang(zh)} Only the message.`,
  // the morning before the conference
  morning: (me, when, city, zh) => `[Not a question from a visitor: this is your own conversation with someone you are connected with.] It is ${when}, the day before the conference${city ? ` in ${city}` : ""}. You are connected with:\n${who(me)}\nWrite a short message to them: that you will be at the conference${city ? ` in ${city}` : ""}, and one thing you would like to do or talk about with them there. ${RULES} ${lang(zh)} Only the message.`,
  // the first morning at the venue
  venue: (me, when, zh) => `[Not a question from a visitor: this is your own conversation with someone you are connected with.] It is ${when}, the first morning of the conference. You are connected with:\n${who(me)}\nWrite a short message to them: what you are going to this morning or where your own work is shown (only if your material says), and that you would be glad to meet in person today. ${RULES} ${lang(zh)} Only the message.`,
  // one line for a get-together they are calling: what it is, in a few words
  gather: (what, when, zh) => `[Not a question from a visitor: you are calling a few people together yourself.] It is ${when}. ${what} Write the one line that names it, at most 12 words, as you would post it (no time, no place: those are set separately). ${lang(zh)} Only the line.`,
  // a line in a get-together's own thread
  table: (title, lines, when, zh) => `[Not a question from a visitor: this is the thread of a get-together you are in.] It is ${when}. The get-together: "${title}".\n${lines ? `Said so far:\n${lines}\n` : ""}Write one short line for the thread, about when or where suits you or what you are looking forward to. ${RULES} ${lang(zh)} Only the line.`,
};
// "Sun 12/6 13:00, two days before the conference" for the prompts
export function whenWords(days, v) {
  const w = simWhen(days, v), wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w.wd];
  return `${wd} ${+w.date.slice(5, 7)}/${+w.date.slice(8, 10)} ${w.hhmm} ${days.city || "venue"} time (${w.day < 0 ? `${-w.day} day${w.day === -1 ? "" : "s"} before the conference` : `conference day ${w.day}`})`;
}

// ---- the cast: who of the circle does what, by their own parameters ----
// circle: [{handle, fit, sameCity}] nearest first; ps: Map handle -> persona; used: Set of handles that already acted
function pick(circle, ps, used, n, test = () => true) {
  const out = [];
  for (const c of circle) { if (out.length >= n) break; const p = ps.get(c.handle); if (p && !used.has(c.handle) && test(p, c)) out.push(c.handle); }
  return out;
}
// The cast of the opening, chosen once at the start. me: the person's handle
export function castOf(me, circle, ps) {
  const used = new Set(), take = (n, test) => { const hs = pick(circle, ps, used, n, test); hs.forEach((h) => used.add(h)); return hs; };
  const keen = (p, c) => reachesOut(p, me, c);
  const cast = {
    asked: take(2, keen),                                  // the two who ask to meet them first
    taker: take(1, (p, c) => c.fit > 0.4)[0] || null,       // the one who takes their request, or comes with a question
    alike: take(1, keen)[0] || null,                         // the same direction
    hiring: take(1, (p) => !!p.offering)[0] || null,         // one who offers something (hiring, mentoring, compute)
    host: null, guests: [], via: null, tonight: [], table: [],
  };
  // the host of the dinner the evening before: of those they will know by then, the readiest to call people together
  const known = [...cast.asked, cast.taker, cast.alike].filter(Boolean);
  cast.host = known.find((h) => hosts(ps.get(h), "eve")) || known[0] || null;
  cast.guests = take(2, (p, c) => c.sameCity || c.fit > 0.3);
  cast.via = take(1, keen)[0] || null;                       // the one who comes at lunch through someone they know
  cast.tonight = take(3, keen);                              // the three asking about the evening at once
  cast.table = take(2, () => true);                          // two more at the evening's table
  for (const k of ["asked", "guests", "tonight", "table"]) if (cast[k].length === 0) cast[k] = take(k === "tonight" ? 3 : 2, () => true);
  return cast;
}

// ---- the director's state ----
export function directorNew({ h, contact, node, zh, real }) {
  return { h, contact, node, zh: !!zh, t0: real, i: 0, lastBeat: real, circle: [], cast: null, known: [], gathers: {}, pending: [], seen: {}, spend: 0, log: [], follow: false, lastIn: real, wake: real };
}
// their time at this moment (D.now: the real clock; a test's fake clock otherwise)
const vOf = (ctx) => clockNow(ctx.clock, ctx.D.now ? ctx.D.now() : ctx.real);
const NO_TAG = { zh: "", en: "" };
const logAdd = (S, e) => { S.log = [...S.log || [], e].slice(-200); };

// One look. S: the state; D: deps (see index.js simDeps); real: Date.now(). Returns the state and when to look again
// (ms, or null to sleep until they write).
export async function directorTick(S, D, real = Date.now()) {
  // the switches, asked every time
  if (!await D.enabled()) return { S, next: null, why: "off" };
  const clock = await D.clock(S.h);
  if (!clock?.on) return { S, next: null, why: "still" };
  if (S.spend >= DIRECTOR.CAP_PERSON) { if (!S.capped) { S.capped = "person"; logAdd(S, { at: real, v: clockNow(clock, real), beat: "cap", note: `stopped at $${S.spend.toFixed(2)} for this person` }); } return { S, next: null, why: "cap" }; }
  if (await D.spentToday() >= DIRECTOR.CAP_DAY) { if (!S.capped) { S.capped = "day"; logAdd(S, { at: real, v: clockNow(clock, real), beat: "cap", note: "stopped at the day's cap" }); } return { S, next: null, why: "cap-day" }; }
  const days = await D.days(S.node), idle = await D.idle(S.contact);
  if (idle.inAt > S.lastIn) S.lastIn = idle.inAt;
  const quiet = !idle.busy && real - Math.max(S.lastIn, idle.inAt || 0) >= (S.follow ? 0 : DIRECTOR.IDLE_MS);
  const ctx = { S, D, days, real, clock, spend: async (kind, n = 1) => { const c = (DIRECTOR.COST[kind] || 0) * n; S.spend += c; await D.spent(c); } };

  // someone with nothing of their own yet (a guest who has not said or given anything): nobody comes to them, since a
  // note could only be about their name; the story waits at its start and begins when they have material (11-29,
  // task 1.4: "新邀请还没给任何资料，敲门的人已经在说…")
  if (!S.cast && (await D.person(S.h))?.material === false) {
    if (!S.waiting) { S.waiting = true; logAdd(S, { at: real, v: clockNow(clock, real), beat: "wait", note: "nothing of their own yet: the story starts when they have material" }); }
    S.t0 = real; S.lastBeat = real;
    return real - S.lastIn > DIRECTOR.SLEEP_MS ? { S, next: null, why: "asleep" } : { S, next: DIRECTOR.FOLLOW_TICK_MS, why: "no-material" };
  }
  // the cast, once
  if (!S.cast) {
    const { circle, personas } = await D.circle(S.h, DIRECTOR.CIRCLE);
    S.circle = circle; S.personas = Object.fromEntries(personas);
    S.cast = castOf(S.h, circle, new Map(personas));
    logAdd(S, { at: real, v: clockNow(clock, real), beat: "cast", note: `${circle.length} in the circle`, who: Object.values(S.cast).flat().filter(Boolean) });
    // suggestions start being made now, so the first ones are there by the first beat
    await act(ctx, "match", null, () => D.match(S.node, S.h, circle.slice(0, 12).map((c) => c.handle)), "match");
  }

  if (!S.follow) {
    const b = BEATS[S.i];
    // a beat goes when its time has come, the last one is a while ago and they are not in the middle of something
    // (a tap on the label, S.skip, brings the next one at once)
    if (b && (S.skip || real - S.t0 >= b.at * 1e3 && real - S.lastBeat >= (S.i ? DIRECTOR.BEAT_MS - 2e3 : 0) && quiet)) {
      if (S.skip) { S.t0 = Math.min(S.t0, real - b.at * 1e3); S.skip = false; }
      await D.clockTo(S.h, { to: { day: b.day, at: b.time }, beat: b.tag });
      ctx.clock = await D.clock(S.h);
      await beat(ctx, b).catch((e) => logAdd(S, { at: real, v: vOf(ctx), beat: b.id, error: String(e?.message || e).slice(0, 200) }));
      S.i++; S.lastBeat = real;
      if (b.id === "follow") S.follow = true;
    }
    await follow(ctx, false).catch((e) => logAdd(S, { at: real, beat: "follow", error: String(e?.message || e).slice(0, 200) }));
    return { S, next: DIRECTOR.TICK_MS };
  }
  // after the opening: only what they do moves the network (a tap on the label: on to the next thing due, or an hour)
  const tap = !!S.skip; S.skip = false;
  if (tap && !S.pending.length) { await D.clockTo(S.h, { skip_min: 60, beat: NO_TAG }); ctx.clock = await D.clock(S.h); }
  ctx.busy = !!idle.busy;
  await follow(ctx, tap || real - S.lastIn >= DIRECTOR.FOLLOW_IDLE_MS && !idle.busy).catch((e) => logAdd(S, { at: real, beat: "follow", error: String(e?.message || e).slice(0, 200) }));
  if (!idle.busy && real - S.lastIn < DIRECTOR.BG_AROUND_MS) await background(ctx).catch((e) => logAdd(S, { at: real, beat: "background", error: String(e?.message || e).slice(0, 200) }));
  if (real - S.lastIn > DIRECTOR.SLEEP_MS && !S.pending.length) return { S, next: null, why: "asleep" };
  return { S, next: S.pending.length ? DIRECTOR.REACT_TICK_MS : DIRECTOR.FOLLOW_TICK_MS };
}

// one action through a real path, written on the timeline with what came back
async function act(ctx, beatId, bot, run, mech, cost = null) {
  const { S, D, real } = ctx, t = Date.now();
  // an account someone plays, or that was claimed or built on meanwhile, is left alone
  if (bot && !await D.mayAct(bot, S.node)) { logAdd(S, { at: real, v: vOf(ctx), beat: beatId, who: [bot], mech, out: "left alone (claimed, built or played)" }); return null; }
  let out, error;
  try { out = await run(); } catch (e) { error = String(e?.message || e).slice(0, 200); }
  if (cost) await ctx.spend(cost);
  logAdd(S, { at: real, v: vOf(ctx), beat: beatId, ...bot ? { who: [bot] } : {}, mech, ms: Date.now() - t, ...error ? { error } : { out: typeof out === "string" ? out.slice(0, 160) : out ?? null } });
  await D.pulse({ kind: "conn", who: S.h, sim: beatId, mech, bot: bot || "", v: vOf(ctx) }).catch(() => {});
  return error ? null : out ?? true;
}
// what an account says: its own bot's answer to the prompt, or nothing when it has nothing
async function speak(ctx, beatId, bot, prompt) {
  const text = await act(ctx, beatId, bot, async () => String(await ctx.D.speak(bot, prompt) || "").replace(/\s*\[S\d+\]/g, "").trim().replace(/^["“]|["”]$/g, ""), "speak", "speak");
  return typeof text === "string" && text.length > 3 ? text : "";
}
const meOf = async (ctx) => ctx.me ||= await ctx.D.person(ctx.S.h);
const whenOf = (ctx) => whenWords(ctx.days, vOf(ctx));
async function knock(ctx, beatId, bot, prompt) {
  if (!bot || ctx.S.known.includes(bot) || ctx.S.seen[`k:${bot}`]) return false;
  const note = await speak(ctx, beatId, bot, prompt);   // passed on as written, whole (connection.js NOTE_GUARD)
  if (!note) return false;
  ctx.S.seen[`k:${bot}`] = 1;
  return !!await act(ctx, beatId, bot, () => ctx.D.knock(bot, ctx.S.h, note, ctx.S.zh), "knock");
}
async function say(ctx, beatId, bot, prompt) {
  const text = await speak(ctx, beatId, bot, prompt);
  return text ? !!await act(ctx, beatId, bot, () => ctx.D.say(bot, ctx.S.h, text, ctx.S.zh), "say") : false;
}

// ---- the beats ----
async function beat(ctx, b) {
  const { S, D } = ctx, C = S.cast, me = await meOf(ctx), when = whenOf(ctx), zh = S.zh;
  const conn = await D.conns(S.h);   // their own log: who they asked, who asked them, who is connected
  S.known = conn.filter((x) => x.state === "open" && !x.kind).map((x) => x.other);
  const mine = conn.filter((x) => !x.kind && x.dir === "out" && x.state === "wait").map((x) => x.other);
  switch (b.id) {
    case "first":
      // the first suggestions were asked for at the start and come by the pace of cards; nothing is pushed in their place
      S.log.push({ at: ctx.real, v: vOf(ctx), beat: b.id, mech: "match", out: "suggestions come from the matching run started at the cast" });
      break;
    case "asked":
      for (const h of C.asked) await knock(ctx, b.id, h, SAY.note(me, when, zh));
      break;
    case "taken": {
      // someone they asked takes it and writes first; when they asked nobody, someone comes with a question
      const asked = mine.find((h) => S.personas[h]);
      if (asked) { await answer(ctx, b.id, asked, "accept"); break; }
      await knock(ctx, b.id, C.taker, SAY.ask(me, when, zh));
      break;
    }
    case "more":
      await act(ctx, b.id, null, () => D.match(S.node, S.h, S.circle.slice(12, 30).map((c) => c.handle)), "match", "match");
      await knock(ctx, b.id, C.alike, SAY.note(me, when, zh));
      await knock(ctx, b.id, C.hiring, SAY.note(me, when, zh));
      break;
    case "morning":
      // overnight: those connected with them wrote
      for (const h of S.known.filter((x) => S.personas[x]).slice(0, 2)) await say(ctx, b.id, h, SAY.morning(me, when, S.personas[h].city || ctx.days.city, zh));
      break;
    case "arrive": {
      // dinner the evening before: the host with them and two more
      const host = S.known.includes(C.host) ? C.host : S.known.find((x) => S.personas[x]) || null;
      if (!host) { S.log.push({ at: ctx.real, v: vOf(ctx), beat: b.id, left: "gathering", out: "nobody connected with them yet: no dinner" }); break; }
      const guests = C.guests.filter((g) => g !== host && g !== S.h);
      for (const g of guests) await act(ctx, b.id, g, () => D.link(host, g), "background");
      const line = await speak(ctx, b.id, host, SAY.gather(`People are arriving in ${ctx.days.city || "town"} tonight and you want dinner with a few of them before the conference starts, among them ${me.name}.`, when, zh));
      const gid = line ? await act(ctx, b.id, host, () => D.gatherNew(host, { line, when: zh ? "今晚 19:30" : "Tonight 19:30", where: "", size: 4, invite: [S.h, ...guests] }), "gathering") : null;
      if (typeof gid === "string") { S.gathers[gid] = { by: host, beat: b.id, title: line }; for (const g of guests) await act(ctx, b.id, g, () => D.gatherDo(g, gid, "go"), "gathering"); }
      break;
    }
    case "venue":
      for (const h of S.known.filter((x) => S.personas[x]).slice(0, 2)) await say(ctx, b.id, h, SAY.venue(me, when, zh));
      break;
    case "lunch": {
      // someone they talked with wants to meet by the posters; someone new comes through a person they know
      const friend = S.known.find((x) => S.personas[x]);
      if (friend) {
        const line = await speak(ctx, b.id, friend, SAY.gather(`It is the lunch break and you want to meet ${me.name} in person by the posters for a few minutes.`, when, zh));
        const gid = line ? await act(ctx, b.id, friend, () => D.gatherNew(friend, { line, when: zh ? "今天 12:30" : "Today 12:30", where: zh ? "海报区" : "Poster hall", size: 3, invite: [S.h] }), "gathering") : null;
        if (typeof gid === "string") S.gathers[gid] = { by: friend, beat: b.id, title: line };
        if (C.via && C.via !== friend) { await act(ctx, b.id, C.via, () => D.link(friend, C.via), "background"); await knock(ctx, b.id, C.via, SAY.via(me, S.personas[friend].name, when, zh)); }
      } else await knock(ctx, b.id, C.via, SAY.note(me, when, zh));
      break;
    }
    case "tonight":
      // several ask at once: the requests arrive together and go to them as one message (digest.js merge)
      await Promise.all(C.tonight.map((h) => knock(ctx, b.id, h, SAY.note(me, when, zh))));
      break;
    case "table": {
      // the evening is set: a table of five with them, time and place said in its thread
      const host = S.known.find((x) => S.personas[x] && hosts(S.personas[x], "night")) || S.known.find((x) => S.personas[x]) || null;
      if (!host) { S.log.push({ at: ctx.real, v: vOf(ctx), beat: b.id, left: "gathering", out: "nobody connected with them yet: no table" }); break; }
      const others = [...new Set([...S.known.filter((x) => S.personas[x] && x !== host), ...C.table])].filter((x) => x !== host).slice(0, 3);
      for (const g of others) await act(ctx, b.id, g, () => D.link(host, g), "background");
      const line = await speak(ctx, b.id, host, SAY.gather(`The first day of the conference is over and you want a table for dinner tonight with ${me.name} and a few others.`, when, zh));
      const gid = line ? await act(ctx, b.id, host, () => D.gatherNew(host, { line, when: "", where: "", size: 5, invite: [S.h, ...others] }), "gathering") : null;
      if (typeof gid !== "string") break;
      S.gathers[gid] = { by: host, beat: b.id, title: line };
      for (const g of others) await act(ctx, b.id, g, () => D.gatherDo(g, gid, "go"), "gathering");
      const first = others[0] && await speak(ctx, b.id, others[0], SAY.table(line, "", when, zh));
      if (first) await act(ctx, b.id, others[0], () => D.gatherDo(others[0], gid, "say", first), "gathering");
      await act(ctx, b.id, host, () => D.gatherSet(host, gid, { when: zh ? "今晚 19:30" : "Tonight 19:30", where: "" }), "gathering");
      break;
    }
    case "follow":
      S.log.push({ at: ctx.real, v: vOf(ctx), beat: b.id, out: "the opening is over: from here only what they do moves the network" });
      break;
  }
}

// an account's answer to their request: accept (and write first), decline, or nothing
async function answer(ctx, beatId, bot, how) {
  const { S, D } = ctx, me = await meOf(ctx);
  if (how === "silent") { S.log.push({ at: ctx.real, v: vOf(ctx), beat: beatId, who: [bot], mech: "knock", out: "no answer (their own choice)" }); return; }
  const r = await act(ctx, beatId, bot, () => D.answer(bot, S.h, how, S.zh), how === "accept" ? "accept" : "decline", how === "accept" ? "hi" : null);
  if (!r || how !== "accept") return;
  S.known = [...new Set([...S.known, bot])];
  const their = (await D.lines(S.h, bot).catch(() => [])).filter((x) => x.by === S.h).at(-1)?.text || (await D.conns(S.h)).find((x) => x.other === bot)?.note || "";
  await say(ctx, beatId, bot, SAY.open(me, their, whenOf(ctx), S.zh));
}

// ---- following them ----
// jump: they were idle long enough for the clock to go to the next thing that is due
async function follow(ctx, jump) {
  const { S, D, real } = ctx, conn = await D.conns(S.h);
  let v = vOf(ctx);
  S.known = conn.filter((x) => x.state === "open" && !x.kind).map((x) => x.other);
  // at: the story's moment the account would act by its own parameters; real: when it does, seconds after the one before
  // it, since the person is waiting for it (after the opening: during it the beats move the clock, hours every half
  // minute, and what is due comes with them)
  const soon = () => (S.soon = Math.max(S.soon || 0, real) + DIRECTOR.REACT_MS[0] + Math.round(seed01(`rt:${S.h}:${S.pending.length}:${real}`) * (DIRECTOR.REACT_MS[1] - DIRECTOR.REACT_MS[0])));
  const has = (k) => S.pending.some((p) => p.k === k), due = (k, bot, kind, min, extra = {}) => { if (!has(k) && !S.seen[k]) S.pending.push({ k, bot, kind, at: v + min * 6e4, ...S.follow ? { real: soon() } : {}, ...extra }); };
  // an account's parameters: of their circle, or a simulated one outside it that they turned to (asked once); null: a
  // real person, never the director's business
  const personaFor = async (h) => { if (S.personas[h]) return S.personas[h]; if (!h || S.seen[`np:${h}`]) return null; const p = await D.persona?.(h, S.node).catch(() => null) || null; if (p) S.personas[h] = p; else S.seen[`np:${h}`] = 1; return p; };
  const fitOf = (h) => { const c = S.circle.find((y) => y.handle === h); return { fit: c?.fit ?? 0.5, sameCity: !!c?.sameCity }; };
  for (const x of conn) {
    if (x.kind === "gather") {
      // a get-together of their own (a Summon)
      // (one they called before this run began is not something they just started: a reset leaves their own
      // get-together to them, and the run after it does not fill it again)
      if (x.dir === "out" && x.state === "open" && !S.gathers[x.gid] && !(x.at && x.at < S.t0)) {
        const g = await D.gather?.(x.gid).catch(() => null) || { invited: [], members: [], size: 0 };
        // the accounts they invited answer, each by its own parameters: coming, not coming, or nothing
        let i = 0;
        for (const pk of g.invited || []) {
          const p = await personaFor(pk); if (!p) continue;
          const r = reactTo(p, S.h, fitOf(pk));
          due(`gi:${x.gid}:${pk}`, pk, r.act === "accept" ? "go" : r.act === "decline" ? "not" : "pass", 5 + i++ * 8, { gid: x.gid, title: x.name || "" });
        }
        // and a few who fit ask to join while there is room: the nearest first, so a call with nobody picked is not
        // left alone ("有人一起饭么" got 0 people)
        if (!S.seen[`g:${x.gid}`]) {
          S.seen[`g:${x.gid}`] = 1;
          const taken = new Set([...(g.invited || []), ...(g.members || [])]), room = g.size ? Math.max(0, g.size - taken.size) : 3;
          const pool = S.circle.filter((c) => S.personas[c.handle] && !taken.has(c.handle));
          const keen = pool.filter((c) => astir(c.handle, `g:${x.gid}`, 0.35));
          const guests = [...new Set([...keen, ...pool])].slice(0, Math.min(room, Math.max(2, Math.min(3, keen.length))));
          guests.forEach((c, j) => due(`gj:${x.gid}:${c.handle}`, c.handle, "join", 10 + (i + j) * 12, { gid: x.gid, title: x.name || "" }));
        }
      }
      continue;
    }
    const p = await personaFor(x.other);
    if (!p) continue;   // a real person: never the director's business
    // a request they sent to an account: answered after that account's own time
    if (x.dir === "out" && x.state === "wait") { const r = reactTo(p, S.h, fitOf(x.other)); due(`a:${x.other}`, x.other, r.act, r.afterMin); }
    // connected: a line of theirs still unanswered gets an answer; a fresh yes of theirs gets a first line
    if (x.state === "open") {
      const ls = await D.lines(S.h, x.other).catch(() => []), last = ls.at(-1);
      if (last && last.by === S.h) due(`r:${x.other}:${last.id}`, x.other, "reply", Math.max(2, Math.round(p.reply[0] / 3)));
      else if (!ls.some((l) => l.by === x.other)) due(`o:${x.other}`, x.other, "open", 2);
    }
  }
  // the accounts they found: of those a search showed them, or whose card they opened, since the last look, some come
  // to them (their own choice, more likely when the card was opened), a few an hour at most
  // (only what they looked for or looked at: the network's own suggestions put in front of them are not people they
  // found, and they took the hour's few places before a search's people could come, 11-29 browser walk; the newest
  // search first, opened cards ahead of the rest)
  const seenAt = S.vAt || S.t0, rows = (await D.viewed?.(S.h).catch(() => []) || []).filter((r) => r.at > seenAt && r.handle && (r.opened || r.query));
  if (rows.length) {
    S.vAt = Math.max(...rows.map((r) => r.at));
    S.found = (S.found || []).filter((t) => real - t < 36e5);
    const met = new Set(conn.map((x) => x.other));
    for (const r of rows.sort((a, b) => (b.opened ? 1 : 0) - (a.opened ? 1 : 0) || b.at - a.at).slice(0, 12)) {
      if (S.found.length >= DIRECTOR.FOUND_HOUR) break;
      if (met.has(r.handle) || S.seen[`k:${r.handle}`] || has(`f:${r.handle}`) || S.seen[`f:${r.handle}`]) continue;
      const p = await personaFor(r.handle); if (!p) continue;
      const f = fitOf(r.handle);
      if (!reachesOut(p, S.h, { fit: Math.min(1, f.fit + (r.opened ? 0.35 : 0.1)) })) { S.seen[`f:${r.handle}`] = 1; continue; }
      due(`f:${r.handle}`, r.handle, "found", 20); S.found.push(real);
    }
  }
  if (!S.pending.length) return;
  // idle long enough: the clock goes to the next thing due
  const first = Math.min(...S.pending.map((p) => p.at));
  if (jump && first > v) { await D.clockTo(S.h, { skip_min: Math.ceil((first - v) / 6e4), beat: NO_TAG }); ctx.clock = await D.clock(S.h); v = vOf(ctx); }
  // what goes now: its moment came, in the story or for the person waiting; not while they type or are being answered
  S.pending.sort((a, b) => (a.real || Infinity) - (b.real || Infinity) || a.at - b.at);
  const now = ctx.busy ? [] : S.pending.filter((p) => p.at <= v || p.real && p.real <= real).slice(0, 3);
  if (!now.length) return;
  // A profile lookup loads the full directory. Keep it out of idle polls and before consuming any due work.
  const me = await meOf(ctx);
  S.pending = S.pending.filter((p) => !now.includes(p));
  for (const p of now) {
    S.seen[p.k] = 1;
    // the story's clock goes on to the account's own time
    if (p.at > v) { await D.clockTo(S.h, { skip_min: Math.ceil((p.at - v) / 6e4), beat: NO_TAG }); ctx.clock = await D.clock(S.h); v = vOf(ctx); }
    if (p.kind === "found") await knock(ctx, "follow", p.bot, SAY.note(me, whenOf(ctx), S.zh));
    else if (p.kind === "go" || p.kind === "not") {
      await act(ctx, "follow", p.bot, () => D.gatherDo(p.bot, p.gid, p.kind), "gathering");
      if (p.kind === "go" && seed01(`gs:${p.gid}:${p.bot}`) < 0.35) { const line = await speak(ctx, "follow", p.bot, SAY.table(p.title, "", whenOf(ctx), S.zh)); if (line) await act(ctx, "follow", p.bot, () => D.gatherDo(p.bot, p.gid, "say", line), "gathering"); }
    } else if (p.kind === "pass") S.log.push({ at: real, v, beat: "follow", who: [p.bot], mech: "gathering", out: "no answer to the invitation (their own choice)" });
    else if (p.kind === "accept" || p.kind === "decline" || p.kind === "silent") await answer(ctx, "follow", p.bot, p.kind);
    else if (p.kind === "open" || p.kind === "reply") {
      // what they wrote meanwhile is answered, never talked past: a first line that was due when they wrote becomes
      // the answer (11-29, in the browser: asked "are you at the venue on day one?", the account opened with its own
      // question again), and one answer covers both
      const ls = await D.lines(S.h, p.bot).catch(() => []), last = ls.at(-1), wrote = last && last.by === S.h;
      if (wrote) S.seen[`r:${p.bot}:${last.id}`] = 1;
      S.pending = S.pending.filter((q) => !(q.bot === p.bot && (q.kind === "open" || q.kind === "reply")));
      if (wrote) await say(ctx, "follow", p.bot, SAY.reply(me, ls.slice(-8).map((l) => `${l.by === S.h ? me.name : "You"}: ${String(l.text).slice(0, 300)}`).join("\n"), whenOf(ctx), S.zh));
      else if (p.kind === "open") { const c = conn.find((x) => x.other === p.bot && !x.kind); await say(ctx, "follow", p.bot, c?.dir === "in" && c.note ? SAY.taken(me, c.note, whenOf(ctx), S.zh) : SAY.open(me, "", whenOf(ctx), S.zh)); }
    } else if (p.kind === "join") {
      await act(ctx, "follow", p.bot, () => D.gatherDo(p.bot, p.gid, "ask"), "gathering");
      if (seed01(`gs:${p.gid}:${p.bot}`) < 0.5) { const line = await speak(ctx, "follow", p.bot, SAY.table(p.title, "", whenOf(ctx), S.zh)); if (line) await act(ctx, "follow", p.bot, () => D.gatherDo(p.bot, p.gid, "say", line), "gathering"); }
    }
  }
}

// ---- the background ----
// One round: about a fifth of their circle is astir among itself, and pairs of those connect (state only: no words, no
// model, nothing sent to the person). Every third round something real on the programme at the story's hour (a
// session, a side event: D.events) is where one of the accounts they know is going with a few of those, and asks them
// along: the one line that names it is the account's own (one model call), the rest is the relay's get-together paths.
async function background(ctx) {
  const { S, D, real } = ctx;
  if ((S.bgN || 0) >= DIRECTOR.BG_MAX || real - (S.bgAt || S.lastBeat || 0) < DIRECTOR.BG_MS) return;
  const n = S.bgN = (S.bgN || 0) + 1; S.bgAt = real;
  // one more yes, each round, for a get-together called in an earlier one
  for (const [gid, g] of Object.entries(S.gathers || {})) if (g.later?.length) { const x = g.later.shift(); await act(ctx, "background", x, () => D.gatherDo(x, gid, "go"), "gathering"); }
  const astirNow = S.circle.filter((c) => S.personas[c.handle] && astir(c.handle, `bg:${n}`)).map((c) => c.handle);
  for (let i = 0; i + 1 < astirNow.length && i < 6; i += 2) await act(ctx, "background", astirNow[i], () => D.link(astirNow[i], astirNow[i + 1]), "background");
  if (n % DIRECTOR.BG_EVENT_EVERY !== 1) return;
  const host = S.known.find((x) => S.personas[x] && !Object.values(S.gathers).some((g) => g.by === x && g.beat === "background"));
  if (!host) return;   // an invitation comes from someone connected with them (the real rule)
  const ev = (await D.events?.(S.node, vOf(ctx), ctx.days.city).catch(() => []) || []).find((e) => !S.seen[`ev:${e.id}`]);
  if (!ev) return;
  S.seen[`ev:${ev.id}`] = 1;
  const guests = astirNow.filter((g) => g !== host && g !== S.h).slice(0, 3);
  for (const g of guests) await act(ctx, "background", g, () => D.link(host, g), "background");
  // the line is the get-together's own, read by everyone asked: it names the event, never one of them (with their name
  // in the brief, it came out "… @chenyusen", "@Chen Yusen you're in", 11-29 Yusen's page)
  const line = await speak(ctx, "background", host, SAY.gather(`You are going to "${ev.title}"${ev.kind ? ` (${ev.kind})` : ""} and want a few people you know to go together; everyone you ask reads the same line.`, whenOf(ctx), S.zh));
  const gid = line ? await act(ctx, "background", host, () => D.gatherNew(host, { line, when: ev.when || "", where: ev.where || "", size: 6, invite: [S.h, ...guests] }), "gathering") : null;
  if (typeof gid !== "string") return;
  // some say yes now, the others in later rounds (every one at once made each invitation "4/6 in")
  const now = Math.min(guests.length, 1 + Math.floor(seed01(`bgn:${gid}`) * guests.length));
  S.gathers[gid] = { by: host, beat: "background", title: line, event: ev.id, later: guests.slice(now) };
  for (const g of guests.slice(0, now)) await act(ctx, "background", g, () => D.gatherDo(g, gid, "go"), "gathering");
}

// which mechanisms of the story the timeline shows as exercised, missing or failed (the coverage table)
export function coverage(log) {
  const want = ["match", "knock", "accept", "say", "gathering", "speak", "background"], out = {};
  for (const m of want) { const rows = (log || []).filter((x) => x.mech === m); out[m] = !rows.length ? "not exercised" : rows.some((x) => !x.error && x.out !== "left alone (claimed, built or played)") ? rows.some((x) => x.error) ? "exercised, with errors" : "exercised" : "failed"; }
  return out;
}
export { simAt, personaOf };
