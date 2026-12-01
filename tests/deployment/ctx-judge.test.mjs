// The context judgment's rules (relink-relay/live/ctx-judge.js): state written by code, the judgment checked against it,
// a refine that keeps every earlier condition, and the waiting-suggestions queue only for someone who asked for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../relink-relay/live/ctx-judge.js';
import { invoke } from './remaining-route-fixture.mjs';

const grid = { kind: 'people', query: 'collaborators on agent memory', items: [{ handle: 'haozhen', label: 'Haozhen Zhang' }, { handle: 'hyunji', label: 'Hyunji Lee' }, { handle: 'zhanghao', label: 'Zhanghao Hu' }] };
const st = { node: 'neurips-2026', last: grid, filters: { topic: 'collaborators on agent memory' } };

test('a pick is resolved against the list on screen: 2, -1, all, and out of range', () => {
  assert.deepEqual(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, st).pick, [2]);
  assert.deepEqual(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [-1] }, st).pick, [3]);
  assert.equal(C.parseJudge({ refers_to: 'last_people', action: 'knock', pick: 'all' }, st).pick, 'all');
  assert.equal(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [9] }, st).pick, null);
  assert.deepEqual(C.picked(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, st), st).map((p) => p.handle), ['hyunji']);
  assert.equal(C.picked(C.parseJudge({ refers_to: 'last_people', action: 'knock', pick: 'all' }, st), st).length, 3);
});

test('it cannot lean on a list that was never given, and an unknown action is no judgment', () => {
  const j = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, { last: { kind: 'none', items: [] } });
  assert.equal(j.refers_to, 'none'); assert.equal(j.pick, null);
  assert.equal(C.parseJudge({ refers_to: 'none', action: 'dance' }, st), null);
  assert.equal(C.parseJudge(null, st), null);
});

test('an earlier grid is still there after another answer: back to those people, the second one', () => {
  const later = { last: { kind: 'text', items: [] }, people: grid, filters: st.filters };
  const j = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, later);
  assert.equal(j.refers_to, 'last_people');
  assert.equal(C.picked(j, later)[0].handle, 'hyunji');
});

test('refine keeps every earlier condition: only Sydney, then not students, then more senior', () => {
  let f = C.mergeFilters({ topic: 'collaborators on agent memory' }, { add: { city: 'Sydney' } });
  f = C.mergeFilters(f, { add: { exclude: ['students'] } });
  f = C.mergeFilters(f, { add: { seniority: 'people who lead a team' } });
  // (11-24) student or not has its own field, which the search holds from each person's own stage; an exclude that is just the word is read as that
  assert.deepEqual(f, { topic: 'collaborators on agent memory', city: 'Sydney', seniority: 'people who lead a team', exclude: [], other: [], student: 'no' });
  const g = C.mergeFilters(C.mergeFilters({ topic: 'robot RL' }, { add: { status: 'job seeking' } }), { add: { experience: 'real-robot experience', city: 'Atlanta' } });
  assert.deepEqual(g.other, ['status: job seeking', 'experience: real-robot experience'], 'a condition with no slot of its own is kept in words');
  for (const w of ['robot RL', 'Atlanta', 'job seeking', 'real-robot']) assert.ok(C.needOf(g).includes(w), w);
  assert.deepEqual(C.mergeFilters(g, { drop: ['status'] }).other, ['experience: real-robot experience']);
  const need = C.needOf(f);
  for (const w of ['agent memory', 'Sydney', 'lead a team', 'no students']) assert.ok(need.includes(w), w);
  assert.equal(C.mergeFilters(f, { drop: ['city'] }).city, '');
  assert.deepEqual(C.mergeFilters(f, { add: { exclude: ['students', 'interns'] } }).exclude, ['interns']);
});

test('the search call of a refine runs on the merged need; "more" on the same need with more', () => {
  const j = C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: { add: { city: 'Sydney' } } }, st);
  const a = C.findArgs(j, st, { need: 'people in Sydney', more: true });
  assert.ok(a.need.includes('agent memory') && a.need.includes('Sydney')); assert.equal(a.more, false);
  const m = C.findArgs(C.parseJudge({ refers_to: 'last_people', action: 'more' }, st), st, { need: 'more' });
  assert.equal(m.need, 'collaborators on agent memory'); assert.equal(m.more, true);
  assert.deepEqual(C.findArgs(null, st, { need: 'x' }), { need: 'x' });
});

test('the queue of waiting suggestions answers only someone who asked for it', () => {
  const sel = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, st);
  assert.match(C.judgeBlocks(sel, 'show_more', {}), /^not run/);
  assert.match(C.judgeBlocks(sel, 'show_waiting', {}), /^not run/);
  assert.match(C.judgeBlocks(sel, 'answer_cards', {}), /^not run/);
  assert.equal(C.judgeBlocks(sel, 'show_more', { ids: ['a'] }), null);
  assert.equal(C.judgeBlocks(sel, 'ask_person', {}), null);
  const q = C.parseJudge({ refers_to: 'none', action: 'queue' }, st);
  assert.equal(C.judgeBlocks(q, 'show_more', {}), null);
  const cards = { ...st, cards: ['Suggestion card: meet @a'] };
  assert.equal(C.judgeBlocks(C.parseJudge({ refers_to: 'last_card', action: 'cards' }, cards), 'answer_cards', {}), null);
  assert.equal(C.judgeBlocks(null, 'show_more', {}), null);
});

test('the lines for the harness name the picked person by handle and keep every condition', () => {
  const l1 = C.judgeLines(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, st), st).join('\n');
  assert.ok(l1.includes('@hyunji') && l1.includes('ask_person') && l1.includes('no show_more'));
  const l2 = C.judgeLines(C.parseJudge({ refers_to: 'last_people', action: 'knock', pick: 'all' }, st), st, { me: 'mira' }).join('\n');
  assert.ok(l2.includes('@haozhen') && l2.includes('@zhanghao') && l2.includes('knock') && l2.includes('@mira'));
  const l3 = C.judgeLines(C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: { add: { exclude: ['students'] } } }, { ...st, filters: { topic: 'agent memory', city: 'Sydney' } }), { ...st, filters: { topic: 'agent memory', city: 'Sydney' } }).join('\n');
  assert.ok(l3.includes('Sydney') && l3.includes('no students') && l3.includes('agent memory'));
});

