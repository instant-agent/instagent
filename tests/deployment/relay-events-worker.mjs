// Local fixture for event types that do not arrive through HTTP in production.
import relay, { RateCount } from '../../relink-relay/live/index.js';
export { RateCount };

export default {
  async fetch(request, env) {
    const input = await request.json();
    const calls = [];
    const pending = [];
    const ctx = { waitUntil: (promise) => pending.push(promise) };
    if (input.event === 'cron') {
      const RL = {
        async get(key) { calls.push(key); return null; },
        async list({ prefix }) { calls.push(prefix); return { keys: [] }; },
      };
      const CONTACT = {
        idFromName: (name) => name,
        get: (id) => ({
          async matchStart({ node }) { calls.push(node); },
          async matchCron(options) { calls.push({ id, ...options }); },
        }),
      };
      await relay.scheduled({ scheduledTime: Date.UTC(2026, 0, 1, 12, 0) }, {
        RL, CONTACT, RELAY_ENV: input.environment, MATCH_CRON: 'fixture-event', ...input.match,
      }, ctx);
    } else {
      const CONTACT = {
        idFromName: (name) => name,
        get: () => ({ async inbound(contact, text) { calls.push({ contact, text }); return { reply: 'Fixture reply' }; } }),
      };
      await relay.email({
        from: input.from, to: 'bot@example.test', raw: input.raw,
        async reply(message) { calls.push({ to: message.to, from: message.from }); },
      }, { ...env, CONTACT }, ctx);
    }
    await Promise.all(pending);
    return Response.json(calls);
  },
};
