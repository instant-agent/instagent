import test from 'node:test';
import assert from 'node:assert/strict';
import { agent } from './support/person-agent-harness.mjs';
import { live } from './support/live-modules.mjs';
import { personalKey } from '../../relink-relay/live/agent-http-routes.js';
import { readdir } from 'node:fs/promises';
import { matchAdminHttpRoute } from '../../relink-relay/live/admin-http-routes.js';
import { matchPolicyRoute } from '../../relink-relay/live/context/policy-route.js';
import { readPersonalPolicies, personalAccess } from '../../relink-relay/live/context/personal-access.js';

const env = {};
const doc = (draft, name) => ({
  handle: 'fixture', name, standaloneDraft: draft, standaloneConfirmed: true,
  sources: [{ id: 'S1', label: 'Fixture note', url: '', text: 'Fictional personal note about stars' }],
});

test('two simultaneous personal drafts cannot replace each other, while the owner can retry', async (t) => {
  const { a } = await agent(t, { env });
  const [one, two] = await Promise.all([a.ingest(doc('draft-a', 'A')), a.ingest(doc('draft-b', 'B'))]);
  assert.equal([one, two].filter(x => x.error === 'handle_taken').length, 1);
  const name = (await a.profile()).name;
  const same = name === 'A' ? 'draft-a' : 'draft-b';
  assert.equal((await a.ingest(doc(same, 'Updated'))).embedded, 1);
  assert.equal((await a.profile()).name, 'Updated');
  assert.equal(await a.personalPageActive(), true);
});

test('a personal connector reads current identity and shares, without inferring membership', async (t) => {
  const { a } = await agent(t, { env });
  await a.ingest(doc('draft-a', 'Fixture'));
  const policies = { fixture: { rules: [{ to: 'members', open: 'all' }] } };
  let actor = 'reader';
  const request = () => new Request('http://localhost/a2a/fixture', { method: 'POST', headers: { authorization: 'Bearer mk_' + 'a'.repeat(24) }, body: '{}' });
  const guard = () => personalKey({
    params: { handle: 'fixture' }, request: request(), dependencies: {
      env: { ...env, RL: { get: async (key) => {
        if (key.startsWith('personal-policy:')) return null;
        if (key === 'policies') return policies;
        if (key.startsWith('mcpkey:')) return { contact: 'fixture-contact', handle: 'reader' };
        throw new Error('unexpected read');
      } } }, json: (body, status = 200) => Response.json(body, { status }), doStub: () => a, hourly: async () => true,
      personOf: async () => { if (actor === 'unavailable') throw new Error(); return actor; },
    },
  });
  assert.equal((await guard()).status, 403);
  assert.equal(a.setPersonalMaterialGrant('S1', 'reader', true).ok, true);
  const allowed = await guard();
  assert.equal(allowed.grant.level, 'some');
  assert.deepEqual(allowed.grant.items, ['S1']);
  assert.equal(a.setPersonalMaterialGrant('S1', 'reader', false).ok, true);
  assert.equal((await guard()).status, 403);
  actor = 'unavailable';
  assert.equal((await guard()).status, 503);
  actor = null;
  assert.equal((await guard()).status, 401);
});

test('without Network, old membership routes and scheduled match jobs cannot write', async () => {
  const files = await readdir(new URL('../../relink-relay/live/network/', import.meta.url)).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  assert.deepEqual(files.filter(name => /\.(?:js|mjs|ts)$/.test(name)), []);
  for (const path of ['/admin/node/x/members', '/admin/find-compare', '/admin/pairs']) {
    const request = new Request(new URL(path, 'http://localhost'));
    assert.equal(matchAdminHttpRoute(request, new URL(request.url), env), null);
  }
  const { runScheduled } = await live('scheduled.js');
  await runScheduled({ scheduledTime: 1 }, { ...env, MATCH_CRON: 'legacy', RELAY_ENV: 'staging' },
    { waitUntil: () => assert.fail('unexpected background task') }, {});
});

test('separate owner policies preserve older shares and a cleared policy stays cleared', async () => {
  const old = { a: { rules: [{ to: 'bot:reader', open: 'all' }] }, b: { default: 'summary' } };
  const records = new Map([['policies', old]]);
  const env = { RL: { get: async k => records.get(k) ?? null, put: async (k, v) => records.set(k, JSON.parse(v)) } };
  const write = async (handle, policy) => {
    const req = new Request('https://fixture.invalid/admin/policy/' + handle, { method: 'PUT', body: JSON.stringify(policy) });
    const { route, params } = matchPolicyRoute(req, new URL(req.url));
    await route.handle({ request: req, params, dependencies: { env, json: Response.json } });
  };
  const grant = async (h, reader) => personalAccess(await readPersonalPolicies(env, h), h, reader).level;
  assert.equal(await grant('a', 'reader'), 'all');
  assert.equal(await grant('a', null), 'none');
  await Promise.all([write('a', null), write('b', { default: 'all' })]);
  assert.equal(await grant('a', 'reader'), 'none');
  assert.equal(await grant('b', null), 'all');
  assert.equal(await grant('a', 'a'), 'all');
});