test('a message with several things: listed, and a hand-over is held one step so the rest is answered', () => {
  const j = C.parseJudge({ refers_to: 'none', action: 'settings', subtasks: [{ action: 'settings', text: "Add 'Python, Isaac Sim' to my stack" }, { action: 'new_find', text: 'find people who use Isaac Sim for RL' }] }, st);
  assert.equal(j.subtasks.length, 2);
  assert.ok(C.judgeLines(j, st).join('\n').includes('2 separate things'));
  assert.equal(C.holdHandover(j, 0, [{ tool: 'setup_add' }, { tool: 'find_people' }]), true);
  assert.equal(C.holdHandover(j, 1, [{ tool: 'find_people' }]), false);
  assert.equal(C.holdHandover(j, 0, C.withSaid([{ tool: 'find_people' }], '')), true, 'alone and nothing said: the other part would get no answer');
  assert.equal(C.holdHandover(j, 0, C.withSaid([{ tool: 'find_people' }], 'Others see only what you confirmed.')), false);
  assert.equal(C.parseJudge({ refers_to: 'none', action: 'new_find', subtasks: [{ action: 'new_find', text: 'x' }] }, st).subtasks.length, 0);
});

test('the state after a turn is what the code did: a grid, a refine, more, an agenda answer, a knock', () => {
  const now = 1e12, shown = [{ handle: 'a', name: 'A' }, { handle: 'b', name: 'B' }];
  let c = C.ctxAfter(null, { now, node: 'neurips-2026', action: 'find', query: 'agent memory', shown });
  assert.equal(c.last.kind, 'people'); assert.deepEqual(c.last.items.map((i) => i.handle), ['a', 'b']); assert.equal(c.filters.topic, 'agent memory');
  c = C.ctxAfter(c, { now: now + 1, action: 'find', query: 'agent memory; only Sydney', shown: [shown[0]], judge: { action: 'refine', filter_delta: { add: { city: 'Sydney' } }, subtasks: [] } });
  assert.equal(c.filters.city, 'Sydney'); assert.equal(c.filters.topic, 'agent memory');
  c = C.ctxAfter(c, { now: now + 2, action: 'find', query: 'agent memory; only Sydney', more: true, shown });
  assert.equal(c.filters.city, 'Sydney');
  c = C.ctxAfter(c, { now: now + 3, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'Two fit:\n1. **AgenticOS** — Sat 9:00, Room 3\n2. Long-Context Workshop: Sun 14:00' });
  assert.equal(c.last.kind, 'agenda'); assert.deepEqual(c.last.items.map((i) => i.label), ['AgenticOS — Sat 9:00, Room 3', 'Long-Context Workshop: Sun 14:00'], 'each line whole: its time and room are what a follow-up asks for');
  assert.equal(c.people.items.length, 1, 'the people shown last stay for "back to those people"');
  c = C.ctxAfter(c, { now: now + 4, action: 'reply', reply: 'Sent.', knocked: [{ handle: 'a', name: 'A' }] });
  assert.equal(c.last.kind, 'knock');
  c = C.ctxAfter(c, { now: now + 5, action: 'find', query: 'robot learning', shown });
  assert.deepEqual(c.filters, { topic: 'robot learning', city: '', seniority: '', exclude: [], other: [] }, 'a new search starts its own conditions');
  assert.equal(C.ctxAfter(c, { now: now + C.CTX_TTL + 10, action: 'reply', reply: 'hi' }).people, null, 'old state is dropped');
  assert.equal(C.ctxAfter(null, { now, action: 'find', gated: true, query: 'x', shown }).last.kind, 'none', 'behind the gate nothing was shown');
});

test('the judgment reads state and sentence, and no word list decides intent in the module', () => {
  const m = C.judgeMessages(st, '第二个');
  assert.equal(m.length, 2); assert.ok(m[1].content.includes('Hyunji Lee') && m[1].content.includes('第二个'));
  const src = readFileSync(new URL('../../relink-relay/live/ctx-judge.js', import.meta.url), 'utf8');
  assert.ok(!/\/[^/\n]*(more|还有|第二|sydney|student)[^/\n]*\/[gimuy]*\.test\(/i.test(src), 'no pattern on the words of a message');
});

test('the harness is wired: the judgment runs with Jev, its rules sit in the tool loop, the state is written at the end', () => {
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  for (const w of ['this.hJudge(CS, text, contact)', 'judgeBlocks(X, c.tool, args, { me, named: this.env.NAMED_TARGET === "on"', 'holdHandover(X, step, withSaid(calls, o.say), this.env.EXITS_LOOP === "on")', 'findArgs(X, CS, args, { at: fs.indexOf(c), of: fs.length })', 'route.ctx = ctxAfter(route.ctx', 'CTX_JUDGE === "off"']) assert.ok(idx.includes(w), w);
});

test('nothing waits for the judgment: it runs beside the harness, and the code-written lines carry the screen', () => {
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(!/await Promise\.all\(\[[^\]]*hJudge/.test(idx), 'the judgment is not awaited with Jev');
  assert.ok(idx.includes('var JUDGE_WAIT = 250') && idx.includes('Promise.race([XP'), 'a turn waits at most JUDGE_WAIT for it, after the first call is back');
  const later = { last: { kind: 'text', items: [] }, people: grid, filters: { topic: 'agent memory', city: 'Sydney', exclude: ['students'] }, focus: { list: 'people', pick: [2] } };
  const l = C.stateLines(later).join('\n');
  for (const w of ['back to those people', 'In focus', '2. Hyunji Lee', 'Sydney', 'not students', 'show_more', 'several separate things']) assert.ok(l.includes(w), w);
  assert.equal(C.stateLines({ last: { kind: 'none', items: [] } }).length, 3, 'nothing on screen: the no-claim rule, the card rule and the several-things rule');
});

test('words only where something was due: told once to act; a call at the wrong person of the list is turned to the picked one', () => {
  const sel = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [2] }, st);
  assert.match(C.nudgeOf(sel, st), /@hyunji/);
  assert.equal(C.nudgeOf(C.parseJudge({ refers_to: 'none', action: 'chitchat' }, st), st), null);
  assert.ok(C.nudgeOf(C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: { add: { city: 'Sydney' } } }, st), st).includes('Sydney'));
  assert.deepEqual(C.fixTarget(sel, st, 'ask_person', { handle: '@haozhen', question: 'q' }), { handle: 'hyunji', question: 'q' });
  assert.deepEqual(C.fixTarget(sel, st, 'ask_person', { handle: 'neurips-papers' }), { handle: 'neurips-papers' }, 'someone outside the list is left alone');
  assert.deepEqual(C.fixTarget(C.parseJudge({ refers_to: 'last_people', action: 'knock', pick: 'all' }, st), st, 'knock', { to: 'haozhen' }), { to: 'haozhen' }, 'several picked: each call stands');
});

