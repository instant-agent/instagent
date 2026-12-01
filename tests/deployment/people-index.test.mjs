// 11-26 (the user: "你每个人的每一类维度，都要能indexing到。你看看我在i.and.bot怎么做我的的"; "还要考虑到个人上下文有修改更新的
// 场景"): the people index, one item per (person, dimension, thing), searched by facets across everyone and gathered
// back per person. Doubles here: D1 over node:sqlite (with FTS5), Vectorize as cosine over a Map, the reranker as a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { PEOPLE_SCHEMA, statusWeight, setActive, retryPeopleVectorMoves, writePerson, dropPersonItems, searchPeople, itemUse, itemsLine, itemId, indexOn } from '../../relink-relay/live/network/people-index.js';
import { discoveryFixture } from './support/discovery.mjs';

function d1() {
  const db = new DatabaseSync(':memory:');
  for (const s of PEOPLE_SCHEMA) db.exec(s);
  function prepare(sql) {
    const stmt = db.prepare(sql);
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      all: async () => ({ results: stmt.all(...args) }),
      first: async () => stmt.get(...args) ?? null,
      run: async () => stmt.run(...args),
      batch() {
        const results = stmt.all(...args);
        return { results, meta: { changes: db.prepare('SELECT changes() AS n').get().n } };
      },
    };
  }
  return { db, prepare, async batch(statements) {
    db.exec('BEGIN');
    try {
      const result = statements.map((s) => s.batch());
      db.exec('COMMIT');
      return result;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } };
}
function vz() {
  const m = new Map(), calls = { upsert: 0, del: 0 };
  const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / Math.sqrt(x * y || 1); };
  const pass = (md, f) => !f?.dim || (typeof f.dim === 'string' ? md.dim === f.dim : f.dim.$in.includes(md.dim));
  return { m, calls,
    upsert: async (vs) => { calls.upsert += vs.length; for (const v of vs) m.set(v.id, v); },
    getByIds: async (ids) => ids.map((id) => m.get(id)).filter(Boolean),
    deleteByIds: async (ids) => { calls.del += ids.length; for (const id of ids) m.delete(id); },
    query: async (q, { topK, filter, namespace }) => ({ matches: [...m.values()].filter((v) => (!namespace || v.namespace === namespace) && pass(v.metadata, filter)).map((v) => ({ id: v.id, score: cos(q, v.values) })).sort((a, b) => b.score - a.score).slice(0, topK) }) };
}
// a tiny "embedding": one axis per topic word
const AX = ['robot', 'climb', 'hiking', 'hiring', 'jax', 'japanese', 'kendo', 'sydney', 'recruit'];
const emb = (t) => { const v = AX.map((w) => (String(t).toLowerCase().includes(w) ? 1 : 0)); return [...v, v.some(Boolean) ? 0 : 1]; };
const embed = async (ts) => ts.map(emb);
const envOf = () => ({ FIND_INDEX: 'on', PEOPLE_DB: d1(), PEOPLE_VEC: vz() });

const liveId = (env, h, dim, text) => env.PEOPLE_DB.db.prepare(
  'SELECT id FROM people_items WHERE handle = ? AND dim = ? AND text = ?'
).get(h, dim, text).id;

for (const [label, items] of [
  ['missing items', undefined], ['null items', null], ['an object', {}],
  ['only unusable items', [null, { dim: 'unknown', text: 'robot' }]], ['non-text content', [{ dim: 'taste', text: {} }]],
]) {
  test('an import containing ' + label + ' preserves the searchable profile', async () => {
    const env = envOf(), db = env.PEOPLE_DB.db;
    await writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed, active: true });
    const status = () => db.prepare('SELECT * FROM people_status').get();
    const previous = status(), vectors = [...env.PEOPLE_VEC.m.entries()];
    const error = await writePerson(env, 'rowan', items, { embed, active: false }).catch((e) => e);
    assert.deepEqual(db.prepare('SELECT text FROM people_items').all().map((r) => r.text), ['robotics']);
    assert.deepEqual(status(), previous);
    assert.equal(db.prepare("SELECT id FROM people_items_fts WHERE people_items_fts MATCH 'robotics'").get().id, vectors[0][0]);
    assert.deepEqual([...env.PEOPLE_VEC.m.entries()], vectors);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM people_vector_deletes').get().n, 0);
    const found = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robot' }] }, { embedQ: embed });
    assert.deepEqual(found.people.map((p) => p.handle), ['rowan']);
    assert.match(error?.message || '', /items/);
  });
}

