import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { profileOf, SITES, SHORT } from '../sites.js';
import { requestIdOf, errorReference, requestJSON } from '../site/join/state.mjs';

// ported from PR #4 by QiShaoXuan: X-Request-Id on every response, one structured line per failure, nothing secret in it
const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
const logged = [];
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), profileOf, SITES, SHORT, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Headers, Blob, AbortSignal, setTimeout, clearTimeout, btoa, atob,
  console: { ...console, error: (...a) => logged.push(a.join(' ')) },
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
});
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { worker, safeError } = loadJoinWorker(context, '{ worker, safeError }');

const SECRET = 'mk_0123456789abcdef01234567';
const env = {
  // a fetched asset's headers are immutable, as on Cloudflare
  ASSETS: { fetch: async () => Response.redirect('https://lab.and.bot/join/', 302) },
  DRAFT: { idFromName: x => x, get: () => { throw new Error(`relay down https://relay.and.bot/mcp/${SECRET}?token=abc Bearer ${SECRET}`); } },
  RL: { get: async () => null, put: async () => {} },
};

test('every response carries a UUID X-Request-Id the pages accept', async (t) => {
  t.mock.method(console, 'error', record => logged.push(record));
  logged.length = 0;
  const page = await worker.fetch(new Request('https://lab.and.bot/join/'), env);
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), 'https://lab.and.bot/join/');
  assert.ok(requestIdOf(page.headers.get('x-request-id')));
  const miss = await worker.fetch(new Request('https://lab.and.bot/join/api/nothing-here'), env);
  assert.ok(requestIdOf(miss.headers.get('x-request-id')));
  assert.notEqual(miss.headers.get('x-request-id'), page.headers.get('x-request-id'));
  assert.equal(logged.length, 0, 'no failure line for a 2xx/4xx');
});

test('a throw: 500 {error, request_id}, one structured failure with the same trace, no key, query or token', async (t) => {
  t.mock.method(console, 'error', record => logged.push(record));
  logged.length = 0;
  const req = new Request(`https://lab.and.bot/join/api/draft?contact=%2B8613800000000`, { method: 'POST', headers: { 'cf-ray': '8f00aa11bb22cc33-LAX', 'x-join-token': 'tok-secret', 'content-type': 'application/json' }, body: '{"name":"T"}' });
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 500);
  const id = res.headers.get('x-request-id'), body = await res.json();
  assert.deepEqual(body, { error: 'server', request_id: id });
  assert.equal(logged.length, 1);
  const line = logged[0];
  assert.equal(line.event, 'join_request_failed');
  assert.equal(line.schema_version, 1);
  assert.equal(line.trace_id, id);
  assert.equal(res.headers.get('x-trace-id'), id);
  assert.equal(line.metadata.status, 500);
  for (const bad of [SECRET, 'token=abc', 'tok-secret', '8613800000000', 'contact=']) assert.ok(!JSON.stringify(logged).includes(bad), bad);
  // what the page shows the person
  await assert.rejects(requestJSON('/x', {}, { fetchImpl: async () => worker.fetch(req.clone(), env) }), e => errorReference(e, true).startsWith('错误编号: ') && requestIdOf(e.requestId) !== '');
});

test('safeError strips queries, bearer and mk_ keys, long tokens', () => {
  const out = safeError(new Error(`GET /mcp/${SECRET}?k=1 Bearer abc.def ${'a'.repeat(40)}`));
  assert.ok(!out.includes(SECRET) && !out.includes('k=1') && !out.includes('abc.def') && !out.includes('a'.repeat(40)), out);
});