test("Jev's pointing question: asked in the intent call when a list is on screen; a sure answer names the item, an unsure one says nothing", () => {
  assert.equal(C.pointsQuestion({ last: { kind: 'none', items: [] } }), null);
  const pq = C.pointsQuestion({ ...st, focus: { list: 'people', pick: [2] } });
  assert.deepEqual(Object.keys(pq.question.criteria), ['none', 'whole', 'all', 'item_1', 'item_2', 'item_3', 'focus']);
  const r = C.pointsRead(pq, { item_2: 0.9, none: 0.05 });
  assert.deepEqual(r.pick, [2]); assert.ok(r.line.includes('@hyunji'));
  assert.deepEqual(C.pointsRead(pq, { focus: 0.8, none: 0.1 }).pick, [2]);
  assert.equal(C.pointsRead(pq, { all: 0.85, whole: 0.1 }).pick.length, 3);
  assert.equal(C.pointsRead(pq, { whole: 0.8, none: 0.1 }).pick.length, 0);
  assert.equal(C.pointsRead(pq, { item_2: 0.5, item_1: 0.4 }), null);
  assert.equal(C.pointsRead(pq, { none: 0.95 }), null);
  assert.deepEqual(C.pointsRead(pq, { focus: 0.55, item_2: 0.4, none: 0.05 }).pick, [2], 'focus and its item are one reading');
  const two = { last: { kind: 'agenda', items: ['AgenticOS', 'Long-Context Workshop'] }, people: grid };
  const qs = C.pointsQuestions(two);
  assert.deepEqual(qs.map((q) => q.key), ['agenda'], 'only the list shown last is asked about (asking about every list named the wrong one)');
  assert.deepEqual(C.pointsQuestions({ last: { kind: 'text', items: [] }, people: grid }).map((q) => q.key), ['people'], 'else the people shown earlier');
  assert.equal(C.pointsBest(qs, { points_agenda: { probabilities: { item_2: 0.9 } } }).list, 'agenda');
  assert.equal(C.pointsBest(qs, { points_agenda: { probabilities: { none: 0.9 } } }), null);
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('PQS.map((q) => [`points_${q.key}`, q.question])'), 'in the same decide call as intent');
});

test('a named person comes first: "knock simmira" after a grid is not the person in focus', () => {
  const st2 = { ...st, focus: { list: 'people', pick: [2] } };
  const j = C.parseJudge({ refers_to: 'last_people', action: 'knock', pick: [2] }, st2);
  const out = C.namedFirst(j, st2, ['simmira']);
  assert.equal(out.refers_to, 'none'); assert.equal(out.pick, null);
  assert.equal(C.judgeLines(out, st2).join('\n').includes('@hyunji'), false, 'no line sends it to the grid');
  assert.deepEqual(C.fixTarget(out, st2, 'knock', { to: 'simmira' }), { to: 'simmira' });
  assert.deepEqual(C.namedFirst(j, st2, ['zhanghao']).pick, [3], 'someone named who is on the list is that item');
  assert.deepEqual(C.namedFirst(j, st2, []).pick, [2], 'nobody named: the pick stands');
  const pts = { list: 'people', pick: [2], k: 'focus', p: 0.9, line: 'x' };
  assert.equal(C.pointsNamed(pts, st2, ['simmira']), null);
  assert.equal(C.pointsNamed(pts, st2, ['hyunji']), pts);
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('namedFirst(j0, CS, await withHeld(') && idx.includes('pointsNamed(J.pts, CS, await withHeld('), 'both readings pass through the named check');
  assert.ok(idx.includes('env.RL.get(`unlisted:${w}`)'), 'a handle held unlisted (a sim) is a name too');
});

test('at tool time: no knock unless they asked to meet, no next page unless they asked for more, no search for a card edit', () => {
  const sel = C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [1] }, st);
  assert.match(C.judgeBlocks(sel, 'knock', { to: 'haozhen' }), /^not run/);
  assert.match(C.judgeBlocks(sel, 'find_people', { need: 'x', more: true }), /^not run/);
  assert.equal(C.judgeBlocks(sel, 'ask_person', { handle: 'haozhen' }), null);
  const kn = C.parseJudge({ refers_to: 'last_people', action: 'knock', pick: 'all' }, st);
  assert.equal(C.judgeBlocks(kn, 'knock', { to: 'haozhen' }), null);
  assert.match(C.judgeBlocks(kn, 'find_people', { need: 'x', more: true }), /^not run/);
  const more = C.parseJudge({ refers_to: 'last_people', action: 'more' }, st);
  assert.equal(C.judgeBlocks(more, 'find_people', { need: 'x', more: true }), null);
  const set = C.parseJudge({ refers_to: 'none', action: 'settings' }, st);
  assert.match(C.judgeBlocks(set, 'find_people', { need: 'karaoke' }), /^not run/);
  assert.ok(C.judgeLines(set, st).join(' ').includes('review page'));
  const both = C.parseJudge({ refers_to: 'none', action: 'settings', subtasks: [{ action: 'settings', text: 'add X' }, { action: 'new_find', text: 'find Y' }] }, st);
  assert.equal(C.judgeBlocks(both, 'find_people', { need: 'Y' }), null, 'a search that is one of its parts runs');
  assert.equal(C.judgeBlocks(C.parseJudge({ refers_to: 'none', action: 'new_find' }, st), 'find_people', { need: 'z' }), null);
  assert.equal(C.judgeBlocks(C.parseJudge({ refers_to: 'last_agenda', action: 'agenda' }, { last: { kind: 'agenda', items: ['a', 'b'] } }), 'find_people', { need: 'z' }), null, 'unsure kinds are left to the harness');
  const nf = C.parseJudge({ refers_to: 'none', action: 'new_find' }, st);
  assert.equal(C.judgeBlocks(nf, 'find_people', { need: 'agent memory', more: true }), null);
  assert.equal(C.findArgs(nf, st, { need: 'agent memory', more: true }).more, false, 'a search asked again is a new search, not the old next page');
  for (const t of ['knock', 'show_more', 'find_people', 'tell']) assert.equal(C.RISKY({ tool: t }), true);
  assert.equal(C.RISKY({ tool: 'ask_person' }), false);
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('await judged(calls.some(RISKY) ? JUDGE_WAIT_RISKY : '), 'the judgment is waited for before a risky call');
  assert.equal(C.findArgs(C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: { add: { status: 'job seeking' } } }, st), st, {}).filters.other[0], 'status: job seeking');
});

