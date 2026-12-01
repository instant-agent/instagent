// After npm run cloudflare:check, exercise the actual built Desk image without external reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
const exec = promisify(execFile);

test('Desk container emits JSON and preserves incoming trace without logging payloads', async t => {
  const { stdout } = await exec('docker', ['run', '--rm', '-d', '-p', '127.0.0.1::8080', 'andbot-join-desk:worker']);
  const container = stdout.trim();
  t.after(() => exec('docker', ['stop', '-t', '1', container]));
  const port = (await exec('docker', ['port', container, '8080/tcp'])).stdout.trim();
  const origin = 'http://' + port;
  await t.waitFor(async () => assert.equal((await fetch(origin + '/health')).status, 200), { timeout: 30_000 });
  const trace = randomUUID(), span = randomUUID();
  const response = await fetch(origin + '/read', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-intercontext-trace': trace, 'x-intercontext-span': span },
    body: JSON.stringify({ url: 'PRIVATE invalid URL', cookies: [{ value: 'PRIVATE token' }], site: 'x' }),
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'bad_job' });
  await t.waitFor(async () => {
    const logs = (await exec('docker', ['logs', container])).stdout;
    const records = logs.trim().split('\n').map(line => JSON.parse(line));
    const failure = records.find(r => r.event === 'desk.request.rejected' && r.trace_id === trace);
    assert.ok(failure);
    assert.equal(failure.parent_span_id, span);
    assert.equal(failure.service, 'andbot-desk');
    assert.equal(failure.status, 400);
    assert.ok(records.every(r => r.schema_version === 1));
    assert.doesNotMatch(logs, /PRIVATE|cookies|invalid URL/);
  }, { timeout: 5000 });
});
