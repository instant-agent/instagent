// 11-23, the user: "当那个用户想认识谁的时候，如果他的关系里面有那个人的…合作者…mutual…agent 应该要能够回复他，就是他可以考虑
// 让这个人转介绍，这个是个很重要的"
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { referrals, referralLine, graphPidOf, graphHandlesOf, graphPidSet, programme } from '../../relink-relay/live/public-context.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

const d = new DatabaseSync(':memory:');
d.exec(`CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT); CREATE TABLE edge (src TEXT, rel TEXT, dst TEXT, w INTEGER, src_kind TEXT);
CREATE TABLE person_draft (person_id TEXT PRIMARY KEY, facets TEXT, built_at TEXT, src TEXT);
INSERT INTO person VALUES ('1','Me Asker'),('2','Tara Target'),('3','Carl Common'),('4','Mona Mutual'),('5','Nick Namesake'),('6','Otto Other');
INSERT INTO person_draft VALUES ('1','{}','','agents/me.json'),('2','{}','','agents/tara.json'),('4','{}','','agents/mona.json'),('6','{}','','agents/otto.json');
INSERT INTO edge VALUES ('1','coauthor','3',2,'p'),('3','coauthor','1',2,'p'),('2','coauthor','3',1,'p'),('3','coauthor','2',1,'p'),
 ('2','coauthor','4',3,'p'),('4','coauthor','2',3,'p'),('1','coauthor','6',1,'p'),('6','coauthor','1',1,'p');`);
const D = { prepare(sql) { let b = []; const o = { bind(...a) { b = a; return o; }, async all() { return { results: d.prepare(sql).all(...b) }; }, async first() { return d.prepare(sql).get(...b) || null; } }; return o; } };
const env = { PC_NEURIPS: D };

