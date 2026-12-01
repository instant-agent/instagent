// People are extracted into the index when they join (11-27, the user: no bulk extraction): a claim or a confirm queues
// them, the cron extracts and writes them active, a failure is retried up to JOIN_TRIES times.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { invoke, kvFixture } from './remaining-route-fixture.mjs';
import { queueJoin, joinsDue, joinDone, JOIN_TRIES } from "../../relink-relay/live/network/people-index.js";

function fakeDb() {
  const rows = new Map();
  const run = (sql, a) => {
    if (/^CREATE/.test(sql)) return { results: [] };
    if (/^INSERT INTO people_pending/.test(sql)) { rows.set(a[0], { handle: a[0], at: a[1], tries: 0, error: null }); return {}; }
    if (/^SELECT handle, tries/.test(sql)) return { results: [...rows.values()].filter((r) => r.tries < a[0]).sort((x, y) => x.at - y.at).slice(0, a[1]) };
    if (/^DELETE FROM people_pending/.test(sql)) { rows.delete(a[0]); return {}; }
    if (/^UPDATE people_pending/.test(sql)) { const r = rows.get(a[1]); if (r) { r.tries++; r.error = a[0]; } return {}; }
    throw new Error(sql);
  };
  const prep = (sql) => { const st = { a: [], bind: (...a) => (st.a = a, st), run: async () => run(sql, st.a), all: async () => run(sql, st.a), first: async () => run(sql, st.a).results?.[0] }; return st; };
  return { rows, prepare: prep, batch: async (sts) => Promise.all(sts.map((s) => s.run())) };
}
test("queued on join, done once written, retried and then given up", async () => {
  const db = fakeDb();
  await queueJoin(db, "Ann-A1");
  assert.deepEqual((await joinsDue(db)).map((r) => r.handle), ["ann-a1"]);
  for (let i = 0; i < JOIN_TRIES; i++) await joinDone(db, "ann-a1", "model 500");
  assert.equal((await joinsDue(db)).length, 0);
  await queueJoin(db, "ann-a1");
  assert.equal((await joinsDue(db)).length, 1);
  await joinDone(db, "ann-a1");
  assert.equal(db.rows.size, 0);
});
test("every claim and the confirm queue the person; the cron runs the queue", async () => {
  assert.match(fs.readFileSync(new URL("../../relink-relay/live/network/people-index.js", import.meta.url), "utf8"), /if \(on && why === "claimed"\) await queueJoin\(db, h\)/);
  const db = fakeDb(), fixture = kvFixture({ 'unlisted:fixture': { entry: { handle: 'fixture' }, node: 'fixture-node' } });
  fixture.env.PEOPLE_DB = db;
  const response = await invoke('/admin/list/fixture', 'POST', {}, { ...fixture, queueJoin,
    connHeldFlush: async () => 0, upsertDirectory: async () => {}, nodeMembersEdit: async () => {},
    matchDirty: async () => {}, matchDeps: () => ({}), eroomEvent: async () => {}, pulse: async () => {},
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await joinsDue(db)).map(r => r.handle), ['fixture']);
  assert.equal(fixture.state.has('unlisted:fixture'), false);
  assert.match(fs.readFileSync(new URL("../../relink-relay/live/scheduled.js", import.meta.url), "utf8"), /peopleJoinCron\(env\)/);
});
