import test from 'node:test';
import assert from 'node:assert/strict';
import { agent } from './support/person-agent-harness.mjs';
import { live } from './support/live-modules.mjs';
import { personalKey } from '../../relink-relay/live/agent-http-routes.js';
import { grantFor, grantWire, nodeState } from '../../relink-relay/live/network/scope.js';
import { runRoute } from '../../relink-relay/live/http-routing.js';

const env = { INTERCONTEXT_NETWORK: 'off' };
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
        if (key === 'policies') return policies;
        if (key.startsWith('mcpkey:')) return { contact: 'fixture-contact', handle: 'reader' };
        throw new Error('unexpected read');
      } } }, json: (body, status = 200) => Response.json(body, { status }), doStub: () => a, hourly: async () => true,
      personOf: async () => { if (actor === 'unavailable') throw new Error(); return actor; }, nodeState, grantFor, grantWire,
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
  let ran = false;
  const r = await runRoute({ route: { id: 'network.node.members', auth: 'admin', handle: () => { ran = true; } } },
    new Request('http://localhost/admin/node/x/members'), new URL('http://localhost'), { env }, { admin: () => null });
  assert.equal(r.status, 404);
  assert.equal(ran, false);
  const { runScheduled } = await live('scheduled.js');
  await runScheduled({ scheduledTime: 1 }, { ...env, MATCH_CRON: 'legacy', RELAY_ENV: 'staging' },
    { waitUntil: () => assert.fail('unexpected background task') }, {});
});
