// The simulation mode's operator routes (11-27 design "Staging network simulator"): who is in simulation mode, and
// their clock moved by hand, so the time-based parts can be walked before a director exists and after it too.
//   GET  /admin/sim/:handle                      their mode, clock and label
//   POST /admin/sim/:handle {mode: "sim"|"still"}        into or out of simulation mode
//   POST /admin/sim/:handle {skip_min: 180}              their clock on by a length of their time
//   POST /admin/sim/:handle {to: {day: 1, at: "12:00"}}  their clock to a moment of the story (never back)
//        optional beat: {zh, en}, the word the label carries for the moment
//   POST /admin/sim/:handle {reset: true}                everything between them and the simulated accounts taken away,
//        their clock and director with it; {mode: "sim"} then plays the opening again
// Going into simulation mode starts their director (sim-director.js), leaving it stops it; {direct: false} with
// {mode: "sim"} gives the clock alone, to walk the timed parts by hand. GET also gives the director's timeline.
// Test environment only, and only while SIM_DIRECTOR is "on" (sim-clock.js simEnabled); 409 anywhere else.
import { resolveRoute } from '../http-routing.js';
import { simEnabled, clockNow, clockStart, clockJump, clockSkip, simDays, simAt, simWhen, clockLabel } from './sim-clock.js';
import { coverage, BEATS } from './sim-director.js';

// where the story's days come from: the person's own event when it has them, else the event the simulation copies
export const SIM_SOURCE_NODE = "neurips-2026";
export async function simDaysOf(env, node, { nodeConf, nodeState }) {
  const desc = (await nodeState(env).catch(() => null))?.desc || {};
  return simDays(nodeConf(node, desc[node])) || simDays(nodeConf(SIM_SOURCE_NODE, desc[SIM_SOURCE_NODE]));
}
const view = (days, rec, real = Date.now()) => {
  if (!rec?.on) return { mode: "still" };
  const v = clockNow(rec, real), w = days ? simWhen(days, v) : null;
  return { mode: "sim", off_ms: rec.off, virtual: new Date(v).toISOString(), ...w ? { day: w.day, at: w.hhmm, label: clockLabel(days, rec, real, true), label_en: clockLabel(days, rec, real, false) } : {}, beat: rec.beat?.zh || rec.beat?.en ? rec.beat : null, since: rec.t0 || null };
};