test('an invalid withdrawal filter cannot turn a partial removal into a full one', async () => {
  const env = envOf(), db = env.PEOPLE_DB.db;
  const items = [{ dim: 'interest', text: 'robotics', url: 'source-a' }, { dim: 'taste', text: 'climbing', url: 'source-b' }];
  await writePerson(env, 'rowan', items, { embed, active: true });
  const ids = [...env.PEOPLE_VEC.m.keys()].sort();
  for (const filter of [{ urls: {} }, { dims: 1 }, { url: 'source-a' }]) {
    const error = await dropPersonItems(env, 'rowan', filter).catch((e) => e);
    assert.deepEqual(db.prepare('SELECT id FROM people_items ORDER BY id').all().map((r) => r.id), ids);
    assert.deepEqual(db.prepare('SELECT id FROM people_items_fts ORDER BY id').all().map((r) => r.id), ids);
    assert.deepEqual([...env.PEOPLE_VEC.m.keys()].sort(), ids);
    assert.equal(db.prepare('SELECT active FROM people_status').get().active, 1);
    assert.match(error?.message || '', /filter|urls|dims/);
  }
  assert.equal((await dropPersonItems(env, 'rowan', { urls: ['source-a'] })).removed, 1);
  assert.deepEqual(db.prepare('SELECT text FROM people_items').all().map((r) => r.text), ['climbing']);
});

test('an embedding failure keeps an existing profile and its search eligibility together', async () => {
  const env = envOf();
  await writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed, active: false });
  const attempt = writePerson(env, 'rowan', [{ dim: 'interest', text: 'hiking' }], {
    active: true, embed: async () => { throw new Error('fixture embedding failed'); },
  });
  await assert.rejects(attempt, /fixture embedding failed/);
  const found = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robot' }], keywords: ['robotics'] }, { embedQ: embed });
  assert.deepEqual(found.people.map((p) => p.handle), []);
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT active FROM people_status').get().active, 0);
  const original = liveId(env, 'rowan', 'interest', 'robotics');
  assert.equal(env.PEOPLE_VEC.m.get(original).namespace, 'inactive');
});

test('a membership decision during embedding takes precedence even if the clock has not advanced', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) });
  for (const decision of [true, false]) {
    const env = envOf(), started = Promise.withResolvers(), resume = Promise.withResolvers();
    await setActive(env, 'rowan', decision, 'initial');
    const slow = writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], {
      active: !decision, embed: async (texts) => { started.resolve(); await resume.promise; return embed(texts); },
    });
    await started.promise;
    try { await setActive(env, 'rowan', decision, decision ? 'claimed' : 'removed'); }
    finally { resume.resolve(); }
    assert.equal((await slow).active, decision);
    assert.equal(env.PEOPLE_VEC.m.get(liveId(env, 'rowan', 'interest', 'robotics')).namespace, decision ? 'active' : 'inactive');
  }
});

test('failed re-embedding of a retained item preserves the whole previous snapshot', async () => {
  const env = envOf(), db = env.PEOPLE_DB.db;
  const items = ['robotics', 'hiking'].map((text) => ({ dim: 'interest', text }));
  await writePerson(env, 'rowan', items, { embed, active: false });
  env.PEOPLE_VEC.m.delete(liveId(env, 'rowan', 'interest', 'robotics'));
  const snapshot = () => ['people_items', 'people_items_fts', 'people_status', 'people_vector_deletes'].map((table) =>
    db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all());
  const before = snapshot(), vectors = [...env.PEOPLE_VEC.m];
  await assert.rejects(writePerson(env, 'rowan', [items[0]], {
    active: true, embed: async () => { throw new Error('fixture embedding unavailable'); },
  }), /embedding unavailable/);
  assert.deepEqual(snapshot(), before);
  assert.deepEqual([...env.PEOPLE_VEC.m], vectors);
});

test('scheduled reconciliation makes a confirmed person findable after the original vector becomes visible', async (t) => {
  const env = envOf(), vec = env.PEOPLE_VEC, db = env.PEOPLE_DB.db;
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) });
  const backlog = [], apply = vec.upsert;
  vec.upsert = async (rows) => { backlog.push(...rows); };
  const flush = () => apply(backlog.splice(0));
  const waiting = () => db.prepare('SELECT COUNT(*) AS n FROM people_vector_moves').get().n;
  const tick = async () => {
    t.mock.timers.tick(61000);
    await retryPeopleVectorMoves(env);
  };
  await writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed, active: false });
  assert.equal((await setActive(env, 'rowan', true, 'claimed')).moved, 0);
  assert.equal(waiting(), 1);
  await tick();
  assert.equal(waiting(), 1);
  assert.equal(backlog.length, 1, 'wait for the original vector to be visible before moving it');
  await flush();
  await tick();
  assert.equal(waiting(), 1, 'accepting the correction does not confirm visibility');
  await flush();
  await tick();
  assert.equal(waiting(), 0);
  const result = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robot' }] }, { embedQ: embed });
  assert.deepEqual(result.people.map((p) => p.handle), ['rowan']);
  await setActive(env, 'rowan', false, 'removed');
  await setActive(env, 'rowan', true, 'claimed');
  await flush();
  await tick();
  assert.equal(waiting(), 0);
  assert.equal([...vec.m.values()][0].namespace, 'active');
  await setActive(env, 'rowan', false, 'removed');
  await dropPersonItems(env, 'rowan');
  assert.equal(waiting(), 0, 'withdrawing the profile also clears its pending namespace writes');
});

