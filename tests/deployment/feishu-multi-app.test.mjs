// More than one Feishu app (11-30: instagent's "a network" beside AIE Shanghai's): each app's events come to its own
// path with its own verify token, its chats carry im.app, and what is sent to them goes with that app's token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handlesLoad } from '../../relink-relay/live/handles.js';
import { feishuApp, feishuAppKeys, feishuBind, feishuText, withFeishuApp } from '../../relink-relay/live/instant/feishu.js';
import { feishuWebhook } from '../../relink-relay/live/instant/feishu-webhook.js';
import { instantRouteDefinitions } from '../../relink-relay/live/instant/http-routes.js';

const base = () => ({
  FEISHU_BASE: 'https://fixture.test',
  FEISHU_APP_ID: 'cli_aie', FEISHU_APP_SECRET: 'aie-secret', FEISHU_VERIFY_TOKEN: 'aie-verify',
  FEISHU_APPS: 'instagent',
  FEISHU_APP_ID_INSTAGENT: 'cli_inst', FEISHU_APP_SECRET_INSTAGENT: 'inst-secret', FEISHU_VERIFY_TOKEN_INSTAGENT: 'inst-verify',
});
const json = (body, status = 200) => Response.json(body, { status });

test('the default app is the one it was; another app only when listed, with its own values', () => {
  const env = base();
  assert.deepEqual(feishuAppKeys(env), ['instagent']);
  assert.equal(feishuApp(env).id, 'cli_aie');
  assert.equal(feishuApp(env, 'instagent').id, 'cli_inst');
  assert.equal(feishuApp(env, 'instagent').verify, 'inst-verify');
  assert.equal(feishuApp(env, 'other'), null);
});

test('a chat of another app is sent to with that app\'s own token; the default app\'s chats as before', async (t) => {
  const values = new Map([['handles', { shown: {} }]]);
  const env = { ...base(), RL: { get: async (k) => values.get(k) ?? null, put: async (k, v) => values.set(k, v), delete: async (k) => values.delete(k) } };
  await handlesLoad(env, true);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/tenant_access_token/internal')) {
      const b = JSON.parse(options.body);
      return Response.json({ tenant_access_token: `tok-${b.app_id}-${b.app_secret}`, expire: 7200 });
    }
    calls.push({ path, auth: options.headers.Authorization });
    return Response.json({ data: { message_id: 'm' } });
  });
  await feishuText(env, { kind: 'feishu', chat: 'oc_new', app: 'instagent' }, 'hello');
  await feishuText(env, { kind: 'feishu', chat: 'oc_aie' }, 'hello');
  assert.equal(calls[0].auth, 'Bearer tok-cli_inst-inst-secret');
  assert.equal(calls[1].auth, 'Bearer tok-cli_aie-aie-secret');
  assert.equal(values.get('feishu:tat:instagent'), 'tok-cli_inst-inst-secret');
  assert.equal(values.get('feishu:tat'), 'tok-cli_aie-aie-secret');
});

test('an event of another app is checked with that app\'s verify token, at its own path only', async () => {
  const env = base();
  const deps = { json };
  const ask = (token, key) => feishuWebhook(new Request('https://relay/feishu', { method: 'POST', body: JSON.stringify({ type: 'url_verification', token, challenge: 'c1' }) }), env, {}, deps, key);
  assert.equal((await ask('inst-verify', 'instagent')).status, 200);
  assert.equal((await (await ask('inst-verify', 'instagent')).json()).challenge, 'c1');
  assert.equal((await ask('aie-verify', 'instagent')).status, 401);
  assert.equal((await ask('aie-verify', '')).status, 200);
  assert.equal((await ask('inst-verify', '')).status, 401);
  assert.equal((await ask('inst-verify', 'other')).status, 404);
  // another app's message at its path with someone else's app id is refused
  const r = await feishuWebhook(new Request('https://relay/feishu/instagent', { method: 'POST', body: JSON.stringify({ schema: '2.0', header: { token: 'inst-verify', app_id: 'cli_aie', event_type: 'im.message.receive_v1' }, event: {} }) }), env, {}, deps, 'instagent');
  assert.equal(r.status, 401);
});

test('a chat of another app carries its key and is bound in that app\'s own scope', () => {
  const env = base();
  const im = withFeishuApp('instagent', () => feishuBind(env, { kind: 'feishu', chat: 'oc_1' }, { tenant_key: 't1' }, 'ou_1'));
  assert.equal(im.app, 'instagent');
  assert.deepEqual(im.bindingContext, { provider: 'feishu', scope: 'cli_inst:t1', subject: 'ou_1' });
  const aie = feishuBind(env, { kind: 'feishu', chat: 'oc_2' }, { tenant_key: 't1' }, 'ou_2');
  assert.equal('app' in aie, false);
  assert.equal(aie.bindingContext.scope, 'cli_aie:t1');
});

