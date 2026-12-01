import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dirFullRead, dirPublish, dirRows, readDirectorySnapshot, upsertDirectoryNow, vecPack,
} from '../../relink-relay/live/dir-store.js';

const kvValueLimit = 25 * 1024 * 1024;
const chunkPrefix = 'dir:full:chunk:';

function registryStorage() {
  const entries = new Map();
  return {
    get: async key => entries.get(key),
    async put(key, value) {
      if (typeof key === 'string') entries.set(key, value);
      else for (const [k, v] of Object.entries(key)) entries.set(k, v);
    },
    async delete(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) entries.delete(key);
    },
    async list({ prefix = '', startAfter = '', limit = 1000 } = {}) {
      const keys = [...entries.keys()].filter(k => k.startsWith(prefix) && k > startAfter).sort();
      return new Map(keys.slice(0, limit).map(k => [k, entries.get(k)]));
    },
  };
}

function snapshotFixture() {
  const values = new Map();
  const writes = [];
  const kv = {
    async get(key, type) {
      const raw = values.get(key);
      if (raw === undefined) return null;
      return type === 'json' || type?.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, raw) {
      const bytes = Buffer.byteLength(raw);
      if (bytes > kvValueLimit) throw new Error('KV value exceeds 25 MiB');
      if (this.beforePut) await this.beforePut(key);
      values.set(key, raw);
      writes.push({ key, bytes });
      if (this.afterPut) await this.afterPut(key);
    },
    async delete(key) { values.delete(key); },
  };
  return { env: { RL: kv, DIR_CHUNK_PUBLISH: 'on' }, st: registryStorage(), writes, values };
}

function largeDirectory() {
  const vector = vecPack(new Array(1024).fill(0.25));
  const blurb = '虚构测试资料。'.repeat(70);
  const rows = Array.from({ length: 9800 }, (_, i) => ({
    handle: 'fixture-' + String(i).padStart(5, '0'), name: '成员' + i, blurb, ...vector,
  }));
  // Display order differs from storage key order across page and chunk boundaries.
  return rows.reverse();
}

async function seedRegistry(st, rows) {
  await st.put('dr-seeded', 'fixture');
  await st.put('dr-order', rows.map(row => row.handle));
  for (const row of rows) await st.put('dr:' + row.handle, row);
}

test('a legacy directory remains readable with either vector format before and after its first chunk publication', async () => {
  const { env, st } = snapshotFixture();
  const rows = [
    { handle: 'fixture-first', name: '甲', vec: [1, 0] },
    { handle: 'fixture-last', name: '乙', ...vecPack([0, 1]) },
  ];
  await env.RL.put('dir:full', JSON.stringify(rows));
  assert.deepEqual(await readDirectorySnapshot(env), rows);
  assert.deepEqual((await dirFullRead(env)).map(row => Array.from(row.vec)), [[1, 0], [0, 1]]);
  await dirRows(st, env);
  await st.put('dr:fixture-last', { ...rows[1], name: '乙二' });
  await dirPublish(st, env);
  const upgraded = await dirFullRead(env);
  assert.deepEqual(upgraded.map(row => [row.handle, row.name, Array.from(row.vec)]), [
    ['fixture-first', '甲', [1, 0]], ['fixture-last', '乙二', [0, 1]],
  ]);
});