test('third end-to-end run: a sent request, a follow-up on sessions or papers, the batch shown last, a card, a venue fact', () => {
  const kn = { last: { kind: 'knock', items: [{ handle: 'haozhen', label: 'Haozhen Zhang' }] } };
  const j = C.parseJudge({ refers_to: 'last_knock', action: 'knock_status' }, kn);
  assert.match(C.judgeBlocks(j, 'show_waiting', {}), /^not run/, '"let me know when they reply" is not "what waits for me"');
  assert.ok(C.judgeLines(j, kn).join(' ').includes('Haozhen Zhang'));
  assert.equal(C.nudgeOf(j, kn), null, 'no tool is due for it');
  assert.match(C.judgeBlocks(j, 'ask_person', { handle: '@simmira' }, { me: 'simmira' }), /^not run/);
  assert.equal(C.judgeBlocks(C.parseJudge({ refers_to: 'none', action: 'select' }, kn), 'ask_person', { handle: 'simmira' }, { me: 'simmira' }), null, 'a question about themselves still goes to their own agent');

  const pp = { last: { kind: 'paper', items: ['MemSkill — poster 1204', 'Git Context Controller — oral', 'Memory-R2 — poster 88'] } };
  const jp = C.parseJudge({ refers_to: 'last_paper', action: 'papers', pick: [3] }, pp);
  const lf = C.listFacts(jp, pp, 'papers');
  assert.ok(lf.includes('3. Memory-R2') && lf.includes('number 3 ("Memory-R2'), 'the papers agent gets the list and the item, not a bare number');
  assert.ok(C.listFacts(null, pp, 'papers').includes('counts in this order'));
  assert.equal(C.listFacts(jp, pp, 'agenda'), '');
  assert.ok(C.nudgeOf(jp, pp).includes('Memory-R2'), 'answered in words only: told to ask the agent');
  const ag = { last: { kind: 'agenda', items: ['Continual Learning workshop — Sat 9:00, Hall 3'] } };
  assert.ok(C.stateLines(ag).join(' ').includes('never about the time or place now'));

  let c = C.ctxAfter(null, { now: 1, action: 'find', query: 'q', shown: ['a', 'b', 'c', 'd'].map((h) => ({ handle: h, name: h.toUpperCase() })) });
  c = C.ctxAfter(c, { now: 2, action: 'find', query: 'q', more: true, shown: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((h) => ({ handle: h, name: h.toUpperCase() })) });
  assert.deepEqual(c.last.items.map((i) => i.handle), ['e', 'f', 'g'], 'after "more" the list is the batch shown last');
  assert.equal(c.last.first, 5);
  assert.equal(C.picked(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [3] }, c), c)[0].handle, 'g', '"the third one" is the third of that batch');
  assert.equal(C.picked(C.parseJudge({ refers_to: 'last_people', action: 'select', pick: [6] }, c), c)[0].handle, 'f', 'a number as the screen wrote it (5. 6. 7.) is that person');

  assert.ok(C.stateLines({ last: { kind: 'none', items: [] } }).join(' ').includes('Never say that something was removed or changed'));
  const fact = C.parseJudge({ refers_to: 'none', action: 'ask_fact' }, st);
  assert.ok(C.nudgeOf(fact, st).includes('welcome'), 'a venue fact answered without reading the event\'s facts: told to read them');
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('listFacts(null, CS, PA.mode)') && idx.includes('listFacts(X, CS, pa.mode)') && idx.includes('const sayH = step > 0'));
});

test('words for the person a request went to are sent with the tool, never only claimed', () => {
  const kn = { last: { kind: 'knock', items: [{ handle: 'haozhen', label: 'Haozhen Zhang' }] } };
  const j = C.parseJudge({ refers_to: 'last_knock', action: 'knock' }, kn);
  const l = C.judgeLines(j, kn).join(' ');
  assert.ok(l.includes('@haozhen') && l.includes('knock {to, note') && l.includes('only when the tool'));
  assert.ok(C.nudgeOf(j, kn).includes('@haozhen'), 'answered in words only ("I passed that on"): told to send it');
  assert.equal(C.judgeBlocks(j, 'knock', { to: 'haozhen', note: 'free Tuesday afternoon' }), null);
  const nobody = { last: { kind: 'text', items: [] } };
  assert.ok(C.stateLines(nobody).join(' ').includes('unless a tool result in this very turn says so'));
  const st0 = C.parseJudge({ refers_to: 'none', action: 'knock_status' }, nobody);
  assert.equal(C.judgeBlocks(st0, 'show_waiting', {}), null, 'who asked to meet me: what waits is read');
  assert.match(C.judgeBlocks(st0, 'knock', { to: 'x' }), /^not run/, 'a status question never sends a request');
});

test('a turn runs every exit the main loop asked for, in order; the user line is recorded once', () => {
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('(C.exits ||= []).push(r.handoff)') && idx.includes('{ then: xs }'), 'hand-over calls of a step are collected, not cut at the first');
  assert.ok(idx.includes('for (let qi = 0; qi < exitsQ.length; qi++)') && idx.includes('...firstX ? [{ from: "user"') && idx.includes('...firstX ? [{ speaker: "user"'));
  assert.ok(idx.includes('C.exits.slice(0, 3)'), 'at most three a turn');
  const two = { refers_to: 'none', action: 'new_find', pick: null, filter_delta: null, subtasks: [{ action: 'agenda', text: 'sessions on Thursday' }, { action: 'new_find', text: 'find RL candidates' }] };
  const j = C.parseJudge(two, st);
  assert.equal(C.holdHandover(j, 0, C.withSaid([{ tool: 'ask_person' }, { tool: 'find_people' }], ''), true), false, 'two exits side by side each answer their part');
  assert.equal(C.holdHandover(j, 0, C.withSaid([{ tool: 'find_people' }], '')), true, 'one exit alone for two asks is still held once');
  assert.ok(C.stateLines({ last: { kind: 'none', items: [] } }, { exits: true }).join(' ').includes('may stand several in one JSON'));
  assert.ok(!C.stateLines({ last: { kind: 'none', items: [] } }).join(' ').includes('may stand several'), 'off: the wording as before');
  assert.equal(C.holdHandover(j, 0, C.withSaid([{ tool: 'ask_person' }, { tool: 'find_people' }], '')), true, 'off: held as before');
  assert.ok(idx.includes('if (this.env.EXITS_LOOP !== "on") return { ...r.handoff'), 'off: the first hand-over ends the step, as before');
  const st2 = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), pr2 = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
  assert.ok(/^EXITS_LOOP = "on"/m.test(st2) && /^EXITS_LOOP = "on"/m.test(pr2), 'on in both, as staging ran it (11-25)');
});

test('a list an agent gave is its own items with ids, in the order the answer names them', () => {
  const items = [{ id: 'paper:9', kind: 'paper', title: 'MemSkill', attrs: { authors: ['H. Zhang', 'W. Wang'] } }, { id: 'paper:152449', kind: 'paper', title: 'Memory-R2: reflective memory', attrs: {} }, { id: 'paper:3', kind: 'paper', title: 'Git Context Controller', attrs: {} }, { id: 'haozhen', kind: 'person', title: 'Haozhen Zhang' }];
  const reply = '@neurips-papers\nThree fit:\n1. Git Context Controller, oral\n2. MemSkill, poster\n3. Memory-R2: reflective memory';
  const c = C.ctxAfter(null, { now: 1, action: 'agent', to: { handle: 'neurips-papers', name: 'Papers', preset: 'papers' }, reply, items });
  assert.deepEqual(c.last.items.map((i) => i.id), ['paper:3', 'paper:9', 'paper:152449'], 'screen order, people left out');
  assert.ok(c.last.items[1].label.includes('H. Zhang'));
  const j = C.parseJudge({ refers_to: 'last_paper', action: 'papers', pick: [3] }, c);
  assert.equal(C.picked(j, c)[0].id, 'paper:152449');
  const lf = C.listFacts(j, c, 'papers');
  assert.ok(lf.includes('[id paper:3]') && lf.includes('id paper:152449, look it up by that id'));
  // no items returned: the answer's lines, as before
  const c0 = C.ctxAfter(null, { now: 1, action: 'agent', to: { handle: 'neurips-papers', name: 'Papers', preset: 'papers' }, reply });
  assert.equal(c0.last.items.length, 3); assert.equal(c0.last.items[0].id, undefined);
  // an item the answer does not name stays reachable, after the named ones
  const c2 = C.ctxAfter(null, { now: 1, action: 'agent', to: { handle: 'a', name: 'A', preset: 'agenda' }, reply: '1. Poster Session 3', items: [{ id: 's1', kind: 'session', title: 'Opening' }, { id: 's2', kind: 'session', title: 'Poster Session 3' }] });
  assert.deepEqual(c2.last.items.map((i) => i.id), ['s2', 's1']);
});

