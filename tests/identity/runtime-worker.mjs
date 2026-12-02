// Local-only test entrypoint. Never deploy: /__test/rpc exposes internal methods.
import { IdentityRegistry } from '../../relink-relay/live/identity.js';
import { handleIdentityRequest, webPrincipal } from '../../relink-relay/live/identity-web.js';
import relay, { ContactThread as RelayContactThread, PersonAgent as RelayPersonAgent } from '../../relink-relay/live/index.js';
import { ConnectionPair } from '../../relink-relay/live/network/connection.js';
import { handleImBinding } from '../../relink-relay/live/identity-im.js';
import gateway from '../../relink-onepager/chat-site/worker.js';

// Material is written only when every piece has its vector (11-25, PR #70), and there is no AI binding here: the
// pieces a person's bot stores get a fixed one. Everything else asked of the model fails as it did without a binding.
class PersonAgent extends RelayPersonAgent {
  failNextProfileRead() { this.failRead = true; }

  async failNextProfileCheck() {
    this.failCheck = true;
  }
  async hasProfile(context) {
    if (this.failCheck) {
      this.failCheck = false;
      throw new Error('fixture profile read unavailable');
    }
    return super.hasProfile(context);
  }
  constructor(ctx, env) {
    super(ctx, env.AI ? env : { ...env, AI: { run: async (_model, input) => {
      if (!Array.isArray(input?.documents)) throw new Error('no model in the runtime tests');
      return { data: input.documents.map(() => [1, 0]) };
    } } });
    const read = ctx.storage.get.bind(ctx.storage);
    ctx.storage.get = (key, ...args) => {
      if (key === 'profile' && this.failRead) {
        this.failRead = false;
        return Promise.reject(new Error('fixture profile storage unavailable'));
      }
      return read(key, ...args);
    };
  }
}

class ContactThread extends RelayContactThread {
  constructor(ctx, env) {
    if (env.INTERCONTEXT_NETWORK === 'off') super(ctx, { ...env, CONTACT: env.CONTACT_REAL, PERSON: env.PERSON_REAL });
    else super(ctx, ctx.id.name?.startsWith('wxkf-pull|') ? { ...env, CONTACT: contactProbe } : env);
  }

  failNextConnectionLineState() { this.failLineState = true; }
  async connLineState(by, detail) {
    if (this.failLineState) {
      this.failLineState = false;
      throw new Error('fixture line state unavailable');
    }
    return super.connLineState(by, detail);
  }

  // Local-only pause point: the other side withdraws after the caller reads the
  // request, immediately before the actual pair mutation.
  async staleAnswerFixture() {
    const pair = new ConnectionPair(this.ctx.storage, async () => {});
    await pair.knock('fixture-alice', 'fixture-bob', 'fixture request', {});
    const original = this.env;
    this.env = { ...original, CONTACT: {
      idFromName: name => name,
      get: () => ({
        connGet: () => pair.get(),
        connSet: async (by, act) => { await pair.respond('fixture-alice', 'withdraw'); return pair.respond(by, act); },
        connHiSet: async () => {},
      }),
    } };
    const lines = [];
    let error = null;
    try { await this.connAnswer({ pk: 'fixture-bob', name: 'Bob' }, { pair: 'fixture-alice|fixture-bob' }, 'accept', true, x => lines.push(x)); }
    catch (e) { error = e.message; }
    finally { this.env = original; }
    return { lines, error, pair: await pair.get(), chat: await this.ctx.storage.get('conn:chat') || null };
  }
}
export { IdentityRegistry, ContactThread, PersonAgent };

let queued = 0;
let turns = 0;
const queueEntries = [];
const joins = [];
const personOps = [];

const personProbe = {
  idFromName(name) { return name; },
  get(name) {
    return {
      async wipe() { personOps.push({ name, op: 'wipe' }); },
      async registryEdit(kind, input) { personOps.push({ name, op: kind, input }); return { ok: true }; },
    };
  },
};

