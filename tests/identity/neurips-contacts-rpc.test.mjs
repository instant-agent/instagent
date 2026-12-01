// The contacts service as deployed: its Contacts entrypoint over a service binding, in the local Workers runtime, on a
// local D1 with the private tables and fictional people (docs/INVITEE-CONTEXT.md §6). The site's own logic is tested
// in tests/deployment/neurips-invitee-api.test.mjs; this checks the binding, the entrypoint and what crosses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SCHEMA, buildInvitees, upsertBatches, INVITEE_COLS, CANDIDATE_COLS } from '../../relink-relay/pool/invitee_build.mjs';

const requireWorkers = createRequire(new URL('../../bio/worker/package.json', import.meta.url));
const { Miniflare } = requireWorkers('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));

test('the site reaches one invitee\'s candidates through the Contacts entrypoint, masked, and nothing at its address', async (t) => {
  const mf = new Miniflare({
    workers: [
      { name: 'caller', modules: true, compatibilityDate: '2026-06-01',
        serviceBindings: { CONTACTS: { name: 'instagent-neurips-contacts', entrypoint: 'Contacts' }, DIRECT: 'instagent-neurips-contacts' },
        script: `export default { async fetch(req, env) {
          const u = new URL(req.url), id = u.searchParams.get('id');
          if (u.pathname === '/direct') return env.DIRECT.fetch('https://contacts/anything');
          if (u.pathname === '/accept') { await env.CONTACTS.accept(id); return Response.json(await env.CONTACTS.seedFor(id)); }
          return Response.json(await env.CONTACTS.candidatesFor(id));
        } };` },
      { name: 'instagent-neurips-contacts', modules: true, modulesRoot: root, scriptPath: fileURLToPath(new URL('../../relink-onepager/neurips-contacts/worker.js', import.meta.url)),
        modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], compatibilityDate: '2026-06-01', compatibilityFlags: ['nodejs_als'],
        d1Databases: ['PRIV'], bindings: { LOG_ENV: 'test' } },
    ],
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('PRIV', 'instagent-neurips-contacts');
  const { invitees, candidates } = buildInvitees({ authors: [{ author_id: '11', name: 'Ada Example', emails: 'ada@a.example', email_sources: 'ada@a.example<arxiv-pdf>' }], now: 'T0' });
  for (const s of [...SCHEMA, ...upsertBatches('invitee', invitees, INVITEE_COLS, ['invitee_id']), ...upsertBatches('contact_candidate', candidates, CANDIDATE_COLS, ['invitee_id', 'kind', 'value', 'source'])]) await db.prepare(s).run();
  const got = await (await mf.dispatchFetch('http://caller/?id=p11')).json();
  assert.equal(got.invitee.id, 'p11');
  assert.deepEqual(got.items.map((x) => [x.kind, x.masked, x.invite]), [['email', 'a•••@a.example', true]]);
  assert.equal(JSON.stringify(got).includes('ada@'), false);
  assert.equal(await (await mf.dispatchFetch('http://caller/?id=p12')).json(), null);
  const seed = await (await mf.dispatchFetch('http://caller/accept?id=p11')).json();
  assert.deepEqual(seed.items, [{ kind: 'email', value: 'ada@a.example', origin: 'crawl', status: 'candidate', primary: true }]);
  assert.equal((await mf.dispatchFetch('http://caller/direct')).status, 404, 'no HTTP way in');
});
