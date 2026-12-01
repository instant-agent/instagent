import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { matchesGlob } from 'node:path';
import { programme, fuse } from '../../relink-relay/live/public-context.js';

// 11-18 (www.neu.rip): the harness tool programme reads the NeurIPS public context library (D1) read-only
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT, when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE source (id TEXT PRIMARY KEY, kind TEXT, url TEXT);
INSERT INTO source VALUES ('sched','official','https://neurips.cc/virtual/2026/loc/{sydney,atlanta,paris}/calendar');
CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT, abstract TEXT, link TEXT, url TEXT, src TEXT);
CREATE TABLE paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT, session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT, openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT);
CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT, n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT);
INSERT INTO session VALUES ('sydney:1','Sydney','Workshop','World Models in Physical AI','2026-12-10T21:00:00Z','2026-12-11T06:00:00Z','','MR C4.1','Jenny Schmalfuss ⋅ German Ros','We propose world models.','[]','[]','https://neurips.cc/virtual/2026/workshop/1','sched');
INSERT INTO session VALUES ('paris:2','Paris','Tutorial','Economics of Generative AI','2026-12-11T14:00:00Z','2026-12-11T17:00:00Z','','Grand Amphithéâtre','Ana B','','[]','[]','https://neurips.cc/virtual/2026/2','sched');
INSERT INTO session (id, venue, kind, title, start_utc, end_utc) VALUES
  ('sydney:check-in','Sydney','','Registration Desk','2026-12-05T03:00:00Z','2026-12-05T07:00:00Z'),
  ('atlanta:check-in','Atlanta','','Registration Desk','2026-12-08T20:00:00Z','2026-12-08T23:00:00Z'),
  ('paris:check-in','Paris','','Registration Desk','2026-12-08T13:00:00Z','2026-12-08T19:00:00Z');
