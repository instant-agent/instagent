import { resolveRoute } from './http-routing.js';
import { secretEqual } from './identity-im.js';

export const mcpRouteDefinitions = [
  { id: 'mcp.key', path: '/mcp-key', methods: ['GET', 'POST'], auth: 'mcp-key-page',
    match: url => url.pathname === '/mcp-key' ? {} : null,
    handle: ({ request, url, dependencies: d }) => d.mcpKey(request, d.env, url) },
  { id: 'mcp.bearer', path: '/mcp', methods: null, auth: 'connector-handler',
    match: url => url.pathname === '/mcp' ? {} : null,
    handle: ({ request, dependencies: d }) => {
      const key = /^Bearer (mk_[a-f0-9]{24})$/i.exec(request.headers.get('authorization') || '')?.[1];
      return key ? d.mcpHandle(request, d.env, key, true) : new Response(null, { status: 401, headers: { 'www-authenticate': 'Bearer' } });
    } },
  { id: 'mcp.rpc', path: '/mcp/:key', methods: null, auth: 'connector-handler',
    match: url => { const m = url.pathname.match(/^\/mcp\/(mk_[a-f0-9]{24})$/); return m && { key: m[1] }; },
    handle: ({ request, params, dependencies: d }) => d.mcpHandle(request, d.env, params.key) },
  { id: 'mcp.upload', path: '/mcp-upload/:token', methods: null, auth: 'upload-handler',
    match: url => { const m = url.pathname.match(/^\/mcp-upload\/(mu_[a-f0-9]{32})$/); return m && { token: m[1] }; },
    handle: ({ request, params, dependencies: d }) => d.mcpUpload(request, d.env, params.token) },
];
export function matchMcpRoute(request, url) { return resolveRoute(mcpRouteDefinitions, request, url); }
export const mcpRouteGuards = {
  'mcp-key-page': async ({ request, dependencies: { env, json } }) => {
    return null;
  },
  // Existing handlers validate connector/upload credentials before consuming data.
  'connector-handler': () => null,
  'upload-handler': () => null,
};
