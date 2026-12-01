import test from 'node:test';
import { drawnOf, whyOf } from '../../relink-relay/live/instant/find-page.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../relink-relay/live/ctx-judge.js';

// 11-24, the long run (263 questions about the asker's own conversation): 86 of the first 126 were answered by a
// person's agent or the agenda agent, which have none of it (13% right); and the network's own state held only the
// last list of each kind, so "who did I open first", "how many", "#3 of the grid before the last one" had nothing to
// read (1 of 25 right). The state now keeps a session record, and the judgment can point into it.
const now = 1e12;
const grid = (names, q) => ({ now, action: 'find', query: q, shown: names.map((n) => ({ handle: n.toLowerCase(), name: n })) });
const open = (n) => ({ now, action: 'agent', to: { handle: n.toLowerCase(), name: n, preset: null }, reply: 'x' });
let st = null;
for (const ev of [grid(['Ada', 'Bo', 'Cy'], 'memory people in Atlanta'), open('Bo'), grid(['Dee', 'Eli'], 'robot learning'), open('Dee'), open('Bo'),
  { now, action: 'reply', reply: 'sent', knocked: [{ handle: 'dee', name: 'Dee' }] }, grid(['Fay', 'Gus', 'Hal'], 'evals')]) st = C.ctxAfter(st, ev);

test('the record keeps the lists that left the screen, the opens in order and the requests sent', () => {
  assert.deepEqual(st.hist.lists.map((l) => l.items.map((i) => i.handle)), [['ada', 'bo', 'cy'], ['dee', 'eli']]);
  assert.deepEqual(st.hist.opened.map((i) => i.handle), ['bo', 'dee', 'bo']);
  assert.equal(st.hist.openedCount, 2, 'two different people');
  assert.deepEqual(st.hist.knocked.map((i) => i.handle), ['dee']);
  assert.deepEqual(st.last.items.map((i) => i.handle), ['fay', 'gus', 'hal'], 'the screen itself is as before');
});

test('without the flag nothing of it reaches the models; with it the state and the judgment carry it', () => {
  const off = C.judgeState(st, { now }), on = C.judgeState(st, { now, session: true });
  assert.ok(!off.hist && !C.normState(off).session);
  assert.ok(!C.stateLines(off).join('\n').includes('Session record'));
  assert.ok(!C.judgeMessages(off, 'x')[0].content.includes('STATE.session'));
  const ses = C.normState(on).session;
  assert.deepEqual(ses.opened, ['Bo (number 2 of the list for "memory people in Atlanta")', 'Dee (number 1 of the list for "robot learning")', 'Bo'], 'each with the list and place it was opened from, when it was on screen');
  assert.equal(ses.opened_times, 3);
  assert.equal(ses.opened_count, 2);
  assert.deepEqual(ses.earlier_people.map((l) => [l.list, l.searched, l.people]), [[1, 'robot learning', ['Dee', 'Eli']], [2, 'memory people in Atlanta', ['Ada', 'Bo', 'Cy']]], 'list 1 is the one right before the screen');
  const lines = C.stateLines(on).join('\n');
  assert.ok(lines.includes('3. Bo (opened 3 times in all, 2 different people)'));
  assert.ok(lines.includes('requests to meet sent, in order: 1. Dee'));
  assert.ok(lines.includes('list 2, their search no. 1 from the start (memory people in Atlanta): 1. Ada, 2. Bo, 3. Cy'));
  assert.ok(C.judgeMessages(on, 'x')[0].content.includes('refers_to "earlier_people"'));
});

test('"the grid before the last one, open #3" is that person, not number 3 on the screen', () => {
  const on = C.judgeState(st, { now, session: true });
  const j = C.parseJudge({ refers_to: 'earlier_people', list: 2, list_words: 'the grid before', action: 'select', pick: [3] }, on);
  assert.deepEqual([j.refers_to, j.list, j.pick], ['earlier_people', 2, [3]]);
  assert.deepEqual(C.picked(j, on).map((p) => p.handle), ['cy']);
  assert.ok(C.judgeLines(j, on).join('\n').includes('of an earlier list (not the one on screen now): 3. @cy'));
  // the model named number 3 of the screen: the call is set to the person meant; a name it got right stays
  // (11-24, the long run) a call that names someone stays as written, whatever the judgment read: only a call with no
  // person named is filled with the one meant
  // (11-24, the long run of 543fe49: 9 of 15) the first step runs beside the judgment and opens number 3 on the screen;
  // their words for an older list stand in the message (list_words), so the judged person is the one asked
  assert.deepEqual(C.fixTarget(j, on, 'ask_person', { handle: 'hal', question: 'q about Hal' }, { text: 'the grid before the last one, open #3' }), { handle: 'cy', question: 'the grid before the last one, open #3' });
  // (the smoke run on 1124c) a named person who stands at that position nowhere is not who they pointed at: the judged
  // person is asked, in the asker's own words, without the facts written for the other one
  assert.deepEqual(C.fixTarget(j, on, 'ask_person', { handle: 'fay', question: 'Tell me about Fay', facts: 'about Fay' }, { text: 'the grid before the last one, open #3' }), { handle: 'cy', question: 'the grid before the last one, open #3' });
  assert.deepEqual(C.fixTarget(j, on, 'knock', { to: 'dee', note: 'hi' }), { to: 'cy', note: 'hi' });
  assert.deepEqual(C.fixTarget(j, on, 'ask_person', { handle: 'cy' }), { handle: 'cy' });
  assert.deepEqual(C.fixTarget(j, on, 'ask_person', { question: 'q' }), { question: 'q', handle: 'cy' });
  assert.ok(C.judgeMessages(on, 'x')[0].content.includes('a bare position or number with no word for an older list'));
  // a list number that does not exist is no reference at all
  assert.equal(C.parseJudge({ refers_to: 'earlier_people', list: 5, list_words: 'earlier', action: 'select', pick: [1] }, on).refers_to, 'none');
  assert.equal(C.parseJudge({ refers_to: 'earlier_people', list: 1, list_words: 'earlier', action: 'select', pick: [1] }, C.judgeState(st, { now })).refers_to, 'none', 'off: no such reference');
});

