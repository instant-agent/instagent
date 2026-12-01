// The simulation clock (11-27 design "Staging network simulator", v4). Staging has two modes per person:
//   still       today's staging: the real clock, no director, only real people and the bots as they are
//   simulation  the network moves by itself around this person, and their time is compressed
// The clock is one per person and it JUMPS, it never runs fast: virtual = real + off. While they type or wait for an
// answer it runs at real speed; between two beats of the story the director moves `off` forward (never back).
// Everything that depends on time for that person asks this clock: what is on now in the programme, the day line the
// model reads, the pace of cards (pace.js), the setup nudge (nudge.js), the digest and the merged requests (digest.js).
// Anyone not in simulation mode gets Date.now(), unchanged.
//
// Where it lives: on the person's own ContactThread, storage "sim:clock" {on, off, h, node, t0, beat, at}, written only
// through simClockSet (index.js). The matching job's state keeps a copy of the offset, "simoff:<handle>", for the pace of
// cards it counts itself. KV sim:<handle> {mode, contact, at} says who is in simulation mode, for everyone who must ask
// before a simulated account reaches someone (simReach below).
//
// Only in the test environment, and only when SIM_DIRECTOR is "on": any other value stops every clock and every director
// at once (the kill switch). Production never reads any of this.

export const simEnabled = (env) => env?.RELAY_ENV === "staging" && String(env?.SIM_DIRECTOR || "").trim().toLowerCase() === "on";

// the record as stored, or null when the person is in still mode (or the switch is off)
export const clockOn = (env, rec) => simEnabled(env) && rec?.on === true && Number.isFinite(+rec.off) ? rec : null;

// their time now
export function clockNow(rec, real = Date.now()) {
  return rec?.on === true && Number.isFinite(+rec.off) ? real + +rec.off : real;
}
// when, on the real clock, a moment of their time comes (for an alarm)
export function clockReal(rec, virtual) {
  return rec?.on === true && Number.isFinite(+rec.off) ? virtual - +rec.off : virtual;
}
// a real moment (a message's own timestamp) on their clock as it stands now. Later than it was when a jump came in
// between, which only ever makes something look more recent, never older
export const clockOf = clockNow;

// a clock started at a moment of the story (entering simulation mode): the one time it may be set to before the real now
export const clockStart = (base, to, real = Date.now()) => ({ ...base, on: true, off: +to - real, t0: real, at: real });
// the clock moved to a moment of their time; never backwards. beat: what the story calls the moment (for the label)
export function clockJump(rec, to, real = Date.now(), beat = null) {
  const cur = clockNow(rec, real), next = Math.max(cur, +to || 0);
  return { ...rec, on: true, off: next - real, at: real, ...beat != null ? { beat } : {} };
}
// moved on by a length of time
export const clockSkip = (rec, ms, real = Date.now(), beat = null) => clockJump(rec, clockNow(rec, real) + Math.max(0, +ms || 0), real, beat);

// The event's own days, from its node entry (node-config.js `sim` part): {day1: "2026-12-08", tz: 11, city: "Sydney"}.
// day1 is the first day of the main conference on the venue's clock; D-2 is two days before it.
export function simDays(conf) {
  const s = conf?.sim;
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(String(s.day1 || ""))) return null;
  const tz = +s.tz || 0;
  return { tz, city: String(s.city || ""), label: String(s.clock || ""), day1: Date.parse(`${s.day1}T00:00:00Z`) - tz * 36e5 };
}
// a moment of the story as their time: day -2, -1 (before the conference), 1, 2, … and "HH:MM" on the venue's clock
export function simAt(days, day, hhmm) {
  const [h, m] = String(hhmm || "0:0").split(":").map((x) => +x || 0), d = day > 0 ? day - 1 : day;
  return days.day1 + d * 864e5 + h * 36e5 + m * 6e4;
}
// What is on around a moment of the story, from the event's real programme and side events: the next ones that start
// within a day and a half of it in this city (or with no city of their own), soonest first, each said on the venue's
// clock. rows: [{id, title, kind, start_utc, venue, room}] (the public library's sessions, the Luma list).
export function eventsNear(rows, days, virtual, city = "", n = 6) {
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], c = String(city || "").toLowerCase(), seen = new Set();
  return (rows || []).map((r) => ({ ...r, t: Date.parse(r.start_utc) }))
    .filter((r) => r.title && r.t > virtual + 30 * 6e4 && r.t < virtual + 36 * 36e5 && (!c || !r.venue || String(r.venue).toLowerCase().includes(c)))
    .sort((a, b) => a.t - b.t).filter((r) => !seen.has(r.title) && seen.add(r.title)).slice(0, n)
    .map((r) => { const w = simWhen(days, r.t); return { id: String(r.id), title: String(r.title).slice(0, 120), kind: String(r.kind || ""), when: `${WD[w.wd]} ${+w.date.slice(5, 7)}/${+w.date.slice(8, 10)} ${w.hhmm}`, where: String(r.room || r.venue || "").slice(0, 80) }; });
}
// which day of the story a moment is, and the time on the venue's clock
export function simWhen(days, virtual) {
  const local = new Date(virtual + days.tz * 36e5), d = Math.floor((virtual - days.day1) / 864e5);
  return { day: d >= 0 ? d + 1 : d, hhmm: `${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`, date: local.toISOString().slice(0, 10), wd: local.getUTCDay() };
}
// the one label the page shows in simulation mode, e.g. "D-2 · 10:30", "D1 · 12:00 午休". No sentence around it
export function clockLabel(days, rec, real = Date.now(), zh = true) {
  if (!days || !rec?.on) return "";
  const w = simWhen(days, clockNow(rec, real)), b = rec.beat && typeof rec.beat === "object" ? (zh ? rec.beat.zh : rec.beat.en) : "";
  return `D${w.day < 0 ? w.day : w.day} · ${w.hhmm}${b ? ` ${b}` : ""}`;
}
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// the day line the model reads at the top of a turn, on the venue's clock (index.js eventDayLine is Shanghai's and
// reads the real clock; a person in simulation mode gets this one instead)
export function simDayLine(days, virtual, name = "the event") {
  const w = simWhen(days, virtual), md = `${+w.date.slice(5, 7)}/${+w.date.slice(8, 10)}`;
  const where = w.day < 0 ? ` ${name} has not started: its first day is ${-w.day} day${w.day === -1 ? "" : "s"} away. People are arriving and meeting before it.`
    : ` Today is DAY ${w.day} of ${name}; "today", "now", "tonight", "this morning" and "this afternoon" mean ${md}.`;
  return `NOW: ${WD[w.wd]} ${md} ${w.hhmm}${days.label ? `, ${days.label}` : ""}${days.city ? ` (${days.city})` : ""}.${where}`;
}

// May a simulated account's action reach this person? Only someone in simulation mode. Everyone else (still mode, real
// invitees, any claimed or built account) is never reached: the director asks this before every knock, word or invite.
// modeOf: (handle) => the KV sim:<handle> record
export async function simReach(env, to, modeOf) {
  if (!simEnabled(env) || !to) return false;
  const m = await Promise.resolve().then(() => modeOf(String(to).toLowerCase())).catch(() => null);
  return m?.mode === "sim";
}
// May this account be moved by a director? Only a prebuilt one nobody has claimed or built on: member status
// "simulated" in the event's list. A claimed or built account is a person's own, and is never activated.
export const simActor = (member) => !!member && member.status === "simulated";
