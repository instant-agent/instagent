import { resolveRoute } from './http-routing.js';
import { DEFAULT_RELAY_ORIGIN } from "./hosts.js";
// Ordered definitions preserve legacy path/method acceptance and fallthrough.
export const routes = [
  {
    id: 'public.home', path: '/', methods: ["GET"], auth: 'public-handler',
    match: (url, req, { env }) => { const p = url.pathname; return (p === "/" && url.hostname === new URL(String(env?.RELAY_PUBLIC_URL || "").trim() || DEFAULT_RELAY_ORIGIN).hostname) ? {} : null; },
    handle: async ({ request: req, url, params: { }, dependencies: { env, ctx, CHAT_PAGE }, authorization }) => {

      return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } });
    }
  },
];
export function matchRootHttpRoute(request, url, env) { return resolveRoute(routes, request, url, { env }); }
