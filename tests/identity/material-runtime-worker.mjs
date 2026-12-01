// Local-only test entrypoint. Never deploy.
import { PersonAgent } from '../../relink-relay/live/index.js';

// the embedding model, with one switch: a piece that says "missing-vector" gets none
export class IndexedPerson extends PersonAgent {
  constructor(ctx, env) {
    super(ctx, { ...env, AI: {
      run: async (_model, input) => ({
        data: input.documents.map((text) => text.includes('missing-vector') ? [] : [1, 0]),
      }),
    } });
  }
}

export default {
  async fetch(request, env) {
    const agent = env.PERSON.get(env.PERSON.idFromName('fixture'));
    if (request.method === 'GET') return Response.json(await agent.sourceFull());
    const result = await agent.ingest(await request.json());
    return Response.json(result, { status: result.ok === false ? 503 : 200 });
  },
};