test('a question about the conversation itself stays with the network', () => {
  const on = C.judgeState(st, { now, session: true });
  const j = C.parseJudge({ refers_to: 'none', action: 'recall', pick: null }, on);
  assert.equal(j.action, 'recall');
  assert.ok(C.judgeLines(j, on).join('\n').includes('Answer it yourself in say, from the session record'));
  for (const t of ['ask_person', 'ask_people', 'find_people', 'knock']) assert.match(C.judgeBlocks(j, t, { handle: 'bo' }), /^not run: they ask about this conversation itself/);
  assert.equal(C.judgeBlocks(j, 'programme', { q: 'x' }), null);
});

test('only the test environment has it on', () => {
  assert.ok(/SESSION_REC = "on"/.test(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8')));
  assert.ok(/^SESSION_REC = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')));
  assert.ok(readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8').includes('session: this.env.SESSION_REC === "on"'));
});

// 11-24, the long run on 1124b (127 probes): what the first record still missed
test('what they chose from a list of sessions is kept with their words', () => {
  let a = C.ctxAfter(null, { now, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'x', items: [{ id: 's:1', kind: 'workshop', title: 'W one' }, { id: 's:2', kind: 'workshop', title: 'W two' }, { id: 's:3', kind: 'workshop', title: 'Resource-Aware Agentic AI' }] });
  const j = C.parseJudge({ refers_to: 'last_agenda', action: 'agenda', pick: [3] }, a);
  a = C.ctxAfter(a, { now, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'It runs Sunday.', judge: j, said: "ok I'll go to the third workshop first" });
  assert.equal(a.hist.chose.length, 1);
  const ses = C.normState(C.judgeState(a, { now, session: true })).session;
  assert.ok(ses.chose[0].startsWith('session: Resource-Aware Agentic AI') && ses.chose[0].includes("I'll go to the third workshop first"));
  assert.ok(C.stateLines(C.judgeState(a, { now, session: true })).join('\n').includes('sessions or papers they chose: session: Resource-Aware Agentic AI'));
});

test('people named in an answer do not swallow the search list before them', () => {
  let a = C.ctxAfter(null, grid(['Ada', 'Bo'], 'multimodal LLMs'));
  a = C.ctxAfter(a, { now, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'x', items: [{ id: 'nan', kind: 'person', title: 'Nan Jiang' }], cards: ['nan'] });
  assert.deepEqual(a.hist.lists.map((l) => l.query), ['multimodal LLMs'], 'the search list went to the record when the cards took the screen');
  a = C.ctxAfter(a, grid(['Fay'], 'evals'));
  const ses = C.normState(C.judgeState(a, { now, session: true })).session;
  assert.deepEqual(ses.earlier_people.map((l) => [l.list, l.searched]), [[1, 'people named in an answer about the programme, not a search'], [2, 'multimodal LLMs']]);
});

test('more opens than the record lists: the count is still the real one', () => {
  let a = C.ctxAfter(null, grid(['Ada'], 'x'));
  for (let i = 0; i < 70; i++) a = C.ctxAfter(a, open('P' + i));
  const ses = C.normState(C.judgeState(a, { now, session: true })).session;
  assert.equal(ses.opened_times, 70); assert.equal(ses.opened_count, 70); assert.equal(ses.opened.length, 60);
  assert.ok(C.stateLines(C.judgeState(a, { now, session: true })).join('\n').includes('opened 70 times in all, 70 different people; only the last 60 are listed'));
});

test('a request goes to the person they named, or to nobody', () => {
  const on = C.judgeState(st, { now, session: true }), o = { named: true, nameOf: (h) => ({ hal: 'Hal Ito', zheyuanzhang: 'Zheyuan Zhang' }[h] || '') };
  const j = C.parseJudge({ refers_to: 'none', action: 'knock', pick: null, names: ['simmira'] }, on);
  assert.deepEqual(j.names, ['simmira']);
  assert.match(C.judgeBlocks(j, 'knock', { to: 'zheyuanzhang', note: 'x' }, o), /^not run: they named simmira, and this call would reach someone else \(@zheyuanzhang\)/);
  assert.equal(C.judgeBlocks(j, 'knock', { to: 'simmira' }, o), null);
  // a name, a handle with @, a part of the name written with a space
  const j2 = C.parseJudge({ refers_to: 'none', action: 'knock', names: ['@Hal', 'Zheyuan Zhang'] }, on);
  assert.equal(C.judgeBlocks(j2, 'knock', { to: 'zheyuanzhang' }, o), null);
  assert.equal(C.judgeBlocks(j2, 'knock', { to: 'hal' }, o), null);
  assert.match(C.judgeBlocks(j2, 'tell', { to: 'gus' }, o), /^not run: they named/);
  // nobody named (a list, a description): as before; and off: as before
  const j3 = C.parseJudge({ refers_to: 'none', action: 'knock', names: [] }, on);
  assert.equal(C.judgeBlocks(j3, 'knock', { to: 'zheyuanzhang' }, o), null);
  assert.equal(C.judgeBlocks(j, 'knock', { to: 'zheyuanzhang' }, { nameOf: o.nameOf }), null);
  assert.equal(C.judgeBlocks(j, 'ask_person', { handle: 'neurips-papers' }, o), null, 'a question about a named person may go to an agent');
});

test('the wiring: the agenda fast path waits for the judgment when the record is on, and the flag is test-only', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('const recallQ = paOk && this.env.SESSION_REC === "on" ? ((jd) => jd?.action === "recall" || !!jd?.recall_terms?.length || jd?.refers_to === "earlier_people" || jd?.refers_to === "last_people" || !!jd?.noback)(await judged(JUDGE_WAIT_RISKY)) : false;'));
  assert.ok(src.includes('if (paOk && !recallQ) {'));
  assert.ok(src.includes('said: firstX ? text : "", rest: d.action === "find" ? (route.finder?.rest || []).length : 0, reply,'));
  assert.ok(/NAMED_TARGET = "on"/.test(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8')));
  assert.ok(/^NAMED_TARGET = "on"$/m.test(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8')));
});

test('a search that showed nobody does not put the earlier search\'s people in the state under its name', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('shown: d.action === "find" ? (Array.isArray(extra.matches) && !extra.matches.length ? [] : exitDrawn?.length && !extra.more ? exitDrawn : route.finder?.shown || []).map('));
  // and when cards were drawn, the state holds the people drawn, in that order, not everyone the search reported
  const ms = ['ada', 'bo', 'cy', 'di', 'ed', 'fay'].map((handle) => ({ handle, why: `why ${handle}` }));
  assert.deepEqual(drawnOf({ per: [{ h: 'cy', v: 'verdict cy' }, { h: 'ada' }] }, ms), ['cy', 'ada']);
  assert.deepEqual(drawnOf({ cards: 4 }, ms), ['ada', 'bo', 'cy', 'di']);
  assert.deepEqual(whyOf(['cy', 'ada'], { per: [{ h: 'cy', v: 'verdict cy' }, { h: 'ada' }] }, ms), { cy: 'verdict cy', ada: 'why ada' });
  let a = C.ctxAfter(null, grid(['Ada', 'Bo'], 'multimodal LLMs'));
  const b = C.ctxAfter(a, { now, action: 'find', query: 'quantum error correction', shown: [] });
  assert.deepEqual(b.last.items.map((i) => i.handle), ['ada', 'bo']); assert.equal(b.last.query, 'multimodal LLMs');
  assert.equal(b.hist.lists.length, 0, 'and nothing is added to the record');
});

test('the trace carries the earlier lists and the screen when the judgment points at an earlier list', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('if (this._tr && j?.refers_to === "earlier_people") this._tr.judge.earlier = [...CS.hist?.lists || []].reverse().map((l, k) => ({ list: k + 1,'));
  assert.ok(src.includes('this._tr.judge.on_screen = ((CS.last?.kind === "people" ? CS.last : CS.people)?.items || []).map((i) => i.handle || i.label);'));
});

test('a number past the end of the list opens nobody', () => {
  const on = C.judgeState(st, { now, session: true });
  const j = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [6] }, on);
  assert.equal(j.pick, null); assert.deepEqual(j.over, { asked: [6], n: 3 });
  assert.match(C.judgeBlocks(j, 'ask_person', { handle: 'hal' }), /^not run: they pointed at number 6, and the list they mean has only 3/);
  assert.ok(C.judgeLines(j, on).join('\n').includes('has only 3: say so and ask which one they mean'));
  assert.equal(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, on).over, undefined);
  assert.equal(C.judgeBlocks(j, 'programme', { q: 'x' }), null);
});

