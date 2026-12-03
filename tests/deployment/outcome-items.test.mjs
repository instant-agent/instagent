import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { programme } from '../../relink-relay/live/public-context.js';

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
