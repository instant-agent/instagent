// 11-27, the user on Summon: "你就是会连接的人可以选邀请，然后别的就空着，其他人就可以被推荐到。这个挑不是必要的。", then "不用空位吧…
// mutual 的也可以优先…它也不用去填东西，就是一句话…设有多少人都爱设不设，可以设，这样就在mutual里面定着自己发的".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Gathering, gatherView, pickedGatherInvitees } from '../../relink-relay/live/network/gathering.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const mem = () => { const m = new Map(); return { m, async transaction(fn) { return fn(this); }, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k) }; };
function alarmStorage() {
  const rows = new Map();
  return {
    get: async k => structuredClone(rows.get(k)),
    put: async (k, v) => { rows.set(k, structuredClone(v)); },
    delete: async k => rows.delete(k),
    async transaction(fn) { return fn(this); },
    async getAlarm() { return this.alarm || null; },
    async setAlarm(t) { this.alarm = t; },
  };
}
const own = { pk: 'yusen', name: 'Yusen' };

test('one line, a size only if set, Mutuals first as invites; go puts them in', async () => {
  const G = new Gathering(mem());
  const { g } = await G.create({ id: 'a1b2c3d4e5', owner: own, title: '一起逛海报', mutuals_first: true, invite: [{ pk: 'mira', name: 'Mira' }, { pk: 'yusen', name: 'Yusen' }] });
  assert.deepEqual([g.size, g.status, g.mutuals_first, g.invited.map((x) => x.pk), g.members.map((m) => m.pk)], [null, 'open', true, ['mira'], ['yusen']]);
  const r = await G.answer('mira', 'go');
  assert.deepEqual([r.kind, r.g.members.map((m) => m.pk), r.g.invited[0].st], ['in', ['yusen', 'mira'], 'yes']);
  assert.equal((await G.answer('kai', 'go')).error, 'not_invited');
});

// 11-27, the user: "尽量是不要选，如果你要选，你就直接邀约你的 mutual 就好了…也可以从你还没有只是 view 的人里面去定向去邀"
test('asking: nobody screens; no size = in; a size = first come, then a waitlist that moves up', async () => {
  const G = new Gathering(mem());
  await G.create({ id: 'a1b2c3d4e5', owner: own, title: 'poster walk', size: 3 });
  assert.equal((await G.ask({ pk: 'kai', name: 'Kai' }, '')).kind, 'in');
  const f = await G.ask({ pk: 'dan', name: 'Dan' }, '');
  assert.deepEqual([f.kind, f.g.status], ['in', 'full']);
  const w = await G.ask({ pk: 'eve', name: 'Eve' }, 'keen');
  assert.deepEqual([w.kind, w.g.asks.map((x) => x.pk)], ['waiting', ['eve']]);
  const l = await G.leave('dan');
  assert.deepEqual([l.moved, l.g.members.map((m) => m.pk), l.g.asks.length, l.g.status], ['eve', ['yusen', 'kai', 'eve'], 0, 'full']);
  assert.equal((await G.leave('yusen')).error, 'owner');
  const N = new Gathering(mem());
  await N.create({ id: 'b1b2c3d4e5', owner: own, title: 'dinner' });
  for (const pk of ['a1', 'a2', 'a3', 'a4', 'a5']) assert.equal((await N.ask({ pk, name: pk }, '')).kind, 'in');
});