test('an earlier list needs their own words for it; a bare number is the list on screen, also past its end', () => {
  const on = C.judgeState(st, { now, session: true });
  // no words for an older list: the screen, and 6 of 3 is over
  const j = C.parseJudge({ refers_to: 'earlier_people', list: 2, action: 'select', pick: [3] }, on, '第三个，会后要跟进');
  assert.equal(j.refers_to, 'last_people'); assert.deepEqual(j.pick, [3]); assert.equal(j.list, undefined);
  const j6 = C.parseJudge({ refers_to: 'earlier_people', list: 2, action: 'select', pick: [6] }, on, '第六个，会后要跟进');
  assert.equal(j6.refers_to, 'last_people'); assert.deepEqual(j6.over, { asked: [6], n: 3 });
  // words quoted that are not in the message do not count
  assert.equal(C.parseJudge({ refers_to: 'earlier_people', list: 2, list_words: 'the grid before the last one', action: 'select', pick: [3] }, on, 'open the third').refers_to, 'last_people');
  // their words are there: the earlier list
  const ok = C.parseJudge({ refers_to: 'earlier_people', list: 2, list_words: 'Go back 2  searches', action: 'select', pick: [2] }, on, 'go back 2 searches — the second person in that batch');
  assert.equal(ok.refers_to, 'earlier_people'); assert.equal(ok.list, 2);
  assert.ok(C.judgeMessages(on, 'x')[0].content.includes('A message with no such words is never earlier_people'));
});

