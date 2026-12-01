import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInvitees, parseCsv, parseEmailSources, pickInviteEmail, upsertBatches, INVITEE_COLS } from '../../relink-relay/pool/invitee_build.mjs';
import { contactKey } from '../../relink-relay/live/context/share.js';

// fictional people only
const authors = [
  { author_id: '11', name: 'Ada Example', institution: 'Lab A', emails: 'ada@a.example ada.x@b.example', email_sources: 'ada@a.example<arxiv-pdf,homepage> ada.x@b.example<homepage>' },
  { author_id: '12', name: 'Ada Example', institution: 'Lab A', emails: 'ada@a.example', email_sources: 'ada@a.example<or-pdf>' },
  { author_id: '21', name: 'Bo Sample', institution: 'Lab B', emails: 'team@lab.example', email_sources: 'team@lab.example<arxiv-pdf>' },
  { author_id: '22', name: 'Cy Other', institution: 'Lab B', emails: 'team@lab.example cy@lab.example', email_sources: 'team@lab.example<arxiv-pdf> cy@lab.example<latex>' },
  { author_id: '31', name: 'No Mail', institution: 'Lab C', emails: '', email_sources: '' },
];
const jobseekers = [
  { id: 'aaaaaaaaaaaa', name: 'Ada Example', email: 'ADA@a.example', author_id: '', cv_id: 'cv1', venue: 'Paris', student: 'Yes' },
  { id: 'bbbbbbbbbbbb', name: 'Di Portal', email: 'di@portal.example', author_id: '', cv_id: 'cv2' },
  { id: 'cccccccccccc', name: 'No Mail', email: 'nm@c.example', author_id: '31' },
  { id: 'dddddddddddd', name: 'Shared', email: 'team@lab.example', author_id: '' },
];
const phones = [{ jobseeker_id: 'bbbbbbbbbbbb', e164: '+33 6 12 34 56 78' }, { jobseeker_id: 'zzzzzzzzzzzz', e164: '+1 555 000 0000' }];
const attendees = [{ id: 'att:bbbbbbbbbbbb', name: 'Di Portal', email: 'di@portal.example' }, { id: 'att:eeeeeeeeeeee', name: 'Ed List', email: 'ed@list.example', venues: 'Sydney' }];

test('addresses with their sources, one entry each', () => {
  assert.deepEqual(parseEmailSources('a@x.org b@y.org', 'A@x.org<arxiv-pdf,homepage> b@y.org<latex>'), [
    { value: 'a@x.org', sources: ['arxiv-pdf', 'homepage'] }, { value: 'b@y.org', sources: ['latex'] }]);
  assert.deepEqual(parseEmailSources('c@z.org', ''), [{ value: 'c@z.org', sources: [] }]);
  assert.deepEqual(parseEmailSources('not-an-address', 'x<y>'), []);
});

test('the invitation goes to the address they gave the portal, else the best-sourced one', () => {
  assert.equal(pickInviteEmail([{ value: 'h@x', sources: ['homepage'] }, { value: 'p@x', sources: ['portal'] }]), 'p@x');
  assert.equal(pickInviteEmail([{ value: 'h@x', sources: ['homepage'] }, { value: 'o@x', sources: ['openreview_pdf'] }]), 'o@x');
});

