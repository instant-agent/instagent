// A relay stand-in's GET /admin/owner (contact-owner.js): the bot each contact owns by the identity registry, from
// `owners` (a contact not in it owns none). Every other request goes to the fetch the fixture has now: a test that
// sets env.RELAY.fetch keeps the owner answer, and one that wraps the old fetch calls the old one, not itself.
export function relayWithOwners(fetch, owners = new Map(), exists = () => false) {
  let inner = async request => {
    const match = new URL(request.url).pathname.match(/^\/admin\/agent\/([^/]+)\/exists$/);
    if (match && request.method === 'GET') {
      const live = !!await exists(match[1]);
      return Response.json({ exists: live, live });
    }
    return fetch(request);
  };
  const answer = request => {
    const url = new URL(request.url);
    if (url.pathname !== '/admin/owner' || request.method !== 'GET') return null;
    const contact = String(url.searchParams.get('contact') || '').toLowerCase();
    const handle = owners.get(contact);
    if (handle instanceof Error) return Response.json({ error: 'identity_unavailable' }, { status: 503 });
    return Response.json({ contact, handle: handle ?? null });
  };
  return {
    owners,
    get fetch() { const current = inner; return async request => answer(request) || current(request); },
    set fetch(next) { inner = next; },
  };
}
