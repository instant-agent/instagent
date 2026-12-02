import { resolveRoute } from './http-routing.js';
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'public.home', path: '/', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/" && url.hostname === "relay.and.bot") ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, CHAT_PAGE }, authorization }) => {

      return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } });
    }
  },
];
export function matchRootHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
