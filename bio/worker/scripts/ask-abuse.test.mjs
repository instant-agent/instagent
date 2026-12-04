// /ask abuse limits: CORS allowlist, body and text caps, durable hourly/daily caps
// that fail open without their Durable Object, and the /relay iframe's origin checks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

async function bundle() {
  const out = await build({
    entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
    bundle: true, write: false, format: 'esm', external: ['cloudflare:*', 'node:async_hooks'],
    plugins: [{
      name: 'local-corpus',
      setup(b) {
        b.onResolve({ filter: /^\.\/file-texts$/ }, () => ({ path: 'texts', namespace: 'fixture' }));
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const fileTexts = {}' }));
      },
    }],
  });
  return out.outputFiles[0].text;
}

function runtime(script, { rate = true, bindings = {} } = {}) {
  return new Miniflare({
    modules: true,
    compatibilityDate: '2026-06-11',
    compatibilityFlags: ['nodejs_compat'],
    script,
    d1Databases: ['DB'],
    bindings: { DASHSCOPE_API_KEY: 'x', ...bindings },
    ...(rate ? { durableObjects: { RATE: { className: 'RateCount', useSQLite: true } } } : {}),
    outboundService: () => new Response('Unexpected external call', { status: 503 }),
  });
}

// invalid messages stop /ask before any model call, after the origin, rate and size checks
const ask = (mf, { origin, ip = '203.0.113.7', body = '{"messages":[{"role":"assistant","content":"x"}]}', headers = {} } = {}) =>
  mf.dispatchFetch('https://api.and.bot/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(origin ? { origin } : {}), ...headers },
    body,
  });

test('/ask: CORS only for our own sites; no Origin (MCP, imsg-bridge) still passes', async (t) => {
  const mf = runtime(await bundle());
  t.after(() => mf.dispose());
  const configured = runtime(await bundle(), { bindings: { ALLOWED_ORIGIN_DOMAINS: 'agents.example', LOG_ENV: 'local' } });
  t.after(() => configured.dispose());
  for (const origin of ['https://agents.example', 'https://www.agents.example', 'http://localhost:8787']) {
    const r = await ask(configured, { origin, ip: '198.51.100.' + origin.length });
    assert.equal(r.status, 400, origin);
    assert.equal(r.headers.get('access-control-allow-origin'), origin);
    const pre = await configured.dispatchFetch('https://api.and.bot/ask', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), origin);
  }
  for (const origin of ['https://agents.example.evil.test', 'https://i.and.bot', 'https://neu.rip', 'https://evil.example', 'https://i.and.bot.evil.example', 'http://i.and.bot', 'null', 'https://notneu.rip']) {
    const r = await ask(mf, { origin, ip: '198.51.100.99' });
    assert.equal(r.status, 403, origin);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
    const pre = await configured.dispatchFetch('https://api.and.bot/ask', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
    assert.equal(pre.headers.get('access-control-allow-origin'), null);
  }
  const plain = await ask(mf, { ip: '198.51.100.100' });
  assert.equal(plain.status, 400);
  assert.equal(plain.headers.get('access-control-allow-origin'), null);
  const home = await mf.dispatchFetch('https://api.and.bot/', { headers: { origin: 'https://evil.example' } });
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('access-control-allow-origin'), null);
});

test('/ask: 2 MiB plain, 6 MiB with an attachment, 32k characters per message', async (t) => {
  const mf = runtime(await bundle());
  t.after(() => mf.dispose());
  const big = JSON.stringify({ messages: [{ role: 'user', content: 'a'.repeat(31_000) }], pad: 'x'.repeat(2.1 * 1024 * 1024) });
  assert.equal((await ask(mf, { body: big, ip: '192.0.2.1' })).status, 413);
  const huge = 'x'.repeat(6.5 * 1024 * 1024);
  assert.equal((await ask(mf, { body: huge, ip: '192.0.2.2' })).status, 413);
  const long = JSON.stringify({ messages: [{ role: 'user', content: 'a'.repeat(32_001) }] });
  const r = await ask(mf, { body: long, ip: '192.0.2.3' });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /too long/);
  // an image of ~3 MiB base64 passes the size check (the conversation then ends on an assistant turn: 400, no model call)
  const img = JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + 'A'.repeat(3 * 1024 * 1024) } }] }, { role: 'assistant', content: 'x' }] });
  const ri = await ask(mf, { body: img, ip: '192.0.2.4' });
  assert.equal(ri.status, 400);
  assert.equal((await ri.json()).error, 'invalid messages');
});

