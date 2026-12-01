import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { PersonLog, PendingLog, personLogTables, turnEvents, backfillRows, KEEP_MS } from '../../relink-relay/live/instant/person-log.js';

// 11-25, the user: "这个需要，这样才好基于人的持续行为做更好的networking 推荐？换设备的应该按用户归一"
const mkSql = () => { const db = new DatabaseSync(':memory:'); return { exec(q, ...a) { if (/^\s*(SELECT|PRAGMA)/i.test(q)) { const r = db.prepare(q).all(...a); return { toArray: () => r }; } if (a.length) db.prepare(q).run(...a); else db.exec(q); return { toArray: () => [] }; } }; };
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a turn becomes events: search, page, grid, opens, knocks, rules, self', () => {
  const ev = turnEvents({ now: 5, search: { need: 'agent memory', conditions: { city: 'Sydney' }, drawn: ['a', 'b'] }, opens: [{ who: 'a', from: { kind: 'search', n: 1 } }, null], knocks: [{ to: 'b', with_note: true }], rule: { add: { student: 'no' }, drop: [], words: 'no students from now on' }, self: 'wants co-authors' });
  assert.deepEqual(ev.map((e) => e.kind), ['search', 'open', 'knock', 'rule', 'self']);
  assert.equal(turnEvents({ search: { need: 'x', drawn: ['a'], page: true } })[0].kind, 'page');
  assert.deepEqual(turnEvents({ rule: { add: {}, drop: [] } }), [], 'an empty rule change is no event');
});

test('the log keeps order, counts opens per person, never takes a row twice, and drops old rows but not rules', () => {
  const sql = mkSql(); personLogTables(sql);
  let now = 1e12;
  const log = new PersonLog(sql, () => now);
  const r = (uid, at, kind, data, session = 'web-s1') => ({ uid, at, session, kind, data });
  assert.equal(log.append([r('u1', now, 'search', { need: 'x', drawn: ['a'] }), r('u2', now + 1, 'open', { who: 'a', from: { kind: 'search', n: 1 } }), r('u3', now + 2, 'open', { who: 'a', from: { kind: 'named' } }, 'feishu-x')]), 3);
  assert.equal(log.append([r('u2', now + 1, 'open', { who: 'a', from: {} })]), 0, 'the same row again: nothing');
  assert.deepEqual(log.viewed().map((v) => [v.handle, v.opens, v.last_source.kind]), [['a', 2, 'named']]);
  assert.deepEqual(log.rows({ session: 'web-s1' }).map((x) => x.kind), ['search', 'open'], 'one session read alone');
  assert.equal(log.rows().length, 3);
  log.append([r('rule1', now, 'rule', { add: { student: 'no' }, drop: [], words: 'no students' })]);
  now += KEEP_MS + 10;
  log.append([r('u9', now, 'self', { note: 'later' })]);
  assert.deepEqual(log.rows().map((x) => x.kind), ['rule', 'self'], 'rows past 90 days go, rules stay');
  assert.equal(log.viewed()[0].opens, 2, 'counts are kept');
  assert.deepEqual(log.counts().by_kind, { rule: 1, self: 1 });
});