test('expanding or removing capacity admits the waitlist in order and resumes bounded pair work', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 });
  const storage = alarmStorage();
  let G = new Gathering(storage, () => true);
  const person = pk => ({ pk, name: pk });
  await G.create({ id: 'abcdeffedc', owner: own, size: 2, title: 'Fixture' });
  await G.invite(own.pk, [person('third')]);
  for (const pk of ['first', 'second', 'third', 'fourth']) await G.ask(person(pk));
  await G.update(own.pk, { size: 3 });
  assert.equal((await G.ask(person('later'))).kind, 'waiting');
  assert.deepEqual((await G.get()).members.map(m => m.pk), [own.pk, 'first', 'second']);
  await G.update(own.pk, { size: null });
  let g = await G.get();
  assert.deepEqual(g.members.map(m => m.pk), [own.pk, 'first', 'second', 'third', 'fourth', 'later']);
  assert.equal(g.invited[0].st, 'yes');
  assert.deepEqual(g.asks, []);
  assert.ok(await storage.getAlarm());
  const pairs = [], notices = [], inbox = [];
  const effects = {
    connect: async (g, a, b) => pairs.push([a.pk, b.pk].sort().join('|')),
    inbox: async (g, pk) => inbox.push(pk),
    tell: async (g, pk) => notices.push(pk),
  };
  await assert.rejects(G.deliverPromotions({ ...effects, connect: async () => { throw Error('transient'); } }, 1), /transient/);
  t.mock.timers.tick(1100);
  await G.deliverPromotions(effects, 1);
  assert.equal(pairs.length, 1);
  G = new Gathering(storage, () => true);
  await G.update(own.pk, { size: null });
  for (let n = 0; n < 24; n++) await G.deliverPromotions(effects, 1);
  assert.equal(pairs.length, 14);
  assert.equal(new Set(pairs).size, 14);
  assert.deepEqual(inbox, ['second', 'third', 'fourth', 'later']);
  assert.deepEqual(notices, inbox);
  assert.equal((await G.get()).members.some(m => m.promotion), false);
});

test('a cancelled gathering discards outstanding promotion work', async () => {
  const G = new Gathering(alarmStorage(), () => true);
  await G.create({ id: 'aaaabbbbcc', owner: own, size: 2, title: 'Fixture' });
  for (const pk of ['first', 'waiting']) await G.ask({ pk, name: pk });
  await G.update(own.pk, { size: 3 });
  await G.cancel(own.pk);
  await G.deliverPromotions({ connect: assert.fail, tell: assert.fail, inbox: assert.fail });
});

test('with capacity promotion off, the writer keeps the old layout and the alarm can finish work already committed', async () => {
  const storage = alarmStorage(), oldPath = new Gathering(storage);
  const person = pk => ({ pk, name: pk });
  await oldPath.create({ id: '0000111124', owner: own, size: 2, title: 'Fixture' });
  for (const pk of ['first', 'queued']) await oldPath.ask(person(pk));
  const { g } = await oldPath.update(own.pk, { size: 3 });
  assert.deepEqual(g.asks.map(p => p.pk), ['queued']);
  assert.equal(g.members.some(p => p.promotion), false);
  assert.equal(await storage.getAlarm(), null);
  const enabled = new Gathering(storage, owner => owner === own.pk);
  await enabled.update(own.pk, { size: 3 });
  const notified = [];
  await oldPath.deliverPromotions({ connect: async () => {}, inbox: async () => {}, tell: async (g, pk) => notified.push(pk) });
  assert.deepEqual(notified, ['queued']);
});

test('old records with both a free seat and a waitlist serve the queue before a new request or RSVP', async () => {
  for (const act of ['ask', 'go']) {
    const storage = alarmStorage(), G = new Gathering(storage, () => true);
    const person = pk => ({ pk, name: pk });
    await G.create({ id: '0000111122', owner: own, size: 2, title: 'Fixture', invite: [person('late')] });
    await G.ask(person('first'));
    await G.ask(person('queued'));
    const g = await G.get();
    await storage.put('g', { ...g, size: 3, status: 'open' });
    const result = act === 'ask' ? await G.ask(person('late')) : await G.answer('late', 'go');
    if (act === 'ask') assert.equal(result.kind, 'waiting');
    else assert.equal(result.error, 'full');
    assert.deepEqual((await G.get()).members.map(m => m.pk), [own.pk, 'first', 'queued']);
    assert.equal((await G.ask(person('queued'))).already, true);
    assert.ok(await storage.getAlarm());
  }
});

