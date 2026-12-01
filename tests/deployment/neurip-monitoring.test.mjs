import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import worker from '../../neurip-dashboard/worker.js';

const token = 'a'.repeat(43);
const request = (path, headers, method) => new Request('https://instagent.network' + path, { headers, method });
const header = { 'x-ops-token': token };

test('the existing Livehouse page links to monitoring and its API still forwards to Relay', async t => {
  const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'neurip-dashboard/worker.js',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }],
    compatibilityDate: '2026-06-11',
    outboundService(req) {
      const { pathname } = new URL(req.url);
      if (pathname === '/neurips-live') {
        return new Response('<main><h1>neu.rip livehouse</h1></main>', { headers: { 'content-type': 'text/html' } });
      }
      assert.equal(pathname, '/ops/api/neurips');
      assert.equal(req.headers.get('x-ops-token'), 'fixture-livehouse-token');
      return Response.json({ metrics: { people: 4 } });
    },
  });
  t.after(() => runtime.dispose());
  const page = await runtime.dispatchFetch('https://instagent.network/dashboard');
  assert.match(await page.text(), /<a href="\/dashboard\/ops">接口监控 →<\/a>.*neu\.rip livehouse/);
  const back = await runtime.dispatchFetch('https://instagent.network/dashboard/ops');
  assert.match(await back.text(), /<a href="\/dashboard">← Livehouse<\/a>/);
  const api = await runtime.dispatchFetch('https://instagent.network/dashboard/api', {
    headers: { 'x-ops-token': 'fixture-livehouse-token' },
  });
  assert.deepEqual(await api.json(), { metrics: { people: 4 } });
});

test('the monitoring page and its data have separate entry points', async () => {
  const page = await worker.fetch(request('/dashboard/ops'));
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.match(html, /接口监控/);
  assert.doesNotMatch(html, /dash\.cloudflare\.com/);

  const env = {
    OPS_MONITOR_TOKEN: token,
    ANALYTICS_SQL: { query() { assert.fail('unauthorized or invalid requests must not run queries'); } },
  };
  for (const headers of [undefined, { 'x-ops-token': 'z'.repeat(43) }]) {
    const response = await worker.fetch(request('/dashboard/ops/api', headers), env);
    assert.equal(response.status, 401);
  }
  const badWindow = await worker.fetch(request('/dashboard/ops/api?window=toString', header), env);
  assert.equal(badWindow.status, 400);
  const write = await worker.fetch(request('/dashboard/ops/api', header, 'POST'), env);
  assert.equal(write.status, 404);
});

test('returns aggregated Worker and edge metrics, while preserving empty and failed sources', async t => {
  t.mock.method(console, 'warn', () => {});
  const end = Math.floor(Date.now() / 3600000) * 3600000;
  const at = end - 3600000;
  const bucket = new Date(at).toISOString().slice(0, 19).replace('T', ' ');
  const env = {
    OPS_MONITOR_TOKEN: token,
    ANALYTICS_SQL: {
      async query({ query, params }) {
        assert.deepEqual(params, { from: new Date(end - 86400000).toISOString(), to: new Date(end).toISOString() });
        if (query.includes('edgeResponseStatus AS status')) return { data: [{ host: 'relay.digiturbo.cn', status: 522, count: 5 }] };
        if (query.includes('events.httpRequests')) {
          return { data: [{ host: 'relay.digiturbo.cn', bucket, requests: 12, errors: 6, timeouts: 5 }] };
        }
        if (query.includes('events.workersInvocations')) {
          if (query.includes("scriptName = 'andbot-join'")) throw new Error('temporary failure');
          const worker = query.match(/scriptName = '([^']+)'/)[1];
          return { data: [{ worker, p50_us: 12000, p95_us: 75000, p99_us: 98000 }] };
        }
        if (query.includes('queue.process.started')) return { data: [] };
        if (query.includes('channel.receipt')) return { data: [
          { worker: 'relink-relay', channel: 'loop', outcome: 'delivered', count: 10 },
          { worker: 'relink-relay', channel: 'loop', outcome: 'deferred', count: 2 },
          { worker: 'relink-relay', channel: 'dingtalk', outcome: 'unknown', count: 3 },
        ] };
        if (query.includes('build.step_result')) return { data: [{ worker: 'andbot-join', step: 'owner', outcome: 'completed', count: 7 }] };
        if (query.includes("'bio-proxy'")) return { data: [
          { event: 'rpc.bedrockStream.failed', count: 2 },
          { event: 'unrelated', count: 4 },
        ] };
        if (query.includes("attributes['http_route']")) return { data: [] };
        return { data: [
          { worker: 'andbot-join', bucket, event: 'worker.fetch.started', count: 10 },
          { worker: 'andbot-join', bucket, event: 'join.http.5xx', count: 2 },
          { worker: 'relink-relay', bucket, event: 'worker.fetch.started', count: 8 },
        ] };
      },
    },
  };
  const response = await worker.fetch(request('/dashboard/ops/api?window=24h&end=' + end, header), env);
  assert.equal(response.status, 200);
  const { sources } = await response.json();
  assert.deepEqual(sources.workers, { status: 'ok', rows: [
    { worker: 'andbot-join', at, requests: 10, errors: 2 },
    { worker: 'relink-relay', at, requests: 8, errors: 0 },
  ] });
  assert.deepEqual(sources.edge, { status: 'ok', rows: [{ host: 'relay.digiturbo.cn', at, requests: 12, errors: 6, timeouts: 5 }] });
  assert.deepEqual(sources['latency:andbot-join'], { status: 'error' });
  assert.deepEqual(sources.routes, { status: 'empty', rows: [] });
  assert.deepEqual(sources.receipts, { status: 'ok', rows: [{ worker: 'relink-relay', count: 5 }] });
  assert.equal(sources.receiptDetails.rows.length, 3);
  assert.deepEqual(sources.edgeCodes.rows, [{ host: 'relay.digiturbo.cn', status: 522, count: 5 }]);
  assert.deepEqual(sources.joinBuild.rows, [{ worker: 'andbot-join', step: 'owner', outcome: 'completed', count: 7 }]);
  assert.deepEqual(sources.bio.rows, [{ event: 'rpc.bedrockStream.failed', count: 2 }]);
  assert.deepEqual(sources['latency:relink-relay'].rows, [{ worker: 'relink-relay', p50Ms: 12, p95Ms: 75, p99Ms: 98 }]);
});