async function verifyManifestRetry(committed) {
  const { env, st } = snapshotFixture();
  const row = { handle: 'fixture-updated', name: 'First' };
  await env.RL.put('dir:full', JSON.stringify([row]));
  await dirPublish(st, env);
  const manifest = 'dir:full:manifest';
  await st.put('dr:' + row.handle, { ...row, name: 'Write with lost reply' });
  const fault = committed ? 'afterPut' : 'beforePut';
  env.RL[fault] = key => {
    if (key === manifest) throw new Error('fixture manifest result unknown');
  };
  await assert.rejects(dirPublish(st, env), /fixture manifest result unknown/);
  delete env.RL[fault];
  assert.equal((await readDirectorySnapshot(env))[0].name, committed ? 'Write with lost reply' : 'First');

  // The next registry operation arrives after the original write's cooldown.
  // KV still rejects two writes to the same key within one second on this retry.
  const lastWrite = new Map();
  env.RL.beforePut = key => {
    const now = performance.now();
    if (now - (lastWrite.get(key) ?? -Infinity) < 1000) throw new Error('fixture KV 429');
    lastWrite.set(key, now);
  };
  const latest = { ...row, name: 'Newer retry' };
  await st.put('dr:' + row.handle, latest);
  await dirPublish(st, env);
  assert.deepEqual(await readDirectorySnapshot(env), [latest]);
}

test('the first incremental publication over a v1 manifest can still fall back to its complete v1 predecessor', async () => {
  const { env, st, writes, values } = snapshotFixture();
  const rows = [{ handle: 'fixture-first' }, { handle: 'fixture-last' }];
  const old = { id: crypto.randomUUID(), rows: rows.length, parts: rows.length };
  const oldest = { id: crypto.randomUUID(), rows: 1, parts: 1 };
  const manifest = { version: 1, current: old, previous: oldest };
  await seedRegistry(st, rows);
  await st.put('dir-snapshot-state', { head: manifest });
  await env.RL.put(chunkPrefix + oldest.id + ':0', JSON.stringify([rows[0]]));
  for (const [i, row] of rows.entries()) await env.RL.put(chunkPrefix + old.id + ':' + i, JSON.stringify([row]));
  await env.RL.put('dir:full:manifest', JSON.stringify(manifest));
  assert.deepEqual(await readDirectorySnapshot(env), rows);

  env.DIR_CHUNK_PUBLISH = 'off';
  const previous = [{ ...rows[0], name: '兼容阶段' }, rows[1]];
  await st.put('dr:' + previous[0].handle, previous[0]);
  await dirPublish(st, env);
  const v1 = await env.RL.get('dir:full:manifest', 'json');
  assert.equal(v1.version, 1);
  // The old reader constructs its keys from the generation id and part number.
  const seenByOldReader = [];
  for (let i = 0; i < v1.current.parts; i++) {
    seenByOldReader.push(...await env.RL.get(chunkPrefix + v1.current.id + ':' + i, 'json'));
  }
  assert.deepEqual(seenByOldReader, previous);
  // A v1 registry still running during rollout uses generation.id/parts/next
  // to drain the queue. Its record must identify exactly the displaced version.
  const retired = [...(await st.list({ prefix: 'dir-snapshot-retired:' })).values()];
  assert.equal(retired.length, 1);
  assert.deepEqual(retired[0].generation, oldest);
  assert.equal(retired[0].next, 0);
  for (let i = retired[0].next; i < retired[0].generation.parts; i++) {
    await env.RL.delete(chunkPrefix + retired[0].generation.id + ':' + i);
  }
  assert.deepEqual(await readDirectorySnapshot(env), previous);

  env.DIR_CHUNK_PUBLISH = 'on';
  const next = [previous[0], { ...rows[1], name: '新名称' }];
  await st.put('dr:' + next[1].handle, next[1]);
  const before = writes.length;
  await dirPublish(st, env);
  assert.equal((await env.RL.get('dir:full:manifest', 'json')).version, 2);
  assert.deepEqual(await readDirectorySnapshot(env), next);
  const newChunk = writes.slice(before).find(w => w.key.startsWith(chunkPrefix));
  assert.ok(newChunk);
  values.delete(newChunk.key);
  assert.deepEqual(await readDirectorySnapshot(env), previous);
});

for (const committed of [true, false]) {
  test(`lost manifest reply (durable write: ${committed}) can be retried with newer rows under the KV per-key limit`,
    () => verifyManifestRetry(committed));
}

