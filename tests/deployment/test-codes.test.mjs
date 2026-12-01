import test from 'node:test';
import assert from 'node:assert/strict';
import { TestCodes, testCodesRoute, newCode } from '../../relink-relay/live/instant/test-codes.js';

function fixture(initial = []) {
  const data = new Map(), legacy = { value: structuredClone(initial), reads: 0, writes: 0, readError: false, writeError: false };
  const storage = {
    get: async key => structuredClone(data.get(key)),
    async put(key, value) {
      for (const [name, item] of Object.entries(typeof key === 'string' ? { [key]: value } : key)) data.set(name, structuredClone(item));
    },
  };
  const kv = {
    async get() { legacy.reads++; if (legacy.readError) throw new Error('read failed'); return structuredClone(legacy.value); },
    async put(_, value) { legacy.writes++; if (legacy.writeError) throw new Error('write failed'); legacy.value = JSON.parse(value); },
  };
  return { legacy, data, kv, storage, store: new TestCodes(storage, kv) };
}

const call = (store, ...args) => testCodesRoute({}, () => ({
  manageTestCodes: (...input) => store.manage(...input),
  issueTestCodeOnce: (body, key) => store.manage('POST', null, body, key),
}), ...args);

test('old string and object codes still work; a new code persists without losing either', async () => {
  const { store, legacy } = fixture(['OLD-STRING', { code: 'OLD-AAAA', label: 'Fixture old' }]);
  assert.equal(await store.has('old-string'), true);
  const [status, made] = await call(store, 'POST', null, { label: 'Fixture tester', prefix: 'qa' });
  assert.equal(status, 201);
  assert.match(made.code, /^QA-[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(await store.has(made.code), true);
  assert.deepEqual(legacy.value, ['OLD-STRING', { code: 'OLD-AAAA', label: 'Fixture old' }, { code: made.code, label: made.label }]);
});

test('a concurrent create and revoke never restore the retired code or lose the new one', async () => {
  const old = [{ code: 'DROP-BBBB', label: 'Fixture retired' }, 'KEEP-AAAA'];
  const { store, legacy, kv, data } = fixture(old);
  const basePut = kv.put;
  let started, resume;
  const writing = new Promise(resolve => { started = resolve; }), paused = new Promise(resolve => { resume = resolve; });
  kv.put = async (...args) => {
    assert.deepEqual(data.get('testcodes:legacy-backup'), old, 'snapshot exists before KV is changed');
    started(); await paused; await basePut(...args);
  };
  const create = call(store, 'POST', null, { label: 'Fixture new' });
  await writing;
  const revoke = call(store, 'DELETE', 'DROP-BBBB');
  resume();
  const [[created, made], [removed, result]] = await Promise.all([create, revoke]);
  assert.equal(created, 201);
  assert.equal(removed, 200);
  assert.deepEqual(result, { removed: 'DROP-BBBB', count: 2 });
  assert.equal(await store.has('DROP-BBBB'), false);
  assert.equal(await store.has(made.code), true);
  assert.deepEqual(legacy.value, ['KEEP-AAAA', { code: made.code, label: made.label }]);
  assert.equal(legacy.reads, 1);
  assert.deepEqual(data.get('testcodes:legacy-backup'), old, 'later mutations leave the backup alone');
});

test('a failed compatibility write leaves a durable revoke intent and a retry completes it', async () => {
  const { store, legacy, storage, kv } = fixture(['KEEP-AAAA', 'DROP-BBBB']);
  legacy.writeError = true;
  assert.equal((await call(store, 'DELETE', 'DROP-BBBB'))[0], 503);
  const restarted = new TestCodes(storage, kv);
  assert.equal(await restarted.has('DROP-BBBB'), false);
  assert.deepEqual(legacy.value, ['KEEP-AAAA', 'DROP-BBBB']);
  legacy.writeError = false;
  assert.deepEqual(await call(restarted, 'DELETE', 'DROP-BBBB'), [200, { removed: 'DROP-BBBB', count: 1 }]);
  assert.deepEqual(legacy.value, ['KEEP-AAAA']);
  assert.equal((await call(restarted, 'DELETE', 'DROP-BBBB'))[0], 404);
});

test('retrying a pending issuance after restart returns the same code and commits it once', async () => {
  const { store, legacy, data, storage, kv } = fixture(['KEEP-AAAA']);
  const key = 'fixture-request-01', independent = 'fixture-request-02';
  legacy.writeError = true;
  assert.equal((await call(store, 'POST', null, { label: ' Fixture tester ', prefix: 'q-a' }, key))[0], 503);
  const pending = data.get('testcodes').pending, restarted = new TestCodes(storage, kv);
  assert.equal(await restarted.has(pending.code), false);
  assert.equal((await call(restarted, 'GET'))[1].syncPending, true);
  legacy.writeError = false;
  const body = { label: 'Fixture tester', prefix: 'QA' };
  const [status, other] = await call(restarted, 'POST', null, body, independent);
  assert.equal(status, 201);
  assert.notEqual(other.code, pending.code, 'equal labels and prefixes do not merge independent operations');
  assert.deepEqual(await call(new TestCodes(storage, kv), 'POST', null, body, key), [201, pending]);
  assert.equal(await restarted.has(pending.code), true);
  assert.deepEqual(legacy.value, ['KEEP-AAAA', { code: pending.code, label: 'Fixture tester' }, { code: other.code, label: other.label }]);
  assert.equal(legacy.writes, 3);
  assert.equal((await call(restarted, 'POST', null, { label: 'Different fixture' }, key))[0], 409);
  assert.equal((await call(restarted, 'DELETE', pending.code))[0], 200);
  assert.equal((await call(restarted, 'POST', null, body, key))[0], 409);
  assert.equal(await restarted.has(pending.code), false);
});

test('unreadable legacy records cannot be overwritten; staging never opens the registry', async () => {
  const down = fixture(); down.legacy.readError = true;
  for (const entry of [down, fixture({ not: 'a list' })]) {
    assert.equal((await call(entry.store, 'POST', null, { label: 'Fixture tester' }))[0], 503);
    assert.equal(entry.data.size, 0);
    assert.equal(entry.legacy.writes, 0);
  }
  const { store } = fixture();
  assert.equal((await testCodesRoute({ RELAY_ENV: 'staging' }, () => assert.fail('production only'), 'GET'))[0], 409);
  assert.equal((await call(store, 'POST', null, {}))[0], 400);
  assert.equal((await call(store, 'PUT'))[0], 405);
  assert.equal(newCode('', new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])), 'T-ABCDEFGH');
});
