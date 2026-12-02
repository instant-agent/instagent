import test from 'node:test';
import assert from 'node:assert/strict';
import { matchInstantRoute, instantRouteGuards } from '../../relink-relay/live/instant/http-routes.js';
import { runRoute, withHttpRouting, httpRouteFields } from '../../relink-relay/live/http-routing.js';
const json = (value, status = 200) => Response.json(value, { status });
const request = (path, method = 'POST', headers = {}) => new Request('https://relay.and.bot' + path,
  { method, headers, ...(['GET', 'HEAD'].includes(method) ? {} : { body: 'PRIVATE malformed body' }) });
const forwardedWeb = ['/chat', '/visitor/chat', '/handoff', '/held', '/conn', '/conn/act', '/conn/seen', '/conn/thread', '/viewed', '/self', '/connect'];

test('staging rejects every gated web method and channel POST before consuming a body or calling handlers', async () => {
  for (const path of [...forwardedWeb, '/loop', '/feishu', '/dingtalk', '/wxkf']) {
    for (const method of (forwardedWeb.includes(path) ? ['POST', 'GET', 'OPTIONS', 'HEAD', 'DELETE'] : ['POST'])) {
      for (const headers of [{}, { 'x-testenv': 'wrong' }, { 'x-relay-key': 'admin-does-not-bypass' }]) {
        await withHttpRouting(async () => {
          const req = request(path, method, headers);
          const match = matchInstantRoute(req, new URL(req.url));
          const response = await runRoute(match, req, new URL(req.url), { env: { RELAY_ENV: 'staging', TESTENV_CODE: 'fixture-forward' }, json }, instantRouteGuards);
          assert.equal(response.status, 403, path + ':' + method);
          assert.deepEqual(await response.json(), { error: 'test_only' });
          assert.equal(req.bodyUsed, false);
          assert.equal(httpRouteFields().route_id, match.route.id);
          assert.equal(httpRouteFields().http_phase, 'authorization');
        });
      }
    }
  }
});

test('web dispatch preserves request, environment, ctx, conn action, demo mode and unconsumed streams', async () => {
  const endpoints = [
    ['/chat', 'publicChat', 'web.chat'], ['/demo/chat', 'publicChat', 'web.chat.demo', true], ['/visitor/chat', 'publicChat', 'web.chat.visitor', false, true],
    ['/handoff', 'publicHandoff', 'web.handoff'], ['/held', 'publicHeld', 'web.held'],
    ['/conn', 'publicConn', 'web.connections', ''], ['/conn/act', 'publicConn', 'web.connections.act', '/act'],
    ['/conn/seen', 'publicConn', 'web.connections.seen', '/seen'], ['/conn/thread', 'publicConn', 'web.connections.thread', '/thread'], ['/viewed', 'publicViewed', 'web.viewed'],
    ['/self', 'publicSelf', 'web.self'], ['/connect', 'publicConnect', 'web.connect'],
    ['/settings', 'publicSettings', 'web.settings'], ['/pulse', 'publicPulse', 'web.pulse'],
    ['/shown', 'publicShown', 'web.shown'], ['/whoami', 'publicWhoami', 'web.whoami'], ['/gathers', 'publicGathers', 'web.gathers'],
  ];
  for (const environment of ['production', 'staging']) {
    for (const [path, handler, id, extra, visitor] of endpoints) {
      const req = request(path, 'OPTIONS', { 'x-testenv': 'fixture-forward' });
      const env = { RELAY_ENV: environment, TESTENV_CODE: 'fixture-forward' }, ctx = { waitUntil() {} };
      const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('fixture-stream')); controller.close(); } });
      const expected = new Response(stream, { headers: { 'x-fixture': 'retained' } });
      let invoked = false;
      const deps = { env, ctx, json, [handler]: (...args) => {
        invoked = true;
        assert.equal(args[0], req); assert.equal(args[1], env);
        if (handler === 'publicChat') {
          assert.equal(args[2], ctx);
          assert.equal(args[3], extra);
          assert.equal(args[4], visitor);
        } else if (handler === 'publicConn') assert.equal(args[2], extra);
        return expected;
      } };
      const match = matchInstantRoute(req, new URL(req.url));
      assert.equal(match.route.id, id);
      const actual = await runRoute(match, req, new URL(req.url), deps, instantRouteGuards);
      assert.equal(invoked, true);
      assert.equal(actual, expected);
      assert.equal(actual.bodyUsed, false);
      assert.equal(await actual.text(), 'fixture-stream');
      assert.equal(req.bodyUsed, false);
    }
  }
});

test('web exemptions retain their own session checks; channel GET/HEAD bypass only the forwarding gate', async () => {
  for (const [path, method] of [['/demo/chat', 'POST'], ['/settings', 'POST'], ['/pulse', 'POST'], ['/dingtalk', 'GET'], ['/dingtalk', 'HEAD'], ['/wxkf', 'GET'], ['/dingtalk/status', 'GET']]) {
    const req = request(path, method), match = matchInstantRoute(req, new URL(req.url));
    const allowed = await instantRouteGuards[match.route.auth]({ request: req, dependencies: { env: { RELAY_ENV: 'staging', TESTENV_CODE: 'fixture-forward' }, json } });
    assert.equal(allowed, null);
    assert.equal(req.bodyUsed, false);
  }
  for (const [path, method] of [['/loop', 'GET'], ['/feishu', 'GET'], ['/dingtalk', 'DELETE'], ['/wxkf', 'HEAD'], ['/dingtalk/status', 'POST'], ['/chat/', 'POST'], ['/conn/unknown', 'POST']]) {
    const req = request(path, method);
    assert.equal(matchInstantRoute(req, new URL(req.url)), null);
  }
});

test('DingTalk status is read-only with diagnostics limited to administrators', async () => {
  for (const [environment, admin] of [['production', false], ['production', true], ['staging', true]]) {
    const req = request('/dingtalk/status', 'GET');
    let calls = 0;
    const response = await runRoute(matchInstantRoute(req, new URL(req.url)), req, new URL(req.url), {
      env: { RELAY_ENV: environment, RL: { get: async () => 'fixture-robot' } }, json,
      isAdmin: () => admin,
      doStub: (_binding, name) => {
        assert.equal(name, '_dingtalk_link');
        calls++;
        return { dingtalkStatus: async () => ({ connected: true, gateway: 'fixture-gateway' }) };
      },
    }, instantRouteGuards);
    assert.deepEqual(await response.json(), environment === 'staging' ? { connected: false, staging: true }
      : { connected: true, robot_id: 'fixture-robot', ...(admin ? { gateway: 'fixture-gateway' } : {}) });
    assert.equal(calls, environment === 'staging' ? 0 : 1);
  }
});
