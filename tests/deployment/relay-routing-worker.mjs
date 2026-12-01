// Local-only HTTP routing probes; no external models or message delivery.
import relay from '../../relink-relay/live/index.js';
export * from '../../relink-relay/live/index.js';
import { handlesSet } from '../../relink-relay/live/handles.js';
import { setLogSink } from '../../relink-relay/live/observability.js';

const records = [], calls = [];
const texts = new Map();
setLogSink(record => records.push(record));
export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/__fixture/state') return Response.json({ records, calls });
    if (new URL(request.url).pathname === '/__fixture/legacy-notice') {
      const { contact, text } = await request.json();
      const thread = env.CONTACT.get(env.CONTACT.idFromName(`${contact}|enam`));
      try { return Response.json({ via: await thread.operatorNotice(contact, text) }); }
      catch (error) { return Response.json({ error: error.message }, { status: 503 }); }
    }
    handlesSet({ shown: { fixture: 'renamed' }, byShown: { renamed: 'fixture', oldname: 'fixture' } });
    const person = {
      idFromName: name => name,
      get: name => ({
        setFace: (handle, input) => env.PERSON.get(env.PERSON.idFromName(name)).setFace(handle, input),
        async profile() {
          calls.push({ name, operation: 'profile' });
          return name === 'missing' ? null : { handle: name, name: 'Fixture', sourceIndex: [] };
        },
        async sourceList() {
          calls.push({ name, operation: 'sourceList' });
          if (name === 'faulty') throw new Error('PRIVATE fixture failure');
          return { handle: name, sources: texts.get(name) || [] };
        },
        async srcTextFill(sources) {
          calls.push({ name, operation: 'srcTextFill' });
          texts.set(name, sources);
          return { kept: sources.map(s => s.id) };
        },
      }),
    };
    const rl = {
      get(key, type) {
        if (request.headers.has('x-fixture-key-failure') && key.startsWith('mcpkey:')) throw new Error('PRIVATE key failure');
        return env.RL.get(key, type);
      },
      put: (...args) => env.RL.put(...args),
      delete: (...args) => env.RL.delete(...args),
    };
    return relay.fetch(request, { ...env, RL: rl, PERSON: person }, ctx);
  },
};