test('one invitee per person; a shared address is given to nobody', () => {
  const { invitees, candidates, report } = buildInvitees({ authors, jobseekers, phones, attendees, now: 'T' });
  const byId = Object.fromEntries(invitees.map((x) => [x.invitee_id, x]));
  // two author records of the same name on one address are one person, under the smaller id
  assert.ok(byId.p11);
  assert.equal(byId.p12, undefined);
  assert.deepEqual(JSON.parse(byId.p11.author_ids), ['11', '12']);
  // the portal entry with the same address joins them, and its address becomes the invitation's
  assert.equal(byId.p11.jobseeker_id, 'aaaaaaaaaaaa');
  assert.equal(byId.p11.invite_email, 'ada@a.example');
  assert.equal(byId.p11.venue, 'Paris');
  // an address two different people list: neither gets it, nor does the portal entry that gives it
  assert.ok(!candidates.some((c) => c.value === 'team@lab.example'));
  assert.equal(byId.p21, undefined, 'left with no address of its own');
  assert.equal(byId.p22.invite_email, 'cy@lab.example');
  assert.equal(byId.adddddddddddd, undefined);
  // an author with no address of their own gets the one they gave the portal
  assert.equal(byId.p31.invite_email, 'nm@c.example');
  // portal-only people keep the portal id; the old list adds only who the portal list lacks
  assert.ok(byId.abbbbbbbbbbbb);
  assert.ok(byId.aeeeeeeeeeeee);
  assert.equal(report.attendees_extra, 1);
  // a CV phone stays with its portal entry; one for nobody here is dropped
  const ph = candidates.filter((c) => c.kind === 'phone');
  assert.deepEqual(ph.map((c) => [c.invitee_id, c.value]), [['abbbbbbbbbbbb', '+33612345678']]);
  // keys are the relay's own, so a seeded contact and one found in their material are the same item
  for (const c of candidates) assert.equal(c.key, contactKey(c.kind, c.value));
  assert.equal(candidates.filter((c) => c.is_invite_target).every((c) => byId[c.invitee_id].invite_email === c.value), true);
  assert.ok(report.conflict_count >= 2);
  assert.equal(JSON.stringify(report).includes('@'), false, 'the report carries no address');
});

test('upserts keep an invitee\'s later state and stay under the statement size', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ invitee_id: `p${i}`, author_ids: '[]', name: `N'${i}`, status: 'prepared', prepared_at: 'T', updated_at: 'T' }));
  const sqls = upsertBatches('invitee', rows, INVITEE_COLS, ['invitee_id'], ['status', 'prepared_at'], 2000);
  assert.ok(sqls.length > 1);
  for (const s of sqls) {
    assert.ok(s.length <= 2000 || s.split('), (').length === 1);
    assert.match(s, /ON CONFLICT \(invitee_id\) DO UPDATE SET /);
    assert.doesNotMatch(s, /status = excluded\.status|prepared_at = excluded\.prepared_at/);
  }
  assert.match(sqls[0], /'N''0'/);
});

test('the contacts CSV is read with quoted fields', () => {
  const rows = parseCsv('﻿author_id,name,emails\n1,"Doe, Jane","a@x.org b@y.org"\r\n2,"Say ""Hi""",\n');
  assert.deepEqual(rows, [{ author_id: '1', name: 'Doe, Jane', emails: 'a@x.org b@y.org' }, { author_id: '2', name: 'Say "Hi"', emails: '' }]);
});

test('public tables copy whole through a staging table, and never a contact column', async () => {
  const { copyPlan } = await import('../../relink-relay/pool/pubctx_from_search.mjs');
  const plan = copyPlan('side_event', 'CREATE TABLE side_event (slug TEXT PRIMARY KEY, name TEXT)', [{ slug: 'a', name: "It's on" }, { slug: 'b', name: null }]);
  assert.deepEqual(plan, [
    'DROP TABLE IF EXISTS side_event__new',
    'CREATE TABLE side_event__new (slug TEXT PRIMARY KEY, name TEXT)',
    "INSERT INTO side_event__new (slug, name) VALUES ('a', 'It''s on'), ('b', NULL)",
    'DROP TABLE IF EXISTS side_event; ALTER TABLE side_event__new RENAME TO side_event',
  ]);
  assert.throws(() => copyPlan('jobseeker', 'CREATE TABLE jobseeker (id TEXT)', []), /not a table/);
  assert.throws(() => copyPlan('social', 'CREATE TABLE social (person_id TEXT, email TEXT)', []), /contact columns/);
  assert.throws(() => copyPlan('social', 'CREATE TABLE other (x)', []), /unexpected schema/);
  // a portal entry or CV link stays out of the library; only the links to an author go in
  const links = copyPlan('event_person_link', 'CREATE TABLE event_person_link (slug TEXT, author_id TEXT, cv_id TEXT, jobseeker_id TEXT, matched_by TEXT)',
    [{ slug: 's', author_id: '7', cv_id: 'c', jobseeker_id: 'j', matched_by: 'x' }, { slug: 's', author_id: '', cv_id: 'c', jobseeker_id: 'j', matched_by: 'x' }]);
  assert.equal(links[1], 'CREATE TABLE event_person_link__new (slug TEXT, author_id TEXT, matched_by TEXT)');
  assert.equal(links[2], "INSERT INTO event_person_link__new (slug, author_id, matched_by) VALUES ('s', '7', 'x')");
});