test('overlapping imports without a membership decision publish each completed snapshot with its own eligibility', async () => {
  const env = envOf(), started = Promise.withResolvers(), resume = Promise.withResolvers();
  const slow = writePerson(env, 'rowan', [{ dim: 'taste', text: 'climbing' }], {
    active: false, embed: async (texts) => { started.resolve(); await resume.promise; return embed(texts); },
  });
  await started.promise;
  try {
    const fast = await writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed, active: true });
    assert.equal(fast.active, true);
  } finally { resume.resolve(); }
  assert.equal((await slow).active, false);
  assert.equal(env.PEOPLE_VEC.m.get(liveId(env, 'rowan', 'taste', 'climbing')).namespace, 'inactive');
  assert.equal(env.PEOPLE_VEC.m.size, 1);
});

test('an existing index upgrades on write, retaining its original vector until the material is withdrawn', async () => {
  const env = envOf(), db = env.PEOPLE_DB.db;
  db.exec('DROP TABLE people_vector_deletes; DROP TABLE people_withdrawals; DROP INDEX people_items_content; DROP TABLE IF EXISTS people_membership_revisions');
  const id = itemId('rowan', 'interest', 'robotics');
  db.prepare('INSERT INTO people_items (id, handle, dim, text) VALUES (?, ?, ?, ?)').run(id, 'rowan', 'interest', 'robotics');
  const items = [{ dim: 'interest', text: 'robotics' }];
  await writePerson(env, 'rowan', items, { embed, active: true });
  assert.equal(liveId(env, 'rowan', 'interest', 'robotics'), id);
  assert.ok(env.PEOPLE_VEC.m.has(id));
  await dropPersonItems(env, 'rowan');
  assert.ok(!env.PEOPLE_VEC.m.has(id));
  assert.equal(db.prepare('SELECT count(*) AS n FROM people_withdrawals').get().n, 0);
  await writePerson(env, 'rowan', items, { embed, active: true });
  assert.notEqual(liveId(env, 'rowan', 'interest', 'robotics'), id);
});

test('a withdrawal overtaking an older vector upsert cleans up the late write', async () => {
  const env = envOf(), vec = env.PEOPLE_VEC;
  const upsert = vec.upsert;
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  vec.upsert = async (rows) => { started.resolve(); await finish.promise; await upsert(rows); };
  const writing = writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed, active: true });
  await started.promise;
  try { await dropPersonItems(env, 'rowan'); } finally { finish.resolve(); await writing; }
  assert.equal(vec.m.size, 0);
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT COUNT(*) AS n FROM people_items').get().n, 0);
});

test('an older deletion acknowledgement cannot clear a failed cleanup of a late vector write', async () => {
  const env = envOf(), vec = env.PEOPLE_VEC;
  const upsert = vec.upsert, remove = vec.deleteByIds;
  const writing = Promise.withResolvers(), finishWrite = Promise.withResolvers();
  const deleted = Promise.withResolvers(), acknowledge = Promise.withResolvers();
  vec.upsert = async (rows) => { writing.resolve(); await finishWrite.promise; await upsert(rows); };
  let first = true;
  vec.deleteByIds = async (ids) => {
    if (!first) throw new Error('cleanup unavailable');
    first = false;
    await remove(ids);
    deleted.resolve();
    await acknowledge.promise;
  };
  const pending = writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed });
  await writing.promise;
  const withdrawal = dropPersonItems(env, 'rowan');
  await deleted.promise;
  finishWrite.resolve();
  try { await assert.rejects(pending, /cleanup unavailable/); } finally { acknowledge.resolve(); }
  await withdrawal.catch((error) => assert.match(error.message, /cleanup unavailable/));
  assert.equal(vec.m.size, 1);
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT COUNT(*) AS n FROM people_vector_deletes').get().n, 1);
  vec.deleteByIds = remove;
  await dropPersonItems(env, 'rowan');
  assert.equal(vec.m.size, 0);
});

test('replaying a failed indexing request restores semantic search, including a pre-existing missing vector', async () => {
  const env = envOf(), vec = env.PEOPLE_VEC, upsert = vec.upsert;
  const items = [{ dim: 'interest', text: 'hiking robot' }];
  vec.upsert = async () => { throw new Error('vector service unavailable'); };
  await assert.rejects(writePerson(env, 'ann', items, { embed, active: true }), /unavailable/);
  vec.upsert = upsert;
  async function assertSearchable() {
    const result = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robot' }] }, { embedQ: embed });
    assert.deepEqual(result.people.map((p) => p.handle), ['ann']);
  }
  await writePerson(env, 'ann', items, { embed, active: true });
  await assertSearchable();
  const [id] = vec.m.keys();
  assert.ok(vec.m.delete(id)); // An older writer could leave a D1 row after its vector write failed.
  await writePerson(env, 'ann', items, { embed, active: true });
  await assertSearchable();
});

