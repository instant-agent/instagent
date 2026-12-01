import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../project-hub-mcp/worker.js';
import { BEAT_STALE, CLAIM_WAIT, CONFIRM_WAIT } from '../../project-hub-mcp/a2a.js';
import { safeBranch } from '../../project-hub-mcp/runner/claude-runner.mjs';

// 11-26, Peng: "把这台也加上吧。原则就是：这台作为优先，另外一台作为连不上的时候的 backup"
const kv = () => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [], list_complete: true }) }; };
const mk = (extra = {}) => ({ HUB: kv(), HUB_KEY: 'hubkey', A2A_KEY: 'a2a', A2A_RUNNER_KEY: 'backup-key', A2A_RUNNER_KEY_PRIMARY: 'primary-key', A2A_OWNER_ID: 'owner-1', ...extra });
const PM = 'p'.replace('p', 'a').repeat(64), BM = 'b'.repeat(64);
const call = async (env, path, key, body) => { const r = await worker.fetch(new Request('https://hub.test' + path, { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil() {} }); return r.status === 200 ? r.json() : { status: r.status }; };
const send = (env, text) => call(env, '/a2a', 'a2a', { jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { kind: 'message', role: 'user', messageId: 'm', parts: [{ kind: 'text', text }], metadata: { requester_id: 'owner-1' } } } });
const P = (env, path = '/a2a/runner/next', b = {}) => call(env, path, 'primary-key', { machine: PM, ...b });
const B = (env, path = '/a2a/runner/next', b = {}) => call(env, path, 'backup-key', { machine: BM, ...b });

test('the primary takes a task at once; the backup waits while the primary is heard from', async () => {
  const env = mk();
  await P(env); // heartbeat
  const id = (await send(env, 'make a page')).result.id;
  assert.deepEqual(await B(env), { task: null }, 'primary alive, task fresh: the backup leaves it');
  const t = await P(env);
  assert.equal(t.task.id, id);
  assert.deepEqual(await B(env, '/a2a/runner/report', { id, state: 'done', summary: 'x' }), { status: 409 }, 'the other machine cannot report it');
  assert.deepEqual(await P(env, '/a2a/runner/confirm', { id }), { ok: true });
  assert.deepEqual(await P(env, '/a2a/runner/report', { id, state: 'done', summary: 'ok', branch: `q/claude-${id}` }), { ok: true });
  assert.equal(JSON.parse(env.HUB.m.get(`ctask:${id}`)).runner, 'primary');
});

test('the backup takes it when the primary is silent, or when a task waited too long', async () => {
  const env = mk(), real = Date.now;
  try {
    let now = real(); Date.now = () => now;
    await P(env);
    const id = (await send(env, 'task one')).result.id;
    now += BEAT_STALE + 1000;
    assert.equal((await B(env)).task.id, id, 'primary not heard from for 3 minutes');
    const env2 = mk(); now = real(); Date.now = () => now;
    await P(env2);
    const first = (await send(env2, 'busy task')).result.id; assert.equal((await P(env2)).task.id, first);
    const id2 = (await send(env2, 'task two')).result.id;
    now += 60e3; await P(env2); assert.deepEqual(await B(env2), { task: null }, 'primary busy but alive, task fresh');
    now += CLAIM_WAIT; await P(env2); assert.equal((await B(env2)).task.id, id2, 'waited past 5 minutes: the backup takes it');
  } finally { Date.now = real; }
});

test('a claim nobody confirms waits again, and the other machine gets it; released by the primary goes to the backup', async () => {
  const env = mk(), real = Date.now;
  try {
    let now = real(); Date.now = () => now;
    await P(env);
    const id = (await send(env, 'task')).result.id;
    assert.equal((await P(env)).task.id, id);
    // nobody at the primary: the runner releases it
    assert.deepEqual(await P(env, '/a2a/runner/release', { id }), { ok: true });
    assert.deepEqual(await P(env), { task: null }, 'the primary does not take back what it released');
    assert.equal((await B(env)).task.id, id, 'the backup gets it at once');
    // the backup claims but never confirms: after CONFIRM_WAIT it waits again
    now += CONFIRM_WAIT + 1000;
    // the next call sweeps it back; released by both machines now, so the primary may take it again
    assert.equal((await P(env)).task.id, id);
    assert.deepEqual(JSON.parse(env.HUB.m.get(`ctask:${id}`)).released, ['primary', 'backup']);
  } finally { Date.now = real; }
});

test('each key is pinned to its own machine; a missing primary key leaves the backup as the only runner', async () => {
  const env = mk();
  await P(env); await B(env);
  assert.deepEqual(await call(env, '/a2a/runner/next', 'primary-key', { machine: BM }), { status: 403 }, 'the primary key on the backup Mac');
  assert.deepEqual(await call(env, '/a2a/runner/next', 'nope', { machine: PM }), { status: 401 });
  const solo = mk({ A2A_RUNNER_KEY_PRIMARY: undefined });
  const id = (await send(solo, 't')).result.id;
  assert.equal((await B(solo)).task.id, id, 'no primary configured: the backup takes it at once');
  // the old single pin (a2a:machine) is the backup's
  const old = mk(); old.HUB.m.set('a2a:machine', BM);
  assert.deepEqual(await call(old, '/a2a/runner/next', 'backup-key', { machine: PM }), { status: 403 });
});

test('the runner pushes only q/claude-<task id>', () => {
  assert.equal(safeBranch('abcdef1234'), 'q/claude-abcdef1234');
  for (const bad of ['', 'x', '../main', 'abc def1234', 'main:main']) assert.throws(() => safeBranch(bad));
});