INSERT INTO session_item VALUES ('sydney:1',0,'9:00 AM','2026-12-10T22:00:00Z','JEPA-TTT planning','Poster','Zheyuan Zhang','','https://openreview.net/x','','sched');
INSERT INTO paper VALUES ('p1','Probabilistic Recursive Reasoning','Accept','Poster','Sydney','Sydney Poster Session 3','Hall 1-4','#S4106','2026-12-08T23:00:00Z','','','','https://neurips.cc/virtual/2026/poster/1','','','','np26');
INSERT INTO person VALUES ('a1','Yoshua Bengio','','','','1','','np26');
INSERT INTO authorship VALUES ('p1','a1',0,1,'');`);
const D1 = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: db.prepare(sql).all(...b) }; }, async first() { return db.prepare(sql).get(...b) || null; } }; return o; } };
const env = { PC_NEURIPS: D1 };

test('a search gives sessions on the venue clock, what runs inside them and papers by author', async () => {
  const w = (await programme(env, 'neurips-2026', { q: 'world models' })).info;
  assert.match(w, /\[sydney:1\] Workshop · World Models in Physical AI · Fri 2026-12-11 08:00–17:00 Sydney time \(AEDT\)/);
  const b = (await programme(env, 'neurips-2026', { q: 'Yoshua Bengio' })).info;
  assert.match(b, /Probabilistic Recursive Reasoning · Poster · Sydney · Wed 2026-12-09 10:00 Sydney time \(AEDT\).*poster #S4106 · Yoshua Bengio/);
});

test('one session in full, now, and a node without a library', async () => {
  const one = (await programme(env, 'neurips-2026', { id: 'sydney:1' })).info;
  assert.match(one, /About: We propose world models\./);
  assert.match(one, /09:00 \(Poster\) JEPA-TTT planning — Zheyuan Zhang/);
  const now = (await programme(env, 'neurips-2026', { at: 'now' }, Date.parse('2026-12-11T15:00:00Z'))).info;
  assert.match(now, /Economics of Generative AI · Fri 2026-12-11 15:00–18:00 Paris time \(CET\)/);
  assert.doesNotMatch(now, /World Models/);
  assert.match((await programme(env, 'neurips-2026', { at: 'next' }, Date.parse('2026-11-18T00:00:00Z'))).info, /has not started yet/);
  assert.match((await programme({}, 'aie-shanghai-2026', { q: 'x' })).info, /no public programme library/);
});

test('the official conference range is independent of the registration desk schedule', async () => {
  const beforeSydney = Date.parse('2026-12-05T04:00:00Z');
  const duringSydney = Date.parse('2026-12-05T14:00:00Z');
  const { info } = await programme({ ...env, INTERCONTEXT_NETWORK: 'off' }, null, { at: 'now' }, beforeSydney);
  assert.match(info, /Official conference dates \(local calendar dates, inclusive; https:\/\/neurips\.cc\/Conferences\/2026\/Dates\): Sydney 2026-12-06 to 2026-12-12; Atlanta 2026-12-09 to 2026-12-13; Paris 2026-12-09 to 2026-12-13\./);
  assert.match(info, /The conference has not started yet\./);
  assert.match(info, /\[sydney:check-in\].*Registration Desk · Sat 2026-12-05 14:00–18:00 Sydney time/);
  const sydney = await programme({ ...env, INTERCONTEXT_NETWORK: 'off' }, null, { at: 'today', venue: 'Sydney' }, duringSydney);
  assert.doesNotMatch(sydney.info, /has not started yet/);
  const atlanta = await programme({ ...env, INTERCONTEXT_NETWORK: 'off' }, null, { at: 'today', venue: 'Atlanta' }, duringSydney);
  assert.match(atlanta.info, /The conference has not started yet in Atlanta\./);
  const workshops = await programme({ ...env, INTERCONTEXT_NETWORK: 'off' }, null, { at: 'today', kind: 'Workshop' }, beforeSydney);
  assert.equal(workshops.found, 0);
});

test('standalone accepts dates for the requested venue without exposing person lookup', async () => {
  const local = { ...env, INTERCONTEXT_NETWORK: 'off' };
  const result = await programme(local, null, { dates: true, venue: 'Paris' });
  assert.match(result.info, /Paris 2026-12-09 to 2026-12-13/);
  assert.doesNotMatch(result.info, /Sydney|Atlanta|Registration Desk/);
  assert.deepEqual(result.items, []);
  assert.equal(result.found, 1);
  assert.match((await programme(local, null, { dates: true, person: 'Fixture Author' })).info, /Only public sessions and papers/);
  assert.match((await programme({ INTERCONTEXT_NETWORK: 'off' }, null, { dates: true })).info, /No local public programme/);
});

test('standalone leaves the official dates out of generic and empty catalogues', async () => {
  const localDb = new DatabaseSync(':memory:');
  localDb.exec(readFileSync(new URL('../../scripts/standalone/program.sql', import.meta.url), 'utf8'));
  const PC_NEURIPS = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() { return localDb.prepare(sql).get(...args) || null; },
            async all() { return { results: localDb.prepare(sql).all(...args) }; },
          };
        },
      };
    },
  };
  try {
    const env = { INTERCONTEXT_NETWORK: 'off', PC_NEURIPS };
    assert.match((await programme(env, null, { dates: true })).info, /dates are not available/);
    localDb.exec(`INSERT INTO source (id, kind, url) VALUES ('sched','official','https://example.test/catalogue');
      INSERT INTO session (id, title, venue, kind, start_utc, end_utc, src)
      VALUES ('fixture:1','Fixture talk','Sydney','Workshop','2026-12-05T03:00:00Z','2026-12-05T07:00:00Z','sched');`);
    const out = await programme(env, null, { at: 'now' }, Date.parse('2026-12-05T04:00:00Z'));
    assert.match(out.info, /locally configured catalogue/);
    assert.match(out.info, /Fixture talk/);
    assert.doesNotMatch(out.info, /Official conference dates|has not started yet|neurips\.cc/);
    assert.match((await programme(env, null, { dates: true })).info, /dates are not available/);
  } finally {
    localDb.close();
  }
});

test('the harness offers programme only where the node has a library, and the page origin is taken', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /\|transcript\|programme\)\$\//);
  assert.match(src, /case "programme": return programme\(env, C\.S\?\.node, a, await this\.vnow\(\)\);/);
  assert.match(src, /HX_SYS\(S\.net, archive \? `@\$\{archive\.handle\}` : "", !!pcOf\(this\.env, S\.node\), /);
  assert.match(src, /!calls\.some\(\(c\) => c\.tool === "programme"\)/);
  assert.match(readFileSync(new URL('../../relink-relay/live/identity-web.js', import.meta.url), 'utf8'), /"https:\/\/www\.neu\.rip"/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) {
    const t = readFileSync(new URL('../../relink-relay/live/' + f, import.meta.url), 'utf8');
    const globs = JSON.parse(t.match(/^globs = (\[[^\]]*\])/m)[1]);
    for (const name of ['public-context.js', 'preset-agents.js', 'luma-neurips.js', 'venue-neurips.js']) {
      assert.ok(globs.some((glob) => matchesGlob(name, glob)), `${f} must include ${name}`);
    }
    assert.match(t, /binding = "PC_NEURIPS"\ndatabase_name = "instagent-neurips-public-context"/);
  }
});

// 11-18: papers carry the programme's topic, an abstract (arXiv / OpenAlex) and a full-text link; a search goes through
// the FTS5 index over title, abstract, topic and authors, and programme {id: "paper:<n>"} gives one paper in full
test('papers: the full-text index, the topic filter and one paper in full', async () => {
  const d2 = new DatabaseSync(':memory:');
  d2.exec(`CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT, when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT, abstract TEXT, link TEXT, url TEXT, src TEXT);
