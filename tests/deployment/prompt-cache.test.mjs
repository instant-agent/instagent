// Prompt caching (11-25, the user: "提示词当然缓存啊"): the relay asks for it under PROMPT_CACHE, and bio-proxy marks the
// system prompt as a Bedrock cache breakpoint and prices cached tokens as such.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from '../../bio/worker/node_modules/esbuild/lib/main.js';

const src = fileURLToPath(new URL('../../bio/worker/src/model-gateway.ts', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'pc-'));
const stub = join(dir, 'cf.mjs');
writeFileSync(stub, 'export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }\n');
const out = join(dir, 'gw.mjs');
buildSync({ entryPoints: [src], bundle: true, format: 'esm', platform: 'neutral', external: ['node:async_hooks'], outfile: out, alias: { 'cloudflare:workers': stub }, logLevel: 'silent' });
const { LLM } = await import(out);
const gw = new LLM({}, {});
const model = Object.keys(LLM.BEDROCK)[0];

test('with cache: true the system prompt is one block marked as a cache breakpoint', async () => {
  const b = await gw.toAnthropic({ model, cache: true, messages: [{ role: 'system', content: 'fixed rules' }, { role: 'user', content: 'hi' }] });
  assert.deepEqual(b.system, [{ type: 'text', text: 'fixed rules', cache_control: { type: 'ephemeral' } }]);
});

test('without it the system prompt stays a string, as before', async () => {
  const b = await gw.toAnthropic({ model, messages: [{ role: 'system', content: 'fixed rules' }, { role: 'user', content: 'hi' }] });
  assert.equal(b.system, 'fixed rules');
});

test('a forced tool still reaches the model when the system prompt is cached', async () => {
  const b = await gw.toAnthropic({ model, cache: true, tool_choice: 'required', messages: [{ role: 'system', content: 'rules' }, { role: 'user', content: 'hi' }] }, [{ function: { name: 't', parameters: { type: 'object', properties: {} } } }]);
  assert.equal(b.system[0].cache_control.type, 'ephemeral');
  assert.match(b.system[0].text, /Call one of the tools now/);
});

test('the relay asks for caching only under PROMPT_CACHE, on in both', () => {
  const mc = readFileSync(new URL('../../relink-relay/live/model-client.js', import.meta.url), 'utf8');
  assert.ok(mc.includes('...env.PROMPT_CACHE === "on" ? { cache: true } : {}'));
  const stg = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8');
  assert.match(stg, /^PROMPT_CACHE = "on"$/m);
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8'), /^PROMPT_CACHE = "on"$/m);
});