for (const operation of ['drop', 'replace']) {
  test(operation + ' keeps a failed vector withdrawal retryable after the source and keyword rows disappear', async () => {
    const env = envOf();
    const person = 'rowan';
    const item = { dim: 'interest', text: 'robotics', url: 'fixture-source' };
    await writePerson(env, person, [item], { embed, active: true });
    const vec = env.PEOPLE_VEC;
    const remove = vec.deleteByIds;
    vec.deleteByIds = async () => { throw new Error('temporary vector deletion failure'); };
    const withdraw = () => operation === 'drop'
      ? dropPersonItems(env, person, { urls: [item.url] })
      : writePerson(env, person, [], { embed });
    await assert.rejects(withdraw(), /temporary vector deletion failure/);
    const db = env.PEOPLE_DB.db;
    for (const table of ['people_items', 'people_items_fts']) {
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0);
    }
    assert.equal(vec.m.size, 1);
    vec.deleteByIds = remove;
    await withdraw();
    assert.equal(vec.m.size, 0);
    await withdraw();
    assert.equal(vec.calls.del, 1);
  });
}

test('a delayed vector deletion cannot remove a re-added copy of the same material', async () => {
  const env = envOf(), vec = env.PEOPLE_VEC;
  const item = { dim: 'interest', text: 'robotics', url: 'fixture-source' };
  await writePerson(env, 'rowan', [item], { embed, active: true });
  const remove = vec.deleteByIds;
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  let first = true;
  vec.deleteByIds = async (ids) => {
    if (first) { first = false; started.resolve(); await finish.promise; }
    await remove(ids);
  };
  const withdrawal = dropPersonItems(env, 'rowan', { urls: [item.url] });
  await started.promise;
  try {
    await writePerson(env, 'rowan', [item], { embed, active: true });
  } finally { finish.resolve(); await withdrawal; }
  const search = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robotics' }] }, { embedQ: embed });
  assert.deepEqual(search.people.map((p) => p.handle), ['rowan']);
  assert.equal(vec.m.size, 1);
});

test('withdrawing an empty confirmed profile also clears its search eligibility', async () => {
  const env = envOf();
  await setActive(env, 'rowan', true);
  await dropPersonItems(env, 'rowan');
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT COUNT(*) AS n FROM people_membership_revisions').get().n, 0);
  const result = await writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed });
  assert.equal(result.active, false);
});

test('a source withdrawn while an import is embedding stays withdrawn until a fresh import', async () => {
  const env = envOf();
  const item = { dim: 'interest', text: 'robotics', url: 'fixture-source' };
  await writePerson(env, 'rowan', [item], { embed, active: true });
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  const pending = writePerson(env, 'rowan', [item, { dim: 'taste', text: 'hiking', url: item.url }], {
    embed: async (texts) => { started.resolve(); await resume.promise; return embed(texts); },
  });
  await started.promise;
  try { await dropPersonItems(env, 'rowan', { urls: [item.url] }); } finally { resume.resolve(); }
  const stale = await pending.then(() => null, (error) => error);
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT COUNT(*) AS n FROM people_items').get().n, 0);
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT COUNT(*) AS n FROM people_items_fts').get().n, 0);
  assert.equal(env.PEOPLE_VEC.m.size, 0);
  assert.match(stale?.message || '', /withdraw|changed/i);
  await writePerson(env, 'rowan', [item], { embed });
  assert.equal(env.PEOPLE_VEC.m.size, 1);
});

test('a person confirming while their first vector is being written is found by meaning', async () => {
  const env = envOf(), vec = env.PEOPLE_VEC;
  const original = vec.upsert, started = Promise.withResolvers(), resume = Promise.withResolvers();
  vec.upsert = async (rows) => { started.resolve(); await resume.promise; await original(rows); };
  const pending = writePerson(env, 'rowan', [{ dim: 'interest', text: 'robotics' }], { embed });
  await started.promise;
  try { await setActive(env, 'rowan', true, 'claimed'); } finally { resume.resolve(); }
  await pending;
  const result = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robot' }] }, { embedQ: embed });
  assert.deepEqual(result.people.map((p) => p.handle), ['rowan']);
});

test('recreating a fully withdrawn profile cannot give an earlier import its write permission back', async () => {
  const env = envOf(), started = Promise.withResolvers(), resume = Promise.withResolvers();
  const stale = writePerson(env, 'rowan', [{ dim: 'taste', text: 'old material' }], {
    embed: async (texts) => { started.resolve(); await resume.promise; return embed(texts); },
  });
  await started.promise;
  try {
    await dropPersonItems(env, 'rowan');
    assert.equal(env.PEOPLE_DB.db.prepare('SELECT count(*) AS n FROM people_withdrawals').get().n, 0);
    await writePerson(env, 'rowan', [{ dim: 'taste', text: 'fresh material' }], { embed, active: true });
  } finally { resume.resolve(); }
  await assert.rejects(stale, /withdraw/i);
  assert.deepEqual(env.PEOPLE_DB.db.prepare('SELECT text FROM people_items_fts').all().map((r) => r.text), ['fresh material']);
  assert.equal(env.PEOPLE_VEC.m.size, 1);
});

