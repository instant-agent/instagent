// Local-only fixture: real HTTP routing and PersonAgent storage, fictional profile and model.
import relay from '../../relink-relay/live/index.js';
export * from '../../relink-relay/live/index.js';
import { createPersonAgent } from '../../relink-relay/live/context/person-agent.js';
export const PersonAgent = createPersonAgent({
  testEnvKeys: async () => {},
  llmJSON: async () => ({ template: 'stars', palette: ['#70bfff', '#daa766', '#ffffff'], props: ['brain', 'graph'], words: [], bg: '#051020' }),
});
export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    const p = env.PERSON.get(env.PERSON.idFromName('fixture-alice'));
    if (u.pathname === '/__fixture/seed') {
      await env.RL.put('owner:web-mfixture', 'fixture-alice');
      await p.patchProfile({ handle: 'fixture-alice', name: 'Fictional Alice', scene_page: true });
      return Response.json({ ok: true });
    }
    if (u.pathname === '/__fixture/profile') return Response.json(await p.profile());
    return relay.fetch(request, env, ctx);
  },
};