test('the agent\'s own order wins; the people whose cards went out become the grid; the relation query is offered when items have ids', () => {
  const items = [{ id: 's1', kind: 'session', title: 'Opening' }, { id: 's2', kind: 'session', title: 'Poster Session 3' }, { id: 'ann', kind: 'person', title: 'Ann Lee' }, { id: 'bo', kind: 'person', title: 'Bo Li' }];
  const c = C.ctxAfter(null, { now: 1, action: 'agent', to: { handle: 'a', name: 'A', preset: 'agenda' }, reply: 'Opening, then Poster Session 3', items, order: ['s2', 's1', 'gone'], cards: ['bo', 'ann'] });
  assert.deepEqual(c.last.items.map((i) => i.id), ['s2', 's1']);
  assert.deepEqual(c.people.items.map((i) => [i.handle, i.label]), [['bo', 'Bo Li'], ['ann', 'Ann Lee']]);
  assert.equal(c.last.kind, 'agenda');
  assert.ok(C.stateLines(c).join(' ').includes('related: "people"'));
  assert.ok(!C.stateLines({ last: { kind: 'agenda', items: ['Opening'] } }).join(' ').includes('related:'), 'no ids, no such query');
});

test('a first search carries the conditions its own message states; more keeps the ones in force', () => {
  const none = { last: { kind: 'none', items: [] }, filters: {} };
  const j = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'agent memory', city: 'Sydney', seniority: 'PhD students', status: 'job seeking' }, drop: [] } }, none);
  const a = C.findArgs(j, none, { need: 'PhD students in Sydney on agent memory', more: true });
  assert.equal(a.more, false);
  assert.equal(a.filters.city, 'Sydney'); assert.equal(a.filters.seniority, 'PhD students'); assert.equal(a.filters.topic, 'agent memory');
  assert.ok(a.filters.other.some((x) => x.includes('job seeking')));
  // (11-24) the need is what the message states, topic and conditions; what the main loop wrote rides as background
  assert.equal(a.need, C.needOf(a.filters)); assert.ok(a.need.startsWith('agent memory; only people who are in Sydney'));
  assert.equal(a.background, 'PhD students in Sydney on agent memory');
  // a subject and nothing else: no conditions to hold, so none are passed
  const j0 = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'agent memory' } } }, none);
  assert.equal(C.findArgs(j0, none, { need: 'agent memory' }).filters, undefined);
  // the state after it holds them, so the next "only Atlanta" refines on all of them
  const c = C.ctxAfter(null, { now: 1, action: 'find', query: 'agent memory', shown: [{ handle: 'a', name: 'A' }], judge: j });
  assert.equal(c.filters.city, 'Sydney'); assert.equal(c.filters.seniority, 'PhD students');
  const more = C.parseJudge({ refers_to: 'last_people', action: 'more' }, c);
  assert.equal(C.findArgs(more, c, { need: 'x' }).filters.city, 'Sydney');
});

test('a search that is one part of a several-part message carries that part\'s conditions', () => {
  const none = { last: { kind: 'none', items: [] }, filters: {} };
  const j = C.parseJudge({ refers_to: 'none', action: 'agenda', subtasks: [{ action: 'agenda', text: 'RL sessions on Thursday' }, { action: 'new_find', text: 'job-seeking RL candidates', filter_delta: { add: { topic: 'RL', status: 'job seeking' } } }] }, none);
  const a = C.findArgs(j, none, { need: 'RL candidates looking for a job', more: true });
  assert.equal(a.more, false);
  assert.ok(a.filters.other.some((x) => x.includes('job seeking')));
});

test('11-24, the conditions set on 1124b: what kept a first search from carrying its conditions', () => {
  const none = { last: { kind: 'none', items: [] }, filters: {} };
  // the conditions written flat are the add
  const flat = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { topic: 'coding agents', city: 'Atlanta' } }, none);
  assert.deepEqual(flat.filter_delta.add, { topic: 'coding agents', city: 'Atlanta' });
  // the asker's own card, written into need by the main loop, is not the search: it is background
  const a = C.findArgs(flat, none, { need: '人机协作写作合作者、信任校准研究伙伴，亚特兰大做 coding agent' });
  assert.ok(a.need.startsWith('coding agents; only people who are in Atlanta') && !a.need.includes('信任校准'));
  assert.equal(a.background, '人机协作写作合作者、信任校准研究伙伴，亚特兰大做 coding agent');
  assert.equal(a.filters.city, 'Atlanta');
  // a background that came with the message (a capsule's facet) is kept
  assert.equal(C.findArgs(flat, none, { need: 'x y', background: 'theirs' }).background, 'theirs');
  // no topic from the judgment: the need is left as written
  const noTopic = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { city: 'Atlanta' } } }, none);
  assert.equal(C.findArgs(noTopic, none, { need: 'robotics folks' }).need, 'robotics folks');
  // "refine" with no people ever shown is a first search with those conditions
  const r = C.parseJudge({ refers_to: 'none', action: 'refine', filter_delta: { add: { topic: 'agent 评测', city: '悉尼' }, drop: [] } }, none);
  assert.equal(r.action, 'new_find');
  assert.equal(C.findArgs(r, none, { need: 'q' }).filters.city, '悉尼');
  const shown = C.ctxAfter(null, { now: 1, action: 'find', query: 'x', shown: [{ handle: 'a', name: 'A' }] });
  assert.equal(C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: { add: { city: 'Atlanta' } } }, shown).action, 'refine');
});