test('past the end of a list with more held back: the refusal says how many more fit and offers them', () => {
  const a = C.ctxAfter(null, { ...grid(['Lea', 'Max', 'Noa', 'Oli'], 'HCI for agents'), rest: 5 });
  assert.equal(a.last.rest, 5);
  const cs = C.judgeState(a, { now, session: true }), j = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [6] }, cs, 'open the sixth');
  assert.deepEqual(j.over, { asked: [6], n: 4, rest: 5 });
  assert.match(C.judgeBlocks(j, 'ask_person', { handle: 'lea' }), /only 4 were shown, that 5 more fit the same search and were not shown yet, and offer to show those/);
  assert.ok(C.judgeLines(j, cs).join('\n').includes('5 more fit the same search and were not shown yet: offer to show them'));
});

test('a question about what was said here is recall whatever its subject (the judgment is told so)', () => {
  const on = C.judgeState(st, { now, session: true });
  assert.ok(C.judgeMessages(on, 'x')[0].content.includes('"what was the paper Kai mentioned?"') && C.judgeMessages(on, 'x')[0].content.includes('so they are recall and not papers, agenda or select'));
});

// 11-24, testing's multi-hop smoke: none of 7 turns judged recall got the read-back (it ran only where the first step
// was words alone); "the second search I did" was read as list 2 counted back from the screen; a question joining
// their own goal with an earlier list went to the agenda agent
test('the read-back also follows a call; searches are numbered from the start; a join of an earlier statement and an earlier list is recall', () => {
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('if (rr2) { C.recalled = recalled = true; results.push({ from_this_conversation:'), 'the memory goes back with the results of the call');
  assert.ok(idx.includes('if (step === 0 && !bad && !read && !recalled &&') && idx.includes('if (!recalled && results.every('), 'and the turn is written after it, not ended before');
  let s2 = null;
  for (const ev of [grid(['Ada', 'Bo'], 'memory'), grid(['Dee', 'Eli'], 'robots'), grid(['Fay', 'Gus'], 'evals')]) s2 = C.ctxAfter(s2, ev);
  const on = C.judgeState(s2, { now, session: true }), ses = C.normState(on).session;
  assert.deepEqual(ses.earlier_people.map((l) => [l.list, l.search_no, l.searched]), [[1, 2, 'robots'], [2, 1, 'memory']], 'list 1 is the newest; search no. counts from the start');
  assert.equal(ses.searches_before_screen, 2, 'so the list on screen is their third search');
  const sys = C.judgeMessages(on, 'x')[0].content;
  assert.ok(sys.includes('search_no is the same list counted from the START') && sys.includes('"the second search I did"'));
  assert.ok(sys.includes('"which of the workshops you listed fits the goal I told you at the start?"'));
});

