import relay from '../../relink-relay/live/index.js';
export * from '../../relink-relay/live/index.js';

// Capture structured records inside the actual Worker isolate, not Node's console.
const records = [];
for (const level of ['log', 'warn', 'error']) console[level] = (record) => {
  if (record?.schema_version === 1) records.push(record);
};
export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/__fixture_logs') return Response.json(records);
    if (new URL(request.url).pathname === '/__fixture_send') {
      const thread = env.CONTACT.get(env.CONTACT.idFromName('fixture-send|enam'));
      try {
        return Response.json({ id: await thread.send('+15550001111', 'Fixture message', 'fixture-agent') });
      } catch {
        return Response.json({ error: 'send failed' }, { status: 502 });
      }
    }
    return relay.fetch(request, env, ctx);
  },
};
