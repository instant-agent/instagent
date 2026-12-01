import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIRECTOR, BEATS, SAY, castOf, directorNew, directorTick, coverage, whenWords } from '../../relink-relay/live/network/sim-director.js';
import { personaOf } from '../../relink-relay/live/network/sim-persona.js';
import { simDays, simAt, clockStart, clockJump, clockSkip, clockNow, simWhen, eventsNear } from '../../relink-relay/live/network/sim-clock.js';
import { nodeConf } from '../../relink-relay/live/node-config.js';

// 11-27 design "Staging network simulator" v4 §3: five minutes from joining to the evening of conference day one, one
// beat every 25-30 s; who appears and what they say comes from the person's own circle; after it, only what they do
// moves the network. Every action goes through the relay's own paths (here: a recorded fake of them).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const days = simDays(nodeConf('neurips-2026'));

// a small network: yee in simulation mode, 30 prebuilt accounts around them
function world({ played = [], claimed = [] } = {}) {
  const bots = Array.from({ length: 30 }, (_, i) => ({ handle: `bot${String(i).padStart(2, '0')}`, name: `Bot ${i}`, blurb: `works on topic ${i}`, city: i % 3 ? 'Sydney' : 'Atlanta' }));
  const circle = bots.map((b, i) => ({ handle: b.handle, fit: 1 - i / 40, sameCity: b.city === 'Sydney' }));
  const personas = bots.map((b, i) => [b.handle, personaOf(b, { stage: ['student', 'postdoc', 'industry', 'faculty'][i % 4], city: b.city, seeking: i % 2 ? 'collaborators' : '', offering: i % 5 === 0 ? 'hiring' : '' })]);
  const W = { clock: clockStart({ h: 'yee' }, simAt(days, -2, '10:00'), 0), acts: [], conns: [], lines: {}, gathers: {}, inAt: 0, busy: false, on: true, spent: 0, n: 0 };
  const rec = (kind, bot, x = {}) => { W.acts.push({ kind, bot, v: clockNow(W.clock, W.real), ...x }); };
  const D = {
    enabled: async () => W.on,
    clock: async () => W.clock,
    clockTo: async (_h, ch) => { W.clock = ch.to ? clockJump(W.clock, simAt(days, ch.to.day, ch.to.at), W.real, ch.beat ?? null) : clockSkip(W.clock, ch.skip_min * 6e4, W.real); },
    days: async () => days,
    idle: async () => ({ busy: W.busy, inAt: W.inAt }),
    circle: async () => ({ circle, personas }),
    persona: async (bot) => bot === 'far-bot' ? personaOf({ handle: 'far-bot', name: 'Far Bot', blurb: 'x' }, { stage: 'student' }) : null,
    person: async () => ({ name: 'Yee', aff: 'a network', blurb: 'agent memory and retrieval for a people network' }),
    match: async (node, h, hs) => { rec('match', null, { node, h, n: hs.length }); return 'run1'; },
    mayAct: async (bot) => !played.includes(bot) && !claimed.includes(bot),
    speak: async (bot, prompt) => { rec('speak', bot, { prompt }); return `words of ${bot} #${++W.n}`; },
    knock: async (bot, to, note) => { rec('knock', bot, { to, note }); W.conns.push({ other: bot, dir: 'in', state: 'wait', kind: '', note }); return 'sent'; },
    answer: async (bot, to, how) => { rec(how, bot, { to }); const c = W.conns.find((x) => x.other === bot); if (c) c.state = how === 'accept' ? 'open' : 'gone'; return how; },
    say: async (bot, to, text) => { rec('say', bot, { to, text }); (W.lines[bot] ||= []).push({ id: (W.lines[bot].length + 1), by: bot, text }); return 'sent'; },
    link: async (a, b) => { rec('link', a, { b }); return 'linked'; },
    gatherNew: async (bot, o) => { const gid = `g${Object.keys(W.gathers).length + 1}`; W.gathers[gid] = { by: bot, ...o, went: [], said: [] }; rec('gatherNew', bot, { gid, ...o }); return gid; },
    gatherDo: async (bot, gid, act, text) => { rec(`gather:${act}`, bot, { gid, text }); if (act === 'go' || act === 'ask') W.gathers[gid]?.went.push(bot); return act; },
    gatherSet: async (bot, gid, o) => { rec('gatherSet', bot, { gid, ...o }); Object.assign(W.gathers[gid], o); return 'set'; },
    conns: async () => W.conns.filter((x) => x.state !== 'gone'),
    lines: async (_h, other) => W.lines[other] || [],
    pulse: async () => {},
    spent: async (c) => { W.spent += c; },
    spentToday: async () => W.day || 0,
  };
  return { W, D, bots, circle, personas: new Map(personas) };
}
// the opening run tick by tick on a fake real clock; onTick lets the person do something in between
async function run(w, { until = 320e3, onTick = null, S = null } = {}) {
  S ||= directorNew({ h: 'yee', contact: 'web-s0123456789ab', node: 'neurips-2026', zh: false, real: 0 });
  for (let t = 0; t <= until; t += DIRECTOR.TICK_MS) {
    w.W.real = t;
    if (onTick) await onTick(t, S);
    const r = await directorTick(S, w.D, t);
    if (!r.next) break;
  }
  return S;
}

test('idle follow ticks do not re-read the profile; an inbound line uses the current profile', async () => {
  const w = world(), S = await run(w);
  let reads = 0;
  w.D.person = async () => { reads++; return { name: 'Updated Tester', blurb: 'new research focus' }; };
  for (let i = 0; i < 20; i++) {
    w.W.real = 330e3 + i * DIRECTOR.FOLLOW_TICK_MS;
    await directorTick(S, w.D, w.W.real);
  }
  assert.equal(reads, 0);
  w.W.conns.push({ other: 'bot22', state: 'open', dir: 'in' });
  w.W.lines.bot22 = [{ id: 1, by: S.h, text: 'Hello!' }];
  for (let i = 0; i < 8; i++) {
    w.W.real += 5e3;
    await directorTick(S, w.D, w.W.real);
  }
  assert.ok(w.W.acts.some(a => a.kind === 'speak' && a.prompt.includes('Updated Tester') && a.prompt.includes('Hello!')));
});

