import { resolveRoute, runRoute } from '../http-routing.js';

// An invitation's contact candidates, handed to the person's own agent when they accept (docs/INVITEE-CONTEXT.md §6).
// Only a page of ours that checked their invitation may say whose agent this is (x-agent-key + x-agent-handle,
// AGENT_VOUCH_KEY), and only for that handle; on staging the test environment's code goes with it.
const seedPath = (url) => {
  const m = url.pathname.match(/^\/contact-seed\/([a-z][a-z0-9-]{1,40})$/);
  return m ? { handle: m[1] } : null;
};
const adminSeedPath = (url) => {
  const m = url.pathname.match(/^\/admin\/contact-seed\/([a-z][a-z0-9-]{1,40})$/);
  return m ? { handle: m[1] } : null;
};

export const contactRouteDefinitions = [
  { id: 'contact.seed', path: '/contact-seed/:handle', methods: ['POST'], auth: 'agent-vouch', match: seedPath,
    handle: async ({ request, params, dependencies: d }) => {
      const body = await request.json().catch(() => null);
      if (!body || !Array.isArray(body.items)) return d.json({ error: 'bad_request' }, 400);
      return d.json(await d.person(params.handle).seedContacts(body.items));
    } },
  // an operator removing given contacts again, by key or by status (11-30): the keys hold the values, so they travel in
  // the body, never in the URL or a log line; the answer is counts only
  { id: 'contact.seed.delete', path: '/admin/contact-seed/:handle', methods: ['DELETE'], auth: 'admin', match: adminSeedPath,
    handle: async ({ request, params, dependencies: d }) => {
      const body = await request.json().catch(() => null);
      if (!body || (body.keys != null && !Array.isArray(body.keys))) return d.json({ error: 'bad_request' }, 400);
      return d.json(await d.person(params.handle).contactSeedDelete({ keys: body.keys || null, status: body.status || null }));
    } },
];

export const contactRouteGuards = {
  'agent-vouch': async ({ request, params, dependencies: { env, json, vouched, secretEqual } }) => {
    if (env.RELAY_ENV === 'staging' && !await secretEqual(request.headers.get('x-testenv') || '', env.TESTENV_CODE || '')) return json({ error: 'test_only' }, 403);
    return await vouched(request) === params.handle ? null : json({ error: 'forbidden' }, 403);
  },
  admin: ({ request, dependencies: { json, authed } }) => authed(request) ? null : json({ error: 'unauthorized' }, 401),
};

export function matchContactRoute(request, url) { return resolveRoute(contactRouteDefinitions, request, url); }

export async function contactRoutes(request, url, dependencies) {
  const match = matchContactRoute(request, url);
  return match ? runRoute(match, request, url, dependencies, contactRouteGuards) : null;
}