test('11-24, the graph set on 1124b: who of the people shown is behind a session they name is read from the programme', () => {
  const shown = C.ctxAfter(null, { now: 1, action: 'find', query: 'x', shown: [{ handle: 'a', name: 'A' }, { handle: 'b', name: 'B' }] });
  const withGrid = C.stateLines(shown).join('\n');
  assert.ok(withGrid.includes('then programme {related: "people", id} with no handles') && withGrid.includes('Only when they ask which of the people shown to them is behind it: the same call with handles: the handles of those people'), 'with a grid on screen and no session id in STATE');
  assert.ok(!C.stateLines({ last: { kind: 'none', items: [] } }).join('\n').includes('handles'));
  // (11-25, the graph run on e5829e6) an agenda answer on screen and no people: the question is open, and no handles are invited
  const noGrid = C.stateLines(C.ctxAfter(null, { now: 1, action: 'agent', to: { handle: 'neurips-agenda', name: 'Agenda', preset: 'agenda' }, reply: 'x', items: [{ id: 'sydney:137488', kind: 'session', title: 'Who Verifies the Agents?' }] })).join('\n');
  assert.ok(noGrid.includes('then programme {related: "people", id} with no handles (role: "organiser", "speaker" or "author" when they ask about only one of these)') && !noGrid.includes('handles: the handles'));
  // and in code: handles that are not people on their screen never narrow the answer
  const agentsOnly = C.relatedArgs({ related: 'people', id: 'sydney:137488', handles: ['@archive-aie-2026', '@neurips-agenda', '@neurips-papers'] }, { last: { kind: 'agenda', items: [] } });
  assert.deepEqual(agentsOnly, { related: 'people', id: 'sydney:137488' });
  assert.deepEqual(C.relatedArgs({ related: 'people', id: 's', handles: ['@A', 'zed', '@neurips-agenda'] }, shown), { related: 'people', id: 's', handles: ['a'] });
  assert.deepEqual(C.relatedArgs({ related: 'people', id: 's', handles: ['zed'] }, shown), { related: 'people', id: 's' }, 'the roster is not the screen');
  assert.deepEqual(C.relatedArgs({ q: 'x', handles: ['a'] }, shown), { q: 'x', handles: ['a'] });
  const j = C.parseJudge({ refers_to: 'last_people', action: 'agenda', pick: null }, shown);
  const l = C.judgeLines(j, shown).join('\n');
  assert.ok(l.includes('read it from the programme') && l.includes('No new people search for this'));
  assert.ok(C.judgeMessages(shown, 'x')[0].content.includes('except by being behind a session or paper they name'));
});

test('11-24: student or not is its own field, set, changed and lifted like any condition', () => {
  const none = { last: { kind: 'none', items: [] }, filters: {} };
  const j = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'RL', city: 'Sydney', student: 'yes' } } }, none);
  const a = C.findArgs(j, none, { need: 'RL students in Sydney' });
  assert.equal(a.filters.student, 'yes'); assert.equal(a.filters.seniority, ''); assert.deepEqual(a.filters.exclude, []);
  assert.ok(a.need.includes('students only'));
  // a student condition alone is a condition: the filters are passed
  const only = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'RL', student: 'no' } } }, none);
  assert.equal(C.findArgs(only, none, { need: 'RL, no students' }).filters.student, 'no');
  let f = C.mergeFilters({ topic: 'RL', student: 'yes' }, { add: { student: 'no' } });
  assert.equal(f.student, 'no');
  f = C.mergeFilters(f, { drop: ['student'] });
  assert.equal(f.student, undefined);
  assert.ok(!C.needOf(f).includes('student'));
  assert.equal(C.normFilters({ topic: 'x', student: 'maybe' }).student, undefined, 'only yes or no');
  assert.ok(C.judgeMessages(none, 'x')[0].content.includes('never in seniority or exclude'));
});

test('11-24: a changed condition keeps student; a drop by value lifts the condition that holds it', () => {
  const base = { topic: 'ML theory or optimization', city: 'Atlanta', seniority: 'faculty', student: 'no' };
  // "那换成亚特兰大" / "换成多智能体，还在悉尼": student stays
  assert.equal(C.mergeFilters({ topic: 'agent memory', city: 'Sydney', student: 'no' }, { add: { city: 'Atlanta' }, drop: ['city'] }).student, 'no');
  assert.equal(C.mergeFilters({ topic: 'RL', city: '悉尼', student: 'yes' }, { add: { topic: '多智能体', city: '悉尼' }, drop: ['topic', 'city'] }).student, 'yes');
  // "Drop the faculty part, just no students": the judgment wrote drop ["faculty"]
  const f = C.mergeFilters(base, { add: { topic: 'ML theory or optimization' }, drop: ['faculty'] });
  assert.equal(f.seniority, ''); assert.equal(f.student, 'no'); assert.equal(f.city, 'Atlanta');
  assert.equal(C.mergeFilters(base, { drop: ['seniority'] }).student, 'no', 'lifting seniority leaves student');
  assert.deepEqual(C.mergeFilters({ topic: 'x', other: ['status: job seeking'] }, { drop: ['job seeking'] }).other, []);
  // through the whole path: state after the first search, then the refine
  const none = { last: { kind: 'none', items: [] }, filters: {} };
  const j1 = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'agent memory', city: 'Sydney', student: 'no' } } }, none);
  const st = C.ctxAfter(null, { now: 1, action: 'find', query: 'agent memory', shown: [{ handle: 'a', name: 'A' }], judge: j1 });
  assert.equal(st.filters.student, 'no');
  const j2 = C.parseJudge({ refers_to: 'last_people', action: 'refine', filter_delta: { add: { city: 'Atlanta' }, drop: ['city'] } }, st);
  const a = C.findArgs(j2, st, { need: 'x' });
  assert.equal(a.filters.student, 'no'); assert.equal(a.filters.city, 'Atlanta'); assert.ok(a.need.includes('no students'));
});

// 11-25, testing's graph runs: "How am I connected to X?" was answered in a person's own voice
test('a step that reads how two people are tied hands nothing to a person\'s agent', () => {
  const tie = [{ tool: 'programme', args: { between: ['@ola', '@yohai'] } }, { tool: 'ask_person', args: { handle: '@ola', question: 'How am I connected?' } }];
  assert.equal(C.holdForTie(tie, 'ask_person'), true);
  assert.equal(C.holdForTie(tie, 'ask_people'), true);
  assert.equal(C.holdForTie(tie, 'programme'), false);
  assert.equal(C.holdForTie([{ tool: 'programme', args: { q: 'agents' } }, { tool: 'ask_person', args: {} }], 'ask_person'), false, 'another programme look-up holds nothing');
  assert.equal(C.holdForTie([{ tool: 'ask_person', args: {} }], 'ask_person'), false);
  assert.ok(C.TIE_HELD.startsWith('not run:') && C.TIE_HELD.includes('the asker is "you"'));
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('if (holdForTie(calls, c.tool)) { this._tr?.held.push({ tool: c.tool, by: "holdForTie"'));
});