test('/ask: durable hourly cap per client, Workers counted by zone, admin exempt; fails open without the object', async (t) => {
  const script = await bundle();
  const mf = runtime(script, { bindings: { ASK_HOUR_CAP: '3', ASK_DAY_CAP: '100', CACHE_ADMIN_KEY: 'k' } });
  t.after(() => mf.dispose());
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await ask(mf, { ip: '203.0.113.50' })).status);
  assert.deepEqual(codes, [400, 400, 400, 429, 429]);
  const hr = await (await ask(mf, { ip: '203.0.113.50' })).json();
  assert.equal(hr.error, 'quota_exceeded');
  assert.equal(hr.window, 'hour');
  assert.equal(hr.limit, 3);
  assert.equal((await ask(mf, { ip: '203.0.113.51' })).status, 400);
  // a calling Worker (imsg-bridge) gets its own bucket, 5x the cap
  const w = [];
  for (let i = 0; i < 6; i++) w.push((await ask(mf, { ip: '203.0.113.50', headers: { 'cf-worker': 'example.workers.dev' } })).status);
  assert.deepEqual(w, [400, 400, 400, 400, 400, 400]);
  // admin (prewarm) is not held by the durable cap; prefill without a cache key stops before any model call
  assert.notEqual((await ask(mf, { ip: '203.0.113.50', headers: { 'x-admin-key': 'k' }, body: '{"messages":[{"role":"user","content":"x"}],"prefill_cache":"y","cache_key":"k"}' })).status, 429);

  const day = runtime(script, { bindings: { ASK_HOUR_CAP: '100', ASK_DAY_CAP: '2' } });
  t.after(() => day.dispose());
  assert.deepEqual([await ask(day), await ask(day)].map((r) => r.status), [400, 400]);
  // over the free daily quota: machine-readable for a paid tier later, neutral message, Retry-After
  const over = await ask(day);
  assert.equal(over.status, 429);
  const q = await over.json();
  assert.equal(q.error, 'quota_exceeded');
  assert.equal(q.quota, 'free');
  assert.equal(q.window, 'day');
  assert.equal(q.limit, 2);
  assert.equal(q.resets_at, new Date((Math.floor(Date.now() / 864e5) + 1) * 864e5).toISOString());
  assert.match(q.message, /today's question limit/);
  assert.ok(Number(over.headers.get('retry-after')) > 0);

  const open = runtime(script, { rate: false, bindings: { ASK_HOUR_CAP: '1' } });
  t.after(() => open.dispose());
  assert.deepEqual([await ask(open), await ask(open), await ask(open)].map((r) => r.status), [400, 400, 400]);
});

test('/relay: framed and answered only for our own sites', async (t) => {
  const mf = runtime(await bundle());
  t.after(() => mf.dispose());
  const r = await mf.dispatchFetch('https://api.and.bot/relay');
  const html = await r.text();
  assert.match(r.headers.get('content-security-policy') || '', /frame-ancestors 'self'(?:;|$)/);
  assert.doesNotMatch(html, /postMessage\([^)]*"\*"\)/);
  assert.match(html, /e\.source!==parent\|\|!okOrigin\(e\.origin\)/);
  // the page's own okOrigin, evaluated
  const src = html.match(/<script>([\s\S]*?)window\.addEventListener/)[1];
  const okOrigin = new Function('location', 'document', src + '; return okOrigin;')({}, {});
  assert.equal(okOrigin('https://i.and.bot'), false);
  assert.equal(okOrigin('https://www.neu.rip'), false);
  assert.equal(okOrigin('https://x.com'), false);
  assert.equal(okOrigin('https://and.bot.x.com'), false);
});

test('relay signatures: a nonce is refused on replay, also by a fresh isolate (Durable Object)', async (t) => {
  const script = await bundle();
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'bio-nonce-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const jwks = { keys: [{ kty: 'OKP', crv: 'Ed25519', x: jwk.x, kid: 'k1' }] };
  const make = () => new Miniflare({
    modules: true, compatibilityDate: '2026-06-11', compatibilityFlags: ['nodejs_compat'], script, d1Databases: ['DB'],
    bindings: { DASHSCOPE_API_KEY: 'x' },
    durableObjects: { RATE: { className: 'RateCount', useSQLite: true } },
    durableObjectsPersist: dir,
    outboundService: (req) => new URL(req.url).pathname.endsWith('/jwks.json') ? Response.json(jwks) : new Response('no', { status: 503 }),
  });
  const b64 = (u8) => Buffer.from(u8).toString('base64');
  const signed = async (mf, nonce) => {
    const body = '{"messages":[{"role":"assistant","content":"x"}]}', url = 'https://api.and.bot/ask';
    const digest = `sha-256=:${b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))))}:`;
    const comps = '("@method" "@target-uri" "content-digest")';
    const params = `;created=${Math.floor(Date.now() / 1e3)};keyid="k1";alg="ed25519";tag="andbot-relay";nonce="${nonce}"`;
    const base = `"@method": POST\n"@target-uri": ${url}\n"content-digest": ${digest}\n"@signature-params": ${comps}${params}`;
    const sig = b64(new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, new TextEncoder().encode(base))));
    const r = await mf.dispatchFetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'content-digest': digest, 'signature-input': `sig1=${comps}${params}`, signature: `sig1=:${sig}:` }, body });
    await r.text();
    return r.headers.get('x-andbot-relay');
  };
  const a = make();
  assert.equal(await signed(a, 'n-1'), 'verified');
  assert.equal(await signed(a, 'n-1'), 'invalid');
  await a.dispose();
  const b = make();
  t.after(() => b.dispose());
  assert.equal(await signed(b, 'n-1'), 'invalid');
  assert.equal(await signed(b, 'n-2'), 'verified');
});