test('the opening: eleven beats in five minutes, one arc from two days before to the evening of day one', () => {
  assert.equal(BEATS.length, 11);
  assert.deepEqual(BEATS.map((b) => b.id), ['first', 'asked', 'taken', 'more', 'morning', 'arrive', 'venue', 'lunch', 'tonight', 'table', 'follow']);
  assert.equal(BEATS.at(-1).at, 300);
  for (let i = 1; i < BEATS.length; i++) {
    const gap = BEATS[i].at - BEATS[i - 1].at;
    assert.ok(gap >= 25 && gap <= 30, `beat ${BEATS[i].id} comes ${gap}s after the one before`);
    assert.ok(simAt(days, BEATS[i].day, BEATS[i].time) > simAt(days, BEATS[i - 1].day, BEATS[i - 1].time));
  }
  assert.deepEqual([BEATS[0].day, BEATS[4].day, BEATS[6].day, BEATS.at(-1).day], [-2, -1, 1, 1]);
  assert.ok(DIRECTOR.BEAT_MS >= 25e3 && DIRECTOR.BEAT_MS <= 30e3);
  assert.ok(DIRECTOR.IDLE_MS >= 10e3 && DIRECTOR.IDLE_MS <= 15e3);
});

test('the cast comes from their circle, each account in one part', () => {
  const w = world(), c = castOf('yee', w.circle, w.personas);
  const all = [...c.asked, c.taker, c.alike, c.hiring, ...c.guests, c.via, ...c.tonight, ...c.table].filter(Boolean);
  assert.equal(new Set(all).size, all.length);
  assert.equal(c.asked.length, 2);
  assert.equal(c.tonight.length, 3);
  assert.ok(w.personas.get(c.hiring).offering);
  assert.ok([...c.asked, c.taker, c.alike].includes(c.host));
  for (const h of all) assert.ok(w.personas.has(h));
  // another person meets other people: the same circle in another order gives another cast
  const other = castOf('zed', [...w.circle].reverse(), w.personas);
  assert.notDeepEqual(other.asked, c.asked);
});

test('a silent person is walked through the whole story, and every act is one of the relay\'s own', async () => {
  const w = world(), S = await run(w);
  assert.equal(S.follow, true);
  assert.equal(S.i, BEATS.length);
  const kinds = (k) => w.W.acts.filter((a) => a.kind === k);
  // suggestions are the matching job's, asked for at the start and once more in the evening
  assert.equal(kinds('match').length, 2);
  assert.deepEqual(kinds('match').map((m) => m.h), ['yee', 'yee']);
  // requests to meet them: two first, then one with a question, two more that evening, one at lunch, three about tonight
  assert.equal(kinds('knock').length, 9);
  assert.ok(kinds('knock').every((k) => k.to === 'yee' && /^words of bot/.test(k.note)));
  // every word an account says is its own bot's answer to a prompt that carries who it is talking to
  assert.ok(kinds('speak').every((s) => /agent memory and retrieval/.test(s.prompt) || /get-together|calling a few people/.test(s.prompt)));
  // nobody is connected with them (they accepted nobody): no dinner is made up in their place
  assert.equal(kinds('gatherNew').length, 0);
  assert.match(JSON.stringify(S.log), /nobody connected with them yet: no dinner/);
  // the clock ended on the evening of day one
  const end = simWhen(days, clockNow(w.W.clock, w.W.real));
  assert.equal(end.day, 1);
  assert.ok(end.hhmm >= '19:00');
  // the three about tonight were sent in the same instant of their time (so they merge into one message)
  const tonight = S.log.filter((x) => x.beat === 'tonight' && x.mech === 'knock');
  assert.equal(tonight.length, 3);
  assert.equal(new Set(tonight.map((x) => x.v)).size, 1);
});

test('someone who says yes gets lines back, dinners with guests, and a table set for the evening', async () => {
  const w = world();
  // they accept everyone who asked, a few seconds after each request
  const S = await run(w, { onTick: async () => { for (const c of w.W.conns) if (c.dir === 'in' && c.state === 'wait') c.state = 'open'; } });
  const kinds = (k) => w.W.acts.filter((a) => a.kind === k);
  // a fresh yes gets a first line from the account
  assert.ok(kinds('say').length >= 4);
  // the evening before: a dinner by someone they know, they and two more invited, the two say yes
  const dinners = kinds('gatherNew');
  assert.equal(dinners.length, 3);
  assert.deepEqual(dinners.map((g) => simWhen(days, g.v).day), [-1, 1, 1]);
  assert.ok(dinners.every((g) => g.invite.includes('yee')));
  assert.equal(dinners[0].invite.length, 3);
  assert.equal(w.W.gathers[dinners[0].gid].went.length, 2);
  // lunch by the posters, with a place; someone new comes through the friend, connected with the friend first
  assert.match(dinners[1].where, /Poster/);
  assert.ok(kinds('link').some((l) => l.bot === dinners[1].bot));
  assert.ok(kinds('speak').some((s) => /came across them through/.test(s.prompt)));
  // the evening's table: five places, a line in its thread, then time set by the host
  assert.equal(dinners[2].size, 5);
  assert.ok(kinds('gather:say').some((g) => g.gid === dinners[2].gid));
  assert.ok(kinds('gatherSet').some((g) => g.gid === dinners[2].gid && /19:30/.test(g.when)));
  assert.deepEqual(coverage(S.log), { match: 'exercised', knock: 'exercised', accept: 'not exercised', say: 'exercised', gathering: 'exercised', speak: 'exercised', background: 'exercised' });
});

test('while they type or are being answered no beat goes; the clock runs at real speed and jumps after', async () => {
  const w = world();
  const S = directorNew({ h: 'yee', contact: 'c', node: 'neurips-2026', zh: false, real: 0 });
  // they keep writing from 0:15 to 1:15
  await run(w, { S, until: 76e3, onTick: async (t) => { if (t >= 15e3 && t <= 75e3) w.W.inAt = t; } });
  assert.equal(S.i, 0);
  assert.equal(simWhen(days, clockNow(w.W.clock, 76e3)).hhmm, '10:01');   // 76 real seconds after 10:00
  // a turn still running holds it too
  w.W.busy = true;
  await run(w, { S, until: 120e3 });
  assert.equal(S.i, 0);
  w.W.busy = false; w.W.inAt = 0; S.lastIn = 0;
  // once they stop, the beats come one at a time, 25-30 s apart, not all at once
  w.W.real = 124e3; await directorTick(S, w.D, 124e3);
  assert.equal(S.i, 1);
  w.W.real = 128e3; await directorTick(S, w.D, 128e3);
  assert.equal(S.i, 1);
  w.W.real = 152e3; await directorTick(S, w.D, 152e3);
  assert.equal(S.i, 2);
});

