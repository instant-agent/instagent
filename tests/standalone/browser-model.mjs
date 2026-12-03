import { WorkerEntrypoint } from 'cloudflare:workers';

function fixtureReply(request) {
  const messages = (request.messages || []).map(message => String(message.content)).join('\n');
  if (messages.includes('Summarize the named person for their personal profile')) {
    return JSON.stringify({ oneliner: 'Studies fictional alpine orchids.', life: '', themes: ['Alpine orchids'], projects: ['Paper Orchid'], views: [], looking_for: '' });
  }
  if (/what colour are the paper markers/i.test(messages)) return 'The paper markers are violet.';
  return '{}';
}

export class LLM extends WorkerEntrypoint {
  async chat(request) {
    return { ok: true, status: 200, text: fixtureReply(request) };
  }

  async chatStream(request) {
    return new Response(fixtureReply(request)).body;
  }
}

export default { fetch: () => new Response(null, { status: 404 }) };
