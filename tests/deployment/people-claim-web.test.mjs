// 11-30: a bot built on the web is claimed by its owner's first message although Join bound that web chat to it first
// (identity-proof.js writes ownerc:<h>), so it is queued for the index once; an active or removed handle is left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureActive, seenActiveForTest, joinsDue } from '../../relink-relay/live/network/people-index.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...args) ?? null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { db.prepare(sql).run(...args); return { success: true }; },
  });
  return { db, prepare: (sql) => stmt(sql) };
}
// D1's shape over node:sqlite; statements keep their SQL so batch can tell reads from writes
function shim() {
  const base = d1();
  const wrap = (sql, args = []) => ({ sql, bind: (...a) => wrap(sql, a),
    first: () => base.prepare(sql).bind(...args).first(), all: () => base.prepare(sql).bind(...args).all(), run: () => base.prepare(sql).bind(...args).run() });
  return { raw: base.db, prepare: (sql) => wrap(sql), async batch(list) {
    const out = [];
    for (const s of list) out.push(/^\s*(SELECT|WITH)/i.test(s.sql) ? await s.all() : (await s.run(), { results: [] }));
    return out;
  } };
}
const vec = () => ({ getByIds: async () => [], upsert: async () => ({}), deleteByIds: async () => ({}) });
const status = (db, h) => db.raw.prepare('SELECT active, why FROM people_status WHERE handle = ?').get(h) ?? null;

test('the web owner\'s message claims the bot once: active and queued for extraction', async () => {
  seenActiveForTest.clear();
  const db = shim(), env = { PEOPLE_DB: db, PEOPLE_VEC: vec() };
  const { PEOPLE_SCHEMA } = await import('../../relink-relay/live/network/people-index.js');
  for (const s of PEOPLE_SCHEMA) db.raw.exec(s);
  await ensureActive(env, 'Webby');
  assert.deepEqual({ ...status(db, 'webby') }, { active: 1, why: 'claimed' });
  assert.deepEqual((await joinsDue(db)).map((r) => r.handle), ['webby']);
  // the next messages read nothing and queue nothing again
  db.raw.exec("DELETE FROM people_pending");
  await ensureActive(env, 'webby');
  assert.equal((await joinsDue(db)).length, 0);
});

test('already active, or removed: nothing is written', async () => {
  seenActiveForTest.clear();
  const db = shim(), env = { PEOPLE_DB: db, PEOPLE_VEC: vec() };
  const { PEOPLE_SCHEMA } = await import('../../relink-relay/live/network/people-index.js');
  for (const s of PEOPLE_SCHEMA) db.raw.exec(s);
  db.raw.exec("INSERT INTO people_status (handle, active, why, at) VALUES ('on', 1, 'claimed', 1), ('gone', 0, 'removed', 1)");
  await ensureActive(env, 'on');
  await ensureActive(env, 'gone');
  assert.deepEqual({ ...status(db, 'gone') }, { active: 0, why: 'removed' });
  assert.equal((await joinsDue(db)).length, 0);
});

test('no index table yet, or no index bound: nothing is decided', async () => {
  seenActiveForTest.clear();
  const db = shim();
  assert.equal(await ensureActive({ PEOPLE_DB: db, PEOPLE_VEC: vec() }, 'early'), null);
  assert.equal(await ensureActive({}, 'early'), null);
  assert.equal(seenActiveForTest.has('early'), false, 'the next message tries again');
});