test('a registry cannot seed from the read-only fallback when a current chunk is unavailable', async () => {
  const { env, st, values, writes } = snapshotFixture();
  const original = { handle: 'fixture-seed', name: 'First' };
  const updated = { ...original, name: 'Second' };
  await env.RL.put('dir:full', JSON.stringify([original]));
  await dirPublish(st, env);
  await st.put('dr:' + updated.handle, updated);
  await dirPublish(st, env);
  const currentKey = writes.filter(w => w.key.startsWith(chunkPrefix)).at(-1).key;
  const payload = values.get(currentKey);
  values.delete(currentKey);
  assert.deepEqual(await readDirectorySnapshot(env), [original]);
  const fresh = registryStorage();
  await assert.rejects(dirRows(fresh, env));
  assert.equal(await fresh.get('dr-seeded'), undefined);
  assert.equal((await fresh.list({ prefix: 'dr:' })).size, 0);
  values.set(currentKey, payload);
  assert.deepEqual(await dirRows(fresh, env), [updated]);
});

test('cleanup retries a failed chunk deletion after its grace period while both referenced generations stay readable', async t => {
  const { env, st, values, writes } = snapshotFixture();
  let now = Date.UTC(2026, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const publish = async name => {
    await st.put('dr:fixture-cleanup', { handle: 'fixture-cleanup', name });
    await dirPublish(st, env);
    return writes.filter(w => w.key.startsWith(chunkPrefix)).at(-1).key;
  };
  await st.put('dr-seeded', 'fixture');
  const first = await publish('First');
  const second = await publish('Second');
  await publish('Third'); // First was just retired.
  now += 24 * 60 * 60 * 1000 - 1;
  await publish('Fourth'); // Second was just retired.
  assert.ok(values.has(first));
  now += 2;
  const deleteKey = env.RL.delete;
  let failed = false;
  env.RL.delete = async key => {
    if (key === first && !failed) {
      failed = true;
      throw new Error('fixture cleanup unavailable');
    }
    return deleteKey(key);
  };
  const previous = await publish('Fifth');
  assert.equal(failed, true);
  assert.ok(values.has(first));
  const current = await publish('Sixth');
  assert.equal(values.has(first), false);
  assert.ok(values.has(second), 'recently retired generation still has its own grace period');
  assert.ok(values.has(previous));
  assert.equal((await readDirectorySnapshot(env))[0].name, 'Sixth');
  values.delete(current);
  assert.equal((await readDirectorySnapshot(env))[0].name, 'Fifth');
});

test('a directory above the 25 MiB KV limit survives an interrupted update, retry and delayed chunk visibility', async t => {
  const { env, st, writes, values } = snapshotFixture();
  const originals = largeDirectory();
  const raw = JSON.stringify(originals);
  const bytes = Buffer.byteLength(raw);
  assert.ok(bytes > kvValueLimit);
  assert.ok(raw.length < kvValueLimit, 'a UTF-16 length check would accept this oversized KV value');
  await assert.rejects(env.RL.put('dir:full', raw), /25 MiB/);
  const legacy = originals.slice(0, 2);
  await env.RL.put('dir:full', JSON.stringify(legacy));
  await seedRegistry(st, originals);
  let firstAttempt = 0;
  env.RL.beforePut = async key => {
    if (key.startsWith(chunkPrefix) && ++firstAttempt === 2) throw new Error('fixture interrupted during migration');
  };
  await assert.rejects(dirPublish(st, env), /fixture interrupted during migration/);
  assert.deepEqual(await readDirectorySnapshot(env), legacy);
  delete env.RL.beforePut;
  const beforePublish = writes.length;
  await dirPublish(st, env);
  const firstChunks = writes.slice(beforePublish).filter(w => w.key.startsWith(chunkPrefix));
  assert.ok(firstChunks.length > 1);
  t.diagnostic(`${originals.length} rows, ${bytes} UTF-8 bytes, ${firstChunks.length} chunks, largest chunk ${Math.max(...firstChunks.map(w => w.bytes))} bytes`);
  assert.deepEqual(await readDirectorySnapshot(env), originals);

  const next = originals.map(row => ({ ...row, name: row.name + '改' }));
  for (const row of next) await st.put('dr:' + row.handle, row);
  let attemptedChunks = 0;
  env.RL.beforePut = async key => {
    if (!key.startsWith(chunkPrefix) || ++attemptedChunks !== 2) return;
    // Another reader arrives after one new chunk is durable but before the second succeeds.
    assert.deepEqual(await readDirectorySnapshot(env), originals);
    throw new Error('fixture interrupted on second chunk');
  };
  await assert.rejects(dirPublish(st, env), /fixture interrupted on second chunk/);
  assert.deepEqual(await readDirectorySnapshot(env), originals);

  delete env.RL.beforePut;
  const beforeRetry = writes.length;
  await dirPublish(st, env);
  assert.deepEqual(await readDirectorySnapshot(env), next);
  const publishedChunks = writes.slice(beforeRetry).filter(w => w.key.startsWith(chunkPrefix));
  const missing = publishedChunks.at(-1).key;
  const restore = values.get(missing);
  values.delete(missing);
  assert.deepEqual(await readDirectorySnapshot(env), originals);
  values.delete(firstChunks.at(-1).key);
  values.delete('dir:full');
  await assert.rejects(readDirectorySnapshot(env), 'cannot return partial rows when both versions have missing chunks');
  values.set(missing, restore);
  assert.deepEqual(await readDirectorySnapshot(env), next);
  const decoded = await dirFullRead(env);
  assert.deepEqual(decoded.map(r => r.handle), next.map(r => r.handle));
  assert.ok(decoded.every(r => r.vec.length === 1024 && r.vec.every(x => x === 0.25)));
});

test('editing one member reuses unchanged chunks across updates, moves, retries and cleanup', async t => {
  const { env, st, writes, values } = snapshotFixture();
  let now = Date.UTC(2026, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const originals = largeDirectory();
  assert.ok(Buffer.byteLength(JSON.stringify(originals)) > kvValueLimit);
  await seedRegistry(st, originals);
  const chunksWrittenSince = index => writes.slice(index).filter(w => w.key.startsWith(chunkPrefix));
  await dirPublish(st, env);
  const initial = chunksWrittenSince(0);
  assert.ok(initial.length > 3);
  const memberIndex = 3;
  const member = originals[memberIndex];
  const firstKey = initial.find(w => JSON.parse(values.get(w.key)).some(row => row.handle === member.handle)).key;
  const lastHandle = originals.at(-1).handle;
  const lastKey = initial.find(w => JSON.parse(values.get(w.key)).some(row => row.handle === lastHandle)).key;
  assert.notEqual(firstKey, lastKey);
  const middle = initial.filter(w => w.key !== firstKey && w.key !== lastKey);

  const updated = { ...member, name: '修改后的成员' };
  const afterEdit = originals.with(memberIndex, updated);
  now += 60_000;
  await st.put('dr:' + member.handle, updated);
  const beforeEdit = writes.length;
  await dirPublish(st, env);
  assert.equal(chunksWrittenSince(beforeEdit).length, 1, 'one in-place change must write only its new chunk');
  assert.deepEqual(await readDirectorySnapshot(env), afterEdit);
  // Once the registry has published v2, an env rollback cannot strand its readers on a stale v1 value.
  env.DIR_CHUNK_PUBLISH = 'off';
  now += 60_000;
  const manifestBeforeUnchanged = values.get('dir:full:manifest');
  const beforeUnchanged = writes.length;
  await dirPublish(st, env);
  assert.equal(chunksWrittenSince(beforeUnchanged).length, 0);
  assert.equal(values.get('dir:full:manifest'), manifestBeforeUnchanged);
  const changedKey = chunksWrittenSince(beforeEdit)[0].key;
  const changedPayload = values.get(changedKey);
  values.delete(changedKey);
  assert.deepEqual(await readDirectorySnapshot(env), originals);
  values.set(changedKey, changedPayload);
  assert.deepEqual(await readDirectorySnapshot(env), afterEdit);

  // A real registry upsert moves the member to the end. Interrupt it after the
  // changed chunks were stored but before their manifest can be published.
  const moved = { ...updated, name: '移至末尾' };
  now += 60_000;
  const afterMove = afterEdit.filter(row => row.handle !== member.handle).concat(moved);
  const beforeMove = writes.length;
  env.RL.beforePut = async key => {
    if (key !== 'dir:full:manifest') return;
    assert.deepEqual(await readDirectorySnapshot(env), afterEdit);
    throw new Error('fixture move manifest unavailable');
  };
  await assert.rejects(upsertDirectoryNow(env, moved, null, st), /fixture move manifest unavailable/);
  const moveChunks = chunksWrittenSince(beforeMove);
  assert.equal(moveChunks.length, 2, 'only the original and destination chunks should change');
  assert.deepEqual(await readDirectorySnapshot(env), afterEdit);
  delete env.RL.beforePut;
  now += 60_000;
  await upsertDirectoryNow(env, moved, null, st);
  assert.deepEqual(await readDirectorySnapshot(env), afterMove);

  // The original generation can be collected now. The middle chunks from it
  // must remain available as long as either visible generation uses them.
  now += 25 * 60 * 60 * 1000;
  const latest = { ...moved, name: '最后一次修改' };
  await st.put('dr:' + member.handle, latest);
  const beforeCleanup = writes.length;
  await dirPublish(st, env);
  assert.equal(values.has(firstKey), false, 'the replaced original chunk was collected');
  for (const { key } of middle) assert.ok(values.has(key), 'a shared live chunk was collected');
  assert.deepEqual(await readDirectorySnapshot(env), afterMove.with(-1, latest));
  const latestWrites = chunksWrittenSince(beforeCleanup);
  assert.equal(latestWrites.length, 1);
  values.delete(latestWrites[0].key);
  assert.deepEqual(await readDirectorySnapshot(env), afterMove);
  t.diagnostic(`${initial.length} initial chunks, 1 write for an in-place edit, 0 for unchanged rows, ${moveChunks.length} for moving to the end`);
});

test('a shared chunk becomes collectible only after its last referenced generation has retired', async t => {
  const { env, st, writes, values } = snapshotFixture();
  let now = Date.UTC(2026, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const rows = Array.from({ length: 40 }, (_, i) => ({
    handle: 'fixture-' + i, name: 'Initial', blurb: '测'.repeat(24000),
  }));
  await seedRegistry(st, rows);
  await dirPublish(st, env);
  const chunks = writes.filter(w => w.key.startsWith(chunkPrefix));
  assert.ok(chunks.length > 1);
  const oldKey = chunks[0].key;
  const edit = async (index, name) => {
    now += 60_000;
    rows[index] = { ...rows[index], name };
    await st.put('dr:' + rows[index].handle, rows[index]);
    await dirPublish(st, env);
  };
  // The old first chunk outlives the generation that originally wrote it.
  await edit(39, 'v2');
  await edit(39, 'v3');
  now += 25 * 60 * 60 * 1000;
  await edit(39, 'v4');
  assert.ok(values.has(oldKey));
  await edit(0, 'first replacement'); // Previous generation still points at oldKey.
  await edit(0, 'second replacement'); // Its last reader's grace period starts here.
  assert.ok(values.has(oldKey));
  now += 25 * 60 * 60 * 1000;
  for (let i = 0; i < 6 && values.has(oldKey); i++) await edit(39, 'cleanup-' + i);
  assert.equal(values.has(oldKey), false);
  assert.deepEqual(await readDirectorySnapshot(env), rows);
});
