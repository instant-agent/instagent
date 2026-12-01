import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
test('Relay dispatches scheduled and incoming mail events through the production exports', async (t) => {
  const runtime = new Miniflare({
    modules: true,
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    modulesRoot: fileURLToPath(new URL('../../', import.meta.url)),
    scriptPath: fileURLToPath(new URL('./relay-events-worker.mjs', import.meta.url)),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    durableObjects: { RATE: { className: 'RateCount', useSQLite: true } },
    kvNamespaces: ['RL'],
    outboundService: () => new Response('Unexpected external request', { status: 503 }),
  });
  t.after(() => runtime.dispose());
  const send = async (input) => (await runtime.dispatchFetch('https://relay.test/', {
    method: 'POST', body: JSON.stringify(input),
  })).json();
  const scheduled = (environment) => send({ event: 'cron', environment });
  assert.deepEqual((await scheduled('prod')).sort(), ['bcast:queue', 'fixture-event', 'talknodes', 'tgwant:']);
  assert.deepEqual((await scheduled('staging')).sort(), ['bcast:queue', 'fixture-event']);
  const calls = await send({
    event: 'cron', environment: 'staging',
    match: { MATCH_CRON: 'event-a, event-b, ', MATCH_BATCH: '7', MATCH_GAP: '3', MATCH_BEAT: '45' },
  });
  assert.deepEqual(calls.filter((call) => typeof call === 'object'), [
    { id: '_match', node: 'event-a', batch: 7, gap: 3, beat: 45 },
    { id: '_match', node: 'event-b', batch: 7, gap: 3, beat: 45 },
  ]);

  const mail = { event: 'email', from: 'sender@example.test', raw: 'Subject: Test\r\n\r\nNew question\r\n> Quoted history' };
  const [turn, reply] = await send(mail);
  assert.equal(turn.text, 'New question');
  assert.match(turn.contact, /^web-e[0-9a-f]+$/);
  assert.deepEqual(reply, { from: 'bot@example.test', to: mail.from });
  assert.equal((await send(mail))[0].contact, turn.contact);
  assert.deepEqual(await send({ ...mail, from: 'no-reply@example.test' }), []);
});