test('a mailing marks its people invited, found through merged ids, never moving anyone back', async () => {
  const { invitedStatements } = await import('../../relink-relay/pool/invitee_build.mjs');
  const { ids, statements } = invitedStatements(['12', 'p11', 'att:bbbbbbbbbbbb', 'abbbbbbbbbbbb', 'h-someone', "1' OR '1"], 'T9');
  assert.deepEqual(ids, ['p12', 'p11', 'abbbbbbbbbbbb']);
  assert.equal(statements.length, 1);
  assert.match(statements[0], /^UPDATE invitee SET status = 'invited', invited_at = COALESCE\(invited_at, 'T9'\)/);
  assert.match(statements[0], /WHERE status = 'prepared' AND \(/);
  assert.match(statements[0], /author_ids LIKE '%"12"%'/);
  assert.match(statements[0], /jobseeker_id = 'bbbbbbbbbbbb'/);
  assert.equal(invitedStatements(Array.from({ length: 450 }, (_, i) => String(i + 1))).statements.length, 3);
});

test('the public attendee table: no e-mail, where each row came from, organisations linked as the library links them', async () => {
  const { attendeeRows, swapPlan, COLUMNS } = await import('../../relink-relay/pool/pubctx_attendee_public.mjs');
  const rows = attendeeRows({
    jobseekers: [
      { id: 'aaaaaaaaaaaa', name: 'Ann Lee', institution: 'Google DeepMind', country: 'GB', venue: 'Atlanta, Sydney', student: 'No', presenting: 'A poster', email: 'ann@x.example' },
      { id: 'bbbbbbbbbbbb', name: 'Bo Wu', institution: 'Stanford University', venue: 'Virtual', student: 'Yes' },
      { id: 'not-an-id', name: 'X' },
    ],
    extras: [{ id: 'att:aaaaaaaaaaaa', name: 'Ann Lee' }, { id: 'att:cccccccccccc', name: 'Cy Old', venues: 'Paris', job_seeking: 0, email: 'cy@x.example' }],
    aliases: [{ raw: 'Google DeepMind', ror_id: 'ror-g' }], orgs: [{ ror_id: 'ror-s', name: 'Stanford University' }],
  });
  assert.deepEqual(rows.map((r) => [r.id, r.src, r.job_seeking, r.ror_id, r.venues]), [
    ['att:aaaaaaaaaaaa', 'job-portal', 1, 'ror-g', 'Sydney,Atlanta'],
    ['att:bbbbbbbbbbbb', 'job-portal', 1, 'ror-s', null],
    ['att:cccccccccccc', 'attendee-list', 0, null, 'Paris'],
  ]);
  assert.equal(JSON.stringify(rows).includes('@'), false, 'no address anywhere');
  assert.equal(COLUMNS.some((c) => /mail|phone|cv/i.test(c)), false);
  const plan = swapPlan(rows);
  assert.match(plan[1], /^CREATE TABLE attendee__new \(/);
  assert.doesNotMatch(plan.join('\n'), /email/i);
  assert.equal(plan.at(-1), 'DROP TABLE IF EXISTS attendee; ALTER TABLE attendee__new RENAME TO attendee');
});

test('a person\'s decisions: two author records made one, several portal entries kept as one person, a record left out', async () => {
  const { buildInvitees, pruneStatements } = await import('../../relink-relay/pool/invitee_build.mjs');
  const authors = [
    { author_id: '20', name: 'Mo Ni', emails: 'mo@a.example', email_sources: 'mo@a.example<arxiv-pdf>' },
    { author_id: '21', name: 'Mo Ni', emails: 'mo2@b.example', email_sources: 'mo2@b.example<homepage>' },
    { author_id: '30', name: 'Yi Wa', emails: 'yi@c.example', email_sources: 'yi@c.example<or-pdf>' },
    { author_id: '40', name: 'Ex Cl', emails: 'ex@d.example', email_sources: 'ex@d.example<latex>' },
  ];
  const jobseekers = [
    { id: '111111111111', name: 'Mo Ni', email: 'mo@a.example', author_id: '21', cv_id: 'cvm' },
    { id: '222222222222', name: 'Yi Wa', email: 'yi.p1@c.example', author_id: '', venue: 'Sydney', cv_id: 'cv1' },
    { id: '333333333333', name: 'Yi Wa', email: 'yi.p2@c.example', author_id: '30', cv_id: 'cv2' },
  ];
  jobseekers[1].email = 'yi@c.example';   // the first entry joins by address, the second by author id
  const phones = [{ jobseeker_id: '222222222222', e164: '+61400000000' }];
  // without the decisions: the conflicts the report listed
  const before = buildInvitees({ authors, jobseekers, now: 'T' });
  assert.deepEqual(before.report.conflicts.map((c) => c.reason).sort(), ['address on another invitee', 'two portal entries for one invitee']);
  const { invitees, candidates, report } = buildInvitees({ authors, jobseekers, phones, now: 'T',
    overrides: { same_person: [['20', '21']], multi_portal: { 30: '333333333333' }, exclude_authors: ['40'] } });
  const by = Object.fromEntries(invitees.map((r) => [r.invitee_id, r]));
  assert.deepEqual(Object.keys(by).sort(), ['p20', 'p30']);
  assert.deepEqual(JSON.parse(by.p20.author_ids), ['20', '21']);
  assert.equal(by.p20.jobseeker_id, '111111111111');
  assert.equal(by.p30.jobseeker_id, '333333333333', 'the main entry');
  assert.equal(by.p30.venue, 'Sydney', 'filled from the other entry');
  assert.equal(by.p30.merge_note, 'merged by hand (overrides.json)');
  assert.deepEqual(candidates.filter((c) => c.invitee_id === 'p30').map((c) => [c.kind, c.value, c.source]).sort(), [
    ['email', 'yi.p2@c.example', 'portal'], ['email', 'yi@c.example', 'openreview_pdf'], ['email', 'yi@c.example', 'portal'], ['phone', '+61400000000', 'cv']]);
  assert.deepEqual([report.conflicts.length, report.excluded_by_hand], [0, 1]);
  // what the earlier build left in the database goes, for people still "prepared" only
  const live = [{ invitee_id: 'p20', status: 'prepared' }, { invitee_id: 'p21', status: 'prepared' }, { invitee_id: 'p40', status: 'opened' }, { invitee_id: 'hsomeone', status: 'prepared' }];
  const liveC = [{ invitee_id: 'p21', kind: 'email', value: 'mo2@b.example', source: 'homepage' }, { invitee_id: 'p40', kind: 'email', value: 'ex@d.example', source: 'latex' },
    { invitee_id: 'hsomeone', kind: 'email', value: 'me@own.example', source: 'invite' }];
  const p = pruneStatements(live, liveC, invitees, candidates);
  assert.deepEqual([p.invitees, p.candidates], [1, 1], 'an own-address invitee (h<handle>, written by own) is never pruned');
  assert.match(p.statements[0], /^DELETE FROM contact_candidate WHERE \(invitee_id, kind, value, source\) IN \(VALUES \('p21', 'email', 'mo2@b\.example', 'homepage'\)\)$/);
  assert.equal(p.statements[1], "DELETE FROM invitee WHERE status = 'prepared' AND invitee_id IN ('p21')");
});
