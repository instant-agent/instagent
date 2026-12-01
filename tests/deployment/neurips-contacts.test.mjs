import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createContacts, inviteeIdOf, maskValue, refOf } from '../../relink-onepager/neurips-contacts/contacts.js';
import { SCHEMA, buildInvitees, upsertBatches, INVITEE_COLS, CANDIDATE_COLS } from '../../relink-relay/pool/invitee_build.mjs';
import { contactKey } from '../../relink-relay/live/context/share.js';

// a D1-shaped wrapper over an in-memory SQLite, with the private tables and fictional people
function d1() {
  const db = new DatabaseSync(':memory:');
  for (const s of SCHEMA) db.exec(s);
  const stmt = (sql, b = []) => ({
    bind: (...x) => stmt(sql, x),
    first: async () => db.prepare(sql).get(...b) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...b) }),
    run: async () => ({ meta: db.prepare(sql).run(...b) }),
  });
  return { db, prepare: (sql) => stmt(sql) };
}
function seeded() {
  const D = d1();
  const { invitees, candidates } = buildInvitees({
    authors: [
      { author_id: '11', name: 'Ada Example', emails: 'ada@a.example', email_sources: 'ada@a.example<arxiv-pdf>' },
      { author_id: '12', name: 'Ada Example', emails: 'ada@a.example ada@home.example', email_sources: 'ada@a.example<or-pdf> ada@home.example<homepage>' },
    ],
    jobseekers: [{ id: 'bbbbbbbbbbbb', name: 'Di Portal', email: 'di@portal.example', cv_id: 'cv2' }],
    phones: [{ jobseeker_id: 'bbbbbbbbbbbb', e164: '+33612345678' }],
    now: 'T0',
  });
  for (const s of [...upsertBatches('invitee', invitees, INVITEE_COLS, ['invitee_id'], ['status']), ...upsertBatches('contact_candidate', candidates, CANDIDATE_COLS, ['invitee_id', 'kind', 'value', 'source'])]) D.db.exec(s);
  let t = 0;
  return { D, c: createContacts(D, { now: () => `T${++t}` }) };
}

test('binding a handle is idempotent and a conflict cannot change either side', async () => {
  const { c, D } = seeded();
  assert.deepEqual(await c.bindHandle('p11', 'ada-fixture'), { ok: true });
  assert.deepEqual(await c.bindHandle('p11', 'ada-fixture'), { ok: true });
  assert.equal(await c.seeded('p11', 'other-fixture'), null);
  assert.equal(await c.bindHandle('abbbbbbbbbbbb', 'ada-fixture'), null);
  const owners = D.db.prepare('SELECT invitee_id FROM invitee WHERE handle = ?').all('ada-fixture');
  assert.deepEqual(owners.map(row => row.invitee_id), ['p11']);
});

test('values leave masked', () => {
  assert.equal(maskValue('email', 'ada@a.example'), 'a•••@a.example');
  assert.equal(maskValue('phone', '+33612345678'), '+33•••78');
  assert.equal(maskValue('phone', '123'), '•••');
});

test('an invitation names one invitee id', () => {
  assert.equal(inviteeIdOf({ kind: 'p', id: '11' }), 'p11');
  assert.equal(inviteeIdOf({ kind: 'a', id: 'att:bbbbbbbbbbbb' }), 'abbbbbbbbbbbb');
  assert.equal(inviteeIdOf({ kind: 'h', handle: 'x' }), '');
  assert.equal(inviteeIdOf({ kind: 'p', id: '1 OR 1' }), '');
});

test('candidates for one person, masked, found through a merged id too', async () => {
  const { c } = seeded();
  const a = await c.candidatesFor('p11'), b = await c.candidatesFor('p12');
  assert.deepEqual(a, b, 'the second author record reaches the merged person');
  assert.equal(a.invitee.status, 'prepared');
  assert.equal(JSON.stringify(a).includes('ada@'), false, 'no full address');
  assert.deepEqual(a.items.map((x) => [x.masked, x.invite]), [['a•••@a.example', true], ['a•••@home.example', false]]);
  assert.equal(await c.candidatesFor('p99'), null);
  assert.equal(await c.candidatesFor("p1' OR '1'='1"), null);
  const di = await c.candidatesFor('abbbbbbbbbbbb');
  assert.deepEqual(di.items.map((x) => x.kind), ['email', 'phone']);
});

test('reveal is logged as an operation, never as a value', async () => {
  const { D, c } = seeded();
  const ref = await refOf(contactKey('email', 'ada@home.example'));
  assert.deepEqual((await c.candidatesFor('p11')).items.map((x) => x.ref).includes(ref), true);
  assert.deepEqual(await c.reveal('p11', ref), { ref, kind: 'email', value: 'ada@home.example' });
  assert.equal(await c.reveal('p11', await refOf(contactKey('email', 'di@portal.example'))), null, 'someone else\'s address is not theirs to reveal');
  const log = D.db.prepare('SELECT invitee_id, op FROM contact_access').all();
  assert.deepEqual(log.map((r) => ({ ...r })), [{ invitee_id: 'p11', op: 'reveal' }]);
});