// main, 11-25 (i): two devices bound within seconds must not move twice or interleave rows
test('two devices handing over their held rows at the same moment: each row once, each device in its own order', () => {
  const T = Date.now(), person = mkSql(); personLogTables(person);
  const log = new PersonLog(person);
  const devs = ['web-sA', 'feishu-B'].map((c) => { const s = mkSql(); personLogTables(s); const p = new PendingLog(s); p.put([{ kind: 'search', at: T + 10, data: { need: c + ' 1' } }, { kind: 'open', at: T + 11, data: { who: 'x', from: { kind: 'search', n: 1 } } }, { kind: 'search', at: T + 12, data: { need: c + ' 2' } }]); return { c, p }; });
  // both send what they hold; one of them retries (the first answer was lost) before dropping its rows
  const held = devs.map((d) => d.p.peek(d.c));
  log.append(held[0].map(({ _id, ...x }) => x)); log.append(held[1].map(({ _id, ...x }) => x)); log.append(held[0].map(({ _id, ...x }) => x));
  devs.forEach((d, i) => d.p.drop(held[i].map((x) => x._id)));
  const all = log.rows();
  assert.equal(all.length, 6, 'six rows, none twice');
  for (const c of ['web-sA', 'feishu-B']) assert.deepEqual(log.rows({ session: c }).map((x) => x.data.need || x.kind), [c + ' 1', 'open', c + ' 2'], 'each device keeps its own order');
  assert.equal(log.viewed()[0].opens, 2);
  assert.deepEqual(devs.map((d) => d.p.peek(d.c).length), [0, 0], 'nothing left to hand over');
  // and a uid is the device's own: two devices can never collide on one
  assert.notEqual(held[0][0].uid, held[1][0].uid);
});

test('the relay writes the turn after the reply, to self|<handle>, never from a test view, and only with PERSON_LOG', () => {
  assert.ok(src.includes('if (this.env.PERSON_LOG === "on" && !this._as && firstX) try {'));
  assert.ok(src.includes('this.ctx.waitUntil(this.plogTurn(contact, me, ev, ctxBefore)'));
  assert.ok(src.includes('await doStub(this.env.CONTACT, `self|${handle}`).plogAppend(rows, handle);'));
  assert.ok(src.includes('if (this.env.PERSON_LOG !== "on" || this._as ||'));
  assert.ok(/^PERSON_LOG = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')), 'production too, on the word of the user (11-25)');
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), /^PERSON_LOG = "on"$/m);
  // never the PERSON object (their bot answers other people), and wiped with the bot
  assert.ok(!/doStub\(env\.PERSON, [^)]*\)\.plog/.test(src) && !/doStub\(this\.env\.PERSON, [^)]*\)\.plog/.test(src));
});

// step b: rules hold on every device of a person; a chat's older state goes into the log once
test('a rule set on one device holds on another; lifted on either, it is gone on both', async () => {
  const C = await import('../../relink-relay/live/ctx-judge.js');
  const sql = mkSql(); personLogTables(sql); const log = new PersonLog(sql);
  const T = Date.now();
  log.append([{ uid: 'phone#1', at: T, session: 'feishu-p', kind: 'rule', data: { add: { student: 'no' }, drop: [], words: '以后不要学生' } }]);
  // the laptop's chat has its own older state and no rule
  const laptop = { at: T, filters: {}, last: { kind: 'none', items: [] }, standing: { city: 'Paris' } };
  const merged = C.personRules(laptop, log.rules().rows);
  assert.deepEqual([merged.standing.student, merged.standing.city, merged.standing_said.student.words], ['no', '', '以后不要学生'], 'the log is the person\'s rules: the chat\'s own older one does not survive beside it');
  const CS = C.judgeState(merged, { now: T + 1, session: true });
  assert.equal(C.findArgs(C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'RL' } } }, CS), CS, { need: 'RL' }).filters.student, 'no');
  log.append([{ uid: 'laptop#1', at: T + 5, session: 'web-s1', kind: 'rule', data: { add: {}, drop: ['student'], words: '学生也行' } }]);
  const after = C.personRules(merged, log.rules().rows);
  assert.ok(!after.standing && !after.standing_said);
  assert.equal(new PersonLog(mkSql().exec('SELECT 1') && (() => { const q = mkSql(); personLogTables(q); return q; })()).rules().none, true, 'a log with no rule leaves the chat\'s own');
});