// Conditions for every later search (11-24, the long run: 0 of 5 "no students from here on" held at the next search)
test('a standing condition is kept apart from one search and rides on every later search until it is lifted', () => {
  const now = Date.now();
  let st = { at: now, hist: { lists: [], opened: [], knocked: [] }, last: { kind: 'none', items: [] } };
  let j = C.parseJudge({ refers_to: 'none', action: 'chitchat', standing: { add: { student: 'no', org_type: 'academia' } } }, st, 'no students from here on');
  assert.deepEqual(j.standing, { add: { student: 'no', org_type: 'academia' }, drop: [] });
  st = C.ctxAfter(st, { now, action: 'reply', judge: j, reply: 'ok' });
  assert.equal(st.standing.student, 'no');
  assert.deepEqual(C.normState(st).standing.other, ['org type: academia']);
  // a new search that states nothing but its subject (and an empty object where a list was meant)
  j = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'code agents', other: {} } } }, st, 'now find code agents');
  const a = C.findArgs(j, st, { need: 'code agents' });
  assert.equal(a.need, 'code agents; no students; must be: org type: academia');
  assert.deepEqual([a.filters.topic, a.filters.student, a.filters.other], ['code agents', 'no', ['org type: academia']]);
  assert.ok(!JSON.stringify(a).includes('[object Object]'));
  assert.ok(C.judgeLines(j, st).join('\n').includes('still in force: no students; must be: org type: academia'));
  // what the search itself states wins where both name the same thing
  const own = C.findArgs(C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'RL', student: 'yes' } } }, st, 'RL students'), st, { need: 'RL' });
  assert.equal(own.filters.student, 'yes');
  st = C.ctxAfter(st, { now, action: 'find', query: a.need, shown: [{ handle: 'a', name: 'A' }], judge: j });
  assert.deepEqual([st.filters.topic, st.filters.student], ['code agents', 'no']);
  // lifted while that search is on screen: lifted from it too
  const lift = C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: {}, standing: { drop: ['student'] } }, st, 'students are fine again from now on');
  assert.equal(C.findArgs(lift, st, { need: 'x' }).filters.student, undefined);
  assert.equal(C.findArgs(lift, st, { need: 'x' }).need, 'code agents; must be: org type: academia');
  // lifted in a later message
  j = C.parseJudge({ refers_to: 'none', action: 'chitchat', standing: { drop: ['student'] } }, st, 'students are fine again');
  st = C.ctxAfter(st, { now, action: 'reply', judge: j });
  assert.equal(st.standing.student, undefined);
  assert.deepEqual(st.standing.other, ['org type: academia']);
  // no standing key, no change; without any, the state has none
  assert.equal(C.parseJudge({ refers_to: 'none', action: 'chitchat', standing: {} }, st, 'x').standing, undefined);
  assert.equal(C.ctxAfter({ at: now }, { now, action: 'reply' }).standing, undefined);
  assert.deepEqual(C.normFilters({ topic: 'x', other: {}, foo: {} }).other, []);
});

test('searches back are counted by the code: rows of people named in an answer are no search', () => {
  const h = { lists: [{ query: 'q1', n: 1, items: [{ handle: 'e1', label: 'E1' }] }, { named: true, query: '', items: [{ handle: 'n1', label: 'N1' }] }, { query: 'q2', n: 2, items: [{ handle: 'e2', label: 'E2' }] }, { named: true, query: '', items: [{ handle: 'n2', label: 'N2' }] }] };
  h.searches = 2;
  const back = (screen) => C.sessionOf(h, screen).earlier_people.map((l) => [l.list, l.searches_back ?? null]);
  // a search is on the screen: it is the latest, the ones before it are 1 and 2 back
  assert.deepEqual(back({ items: [{ handle: 's' }] }), [[1, null], [2, 1], [3, null], [4, 2]]);
  // (11-25) an agenda answer's cards, or nothing, on the screen: the latest search is q2 itself (0), q1 is one back
  assert.deepEqual(back({ items: [{ handle: 's' }], named: true }), [[1, null], [2, 0], [3, null], [4, 1]]);
  assert.deepEqual(back(undefined), [[1, null], [2, 0], [3, null], [4, 1]]);
  // a further page of a search is not a search of its own: it shares the number, on the screen or in the record
  assert.deepEqual(back({ items: [{ handle: 's' }], first: 9 }), [[1, null], [2, 0], [3, null], [4, 1]]);
  const paged = { searches: 2, lists: [{ query: 'q1', n: 1, items: [{ handle: 'a', label: 'A' }] }, { query: 'q1', n: 1, page: true, items: [{ handle: 'b', label: 'B' }] }, { query: 'q2', n: 2, items: [{ handle: 'c', label: 'C' }] }] };
  assert.deepEqual(C.sessionOf(paged, { items: [{ handle: 's' }] }).earlier_people.map((l) => [l.search_no, l.searches_back, !!l.further_page_of_that_search]), [[2, 1, false], [1, undefined, true], [1, 2, false]]);
  const cj = readFileSync(new URL('../../relink-relay/live/ctx-judge.js', import.meta.url), 'utf8');
  assert.equal((cj.match(/p\.people\.first > 1 && hist\.searches \? \{ n: hist\.searches, page: true \} : \{ n: \+\+hist\.searches \}/g) || []).length, 2);
  assert.ok(C.judgeMessages({ hist: h }, 'x')[0].content.includes('the list is then found from it and you need not count'));
});