test('a shared co-author, their co-author I am connected with, my co-author they are connected with', async () => {
  const open = new Set(['me|mona', 'otto|tara']);
  const r = await referrals(env, 'neurips-2026', 'me', 'tara', async (a, b) => open.has(`${a}|${b}`));
  assert.equal(r.direct, null);
  const by = Object.fromEntries(r.via.map((v) => [v.via, `${v.mine}/${v.theirs}/${v.via_handle}`]));
  assert.equal(by['Carl Common'], 'coauthor/coauthor/null');           // not in the network: still named
  assert.equal(by['Mona Mutual'], 'mutual/coauthor/mona');
  assert.equal(by['Otto Other'], 'coauthor/mutual/otto');
  assert.match(referralLine(r, 'Tara Target'), /^NOT ON THEIR SCREEN YET, say it[^:]*: another way in: .*could ask one of them for an introduction \(this year's papers only; never "long-time collaborators"\)/);
});

test('co-authors already: no introduction; nobody tied: nothing; a member without a built graph tie: nothing', async () => {
  d.exec(`INSERT INTO edge VALUES ('1','coauthor','2',2,'p'),('2','coauthor','1',2,'p');`);
  const r = await referrals(env, 'neurips-2026', 'me', 'tara', async () => false);
  assert.equal(r.direct, 2);
  assert.match(referralLine(r, 'Tara'), /^NOT ON THEIR SCREEN YET, say it[^:]*: the asker already co-wrote 2 NeurIPS 2026 papers with Tara, so the two[^.]*need no introduction/);
  assert.deepEqual(await referrals(env, 'neurips-2026', 'me', 'nobot', async () => false), { direct: null, via: [] });
  assert.equal(referralLine({ direct: null, via: [] }, 'X'), '');
});

test('the knock result and an ask about someone carry it', () => {
  assert.match(src, /if \(tool === "knock" && C\.me && res && /);
  assert.match(src, /return \{ \.\.\.res, referral: rf, info: \[res\.info, referralLine\(rf,/);
  assert.match(src, /return \{ handoff: \{ action: "agent", handle: p\.handle, \.\.\.referral \? \{ referral \} : \{\},/);
  assert.match(src, /const r = await referrals\(this\.env, node \|\| NODE_DEFAULT, me, to, open\);/);
});

test('between takes @handles: a member by the id their bot was built from', async () => {
  const { programme } = await import('../../relink-relay/live/public-context.js');
  d.exec(`CREATE TABLE IF NOT EXISTS person_graph (person_id TEXT, n_coauthors INTEGER, community INTEGER, community_size INTEGER, centrality REAL);
  ALTER TABLE person ADD COLUMN institution TEXT; ALTER TABLE person ADD COLUMN ror_id TEXT; ALTER TABLE person ADD COLUMN venues TEXT; ALTER TABLE person ADD COLUMN n_papers INTEGER;
  CREATE TABLE IF NOT EXISTS authorship (paper_id INTEGER, person_id TEXT, pos INTEGER, institution TEXT); CREATE TABLE IF NOT EXISTS paper (id INTEGER, topic TEXT, topic_area TEXT);
  CREATE TABLE IF NOT EXISTS session (id TEXT, title TEXT);`);
  const r = await programme(env, 'neurips-2026', { between: ['@me', '@tara'] });
  assert.match(r.info, /BETWEEN .*Me Asker.*Tara Target/);
  const p = await programme(env, 'neurips-2026', { between: ['@simmira', '@tara'] });
  assert.match(p.info, /^failed: @simmira has no place in the programme graph/);
  assert.doesNotMatch(src + readFileSync(new URL('../../relink-relay/live/public-context.js', import.meta.url), 'utf8'), /testgraph/);
  assert.match(src, /between\?: \[full name or @handle, full name or @handle\]/);
});

// 11-25 (testing's graph run): the bots built later from the programme's authors have no person_draft row, so nothing
// tied them to the graph. The relay keeps the author id with the bot and reads its own record first.
test('a bot placed by the relay itself: its id is read before the library, both ways, and can be forgotten', async () => {
  let reads = 0;
  const kv = new Map(), RL = { get: async (k) => { reads++; return kv.get(k) ?? null; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } };
  const e = { PC_NEURIPS: D, RL };
  d.exec(`INSERT INTO person (id, name) VALUES ('7','Cv Asker'),('8','Vera Via'),('9','Tess Target');
  INSERT INTO edge VALUES ('7','coauthor','8',1,'p'),('8','coauthor','7',1,'p'),('9','coauthor','8',2,'p'),('8','coauthor','9',2,'p');`);
  assert.equal(await graphPidOf(e, D, 'cvasker-a7'), null);
  assert.deepEqual(await referrals(e, 'neurips-2026', 'cvasker-a7', 'tess-a9', async () => false), { direct: null, via: [] });
  // a relay that holds no place reads its marker once and none of the per-bot keys (production today)
  await referrals(e, 'neurips-2026', 'me', 'tara', async () => false);
  assert.equal(reads, 1);
  assert.deepEqual(await graphPidSet(e, 'CvAsker-a7', 7), { ok: true, handle: 'cvasker-a7', person_id: '7' });
  await graphPidSet(e, 'tess-a9', '9'); await graphPidSet(e, 'vera-a8', '8');
  assert.equal((await graphPidSet(e, 'vera-a8', '8')).same, true);
  assert.equal(kv.get('gpid:any'), '1');
  assert.equal(await graphPidOf(e, D, '@cvasker-a7'), '7');
  assert.equal(await graphPidOf(e, D, 'me'), '1', 'the library row still places the first bots');
  assert.deepEqual([...await graphHandlesOf(e, D, ['8', '4'])].sort(), [['4', 'mona'], ['8', 'vera-a8']]);
  const r = await referrals(e, 'neurips-2026', 'cvasker-a7', 'tess-a9', async () => false);
  assert.deepEqual(r.via, [{ via: 'Vera Via', via_handle: 'vera-a8', mine: 'coauthor', theirs: 'coauthor', w: 1 }]);
  // not an id, not a handle: refused, nothing written
  assert.equal((await graphPidSet(e, 'x', 'Ola Ahmad')).error, 'bad_person_id');
  assert.equal((await graphPidSet(e, 'a b', '3')).error, 'bad_handle');
  // moved to another id: the old id no longer points at this bot; forgotten: both keys gone
  await graphPidSet(e, 'vera-a8', '5');
  assert.equal(kv.get('gpidh:8'), undefined);
  assert.deepEqual(await graphPidSet(e, 'vera-a8', null), { ok: true, handle: 'vera-a8', person_id: null });
  assert.equal(kv.has('gpid:vera-a8') || kv.has('gpidh:5'), false);
  assert.ok(readFileSync(new URL('../../relink-relay/live/public-context.js', import.meta.url), 'utf8').includes('const pid = await graphPidOf(env, db, at || bare);'));
});

// 11-25, the graph run: a handle without its @ is a handle; a member with no place in the graph is not "not in the programme"
test('between: handles with or without @ are placed by id; a bot with no place is said as that', async () => {
  const e = { PC_NEURIPS: D };
  const at = await programme(e, 'neurips-2026', { between: ['@otto', '@tara'] });
  const bare = await programme(e, 'neurips-2026', { between: ['otto', 'tara'] }, Date.now() + 1);
  assert.match(at.info, /^BETWEEN \(official programme graph\): Otto Other and Tara Target/);
  assert.equal(bare.info, at.info);
  const none = await programme(e, 'neurips-2026', { between: ['@me', '@ghost-a999'] });
  assert.match(none.info, /^failed: @ghost-a999 has no place in the programme graph[\s\S]*never that they are not in the programme/);
  assert.equal(none.found, 0);
});

// 11-25, testing's stand-in pass (referral 4 of 12, 5 of 12): every request to meet answered a bare "Sent to X". The
// knock's own line is shown to them, and the referral rides in the result for the model; the first step ended the turn
// as soon as everything had been shown, so what was only for the model was never read.
test('a result that still holds something for the model does not end the turn at the first step', () => {
  assert.ok(src.includes('.every((x) => x.shown_to_them && !x.result) && !String(o.say || "").trim() && calls.every('));
  assert.ok(!src.includes('(results.every((x) => x.shown_to_them) && !String(o.say'));
  assert.match(src, /results\.push\(\{ tool: c\.tool, \.\.\.r\.show \? \{ shown_to_them: r\.show \} : \{\}, \.\.\.r\.info \? \{ result: r\.info \} : \{\} \}\);/);
  // and a stand-in's recorded request carries the referral
  assert.ok(src.includes('if (rf && this._standin) { const fx = [...this._fx || []].reverse().find((x) => x.tool === "knock" && x.to === to); if (fx) { fx.referral = rf;'));
});