test('a multi-batch replacement preserves personal corrections and rolls back the whole snapshot on failure', async () => {
  const env = envOf(), db = env.PEOPLE_DB.db;
  const own = { dim: 'interest', text: '机器人', src_kind: 'own_words', quote: '自己的描述' };
  await writePerson(env, 'rowan', [own, { dim: 'taste', text: 'original' }], { embed, active: true });
  const input = [{ ...own, src_kind: 'web', quote: '自动抓取' }, ...Array.from({ length: 63 }, (_, i) => ({ dim: 'tools', text: '工具' + i }))];
  db.exec("CREATE TRIGGER fixture_failure BEFORE INSERT ON people_items WHEN NEW.text = '工具62' BEGIN SELECT RAISE(ABORT, 'fixture batch failure'); END");
  await assert.rejects(writePerson(env, 'rowan', input, { embed, active: false }), /fixture batch failure/);
  assert.equal(db.prepare('SELECT active FROM people_status').get().active, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM people_items_fts').get().n, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM people_vector_deletes').get().n, 0);
  assert.ok(db.prepare("SELECT id FROM people_items WHERE text = 'original'").get());
  assert.equal(env.PEOPLE_VEC.m.size, 2);
  db.exec('DROP TRIGGER fixture_failure');
  await writePerson(env, 'rowan', input, { embed });
  const correction = db.prepare('SELECT src_kind, quote FROM people_items WHERE text = ?').get(own.text);
  assert.deepEqual([correction.src_kind, correction.quote], ['own_words', own.quote]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM people_items_fts').get().n, 64);
  assert.equal(env.PEOPLE_VEC.m.size, 64);
});

test('a picker sees an event-layer preference only when the caller can read that layer', async () => {
  const env = envOf();
  await writePerson(env, 'ann', [
    { dim: 'interest', text: 'robot' }, { dim: 'avoid', text: 'example preference', visibility: 'layer:club' },
  ], { embed, active: true });
  const find = async (grant) => (await searchPeople(env, {
    facets: [{ dims: ['interest'], text: 'robot' }], pool: new Set(['ann']), grants: { ann: grant },
  }, { embedQ: embed })).people[0];
  assert.equal((await find({ level: 'summary' })).avoid, undefined);
  assert.equal((await find({ level: 'some', kinds: ['club'] })).avoid, 'example preference');
});

test('retrying a confirmed status change repairs a failed namespace move', async () => {
  const env = envOf(), vec = env.PEOPLE_VEC, upsert = vec.upsert;
  await writePerson(env, 'jo', [{ dim: 'interest', text: 'robot' }], { embed, active: false });
  vec.upsert = async () => { throw new Error('namespace temporarily unavailable'); };
  await assert.rejects(setActive(env, 'jo', true, 'claimed'), /unavailable/);
  vec.upsert = upsert;
  assert.equal((await setActive(env, 'jo', true, 'claimed')).moved, 1);
  assert.equal((await setActive(env, 'jo', true, 'claimed')).moved, 0);
  const result = await searchPeople(env, { facets: [{ dims: ['interest'], text: 'robot' }] }, { embedQ: embed });
  assert.deepEqual(result.people.map((p) => p.handle), ['jo']);
});

test('a person\'s items: written once each, unchanged ones not embedded again, removed ones gone from both stores', async () => {
  const env = envOf(); let n = 0; const count = async (ts) => (n += ts.length, embed(ts));
  const r1 = await writePerson(env, 'Kai', [{ dim: 'taste', text: 'rock climbing', quote: 'I climb', url: 'u1' }, { dim: 'taste', text: 'kendo', url: 'u1' }, { dim: 'interest', text: 'safe robot RL', url: 'u2' }, { dim: 'bogus', text: 'x' }], { embed: count, active: true });
  assert.deepEqual([r1.items, r1.embedded, n], [3, 3, 3]);
  const kendo = liveId(env, 'kai', 'taste', 'kendo');
  const r2 = await writePerson(env, 'kai', [{ dim: 'taste', text: 'rock climbing', url: 'u1' }, { dim: 'interest', text: 'safe robot RL', url: 'u2' }, { dim: 'taste', text: 'hiking', url: 'u3' }], { embed: count, active: true });
  assert.deepEqual([r2.items, r2.embedded, r2.removed, n], [3, 1, 1, 4], 'only the new one embedded, kendo removed');
  assert.ok(!env.PEOPLE_VEC.m.has(kendo));
  assert.equal(env.PEOPLE_DB.db.prepare('SELECT COUNT(*) n FROM people_items').get().n, 3);
  assert.equal(env.PEOPLE_DB.db.prepare("SELECT COUNT(*) n FROM people_items_fts WHERE people_items_fts MATCH 'kendo'").get().n, 0);
});