// One person's mode or clock changed. The clock is written on their own thread (the one writer, simClockSet), the
// matching job's copy of the offset and the mode record others ask (KV sim:<handle>) follow it.
// change: {mode?, skip_min?, to?: {day, at}, beat?}; deps: {connContactOf, connThread, doStub, nodeConf, nodeState}
// The clock is the person's and not one chat's (11-28 staging walk: simkai opened their link in a new browser, the new
// chat became theirs and read "still" while their director went on). The record is kept whole with the matching job's
// state ("simrec:<handle>", beside the offset); the chat that is theirs now carries a copy, brought in line here
// whenever it differs: a new chat takes the clock over, a chat left behind with an old one loses it.
const sameClock = (a, b) => (!a?.on && !b?.on) || (!!a?.on && !!b?.on && a.off === b.off && a.t0 === b.t0 && JSON.stringify(a.beat ?? null) === JSON.stringify(b.beat ?? null));
export async function simHome(env, h, deps) {
  const contact = await deps.connContactOf(env, h).catch(() => null);
  if (!contact) return null;
  const th = deps.connThread(env, contact), cur = await th.simClockGet();
  const kept = (await deps.doStub(env.CONTACT, "_match").stGet([`simrec:${h}`]).catch(() => ({})))[`simrec:${h}`];
  if (kept !== undefined && !sameClock(cur.clock, kept)) {
    cur.clock = await th.simClockSet(kept?.on ? kept : null);
    if (kept?.on) await env.RL.put(`sim:${h}`, JSON.stringify({ mode: "sim", contact, at: Date.now() }));
  }
  return { contact, th, cur };
}
export async function simSet(env, handle, change, deps) {
  if (!simEnabled(env)) return { status: 409, error: "simulation is off here (test environment with SIM_DIRECTOR=on only)" };
  const h = String(handle || "").toLowerCase(), home = await simHome(env, h, deps);
  if (!home) return { status: 404, error: `no chat for ${h}: they open their link first` };
  const { contact, th, cur } = home, real = Date.now();
  const days = await simDaysOf(env, cur.node, deps);
  if (!days) return { status: 409, error: "no event days to simulate (node-config.js `sim` part)" };
  let rec = cur.clock;
  const entering = change.mode === "sim" && !rec;
  if (change.reset === true) { await deps.director?.reset(env, h); rec = null; }
  // back to still: the requests of simulated accounts still waiting for their answer go with it, so someone in still
  // mode never has one at the door (11-29: a request from a prebuilt account sat on simconna a day after it had
  // left simulation mode). What they answered, their connections and get-togethers stay until a reset.
  else if (change.mode === "still") { if (rec) await deps.director?.sweep?.(env, h).catch(() => null); rec = null; }
  else {
    if (change.mode === "sim" && !rec) rec = clockStart({ h, node: cur.node }, simAt(days, -2, "10:00"), real);
    if (!rec) return { status: 409, error: `${h} is in still mode; {mode: "sim"} first` };
    if (change.to && Number.isFinite(+change.to.day)) rec = clockJump(rec, simAt(days, +change.to.day, change.to.at), real, change.beat ?? null);
    else if (+change.skip_min > 0) rec = clockSkip(rec, +change.skip_min * 6e4, real, change.beat ?? null);
    else if (change.beat !== undefined) rec = { ...rec, beat: change.beat };
  }
  await th.simClockSet(rec);
  await deps.doStub(env.CONTACT, "_match").stPut({ [`simoff:${h}`]: rec ? rec.off : 0, [`simrec:${h}`]: rec || null });
  if (rec) await env.RL.put(`sim:${h}`, JSON.stringify({ mode: "sim", contact, at: real }));
  else await env.RL.delete(`sim:${h}`);
  if (!rec) await deps.director?.stop(env, h);
  else if (entering && change.direct !== false) await deps.director?.start(env, h);
  return { status: 200, handle: h, ...view(days, rec, real) };
}
export async function simGet(env, handle, deps) {
  const h = String(handle || "").toLowerCase(), home = await simHome(env, h, deps);
  if (!home) return { status: 404, error: `no chat for ${h}` };
  const cur = home.cur;
  const S = await deps.director?.get(env, h).catch(() => null), days = await simDaysOf(env, cur.node, deps);
  const stamp = (x) => ({ ...x, ...x.v && days ? { when: (({ day, hhmm }) => `D${day} ${hhmm}`)(simWhen(days, x.v)) } : {} });
  return { status: 200, handle: h, enabled: simEnabled(env), ...view(days, cur.clock),
    ...S ? { director: { beat: BEATS[S.i]?.id || "follow", done: S.i, of: BEATS.length, follow: !!S.follow, spend: Math.round((S.spend || 0) * 100) / 100, capped: S.capped || null, circle: (S.circle || []).length, cast: S.cast, known: S.known, pending: (S.pending || []).map((p) => ({ bot: p.bot, kind: p.kind, ...days ? { when: (({ day, hhmm }) => `D${day} ${hhmm}`)(simWhen(days, p.at)) } : {} })), coverage: coverage(S.log), timeline: (S.log || []).map(stamp) } } : {} };
}

export const simRouteDefinitions = [
  {
    // one prebuilt account played by hand (index.js simPlay): GET what it has with people in simulation mode,
    // POST {act: "knock" | "say", to, text} | {act: "accept" | "decline", to} | {act: "hold"} | {act: "release"}
    id: 'sim.play', path: '/admin/sim/play/:bot', methods: ["GET", "POST"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/sim\/play\/([a-z0-9][a-z0-9_-]{1,63})$/); return m && { m }; },
    handle: async ({ request: req, params: { m }, dependencies: deps }) => {
      const { status, ...body } = await deps.play(deps.env, m[1], req.method === "GET" ? null : await req.json().catch(() => ({})));
      return deps.json(body, status);
    }
  },
  {
    id: 'sim.person', path: '/admin/sim/:handle', methods: ["GET", "POST"], auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/sim\/([a-z][a-z0-9-]{1,40})$/); return m && { m }; },
    handle: async ({ request: req, params: { m }, dependencies: deps }) => {
      const { env, json } = deps;
      const r = req.method === "GET" ? await simGet(env, m[1], deps) : await simSet(env, m[1], await req.json().catch(() => ({})), deps);
      const { status, ...body } = r;
      return json(body, status);
    }
  },
];
export function matchSimRoute(request, url) { return resolveRoute(simRouteDefinitions, request, url); }