test('what they did first is not done again in their place: someone they asked takes it', async () => {
  const w = world();
  // before the third beat they ask to meet an account of their circle
  const S = await run(w, { until: 80e3, onTick: async (t) => { if (t === 48e3) w.W.conns.push({ other: 'bot20', dir: 'out', state: 'wait', kind: '', note: 'saw your paper' }); } });
  const acts = w.W.acts.filter((a) => a.bot === 'bot20').map((a) => a.kind);
  assert.deepEqual(acts.slice(0, 3), ['accept', 'speak', 'say']);
  assert.match(w.W.acts.find((a) => a.bot === 'bot20' && a.kind === 'speak').prompt, /What they wrote to you: "saw your paper"/);
  // and the account cast to come with a question did not come
  assert.equal(w.W.acts.filter((a) => a.bot === S.cast.taker).length, 0);
});

// 11-29, the user's walk of peng.neu.rip: a Summon, a search and a knock of their own stood still
test('after the opening what they start is picked up within seconds, one account after another, each by its own choice', async () => {
  const w = world(), S = await run(w);
  const toThem = () => w.W.acts.filter((a) => ['knock', 'say', 'accept', 'decline', 'gatherNew', 'gather:go', 'gather:ask', 'gather:not', 'gather:say'].includes(a.kind)).length;
  const n0 = toThem();
  // nothing from them: nothing reaches them (the background connects accounts with each other, no words)
  for (let t = 330e3; t < 600e3; t += DIRECTOR.FOLLOW_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.equal(toThem(), n0);
  assert.ok(w.W.acts.filter((a) => a.kind === 'speak').every((a) => a.v <= clockNow(w.W.clock, 330e3)));
  // they ask to meet two accounts: nothing at once, then each answers seconds apart, not story hours later
  w.W.inAt = 600e3;
  w.W.conns.push({ other: 'bot25', dir: 'out', state: 'wait', kind: '', note: 'hi' }, { other: 'bot26', dir: 'out', state: 'wait', kind: '', note: 'hi' });
  w.W.real = 605e3; let r = await directorTick(S, w.D, 605e3);
  assert.equal(S.pending.length, 2);
  assert.equal(toThem(), n0);
  assert.equal(r.next, DIRECTOR.REACT_TICK_MS);
  const [a, b] = S.pending.map((p) => p.real).sort((x, y) => x - y);
  assert.ok(a - 605e3 >= DIRECTOR.REACT_MS[0] && a - 605e3 <= DIRECTOR.REACT_MS[1]);
  assert.ok(b - a >= DIRECTOR.REACT_MS[0] && b - a <= DIRECTOR.REACT_MS[1]);
  const v0 = clockNow(w.W.clock, 605e3), first = Math.min(...S.pending.map((p) => p.at));
  for (let t = 610e3; t <= 640e3; t += DIRECTOR.REACT_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.equal(S.pending.length, 0);
  assert.ok(S.seen['a:bot25'] && S.seen['a:bot26']);
  // the story's clock went on to the accounts' own time
  assert.ok(clockNow(w.W.clock, 640e3) >= first && first - v0 >= 10 * 6e4);
  // while they type or are being answered, nothing goes
  w.W.conns.push({ other: 'bot27', dir: 'out', state: 'wait', kind: '', note: 'hi' });
  w.W.busy = true;
  for (let t = 645e3; t <= 700e3; t += DIRECTOR.REACT_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.ok(S.pending.some((p) => p.bot === 'bot27'));
  w.W.busy = false; w.W.real = 705e3; await directorTick(S, w.D, 705e3);
  assert.ok(!S.pending.some((p) => p.bot === 'bot27'));
  // a real person in their log is never the director's business; a simulated account outside their circle answers too
  w.W.conns.push({ other: 'realperson', dir: 'out', state: 'wait', kind: '', note: 'hi' }, { other: 'far-bot', dir: 'out', state: 'wait', kind: '', note: 'hi' });
  w.W.real = 710e3; await directorTick(S, w.D, 710e3);
  assert.ok(!S.pending.some((p) => p.bot === 'realperson'));
  assert.ok(S.pending.some((p) => p.bot === 'far-bot') || S.seen['a:far-bot'] === 1);
  assert.ok(S.personas['far-bot']);
});

test('a Summon of theirs: the accounts they invited answer, and a few who fit join, even when they picked nobody', async () => {
  const w = world(), S = await run(w);
  w.W.inAt = 600e3;
  // they call a dinner and invite two accounts and a real person; room for five
  w.W.conns.push({ other: '', dir: 'out', state: 'open', kind: 'gather', gid: 'mine1', name: 'Dinner tonight?' });
  w.D.gather = async (gid) => gid === 'mine1' ? { size: 5, members: ['yee'], invited: ['bot03', 'bot04', 'realperson'] } : { size: 4, members: ['yee'], invited: [] };
  w.W.real = 605e3; await directorTick(S, w.D, 605e3);
  const inv = S.pending.filter((p) => p.k.startsWith('gi:mine1:'));
  assert.deepEqual(inv.map((p) => p.bot).sort(), ['bot03', 'bot04']);
  assert.ok(inv.every((p) => ['go', 'not', 'pass'].includes(p.kind)));
  // one seat is left after those invited: one more asks to join, and never someone invited or the real person
  const joins = S.pending.filter((p) => p.kind === 'join');
  assert.equal(joins.length, 1);
  assert.ok(!['bot03', 'bot04', 'realperson', 'yee'].includes(joins[0].bot));
  for (let t = 610e3; t <= 680e3; t += DIRECTOR.REACT_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  const did = w.W.acts.filter((a) => a.gid === 'mine1').map((a) => `${a.kind} ${a.bot}`);
  assert.ok(did.some((x) => x.startsWith('gather:ask ')));
  assert.ok(!did.some((x) => x.includes('realperson')));
  assert.equal(S.pending.filter((p) => p.gid === 'mine1').length, 0);
  // someone they invite later answers too; the open seats are not filled a second time
  w.D.gather = async (gid) => gid === 'mine1' ? { size: 5, members: ['yee'], invited: ['bot03', 'bot04', 'bot05'] } : { size: 4, members: ['yee'], invited: [] };
  w.W.inAt = 695e3; w.W.real = 700e3; await directorTick(S, w.D, 700e3);
  assert.deepEqual(S.pending.filter((p) => p.gid === 'mine1').map((p) => p.k), ['gi:mine1:bot05']);
  // nobody picked ("anyone for dinner?"): at least two of the nearest ask to join
  w.W.conns.push({ other: '', dir: 'out', state: 'open', kind: 'gather', gid: 'mine2', name: 'Anyone for dinner?' });
  w.W.inAt = 715e3; w.W.real = 720e3; await directorTick(S, w.D, 720e3);
  const j2 = S.pending.filter((p) => p.gid === 'mine2' && p.kind === 'join');
  assert.ok(j2.length >= 2 && j2.length <= 3);
  // a get-together an account called (the story's own) is not answered as theirs
  assert.ok(!S.pending.some((p) => S.gathers[p.gid]));
});

test('the accounts they found: some of those a search showed them or whose card they opened come to them, a few an hour', async () => {
  const w = world(), S = await run(w);
  w.W.inAt = 600e3;
  const k0 = w.W.acts.filter((a) => a.kind === 'knock').length;
  const fresh = w.circle.map((c) => c.handle).filter((h) => !w.W.conns.some((x) => x.other === h) && !S.seen[`k:${h}`]);
  // the network put six accounts in front of them earlier (no search, not opened); then a search shows twelve accounts
  // and a real person, and they open two cards
  const picked = fresh.slice(12, 18);
  assert.equal(picked.length, 6);
  w.D.viewed = async () => [...picked.map((h) => ({ handle: h, at: 590e3, opened: false, query: '' })), ...fresh.slice(0, 12).map((h, i) => ({ handle: h, at: 601e3, opened: i < 2, query: 'world models' })), { handle: 'realperson', at: 601e3, opened: true, query: 'world models' }];
  w.W.real = 605e3; await directorTick(S, w.D, 605e3);
  const found = S.pending.filter((p) => p.kind === 'found');
  assert.ok(found.length >= 1 && found.length <= DIRECTOR.FOUND_HOUR);
  assert.ok(!found.some((p) => p.bot === 'realperson'));
  // only people the search showed them come: the network's own suggestions are not people they found
  assert.ok(found.every((p) => fresh.slice(0, 12).includes(p.bot)), JSON.stringify(found.map((p) => p.bot)));
  for (let t = 610e3; t <= 700e3; t += DIRECTOR.REACT_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  const came = w.W.acts.filter((a) => a.kind === 'knock').slice(k0);
  assert.equal(came.length, found.length);
  assert.ok(came.every((a) => a.to === 'yee' && fresh.includes(a.bot)));
  // the same rows again bring nobody new, and the hour's limit holds for a second search
  w.D.viewed = async () => fresh.slice(12).map((h) => ({ handle: h, at: 701e3, opened: true, query: 'agents' }));
  for (let t = 705e3; t <= 800e3; t += DIRECTOR.REACT_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.ok(w.W.acts.filter((a) => a.kind === 'knock').length - k0 <= DIRECTOR.FOUND_HOUR);
});

test('the background: a fifth of the circle connects among itself, and someone they know goes to something on the programme', async () => {
  const w = world(), S = await run(w, { onTick: async () => { for (const c of w.W.conns) if (c.dir === 'in' && c.state === 'wait') c.state = 'open'; } });
  w.D.events = async () => [{ id: 'luma:1', title: 'Agents after-hours', kind: 'Meetup', when: 'Tue 12/8 19:00', where: 'Darling Harbour' }, { id: 's:2', title: 'Poster Session 2', kind: 'Poster', when: 'Wed 12/9 11:00', where: 'Hall B' }];
  const g0 = w.W.acts.filter((a) => a.kind === 'gatherNew').length, l0 = w.W.acts.filter((a) => a.kind === 'link').length;
  w.W.inAt = 330e3;
  for (let t = 330e3; t <= 330e3 + 7 * DIRECTOR.BG_MS; t += DIRECTOR.FOLLOW_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  // rounds two minutes apart; accounts connect with each other, about a fifth of the circle each time, never with them
  assert.ok(S.bgN >= 3 && S.bgN <= 5);
  const links = w.W.acts.filter((a) => a.kind === 'link').slice(l0);
  assert.ok(links.length >= 2);
  assert.ok(links.every((a) => a.bot !== 'yee' && a.b !== 'yee' && a.bot !== a.b));
  // something real on the programme: called by someone connected with them, named in the account's own words, with a
  // few already in, and they are invited
  const gs = w.W.acts.filter((a) => a.kind === 'gatherNew').slice(g0);
  assert.ok(gs.length >= 1 && gs.length <= 2);
  assert.ok(S.known.includes(gs[0].bot));
  assert.ok(gs[0].invite.includes('yee') && !gs[0].invite.includes(gs[0].bot));
  assert.equal(gs[0].when, 'Tue 12/8 19:00');
  assert.match(w.W.acts.find((a) => a.kind === 'speak' && a.bot === gs[0].bot && /Agents after-hours/.test(a.prompt)).prompt, /You are going to "Agents after-hours" \(Meetup\)/);
  assert.ok(new Set(gs.map((g) => g.when)).size === gs.length);   // each event once
  // they went away: no more rounds
  const n = S.bgN;
  for (let t = 330e3 + 7 * DIRECTOR.BG_MS + DIRECTOR.BG_AROUND_MS; t <= 330e3 + 9 * DIRECTOR.BG_MS + DIRECTOR.BG_AROUND_MS; t += DIRECTOR.FOLLOW_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.equal(S.bgN, n);
});

test('an account someone plays, or that was claimed, is left alone; the switch and the caps stop everything', async () => {
  const w0 = world(), cast = castOf('yee', w0.circle, w0.personas);
  const w = world({ played: [cast.asked[0]] }), S = await run(w, { until: 60e3 });
  assert.equal(w.W.acts.filter((a) => a.bot === cast.asked[0]).length, 0);
  assert.ok(S.log.some((x) => x.who?.[0] === cast.asked[0] && /left alone/.test(x.out)));
  assert.ok(w.W.acts.some((a) => a.bot === cast.asked[1] && a.kind === 'knock'));
  // the switch off: nothing, at once
  const w2 = world(); w2.W.on = false;
  const S2 = await run(w2, { until: 60e3 });
  assert.equal(w2.W.acts.length, 0);
  assert.equal(S2.cast, null);
  // back in still mode: nothing
  const w3 = world(); w3.W.clock = null;
  await run(w3, { until: 60e3 });
  assert.equal(w3.W.acts.length, 0);
  // the day's cap reached, or the person's
  const w4 = world(); w4.W.day = DIRECTOR.CAP_DAY;
  const S4 = await run(w4, { until: 60e3 });
  assert.equal(w4.W.acts.length, 0);
  assert.equal(S4.capped, 'day');
  const w5 = world(), S5 = directorNew({ h: 'yee', contact: 'c', node: 'neurips-2026', zh: false, real: 0 }); S5.spend = DIRECTOR.CAP_PERSON;
  await run(w5, { S: S5, until: 60e3 });
  assert.equal(w5.W.acts.length, 0);
  assert.equal(DIRECTOR.CAP_PERSON, 5);
  assert.equal(DIRECTOR.CAP_DAY, 30);
  // a silent opening costs well under the cap
  const w6 = world(), S6 = await run(w6);
  assert.ok(S6.spend > 0.3 && S6.spend < 2.5, `spent ${S6.spend}`);
});

test('what an account is told: speak as itself, only from its own material, in the person\'s language', () => {
  const me = { name: 'Yee', aff: 'a network', blurb: 'agent memory' }, when = whenWords(days, simAt(days, -2, '13:00'));
  assert.equal(when, 'Sun 12/6 13:00 Sydney time (2 days before the conference)');
  assert.equal(whenWords(days, simAt(days, 1, '12:00')), 'Tue 12/8 12:00 Sydney time (conference day 1)');
  for (const p of [SAY.note(me, when, true), SAY.ask(me, when, true), SAY.via(me, 'Ana', when, true), SAY.open(me, 'hi', when, true), SAY.reply(me, 'Yee: hi', when, true), SAY.morning(me, when, 'Sydney', true), SAY.venue(me, when, true)]) {
    assert.match(p, /never invent a paper, a result, a job, a place you are staying or a plan you do not have/);
    assert.match(p, /Write in 简体中文\./);
    assert.match(p, /Yee \(a network\): agent memory/);
    assert.match(p, /Sun 12\/6 13:00/);
  }
  assert.match(SAY.note(me, when, false), /Write in English\./);
});

test('the relay side: real paths, only toward someone in simulation mode, and a past that can be taken away', () => {
  // an account's act runs the same functions a person's chat does, after asking whether the other is in simulation mode
  const actSrc = src.slice(src.indexOf('  async simAct(bot, act, a) {'), src.indexOf('  async simWipe()'));
  assert.match(actSrc, /if \(!simEnabled\(this\.env\)\) return \{ error: "off" \};\n    if \(!await simReach\(this\.env, a\.to, /);
  assert.match(actSrc, /await this\.connKnockSend\(me, a\.to, a\.note, a\.zh, say, true, /);
  assert.match(actSrc, /await this\.connAnswer\(me, \{ pair: connPair\(bot, a\.to\), other: a\.to, kind: "knock" \}, act, a\.zh, say\)/);
  assert.match(actSrc, /await this\.connTell\(me, a\.to, a\.text, a\.zh, say, /);
  assert.match(actSrc, /storage\.delete\(\["keep:words", /);
  // its words come from its own bot, asked directly: nothing is noted in the account's mailbox
  assert.match(src, /speak: async \(bot, prompt\) => env\.LOCAL_DEV === "on" && env\.SIM_STUB === "on" \? .* : \(await doStub\(env\.PERSON, bot\)\.ask\(prompt, \[\], void 0, null, /);
  // get-togethers go through the gathering routes, marked as a simulation's, and are never listed for suggestion
  assert.match(src, /await gatherRoute\(simReq\("\/conn\/gather", /);
  assert.match(src, /await gatherAct\(env, await simWho\(env, bot\), act, \{ gid, text \}, simOut\)/);
  assert.match(src, /if \(g\.status === "open" && !g\.sim && /);
  // only unclaimed prebuilt accounts, and not one that has a chat of its own (someone plays it)
  assert.match(src, /mayAct: async \(bot, node\) => simActor\(.*\) && !await env\.RL\.get\(`ownerc:\$\{bot\}`\)/);
  // claimed or built on: what the simulation did with the account goes first
  assert.match(src, /if \(simEnabled\(env\)\) for \(const x of add \|\| \[\]\) if \(x\?\.handle && \(x\.status === "claimed" \|\| x\.status === "built"\)\) await simPurge\(env, /);
  // the matching run for a simulation is for that person only
  const match = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
  assert.match(match, /const simRun = opts\.sim === true && simEnabled\(env\) && !!opts\.for\?\.length;\n  const here = !simRun && todayPool\(env\)/);
  assert.match(src, /matchStart\(\{ node, only: \[h, \.\.\.bots\], for: \[h\], force: true, sim: true \}\)/);
});

test('a tap on the label brings the next part at once; after the opening, the next thing due or an hour on', async () => {
  const w = world(), S = directorNew({ h: 'yee', contact: 'c', node: 'neurips-2026', zh: false, real: 0 });
  w.W.real = 1e3; await directorTick(S, w.D, 1e3);
  assert.equal(S.i, 0);
  S.skip = true; w.W.real = 2e3; await directorTick(S, w.D, 2e3);
  assert.equal(S.i, 1);
  assert.equal(S.skip, false);
  S.skip = true; w.W.real = 3e3; await directorTick(S, w.D, 3e3);
  assert.equal(S.i, 2);
  assert.equal(simWhen(days, clockNow(w.W.clock, 3e3)).hhmm, '13:00');
  // the beats after it keep their spacing from where the story now stands
  w.W.real = 8e3; await directorTick(S, w.D, 8e3);
  assert.equal(S.i, 2);
  // in follow mode with nothing due: an hour on
  const w2 = world(), S2 = await run(w2), v0 = clockNow(w2.W.clock, 400e3);
  S2.skip = true; w2.W.real = 400e3; await directorTick(S2, w2.D, 400e3);
  assert.equal(clockNow(w2.W.clock, 400e3) - v0, 36e5);
  // the page's endpoint: the person's own session only, their mode, the label, the switch and the tap
  const pub = src.slice(src.indexOf('async function publicSim(req, env) {'), src.indexOf('__name(publicSim, "publicSim");'));
  assert.match(pub, /if \(!simEnabled\(env\)\) return out\(\{ mode: "still", available: false \}\);/);
  assert.match(pub, /if \(req\.method !== "GET" && !validIdentityWrite\(req\)\) return out\(\{ error: "forbidden" \}, 403\);/);
  assert.match(pub, /if \(!\/\^web-\[a-z0-9\]\{6,16\}\$\/\.test\(session\)\) return out\(\{ error: "session_required" \}, 401\);/);
  const routes = readFileSync(new URL('../../relink-relay/live/instant/http-routes.js', import.meta.url), 'utf8');
  assert.match(routes, /endpoint\(\{ id: 'web\.sim', path: '\/sim', methods: null, auth: 'forwarded-web',/);
});

test('the label carries the beat\'s own word or none, and a host is never their own guest', async () => {
  const w = world(), tags = [];
  const to = w.D.clockTo; w.D.clockTo = async (h, ch) => { tags.push(ch.beat); return to(h, ch); };
  const S = await run(w, { onTick: async () => { for (const c of w.W.conns) if (c.dir === 'in' && c.state === 'wait') c.state = 'open'; } });
  assert.ok(tags.every((t) => t && typeof t.zh === 'string'));
  assert.deepEqual(tags.slice(0, 5).map((t) => t.zh), ['', '', '', '晚上', '']);
  for (const g of w.W.acts.filter((a) => a.kind === 'gatherNew')) { assert.ok(!g.invite.includes(g.bot)); assert.ok(!w.W.acts.some((a) => a.kind === 'gather:go' && a.gid === g.gid && a.bot === g.bot)); }
  assert.ok(!w.W.acts.some((a) => a.kind === 'link' && a.bot === a.b));
  assert.ok(S.follow);
});

test('an account played by hand: directors leave it alone, only unclaimed prebuilt ones, only toward simulation mode', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /&& !await env\.RL\.get\(`simplay:\$\{bot\}`\)\.catch\(\(\) => null\),/);
  assert.match(src, /if \(!simActor\(ns\.members\[SIM_SOURCE_NODE\]\?\.get\(bot\)\) \|\| await env\.RL\.get\(`ownerc:\$\{bot\}`\)/);
  assert.match(src, /await env\.RL\.put\(`simplay:\$\{bot\}`, JSON\.stringify\(\{ at: Date\.now\(\) \}\), \{ expirationTtl: SIM_PLAY_TTL \}\);/);
  // its acts are the director's own (simAct: the real paths, refused unless the other side is in simulation mode)
  assert.match(src, /act === "knock" \? await deps\.knock\(bot, to, text, zh\) : act === "say" \? await deps\.say\(bot, to, text, zh\) : await deps\.answer\(bot, to, act, zh\)/);
  const { simRouteDefinitions } = await import('../../relink-relay/live/network/sim-routes.js');
  assert.equal(simRouteDefinitions.find((d) => d.id === 'sim.play').auth, 'admin');
  assert.ok(simRouteDefinitions.find((d) => d.id === 'sim.play').match(new URL('https://x/admin/sim/play/yutaowu-a523704')));
  assert.equal(simRouteDefinitions.find((d) => d.id === 'sim.person').match(new URL('https://x/admin/sim/play/yutaowu-a523704')), null);
});

test('an invalid manual action cannot take over a bot or extend an existing hold', async () => {
  const records = new Map([['sim:guest', { mode: 'sim' }]]);
  let puts = 0;
  const env = { RELAY_ENV: 'staging', SIM_DIRECTOR: 'on', RL: {
    get: async key => records.get(key),
    put: async (key, value) => { puts++; records.set(key, value); },
    delete: async key => records.delete(key),
  } };
  const { simEnabled, simActor, simReach } = await import('../../relink-relay/live/network/sim-clock.js');
  const start = src.indexOf('async function simPlay('), end = src.indexOf('\n}', start) + 2;
  const deps = { conns: async () => [], knock: async (_bot, to) => {
    if (!records.has('sim:' + to)) return { error: 'not in simulation mode' };
    assert.ok(records.has('simplay:bot')); return 'sent';
  } };
  const play = new Function('simEnabled', 'simActor', 'simReach', 'simDeps', 'nodeState', 'SIM_SOURCE_NODE', 'SIM_PLAY_TTL',
    src.slice(start, end) + '\nreturn simPlay;')(simEnabled, simActor, simReach, () => deps,
    async () => ({ members: { event: new Map([['bot', { status: 'simulated' }]]) } }), 'event', 1800);
  const call = b => play(env, 'bot', b);
  for (const [to, text, status] of [['', 'hi', 400], ['guest', '', 400], ['still', 'hi', 409]]) {
    assert.equal((await call({ act: 'knock', to, text })).status, status);
  }
  assert.equal(puts, 0);
  assert.equal((await call({ act: 'hold' })).playing, true);
  assert.equal((await call({ act: 'say', to: 'still', text: 'hi' })).status, 409);
  assert.equal(puts, 1);
  assert.equal((await call({ act: 'release' })).playing, false);
  assert.equal((await call({ act: 'knock', to: 'guest', text: 'hi' })).did, 'sent');
  assert.equal(puts, 2);
});

test('what is on around a moment of the story comes from the real programme and side events, on the venue\'s clock', () => {
  const v = simAt(days, 1, '16:00');   // Tue 12/8 16:00 in Sydney
  const rows = [
    { id: 'luma:a', title: 'Agents after-hours', kind: 'Meetup', start_utc: new Date(simAt(days, 1, '19:00')).toISOString(), venue: 'Sydney' },
    { id: 's:1', title: 'Poster Session 2', kind: 'Poster', start_utc: new Date(simAt(days, 2, '11:00')).toISOString(), venue: 'Sydney', room: 'Hall B' },
    { id: 's:2', title: 'Poster Session 2', kind: 'Poster', start_utc: new Date(simAt(days, 2, '11:30')).toISOString(), venue: 'Sydney' },   // the same thing listed twice
    { id: 'luma:b', title: 'Atlanta mixer', kind: 'Mixer', start_utc: new Date(simAt(days, 1, '20:00')).toISOString(), venue: 'Atlanta' },   // another city
    { id: 's:3', title: 'Opening remarks', kind: 'Talk', start_utc: new Date(simAt(days, 1, '09:00')).toISOString(), venue: 'Sydney' },      // already over
    { id: 's:4', title: 'Closing', kind: 'Talk', start_utc: new Date(simAt(days, 4, '17:00')).toISOString(), venue: 'Sydney' },               // days away
  ];
  assert.deepEqual(eventsNear(rows, days, v, 'Sydney'), [
    { id: 'luma:a', title: 'Agents after-hours', kind: 'Meetup', when: 'Tue 12/8 19:00', where: 'Sydney' },
    { id: 's:1', title: 'Poster Session 2', kind: 'Poster', when: 'Wed 12/9 11:00', where: 'Hall B' },
  ]);
  // the relay hands the director these, and the two other things it follows: their get-together and whom they found
  assert.match(src, /events: async \(node, v, city\) => \{/);
  assert.match(src, /presetAgentsOf\(node\)\.flatMap\(\(a\) => a\.events \|\| \[\]\)/);
  assert.match(src, /gather: async \(gid\) => \{ const g = await gStub\(env, gid\)\.gGet\(\)/);
  assert.match(src, /viewed: async \(h\) => \{[^\n]*plogViewed\(200\)/);
});

// 11-29, task 1.4: a new invitation with nothing given yet had people at the door
test('someone with nothing of their own yet gets nobody: the story waits at its start and begins when they have material', async () => {
  const w = world(); let has = false;
  w.D.person = async () => ({ name: 'New Guest', aff: '', blurb: has ? 'works on agent memory' : '', material: has });
  const S = directorNew({ h: 'yee', contact: 'web-s0123456789ab', node: 'neurips-2026', zh: false, real: 0 });
  for (let t = 0; t <= 200e3; t += DIRECTOR.TICK_MS) { w.W.real = t; const r = await directorTick(S, w.D, t); if (t === 0) assert.equal(r.why, 'no-material'); }
  assert.equal(w.W.acts.length, 0);
  assert.equal(S.cast, null);
  assert.equal(S.log.filter((x) => x.beat === 'wait').length, 1);
  assert.equal(clockNow(w.W.clock, 200e3) - clockNow(w.W.clock, 0), 200e3);   // their clock ran at real speed, from the start
  // they give material: the opening starts now, from its first beat
  has = true;
  for (let t = 204e3; t <= 204e3 + 60e3; t += DIRECTOR.TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.ok(S.cast);
  assert.equal(S.i, 2);   // "first" at 20 s and "asked" at 45 s after material, not after the invitation
  assert.ok(w.W.acts.some((a) => a.kind === 'knock'));
  assert.match(src, /material: !!blurb\.trim\(\)/);
});

// 11-29, seen in a real browser on staging: a note cut at "…mostly exploit the per-tool", and an account that
// answered "are you at the venue on day one?" with its own opening question
test('a note goes as the account wrote it, whole, however long', async () => {
  const long = 'First sentence about attack templates. ' + 'Second sentence that goes on about per-tool return formats and web structure. '.repeat(8);
  const w = world();
  w.D.speak = async (bot, prompt) => { w.W.acts.push({ kind: 'speak', bot, prompt }); return long; };
  await run(w, { until: 50e3 });
  const first = w.W.acts.find((a) => a.kind === 'knock');
  assert.equal(first.note, long.trim());
  assert.equal(w.W.acts.filter((a) => a.kind === 'speak' && a.bot === first.bot).length, 1);   // asked once, not again for a shorter one
});

test('what they wrote is answered, not talked past; a first line after their yes goes on from the note', async () => {
  const w = world(), S = await run(w);
  w.W.inAt = 600e3;
  // they accept bot27's request (its note is in their log), and bot28's, then write to bot28 before it said anything
  w.W.conns.push({ other: 'bot27', dir: 'in', state: 'open', kind: '', note: 'my note about evals' }, { other: 'bot28', dir: 'in', state: 'open', kind: '', note: 'another note' });
  w.W.real = 605e3; await directorTick(S, w.D, 605e3);
  assert.deepEqual(S.pending.map((p) => p.k).sort(), ['o:bot27', 'o:bot28']);
  w.W.lines.bot28 = [{ id: 1, by: 'yee', text: 'Are you at the venue on day one?' }];
  const n0 = w.W.acts.length;
  for (let t = 610e3; t <= 660e3; t += DIRECTOR.REACT_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  const said = w.W.acts.slice(n0).filter((a) => a.kind === 'speak');
  // bot27: goes on from its own note; bot28: one answer to what they wrote, no opener beside it
  assert.match(said.find((a) => a.bot === 'bot27').prompt, /The note you sent with your request: "my note about evals"[\s\S]*Do not say the note again/);
  const to28 = said.filter((a) => a.bot === 'bot28');
  assert.equal(to28.length, 1);
  assert.match(to28[0].prompt, /The conversation so far[\s\S]*Yee: Are you at the venue on day one\?/);
  assert.equal(w.W.acts.slice(n0).filter((a) => a.kind === 'say' && a.bot === 'bot28').length, 1);
  assert.equal(S.pending.filter((p) => p.bot === 'bot28').length, 0);
});

// 11-29, a browser walk after a reset: people were "Connected" in the story's first minute, through the lunch the
// person had called in the run before
test('a get-together they called before this run began is theirs and is not filled again', async () => {
  const w = world(), S = directorNew({ h: 'yee', contact: 'web-s0123456789ab', node: 'neurips-2026', zh: false, real: 1000e3 });
  w.D.gather = async () => ({ size: 5, members: ['yee'], invited: [] });
  w.W.conns.push({ other: '', dir: 'out', state: 'open', kind: 'gather', gid: 'old1', name: 'Lunch from the run before', at: 900e3 });
  for (let t = 1000e3; t <= 1000e3 + 330e3; t += DIRECTOR.TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  assert.ok(S.follow);
  assert.equal(w.W.acts.filter((a) => a.gid === 'old1').length, 0);
  assert.equal(S.pending.filter((p) => p.gid === 'old1').length, 0);
  // one called now is picked up
  w.W.inAt = 1335e3; w.W.conns.push({ other: '', dir: 'out', state: 'open', kind: 'gather', gid: 'new1', name: 'Coffee?', at: 1334e3 });
  w.W.real = 1338e3; await directorTick(S, w.D, 1338e3);
  assert.ok(S.pending.some((p) => p.gid === 'new1'));
  // the reset: an account's get-together for them leaves their own list, and their unanswered requests to accounts go
  assert.match(src, /if \(scope\?\.person && g && g\.owner !== scope\.person\) await doStub\(env\.CONTACT, `cev\|\$\{scope\.person\}`\)\.cevDrop\(`g:\$\{gid\}`\)/);
  // a guest of an ended table does not leave it again (that wrote the person's row back after the host's cancel)
  assert.match(src, /if \(g && !\["cancelled", "done"\]\.includes\(g\.status\)\) \{\n\s+const r = g\.owner === bot \? await G\.gCancel\(bot\) : await G\.gLeave\(bot\);/);
  assert.match(src, /x\.dir === "out" && x\.state === "wait" && x\.other\)\) \{\n\s+if \(!await mayAct\(x\.other, node\)/);
});

// 11-29, a browser walk: three people connected from Mutual and the story did not move for ten minutes; only a chat
// message woke a director gone quiet
test('a tap in Mutual wakes a quiet director, as a chat message does', () => {
  const at = src.indexOf('async function publicConn(req, env, sub)');
  const body = src.slice(at, src.indexOf('\nasync function ', at + 10));
  assert.match(body, /if \(req\.method === "POST" && simEnabled\(env\)\) await doStub\(env\.CONTACT, `simdir\|\$\{me\.pk\}`\)\.simDirPoke\(true\)/);
  // the tap counts as being here (the background goes on), kept apart from the state a running tick writes
  assert.match(src, /if \(tap\) await this\.ctx\.storage\.put\("simdir:tap", Date\.now\(\)\);/);
  assert.match(src, /const tap = await this\.ctx\.storage\.get\("simdir:tap"\);\n\s+if \(tap > \(S\.lastIn \|\| 0\)\) S\.lastIn = tap;/);
});

// 11-29, a browser walk: a simulated account's invitation is kept in the box, never pushed; only a chat message brought
// it to the page, so someone who only tapped in Mutual never saw it
test('the page poll shows a simulated invitation not shown yet; a real one stays with the chat turn', () => {
  const at = src.indexOf('this._ginvJust = [];');
  const block = src.slice(at, at + 3600);
  assert.match(block, /\n\s+if \(h\) \{\n/);
  assert.match(block, /const sim = g\.sim === true \|\| !!g\.simFor;\n\s+if \(o\.visit && !sim\) continue;/);
  assert.match(block, /await st\.put\(`ginv:\$\{gid\}`, Date\.now\(\)\);/);
  // a director's gathering is a simulated one, and its invitation is box-only
  assert.match(src, /const me = \{ \.\.\.await simWho\(env, bot\), simFor: director \}/);
  assert.match(src, /const sim = g\?\.sim === true \|\| !!g\?\.simFor \|\| simParty\(env, g\?\.owner\);/);
});

// 11-29 browser walk: the log lists items by key, and old waiting rows of ended gatherings took the four places
test('held invitations: the newest four that are still open, not the last four keys', () => {
  const at = src.indexOf('this._ginvJust = [];');
  const block = src.slice(at, at + 3600);
  assert.match(block, /\.sort\(\(a, b\) => tOf\(b\) - tOf\(a\)\)\.slice\(0, 12\)/);
  assert.match(block, /if \(told >= 4\) break;/);
  assert.match(block, /this\._ginvJust\.push\(gid\); told\+\+;/);
  assert.doesNotMatch(block, /!it\.gone\)\.slice\(-4\)/);
});

// 11-29, the user on Yusen's page: four invitations made 45 minutes apart while he was away came in one message, all
// "4/6 in", each line ending "@chenyusen"
test('simulated invitations reach the page one at a time, minutes apart, and none from hours ago', () => {
  const at = src.indexOf('this._ginvJust = [];');
  const block = src.slice(at, at + 3600);
  assert.match(src, /const SIM_INV_GAP_MS = 3 \* 6e4, SIM_INV_STALE_MS = 2 \* 36e5;/);
  assert.match(block, /simTold = Date\.now\(\) - \(await st\.get\("ginv:simlast"\) \|\| 0\) < SIM_INV_GAP_MS;/);
  assert.match(block, /if \(sim && Date\.now\(\) - \(g\.at \|\| 0\) > SIM_INV_STALE_MS\) \{ await st\.put\(`ginv:\$\{gid\}`, "stale"\); continue; \}/);
  assert.match(block, /if \(sim && simTold\) continue;\n\s+if \(sim\) \{ simTold = true; await st\.put\("ginv:simlast", Date\.now\(\)\); \}/);
  // the order: a stale one is set aside before the one-at-a-time check, so it never holds a newer one back
  assert.ok(block.indexOf('SIM_INV_STALE_MS') < block.indexOf('if (sim && simTold)'));
});

test('a get-together from the background: its line names nobody they ask, and its yeses come over several rounds', async () => {
  const w = world(), S = await run(w, { onTick: async () => { for (const c of w.W.conns) if (c.dir === 'in' && c.state === 'wait') c.state = 'open'; } });
  w.D.events = async () => [{ id: 'luma:1', title: 'Agents after-hours', kind: 'Meetup', when: 'Tue 12/8 19:00', where: 'Darling Harbour' }];
  const g0 = w.W.acts.filter((a) => a.kind === 'gatherNew').length;
  w.W.inAt = 330e3;
  for (let t = 330e3; t <= 330e3 + 7 * DIRECTOR.BG_MS; t += DIRECTOR.FOLLOW_TICK_MS) { w.W.real = t; await directorTick(S, w.D, t); }
  const g = w.W.acts.filter((a) => a.kind === 'gatherNew').slice(g0)[0];
  assert.ok(g);
  const brief = w.W.acts.find((a) => a.kind === 'speak' && a.bot === g.bot && /Agents after-hours/.test(a.prompt)).prompt;
  assert.doesNotMatch(brief, /among them/);
  assert.match(brief, /everyone you ask reads the same line/);
  const gid = Object.keys(S.gathers).find((k) => S.gathers[k].event === 'luma:1');
  const guests = g.invite.filter((x) => x !== 'yee');
  // every guest said yes in the end, but not all in the round the invitation went out
  const goes = w.W.acts.filter((a) => a.kind === 'gather:go' && a.gid === gid);
  assert.deepEqual(new Set(goes.map((a) => a.bot)), new Set(guests));
  assert.equal(S.gathers[gid].later.length, 0);
});