test('status only goes forward; the seed waits for acceptance and carries their answers', async () => {
  const { D, c } = seeded();
  assert.equal(await c.seedFor('p11'), null, 'nothing before they accept');
  assert.deepEqual(await c.opened('p11'), { changed: true });
  assert.deepEqual(await c.opened('p11'), { changed: false });
  const home = await refOf(contactKey('email', 'ada@home.example')), work = await refOf(contactKey('email', 'ada@a.example'));
  assert.deepEqual(await c.decide('p11', home, false), { ref: home, decision: 'rejected' });
  assert.deepEqual(await c.decide('p11', work, true), { ref: work, decision: 'confirmed' });
  assert.equal(await c.decide('p11', await refOf(contactKey('email', 'x@y.example')), true), null);
  const acc = await c.accept('p12');
  assert.equal(acc.changed, true);
  assert.equal((await c.accept('p11')).changed, false);
  assert.equal(await c.opened('p11').then((x) => x.changed), false, 'never back from accepted');
  const s = await c.seedFor('p11');
  assert.deepEqual(s.items, [{ kind: 'email', value: 'ada@a.example', origin: 'crawl', status: 'confirmed', primary: true }]);
  assert.deepEqual(s.rejected, [{ kind: 'email', value: 'ada@home.example' }]);
  assert.deepEqual(await c.seeded('p11', 'ada-example'), { ok: true });
  assert.equal(await c.seeded('p11', 'Bad Handle'), null);
  const row = D.db.prepare('SELECT status, handle, accepted_at, seeded_at FROM invitee WHERE invitee_id = ?').get('p11');
  assert.equal(row.status, 'accepted');
  assert.equal(row.handle, 'ada-example');
  assert.ok(row.accepted_at && row.seeded_at);
});

test('a mailing\'s invited statement runs on the real tables and leaves later states alone', async () => {
  const { invitedStatements } = await import('../../relink-relay/pool/invitee_build.mjs');
  const { D, c } = seeded();
  await c.accept('abbbbbbbbbbbb');
  for (const s of invitedStatements(['12', 'att:bbbbbbbbbbbb'], 'T9').statements) D.db.exec(s);
  const rows = Object.fromEntries(D.db.prepare('SELECT invitee_id, status, invited_at FROM invitee').all().map((r) => [r.invitee_id, [r.status, r.invited_at]]));
  assert.deepEqual(rows.p11, ['invited', 'T9'], 'found through the merged author id');
  assert.deepEqual(rows.abbbbbbbbbbbb, ['accepted', null], 'already accepted: unchanged');
});

test('someone invited by their own address is found as h<handle>: prepared on their own, or beside the invitee they are', async () => {
  const { ownStatements } = await import('../../relink-relay/pool/invitee_build.mjs');
  assert.equal(inviteeIdOf({ kind: 'h', handle: 'ada-x' }), 'hada-x');
  assert.equal(inviteeIdOf({ kind: 'h', handle: 'Bad Handle' }), '');
  const { D, c } = seeded();
  for (const s of ownStatements({ handle: 'testown', emails: ['Own@Test.example', 'own2@test.example'], name: 'Own Test', now: 'T5' })) D.db.exec(s);
  const own = await c.candidatesFor('htestown');
  assert.equal(own.invitee.id, 'htestown');
  assert.deepEqual(own.items.map((x) => [x.masked, x.invite, x.sources]), [['o•••@test.example', true, ['invite']], ['o•••@test.example', false, ['invite']]]);
  // an author who also has an address of their own: the handle goes beside their invitee, and either id finds them
  for (const s of ownStatements({ handle: 'ada', as: 'p11' })) D.db.exec(s);
  assert.equal((await c.candidatesFor('hada')).invitee.id, 'p11');
  for (const options of [{ handle: 'ada', as: 'abbbbbbbbbbbb' }, { handle: 'different', as: 'p11' }, { handle: 'ada', emails: ['fixture@example.test'] }]) {
    const [binding] = ownStatements(options);
    assert.deepEqual(D.db.prepare(binding).all(), []);
  }
  assert.deepEqual(D.db.prepare("SELECT invitee_id FROM invitee WHERE handle = 'ada'").all().map(row => row.invitee_id), ['p11']);
  assert.throws(() => ownStatements({ handle: 'x y', emails: ['a@b.example'] }), /handle/);
  assert.throws(() => ownStatements({ handle: 'zed' }), /--email/);
  assert.throws(() => ownStatements({ handle: 'zed', as: 'q1' }), /--as/);
});

test('the prune statements run on the real tables', async () => {
  const { pruneStatements } = await import('../../relink-relay/pool/invitee_build.mjs');
  const { D } = seeded();
  const live = D.db.prepare('SELECT invitee_id, status FROM invitee').all().map((r) => ({ ...r }));
  const liveC = D.db.prepare('SELECT invitee_id, kind, value, source FROM contact_candidate').all().map((r) => ({ ...r }));
  const keepInv = live.filter((r) => r.invitee_id === 'p11'), keepC = liveC.filter((c) => c.invitee_id === 'p11' && c.source !== 'homepage');
  for (const s of pruneStatements(live, liveC, keepInv, keepC).statements) D.db.exec(s);
  assert.deepEqual(D.db.prepare('SELECT invitee_id FROM invitee').all().map((r) => r.invitee_id), ['p11']);
  assert.deepEqual(D.db.prepare('SELECT source FROM contact_candidate ORDER BY source').all().map((r) => r.source), keepC.map((c) => c.source).sort());
});