CREATE TABLE paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT, session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT, openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT,
  topic_area TEXT, topic TEXT, code_url TEXT, abstract TEXT, abstract_src TEXT, abstract_url TEXT, fulltext_url TEXT);
CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT, n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT);
INSERT INTO session VALUES ('sydney:1','Sydney','Workshop','Unrelated','2026-12-10T21:00:00Z','2026-12-11T06:00:00Z','','','','','[]','[]','','sched');
INSERT INTO paper VALUES ('7','SparDA: Sparse Decoupled Attention','Accept (poster)','Poster','Atlanta','Atlanta Poster Session 2','Hall C1','#A323','2026-12-09T21:30Z','','','https://openreview.net/forum?id=ebg','https://neurips.cc/virtual/2026/poster/7','','','','np26+openalex',
  'Deep Learning','Attention Mechanisms','https://github.com/NVlabs/SparDA','We offload the KV cache to CPU memory and prefetch it.','openalex','https://openalex.org/W1','https://openreview.net/pdf?id=ebg');
INSERT INTO paper VALUES ('8','Robots that cache things','Accept (poster)','Poster','Sydney','','Hall 1-4','#S1','2026-12-08T23:00Z','','','','','','','','np26','Applications','Robotics',NULL,NULL,NULL,NULL,NULL);
INSERT INTO person VALUES ('a1','Song Han','MIT','','Atlanta',4,'','np26');
INSERT INTO authorship VALUES ('7','a1',1,1,'MIT');
CREATE VIRTUAL TABLE paper_fts USING fts5(paper_id UNINDEXED, title, abstract, topic, authors, tokenize='porter unicode61 remove_diacritics 2');
INSERT INTO paper_fts SELECT p.id, p.title, coalesce(p.abstract, ''), coalesce(p.topic_area || ' ' || p.topic, ''), coalesce((SELECT group_concat(pe.name, ', ') FROM authorship au JOIN person pe ON pe.id = au.person_id WHERE au.paper_id = p.id), '') FROM paper p;`);
  const D = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: d2.prepare(sql).all(...b) }; }, async first() { return d2.prepare(sql).get(...b) || null; } }; return o; } };
  const e2 = { PC_NEURIPS: D };
  // a word only in the abstract finds the paper; the topic filter keeps only that topic
  const kv = (await programme(e2, 'neurips-2026', { q: 'kv cache offload' })).info;
  assert.match(kv, /\[paper:7\] SparDA: Sparse Decoupled Attention · Poster · Atlanta · Wed 2026-12-09 16:30 Atlanta time \(EST\) · Hall C1 · poster #A323 · topic Deep Learning > Attention Mechanisms · Song Han\n  abstract: We offload/);
  const c = (await programme(e2, 'neurips-2026', { q: 'cache', topic: 'robotics' })).info;
  assert.match(c, /\[paper:8\]/); assert.doesNotMatch(c, /\[paper:7\]/);
  const one = (await programme(e2, 'neurips-2026', { id: 'paper:7' })).info;
  assert.match(one, /Authors: Song Han \(MIT\) \[4 papers here\]/);
  assert.match(one, /Abstract \(via OpenAlex\): We offload/);
  assert.match(one, /full text https:\/\/openreview\.net\/pdf\?id=ebg · code https:\/\/github\.com\/NVlabs\/SparDA/);
  assert.match((await programme(e2, 'neurips-2026', { id: 'paper:99' })).info, /no paper paper:99/);
});

// 11-19: the graph (edge + person_graph) answers who someone is here and how two people are linked; a Vectorize index
// adds papers found by meaning to a search, marked as such
test('graph: person, between, and papers by meaning', async () => {
  const d3 = new DatabaseSync(':memory:');
  d3.exec(`CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT, when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT, abstract TEXT, link TEXT, url TEXT, src TEXT);
