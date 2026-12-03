import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { RPC_BATCH_MAX, RPC_BODY_MAX, readRpcBody, batchError } from '../../relink-relay/live/rpc-limits.js';

// Ported from PR #5 by QiShaoXuan (10-31): MCP and A2A calls from outside are bounded. A JSON-RPC batch is at most 8
// requests (a larger one is one error and none of it runs), and a body at most 64 KB, by Content-Length and by what is
// actually read. Single initialize / tools/list / tools/call requests and small batches are as before.
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const KEY = 'mk_' + 'a'.repeat(24);
const streamed = (bytes) => new Request('https://x.test/', {
  method: 'POST', duplex: 'half',
  body: new ReadableStream({ start(c) { for (let i = 0; i < bytes; i += 4096) c.enqueue(new Uint8Array(Math.min(4096, bytes - i)).fill(32)); c.close(); } }),
});

test('the body reader stops at the cap whatever Content-Length says', async () => {
  assert.equal(RPC_BATCH_MAX, 8);
  assert.equal(RPC_BODY_MAX, 65536);
  assert.deepEqual(await readRpcBody(new Request('https://x.test/', { method: 'POST', body: '{"a":1}' })), { value: { a: 1 } });
  assert.deepEqual(await readRpcBody(new Request('https://x.test/', { method: 'POST', body: 'not json' })), { value: null });
  assert.deepEqual(await readRpcBody(new Request('https://x.test/', { method: 'POST', headers: { 'content-length': String(RPC_BODY_MAX + 1) }, body: '{}' })), { tooLarge: true });
  const noLength = streamed(RPC_BODY_MAX + 10);
  assert.equal(noLength.headers.get('content-length'), null);
  assert.deepEqual(await readRpcBody(noLength), { tooLarge: true });
  assert.deepEqual(await readRpcBody(new Request('https://x.test/', { method: 'POST', body: ' '.repeat(RPC_BODY_MAX - 2) + '{}' })), { value: {} });
});

test('a batch is one error when empty or over the cap, otherwise nothing', () => {
  assert.equal(batchError({ jsonrpc: '2.0', id: 1, method: 'ping' }), null);
  assert.equal(batchError(Array(8).fill({})), null);
  assert.equal(batchError(Array(9).fill({})).error.code, -32600);
  assert.equal(batchError(Array(9).fill({})).id, null);
  assert.equal(batchError([]).error.code, -32600);
});


test('/mcp/<key> in the worker: single calls and small batches answer, large batches and bodies do not run', async (t) => {
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/mcp-scene-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    kvNamespaces: ['RL'],
    durableObjects: {
      CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true },
      IDENTITY: { className: 'IdentityRegistry', useSQLite: true }, RATE: { className: 'RateCount', useSQLite: true },
    },
    outboundService: async () => new Response(null, { status: 503 }),
  });
  t.after(() => runtime.dispose());
  await runtime.dispatchFetch('https://relay.test/__fixture/seed');
  await (await runtime.getKVNamespace('RL')).put(`mcpkey:${KEY}`, JSON.stringify({ contact: 'web-mfixture', handle: 'fixture-alice' }));
  const post = async (body, headers = {}) => {
    const r = await runtime.dispatchFetch(`https://relay.test/mcp/${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return [r.status, r.status === 202 ? null : await r.json()];
  };
  const call = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...params ? { params } : {} });

  const [s1, init] = await post(call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } }));
  assert.equal(s1, 200);
  assert.equal(init.result.serverInfo.name, 'and.bot');
  const [, list] = await post(call(2, 'tools/list'));
  assert.ok(list.result.tools.some((x) => x.name === 'and_bot_message'));
  const [, empty] = await post(call(3, 'tools/call', { name: 'and_bot_message', arguments: { message: '' } }));
  assert.equal(empty.result.isError, true, 'tools/call still reaches the tool');
  assert.deepEqual(await post({ jsonrpc: '2.0', method: 'notifications/initialized' }), [202, null]);

  const [s8, eight] = await post(Array.from({ length: 8 }, (_, i) => call(i + 1, 'ping')));
  assert.equal(s8, 200);
  assert.deepEqual(eight.map((x) => x.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  const [s9, nine] = await post(Array.from({ length: 9 }, (_, i) => call(i + 1, 'ping')));
  assert.equal(s9, 200);
  assert.ok(!Array.isArray(nine), 'one error for the whole batch, none of it run');
  assert.deepEqual([nine.id, nine.error.code], [null, -32600]);
  assert.equal((await post([]))[1].error.code, -32600);

  const big = JSON.stringify(call(4, 'tools/call', { name: 'and_bot_message', arguments: { message: 'x'.repeat(RPC_BODY_MAX) } }));
  const [s413, tooBig] = await post(big);
  assert.equal(s413, 413);
  assert.equal(tooBig.error.code, -32600);
});