test('backfill: a chat\'s rules, searches, opens and knocks go over once, marked, and twice is still once', () => {
  const ctx = { at: Date.now(), standing: { student: 'no', city: '', exclude: [], other: [], seniority: '' }, standing_said: { student: { words: 'skip students' } }, hist: { qs: [{ b: 1, n: 1, q: 'agent memory' }, { b: 2, q: '' }, { b: 3, n: 1, page: true, q: 'agent memory' }], opened: [{ handle: 'a', label: 'A', from: 'agent memory', n: 2 }], knocked: [{ handle: 'b', label: 'B' }] } };
  const rows = backfillRows('web-s1', ctx);
  assert.deepEqual(rows.map((r) => r.kind), ['rule', 'search', 'grid', 'page', 'open', 'knock']);
  assert.ok(rows.every((r) => r.data.backfilled && r.uid.startsWith('web-s1#mig#')));
  assert.deepEqual(rows[0].data.add, { student: 'no' });
  const sql = mkSql(); personLogTables(sql); const log = new PersonLog(sql);
  assert.equal(log.append(rows), 6); assert.equal(log.append(backfillRows('web-s1', ctx)), 0);
  assert.equal(log.viewed()[0].handle, 'a');
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('const mig = await this.ctx.storage.get("plog:migrated") ? [] : backfillRows(contact, ctxBefore);'));
  assert.ok(idx.includes('if (plogRulesP) { const pr = await plogRulesP; if (pr && !pr.none) route.ctx = personRules(route.ctx, pr.rows); }'));
  assert.ok(idx.includes('const plogRulesP = this.env.PERSON_LOG === "on" && me && !this._as ?'));
});

// step c. main, 11-25 (ii): signals must never feed a suggestion TO someone else about the asker
test('signals: only for the log\'s owner, about the owner\'s own interests; no way to read them for anyone else', async () => {
  const { ownSignals } = await import('../../relink-relay/live/instant/person-log.js');
  const sql = mkSql(); personLogTables(sql); const log = new PersonLog(sql), T = Date.now();
  log.append([
    { uid: 'a1', at: T, session: 'web-s1', kind: 'search', data: { need: 'agent memory', conditions: { city: 'Sydney' }, drawn: ['bob', 'cat'] } },
    { uid: 'a2', at: T, session: 'web-s1', kind: 'open', data: { who: 'bob', from: { kind: 'search', n: 1 } } },
    { uid: 'a3', at: T, session: 'web-s1', kind: 'knock', data: { to: 'bob', with_note: true } },
    { uid: 'a4', at: T, session: 'web-s1', kind: 'rule', data: { add: { student: 'no' }, drop: [], words: 'no students' } },
  ]);
  const mine = log.signals('ann', 'ann', T);
  assert.equal(mine.audience, 'self');
  assert.deepEqual([mine.topics[0].last, mine.conditions[0].last], [T, T], 'when each was last searched');
  assert.deepEqual([mine.topics[0].value, mine.conditions[0].value, mine.interested_in[0].handle, mine.asked_to_meet[0], mine.rules[0].add.student], ['agent memory', 'city:Sydney', 'bob', 'bob', 'no']);
  // asked for by anyone but the owner (bob, or a suggestion being built for bob): nothing
  assert.equal(log.signals('bob', 'ann', T), null);
  assert.equal(log.signals('ann', '', T), null, 'a log that does not know its owner gives nothing');
  // nothing in it says who looked at the owner, and the reader takes one handle: the person the suggestions are for
  assert.ok(!/viewed_by|looked_at_by|interested_in_me|viewers/.test(JSON.stringify(mine)));
  assert.equal(ownSignals.length, 2, 'ownSignals(env, viewer): no separate subject');
  const calls = [];
  const env = { PERSON_LOG: 'on', CONTACT: { idFromName: (n) => n, get: (id) => ({ plogSignals: async (f) => { calls.push([id, f]); return null; } }) } };
  await ownSignals(env, 'Ann');
  assert.deepEqual(calls, [['self|ann', 'ann']], 'the log read and the person it is read for are one and the same');
  assert.equal(await ownSignals({ ...env, PERSON_LOG: undefined }, 'ann'), null);
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('async plogSignals(forHandle) { return new PersonLog(this.ctx.storage.sql).signals(forHandle, await this.ctx.storage.get("plog:owner")); }'));
  assert.ok(idx.includes('.plogAppend(rows, handle);'));
});

