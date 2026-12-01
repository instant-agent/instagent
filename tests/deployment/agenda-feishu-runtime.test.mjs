import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));

test('a replayed Feishu agenda request delivers one card for the selected half-day', async (t) => {
  const messages = [], unexpected = [];
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'tests/deployment/logging-relay-worker.mjs',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    kvNamespaces: ['RL'],
    durableObjects: {
      CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true },
      IDENTITY: { className: 'IdentityRegistry', useSQLite: true }, RATE: { className: 'RateCount', useSQLite: true },
    },
    bindings: { FEISHU_APP_ID: 'fixture-app', FEISHU_APP_SECRET: 'fixture', FEISHU_VERIFY_TOKEN: 'fixture-token' },
    outboundService: async (request) => {
      const { hostname, pathname } = new URL(request.url);
      if (hostname === 'open.feishu.cn') {
        if (pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture', expire: 3600 });
        if (pathname.includes('/reactions')) return Response.json({ code: 0, data: { reaction_id: 'fixture-reaction' } });
        if (pathname.startsWith('/open-apis/contact/v3/users/')) return Response.json({ code: 0, data: { user: { name: 'Guest' } } });
        if (pathname === '/open-apis/im/v1/messages') {
          messages.push(await request.json());
          return Response.json({ code: 0, data: { message_id: 'fixture-reply' } });
        }
      }
      unexpected.push(hostname + pathname);
      return new Response(null, { status: 503 });
    },
  });
  t.after(() => runtime.dispose());
  const kv = await runtime.getKVNamespace('RL');
  const slot = (id, start, end, title) => ({
    id, kind: 'talk', start: '2032-08-09T' + start + ':00+08:00', end: '2032-08-09T' + end + ':00+08:00',
    room_id: 'main', title_en: title, speakers: [], status: 'confirmed',
  });
  const talks = [slot('one', '09:00', '10:00', 'Morning session'), slot('two', '13:00', '14:00', 'Afternoon session')];
  const timetable = 'talks:aie-shanghai-2026';
  await kv.put(timetable, JSON.stringify(talks));
  async function send(token) {
    const response = await runtime.dispatchFetch('https://relay.test/feishu', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        header: { token, app_id: 'fixture-app', tenant_key: 'fixture-tenant', event_type: 'im.message.receive_v1', event_id: 'fixture-event' },
        event: {
          sender: { sender_type: 'user', sender_id: { open_id: 'fixture-guest' } },
          message: { chat_id: 'fixture-chat', chat_type: 'p2p', message_id: 'fixture-q', message_type: 'text', content: JSON.stringify({ text: 'agenda 8/9 PM' }) },
        },
      }),
    });
    return [response.status, await response.json()];
  }
  assert.deepEqual(await send('wrong-token'), [401, { error: 'unauthorized' }]);
  assert.equal(await kv.get('feishu:ev:fixture-event'), null);
  assert.deepEqual(await send('fixture-token'), [200, {}]);
  assert.deepEqual(await send('fixture-token'), [200, {}]);
  // Delivery happens in the contact's alarm after the HTTP acknowledgement.
  await t.waitFor(() => assert.equal(messages.length, 1), { timeout: 10_000 });
  const [reply] = messages;
  assert.equal(reply.receive_id, 'fixture-chat');
  assert.equal(reply.msg_type, 'interactive');
  const card = JSON.parse(reply.content);
  assert.equal(card.header.title.content, 'Programme · 8/9 PM');
  const sessions = card.elements.filter(e => e.extra?.value?.k === 'ag');
  assert.deepEqual(sessions.map(e => e.extra.value.a), ['What is the session "Afternoon session" about?']);
  assert.match(sessions[0].text.content, /13:00.*Afternoon session/);
  const navigation = card.elements.find(e => e.tag === 'action').actions;
  assert.equal(navigation[0].value.a, 'agenda 8/9 AM');
  assert.equal(navigation.at(-1).url, 'https://ai.engineer/shanghai/2026/program?day=2032-08-09');
  assert.equal(await kv.get('feishu:ev:fixture-event'), '1');
  assert.deepEqual(await kv.get(timetable, 'json'), talks);
  assert.deepEqual(unexpected, []);
  const logs = await (await runtime.dispatchFetch('https://relay.test/__fixture_logs')).json();
  const queued = logs.find(record => record.event === 'rpc.enqueue.started');
  assert.ok(queued);
  for (const event of ['queue.enqueued', 'queue.process.started', 'channel.receipt']) {
    assert.ok(logs.some(record => record.event === event && record.trace_id === queued.trace_id), `${event} keeps the inbound trace across the alarm`);
  }
  assert.ok(logs.some(record => record.event === 'worker.fetch.started' && record.trace_id === queued.trace_id));
  assert.ok(logs.some(record => record.event === 'channel.receipt' && record.outcome === 'accepted'));
  assert.ok(!JSON.stringify(logs).includes('fixture-token'));
});