CREATE TABLE paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT, session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT, openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT,
  topic_area TEXT, topic TEXT, code_url TEXT, abstract TEXT, abstract_src TEXT, abstract_url TEXT, fulltext_url TEXT);
CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT, n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT);
CREATE TABLE edge (src TEXT, rel TEXT, dst TEXT, w INTEGER, src_kind TEXT);
CREATE TABLE person_graph (person_id TEXT PRIMARY KEY, n_coauthors INTEGER, community INTEGER, community_size INTEGER, centrality REAL);
INSERT INTO session VALUES ('sydney:9','Sydney','Workshop','Continual World Models','2026-12-10T21:00:00Z','2026-12-11T06:00:00Z','','','','','[]','[]','','sched');
INSERT INTO paper VALUES ('1','Planning in latent worlds','','Poster','Sydney','','Hall 1-4','#S1','2026-12-08T23:00Z','','','','','','','','np26','Applications','Robotics',NULL,NULL,NULL,NULL,NULL);
INSERT INTO paper VALUES ('2','Imagined rollouts for control','','Poster','Sydney','','Hall 1-4','#S2','2026-12-08T23:00Z','','','','','','','','np26','Applications','Robotics',NULL,NULL,NULL,NULL,NULL);
INSERT INTO person VALUES ('a','Ann Lee','MIT','r1','Sydney',1,'','np26'),('b','Bo Chen','Massachusetts Institute of Technology','r1','Sydney',2,'','np26'),('c','Cy Park','Oxford','r2','Sydney',1,'','np26');
INSERT INTO authorship VALUES ('1','a',1,2,''),('1','b',2,2,''),('2','b',1,2,''),('2','c',2,2,'');
INSERT INTO edge VALUES ('a','coauthor','b',1,'np26'),('b','coauthor','a',1,'np26'),('b','coauthor','c',1,'np26'),('c','coauthor','b',1,'np26'),('a','organizes','sydney:9',1,'sched'),('c','presents','sydney:9',1,'sched');
INSERT INTO person_graph VALUES ('a',1,0,3,1.2),('b',2,0,3,2.1),('c',1,0,3,0.9);
CREATE VIRTUAL TABLE paper_fts USING fts5(paper_id UNINDEXED, title, abstract, topic, authors);
INSERT INTO paper_fts SELECT id, title, '', topic, '' FROM paper;`);
  const D = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: d3.prepare(sql).all(...b) }; }, async first() { return d3.prepare(sql).get(...b) || null; } }; return o; } };
  const env = { PC_NEURIPS: D };
  const ab = (await programme(env, 'neurips-2026', { between: ['Ann Lee', 'Bo Chen'] })).info;
  assert.match(ab, /They already know each other: co-authors on 1 paper here/);
  assert.match(ab, /Same institution: MIT/);   // the same ROR id under two spellings
  const ac = (await programme(env, 'neurips-2026', { between: ['Ann Lee', 'Cy Park'] })).info;
  assert.match(ac, /Not co-authors; linked through 1 shared co-author: Bo Chen/);
  assert.match(ac, /Same research circle \(3 people\)/);
  assert.match(ac, /Both in: \[sydney:9\] Continual World Models/);
  const p = (await programme(env, 'neurips-2026', { person: 'bo chen' })).info;
  assert.match(p, /PERSON .*Bo Chen .* 2 papers here · 2 co-authors here · circle of 3 people/);
  assert.match(p, /Co-authors here: Ann Lee, Cy Park/);
  assert.match((await programme(env, 'neurips-2026', { person: 'Nobody Here' })).info, /no author or attendee named "Nobody Here"/);
  // by meaning: the words find paper 1, the index adds paper 2 (marked); low scores are dropped
  env.AI = { run: async () => ({ data: [[0.1, 0.2]] }) };
  env.PC_NEURIPS_VEC = { query: async (v, o) => ({ matches: [{ id: '2', score: 0.71 }, { id: '1', score: 0.69 }, { id: '9', score: 0.3 }] }) };
  const m = (await programme(env, 'neurips-2026', { q: 'latent planning' })).info;
  assert.match(m, /\[paper:1\] Planning in latent worlds/);
  assert.match(m, /\[paper:2\] Imagined rollouts for control .*\(found by meaning, not by the words\)/);
  assert.doesNotMatch(m, /\[paper:1\][^\n]*found by meaning/);
});

// 11-23 (the user: "我们 embedding 的这个模型…中英文它都可以的吗"): sessions and the talks inside them are found by meaning
// too (their own Vectorize index, same model as the papers), so a Chinese question reaches an English programme
test('a question in another language finds sessions by meaning, one vector a session, marked as such', async () => {
  const asked = [];
  const SVEC = { async query(v, o) { asked.push(o); return { matches: [{ id: 's:sydney:1', score: 0.62 }, { id: 's:paris:2', score: 0.41 }] }; } };
  const AI = { async run() { return { data: [[0.1, 0.2]] }; } };
  const w = (await programme({ ...env, PC_NEURIPS_SVEC: SVEC, AI }, 'neurips-2026', { q: '世界模型', kind: 'Workshop' })).info;
  assert.match(w, /\[sydney:1\] Workshop · World Models in Physical AI .*\(found by meaning, not by the words\)/);
  assert.doesNotMatch(w, /Economics of Generative AI/);
  assert.equal(asked[0].filter.type, 'session');
  const src = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8');
  assert.match(src, /binding = "PC_NEURIPS_SVEC"\nindex_name = "neurips-2026-sessions"/);
});

test('every question is rewritten to English terms and an English query before the search, as the bio does', async () => {
  const runs = [];
  const AI = { async run(model) { runs.push(model); return model.includes('llama') ? { response: '{"english_query":"long context foundation models","keywords":["long context","上下文"]}' } : { data: [[0.1]] }; } };
  const SVEC = { async query() { return { matches: [] }; } };
  const w = (await programme({ ...env, AI, PC_NEURIPS_SVEC: SVEC }, 'neurips-2026', { q: '上下文有关的workshop' })).info;
  assert.ok(runs.some((m) => /llama-4-scout/.test(m)));
  assert.equal(typeof w, 'string');
  // English too (11-23, the user: "无论用户输入什么语言，改写为英文是可以的吧"): the library is English only
  const plain = [];
  await programme({ ...env, AI: { async run(m) { plain.push(m); return { data: [[0.1]] }; } } }, 'neurips-2026', { q: 'agent memory' });
  assert.ok(plain.some((m) => /llama/.test(m)), 'an English query is rewritten as well');
});

for (const stage of ['rewrite', 'embed']) {
  test('the same programme search recovers after a temporary ' + stage + ' failure', async () => {
    const query = '语义恢复' + stage;
    const calls = { rewrite: 0, embed: 0 };
    const AI = { async run(model) {
      if (model.includes('reranker')) return { response: [{ id: 0, score: 1 }] };
      const step = model.includes('llama') ? 'rewrite' : 'embed';
      calls[step]++;
      if (step === stage && calls[step] === 1) throw new Error('temporary ' + step);
      if (step === 'rewrite') return { response: { english_query: 'semantic recovery ' + stage, keywords: ['unmatchedterm'] } };
      return { data: [[0.2]] };
    } };
    const svc = { ...env, AI, PC_NEURIPS_SVEC: { query: async () => ({ matches: [{ id: 's:sydney:1', score: 0.9 }] }) } };
    const args = { q: query, kind: 'Workshop' };
    const now = 1_800_000_000_000;
    await programme(svc, 'neurips-2026', args, now);
    const recovered = await programme(svc, 'neurips-2026', args, now + 1000);
    assert.equal(calls[stage], 2, stage + ' retried on the next request');
    assert.ok(recovered.items.some((item) => item.id === 'sydney:1'));
    const before = { ...calls };
    await programme(svc, 'neurips-2026', args, now + 2000);
    assert.deepEqual(calls, before, 'successful retrieval remains cached');
  });
}

// 11-23 (the user: "可以按bio做法"): candidates by the words and by meaning are ordered by bge-reranker-base, as bio's
// ragRetrieve, not by hand-set weights; the reranker answers [{id: input index, score}] best first
test('sessions found by words and by meaning: the words, the meaning and the reranker are fused into one order', async () => {
  const SVEC = { async query() { return { matches: [{ id: 's:sydney:1', score: 0.6 }] }; } };
  const seen = [];
  const AI = { async run(model, inp) {
    if (/llama/.test(model)) return { response: '{"english_query":"economics","keywords":["economics"]}' };
    if (/reranker/.test(model)) { seen.push(inp.contexts.map((c) => c.text.split('\n')[0])); return { response: inp.contexts.map((c, i) => ({ id: i, score: /World Models/.test(c.text) ? 0.9 : 0.1 })).sort((x, y) => y.score - x.score) }; }
    return { data: [[0.1]] };
  } };
  const w = (await programme({ ...env, AI, PC_NEURIPS_SVEC: SVEC }, 'neurips-2026', { q: 'economics' })).info;
  assert.ok(seen[0].some((t) => /Economics of Generative AI/.test(t)) && seen[0].some((t) => /World Models/.test(t)), JSON.stringify(seen));
  assert.ok(w.indexOf('World Models in Physical AI') < w.indexOf('Economics of Generative AI'), w);
  // fusion (reciprocal ranks): first in two of three orders beats first in one
  assert.deepEqual([...fuse([['a', 'b'], ['b'], ['b', 'a']])].sort((x, y) => y[1] - x[1]).map(([id]) => id), ['b', 'a']);
  // the reranker fails: both still there, from the words and the meaning
  let reranks = 0;
  const AI2 = { async run(model, input) {
    if (/reranker/.test(model) && ++reranks === 1) throw new Error('down');
    return AI.run(model, input);
  } };
  const svc = { ...env, AI: AI2, PC_NEURIPS_SVEC: SVEC };
  const args = { q: 'economics after ranking recovery' };
  const now = 1_800_000_000_000;
  const w2 = (await programme(svc, 'neurips-2026', args, now)).info;
  assert.match(w2, /Economics of Generative AI/); assert.match(w2, /World Models in Physical AI/);
  assert.equal(reranks, 1);
  const w3 = (await programme(svc, 'neurips-2026', args, now + 1000)).info;
  assert.equal(reranks, 2);
  assert.ok(w3.indexOf('World Models in Physical AI') < w3.indexOf('Economics of Generative AI'));
  await programme(svc, 'neurips-2026', args, now + 2000);
  assert.equal(reranks, 2);
});

// 11-25: what the memory keeps of a session or paper shown is in the venue's clock, not the stored UTC
test('localWhen writes a stored start as the venue\'s own clock', async () => {
  const { localWhen } = await import('../../relink-relay/live/public-context.js');
  assert.equal(localWhen('2026-12-08T23:00:00Z', 'Sydney'), 'Wed 2026-12-09 10:00 Sydney time (AEDT)');
  assert.equal(localWhen('', 'Sydney'), '');
  const idx = (await import('node:fs')).readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(idx.includes('localWhen(i.attrs?.start_utc, i.attrs?.venue)') && !idx.includes('[i.attrs?.venue, i.attrs?.start_utc,'));
});

// 11-25: the node record's venue label ("Atlanta · Sydney · Paris") hid the NeurIPS on-site facts
test('a venue label in the node record does not replace the event\'s on-site facts', async () => {
  const { nodeConf, NODE_PLUGINS } = await import('../../relink-relay/live/node-config.js');
  const facts = NODE_PLUGINS['neurips-2026'].venue;
  assert.equal(typeof facts, 'object');
  assert.equal(nodeConf('neurips-2026', { venue: 'Atlanta · Sydney · Paris' }).venue, facts);
  assert.equal(nodeConf('neurips-2026', { venue: false }).venue, false, 'switched off on purpose');
  assert.deepEqual(Object.keys(nodeConf('neurips-2026', { venue: { 'Sydney extra': 'x' } }).venue).includes('Sydney extra'), true);
  assert.equal(nodeConf('neurips-2026', null).venue, facts);
});
