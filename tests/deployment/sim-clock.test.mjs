import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simEnabled, clockOn, clockNow, clockReal, clockStart, clockJump, clockSkip, simDays, simAt, simWhen, clockLabel, simDayLine, simReach, simActor } from '../../relink-relay/live/network/sim-clock.js';
import { personaOf, reactTo, reachesOut, astir, circleOf, seed01, fitOf } from '../../relink-relay/live/network/sim-persona.js';
import { simSet, simGet } from '../../relink-relay/live/network/sim-routes.js';
import { NODE_PLUGINS, nodeConf } from '../../relink-relay/live/node-config.js';
import { PACE, paceGate, paceRoom } from '../../relink-relay/live/pace.js';
import { KNOCK_MERGE_MS, digestDue } from '../../relink-relay/live/digest.js';

// 11-27 design "Staging network simulator" v4: staging has a still mode (today's) and a simulation mode in which a
// person's time is compressed. The clock is per person and jumps; it never runs fast.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const ON = { RELAY_ENV: 'staging', SIM_DIRECTOR: 'on' };
const days = simDays(nodeConf('neurips-2026'));
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { m, get: async (k) => m.get(k), put: async (o) => { for (const [k, v] of Object.entries(o)) m.set(k, v); } }; };

test('only the test environment with the switch on; anything else is the real clock', () => {
  assert.equal(simEnabled(ON), true);
  assert.equal(simEnabled({ RELAY_ENV: 'staging', SIM_DIRECTOR: 'off' }), false);
  assert.equal(simEnabled({ RELAY_ENV: 'staging' }), false);
  assert.equal(simEnabled({ SIM_DIRECTOR: 'on' }), false);
  const rec = { on: true, off: 5e6 };
  assert.equal(clockOn(ON, rec), rec);
  assert.equal(clockOn({ RELAY_ENV: 'staging', SIM_DIRECTOR: 'off' }, rec), null);
  assert.equal(clockOn(ON, null), null);
  // still mode: every time is the real one
  assert.equal(clockNow(null, 1000), 1000);
  assert.equal(clockReal(null, 1000), 1000);
  // production's and the other configs never switch it on
  for (const f of ['wrangler.toml', 'wrangler.harness.toml', 'wrangler.test.toml']) assert.doesNotMatch(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /SIM_DIRECTOR/);
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), /^SIM_DIRECTOR = "on"$/m);
});

test('the clock jumps and then runs at real speed; never backwards', () => {
  const real = 1.8e12;
  // entering starts the clock at the story's first moment, whether the real date is before the event or after it
  let rec = clockStart({ h: 'yee' }, simAt(days, -2, '10:00'), real);
  assert.equal(clockNow(clockStart({}, simAt(days, -2, '10:00'), 1.7e12), 1.7e12), simAt(days, -2, '10:00'));
  assert.equal(clockNow(rec, real), simAt(days, -2, '10:00'));
  // twenty real seconds later it is twenty seconds later for them too
  assert.equal(clockNow(rec, real + 2e4), simAt(days, -2, '10:00') + 2e4);
  rec = clockJump(rec, simAt(days, -2, '13:00'), real + 2e4, { zh: '午后', en: 'afternoon' });
  assert.equal(clockNow(rec, real + 2e4), simAt(days, -2, '13:00'));
  // a jump to an earlier moment does nothing
  const back = clockJump(rec, simAt(days, -2, '09:00'), real + 3e4);
  assert.equal(clockNow(back, real + 3e4), clockNow(rec, real + 3e4));
  // skip on by a length
  assert.equal(clockNow(clockSkip(rec, 36e5, real + 3e4), real + 3e4), clockNow(rec, real + 3e4) + 36e5);
  // an alarm for a moment of their time is set for the real moment it comes
  assert.equal(clockReal(rec, clockNow(rec, real + 5e4) + 6e5), real + 5e4 + 6e5);
});

test('the story days are the event\'s own: Sydney, main conference from Dec 8', () => {
  assert.deepEqual(NODE_PLUGINS['neurips-2026'].sim, { day1: '2026-12-08', tz: 11, city: 'Sydney', clock: 'Sydney time (AEDT)' });
  assert.equal(new Date(simAt(days, 1, '08:30')).toISOString(), '2026-12-07T21:30:00.000Z');
  assert.equal(new Date(simAt(days, -2, '10:00')).toISOString(), '2026-12-05T23:00:00.000Z');
  assert.deepEqual(simWhen(days, simAt(days, -1, '19:00')), { day: -1, hhmm: '19:00', date: '2026-12-07', wd: 1 });
  assert.equal(simWhen(days, simAt(days, 1, '12:00')).day, 1);
  assert.equal(simWhen(days, simAt(days, 2, '09:00')).day, 2);
  // an event without the part has no days, and a KV record can give them
  assert.equal(simDays(nodeConf('aie-shanghai-2026')), null);
  assert.equal(simDays(nodeConf('x', { sim: { day1: '2027-01-02', tz: 1 } })).tz, 1);
});

