import { resolveRoute } from './http-routing.js';
import { DEFAULT_RELAY_ORIGIN } from "./hosts.js";
import { verifyRegistration } from "./join-network.js";
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'network.verify', path: '/network/verify/:handle', methods: ["POST"], auth: 'public-handler',
    match: url => {
      const match = /^\/network\/verify\/([a-z][a-z0-9-]{1,39})$/.exec(url.pathname);
      return match && { handle: match[1] };
    },
    handle: ({ request, params, dependencies }) => verifyRegistration(request, dependencies.env, params.handle),
  },
  {
    id: 'public.home', path: '/', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/" && url.hostname === new URL(String(env?.RELAY_PUBLIC_URL || "").trim() || DEFAULT_RELAY_ORIGIN).hostname) ? {} : null; },
    handle: () => Response.json({ service: "relay", ok: true })
  },
];
export function matchRootHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