test('a failing promotion backs off, lets other members through and preserves the scheduled reminder', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 });
  const storage = alarmStorage(), G = new Gathering(storage, () => true);
  const person = pk => ({ pk, name: pk });
  await G.create({ id: '0000111123', owner: own, size: 2, title: 'Fixture',
    when: new Date(Date.now() + 3 * 3600000).toISOString() });
  const reminder = await G.armReminder(due => storage.setAlarm(due));
  for (const pk of ['first', 'stuck', 'healthy']) await G.ask(person(pk));
  await G.update(own.pk, { size: 4 });
  const notices = [];
  let fail = true, failures = 0;
  const effects = {
    connect: async (g, m) => { if (fail && m.pk === 'stuck') { failures++; throw Error('temporary'); } },
    inbox: async () => {}, tell: async (g, pk) => notices.push(pk),
  };
  // The runtime consumes the current alarm before executing the handler.
  for (let n = 0; n < 12 && storage.alarm < reminder; n++) {
    t.mock.timers.tick(storage.alarm - Date.now());
    storage.alarm = null;
    try { await G.deliverPromotions(effects); } catch (e) { assert.match(e.message, /temporary/); }
    await G.scheduleNext();
  }
  assert.equal(failures, 6);
  assert.deepEqual(notices, ['healthy']);
  assert.equal(storage.alarm, reminder);
  assert.ok((await G.get()).members.find(m => m.pk === 'stuck').promotion);
  fail = false;
  await G.update(own.pk, { size: 4 });
  assert.ok(storage.alarm < reminder);
  await G.deliverPromotions(effects);
  assert.deepEqual(notices, ['healthy', 'stuck']);
});

test('a late leave after cancellation cannot move a waitlisted attendee into the gathering', async () => {
  const G = new Gathering(mem());
  await G.create({ id: 'f1b2c3d4e5', owner: own, title: 'Fixture dinner', size: 2 });
  await G.ask({ pk: 'guest', name: 'Guest' }, '');
  await G.ask({ pk: 'next', name: 'Next' }, '');
  const before = structuredClone((await G.cancel(own.pk)).g);
  assert.equal((await G.leave('guest')).error, 'cancelled');
  assert.deepEqual(await G.get(), before);
});

test('the owner invites people they picked; only new ones are added', async () => {
  const G = new Gathering(mem());
  await G.create({ id: 'a1b2c3d4e5', owner: own, title: 'x' });
  assert.equal((await G.invite('kai', [{ pk: 'mira', name: 'Mira' }])).error, 'not_owner');
  assert.deepEqual((await G.invite('yusen', [{ pk: 'mira', name: 'Mira' }, { pk: 'yusen', name: 'Y' }])).added, ['mira']);
  assert.deepEqual((await G.invite('yusen', [{ pk: 'mira', name: 'Mira' }])).added, []);
  assert.equal((await G.answer('mira', 'go')).kind, 'in');
});

test('named invites check the owner’s viewed people, pair state and simulation boundary', async () => {
  const looked = [];
  const options = {
    directory: [{ handle: 'fixture-seen', name: 'Fixture Seen' }],
    viewed: async () => [{ handle: 'fixture-seen' }, { handle: 'fixture-quiet' }],
    pair: async h => { looked.push(h); return null; },
    mayReach: h => h !== 'fixture-quiet',
  };
  assert.deepEqual(await pickedGatherInvitees(['@FIXTURE-SEEN', 'fixture-seen'], 'host', options), {
    people: [{ pk: 'fixture-seen', name: 'Fixture Seen' }],
  });
  assert.deepEqual(await pickedGatherInvitees(['fixture-seen', 'fixture-quiet'], 'host', options), {
    error: 'not_picked', handles: ['fixture-quiet'],
  });
  assert.deepEqual(looked, ['fixture-seen', 'fixture-seen']);
  assert.deepEqual(await pickedGatherInvitees(null, 'host', options), { error: 'handles' });
  await assert.rejects(pickedGatherInvitees(['fixture-seen'], 'host', {
    ...options, pair: async () => { throw Error('unavailable'); },
  }), /unavailable/);
});

test('cancel by the owner only; the thread keeps members\' lines and the agent\'s', async () => {
  const G = new Gathering(mem());
  await G.create({ id: 'a1b2c3d4e5', owner: own, title: 'x' });
  await G.say('agent', '什么时候、在哪里方便？');
  await G.say('yusen', '12/8 下午');
  assert.deepEqual((await G.lines()).map((x) => [x.id, x.by]), [[1, 'agent'], [2, 'yusen']]);
  assert.equal((await G.cancel('kai')).error, 'not_owner');
  assert.equal((await G.cancel('yusen')).g.status, 'cancelled');
  assert.equal((await G.ask({ pk: 'z', name: 'Z' }, '')).error, 'cancelled');
});