// 11-27 walk: two kinds of people in one message, two find_people calls, one topic in the judgment: both searched memory
test('several searches in one step: each keeps its own need, or takes the judgment part in its own place', () => {
  const one = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'memory for agents' } } }, {});
  const a = C.findArgs(one, {}, { need: 'researchers working on memory for agents' }, { at: 0, of: 2 });
  const b = C.findArgs(one, {}, { need: 'forward deployed engineers based in the Americas' }, { at: 1, of: 2 });
  assert.deepEqual([a.need, b.need, a.more, b.background, b.filters], ['researchers working on memory for agents', 'forward deployed engineers based in the Americas', false, undefined, undefined]);
  // the judgment split it too: each call its own part
  const two = C.parseJudge({ refers_to: 'none', action: 'new_find', subtasks: [
    { action: 'new_find', text: 'memory researchers', filter_delta: { add: { topic: 'memory for agents' } } },
    { action: 'new_find', text: 'FDEs in the Americas', filter_delta: { add: { topic: 'forward deployed engineers', city: 'Americas' } } }] }, {});
  assert.equal(two.subtasks.length, 2);
  const b2 = C.findArgs(two, {}, { need: 'forward deployed engineers based in the Americas' }, { at: 1, of: 2 });
  assert.match(b2.need, /forward deployed engineers/);
  assert.doesNotMatch(b2.need, /memory/);
  // a single search is unchanged
  assert.equal(C.findArgs(one, {}, { need: 'people on agent memory' }).need, C.findArgs(one, {}, { need: 'people on agent memory' }, { at: 0, of: 1 }).need);
});

// 11-27, the user on the find evals: "评测个 20 条连 Rewrite 都没有" — the judgment rewrites the search into parts for find
// (FIND_STACK, networking): asked only where the flag is on, the user's own words kept beside any expansion
test('the search rewritten into parts: only with dims, normalised, and placed on each call', () => {
  const dims = ['interest', 'role', 'place', 'experience'];
  assert.ok(!C.judgeMessages({}, 'x')[0].content.includes('parts (only for new_find'));
  assert.ok(C.judgeMessages({}, 'x', { dims })[0].content.includes('"JEV", "FDE"'));
  const raw = { refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'FDE' } }, parts: [
    { text: 'forward deployed engineer working with customers', dims: ['role', 'experience', 'virus'], keywords: ['FDE', 'forward deployed engineer', 'FDE'], must: false },
    { text: 'based in the Americas', dims: ['place'], keywords: ['美洲', 'Americas'], must: true },
    { text: '', keywords: [] }] };
  const j = C.parseJudge(raw, {}, 'x', { dims });
  assert.deepEqual(j.parts, [
    { side: 'work', text: 'forward deployed engineer working with customers', dims: ['role', 'experience'], keywords: ['FDE', 'forward deployed engineer'], must: false },
    { side: 'work', text: 'based in the Americas', dims: ['place'], keywords: ['美洲', 'Americas'], must: true }]);
  // without dims (FIND_STACK off) the judgment carries no parts at all
  assert.equal(C.parseJudge(raw, {}, 'x', {}).parts, undefined);
  assert.deepEqual(C.findArgs(j, {}, { need: 'FDEs in the Americas' }).parts, j.parts);
  assert.equal(C.findArgs(C.parseJudge(raw, {}, 'x', {}), {}, { need: 'FDEs in the Americas' }).parts, undefined);
  // two searches, two subtasks: each call its own parts
  const two = C.parseJudge({ refers_to: 'none', action: 'new_find', subtasks: [
    { action: 'new_find', text: 'memory', filter_delta: { add: { topic: 'agent memory' } }, parts: [{ text: 'memory for LLM agents', dims: ['interest'], keywords: ['memory for agents'] }] },
    { action: 'new_find', text: 'FDE', filter_delta: { add: { topic: 'FDE' } }, parts: raw.parts }] }, {}, 'x', { dims });
  assert.equal(C.findArgs(two, {}, { need: 'a' }, { at: 0, of: 2 }).parts[0].text, 'memory for LLM agents');
  assert.equal(C.findArgs(two, {}, { need: 'b' }, { at: 1, of: 2 }).parts.length, 2);
  // fewer judgment parts than calls: none laid on (find falls back to the call's need)
  assert.equal(C.findArgs(j, {}, { need: 'b' }, { at: 1, of: 2 }).parts, undefined);
});

test('the judge-parts eval endpoint is test-environment only and uses the judgment itself', async () => {
  assert.equal((await invoke('/admin/judge-parts', 'POST', 'unread')).status, 403);
  const part = { side: 'work', text: 'agent memory', dims: ['interest'], keywords: ['memory'], must: true };
  const deps = { env: { RELAY_ENV: 'staging' }, PEOPLE_DIMS: ['interest', 'private'], PEOPLE_QUIET_DIMS: ['private'],
    judgeMessages: C.judgeMessages, parseJudge: C.parseJudge, routerModel: () => 'fixture-model',
    llmJSON: async (_, messages, options) => {
      assert.equal(options.model, 'fixture-model'); assert.ok(messages[0].content.includes('parts (only for new_find'));
      return { refers_to: 'none', action: 'new_find', parts: [part] };
    },
  };
  assert.equal((await invoke('/admin/judge-parts', 'POST', {}, deps)).status, 400);
  const result = await (await invoke('/admin/judge-parts', 'POST', { text: 'Fixture search' }, deps)).json();
  assert.deepEqual(result.parts, [[part]]);
  assert.equal(result.meal, '');
  deps.llmJSON = async () => { throw new Error('fixture failure'); };
  assert.equal((await invoke('/admin/judge-parts', 'POST', { text: 'Fixture search' }, deps)).status, 502);
});

test('the parts keep distinctive keywords, not words that fit nearly everyone', () => {
  const sys = C.judgeMessages({}, 'x', { dims: ['tools'] })[0].content;
  assert.ok(sys.includes('never a word that fits nearly everyone at a research conference (machine learning, AI, deep learning, research, LLM, model)'));
});

// 11-27, main: a Summon ("Start an A2A for me: … Ask around for the right people.") must never become a request to
// someone the owner did not choose; the agent proposes and the owner confirms
test('a request to meet runs only when they chose someone in this message', () => {
  const find = C.parseJudge({ refers_to: 'none', action: 'new_find', filter_delta: { add: { topic: 'poster walk' } } }, {});
  assert.match(C.judgeBlocks(find, 'knock', { to: 'kai' }), /^not run: they did not ask to meet anyone/);
  assert.equal(C.judgeBlocks(null, 'knock', { to: 'kai' }), C.KNOCK_UNCHOSEN, 'no judgment, no request');
  assert.equal(C.judgeBlocks(C.parseJudge({ refers_to: 'none', action: 'knock', names: ['kai'] }, {}), 'knock', { to: 'kai' }), null);
  const two = C.parseJudge({ refers_to: 'none', action: 'settings', subtasks: [{ action: 'settings', text: 'a' }, { action: 'knock', text: 'b' }] }, {});
  assert.equal(C.judgeBlocks(two, 'knock', { to: 'kai' }), null);
  // searching, asking bots and recording what they want are untouched
  assert.equal(C.judgeBlocks(find, 'find_people', { need: 'x' }), null);
  assert.ok(C.JUDGE_SYS.includes('"ask around for the right people" is new_find, not knock'));
});

