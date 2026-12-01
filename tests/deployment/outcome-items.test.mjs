import { discoveryFixture } from './support/discovery.mjs';
// 11-23 (the three-round attribution, B; the context session's plan C): people search, the programme library and the
// preset agents return what they found as objects with ids, and whether the request went unanswered
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { programme } from '../../relink-relay/live/public-context.js';
import { presetAgentAnswer } from '../../relink-relay/live/preset-agents.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

const d = new DatabaseSync(':memory:');
d.exec(`CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT, when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT, abstract TEXT, link TEXT, url TEXT, src TEXT);
CREATE TABLE paper (id INTEGER PRIMARY KEY, title TEXT, venue TEXT, eventtype TEXT, start_utc TEXT, room TEXT, poster_position TEXT, topic TEXT, topic_area TEXT, abstract TEXT, abstract_src TEXT, fulltext_url TEXT, code_url TEXT, openreview_url TEXT, neurips_url TEXT);
CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, n_papers INTEGER);
CREATE TABLE authorship (paper_id INTEGER, person_id TEXT, pos INTEGER, institution TEXT);
INSERT INTO session VALUES ('sydney:1','Sydney','Workshop','Robot Learning Workshop','2026-12-11T00:00:00Z','2026-12-11T06:00:00Z','','Room 1','Ann Lee','robots','[]','','','x');
INSERT INTO session_item VALUES ('sydney:1',1,'','2026-12-11T01:00:00Z','Sim-to-real for arms','talk','Bo Chen','','','','x');
INSERT INTO paper VALUES (7,'Memory for agents','Sydney','Poster','2026-12-09T00:00:00Z','','','agents','','about memory','neurips','','','','');
INSERT INTO person VALUES ('p1','Cy Park','MIT',1); INSERT INTO authorship VALUES (7,'p1',0,'MIT');`);
const D = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: d.prepare(sql).all(...b) }; }, async first() { return d.prepare(sql).get(...b) || null; } }; return o; } };
const env = { PC_NEURIPS: D };

test('one session in full: the session and the talks inside it, by id', async () => {
  const r = await programme(env, 'neurips-2026', { id: 'sydney:1' });
  assert.equal(r.found, 1);
  assert.deepEqual(r.items.map((x) => [x.id, x.kind, x.title]), [['sydney:1', 'workshop', 'Robot Learning Workshop'], ['sydney:1#1', 'talk', 'Sim-to-real for arms']]);
  assert.equal(r.items[1].attrs.people, 'Bo Chen');
});

test('one paper by id, with its authors; nothing found is found 0', async () => {
  const r = await programme(env, 'neurips-2026', { id: 'paper:7' });
  assert.deepEqual(r.items, [{ id: 'paper:7', kind: 'paper', title: 'Memory for agents', attrs: { venue: 'Sydney', start_utc: '2026-12-09T00:00:00Z', slot: 'Poster', topic: 'agents', authors: ['Cy Park'] } }]);
  assert.equal((await programme(env, 'neurips-2026', { id: 'paper:99' })).found, 0);
});

test('a preset agent stops before writing when the library had nothing, if asked to', async () => {
  let wrote = 0;
  const o = { handle: 'neurips-papers', name: 'Papers', mode: 'papers', node: 'neurips-2026' };
  const deps = { people: [], early: true, llm: async (m) => { if (/LIBRARY/.test(m[1]?.content || '')) wrote++; return '{"lookups":[{"id":"paper:99"}],"ids":[]}'; } };
  const r = await presetAgentAnswer(env, o, 'that paper?', [], deps);
  assert.equal(r.unanswered, true);
  assert.equal(r.outcome.unanswered, true);
  assert.equal(wrote, 0);
  const ok = await presetAgentAnswer(env, o, 'paper 7?', [], { ...deps, llm: async (m) => (/LIBRARY/.test(m[1]?.content || '') ? 'It is about memory.' : '{"lookups":[{"id":"paper:7"}],"ids":[]}') });
  assert.equal(ok.outcome.unanswered, false);
  assert.deepEqual(ok.outcome.items.map((x) => x.id), ['paper:7']);
});

test('people search returns its outcome: who was shown by handle, and unanswered when nobody meets the conditions', async () => {
  const { search } = discoveryFixture([{ handle: 'ann', name: 'Ann' }], {
    stream: async () => JSON.stringify({ matches: [{ handle: 'ann', fit: 'strong', why: 'systems' }] }),
  });
  const { outcome } = await search({ query: 'systems' });
  assert.deepEqual(outcome.items.map(({ id, kind, title }) => ({ id, kind, title })), [{ id: 'ann', kind: 'person', title: 'Ann' }]);
  assert.equal(outcome.unanswered, false);
  const empty = await discoveryFixture([]).search({ query: 'systems', flags: { filters: { city: 'Sydney' } } });
  assert.equal(empty.outcome.unanswered, true);
  assert.deepEqual(empty.outcome.items, []);
  // the early flag reaching the preset agent from askPerson: ask-person.test.mjs
});