test('someone it was suggested to sees what and how many, not who; the waitlist\'s notes only to the owner', async () => {
  const G = new Gathering(mem());
  await G.create({ id: 'a1b2c3d4e5', owner: own, title: 'x', size: 2 });
  await G.ask({ pk: 'kai', name: 'Kai' }, '');
  await G.ask({ pk: 'dan', name: 'Dan' }, 'hi');
  const g2 = await G.get();
  assert.equal(gatherView(g2, 'stranger').members, undefined);
  assert.deepEqual([gatherView(g2, 'stranger').count, gatherView(g2, 'stranger').open], [2, 0]);
  assert.equal(gatherView(g2, 'yusen').waitlist[0].note, 'hi');
  assert.equal(gatherView(g2, 'dan').mine, 'waiting');
  assert.equal(gatherView(g2, 'kai').waitlist[0].note, undefined);
});

test('the relay: Mutuals only from the owner\'s own log, never anyone else; matching reads the list, the agent reaches no one', () => {
  const r = src.slice(src.indexOf('async function gatherRoute('), src.indexOf('__name(gatherRoute'));
  const a = src.slice(src.indexOf('async function gatherAct('), src.indexOf('__name(gatherAct'));
  assert.match(src, /match_after: g\.mutuals_first \? g\.at \+ GATHER_MUTUALS_MS : g\.at/);
  assert.ok(!/gather[\s\S]{0,200}connKnockSend/.test(r + a), 'no request to meet is ever sent for a gathering');
});

// 11-27, the user's rule after the gathering eval: rank by the dimension asked about; food is a two-way condition for a
// meal; never infer religion
test('parts carry a side and stated conditions in their own words; a gathering\'s line gets parts for matching', async () => {
  const { normParts } = await import('../../relink-relay/live/ctx-judge.js');
  const j = readFileSync(new URL('../../relink-relay/live/ctx-judge.js', import.meta.url), 'utf8');
  assert.deepEqual(normParts([{ text: 'halal dinner', dims: ['taste'], keywords: ['清真', 'halal'], must: true, side: 'life' }, { text: 'RL', dims: ['interest'] }], ['taste', 'interest']).map((p) => [p.side, p.must]), [['life', true], ['work', false]]);
  assert.match(j, /"halal" is never "Muslim"/);
  assert.match(j, /Food or drink is never a part/);
  const P = await import('../../relink-relay/live/ctx-judge.js');
  const jj = P.parseJudge({ refers_to: 'none', action: 'new_find', parts: [{ text: 'dinner', side: 'life' }], meal: '吃素 vegetarian' }, {}, 'x', { dims: ['taste'] });
  assert.equal(jj.meal, '吃素 vegetarian');
  assert.match(j, /a social ask \(dinner, a run, drinks\) is ranked on life only/);
  assert.match(src, /r\.g = await G\.gSetParts\(await gatherParts\(env, title\)\)/);
  assert.match(src, /skipped: g\.skipped \|\| \[\], parts: g\.parts \|\| \[\]/);
  const G = new Gathering(mem());
  await G.create({ id: 'a1b2c3d4e5', owner: own, title: '周五清真晚饭' });
  const sp = await G.setParts({ parts: [{ text: 'dinner', side: 'life', must: false }], meal: '清真 halal' });
  assert.deepEqual([sp.parts[0].side, sp.meal], ['life', '清真 halal']);
  assert.match(src, /parts: g\.parts \|\| \[\], meal: g\.meal \|\| ""/);
});

