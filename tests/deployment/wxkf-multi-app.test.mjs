// More than one WeChat customer-service app (12-01, the "a network" 客服 under its own self-built app): each app's
// callbacks come to its own path and are checked with its own token and key; calls for its 客服 account use its token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { wxkfApp, wxkfAppKeys, wxkfAppOfKf, wxkfApi, withWxkfApp } from '../../relink-relay/live/instant/wxkf.js';
import { wxkfWebhook } from '../../relink-relay/live/instant/wxkf-webhook.js';
import { instantRouteDefinitions } from '../../relink-relay/live/instant/http-routes.js';

const KEY_AIE = 'a'.repeat(43), KEY_NET = 'b'.repeat(43);
const base = () => ({ WXKF_CORPID: 'ww_corp', WXKF_SECRET: 'aie-secret', WXKF_TOKEN: 'aie-token', WXKF_AESKEY: KEY_AIE, WXKF_API_BASE: 'https://wx.fixture',
  WXKF_APPS: 'anetwork', WXKF_SECRET_ANETWORK: 'net-secret', WXKF_TOKEN_ANETWORK: 'net-token', WXKF_AESKEY_ANETWORK: KEY_NET, WXKF_KFIDS_ANETWORK: 'wk_net' });

test('the default app is the one it was; another only when listed; a 客服 account belongs to the app listing it', () => {
  const env = base();
  assert.deepEqual(wxkfAppKeys(env), ['anetwork']);
  assert.equal(wxkfApp(env).secret, 'aie-secret');
  assert.equal(wxkfApp(env, 'anetwork').token, 'net-token');
  assert.equal(wxkfApp(env, 'other'), null);
  assert.equal(wxkfAppOfKf(env, 'wk_net'), 'anetwork');
  assert.equal(wxkfAppOfKf(env, 'wk_aie'), '');
});

test('a call for the a network 客服 uses its own token; the default one\'s as before; a pull fixes the app for calls without open_kfid', async (t) => {
  const values = new Map();
  const env = { ...base(), RL: { get: async (k) => values.get(k) ?? null, put: async (k, v) => values.set(k, v), delete: async (k) => values.delete(k) } };
  const used = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/gettoken')) return Response.json({ access_token: `tok-${u.searchParams.get('corpsecret')}`, expires_in: 7200 });
    used.push([u.pathname.split('/cgi-bin/')[1], u.searchParams.get('access_token')]);
    return Response.json({ errcode: 0 });
  });
  await wxkfApi(env, 'kf/send_msg', { open_kfid: 'wk_net', touser: 'u', msgtype: 'text', text: { content: 'hi' } });
  await wxkfApi(env, 'kf/send_msg', { open_kfid: 'wk_aie', touser: 'u', msgtype: 'text', text: { content: 'hi' } });
  await withWxkfApp('anetwork', () => wxkfApi(env, 'kf/send_msg_on_event', { code: 'c', msgtype: 'text', text: { content: 'hi' } }));
  assert.deepEqual(used, [['kf/send_msg', 'tok-net-secret'], ['kf/send_msg', 'tok-aie-secret'], ['kf/send_msg_on_event', 'tok-net-secret']]);
  assert.equal(values.get('wxkf:at:anetwork'), 'tok-net-secret');
  assert.equal(values.get('wxkf:at'), 'tok-aie-secret');
});

// WeChat's callback encryption, for the URL check: AES-256-CBC of random16 + len + msg + corpid, 32-byte PKCS#7
async function wxEncrypt(aeskey, msg, corp) {
  const raw = Uint8Array.from(Buffer.from(aeskey + '=', 'base64'));
  const body = Buffer.concat([Buffer.alloc(16, 1), Buffer.from([0, 0, 0, Buffer.byteLength(msg)].map((x, i) => i === 3 ? x : 0)), Buffer.from(msg), Buffer.from(corp)]);
  const pad = 32 - (body.length % 32), padded = Buffer.concat([body, Buffer.alloc(pad, pad)]);
  const key = await webcrypto.subtle.importKey('raw', raw, 'AES-CBC', false, ['encrypt']);
  const ct = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-CBC', iv: raw.slice(0, 16) }, key, padded)).slice(0, padded.length);
  return Buffer.from(ct).toString('base64');
}
const sig = async (token, ts, nonce, enc) => Buffer.from(await webcrypto.subtle.digest('SHA-1', new TextEncoder().encode([token, ts, nonce, enc].sort().join('')))).toString('hex');

test('its callback URL is checked with its own token and key, at its own path only', async () => {
  const env = base();
  const echo = await wxEncrypt(KEY_NET, 'echo-123', 'ww_corp');
  const url = async (token) => `https://relay/wxkf/anetwork?msg_signature=${await sig(token, '1', 'n', echo)}&timestamp=1&nonce=n&echostr=${encodeURIComponent(echo)}`;
  const ok = await wxkfWebhook(new Request(await url('net-token')), env, {}, 'anetwork');
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), 'echo-123');
  assert.equal((await wxkfWebhook(new Request(await url('aie-token')), env, {}, 'anetwork')).status, 401);
  assert.equal((await wxkfWebhook(new Request(await url('net-token')), env, {}, 'other')).status, 404);
  const route = instantRouteDefinitions.find((r) => r.id === 'channel.wxkf.app');
  assert.deepEqual(route.match(new URL('https://relay.digiturbo.cn/wxkf/anetwork')), { app: 'anetwork' });
});

test('deployment overwrites the stale account assignment; staging borrows the app secrets', () => {
  for (const config of ['wrangler.toml', 'wrangler.staging.toml']) {
    const toml = readFileSync(new URL(`../../relink-relay/live/${config}`, import.meta.url), 'utf8');
    assert.match(toml, /^WXKF_APPS = "anetwork"$/m, config);
    assert.match(toml, /^WXKF_KFIDS_ANETWORK = ""$/m, config);
  }
  const keys = readFileSync(new URL('../../relink-relay/live/instant/test-env-keys.js', import.meta.url), 'utf8');
  assert.match(keys, /'WXKF_SECRET_ANETWORK', 'WXKF_TOKEN_ANETWORK', 'WXKF_AESKEY_ANETWORK'/);
});