test('Mutual "Viewed": the signed-in member\'s own opens, never themselves, behind PERSON_LOG and the test gate', () => {
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const a = idx.indexOf('async function publicViewed('), f = idx.slice(a, idx.indexOf('async function publicConn(', a));
  assert.ok(f.includes('if (env.PERSON_LOG !== "on") return out({ error: "off" }, 404);') && f.includes('const h = await ownerOf(env, session)') && f.includes('`self|${h}`') && f.includes('rows.filter((r) => r.handle !== h)'));
  // Routing and staging authorization are exercised through runRoute and the
  // real Worker in relay-instant-routing*.test.mjs.
});

// 11-25, the user via interface: "agent 碰过的就可以算 viewed"
test('viewed: the people the agent showed count as shown, opened wins, sorted by the latest of the two', async () => {
  const { markShown, VIEWED_CAP } = await import('../../relink-relay/live/instant/person-log.js');
  const sql = mkSql(); personLogTables(sql); const T = Date.now(); const log = new PersonLog(sql, () => T + 100, 'ann');
  log.append([
    { uid: 's1', at: T, session: 'web-s1', kind: 'search', data: { need: 'agent memory', drawn: ['bob', 'cat', 'ann'] } },
    { uid: 'g1', at: T + 1, session: 'web-s1', kind: 'grid', data: { from: 'neurips-agenda', drawn: ['dan'] } },
    { uid: 'o1', at: T + 2, session: 'web-s1', kind: 'open', data: { who: 'bob', from: { kind: 'search', n: 1 } } },
    { uid: 'p1', at: T + 3, session: 'network', kind: 'shown', data: { who: ['eve'], from: { kind: 'pick' } } },
  ]);
  const v = log.viewed();
  assert.deepEqual(v.map((r) => [r.handle, r.level, r.opens]), [['eve', 'shown', 0], ['bob', 'opened', 1], ['dan', 'shown', 0], ['cat', 'shown', 0]], 'newest first; never the owner');
  assert.deepEqual([v.find((r) => r.handle === 'cat').last_source, v.find((r) => r.handle === 'dan').last_source.kind, v[0].last_source.kind], [{ kind: 'search', query: 'agent memory', n: 2 }, 'answer', 'pick']);
  assert.equal(v.find((r) => r.handle === 'bob').shown, 1, 'opened keeps how often it was shown');
  // interest for networking is opened only: shown people are not interest
  assert.deepEqual(log.signals('ann', 'ann', T).interested_in.map((x) => x.handle), ['bob']);
  // the cap drops shown-only people first, never an opened one
  const many = Array.from({ length: VIEWED_CAP + 5 }, (_, i) => `p${i}`);
  log.append([{ uid: 's2', at: T + 10, session: 'web-s1', kind: 'search', data: { need: 'x', drawn: many } }]);
  const after = log.viewed(VIEWED_CAP);
  assert.equal(log.counts().people_viewed, VIEWED_CAP);
  assert.ok(log.viewed(VIEWED_CAP, { level: 'opened' }).some((r) => r.handle === 'bob'), 'the opened one stays');
  assert.equal(after.length, VIEWED_CAP);
  // the picks writer: the receiver's log, never themselves, flag-gated
  const calls = []; const env = { PERSON_LOG: 'on', CONTACT: { idFromName: (n) => n, get: (id) => ({ plogAppend: async (rows, o) => { calls.push([id, o, rows[0].kind, rows[0].data.who]); return 1; } }) } };
  await markShown(env, 'Ann', ['bob', 'ann', 'cat']);
  assert.deepEqual(calls, [['self|ann', 'ann', 'shown', ['bob', 'cat']]]);
  assert.equal(await markShown({ ...env, PERSON_LOG: undefined }, 'ann', ['bob']), 0);
});

