import { routes as publicRoutes } from '../../relink-relay/live/public-http-routes.js';
import { routes as adminRoutes } from '../../relink-relay/live/admin-http-routes.js';
import { routes as mediaRoutes } from '../../relink-relay/live/admin-media-http-routes.js';
import { routes as toolRoutes } from '../../relink-relay/live/admin-tools-http-routes.js';
import { routes as debugRoutes } from '../../relink-relay/live/debug-http-routes.js';
import { resolveRoute, runRoute, withHttpRouting } from '../../relink-relay/live/http-routing.js';
export const adminDefinitions = [...mediaRoutes, ...toolRoutes, ...adminRoutes, ...debugRoutes];
export const definitions = [...publicRoutes, ...adminDefinitions];
export const json = (value, status = 200) => Response.json(value, { status });
export function request(path, method = 'GET', body) {
  return new Request('https://fixture.example' + path, { method, ...body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) } });
}
export function matched(path, method = 'GET', env = {}) {
  const req = request(path, method);
  return resolveRoute(definitions, req, new URL(req.url), { env });
}
export function invoke(path, method = 'GET', body, dependencies = {}, allowed = true) {
  const req = request(path, method, body), url = new URL(req.url), env = dependencies.env || {};
  const match = resolveRoute(definitions, req, url, { env });
  if (!match) throw new Error('No route for ' + method + ' ' + path);
  return withHttpRouting(() => runRoute(match, req, url, { env, ctx: { waitUntil() {} }, json, ...dependencies }, {
    admin: () => allowed ? null : json({ error: 'unauthorized' }, 401),
    'public-handler': () => null,
    'stash-token': () => false,
  }));
}
export function kvFixture(initial = {}) {
  const state = new Map(Object.entries(initial)), writes = [];
  return { state, writes, env: { RL: {
    get: async (key, type) => { const value = state.get(key); return value === undefined ? null : type === 'json' && typeof value === 'string' ? JSON.parse(value) : value; },
    put: async (key, value) => { writes.push(['put', key]); state.set(key, value); },
    delete: async key => { writes.push(['delete', key]); state.delete(key); },
    list: async ({ prefix = '' }) => ({ keys: [...state.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }),
  } } };
}
export function samplePath(route) {
  const values = { token: 'a'.repeat(12), handle: 'fixture', node: 'fixture', talk: 'fixture', broadcast: 'b12345', key: 'fixture', image: 'c0', figure: route.path.includes('figimg') ? 'a'.repeat(12) : '0', format: 'png', weight: '300', code: 'ABCD', action: 'push', picture: '0', avatar: '0' };
  if (route.path.includes('wecom')) values.action = 'status';
  if (route.path.includes('figimg')) values.format = 'jpg';
  if (route.path.includes('chat-material')) values.handle = 'c_fixture';
  return route.path.replace(/:([a-z]+)\??/gi, (_, key) => values[key]);
}