test('the label is a day and a time, with the beat\'s word when it has one, and nothing else', () => {
  const real = 1.8e12, rec = clockStart({}, simAt(days, -2, '10:30'), real);
  assert.equal(clockLabel(days, rec, real), 'D-2 · 10:30');
  const lunch = clockJump(rec, simAt(days, 1, '12:00'), real, { zh: '午休', en: 'lunch' });
  assert.equal(clockLabel(days, lunch, real, true), 'D1 · 12:00 午休');
  assert.equal(clockLabel(days, lunch, real, false), 'D1 · 12:00 lunch');
  assert.equal(clockLabel(days, null, real), '');
});

test('the model reads their day and time on the venue\'s clock', () => {
  const before = simDayLine(days, simAt(days, -2, '10:00'), 'NeurIPS 2026');
  assert.match(before, /^NOW: Sun 12\/6 10:00, Sydney time \(AEDT\) \(Sydney\)\. NeurIPS 2026 has not started: its first day is 2 days away\./);
  const d1 = simDayLine(days, simAt(days, 1, '18:30'), 'NeurIPS 2026');
  assert.match(d1, /^NOW: Tue 12\/8 18:30, .*Today is DAY 1 of NeurIPS 2026; .*mean 12\/8\./);
  // the thread's turn state uses it for a person in simulation mode, and the real line for everyone else
  assert.match(src, /lines\.push\(sdays \? simDayLine\(sdays, vnow, net\) : eventDayLine\(/);
  assert.match(src, /case "programme": return programme\(env, C\.S\?\.node, a, await this\.vnow\(\)\);/);
});

test('the pace of cards counts on their clock: six of their hours, not six real ones', async () => {
  const t0 = 1.8e12, S = store();
  for (let i = 0; i < 8; i++) assert.equal(await paceGate(S, 'max', t0 + i), 'send');
  assert.equal(await paceRoom(S, 'max', t0 + 6e4 * 4), 0);
  // their clock jumps seven hours: a quiet card may go, though a real minute passed
  await S.put({ 'simoff:max': 7 * 36e5 });
  assert.equal(await paceRoom(S, 'max', t0 + 6e4 * 5), 1);
  // someone in still mode in the same job is not moved
  for (let i = 0; i < 8; i++) await paceGate(S, 'ann', t0 + i);
  assert.equal(await paceRoom(S, 'ann', t0 + 6e4 * 5), 0);
  assert.equal(PACE.QUIET, 6 * 36e5);
});

test('requests merge over two minutes of their time', () => {
  const v = simAt(days, 1, '16:00');
  assert.equal(digestDue([{ at: v }], ['merge'], v, []), v + KNOCK_MERGE_MS);
  // the thread stamps a saved line, counts the due time and sets the alarm through the clock
  assert.match(src, /other: pend\?\.other \|\| null, at: await this\.vnow\(\), /);
  assert.match(src, /digestDue\(d\.items\.filter\(\(x\) => !again\(x\)\), when, clockNow\(sclock\), digestBreaks\(talks\)\)/);
  assert.match(src, /const real = clockReal\(sclock, due\);\n    await this\.ctx\.storage\.transaction\(\(tx\) => this\.digestWake\(tx, real\)\);/);
  // nudge and pace list: armed on their clock, woken at the real moment
  assert.match(src, /nudgeArmed\(await st\.get\("ob"\), await st\.get\("ob:nudge"\), contact, await this\.vnow\(\)\)/);
  assert.match(src, /paceArmed\(await st\.get\("pace:list"\), \{ h, contact, node \}, await this\.vnow\(\)\)/);
  assert.equal((src.match(/await this\.wakeAt\(/g) || []).length, 5);
});

test('a simulated account reaches only someone in simulation mode, and only an unclaimed prebuilt account is moved', async () => {
  const modes = { yee: { mode: 'sim' } }, modeOf = async (h) => modes[h];
  assert.equal(await simReach(ON, 'yee', modeOf), true);
  assert.equal(await simReach(ON, 'invitee', modeOf), false);
  assert.equal(await simReach({ RELAY_ENV: 'staging', SIM_DIRECTOR: 'off' }, 'yee', modeOf), false);
  assert.equal(await simReach(ON, 'yee', async () => { throw new Error('kv'); }), false);
  assert.equal(simActor({ handle: 'a', status: 'simulated' }), true);
  assert.equal(simActor({ handle: 'a', status: 'claimed' }), false);
  assert.equal(simActor({ handle: 'a', status: 'built' }), false);
  assert.equal(simActor(null), false);
});

test('behaviour comes from the account\'s own material and from who it faces', () => {
  const stu = personaOf({ handle: 'ana', name: 'Ana', blurb: 'PhD student on agent memory' }, { stage: 'student', city: 'Sydney', seeking: 'an internship', offering: '' });
  const prof = personaOf({ handle: 'bo', name: 'Bo', blurb: 'x'.repeat(800) + ' — Life: sails on weekends' }, { stage: 'faculty', city: 'Atlanta', seeking: '', offering: 'hiring postdocs' });
  assert.deepEqual(stu.reply, [10, 60]);
  assert.deepEqual(prof.reply, [45, 180]);
  assert.equal(stu.words, 'short');
  assert.equal(prof.words, 'long');
  assert.equal(prof.life, 'sails on weekends');
  assert.equal(stu.city, 'Sydney');
  // no attributes: the middle, never a guess at a stage
  assert.equal(personaOf({ handle: 'c', blurb: '' }).stage, '');
  // the same account is more willing, and quicker, with a close fit; the same pair always answers the same
  const near = reactTo(stu, 'yee', { fit: 0.9, sameCity: true }), far = reactTo(stu, 'yee', { fit: 0.1 });
  assert.ok(near.yes > far.yes);
  assert.ok(near.afterMin <= far.afterMin);
  assert.deepEqual(reactTo(stu, 'yee', { fit: 0.9, sameCity: true }), near);
  assert.ok(near.afterMin >= 10 && far.afterMin <= 60);
  assert.ok(['accept', 'decline', 'silent'].includes(far.act));
  // across many joiners the share of yes follows the fit
  const share = (fit) => Array.from({ length: 400 }, (_, i) => reactTo(stu, `p${i}`, { fit }).act === 'accept').filter(Boolean).length / 400;
  assert.ok(share(0.9) > share(0.5) && share(0.5) > share(0.1));
  assert.ok(share(0.9) > 0.85 && share(0.1) < 0.75);
  const out = (fit) => Array.from({ length: 400 }, (_, i) => reachesOut(stu, `p${i}`, { fit })).filter(Boolean).length / 400;
  assert.ok(out(0.9) > out(0.3));
});

test('about a fifth of the accounts are astir in each part of the story, and not the same fifth', () => {
  const hs = Array.from({ length: 4000 }, (_, i) => `bot${i}`);
  const a = hs.filter((h) => astir(h, 'd-2 morning')), b = hs.filter((h) => astir(h, 'd1 lunch'));
  assert.ok(a.length > 700 && a.length < 900);
  assert.ok(b.filter((h) => a.includes(h)).length < a.length * 0.3);
  assert.ok(seed01('x') >= 0 && seed01('x') < 1);
});

test('the circle is the nearest accounts, their own venue first among equals', () => {
  const v = (x, y) => [x, y, 0];
  const pool = [{ handle: 'far', vec: v(0, 1), city: 'Sydney' }, { handle: 'near-atl', vec: v(1, 0.1), city: 'Atlanta' }, { handle: 'near-syd', vec: v(1, 0.1), city: 'Sydney' }, { handle: 'me', vec: v(1, 0), city: 'Sydney' }, { handle: 'novec', city: 'Sydney' }];
  const c = circleOf({ handle: 'me', vec: v(1, 0), city: 'Sydney' }, pool, 2);
  assert.deepEqual(c.map((x) => x.handle), ['near-syd', 'near-atl']);
  assert.equal(c[0].sameCity, true);
  assert.equal(fitOf(0.8), 1);
  assert.equal(fitOf(0.3), 0);
});

test('setting the mode: the clock on their thread, the offset in the matching job, the mode record', async () => {
  const kv = new Map(), th = { clock: null }, match = {};
  const env = { ...ON, RL: { put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) }, CONTACT: {} };
  const deps = {
    connContactOf: async (_e, h) => h === 'yee' ? 'web-s0123456789ab' : null,
    connThread: () => ({ simClockGet: async () => ({ clock: th.clock, node: 'neurips-2026' }), simClockSet: async (r) => { th.clock = r; return r; } }),
    doStub: () => ({ stPut: async (o) => Object.assign(match, o), stGet: async (ks) => Object.fromEntries(ks.filter((k) => k in match).map((k) => [k, match[k]])) }),
    nodeConf, nodeState: async () => ({ desc: {} }),
  };
  assert.equal((await simSet(env, 'nobody', { mode: 'sim' }, deps)).status, 404);
  assert.equal((await simSet({ ...env, SIM_DIRECTOR: 'off' }, 'yee', { mode: 'sim' }, deps)).status, 409);
  assert.equal((await simSet(env, 'yee', { skip_min: 30 }, deps)).status, 409);   // still mode: no clock to move
  const a = await simSet(env, 'yee', { mode: 'sim' }, deps);
  assert.equal(a.status, 200);
  assert.equal(a.label, 'D-2 · 10:00');
  assert.equal(match['simoff:yee'], th.clock.off);
  assert.equal(JSON.parse(kv.get('sim:yee')).mode, 'sim');
  const b = await simSet(env, 'yee', { to: { day: 1, at: '12:00' }, beat: { zh: '午休', en: 'lunch' } }, deps);
  assert.equal(b.label, 'D1 · 12:00 午休');
  assert.equal(b.day, 1);
  assert.equal((await simGet(env, 'yee', deps)).mode, 'sim');
  // back to still: the clock gone, the offset zero, nobody asks about them any more
  const c = await simSet(env, 'yee', { mode: 'still' }, deps);
  assert.equal(c.mode, 'still');
  assert.equal(th.clock, null);
  assert.equal(match['simoff:yee'], 0);
  assert.equal(kv.has('sim:yee'), false);
  assert.equal(c.beat ?? null, null);
});

test('the clock is the person\'s: a new chat of theirs takes it over, a chat left with an old one loses it', async () => {
  const kv = new Map(), match = {}, chats = { 'web-sold00000000': { clock: null }, 'web-snew00000000': { clock: null } };
  let cur = 'web-sold00000000';
  const env = { ...ON, RL: { put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) }, CONTACT: {} };
  const deps = {
    connContactOf: async () => cur,
    connThread: (_e, c) => ({ simClockGet: async () => ({ clock: chats[c].clock, node: 'neurips-2026' }), simClockSet: async (r) => { chats[c].clock = r; return r; } }),
    doStub: () => ({ stPut: async (o) => Object.assign(match, o), stGet: async (ks) => Object.fromEntries(ks.filter((k) => k in match).map((k) => [k, match[k]])) }),
    nodeConf, nodeState: async () => ({ desc: {} }),
  };
  await simSet(env, 'yee', { mode: 'sim' }, deps);
  await simSet(env, 'yee', { to: { day: 1, at: '12:00' } }, deps);
  // they open their link in another browser: that chat is theirs now
  cur = 'web-snew00000000';
  const g = await simGet(env, 'yee', deps);
  assert.equal(g.mode, 'sim');
  assert.equal(g.label, 'D1 · 12:00');
  assert.deepEqual(chats[cur].clock, chats['web-sold00000000'].clock);
  assert.equal(JSON.parse(kv.get('sim:yee')).contact, cur);
  // a jump from the new chat keeps going from where the story was, and still mode clears whichever chat they come back to
  assert.equal((await simSet(env, 'yee', { skip_min: 60 }, deps)).label, 'D1 · 13:00');
  await simSet(env, 'yee', { mode: 'still' }, deps);
  cur = 'web-sold00000000';
  assert.equal((await simGet(env, 'yee', deps)).mode, 'still');
  assert.equal(chats[cur].clock, null);
});

// 11-29: a request from a prebuilt account still sat on simconna a day after it had left simulation mode
test('back to still: the simulated requests still waiting are taken away, once, and nothing else', async () => {
  const kv = new Map(), th = { clock: null }, match = {}, swept = [];
  const env = { RELAY_ENV: 'staging', SIM_DIRECTOR: 'on', RL: { put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) }, CONTACT: {} };
  const deps = {
    connContactOf: async () => 'web-s0123456789ab',
    connThread: () => ({ simClockGet: async () => ({ clock: th.clock, node: 'neurips-2026' }), simClockSet: async (r) => { th.clock = r; return r; } }),
    doStub: () => ({ stPut: async (o) => Object.assign(match, o), stGet: async (ks) => Object.fromEntries(ks.filter((k) => k in match).map((k) => [k, match[k]])) }),
    nodeConf, nodeState: async () => ({ desc: {} }),
    director: { start: async () => {}, stop: async () => {}, get: async () => null, sweep: async (_e, h) => { swept.push(h); } },
  };
  await simSet(env, 'yee', { mode: 'still' }, deps);            // already still: nothing to take away
  assert.deepEqual(swept, []);
  await simSet(env, 'yee', { mode: 'sim' }, deps);
  await simSet(env, 'yee', { skip_min: 60 }, deps);
  assert.deepEqual(swept, []);
  assert.equal((await simSet(env, 'yee', { mode: 'still' }, deps)).mode, 'still');
  assert.deepEqual(swept, ['yee']);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  // only requests to them that wait, only what the account's own ledger says was the simulation's, never a get-together
  assert.match(src, /x\.dir === "in" && x\.state === "wait" && x\.other/);
  assert.match(src, /simPurge\(env, bot, \{ person: h, gathers: new Set\(\), pairsOnly: true \}\)/);
  assert.match(src, /for \(const gid of scope\?\.pairsOnly \? \[\] : led\.gathers\)/);
});
