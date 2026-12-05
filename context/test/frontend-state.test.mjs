import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, requestJSON, errorReference, retryAfterSeconds, phaseOf, policyOf, statusLabel, footerOf, singleFlight, createPoller, uploadCounts, runUploads } from '../site/join/state.mjs';

const state = (status, meta = {}) => ({ meta, items: [{ iid: '1', kind: 'text', status, chars: 25 }], sum: { chars: 25 } });
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test('waiting and unknown item states have a safe visible label', () => {
  assert.equal(statusLabel('waiting'), '等待补读');
  assert.equal(statusLabel('new-server-status'), '正在同步状态');
  assert.equal(phaseOf(state('waiting')), 'processing');
  assert.equal(policyOf(state('waiting')).submit, false);
  assert.equal(policyOf(state('waiting')).confirm, false);
});

test('both HTTP errors and legacy 200 business errors reject requests', async () => {
  await assert.rejects(requestJSON('/text', {}, { fetchImpl: async () => new Response(JSON.stringify({ error: 'too_long' })) }), { code: 'too_long' });
  await assert.rejects(requestJSON('/file', {}, { fetchImpl: async () => new Response(JSON.stringify({ error: 'server' }), { status: 500 }) }), { code: 'server', status: 500 });
});

test('error references survive invalid JSON and malformed body IDs fall back to valid response headers', async () => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  for (const response of [Response.json({ error: 'server', request_id: '<script>unsafe</script>' }, { status: 503, headers: { 'x-request-id': requestId } }), new Response('upstream private diagnostic', { status: 502, headers: { 'x-request-id': requestId } })]) {
    await assert.rejects(requestJSON('/test', {}, { fetchImpl: async () => response }), error => {
      assert.equal(error.requestId, requestId);
      assert.equal(errorReference(error), `错误编号: ${requestId}`);
      assert.equal(errorReference(error, false), `Error reference: ${requestId}`);
      return true;
    });
  }
  assert.equal(errorReference({ requestId: '<script>unsafe</script>' }), '');
  assert.equal(errorReference({}), '');
});

test('a malformed write result stays uncertain and native network diagnostics are not exposed', async () => {
  await assert.rejects(requestJSON('/save', { method: 'POST' }, { fetchImpl: async () => new Response('not JSON') }), { code: 'invalid_response', uncertain: true });
  await assert.rejects(requestJSON('/save', {}, { fetchImpl: async () => { throw new Error('secret-token-in-native-network-error'); } }), error => {
    assert.equal(error.code, 'network'); assert.equal(error.uncertain, true);
    assert.doesNotMatch(error.message, /secret-token/); return true;
  });
  assert.deepEqual(await requestJSON('/read', {}, { fetchImpl: async () => Response.json({ ok: true, data: 1 }) }), { ok: true, data: 1 });
});

test('body-read timeout and network interruption preserve the response reference', async () => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  await assert.rejects(requestJSON('/read', {}, { timeout: 5, fetchImpl: async (_url, { signal }) => ({ status: 200, headers: new Headers({ 'x-request-id': requestId }), async json() { return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))); } }) }), { code: 'timeout', requestId, uncertain: true });
  await assert.rejects(requestJSON('/read', {}, { fetchImpl: async () => ({ status: 200, headers: new Headers({ 'x-request-id': requestId }), async json() { throw new TypeError('private-body-stream-error'); } }) }), { code: 'network', requestId, uncertain: true });
});

test('client timeout is marked uncertain rather than a confirmed server failure', async () => {
  await assert.rejects(requestJSON('/text', {}, { timeout: 5, fetchImpl: (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) }), { code: 'timeout', uncertain: true });
});

test('singleFlight claims its lock synchronously before task execution', async () => {
  const flight = singleFlight(); let calls = 0, release;
  const task = () => { calls++; return new Promise(resolve => { release = resolve; }); };
  const first = flight.run('text', task), second = flight.run('text', task);
  assert.equal(first, second); assert.equal(flight.has('text'), true);
  await flush(); assert.equal(calls, 1); release(); await first;
  assert.equal(flight.has('text'), false);
});

test('one failed polling request schedules a retry and recovery continues', async () => {
  const timers = new Map(); let id = 0, attempts = 0, errors = 0, data = 0;
  const poller = createPoller({
    read: async () => { attempts++; if (attempts === 2) throw new Error('offline'); return state('reading'); },
    onData: () => { data++; }, onError: () => { errors++; }, active: () => true,
    schedule: (fn, delay) => { timers.set(++id, { fn, delay }); return id; }, cancel: key => timers.delete(key),
  });
  await poller.refresh(); assert.equal(timers.size, 1);
  const next = [...timers.values()][0]; timers.clear(); await next.fn();
  assert.equal(errors, 1); assert.equal(timers.size, 1); assert.equal([...timers.values()][0].delay, 2000);
  const retry = [...timers.values()][0]; timers.clear(); await retry.fn();
  assert.equal(data, 2); assert.equal([...timers.values()][0].delay, 1500); poller.stop();
});