test('updates: a removed source goes at once; what they said themselves outlives a re-extract', async () => {
  const env = envOf();
  await writePerson(env, 'ann', [{ dim: 'taste', text: 'hiking', url: 'https://ann.page' }, { dim: 'intent', text: 'hiring robot engineers', src_kind: 'own_words', src_hash: 'h1' }, { dim: 'interest', text: 'JAX tooling', url: 'https://gh/ann' }], { embed, active: true });
  const hiking = liveId(env, 'ann', 'taste', 'hiking');
  assert.equal((await dropPersonItems(env, 'ann', { urls: ['https://ann.page'] })).removed, 1);
  assert.ok(!env.PEOPLE_VEC.m.has(hiking));
  // a re-extract from her pages alone keeps her own words
  const r = await writePerson(env, 'ann', [{ dim: 'interest', text: 'JAX tooling', url: 'https://gh/ann' }], { embed, active: true });
  assert.equal(r.kept_own, 1);
  const ownId = liveId(env, 'ann', 'intent', 'hiring robot engineers');
  const cleared = await writePerson(env, 'ann', [], { embed });
  assert.deepEqual([cleared.removed, cleared.kept_own], [1, 1]);
  assert.deepEqual([...env.PEOPLE_VEC.m.keys()], [ownId]);
  assert.deepEqual(env.PEOPLE_DB.db.prepare('SELECT id FROM people_items_fts').all().map((x) => x.id), [ownId]);
  // context's dimension names all land (context/person-items.js)
  const all = await writePerson(env, 'gus', ['intent', 'interest', 'taste', 'skills', 'tools', 'repos', 'project', 'paper', 'role', 'experience', 'stage', 'offers', 'status', 'language', 'affinity', 'credential', 'avoid'].map((dim) => ({ dim, text: `${dim} item` })), { embed, active: true });
  assert.equal(all.items, 17);
  assert.equal(env.PEOPLE_DB.db.prepare("SELECT src_hash FROM people_items WHERE dim = 'intent'").get().src_hash, 'h1');
  assert.ok(env.PEOPLE_VEC.m.has(liveId(env, 'ann', 'intent', 'hiring robot engineers')));
});

test('a hobby facet finds the person who states it; a must facet nobody states is said, not filled', async () => {
  const env = envOf();
  await writePerson(env, 'kai', [{ dim: 'interest', text: 'safe robot RL' }, { dim: 'taste', text: 'rock climbing' }], { embed, active: true });
  await writePerson(env, 'bo', [{ dim: 'interest', text: 'robot RL in sydney' }, { dim: 'taste', text: 'table tennis' }], { embed, active: true });
  await writePerson(env, 'cy', [{ dim: 'interest', text: 'robot manipulation' }, { dim: 'taste', text: 'hiking trips' }], { embed, active: true });
  const q = { query: 'hiking or climbing', facets: [{ dims: ['taste'], text: 'hiking, rock climbing', must: true }] };
  const r = await searchPeople(env, q, { embedQ: embed });
  assert.deepEqual(r.people.filter((p) => p.mustOk).map((p) => p.handle).sort(), ['cy', 'kai']);
  assert.equal(r.people.at(-1).handle, 'bo');
  assert.deepEqual(r.nobody_states, []);
  const none = await searchPeople(env, { query: 'kendo', facets: [{ dims: ['taste'], text: 'kendo', must: true }] }, { embedQ: embed });
  assert.deepEqual(none.nobody_states, ['kendo']);
  // the asker's reach: someone outside the pool never comes back
  assert.ok(!(await searchPeople(env, { ...q, pool: new Set(['bo', 'cy']) }, { embedQ: embed })).people.some((p) => p.handle === 'kai'));
});

test('a rare term is found by its words beside the vectors', async () => {
  const env = envOf();
  await writePerson(env, 'dee', [{ dim: 'tools', text: 'Uses Equinox and Optax daily' }], { embed, active: true });
  await writePerson(env, 'eli', [{ dim: 'tools', text: 'PyTorch training' }], { embed, active: true });
  const r = await searchPeople(env, { query: 'Optax users', facets: [{ dims: ['tools'], text: 'Optax optimizer library' }], keywords: ['Optax'] }, { embedQ: embed });
  assert.equal(r.people[0].handle, 'dee');
  assert.equal(r.trace.kw_hits, 1);
});

test('visibility: CV ranks but is never quoted; a member\'s layer only where their grant opens it', async () => {
  assert.equal(itemUse({ visibility: 'public' }), 'quote');
  assert.equal(itemUse({ visibility: 'search_only' }), 'rank');
  assert.equal(itemUse({ visibility: 'layer:files' }, { level: 'summary', kinds: [] }), null);
  assert.equal(itemUse({ visibility: 'layer:files' }, { level: 'kinds', kinds: ['files'] }), 'quote');
  const env = envOf();
  await writePerson(env, 'fay', [{ dim: 'taste', text: 'climbing gym', visibility: 'search_only', quote: 'from her CV' }, { dim: 'taste', text: 'hiking club', visibility: 'layer:files' }], { embed, active: true });
  const r = await searchPeople(env, { query: 'climbing', facets: [{ dims: ['taste'], text: 'climbing hiking' }], grants: { fay: { level: 'summary' } } }, { embedQ: embed });
  assert.equal(r.people[0].handle, 'fay', 'found through the CV item');
  assert.deepEqual(r.people[0].items.map((x) => x.text), ['climbing gym'], 'the closed layer is not used');
  assert.deepEqual(itemsLine(r.people[0], { level: 'summary' }), [], 'and the CV item is never quoted');
  const noGrant = await searchPeople(env, { facets: [{ dims: ['taste'], text: 'hiking' }], grants: {} }, { embedQ: embed });
  assert.ok(noGrant.people.every((p) => p.items.every((item) => item.visibility !== 'layer:files')));

});

