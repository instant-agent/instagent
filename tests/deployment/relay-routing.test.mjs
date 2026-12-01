import test from 'node:test';
import assert from 'node:assert/strict';
import { matchSourceRoute, sourceRoutes, sourceRouteDefinitions } from '../../relink-relay/live/context/source-routes.js';
import { matchAgentRoute, publicAgentRoutes, adminAgentRoutes, personalKey } from '../../relink-relay/live/agent-http-routes.js';
import { withHttpRouting, httpRouteFields, normalizeRelayRequest, runRoute } from '../../relink-relay/live/http-routing.js';
import { observeWorker, logSpan, setLogSink } from '../../relink-relay/live/observability.js';
import { RPC_BODY_MAX } from '../../relink-relay/live/rpc-limits.js';

const reserved = new Set(['relay', 'api', 'www', 'lab']);
const json = (value, status = 200) => Response.json(value, { status });
const req = (path, method = 'GET', extra = {}) => new Request(new URL(path, 'https://relay.and.bot'), { method, ...extra });

test('source inventory resolves exact methods and operations without consuming bodies', () => {
  for (const route of sourceRouteDefinitions) {
    const path = route.path.replace(':handle', 'FIXTURE');
    const request = req(path, route.methods[0], route.methods[0] === 'POST' ? { body: '{}' } : {});
    const result = matchSourceRoute(request, new URL(request.url));
    assert.equal(result.route.id, route.id);
    assert.deepEqual(result.params, { handle: 'fixture' });
    assert.equal(request.bodyUsed, false);
  }
  for (const [path, method] of [
    ['/admin/sources/fixture/replace', 'GET'], ['/admin/sources/fixture/', 'GET'],
    ['/admin/sources/fixture/unknown', 'POST'], ['/admin/srctext/fixture', 'DELETE'],
    ['/admin/sources/fixture', 'OPTIONS'], ['/admin/sources/fixture', 'HEAD'],
  ]) assert.equal(matchSourceRoute(req(path, method), new URL(req(path).url)), null);
  const definitions = [...sourceRouteDefinitions, ...publicAgentRoutes, ...adminAgentRoutes];
  assert.equal(new Set(definitions.map(r => r.id)).size, definitions.length);
});

test('agent aliases share actual interface IDs but preserve admin/public method and alias differences', () => {
  const resolve = (url, method, admin = false) => {
    const request = req(url, method);
    return matchAgentRoute(request, new URL(request.url), reserved, admin);
  };
  for (const path of ['/a/FIXTURE/card', '/a/FIXTURE/.well-known/agent-card.json', 'https://fixture.and.bot/card', 'https://fixture.and.bot/.well-known/agent-card.json']) {
    const match = resolve(path, 'GET');
    assert.equal(match.route.id, 'agent.card.public');
    assert.equal(match.params.handle, 'fixture');
  }
  for (const path of ['/a2a/FIXTURE', 'https://fixture.and.bot/']) {
    assert.equal(resolve(path, 'POST').route.id, 'agent.rpc.public');
    assert.equal(resolve(path, 'POST', true).route.id, 'agent.rpc.admin');
    assert.equal(resolve(path, 'GET'), null);
  }
  assert.equal(resolve('/a/FIXTURE/card', 'DELETE', true).params.handle, 'FIXTURE');
  assert.equal(resolve('https://fixture.and.bot/card', 'DELETE', true).route.id, 'agent.card.admin');
  assert.equal(resolve('/a/FIXTURE/mailbox', 'POST', true).route.id, 'agent.mailbox');
  assert.equal(resolve('/a/FIXTURE/ask', 'POST').route.auth, 'admin');
  assert.equal(resolve('/a/FIXTURE/.well-known/agent-card.json', 'GET', true), null);
  assert.equal(resolve('/a2a/fixture/extra', 'POST'), null);
  assert.equal(resolve('/a2a/fixture', 'OPTIONS', true), null);
  assert.equal(resolve('https://relay.and.bot/', 'POST'), null);
  assert.equal(resolve('https://www.and.bot/card', 'GET'), null);
  assert.equal(resolve('https://fixture.example/card', 'GET'), null);
});

