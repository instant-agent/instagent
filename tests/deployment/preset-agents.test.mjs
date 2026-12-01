import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { presetAgentFor, presetAgentsOf, presetAgentAnswer, eventsLookup } from '../../relink-relay/live/preset-agents.js';
import { reachFor, invalidateNodeState } from '../../relink-relay/live/network/scope.js';

// 11-18 (www.neu.rip): the harness tool programme reads the NeurIPS public context library (D1) read-only
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT, when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT, abstract TEXT, link TEXT, url TEXT, src TEXT);
CREATE TABLE paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT, session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT, openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT);
CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT, n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT);
INSERT INTO session VALUES ('sydney:1','Sydney','Workshop','World Models in Physical AI','2026-12-10T21:00:00Z','2026-12-11T06:00:00Z','','MR C4.1','Jenny Schmalfuss ⋅ German Ros','We propose world models.','[]','[]','https://neurips.cc/virtual/2026/workshop/1','sched');
INSERT INTO session VALUES ('paris:2','Paris','Tutorial','Economics of Generative AI','2026-12-11T14:00:00Z','2026-12-11T17:00:00Z','','Grand Amphithéâtre','Ana B','','[]','[]','https://neurips.cc/virtual/2026/2','sched');
INSERT INTO session_item VALUES ('sydney:1',0,'9:00 AM','2026-12-10T22:00:00Z','JEPA-TTT planning','Poster','Zheyuan Zhang','','https://openreview.net/x','','sched');
INSERT INTO paper VALUES ('p1','Probabilistic Recursive Reasoning','Accept','Poster','Sydney','Sydney Poster Session 3','Hall 1-4','#S4106','2026-12-08T23:00:00Z','','','','https://neurips.cc/virtual/2026/poster/1','','','','np26');
INSERT INTO person VALUES ('a1','Yoshua Bengio','','','','1','','np26');
INSERT INTO authorship VALUES ('p1','a1',0,1,'');`);
const D1 = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: db.prepare(sql).all(...b) }; }, async first() { return db.prepare(sql).get(...b) || null; } }; return o; } };
const env = { PC_NEURIPS: D1 };


// 11-23 (neu.rip, the user: "NeurIPS 我们也是有一个这样的 Agenda agent 和一个 Paper agent，就取决于用户问啥"): preset agents
// answer only from the library, name people with a bot by handle, and are wired into the roster, ask_person and the prompt
test('the node has an agenda and a paper agent', () => {
  assert.deepEqual(presetAgentsOf('neurips-2026').map((o) => o.mode), ['agenda', 'papers']);
  assert.equal(presetAgentFor('neurips-agenda').node, 'neurips-2026');
  assert.equal(presetAgentFor('someone'), null);
});

test('a preset agent answer reads the library, opens what it needs and names people who have a bot', async () => {
  const calls = [];
  const llm = async (m) => {
    calls.push(m);
    if (calls.length === 1) return '{"lookups":[{"q":"world models","kind":"Workshop"}]}';
    if (calls.length === 2) return '{"ids":["sydney:1"]}';
    return 'World Models in Physical AI: Fri 08:00 Sydney, MR C4.1, run by @jenny';
  };
  const r = await presetAgentAnswer(env, presetAgentFor('neurips-agenda'), '有什么 world model 的 workshop', [], { llm, people: [{ handle: 'jenny', name: 'Jenny Schmalfuss' }, { handle: 'bob', name: 'Bob Nobody' }] });
  assert.equal(r.answered_by, 'preset');
  assert.deepEqual(r.lookup.bots.map((b) => b.handle), ['jenny']);
  assert.match(r.lookup.bots[0].why, /World Models in Physical AI/);
  const write = calls[2];
  assert.match(write[0].content, /Jenny Schmalfuss = @jenny/);
  assert.doesNotMatch(write[0].content, /Bob Nobody/);
  assert.match(write[1].content, /World Models in Physical AI/);
  assert.match(write[1].content, /Inside \(1\)/);
});

test('the relay routes the event content to them, with no word rule left', async () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  // askPerson giving the question to the preset agent, its answer out as one shaped part: ask-person.test.mjs
  invalidateNodeState();
  const env = { RL: { get: async () => null } };
  const asker = { self: null, events: ['neurips-2026'], follows: [] };
  const reach = await reachFor(env, asker);
  for (const agent of presetAgentsOf('neurips-2026')) {
    assert.deepEqual(reach.grants[agent.handle].shared, ['neurips-2026']);
    assert.ok(reach.pool.some((member) => member.handle === agent.handle && member.kind === 'archive'));
  }
  assert.match(src, /goes to its preset agents, by what they ask/);
  assert.match(src, /const presetBots = r\.answered_by === "preset"/);
  assert.doesNotMatch(src, /\/演讲\|讲座\|议程\|分享/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"preset-agents\.js", "luma-neurips\.js"/);
});

// 11-23, the user: "本质上大概就这三个方向：1. 找日程 2. 真的想详细看 paper 3. 找人或活动"; "活动的话，就是接 Luma 和官方的那个 agenda"
test('the agenda agent holds the Luma side events, found by words, venue and day on the venue clock', () => {
  const a = presetAgentFor('neurips-agenda');
  assert.ok(a.events.length >= 30);
  const all = eventsLookup(a, {});
  assert.match(all, /^SIDE EVENTS \(listed publicly on Luma; not part of the official programme/);
  const party = eventsLookup(a, { q: 'waterfront party', venue: 'Sydney' });
  assert.match(party, /\[luma:1dyw5lkx\] After Party · Prolific NeurIPS: Waterfront Night Party · Sydney · 2026-12-10 19:00 Sydney time \(AEDT\) · https:\/\/luma\.com\/1dyw5lkx/);
  assert.doesNotMatch(eventsLookup(a, { venue: 'Paris' }), /· Sydney/);
  assert.equal(eventsLookup(presetAgentFor('neurips-papers'), {}), '');
});

test('a sure Jev reading of the schedule or papers goes straight to the preset agent with the conversation', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /var PRESET_SURE = \{ p: 0\.85, margin: 0\.5 \};/);
  assert.match(src, /agenda: "Asks about the schedule or things to go to:/);
  assert.match(src, /paper: "Wants papers themselves:/);
  // (the question goes as they wrote it, with the list the agent gave before written out after it: ctx-judge.js listFacts)
  assert.match(src, /return \{ action: "agent", handle: PA\.handle, question: lf \? `\$\{text\}\\n\\n\[\$\{lf\}\]` : text, layer: "jev-preset" \};/);
  assert.match(src, /const history = personal && to !== me \? \[\] : presetAgentFor\(to\) \? \(route\.log \|\| \[\]\)\.slice\(-8\)/);
  assert.match(src, /k: k1, p: p1, margin: p1 - p2/);
});

test('lookups are planned in English with only the filters the asker gave', () => {
  const src = readFileSync(new URL('../../relink-relay/live/preset-agents.js', import.meta.url), 'utf8');
  assert.match(src, /ALWAYS in English, as the programme writes them \(the library is English only: 上下文 → "context"/);
  assert.match(src, /never add a venue, a day, a time or a kind they did not name or plainly mean/);
});

test('Luma events are ranked by meaning too, and the papers agent stops at the abstract and points to the full text', () => {
  const a = presetAgentFor('neurips-agenda');
  const near = new Map([['luma:1dyw5lkx', 0.66]]);
  assert.match(eventsLookup(a, { q: '海边的派对' }, Date.now(), near), /Waterfront Night Party/);
  const src = readFileSync(new URL('../../relink-relay/live/preset-agents.js', import.meta.url), 'utf8');
  assert.match(src, /activitiesByMeaning\(env, o\.node, q, a\.venue, "luma"\)/);
  // 11-23 (the user: "可以按bio做法"): the reranker's scores order the candidates, not the words
  const rr = new Map([['luma:2vub4eep', 0.9], ['luma:1dyw5lkx', 0.2]]);
  const out = eventsLookup(a, { q: 'night' }, Date.now(), new Map(), rr);
  assert.ok(out.indexOf('Physical AI Night') < out.indexOf('Waterfront Night Party'), out);
  assert.doesNotMatch(out, /SambaHouse/);  // not a candidate of the reranker
  assert.match(src, /Go as deep as the abstract, never further/);
});

// 11-25, testing's regression set: cards of people the look-up passed but the answer set aside
test('only the people behind what the answer kept get a card', async () => {
  const mk = (last) => { let n = 0; return async () => (++n === 1 ? '{"lookups":[{"q":"world models","kind":"Workshop"}]}' : n === 2 ? '{"ids":["sydney:1"]}' : last); };
  const people = [{ handle: 'jenny', name: 'Jenny Schmalfuss' }];
  const ask = (last) => presetAgentAnswer(env, presetAgentFor('neurips-agenda'), 'is there a robot learning workshop on Saturday?', [], { llm: mk(last), people });
  // the answer found nothing that fits and lists nothing: nobody's card follows it
  const none = await ask('I can\'t find a robot learning workshop on Saturday in the official programme.');
  assert.deepEqual(none.lookup.bots, []);
  assert.equal(none.lookup.bots_left_out, 1);
  // the answer lists the item whose line names her: her card follows, without her being named
  const listed = await ask('World Models in Physical AI: Fri 08:00 Sydney, MR C4.1.\nSHOWN: sydney:1');
  assert.deepEqual(listed.lookup.bots.map((b) => b.handle), ['jenny']);
  // named in the answer with no SHOWN line: kept too
  assert.deepEqual((await ask('It is run by Jenny Schmalfuss.')).lookup.bots.map((b) => b.handle), ['jenny']);
  const idx = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes("const behind = 'Not a people search: each of these people is behind a session or paper that the answer just given names") && idx.includes('this.peopleCards(contact, behind, { material }'));
});