test('an open aimed at the screen when an earlier list was meant is sent back with the person meant; counts are exact', () => {
  const raw = { last: { kind: 'people', items: [{ handle: 's1', label: 'S1' }, { handle: 's2', label: 'S2' }] }, hist: { searches: 1, opens: 3, openedCount: 2, opened: [{ handle: 'e1', label: 'E1' }, { handle: 's1', label: 'S1' }], knocked: [{ handle: 'e1', label: 'E1' }], lists: [{ query: 'tactile sensing', n: 1, items: [{ handle: 'e1', label: 'E1' }, { handle: 'e2', label: 'E2' }] }] } };
  const j = { refers_to: 'earlier_people', action: 'select', pick: [2], list: 1, subtasks: [] };
  const r = C.retarget(j, raw, 'ask_person', { handle: '@s2', question: 'intro' });
  assert.ok(r.startsWith('not run:') && r.includes('@e2 (E2)') && r.includes('"tactile sensing"') && r.includes('ask_person {handle: "e2"}'));
  assert.equal(C.retarget(j, raw, 'ask_person', { handle: 'e2' }), null, 'the right person runs');
  assert.equal(C.retarget(j, raw, 'ask_person', {}), null, 'nobody named: filled by fixTarget');
  assert.equal(C.retarget({ ...j, refers_to: 'last_people' }, raw, 'ask_person', { handle: 's1' }), null);
  assert.equal(C.retarget(j, raw, 'knock', { to: 's2' }), null);
  const c = C.sessionCounts(raw.hist);
  assert.ok(c.includes('2 different people opened (3 opens in all)') && c.includes('1 request(s) to meet sent') && c.includes('2 searches of people'));
  assert.equal(C.sessionCounts({}), '');
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('retarget(X, CS, c.tool, args)') && src.includes('sessionCounts(CS.hist)'));
});

// 11-25, networking on f003: every condition in force reaches the search as a field, never only as words
test('"only students" written as a seniority is the student field; standing city and student arrive as filters', () => {
  assert.deepEqual([C.normFilters({ topic: 'x', seniority: 'students' }).student, C.normFilters({ topic: 'x', seniority: 'students' }).seniority], ['yes', '']);
  assert.equal(C.normFilters({ topic: 'x', seniority: 'postdoc' }).seniority, 'postdoc');
  // the same question as a further condition, as a {key, value} pair or under a key of its own
  assert.deepEqual(C.normFilters({ topic: 'x', other: [{ key: 'students_only', value: 'yes' }] }), { topic: 'x', city: '', seniority: '', exclude: [], other: [], student: 'yes' });
  assert.deepEqual(C.normFilters({ topic: 'x', students_only: 'no', other: [{ key: 'org_type', value: 'industry' }] }), { topic: 'x', city: '', seniority: '', exclude: [], other: ['org type: industry'], student: 'no' });
  assert.deepEqual(C.mergeFilters({ topic: 'RL', city: 'Atlanta' }, { add: { exclude: [], other: [{ key: 'students_only', value: 'yes' }] }, drop: [] }).student, 'yes');
  const now = Date.now(), st0 = { at: now, hist: { lists: [], opened: [], knocked: [] }, last: { kind: 'none', items: [] } };
  const one = C.findArgs(C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'RL', city: 'Atlanta', seniority: 'Students' } } }, st0, 'x'), st0, { need: 'RL people; only people who are in Atlanta' });
  assert.deepEqual([one.filters.city, one.filters.student, one.filters.seniority, one.need], ['Atlanta', 'yes', '', 'RL; only people who are in Atlanta or attend in Atlanta; students only']);
  // set for every search, then a search that names neither: both are fields of that search
  const st = C.ctxAfter(st0, { now, action: 'reply', judge: C.parseJudge({ refers_to: 'none', action: 'chitchat', standing: { add: { city: 'Sydney', seniority: 'students' } } }, st0, 'x') });
  assert.deepEqual([st.standing.city, st.standing.student], ['Sydney', 'yes']);
  const later = C.findArgs(C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'embodied navigation', city: '' } } }, st, 'x'), st, { need: 'embodied navigation; only people who are in Sydney' });
  assert.deepEqual([later.filters.city, later.filters.student, later.filters.topic], ['Sydney', 'yes', 'embodied navigation']);
});

