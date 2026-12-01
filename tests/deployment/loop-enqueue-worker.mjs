// Local fixture: the production relay's /loop webhook with a contact object whose enqueue can be made to fail.
import relay, { RateCount, IdentityRegistry } from '../../relink-relay/live/index.js';
export { RateCount, IdentityRegistry };

let failNext = 0;
const queued = [];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/fixture/fail') { failNext = Number(url.searchParams.get('n') || 1); return Response.json({ ok: true }); }
    if (url.pathname === '/fixture/queued') return Response.json(queued);
    const CONTACT = {
      idFromName: (name) => name,
      get: () => ({
        async enqueue(contact, text) {
          if (failNext > 0) { failNext--; throw new Error('contact object unavailable'); }
          queued.push({ contact, text });
        },
        // what the IDENTITY path asks of the thread before it enqueues
        async setLang() {},
        async joinNode() { return {}; },
        async ensureNode() {},
      }),
    };
    return relay.fetch(request, { ...env, CONTACT }, ctx);
  },
};
