// More than one DingTalk app (11-30: instagent's "a network" robot beside AIE Shanghai's): each app has its own id and
// secret, its messages carry im.app, what is sent to its chats goes with its own token and robotCode, and production
// hands every message of an app whose chats live on staging to the test environment as it came.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handlesLoad } from '../../relink-relay/live/handles.js';
import { dingtalkApp, dingtalkAppKeys, dingtalkText, dingtalkPush, dtToKey } from '../../relink-relay/live/instant/dingtalk.js';
import { dingtalkIn, dingtalkGreet } from '../../relink-relay/live/instant/dingtalk-webhook.js';
import { matchInstantRoute, instantRouteGuards } from '../../relink-relay/live/instant/http-routes.js';
import { runRoute } from '../../relink-relay/live/http-routing.js';

const base = () => ({
  DINGTALK_APP_KEY: 'ding_aie', DINGTALK_APP_SECRET: 'aie-secret',
  DINGTALK_APPS: 'instagent', DINGTALK_APP_KEY_INSTAGENT: 'ding_inst', DINGTALK_APP_SECRET_INSTAGENT: 'inst-secret',
});
const kv = () => {
  const values = new Map([['handles', { shown: {} }]]);
  return { values, RL: { get: async (k, t) => { const v = values.get(k) ?? null; return t === 'json' && typeof v === 'string' ? JSON.parse(v) : v; }, put: async (k, v) => values.set(k, v), delete: async (k) => values.delete(k) } };
};

test('the default app is the one it was; another app only when listed, with its own values', () => {
  const env = { ...base(), DINGTALK_APP_ENV_INSTAGENT: 'staging' };
  assert.deepEqual(dingtalkAppKeys(env), ['instagent']);
  assert.equal(dingtalkApp(env).id, 'ding_aie');
  assert.equal(dingtalkApp(env, 'instagent').id, 'ding_inst');
  assert.equal(dingtalkApp(env, 'instagent').env, 'staging');
  assert.equal(dingtalkApp(env, 'other'), null);
  assert.equal(dtToKey('cid1'), 'dingtalk:to:cid1');
  assert.equal(dtToKey('cid1', 'instagent'), 'dingtalk:to:instagent:cid1');
});

test('a chat of another app is sent to with its own token and robotCode; the default app\'s as before', async (t) => {
  const { values, RL } = kv();
  const env = { ...base(), RL };
  await handlesLoad(env, true);
  const sends = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    if (path === '/v1.0/oauth2/accessToken') { const b = JSON.parse(options.body); return Response.json({ accessToken: `tok-${b.appKey}-${b.appSecret}`, expireIn: 7200 }); }
    sends.push({ path, token: options.headers['x-acs-dingtalk-access-token'], robot: JSON.parse(options.body).robotCode });
    return Response.json({});
  });
  await dingtalkText(env, { kind: 'dingtalk', chat: 'c1', p2p: true, staff: 's1', app: 'instagent' }, 'hello');
  await dingtalkText(env, { kind: 'dingtalk', chat: 'c2', p2p: true, staff: 's2' }, 'hello');
  values.set(dtToKey('c3', 'instagent'), JSON.stringify({ p2p: true, staff: 's3', app: 'instagent' }));
  await dingtalkPush(env, 'c3', 'later', undefined, 'instagent');
  assert.deepEqual(sends.map((s) => [s.token, s.robot]), [['tok-ding_inst-inst-secret', 'ding_inst'], ['tok-ding_aie-aie-secret', 'ding_aie'], ['tok-ding_inst-inst-secret', 'ding_inst']]);
  assert.equal(values.get('dingtalk:token:instagent'), 'tok-ding_inst-inst-secret');
  assert.equal(values.get('dingtalk:token'), 'tok-ding_aie-aie-secret');
});

const msg = (robotCode) => ({ msgId: `m-${Math.random()}`, robotCode, conversationId: 'cid9', conversationType: '1', senderStaffId: 'staff9', senderId: 'staff9', msgtype: 'text', text: { content: '你好' }, chatbotCorpId: 'corpX' });

test('production hands an app on staging to the test environment as it came, marked with its app', async () => {
  const { RL } = kv();
  const forwarded = [];
  const env = { ...base(), DINGTALK_APP_ENV_INSTAGENT: 'staging', RL, STAGING: {} };
  const staging = { forward: async (e, path, body) => { forwarded.push({ path, body: JSON.parse(body) }); return new Response('ok'); } };
  await dingtalkIn(env, msg('ding_inst'), { staging }, 'instagent');
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].path, '/testenv/dingtalk');
  assert.equal(forwarded[0].body.__app, 'instagent');
  // another app's robotCode on this app's connection is not taken
  await dingtalkIn(env, msg('ding_aie'), { staging }, 'instagent');
  assert.equal(forwarded.length, 1);
});

test('on staging, an app\'s message becomes its own contact with im.app, its scope and where-to-send record', async () => {
  const { values, RL } = kv();
  const env = { ...base(), RL };
  const queued = [];
  const deps = { imSend: async () => {}, imEnqueue: async (e, kind, who, text, im) => queued.push({ kind, who, text, im }), staging: {} };
  globalThis.fetch = async () => Response.json({});
  await dingtalkIn(env, msg('ding_inst'), deps, 'instagent');
  assert.equal(queued.length, 1);
  assert.equal(queued[0].im.app, 'instagent');
  assert.equal(queued[0].im.bindingContext.scope, 'ding_inst:corpX');
  assert.deepEqual(JSON.parse(values.get('dingtalk:to:instagent:cid9')), { p2p: true, staff: 'staff9', app: 'instagent' });
  assert.equal(values.get('dingtalk:to:cid9'), undefined);
});