test('Retry-After supports seconds and HTTP dates without retrying before the server deadline', async () => {
  const time = Date.parse('2026-10-31T08:00:00Z');
  assert.equal(retryAfterSeconds('60', time), 60);
  assert.equal(retryAfterSeconds('Sat, 31 Oct 2026 08:02:00 GMT', time), 120);
  assert.equal(retryAfterSeconds('invalid', time), 0);
  let clock = time, calls = 0, timer;
  const poller = createPoller({
    read: async () => { if (++calls === 1) throw new ApiError('too_many', 'too_many', { status: 429, retryAfter: 60 }); return {}; },
    onData() {}, onError() {}, active: () => false, now: () => clock,
    schedule: (fn, delay) => { timer = { fn, delay }; return 1; }, cancel() { timer = undefined; },
  });
  await poller.refresh(); assert.equal(timer.delay, 60000);
  clock += 1000; await poller.refresh(); assert.equal(calls, 1); assert.equal(timer.delay, 59000);
  clock += 59000; await timer.fn(); assert.equal(calls, 2); poller.stop();
});

test('request errors retain an HTTP-date Retry-After as a positive cooldown', async () => {
  const future = new Date(Date.now() + 120000).toUTCString();
  await assert.rejects(requestJSON('/draft', {}, { fetchImpl: async () => new Response(JSON.stringify({ error: 'too_many' }), { status: 429, headers: { 'retry-after': future } }) }), error => error.status === 429 && error.retryAfter >= 119 && error.retryAfter <= 120);
});

test('poller has one active request and also recovers from a synchronous read exception', async () => {
  let fail = true, calls = 0; const timers = [];
  const poller = createPoller({ read: () => { calls++; if (fail) throw new Error('sync'); return Promise.resolve({}); }, onData() {}, onError() {}, active: () => false, schedule: fn => { timers.push(fn); return timers.length; }, cancel() {} });
  await Promise.all([poller.refresh(), poller.refresh()]);
  assert.equal(calls, 1); assert.equal(poller.running, false); assert.equal(timers.length, 1);
  fail = false; await poller.refresh(); assert.equal(calls, 2); poller.stop();
});

test('upload worker pool runs at most three jobs and never counts failed requests as success', async () => {
  const jobs = Array.from({ length: 6 }, (_, id) => ({ id, status: 'queued' }));
  let active = 0, maximum = 0;
  await runUploads(jobs, 3, async job => {
    active++; maximum = Math.max(maximum, active); await new Promise(resolve => setTimeout(resolve, 2)); active--;
    if (job.id === 2) throw new Error('HTTP 500');
  });
  assert.equal(maximum, 3);
  assert.deepEqual(uploadCounts(jobs), { total: 6, active: 0, queued: 0, success: 5, failed: 1, cancelled: 0 });
  assert.equal(jobs[2].error, 'HTTP 500');
});

test('a late upload response never revives a job cancelled while transferring', async () => {
  const jobs = [{ status: 'queued' }]; let release;
  const running = runUploads(jobs, 3, () => new Promise(resolve => { release = resolve; }));
  assert.equal(jobs[0].status, 'uploading'); jobs[0].status = 'cancelled'; release(); await running;
  assert.equal(jobs[0].status, 'cancelled'); assert.equal(uploadCounts(jobs).success, 0);
});

test('completed and failed builds never re-enable Next or identity confirmation', () => {
  for (const phase of ['completed', 'completed_with_warnings', 'failed', 'building', 'confirming']) {
    const data = { ...state('done'), phase };
    assert.equal(footerOf(data).hidden, true, phase);
    assert.equal(policyOf(data).confirm, false, phase);
    assert.equal(policyOf(data).submit, false, phase);
  }
});

test('failed materials must be resolved before confirming and waiting can be replaced', () => {
  assert.equal(policyOf({ items: [{ status: 'done' }, { status: 'error' }] }).confirm, false);
  assert.equal(policyOf(state('waiting')).replace, true);
});

test('an unpublished confirmation remains ready for retry in the legacy phase fallback', () => {
  const data = state('done', { confirm: { code: 'JSECRET', ready: false, until: new Date(Date.now() + 60000).toISOString() } });
  assert.equal(phaseOf(data), 'ready'); assert.equal(policyOf(data).confirm, true);
});