test('/feishu/<key> is its own route; /feishu stays the default app', () => {
  const route = instantRouteDefinitions.find((r) => r.id === 'channel.feishu.app');
  assert.deepEqual(route.match(new URL('https://relay/feishu/instagent')), { app: 'instagent' });
  assert.equal(route.match(new URL('https://relay/feishu')), null);
  assert.equal(route.auth, 'forwarded-channel');
});

test('the relay keeps the app of a Feishu chat and sends from it; another app joins the default event', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /\.\.\.\(ch === "feishu" \|\| ch === "dingtalk"\) && im\.app \? \{ app: im\.app \} : \{\}/);
  assert.doesNotMatch(src, /\{ kind: "feishu", chat: me\.chat \}/);
  assert.match(src, /withFeishuApp\(m\.im\.app \|\| "", \(\) => this\.imTurnRun\(m\)\)/);
  assert.doesNotMatch(src, /scope: `\$\{env\.FEISHU_APP_ID\}/);
  const keys = readFileSync(new URL('../../relink-relay/live/instant/test-env-keys.js', import.meta.url), 'utf8');
  assert.match(keys, /'FEISHU_VERIFY_TOKEN_INSTAGENT'/);
});

test('an app whose chats live in the test environment hands every event on there, as it came, after its own checks', async () => {
  const env = { ...base(), FEISHU_APP_ENV_INSTAGENT: 'staging', STAGING: {} };
  const fwd = [];
  const deps = { json, staging: { forward: async (e, path, raw) => (fwd.push({ path, raw }), json({ ok: true })) } };
  const body = JSON.stringify({ schema: '2.0', header: { token: 'inst-verify', app_id: 'cli_inst', event_type: 'im.message.receive_v1' }, event: {} });
  const r = await feishuWebhook(new Request('https://relay/feishu/instagent', { method: 'POST', body }), env, {}, deps, 'instagent');
  assert.equal(r.status, 200);
  assert.deepEqual(fwd, [{ path: '/feishu/instagent', raw: body }]);
  // its URL check is still answered here, and a wrong token never goes on
  const v = await feishuWebhook(new Request('https://relay/feishu/instagent', { method: 'POST', body: JSON.stringify({ type: 'url_verification', token: 'inst-verify', challenge: 'c2' }) }), env, {}, deps, 'instagent');
  assert.equal((await v.json()).challenge, 'c2');
  const bad = await feishuWebhook(new Request('https://relay/feishu/instagent', { method: 'POST', body: body.replace('inst-verify', 'nope') }), env, {}, deps, 'instagent');
  assert.equal(bad.status, 401);
  assert.equal(fwd.length, 1);
});

test('since www.neu.rip runs on production, a network\'s Feishu chats run there too; a test contact\'s still go to the test environment', async () => {
  const toml = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
  const appEnv = toml.match(/^FEISHU_APP_ENV_INSTAGENT = "([^"]+)"$/m)?.[1];
  assert.equal(appEnv, 'production', 'the deploy must overwrite any retained app-wide staging setting');
  const values = new Map([['testenv:feishu:ou_test', '1']]);
  const env = { ...base(), FEISHU_APP_ENV_INSTAGENT: appEnv, STAGING: {}, RL: { get: async (k) => values.get(k) ?? null, put: async () => {}, delete: async () => {} } };
  const fwd = [];
  const deps = { json, staging: { forward: async (e, path, raw) => (fwd.push({ path, raw }), json({ ok: true })) } };
  const reaction = (who) => JSON.stringify({ schema: '2.0', header: { token: 'inst-verify', app_id: 'cli_inst', event_type: 'im.message.reaction.created_v1' }, event: { message_id: 'm1', reaction_type: { emoji_type: 'OK' }, operator_type: 'user', user_id: { open_id: who } } });
  // someone on production: handled here, nothing handed on
  assert.equal((await feishuWebhook(new Request('https://relay/feishu/instagent', { method: 'POST', body: reaction('ou_real') }), env, {}, deps, 'instagent')).status, 200);
  assert.equal(fwd.length, 0);
  // a test contact: handed on as it came, at the same app's own path
  const raw = reaction('ou_test');
  await feishuWebhook(new Request('https://relay/feishu/instagent', { method: 'POST', body: raw }), env, {}, deps, 'instagent');
  assert.deepEqual(fwd, [{ path: '/feishu/instagent', raw }]);
});

test('another Feishu app never takes AIE Shanghai\'s channel setup; its names are asked with its own token', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /const cfg = own \|\| \(other \? null : await this\.env\.RL\.get\(`imcfg:\$\{kind\}`/);
  assert.match(src, /imName\(env, kind, who, kind === "feishu" \? im\.app \|\| "" : ""\)/);
  assert.match(src, /user_id_type=open_id`, \{\}, app\)/);
});