test('entry normalization preserves body, headers and query, and only rewrites the intended host/prefix', async () => {
  const request = req('https://api.and.bot/relay/admin/sources/fixture?full=1', 'POST', { body: '{"sources":[]}', headers: { 'x-relay-key': 'fixture-key' } });
  const normalized = normalizeRelayRequest(request);
  assert.equal(normalized.url, 'https://relay.and.bot/admin/sources/fixture?full=1');
  assert.equal(normalized.headers.get('x-relay-key'), 'fixture-key');
  assert.equal(await normalized.text(), '{"sources":[]}');
  assert.equal(normalizeRelayRequest(req('https://api.and.bot/relay')).url, 'https://relay.and.bot/');
  for (const url of ['https://api.and.bot/relay-other/a', 'https://elsewhere.example/relay/chat']) {
    const original = req(url);
    assert.equal(normalizeRelayRequest(original), original);
  }
});

test('source auth rejects before touching the body or storage; missing policy never permits execution', async () => {
  const request = req('/admin/sources/fixture', 'POST', { body: 'invalid JSON' });
  const dependencies = { person: () => assert.fail('storage touched before auth'), json };
  const response = await sourceRoutes(request, new URL(request.url), dependencies, { admin: () => json({ error: 'unauthorized' }, 401) });
  assert.equal(response.status, 401);
  assert.equal(request.bodyUsed, false);
  await assert.rejects(sourceRoutes(request, new URL(request.url), dependencies), /Missing HTTP route guard/);
});

function publicDependencies(overrides = {}) {
  const calls = [];
  const env = { RL: { get: async (_key, type) => type === 'json' ? { contact: 'fixture-contact', t: true } : 'exists' } };
  const dependencies = {
    env, json, doStub: (_binding, name) => ({
      profile: async () => { calls.push('profile'); return { name: 'Fixture' }; },
      nodesOf: async () => { calls.push('nodes'); return ['invite']; },
    }),
    hourly: async () => { calls.push('rate'); return true; },
    nodeState: async () => ({ members: { invite: ['fixture'] } }),
    grantFor: () => ({ level: 'open', shared: ['invite'] }),
    eventsOf: () => ['invite'], inviteOnly: () => true,
    flagOn: async () => false, ownerOf: async () => null,
    grantWire: grant => grant, ...overrides,
  };
  return { dependencies, calls };
}

test('personal-key policy preserves missing profiles, body limits, key/rate/scope failures and restricted grants', async () => {
  const key = 'mk_' + 'a'.repeat(24);
  async function authorize(overrides = {}, extra = {}) {
    const fixture = publicDependencies(overrides);
    const request = req('/a2a/fixture', 'POST', { body: '{"id":7,"method":"ping"}', headers: { authorization: 'Bearer ' + key }, ...extra });
    const input = { request, params: { handle: 'fixture' }, dependencies: fixture.dependencies };
    return { value: await personalKey(input), request, ...fixture };
  }
  const accepted = await authorize();
  assert.equal(accepted.value.rpc.id, 7);
  assert.deepEqual(accepted.value.grant, { level: 'open', shared: ['invite'] });
  assert.deepEqual(accepted.calls, ['profile', 'rate', 'nodes']);
  assert.equal(accepted.value.caller, null);
  const missing = await authorize({ doStub: () => ({ profile: async () => null }) }, { body: 'x'.repeat(RPC_BODY_MAX + 1) });
  assert.equal(missing.value.status, 404);
  assert.equal(missing.request.bodyUsed, false);
  assert.equal((await authorize({}, { body: 'x'.repeat(RPC_BODY_MAX + 1) })).value.status, 413);
  assert.equal((await authorize({}, { headers: {} })).value.status, 401);
  assert.equal((await authorize({ hourly: async () => false })).value.status, 429);
  assert.equal((await authorize({ nodeState: async () => { throw new Error('fixture failure'); } })).value.status, 503);
  for (const grant of [null, { level: 'none' }, { level: 'open', shared: [] }]) {
    const denied = await authorize({ grantFor: () => grant });
    assert.equal(denied.value.status, 403);
    assert.equal((await denied.value.json()).error.code, -32003);
  }
  assert.equal((await authorize({ env: { RELAY_ENV: 'staging', RL: { get: async (_k, type) => type === 'json' ? { contact: 'fixture' } : 'exists' } } })).value.status, 401);
});

