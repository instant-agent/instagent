import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { build } = require('esbuild');
const { Miniflare } = require('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));

test('native model RPC carries the caller trace and never forwards it to the provider', async (t) => {
  const capture = `const records = []; for (const level of ['log', 'warn', 'error']) console[level] = (r) => { if (r?.schema_version === 1) records.push(r); };`;
  const scripts = await Promise.all([
    `import { observeWorker, traceContext } from './relink-relay/live/observability.js';
     ${capture}
     export default observeWorker('fixture-client', { async fetch(request, env) {
       if (new URL(request.url).pathname === '/logs') return Response.json(records);
       if (new URL(request.url).pathname === '/stream') return new Response(await env.BIO_LLM.chatStream({ model: 'deepseek/deepseek-v4.1-flash', messages: [], end_marker: true }));
       const answer = await env.BIO_LLM.chat({ model: 'deepseek/deepseek-v4.1-flash', messages: [{ role: 'user', content: 'PRIVATE FIXTURE' }] });
       return Response.json({ answer, context: traceContext() });
     } });`,
    `export { LLM } from './bio/worker/src/model-gateway.ts';
     ${capture}
     export default { fetch() { return Response.json(records); } };`,
  ].map(async contents => (await build({ stdin: { contents, resolveDir: root }, bundle: true, write: false, format: 'esm', external: ['cloudflare:*', 'node:async_hooks'] })).outputFiles[0].text));
  let calls = 0;
  const runtime = new Miniflare({ workers: [
    { name: 'caller', modules: true, compatibilityDate: '2026-06-11', compatibilityFlags: ['nodejs_als'], script: scripts[0], serviceBindings: { BIO_LLM: { name: 'model', entrypoint: 'LLM' } } },
    { name: 'model', modules: true, compatibilityDate: '2026-06-11', compatibilityFlags: ['nodejs_als'], script: scripts[1], outboundService: async request => {
      calls++;
      assert.equal(request.headers.get('x-intercontext-trace'), null);
      const body = await request.json();
      if (body.stream) return new Response('data: {"choices":[{"delta":{"content":"stream fixture"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
      return Response.json({ choices: [{ message: { content: 'Fixture answer' } }], usage: { prompt_tokens: 2, completion_tokens: 3 } });
    } },
  ] });
  t.after(() => runtime.dispose());
  const response = await (await runtime.dispatchFetch('https://fixture.test/')).json();
  assert.equal(response.answer.text, 'Fixture answer');
  assert.equal(calls, 1);
  const model = await runtime.getWorker('model');
  const records = await (await model.fetch('https://fixture.test/logs')).json();
  const start = records.find(record => record.event === 'rpc.chat.started');
  assert.equal(start.trace_id, response.context.trace_id);
  assert.equal(start.parent_span_id, response.context.span_id);
  assert.equal(start.service, 'bio-proxy');
  assert.ok(records.some(record => record.event === 'rpc.chat.completed' && record.trace_id === start.trace_id));
  assert.ok(!JSON.stringify(records).includes('PRIVATE FIXTURE'));
  const streamed = await runtime.dispatchFetch('https://fixture.test/stream');
  const streamTrace = streamed.headers.get('x-trace-id');
  assert.equal(await streamed.text(), 'stream fixture\0END:stop');
  await t.waitFor(async () => {
    const after = await (await model.fetch('https://fixture.test/logs')).json();
    assert.ok(after.some(record => record.event === 'rpc.chatStream.completed' && record.trace_id === streamTrace));
  });
});