// main, 11-25: someone they asked to meet is "knocked", above opened, with the time; never evicted by shown ones
test('viewed: a knocked person is level knocked, with its time', () => {
  const sql = mkSql(); personLogTables(sql); const T = Date.now(); const log = new PersonLog(sql, () => T + 50, 'ann');
  log.append([
    { uid: 'k0', at: T, session: 'web-s1', kind: 'search', data: { need: 'x', drawn: ['wei', 'bob'] } },
    { uid: 'k1', at: T + 1, session: 'web-s1', kind: 'open', data: { who: 'bob', from: { kind: 'search', n: 2 } } },
    { uid: 'k2', at: T + 2, session: 'web-s1', kind: 'knock', data: { to: 'wei', with_note: true } },
    { uid: 'k3', at: T + 3, session: 'web-s1', kind: 'knock', data: { to: 'zed', with_note: false } },
    { uid: 'k4', at: T + 4, session: 'web-s1', kind: 'knock', data: { to: 'ann' } },
  ]);
  const v = Object.fromEntries(log.viewed().map((r) => [r.handle, r]));
  assert.deepEqual([v.wei.level, v.wei.knocked_at, v.wei.shown, v.bob.level, v.zed.level, v.zed.opens, 'ann' in v], ['knocked', T + 2, 1, 'opened', 'knocked', 0, false]);
  assert.equal(log.viewed()[0].handle, 'zed', 'newest by the latest of the three times');
});

test('a search keeps why each person came up, and viewed hands it back (11-27, Mutual read "方向相近" for everyone)', () => {
  const sql = mkSql(); personLogTables(sql); const log = new PersonLog(sql, () => 1e12, 'me');
  log.append([{ uid: 's1', at: 1e12, session: 'web-x', kind: 'search', data: { need: 'agent memory', drawn: ['ann-a1', 'bob'], why: { 'ann-a1': '你的长任务，正好给她的记忆出题。' } } }]);
  const v = Object.fromEntries(log.viewed().map((r) => [r.handle, r]));
  assert.equal(v['ann-a1'].last_source.why, '你的长任务，正好给她的记忆出题。');
  assert.equal(v['ann-a1'].last_source.query, 'agent memory');
  assert.equal(v.bob.last_source.why, undefined);
});

test('a network pick keeps the pairwise why for each person on the card', () => {
  const sql = mkSql(); personLogTables(sql); const log = new PersonLog(sql, () => 1e12, 'me');
  log.append([{ uid: 'p1', at: 1e12, session: 'network', kind: 'shown', data: { who: ['ann-a1', 'bob'], from: { kind: 'pick', card: 'c1', why: { bob: '你们都在做长程记忆。' } } } }]);
  const v = Object.fromEntries(log.viewed().map((r) => [r.handle, r]));
  assert.deepEqual(v.bob.last_source, { kind: 'pick', card: 'c1', why: '你们都在做长程记忆。' });
  assert.deepEqual(v['ann-a1'].last_source, { kind: 'pick', card: 'c1' });
});

// 11-29 data review: a failed hand-over to self|<handle> lost the turn's own events (only the held rows stayed pending)
test('a failed hand-over keeps the turn\'s events pending', () => {
  assert.match(src, /try \{ await doStub\(this\.env\.CONTACT, `self\|\$\{handle\}`\)\.plogAppend\(rows, handle\); \}\n\s*catch \(e\) \{ pend\.put\(events\); throw e; \}\n\s*pend\.drop\(held\.map/);
});

// 11-29 data review: a phone (Loop) contact's thread is the bare contact, not "<contact>|enam"; roomSaid read an empty object for them
test('what someone said in the room is read from their own thread on every channel', () => {
  assert.ok(src.includes('return c ? connThread(env, c).roomSaid() : []; },'));
  assert.ok(!/doStub\(env\.CONTACT, c \+ "\|enam"\)\.roomSaid\(\)/.test(src));
});