test('find: off without the flag and bindings; on, the ranking comes from the index and the roster from the items', async () => {
  assert.equal(indexOn({ FIND_INDEX: 'on' }), false, 'no bindings, off');
  const b = { PEOPLE_DB: {}, PEOPLE_VEC: {}, QUIET_PREFIX: 'qa-sim-' };
  assert.equal(indexOn({ ...b, FIND_INDEX: 'sims' }, 'yusen'), false, 'sims: a real person keeps the old search');
  assert.equal(indexOn({ ...b, FIND_INDEX: 'sims' }, 'qa-sim-0007'), true);
  assert.equal(indexOn({ ...b, FIND_INDEX: 'items' }, 'qa-sim-0007'), false, 'only on / sims');
  const env = envOf();
  await writePerson(env, 'kai', [{ dim: 'taste', text: 'rock climbing', quote: 'I climb on weekends' }], { embed, active: true });
  const people = [{ handle: 'kai', name: 'Kai', vec: [0, 1] }, { handle: 'w1', name: 'W', vec: [1, 0] }];
  const evid = [];
  const { search, prompts } = discoveryFixture(people, { bindings: env, embed: (t) => emb(t), evidence: async (_, h) => { evid.push(h); return []; } });
  const trace = {};
  const r = await search({ query: 'climbing', flags: { facets: [{ dims: ['taste'], text: 'rock climbing', must: true }], trace, shortlistOnly: true } });
  assert.deepEqual(r.shortlist, ['kai']);
  assert.deepEqual(r.items.kai, ['taste: rock climbing']);
  assert.equal(trace.find.index.must_ok, 1);
  // with the picker: the roster line carries the item and its quote, and kai's bot is not asked
  await search({ query: 'climbing', flags: { facets: [{ dims: ['taste'], text: 'rock climbing', must: true }] } });
  assert.match(prompts.at(-1)[1].content, /rock climbing \("I climb on weekends"\)/);
  assert.ok(!evid.includes('kai'));
  // the flag off: the old ranking, unchanged
  const off = discoveryFixture(people, { bindings: { ...env, FIND_INDEX: '' }, embed: (t) => emb(t) });
  assert.equal((await off.search({ query: 'climbing', flags: { facets: [{ dims: ['taste'], text: 'rock climbing' }], shortlistOnly: true } })).shortlist.length, 2);
});

test('status counts by how recent it is: a plan ahead or this month in full, older ones fade to half', async () => {
  const now = Date.parse('2026-11-26');
  assert.equal(statusWeight('2026-12-08', now), 1);
  assert.equal(statusWeight('2026-11-10', now), 1);
  assert.ok(Math.abs(statusWeight('2026-07-29', now) - 0.5 ** (90 / 90)) < 0.02);
  assert.equal(statusWeight('2020-01-01', now), 0.5);
  assert.equal(statusWeight('', now), 1);
  const env = envOf();
  await writePerson(env, 'new', [{ dim: 'status', text: 'joined a new job at a robot startup', date: new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10) }], { embed, active: true });
  await writePerson(env, 'old', [{ dim: 'status', text: 'joined a new job at a robot startup lab', date: '2023-01-01' }], { embed, active: true });
  const r = await searchPeople(env, { query: 'who just changed jobs', facets: [{ dims: ['status'], text: 'robot job change' }] }, { embedQ: embed });
  assert.deepEqual(r.people.map((p) => p.handle), ['new', 'old']);
});

test('a credential (a score, a certificate) counts only when the ask is about it', async () => {
  const env = envOf();
  await writePerson(env, 'hana', [{ dim: 'credential', text: 'TOEFL 112, japanese course' }, { dim: 'interest', text: 'robot learning' }], { embed, active: true });
  await writePerson(env, 'ivo', [{ dim: 'language', text: 'speaks japanese' }], { embed, active: true });
  // a language search that did not ask for scores: the credential neither lifts nor shows
  const lang = await searchPeople(env, { query: 'speaks japanese', facets: [{ dims: ['language'], text: 'japanese' }], keywords: ['japanese'] }, { embedQ: embed });
  assert.deepEqual(lang.people.map((p) => p.handle), ['ivo']);
  // asked for: found, and the item is there to show
  const cred = await searchPeople(env, { query: 'TOEFL above 110', facets: [{ dims: ['credential'], text: 'japanese TOEFL score', must: true }] }, { embedQ: embed });
  assert.equal(cred.people[0].handle, 'hana');
  assert.equal(cred.people[0].items[0].dim, 'credential');
});