// 11-27: the meal's food and drink go to find as args.meal (networking's meal check), per call with several searches
test('findArgs carries meal, each search its own', () => {
  const j = { refers_to: 'none', action: 'new_find', filter_delta: null, parts: [{ side: 'life', text: 'dinner', dims: [], keywords: [], must: false }], meal: '清真 halal', subtasks: [] };
  assert.equal(C.findArgs(j, {}, { need: 'x' }).meal, '清真 halal');
  const two = { refers_to: 'none', action: 'new_find', filter_delta: null, subtasks: [{ action: 'new_find', text: 'a', parts: [{ side: 'life', text: 'hot pot', dims: [], keywords: [], must: false }], meal: '火锅 no pork' }, { action: 'new_find', text: 'b', parts: [{ side: 'work', text: 'RL', dims: [], keywords: [], must: false }] }] };
  assert.equal(C.findArgs(two, {}, { need: 'a' }, { at: 0, of: 2 }).meal, '火锅 no pork');
  assert.equal(C.findArgs(two, {}, { need: 'b' }, { at: 1, of: 2 }).meal, undefined);
});

// 11-27 live check: "最好 Sydney" and "ideally at Google" became checked conditions, and 早茶 a topic everyone failed
test('filter_delta holds only hard conditions on the people: no soft wish, no food, no social plan as topic', () => {
  const sys = C.judgeMessages({}, 'x', {})[0].content;
  assert.ok(sys.includes('a soft wish ("ideally", "preferably", "if possible", 最好, 优先, 尽量) is never in filter_delta under any key'));
  assert.ok(sys.includes('Food and drink, of the plan or the asker\'s own diet (清真, 吃素, no alcohol, 早茶, 火锅), are never in filter_delta'));
  assert.ok(sys.includes('"想找会说粤语的人去喝早茶" is language "Cantonese" and no topic'));
});

// 11-27 live check: a search with a condition but no topic got the whole search sentence as its topic, checked on everyone
test('firstFilters takes the topic only from the judgment', () => {
  const f = C.firstFilters({ filter_delta: { add: { language: 'Cantonese' } } }, '会说粤语的人,想一起去喝早茶');
  assert.equal(f.topic, '');
  assert.ok(f.other.some((x) => /Cantonese/.test(x)));
  assert.equal(C.firstFilters({ filter_delta: { add: { topic: 'RL', student: 'no' } } }, 'whatever').topic, 'RL');
});

// 11-27, networking's gathering rerun: "PhD student" as its own must part ranked an arbitrary slice of thousands
test('a career stage is never a part of its own: filters hold it, the topic part says it', () => {
  const sys = C.judgeMessages({}, 'x', { dims: ['role'] })[0].content;
  assert.ok(sys.includes('A career stage that thousands share (student, PhD student, postdoc, professor, 博士生) is never a part of its own'));
});

// 11-27, networking's taste lift: cuisine carries only the dish, never a need
test('cuisine: parsed beside meal, only with a meal, per search; findArgs passes it', () => {
  const sys = C.judgeMessages({}, 'x', { dims: ['taste'] })[0].content;
  assert.ok(sys.includes('a need is never a cuisine'));
  const j = C.parseJudge({ refers_to: 'none', action: 'new_find', parts: [{ text: 'dinner', side: 'life' }], meal: '火锅 hot pot; 不吃猪肉 no pork', cuisine: '火锅 hot pot' }, {}, 'x', { dims: ['taste'] });
  assert.deepEqual([j.meal, j.cuisine], ['火锅 hot pot; 不吃猪肉 no pork', '火锅 hot pot']);
  assert.equal(C.parseJudge({ refers_to: 'none', action: 'new_find', parts: [{ text: 'dinner' }], cuisine: 'x' }, {}, 'x', { dims: ['taste'] }).cuisine, undefined, 'no meal, no cuisine');
  assert.equal(C.findArgs(j, {}, { need: 'x' }).cuisine, '火锅 hot pot');
});

// 11-30 (neu.rip, "3d graph" typed alone got "I'm not sure what you mean"): a bare subject is a search, never asked back
test("judge prompt: a message that is only a subject is a search for people, papers and sessions on it", async () => {
  const { judgeMessages } = await import("../../relink-relay/live/ctx-judge.js");
  const sys = judgeMessages({}, "3d graph", { bare: true }).map((m) => m.content).join("\n");
  assert.doesNotMatch(judgeMessages({}, "3d graph", {}).map((m) => m.content).join("\n"), /only a subject/);
  assert.match(sys, /only a subject[^\n]*never a reason to ask back/);
  assert.match(sys, /new_find with "text" "people working on <the subject>", papers with "text" "papers on <the subject>", agenda/);
});

// 11-30: what they opened on their page and the list they write from are facts in STATE, read with the rest (no default)
test("judge: opened items and the sheet they write from reach STATE and the prompt; a bare subject in a list sheet is that list", async () => {
  const { judgeMessages, normState } = await import("../../relink-relay/live/ctx-judge.js");
  const st = { opened_items: [{ kind: "poster", title: "Graph Diffusion in 3D", abstract: "We…", minutes_ago: 3 }], in_sheet: "papers" };
  assert.deepEqual(normState(st).opened_items[0], { kind: "poster", title: "Graph Diffusion in 3D", abstract: "We…", minutes_ago: 3 });
  assert.equal(normState(st).in_sheet, "papers");
  assert.equal(normState({ in_sheet: "people" }).in_sheet, undefined);
  const sys = judgeMessages(st, "3d graph", { bare: true })[0].content;
  assert.match(sys, /STATE\.opened_items: papers, posters or sessions they opened/);
  assert.match(sys, /They are facts about what they were doing, not a rule/);
  assert.match(sys, /when STATE\.in_sheet says they write from the papers, posters or agenda list, it is papers \(or agenda\) on the subject only, no people/);
  assert.doesNotMatch(judgeMessages({}, "3d graph", {})[0].content, /STATE\.opened_items/);
});
test("relay: POST /opened keeps public items as title + abstract and the sheet; programme finds go out as part.papers", () => {
  const src = readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");
  assert.match(src, /async function publicOpened\(req, env\) \{/);
  assert.match(src, /select id, title, abstract from paper where id = \?/);
  assert.doesNotMatch(src, /fulltext_url[^\n]*openedAdd|openedAdd[^\n]*fulltext/);
  assert.match(src, /this\.env\.PAPER_PARTS === "on" && C\.onPart/);
  assert.match(readFileSync(new URL("../../relink-relay/live/instant/web-chat-stream.js", import.meta.url), "utf8"), /extra\?\.papers \? \{ papers: extra\.papers \}/);
  const toml = readFileSync(new URL("../../relink-relay/live/wrangler.staging.toml", import.meta.url), "utf8");
  assert.match(toml, /OPENED_CTX = "on"/); assert.match(toml, /PAPER_PARTS = "on"/);
});