test('matched handler, nested spans and 5xx event share request-local route metadata across interleaved requests', async () => {
  const logs = [];
  setLogSink(record => logs.push(record));
  let release, entered;
  const paused = new Promise(resolve => { release = resolve; });
  const ready = new Promise(resolve => { entered = resolve; });
  let fallbackCalls = 0;
  const worker = observeWorker('relink-relay', { async fetch(request) {
    const url = new URL(request.url), match = matchSourceRoute(request, url);
    return runRoute(match, request, url, { json, person: () => ({
      sourceList: async () => { entered(); await paused; return logSpan('fixture.read', {}, () => { throw new Error('PRIVATE'); }); },
      srcTextFill: async () => { await ready; release(); return {}; },
    }) }, { admin: () => null }).catch(() => json({ error: 'fixture' }, 503));
  } }, () => { fallbackCalls++; return '/legacy'; });
  try {
    const results = await Promise.all([
      worker.fetch(req('/admin/sources/PRIVATE'), {}, {}),
      worker.fetch(req('/admin/srctext/PRIVATE', 'POST', { body: '{"sources":[]}' }), {}, {}),
    ]);
    assert.deepEqual(results.map(r => r.status), [503, 200]);
    const warning = logs.find(r => r.event === 'relay.http.5xx');
    assert.equal(warning.route_id, 'sources.read');
    assert.equal(warning.http_route, '/admin/sources/:handle');
    assert.equal(warning.http_route_source, 'matched');
    assert.equal(warning.http_phase, 'handler');
    const fill = logs.find(r => r.event === 'worker.fetch.completed');
    assert.equal(fill.route_id, 'sources.text.fill');
    assert.notEqual(fill.trace_id, warning.trace_id);
    assert.equal(logs.find(r => r.event === 'fixture.read.failed').route_id, 'sources.read');
    assert.equal(fallbackCalls, 0);
    assert.ok(!JSON.stringify(logs).includes('PRIVATE'));
    assert.deepEqual(httpRouteFields(), {});
  } finally { setLogSink(record => console[record.level === 'error' ? 'error' : record.level === 'warn' ? 'warn' : 'log'](record)); }
});

test('route metadata distinguishes authorization failures from handler failures', async () => {
  await withHttpRouting(async () => {
    const request = req('/admin/sources/fixture');
    const match = matchSourceRoute(request, new URL(request.url));
    const denied = await runRoute(match, request, new URL(request.url), {}, { admin: () => json({}, 401) });
    assert.equal(denied.status, 401);
    assert.equal(httpRouteFields().http_phase, 'authorization');
    assert.equal(httpRouteFields().route_id, 'sources.read');
  });
});

test('admin ask, ping and mailbox keep their payload and retrieval behavior', async () => {
  const calls = [];
  const dependencies = {
    env: { RL: { get: async () => [{ handle: 'peer' }] } }, json,
    crossContext: async (_env, _state, pool, about, question, handle) => {
      assert.deepEqual([pool, about, question, handle], [[{ handle: 'peer' }], ['peer'], 'Fixture question', 'FIXTURE']);
      return { others: ['Fixture context'] };
    },
    askPerson: async (...args) => { calls.push(args); return { answer: 'Fixture answer' }; },
    doStub: (_binding, handle) => ({
      ping: async body => ({ handle, received: body }),
      mailbox: async () => ({ handle, items: ['Fixture request'] }),
    }),
  };
  async function call(path, method, body) {
    const request = req(path, method, body ? { body: JSON.stringify(body) } : {});
    const url = new URL(request.url);
    const match = matchAgentRoute(request, url, reserved, true);
    return (await runRoute(match, request, url, dependencies, { admin: () => null })).json();
  }
  const answer = await call('/a/FIXTURE/ask', 'POST', {
    question: 'Fixture question', history: ['Earlier fixture'], asker_role: 'peer',
    scene: 'fixture-scene', prefetch: false, about: ['peer'],
  });
  assert.equal(answer.answer, 'Fixture answer');
  assert.deepEqual(calls[0].slice(1), ['FIXTURE', 'Fixture question', ['Earlier fixture'], 'peer', null,
    { scene: 'fixture-scene', others: ['Fixture context'], prefetch: false }, { via: 'api' }]);
  assert.deepEqual(await call('https://fixture.and.bot/ping', 'POST', { request: 'Fixture request' }),
    { handle: 'fixture', received: { request: 'Fixture request' } });
  assert.deepEqual(await call('/a/FIXTURE/mailbox', 'POST'), { handle: 'FIXTURE', items: ['Fixture request'] });
});