test('each app holds its own Stream connection, and the thread keeps and uses the chat\'s app', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const cron = readFileSync(new URL('../../relink-relay/live/scheduled.js', import.meta.url), 'utf8');
  assert.match(cron, /_dingtalk_link:\$\{key\}`\)\.dingtalkStart\(key\)/);
  assert.match(src, /clientId: app\.id, clientSecret: app\.secret/);
  assert.match(src, /dingtalkIn\(this\.env, b, dingtalkWebhookDeps, this\.dtKey \|\| ""\)/);
  assert.match(src, /\(ch === "feishu" \|\| ch === "dingtalk"\) && im\.app \? \{ app: im\.app \}/);
  assert.doesNotMatch(src, /dingtalk:to:\$\{me\.chat\}/);
  assert.match(src, /m\.im\.kind === "dingtalk" \? withDingtalkApp\(m\.im\.app/);
  // production keeps the app's chats (11-30, neu.rip on production): no DINGTALK_APP_ENV_INSTAGENT there
  assert.doesNotMatch(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8'), /DINGTALK_APP_ENV_INSTAGENT/);
  const keys = readFileSync(new URL('../../relink-relay/live/instant/test-env-keys.js', import.meta.url), 'utf8');
  assert.match(keys, /'DINGTALK_APP_KEY_INSTAGENT', 'DINGTALK_APP_SECRET_INSTAGENT'/);
});

test('a test contact of another app goes on to staging by its mark, carrying the app', async () => {
  const { RL } = kv();
  const forwarded = [];
  const env = { ...base(), RL, STAGING: {} };
  const staging = { select: async () => ({ on: true }), forward: async (e, path, body) => { forwarded.push({ path, body: JSON.parse(body) }); return new Response('ok'); } };
  await dingtalkIn(env, msg('ding_inst'), { staging, imEnqueue: async () => assert.fail('a marked contact belongs in staging') }, 'instagent');
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].path, '/testenv/dingtalk');
  assert.equal(forwarded[0].body.__app, 'instagent');
});

test('the robot\'s own id is kept per app from its messages, for a link that opens its chat', async () => {
  const { values, RL } = kv();
  const env = { ...base(), RL };
  const deps = { imSend: async () => {}, imEnqueue: async () => {}, staging: {} };
  globalThis.fetch = async () => Response.json({});
  await dingtalkIn(env, { ...msg('ding_inst'), chatbotUserId: '$:LWCP_v1:$inst' }, deps, 'instagent');
  await dingtalkIn(env, { ...msg('ding_aie'), chatbotUserId: '$:LWCP_v1:$aie' }, deps, '');
  assert.equal(values.get('dingtalk:robotid:instagent'), '$:LWCP_v1:$inst');
  assert.equal(values.get('dingtalk:robotid'), '$:LWCP_v1:$aie');
  for (const [query, name, robot] of [
    ['', '_dingtalk_link', '$:LWCP_v1:$aie'],
    ['?app=instagent', '_dingtalk_link:instagent', '$:LWCP_v1:$inst'],
  ]) {
    const request = new Request('https://relay.example/dingtalk/status' + query);
    const url = new URL(request.url);
    const response = await runRoute(matchInstantRoute(request, url), request, url, {
      env, json: Response.json.bind(Response), isAdmin: () => false,
      doStub: (_, objectName) => {
        assert.equal(objectName, name);
        return { dingtalkStatus: () => Promise.resolve({ connected: true }) };
      },
    }, instantRouteGuards);
    assert.deepEqual(await response.json(), { connected: true, robot_id: robot });
  }
});

test('one robot greets someone who joins the organisation: DINGTALK_GREETER, in their language by their number, both when unknown', async () => {
  const { RL } = kv();
  let sent = [], code = '86';
  globalThis.fetch = async (url, o) => {
    if (String(url).endsWith('/oauth2/accessToken')) return Response.json({ accessToken: 't', expireIn: 7200 });
    if (String(url).includes('/topapi/v2/user/get')) return Response.json(code ? { errcode: 0, result: { state_code: code } } : { errcode: 60011 });
    sent.push({ robot: JSON.parse(o.body).robotCode, msg: JSON.parse(JSON.parse(o.body).msgParam) }); return Response.json({});
  };
  await handlesLoad({ RL }, true);
  const intro = { zh: '你好！我是 a network…', en: "Hi! I'm a network…" };
  const deps = { welcomeHead: () => 'AIE head', welcomeCard: () => ({}), entryWelcome: async (e, kind, uid, im, send, o) => { await send(o?.intro ? { intro } : null); return true; } };
  const env = { ...base(), RL, DINGTALK_GREETER: 'instagent' };
  await dingtalkGreet(env, 'u1', 'corpX', deps, '');
  assert.equal(sent.length, 0, 'AIE Shanghai\'s robot no longer greets');
  await dingtalkGreet(env, 'u1', 'corpX', deps, 'instagent');
  assert.deepEqual(sent, [{ robot: 'ding_inst', msg: { content: intro.zh } }]);
  sent = []; code = '1';
  await dingtalkGreet(env, 'u2', 'corpX', deps, 'instagent');
  assert.deepEqual(sent.map((x) => x.msg.content), [intro.en]);
  sent = []; code = '';
  await dingtalkGreet(env, 'u3', 'corpX', deps, 'instagent');
  assert.deepEqual(sent.map((x) => x.msg.content), [`${intro.zh}\n\n${intro.en}`]);
  const toml = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /DINGTALK_GREETER = "instagent"/);
});
