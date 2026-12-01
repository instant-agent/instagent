// Global daily hard cap on model spend (ported from PR #5 by QiShaoXuan): the cron keeps the last 24 hours' figure in
// spend_cap, model calls and /ask are refused above SPEND_HARD_CAP_USD, and every doubtful case means no cap.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

const script = (await build({
  entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', external: ['cloudflare:*', 'node:async_hooks'],
  plugins: [{
    name: 'local-corpus',
    setup(b) {
      b.onResolve({ filter: /^\.\/file-texts$/ }, () => ({ path: 'texts', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const fileTexts = {}' }));
    },
  }],
})).outputFiles[0].text;

async function setup(t, { cap, row } = {}) {
  const mf = new Miniflare({ workers: [
    {
      name: 'caller', modules: true, compatibilityDate: '2026-06-11',
      serviceBindings: { MODELS: { name: 'bio', entrypoint: 'LLM' } },
      script: `export default { async fetch(request, env) { return Response.json(await env.MODELS.chat({ model: "anthropic/claude-sonnet-4.6", messages: [{ role: "user", content: "hi" }] })); } };`,
    },
    {
      name: 'bio', modules: true, compatibilityDate: '2026-06-11', compatibilityFlags: ['nodejs_compat'], script,
      d1Databases: ['DB'],
      bindings: { DASHSCOPE_API_KEY: 'x', ...(cap !== undefined ? { SPEND_HARD_CAP_USD: cap } : {}) },
      outboundService: () => new Response('Unexpected external call', { status: 503 }),
    },
  ] });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'bio');
  if (row) {
    await db.prepare('CREATE TABLE IF NOT EXISTS spend_cap (k TEXT PRIMARY KEY, at INTEGER, usd REAL)').run();
    await db.prepare("INSERT INTO spend_cap (k, at, usd) VALUES ('day', ?, ?)").bind(row.at, row.usd).run();
  }
  const bio = await mf.getWorker('bio');
  const ask = () => bio.fetch('https://api.and.bot/ask', {
    method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }),
  });
  const chat = async () => (await mf.dispatchFetch('https://caller.test/')).json();
  return { mf, db, ask, chat };
}

test('over the default $3000: /ask and the LLM gateway refuse', async (t) => {
  const { ask, chat } = await setup(t, { row: { at: Date.now(), usd: 3500 } });
  const r = await ask();
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /resting/);
  const c = await chat();
  assert.equal(c.ok, false);
  assert.equal(c.status, 429);
});

test('fails open: under the cap, invalid or zero cap, stale figure, no table', async (t) => {
  for (const [cap, row] of [
    [undefined, { at: Date.now(), usd: 2500 }],
    ['5000', { at: Date.now(), usd: 3500 }],
    ['nonsense', { at: Date.now(), usd: 1e9 }],
    ['0', { at: Date.now(), usd: 1e9 }],
    [undefined, { at: Date.now() - 3600e3, usd: 1e9 }],
    [undefined, undefined],
  ]) {
    const { chat } = await setup(t, { cap, row });
    const c = await chat();
    // not refused by the cap: it went on to the (fake) upstream, which answers 503
    assert.notEqual(c.status, 429, JSON.stringify({ cap, row }));
  }
});

test('the cron writes the last 24 hours into spend_cap', async (t) => {
  const { mf, db } = await setup(t);
  await db.prepare('CREATE TABLE IF NOT EXISTS usage_log (at INTEGER, via TEXT, model TEXT, tin INTEGER, tout INTEGER, cost REAL, src TEXT, est INTEGER)').run();
  await db.prepare('INSERT INTO usage_log (at, via, model, tin, tout, cost) VALUES (?, ?, ?, 0, 0, ?), (?, ?, ?, 0, 0, ?)')
    .bind(Date.now() - 60e3, 'bedrock', 'claude-sonnet-5-5', 12.5, Date.now() - 2 * 86400e3, 'bedrock', 'claude-sonnet-5-5', 999).run();
  const bio = await mf.getWorker('bio');
  await bio.scheduled({ cron: '*/10 * * * *' });
  await t.waitFor(async () => {
    const r = await db.prepare("SELECT usd, at FROM spend_cap WHERE k = 'day'").first();
    assert.equal(r.usd, 12.5);
    assert.ok(Date.now() - r.at < 60e3);
  });
});