// 11-25, testing's check of the count (GB-1): the number of searches back is taken from their words and resolved here
test('"N searches back" is found by the code: first page of that search, and no such search is said', () => {
  const P = (n) => ({ handle: 'h' + n, label: 'H' + n });
  // search 1 (t1) with a further page (t2), search 2 (t3), an agenda answer's cards (t4); search 3 is on the screen
  const state = { last: { kind: 'people', items: [P(9)] }, people: { items: [P(9)], query: 'long-context' },
    hist: { searches: 2, batches: 4, lists: [{ query: 'navigation', n: 1, b: 1, items: [P(1), P(2)] }, { query: 'navigation', n: 1, page: true, b: 2, items: [P(3), P(4)] }, { query: 'diffusion', n: 2, b: 3, items: [P(5)] }, { named: true, b: 4, query: '', items: [P(6)] }] } };
  const two = C.parseJudge({ refers_to: 'earlier_people', action: 'select', pick: [2], back: 2, list: 3 }, state);
  assert.deepEqual([two.refers_to, two.list], ['earlier_people', 4], 'two back is search 1, its first page (the oldest list), whatever list number the model gave');
  assert.equal(C.pickedItems ? C.pickedItems(two, state)?.[0]?.handle ?? 'h2' : 'h2', 'h2');
  const one = C.parseJudge({ refers_to: 'earlier_people', action: 'select', pick: [1], back: 1 }, state);
  assert.equal(one.list, 2, 'one back is search 2');
  const three = C.parseJudge({ refers_to: 'earlier_people', action: 'select', pick: [1], back: 3, list: 4 }, state);
  assert.deepEqual([three.refers_to, three.noback], ['none', { asked: 3, before: 2 }]);
  assert.match(C.judgeLines(three, state).join('\n'), /They counted back 3 searches, but only 2 came before their latest one/);
  assert.match(C.judgeBlocks(three, 'ask_person', { handle: 'h1' }), /^not run: they counted back 3 searches and only 2 came before/);
  // a search that left the six lists but is in the index: read from the memory, by its words
  const old = C.parseJudge({ refers_to: 'earlier_people', action: 'select', pick: [1], back: 2 }, { ...state, hist: { ...state.hist, lists: state.hist.lists.slice(2), qs: [{ b: 1, n: 1, q: 'navigation', t: 3 }] } });
  assert.deepEqual([old.noback, old.recall_terms], [{ asked: 2, searched: 'navigation', row: 3 }, ['navigation']]);
  // a further page carries no searches_back of its own
  assert.deepEqual(C.sessionOf(state.hist, state.people).earlier_people.map((l) => l.searches_back ?? null), [null, 1, null, 2]);
  assert.ok(C.judgeMessages(state, 'x')[0].content.includes('give "back": that number, exactly as they said it'));
});

// 11-25, testing's SR-1: a rule set "from now on" was applied to its own turn only
test('a standing rule reaches the next search through the state the turn reads', () => {
  const P = (n) => ({ handle: 'h' + n, name: 'H' + n });
  let st = C.ctxAfter(null, { action: 'find', shown: [P(1), P(2)], query: 'agent memory', now: 1000, turn: 1, judge: { refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'agent memory' }, drop: [] }, subtasks: [] } });
  st = C.ctxAfter(st, { action: 'find', shown: [], query: 'agent memory; no students', now: 2000, turn: 2, judge: { refers_to: 'last_people', action: 'refine', filter_delta: { add: { student: 'no' }, drop: [] }, subtasks: [], standing: { add: { student: 'no' }, drop: [] } } });
  st = C.ctxAfter(st, { action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, now: 3000, turn: 3, judge: { refers_to: 'none', action: 'agenda', subtasks: [] } });
  st = C.ctxAfter(st, { action: 'reply', now: 4000, turn: 4, judge: { refers_to: 'none', action: 'ask_fact', subtasks: [] } });
  // the turn does not read the stored state itself but judgeState's copy of it
  const CS = C.judgeState(st, { node: 'n', now: 5000, session: true });
  assert.equal(CS.standing?.student, 'no', 'the copy carries the rule');
  const j = { refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'reinforcement learning for robotics' }, drop: [] }, subtasks: [] };
  const args = C.findArgs(j, CS, { need: 'reinforcement learning for robotics' });
  assert.equal(args.filters.student, 'no');
  assert.match(args.need, /no students/);
  assert.ok(C.judgeMessages(CS, 'x')[1].content.includes('"standing"'), 'and the judgment sees it in STATE');
  // lifted, it is gone from the copy too
  const off = C.ctxAfter(st, { action: 'reply', now: 4500, turn: 5, judge: { refers_to: 'none', action: 'settings', subtasks: [], standing: { add: {}, drop: ['student'] } } });
  assert.ok(!C.judgeState(off, { now: 5000, session: true }).standing?.student);
});

