import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnvKeyLoader, TESTENV_KEYS, wxkfTransport, WXKF_TRANSPORT_HEADER } from '../../relink-relay/live/instant/test-env-keys.js';
import { wxkfApi } from '../../relink-relay/live/instant/wxkf.js';

test('warm staging checks production again after a staged-first rollout', async () => {
  let time = 0, ready = false, requests = 0;
  const load = createTestEnvKeyLoader(() => time);
  const env = { RELAY_ENV: 'staging', TESTENV_KEY: 'fixture-forward', FEISHU_APP_ID: 'already-loaded', PROD: { async fetch(req) {
    assert.equal(req.url, 'https://relay/testenv/keys');
    requests++;
    return ready ? Response.json({ WXKF_API_BASE: 'https://proxy.fixture.example', WXKF_PROXY_KEY: 'fixture-proxy' }, { headers: { [WXKF_TRANSPORT_HEADER]: '1' } })
      : Response.json({ WXKF_CORPID: 'fixture-corp' });
  } } };
  await assert.rejects(wxkfTransport(env, load), /transport unavailable/);
  ready = true;
  await assert.rejects(wxkfTransport(env, load), /transport unavailable/);
  assert.equal(requests, 1);
  time += 60_001;
  assert.deepEqual(await wxkfTransport(env, load), { base: 'https://proxy.fixture.example', proxyKey: 'fixture-proxy' });
  assert.deepEqual(await wxkfTransport(env, load), { base: 'https://proxy.fixture.example', proxyKey: 'fixture-proxy' });
  assert.equal(requests, 2);
  for (const key of ['WXKF_API_BASE', 'WXKF_PROXY_KEY', 'WXKF_CORPID', 'LOOP_API_KEY']) assert.ok(TESTENV_KEYS.includes(key));
});

test('borrowed WeChat traffic uses the proxy on actual API calls and keeps production direct behavior', async t => {
  const env = { RELAY_ENV: 'staging', TESTENV_KEY: 'fixture-forward', RL: { get: async () => 'fixture-cached-token' },
    PROD: { fetch: async () => Response.json({ WXKF_API_BASE: 'https://proxy.fixture.example', WXKF_PROXY_KEY: 'fixture-proxy' }) } };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    requests.push({ origin: new URL(input).origin, proxy: options.headers['x-proxy-key'] });
    return Response.json({ errcode: 0 });
  });
  await wxkfApi(env, 'kf/send_msg', {});
  await wxkfApi({ RL: env.RL }, 'kf/send_msg', {});
  assert.deepEqual(requests, [{ origin: 'https://proxy.fixture.example', proxy: 'fixture-proxy' }, { origin: 'https://qyapi.weixin.qq.com', proxy: undefined }]);
});

test('production can explicitly advertise direct transport without leaking a proxy key', async () => {
  const env = { RELAY_ENV: 'staging', TESTENV_KEY: 'fixture-forward', WXKF_PROXY_KEY: 'not-for-direct', PROD: {} };
  const load = async () => ({ keys: {}, transportKnown: true });
  assert.deepEqual(await wxkfTransport(env, load), { base: 'https://qyapi.weixin.qq.com', proxyKey: undefined });
});

test('staging with a production binding never guesses direct transport when auth is missing', async () => {
  const env = { RELAY_ENV: 'staging', PROD: {} };
  await assert.rejects(wxkfTransport(env, () => assert.fail('missing service key')), /transport unavailable/);
});

test('staging asks production once every few minutes, keeps the last keys when an ask fails, and waits before asking again', async () => {
  let time = 0, requests = 0, up = true;
  const load = createTestEnvKeyLoader(() => time);
  const env = { RELAY_ENV: 'staging', TESTENV_KEY: 'fixture-forward', PROD: { async fetch() {
    requests++;
    return up ? Response.json({ WXKF_API_BASE: 'https://proxy.fixture.example', FEISHU_APP_ID: 'fixture-app' }, { headers: { [WXKF_TRANSPORT_HEADER]: '1' } }) : new Response('down', { status: 503 });
  } } };
  for (let i = 0; i < 50; i++) assert.equal((await load(env)).keys.FEISHU_APP_ID, 'fixture-app');
  assert.equal(requests, 1);
  time += 299_000;
  await load(env);
  assert.equal(requests, 1);
  // past five minutes, production is down: the last keys go on, and it is asked again only after 30 s
  up = false; time += 2_000;
  assert.equal((await load(env)).keys.FEISHU_APP_ID, 'fixture-app');
  for (let i = 0; i < 20; i++) await load(env);
  assert.equal(requests, 2);
  up = true; time += 30_001;
  await load(env);
  assert.equal(requests, 3);
});

test('with no keys yet, a failed ask is not repeated on every request', async () => {
  let time = 0, requests = 0;
  const load = createTestEnvKeyLoader(() => time);
  const env = { RELAY_ENV: 'staging', TESTENV_KEY: 'fixture-forward', PROD: { async fetch() { requests++; throw new Error('unreachable'); } } };
  for (let i = 0; i < 20; i++) assert.equal(await load(env), null);
  assert.equal(requests, 1);
  time += 30_001;
  await load(env);
  assert.equal(requests, 2);
});