test('avoid is quiet: never matches, lifts or shows; the picker alone gets it as a private line and decides', async () => {
  const env = envOf();
  await writePerson(env, 'jo', [{ dim: 'interest', text: 'robot learning research' }, { dim: 'avoid', text: 'no recruiter messages' }, { dim: 'avoid', text: 'not taking interns' }], { embed, active: true });
  await writePerson(env, 'ken', [{ dim: 'interest', text: 'robot learning' }], { embed, active: true });
  assert.equal(await searchPeople(env, { query: 'recruit', facets: [{ dims: ['avoid'], text: 'recruit' }] }, { embedQ: embed }), null, 'an ask cannot match through avoid');
  const r = await searchPeople(env, { query: 'recruiting robot engineers', facets: [{ dims: ['interest'], text: 'robot learning research' }] }, { embedQ: embed });
  assert.deepEqual(r.people.map((p) => p.handle), ['jo', 'ken'], 'no reordering before the picker');
  assert.equal(r.people[0].avoid, 'no recruiter messages; not taking interns');
  assert.equal(r.trace.with_avoid, 1);
  assert.ok(r.people.every((p) => !p.items.some((x) => x.dim === 'avoid')));
  assert.deepEqual(itemsLine(r.people[0]), [{ project: 'interest', text: 'robot learning research' }]);
  const src = readFileSync(new URL('../../relink-relay/live/network/discovery.js', import.meta.url), 'utf8');
  assert.ok(src.includes('PRIVATE, NEVER SAY on a line is what that person says they do not want'));
});

test('staging and production bind their own index; FIND_INDEX is retired, the find stack reads the index', () => {
  const stg = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8');
  const prd = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
  assert.doesNotMatch(stg, /^FIND_INDEX\s*=/m);
  assert.match(stg, /binding = "PEOPLE_DB"\ndatabase_name = "people-index-staging"/);
  assert.match(stg, /binding = "PEOPLE_VEC"\nindex_name = "people-items-staging"/);
  // production: its own index, bound, the flag unset (11-26, the user: "生产也有，分开就好了，能力上同步")
  assert.match(prd, /binding = "PEOPLE_DB"\ndatabase_name = "people-index"\n/);
  assert.match(prd, /binding = "PEOPLE_VEC"\nindex_name = "people-items"\n/);
  assert.doesNotMatch(prd, /^FIND_INDEX\s*=/m);
});

// 11-26, the user: "用户确认进入了才真的使用。不然就算在表里，也有个状态是inactive 是不能被搜索推荐的"
test('only people who confirmed joining are found; prebuilt ones stay inactive until they claim, and go back when they leave', async () => {
  const env = envOf();
  await writePerson(env, 'pre', [{ dim: 'taste', text: 'rock climbing' }], { embed });           // prebuilt: inactive
  await writePerson(env, 'mem', [{ dim: 'taste', text: 'climbing gym' }], { embed, active: true });
  const q = { query: 'climbing', facets: [{ dims: ['taste'], text: 'climbing' }], keywords: ['climbing'] };
  assert.deepEqual((await searchPeople(env, q, { embedQ: embed })).people.map((p) => p.handle), ['mem']);
  // the eval (admin) reads everyone
  assert.deepEqual((await searchPeople(env, { ...q, all: true }, { embedQ: embed })).people.map((p) => p.handle).sort(), ['mem', 'pre']);
  // pre claims their bot: found, their vectors moved to the active namespace
  assert.deepEqual(await setActive(env, 'pre', true, 'claimed'), { handle: 'pre', active: true, moved: 1 });
  assert.equal(env.PEOPLE_VEC.m.get(liveId(env, 'pre', 'taste', 'rock climbing')).namespace, 'active');
  assert.deepEqual((await searchPeople(env, q, { embedQ: embed })).people.map((p) => p.handle).sort(), ['mem', 'pre']);
  // mem leaves: gone from searches at once, items kept
  await setActive(env, 'mem', false, 'removed');
  assert.deepEqual((await searchPeople(env, q, { embedQ: embed })).people.map((p) => p.handle), ['pre']);
  assert.ok(env.PEOPLE_VEC.m.has(liveId(env, 'mem', 'taste', 'climbing gym')));
  // a rewrite keeps the status as it stands
  assert.equal((await writePerson(env, 'mem', [{ dim: 'taste', text: 'climbing gym' }, { dim: 'taste', text: 'hiking' }], { embed })).active, false);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  // every owner binding goes through ownerBind (one setActive), the IM link (twice, as before) and the directory removal
  assert.equal(src.split('if (env.PEOPLE_DB) await setActive(env, ').length - 1, 3, 'ownerBind (1), the IM link (1), the directory removal (1)');
  assert.equal(src.split('await ownerBind(env, ').length - 1, 5, 'a message, connTurn, two wanted-code claims, the test "as"');
});