test('related: who behind a session or a paper is in the network, and of a given list who', async () => {
  d.exec(`CREATE TABLE IF NOT EXISTS edge (src TEXT, rel TEXT, dst TEXT, w INTEGER, src_kind TEXT); INSERT INTO person VALUES ('p2','Ann Lee','UNSW',2); INSERT INTO edge VALUES ('p2','organizes','sydney:1',1,'person');`);
  const kv = new Map([['dir:full', JSON.stringify([{ handle: 'annlee', name: 'Ann Lee' }, { handle: 'bochen', name: 'Bo Chen' }, { handle: 'cypark', name: 'Cy Park' }, { handle: 'zed', name: 'Zed' }])]]);
  const e2 = { ...env, RL: { get: async (k, t) => (t === 'json' ? JSON.parse(kv.get(k) || 'null') : kv.get(k)) } };
  const s = await programme(e2, 'neurips-2026', { related: 'people', id: 'sydney:1' });
  assert.deepEqual(s.items.map((x) => [x.id, x.attrs.role]).sort(), [['annlee', 'organiser'], ['bochen', 'speaker']]);
  const only = await programme(e2, 'neurips-2026', { related: 'people', id: 'sydney:1', handles: ['@bochen', 'zed'] });
  assert.deepEqual(only.items.map((x) => x.id), ['bochen']);
  const pa = await programme(e2, 'neurips-2026', { related: 'people', id: 'paper:7' });
  assert.deepEqual(pa.items.map((x) => [x.id, x.attrs.role]), [['cypark', 'author']]);
  assert.equal((await programme(e2, 'neurips-2026', { related: 'people', id: 'paper:7', handles: ['zed'] })).found, 0);
  // (11-25, the graph run on the full directory) names and handles come from the plain directory, never the one with
  // the vectors when the plain one is there; only the asked role is counted, the others are given beside it by role
  const reads = [];
  kv.set('dir', JSON.stringify([{ handle: 'annlee', name: 'Ann Lee' }, { handle: 'bochen', name: 'Bo Chen' }]));
  const e3 = { ...env, RL: { get: async (k) => { reads.push(k); return JSON.parse(kv.get(k) || 'null'); } } };
  const org = await programme(e3, 'neurips-2026', { related: 'people', id: 'sydney:1', role: 'organizer' });
  assert.deepEqual(reads, ['dir']);
  assert.deepEqual(org.items.map((x) => [x.id, x.attrs.role]), [['annlee', 'organiser']]);
  assert.match(org.info, /of the 1 organisers behind the session[^\n]*; say each one's role:\n- Ann Lee \(@annlee\), organiser\nIn the network in another role there[^\n]*:\n- Bo Chen \(@bochen\), speaker/);
  const spk = await programme(e3, 'neurips-2026', { related: 'people', id: 'sydney:1', role: 'speaker', handles: ['annlee'] });
  assert.equal(spk.found, 0);
  assert.match(spk.info, /^None of the people asked about \(@[^)]*\) is among the \d+ speakers[\s\S]*- Ann Lee \(@annlee\), organiser[\s\S]*That is all this says: \d+ others? behind it (is|are) in the network/);
  // a directory that cannot be read is said as that, never as nobody
  for (const get of [async () => null, async () => { throw new Error('kv'); }, async () => []]) {
    // (a look-up that failed is never kept in the programme cache; the later time stamp only keeps this one apart from the cached answers above)
    const bad = await programme({ ...env, RL: { get } }, 'neurips-2026', { related: 'people', id: 'sydney:1' }, Date.now() + 36e5);
    assert.equal(bad.found, 0);
    assert.match(bad.info, /^failed: the network's directory could not be read just now[\s\S]*never that nobody is in the network/);
  }
});

test('a preset agent says which items it named, in order, and the line is off the answer', async () => {
  const o = { handle: 'neurips-papers', name: 'Papers', mode: 'papers', node: 'neurips-2026' };
  const r = await presetAgentAnswer(env, o, 'paper 7?', [], { people: [], llm: async (m) => (/LIBRARY/.test(m[1]?.content || '') ? 'Memory for agents, a poster in Sydney.\nSHOWN: [paper:7], paper:999' : '{"lookups":[{"id":"paper:7"}],"ids":[]}') });
  assert.deepEqual(r.outcome.shown, ['paper:7']);
  assert.equal(r.answer, 'Memory for agents, a poster in Sydney.');
  assert.match(src, /if \(extra\.cards\?\.deck && r\.outcome\) r\.outcome\.cards = material\.map/);
});
