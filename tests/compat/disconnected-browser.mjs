import relay, { PersonAgent as RelayPersonAgent } from '../../relink-relay/live/index.js';
export { ContactThread, IdentityRegistry } from '../../relink-relay/live/index.js';

// Material is written only when every piece has its vector (11-25, PR #70), and no phase has an AI binding: the
// pieces a person's bot stores get a fixed one, in the old Worker and the new alike.
export class PersonAgent extends RelayPersonAgent {
  constructor(ctx, env) {
    super(ctx, { ...env, AI: { run: async (_model, input) => {
      if (!Array.isArray(input?.documents)) throw new Error('no model in the compatibility test');
      return { data: input.documents.map(() => [1, 0]) };
    } } });
  }
}

export default {
  async fetch(req, env, ctx) {
    if (new URL(req.url).pathname !== '/chat') return relay.fetch(req, env, ctx);

    // Hold the synthetic turn until the browser has closed the real response stream.
    const { promise: disconnected, resolve: resume } = Promise.withResolvers();
    const CONTACT = {
      idFromName: name => env.CONTACT.idFromName(name),
      get(id, options) {
        const thread = env.CONTACT.get(id, options);
        return {
          async inbound(contact, text, replyTo, onPart) {
            await disconnected;
            const reply = 'Fixture answer to ' + text;
            await onPart(reply);
            return { reply, to: 'fixture', parts: 1 };
          },
          imNudge: (...args) => thread.imNudge(...args),
          keepPersonalWebReply: (...args) => thread.keepPersonalWebReply(...args),
          connTakeOver: (...args) => thread.connTakeOver(...args),
          pulseAdd: (...args) => thread.pulseAdd(...args),
          // the still-answering note (11-28); an older relay never asks for these
          webTurnBegin: (...args) => thread.webTurnBegin(...args),
          webTurnEnd: (...args) => thread.webTurnEnd(...args),
        };
      },
    };
    const pending = [];
    const response = await relay.fetch(req, { ...env, CONTACT }, { waitUntil(work) { pending.push(work); } });
    if (!response.ok) return response;
    const reader = response.body.getReader();
    const first = await reader.read();
    await reader.cancel();
    resume();
    // Finish the turn's waitUntil work before the test shuts down this version.
    await Promise.all(pending);
    return Response.json(JSON.parse(new TextDecoder().decode(first.value)));
  },
};
