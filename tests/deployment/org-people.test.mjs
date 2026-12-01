// 11-23 (the user: "institution 不放字段？？？…这个很奇怪"; asked in chat: "我想看看有哪些大客户来 比如大公司的人"): the
// attendee list is its own table in the public context library, its institution linked to org (ROR) like the authors',
// and the programme tool finds people by organisation (org) and the organisations of a kind with most people (orgs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { programme } from '../../relink-relay/live/public-context.js';

const d = new DatabaseSync(':memory:');
d.exec(`CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT, n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE person_graph (person_id TEXT PRIMARY KEY, n_coauthors INTEGER, community INTEGER, community_size INTEGER, centrality REAL);
CREATE TABLE org (ror_id TEXT PRIMARY KEY, name TEXT, types TEXT, country TEXT, src TEXT);
CREATE TABLE org_alias (raw TEXT PRIMARY KEY, ror_id TEXT);
CREATE TABLE sponsor (name TEXT, venue TEXT, tier TEXT, amount_usd INTEGER, website TEXT, tagline TEXT, blurb TEXT, category TEXT, src TEXT, PRIMARY KEY (name, venue));
CREATE TABLE attendee (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, country TEXT, location TEXT, venues TEXT, student TEXT, track TEXT, presenting TEXT, posters TEXT, job_seeking INTEGER, src TEXT, email TEXT);
INSERT INTO org VALUES ('g','Google (United States)','company,funder','US','ror'),('h','Harvard University','education,funder','US','ror'),('m','Meta (United States)','company,funder','US','ror'),('x','Metabolic Institute','facility','US','ror');
INSERT INTO org_alias VALUES ('Google','g'),('Google Research','g'),('Harvard University, Google','h'),('Harvard University','h'),('Meta','m');
INSERT INTO person VALUES ('p1','Ann Lee','Google Research',NULL,'Sydney',3,'','np26'),('p2','Bo Chen','Harvard University',NULL,'Sydney',1,'','np26'),('p3','Cy Park','Harvard University, Google',NULL,'Atlanta',2,'','np26');
INSERT INTO sponsor VALUES ('Google','Sydney','Diamond',100000,'','Research to Reality','','','sponsors');
INSERT INTO attendee VALUES ('att:1','Dee Wu','Google','g','US','Sydney','Sydney','No','','A paper on agents','',1,'attendees','dee@google.com'),
 ('att:2','Eve Ng','Harvard University','h','US','Sydney','Sydney','Yes','','','',1,'attendees','eve@harvard.edu'),
 ('att:3','Fay Li','Metabolic Institute','x','US','Paris','Paris','No','','','',0,'attendees',NULL),
 ('att:4','Gus Ho','Meta','m','US','Paris','Paris','No','','','',1,'attendees','gus@meta.com');`);
const D = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: d.prepare(sql).all(...b) }; }, async first() { return d.prepare(sql).get(...b) || null; } }; return o; } };
const env = { PC_NEURIPS: D };
const P = async (a) => (await programme(env, 'neurips-2026', a)).info;

test('people of one organisation: attendees, authors, the sponsor; whole words; a mixed alias does not pull a school in', async () => {
  const g = await P({ org: 'Google' });
  assert.match(g, /ORGANISATION "Google" .*: Google \(United States\) \[company,funder\]/);
  assert.match(g, /Sponsor: Google · Sydney · Diamond/);
  assert.match(g, /Attendees \(1\):\n- Dee Wu \(Google\) · attends Sydney · looking for a job · presents: A paper on agents/);
  assert.doesNotMatch(g, /Eve Ng|Harvard University \[/);              // "Harvard University, Google" picks no Harvard people
  assert.match(g, /Authors with papers here \(2\)/);                     // Ann Lee (Google Research) and Cy Park (wrote Google)
  const m = await P({ org: 'Meta' });
  assert.match(m, /Gus Ho/);
  assert.doesNotMatch(m, /Fay Li|Metabolic/);
  assert.match(await P({ org: 'Nowhere Labs' }), /nobody from "Nowhere Labs"/);
  assert.match(await P({ org: 'Google', venue: 'Paris' }), /Attendees \(0\)/);
});

test('organisations of a kind, most people first, and an attendee by name', async () => {
  const c = await P({ orgs: 'company' });
  assert.match(c, /- Google \(United States\) · 1 attendee · 1 author\n- Meta \(United States\) · 1 attendee · 0 authors/);
  assert.doesNotMatch(c, /Harvard|Metabolic/);
  assert.match(await P({ person: 'eve ng' }), /ATTENDEE \(attendee list; no paper in the official programme\):\n- Eve Ng \(Harvard University\) · attends Sydney · student · looking for a job/);
  assert.match(await P({ person: 'No One' }), /no author or attendee named "No One"/);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /org\?: an organisation's name .* orgs\?: a type of organisation as ROR names it/);
  // the load file keeps e-mails, the list's file name and its tags out
  const py = readFileSync(new URL('../../relink-relay/pool/pubctx_attendees.py', import.meta.url), 'utf8');
  assert.match(py, /CREATE TABLE attendee \(id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, country TEXT,\n  location TEXT, venues TEXT, student TEXT, track TEXT, presenting TEXT, posters TEXT, job_seeking INTEGER, src TEXT,\n  email TEXT\)/);
  assert.doesNotMatch(py.match(/CREATE TABLE attendee[^;]*/)[0], /tags|has_cv/);
  // retired 11-29: it stops before writing anything, and nothing in it says to load a table with e-mails into the library
  assert.match(py, /if __name__ == "__main__":\n    sys\.exit\(RETIRED\)\n$/);
  assert.doesNotMatch(py, /d1 execute instagent-neurips-public-context/);
  // the e-mail is a column (the user: "感觉应该有这一列") but never in what the programme tool says
  for (const a of [{ org: 'Google' }, { orgs: 'company' }, { jobs: true }, { person: 'Eve Ng' }]) assert.doesNotMatch(await P(a), /@/);
});

// 11-23 (the user: "是否找工作的话，这个jobhunter里的都包括啊"): everyone on the job-hunters list is looking for a job
test('who is looking for a job: the job-hunters list, narrowed by organisation, venue, student and words', async () => {
  const all = await P({ jobs: true });
  assert.match(all, /LOOKING FOR A JOB \(NeurIPS 2026 job-hunters list\): 3 people/);
  assert.doesNotMatch(all, /Fay Li/);
  assert.match(await P({ jobs: true, student: 'yes' }), /: 1 person\n- Eve Ng/);
  assert.match(await P({ jobs: true, venue: 'Paris' }), /: 1 person\n- Gus Ho/);
  assert.match(await P({ jobs: true, org: 'Google' }), /from Google: 1 person\n- Dee Wu/);
  assert.match(await P({ jobs: true, q: 'agents' }), /: 1 person\n- Dee Wu/);
  assert.match(readFileSync(new URL('../../relink-relay/pool/pubctx_attendees.py', import.meta.url), 'utf8'), /1 if "job-hunters" in/);
});