// 11-27, the user: "那个参加一个cluster 人应该就自动全部连上了"
test('joining a gathering connects them with every other member, never over a block or a no', async () => {
  const { ConnectionPair, connectionView } = await import('../../relink-relay/live/network/connection.js');
  const pair = (c0) => { const m = mem(); if (c0) m.m.set('c', c0); m.setAlarm = async () => {}; m.getAlarm = async () => null; return new ConnectionPair(m, async () => {}, async () => {}); };
  const P = pair();
  const r = await P.joinOpen('kai', 'yusen', { kai: { name: 'Kai', handle: 'kai' }, yusen: { name: 'Yusen', handle: 'yusen' } }, 'gather:a1b2c3d4e5');
  assert.equal(r.opened, true);
  assert.deepEqual([connectionView(r.c, 'yusen').state, connectionView(r.c, 'yusen').how], ['open', 'gather']);
  assert.equal(connectionView(r.c, 'yusen').via, 'gather:a1b2c3d4e5');
  assert.match(src, /gather_line: \(await gStub\(env, String\(it\.via\)\.slice\(7\)\)\.gGet\(\)/);
  assert.equal((await P.joinOpen('kai', 'yusen', {}, 'gather:x')).already, 'open');
  assert.equal((await pair({ state: 'blocked', by: 'kai', from: 'kai', to: 'yusen' }).joinOpen('kai', 'yusen', {}, 'gather:x')).blocked, true);
  assert.equal((await pair({ state: 'closed', how: 'decline', by: 'yusen', from: 'kai', to: 'yusen' }).joinOpen('kai', 'yusen', {}, 'gather:x')).closed, true);
  const k = await pair({ state: 'knock', from: 'kai', to: 'yusen', note: 'hi', at: 1, expires: Date.now() + 1e6, who: {} }).joinOpen('yusen', 'kai', {}, 'gather:x');
  assert.deepEqual([k.c.state, k.c.from, k.c.expires], ['open', 'kai', undefined]);
  const a = src.slice(src.indexOf('async function gatherAct('), src.indexOf('__name(gatherAct'));
  assert.equal((a.match(/await gatherConnect\(env, r\.g, /g) || []).length, 3, 'go, ask (in), and moving up from the waitlist');
});

// 11-27, testing's Summon v2 walk: an invitee could not answer in chat; a sim owner was offered real people
test('an open invitation is in the chat\'s STATE and gather_answer answers it; invitations never cross the test-account line', () => {
  assert.match(src, /lines\.push\(`Invited to a gathering, not answered yet: /);
  assert.match(src, /it\.kind === "gather" && it\.dir === "in" && it\.state === "wait" && !it\.gone/);
  assert.match(src, /- gather_answer \{gid, act: "go"\|"not"\}/);
  assert.match(src, /\|knock_answer\|gather_answer\|summon\|tell\|/);
  assert.match(src, /const r = await gatherAct\(env, me, act, \{ gid: String\(a\.gid\) \}/);
  // the one way through (11-28): between someone in simulation mode and an account a director may play (simPair)
  assert.match(src, /\(isQuiet\(env, me\.pk\) === isQuiet\(env, it\.other\) \|\| await simPair\(env, me\.pk, it\.other\)\)\) invite\.push\(/);
  assert.match(src, /async function simPair\(env, a, b\) \{\n  if \(!simEnabled\(env\)\) return false;/);
  assert.match(src, /if \(await inSim\(p\) && \(await inSim\(q\) \|\| await deps\.mayAct\(q, SIM_SOURCE_NODE\)\)\) return true;/);
});

test('Viewed rows say whether a Summon may invite them (the test-account line)', () => {
  assert.match(src, /return \{ \.\.\.r, invitable: isQuiet\(env, r\.handle\) === qMe && orgOk\(h, r\.handle\),/);
});

// 11-27, testing: a fresh session's "yes" answered an invitation it had never shown
test('an invitation this chat has not shown is shown first, and a bare yes in that same message is not its answer', () => {
  const f = src.slice(src.indexOf('  async hHeld(contact, onPart, o = {}) {'), src.indexOf('this._heldShown = out.length > 0;'));
  assert.match(f, /if \(await st\.get\(`ginv:\$\{gid\}`\)\) continue;/);
  assert.match(f, /this\._ginvJust\.push\(gid\);/);
  assert.match(src, /It was shown to them only now, at the start of this turn, after they wrote their message: answer it from this message only when the message itself names this gathering/);
});