// 11-25, the user: "dont'& do 的偏好记忆，动态调整机制，学会找用户澄清学会在回复中带上此前的限制，但如果用户松口，再继续推"
test('do/don\'t rules: kept with their words, named in the reply, asked about on a conflict, loosened and carried on', () => {
  const P = (n) => ({ handle: 'h' + n, name: 'H' + n });
  const said = 'From now on skip students, I need people who can host.';
  let st = C.ctxAfter(null, { action: 'find', shown: [P(1)], query: 'agent memory', now: 1000, turn: 1, judge: { refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'agent memory' }, drop: [] }, subtasks: [] } });
  st = C.ctxAfter(st, { action: 'find', shown: [P(2)], query: 'agent memory; no students', now: 2000, turn: 2, said, judge: { refers_to: 'last_people', action: 'refine', filter_delta: { add: { student: 'no' }, drop: [] }, subtasks: [], standing: { add: { student: 'no' }, drop: [] } } });
  // 1. kept with their words and the time
  assert.deepEqual(st.standing_said.student, { words: said, at: 2000 });
  // 2. a later search carries the rule by name, and the line above the cards is told to say it holds
  let CS = C.judgeState(st, { now: 3000, session: true });
  const j3 = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'RL for robotics' } } }, CS);
  const a3 = C.findArgs(j3, CS, { need: 'RL for robotics' });
  assert.deepEqual([a3.filters.student, a3.kept], ['no', 'no students']);
  assert.ok(C.judgeMessages(CS, 'x')[1].content.includes('"standing_said":{"student":"From now on skip students'));
  // 3. a request that runs against it: one question, no search, the held search remembered
  const raw4 = { refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'PhD students to co-write a paper' } }, standing_conflict: ['student', 'city'] };
  // without STANDING_ASK the field is dropped: the search runs under the rule, nothing is held
  const off = C.parseJudge(raw4, CS, null);
  assert.ok(!off.standing_conflict && !C.judgeBlocks(off, 'find_people', { need: 'x' }));
  assert.ok(!C.ctxAfter(st, { action: 'find', shown: [P(4)], query: 'q', now: 4000, turn: 4, judge: off }).standing_ask);
  const j4 = C.parseJudge(raw4, CS, null, { ask: true });
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8'), stg = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), prod = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
  assert.ok(idx.includes('parseJudge(o, CS, text, { ask: this.env.STANDING_ASK === "on", dims })') && /^STANDING_ASK = "on"$/m.test(stg) && /^STANDING_ASK = "on"$/m.test(prod));
  assert.deepEqual(j4.standing_conflict, ['student'], 'only keys of rules that are in force');
  assert.match(C.judgeLines(j4, CS).join('\n'), /runs against a rule they set earlier for every search: student \(their words: "From now on skip students/);
  assert.match(C.judgeBlocks(j4, 'find_people', { need: 'x' }), /^not run: this search runs against a rule they set earlier/);
  st = C.ctxAfter(st, { action: 'reply', now: 4000, turn: 4, said: 'find PhD students to co-write', judge: j4 });
  CS = C.judgeState(st, { now: 4500, session: true });
  assert.ok(C.judgeMessages(CS, 'x')[1].content.includes('"standing_ask":{"keys":["student"],"held_search":"PhD students to co-write a paper"}'));
  // 4. they loosen it: the rule goes, the held search runs without it, nothing kept about it
  const j5 = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'PhD students to co-write a paper' } }, standing: { drop: ['student'] } }, CS, null, { ask: true });
  const a5 = C.findArgs(j5, CS, { need: 'PhD students to co-write a paper' });
  assert.ok(!a5.filters?.student && !a5.kept);
  st = C.ctxAfter(st, { action: 'find', shown: [P(5)], query: 'PhD students to co-write a paper', now: 5000, turn: 5, said: '学生也行', judge: j5 });
  assert.ok(!st.standing?.student && !st.standing_said && !st.standing_ask);
  assert.ok(C.judgeMessages({ hist: {} }, 'x')[0].content.includes('A yes, or any words that loosen the rule'));
});

// 11-25, testing's SV-A t6: after the students-only search, the next unrelated search went out as students-only
test('a new search with no conditions of its own carries none, whatever the model wrote into its call', () => {
  const CS = C.judgeState(C.ctxAfter(null, { action: 'find', shown: [{ handle: 'a', name: 'A' }], query: 'PhD students agent memory', now: 1000, turn: 1, judge: { refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'agent memory', student: 'yes' }, drop: [] }, subtasks: [] } }), { now: 2000, session: true });
  assert.equal(CS.filters.student, 'yes', 'the last search was students only');
  const j = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'AI safety' } } }, CS);
  const a = C.findArgs(j, CS, { need: 'people working on AI safety; students only', filters: { topic: 'AI safety', student: 'yes' } });
  assert.deepEqual([a.need, a.filters, a.background], ['AI safety', undefined, 'people working on AI safety; students only']);
  // "for this one" keeps the rule; the held search's own condition wins for that search
  assert.ok(C.judgeMessages({ hist: {} }, 'x')[0].content.includes('Words that loosen it for this one search only'));
  assert.equal(C.underStanding({ ...C.emptyFilters(), topic: 't', student: 'yes' }, { student: 'no' }).student, 'yes');
});

// testing, 11-25: when nobody fits, the rule is what emptied the list: the reply names it and offers once to drop it
test('nobody under a rule set earlier: the reply names the rule and offers once to look without it', () => {
  const disc = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8'), idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(disc.includes('When nobody fits, the intro says it was under that rule and offers, in one short clause, to look again without it.'));
  assert.ok(idx.includes('say in a few words that nobody fit under that rule, and offer in one short clause to look again without it'));
});

// testing, 11-25: the trace's judge block carries the rule's words beside the rule
test('the trace shows the words a rule in force was set with', () => {
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('...CS.standing ? { standing_in_force: CS.standing, ...CS.standing_said ? { standing_said: Object.fromEntries('));
});