const contactProbe = {
  idFromName(name) { return name; },
  get(id) {
    return {
      async enqueue(...args) { queued += 1; queueEntries.push({ id, args }); },
      async setLang() {},
      // WeChat's short hold for a comment sent with a forwarded card (relay wxkfOne): nothing followed it
      async wxHold() {},
      async wxRelease() { return true; },
      async wxTake() { return ""; },
      async joinNode(node, via) { joins.push({ id, node, via }); },
      // the event an IM contact is in when nothing said which (relay ensureNode): not what these tests probe
      async ensureNode() { return null; },
      async inbound(contact) {
        turns += 1;
        return { reply: JSON.stringify({ contact }), to: 'test-probe', message_id: 'local' };
      },
    };
  },
};

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/__test/email' && request.method === 'POST') {
      const raw = await request.text();
      let reply = '';
      await relay.email({ raw, from: 'sender@example.invalid', to: 'bot@example.invalid',
        async reply(message) { reply = message.to; } }, { ...env, CONTACT: env.CONTACT_REAL }, {});
      return Response.json({ reply });
    }
    if (path === '/__test/probes') return Response.json({ queued, turns, queueEntries, joins, personOps });
    if (path === '/__test/person-fixture' && request.method === 'POST') {
      const { handle, snapshot } = await request.json();
      return Response.json(await env.PERSON_REAL.get(env.PERSON_REAL.idFromName(handle)).loadAll(snapshot));
    }
    if (path === '/__test/person' && request.method === 'POST') {
      const { handle, op, args } = await request.json();
      const person = env.PERSON_REAL.get(env.PERSON_REAL.idFromName(handle));
      return Response.json({ result: await person[op](...args) });
    }
    if (path === '/__test/person-retrieval' && request.method === 'POST') {
      const { handle, grant } = await request.json();
      const person = env.PERSON_REAL.get(env.PERSON_REAL.idFromName(handle));
      return Response.json({
        evidence: await person.evidence([1], 8, grant),
        result: await person.retrieve('fixture query', 'Fixture', 8, '', grant),
      });
    }
    if (path === '/__test/thread' && request.method === 'POST') {
      const { name, op, args = [] } = await request.json();
      const thread = env.CONTACT_REAL.get(env.CONTACT_REAL.idFromName(name));
      return Response.json({ result: await thread[op](...args) });
    }
    if (path.startsWith('/__test/gateway/')) {
      const url = new URL(request.url);
      url.pathname = path.slice('/__test/gateway'.length);
      const pending = [];
      const context = { waitUntil(promise) { pending.push(promise); } };
      const response = await gateway.fetch(new Request(url, request), {
        ...env,
        RELAY: { fetch(forwarded) { return relay.fetch(forwarded, { ...env, CONTACT: contactProbe }, context); } },
      });
      await Promise.all(pending);
      return response;
    }
    if (path === '/__test/owner') {
      const contact = new URL(request.url).searchParams.get('contact');
      const thread = env.CONTACT_REAL.get(env.CONTACT_REAL.idFromName('owner-probe'));
      const reach = await thread.reachNow(contact);
      return Response.json({ handle: reach.asker.self });
    }
    if (path === '/__test/im' && request.method === 'POST') {
      const { identity, text } = await request.json();
      return Response.json({ reply: await handleImBinding(env, identity, text) });
    }
    if (path.startsWith('/__test/relay/')) {
      const url = new URL(request.url);
      url.pathname = path.slice('/__test/relay'.length);
      const pending = [];
      const context = { waitUntil(promise) { pending.push(promise); } };
      let identityBinding = env.IDENTITY;
      if (request.headers.get('x-test-reject-resolve') === '1') {
        identityBinding = {
          idFromName(name) { return env.IDENTITY.idFromName(name); },
          get(id) {
            return {
              call(op, input) {
                return op === 'resolve'
                  ? { ok: false, error: 'identity_conflict' }
                  : env.IDENTITY.get(id).call(op, input);
              },
            };
          },
        };
      }
      const contactBinding = request.headers.get('x-test-real-contact') === '1' ? env.CONTACT_REAL : {
        idFromName: name => name,
        get: name => name.startsWith('wxkf-pull|') ? env.CONTACT_REAL.get(env.CONTACT_REAL.idFromName(name)) : contactProbe.get(name),
      };
      const personBinding = request.headers.get('x-test-real-person') === '1' ? env.PERSON_REAL : personProbe;
      const response = await relay.fetch(new Request(url, request), { ...env, CONTACT: contactBinding, PERSON: personBinding, IDENTITY: identityBinding }, context);
      await Promise.all(pending);
      return response;
    }
    if (path === '/__test/rpc' && request.method === 'POST') {
      const { op, input } = await request.json();
      const stub = env.IDENTITY.get(env.IDENTITY.idFromName('registry-v1'));
      return Response.json(await stub.call(op, input));
    }
    if (path === '/__test/principal') {
      return Response.json({ principal: await webPrincipal(request, env) });
    }
    const response = await handleIdentityRequest(request, env);
    return response || new Response('Not found', { status: 404 });
  },
};
