import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const key = 'mk_' + 'c'.repeat(24);
test('real MCP HTTP lists and executes owner scene tool with real SQLite; unknown/unowned keys cannot write', async t => {
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/mcp-scene-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    kvNamespaces: ['RL'], bindings: { SCENE_PAGES: 'on' },
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true }, IDENTITY: { className: 'IdentityRegistry', useSQLite: true }, RATE: { className: 'RateCount', useSQLite: true } },
    outboundService: async () => new Response(null, { status: 503 }),
  });
  t.after(() => runtime.dispose());
  const kv = await runtime.getKVNamespace('RL');
  await kv.put(`mcpkey:${key}`, JSON.stringify({ handle: 'fixture-alice', contact: 'web-mfixture' }));
  await runtime.dispatchFetch('https://relay.test/__fixture/seed');
  const rpc = (method, params, k = key) => runtime.dispatchFetch(`https://relay.test/mcp/${k}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const list = await (await rpc('tools/list')).json();
  assert.equal(list.result.tools.length, 7);
  assert.ok(list.result.tools.some(x => x.name === 'and_bot_update_scene'));
  const result = await (await rpc('tools/call', { name: 'and_bot_update_scene', arguments: { prompt: 'Blue stars, no text' } })).json();
  assert.equal(result.result.isError, undefined, JSON.stringify(result));
  const saved = await (await runtime.dispatchFetch('https://relay.test/__fixture/profile')).json();
  assert.equal(saved.look.template, 'stars'); assert.equal(saved.look.bg, '#051020'); assert.equal(saved.look_auto, false);
  assert.equal((await rpc('tools/list', {}, 'mk_' + 'd'.repeat(24))).status, 404);
  await kv.put(`mcpkey:${key}`, JSON.stringify({ contact: 'web-mfixture' }));
  const denied = await (await rpc('tools/call', { name: 'and_bot_update_scene', arguments: { prompt: 'red' } })).json();
  assert.equal(denied.result.isError, true);
  assert.deepEqual(await (await runtime.dispatchFetch('https://relay.test/__fixture/profile')).json(), saved);
});
