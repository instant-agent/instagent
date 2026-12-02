import { AsyncLocalStorage } from 'node:async_hooks';

// Shared by spans within one HTTP request, never by concurrent requests.
const requests = new AsyncLocalStorage();
export function withHttpRouting(operation) {
  return requests.run({ http_route_source: 'unresolved', http_phase: 'normalization' }, operation);
}
export function httpRouteFields() { return { ...requests.getStore() }; }
export function routePhase(phase) {
  const state = requests.getStore();
  if (state) state.http_phase = phase;
}
export function recordRoute(route) {
  const state = requests.getStore();
  if (state) Object.assign(state, {
    route_id: route.id, http_route: route.path, http_auth: route.auth,
    http_route_source: 'matched', http_phase: 'authorization',
  });
}

// Called once, before handle aliases are resolved. Keep the request body and
// credentials intact; this is an entry alias, not a redirect.
export function normalizeRelayRequest(request) {
  const url = new URL(request.url);
  if (url.hostname !== 'api.and.bot' || (url.pathname !== '/relay' && !url.pathname.startsWith('/relay/'))) return request;
  url.hostname = 'relay.and.bot';
  url.pathname = url.pathname.slice(6) || '/';
  return new Request(url, request);
}

// The result carries the handler and parameters that will execute. Observers
// consume that result instead of maintaining another set of matching rules.
export function resolveRoute(routes, request, url, context = {}) {
  for (const route of routes) {
    if (route.methods && !route.methods.includes(request.method)) continue;
    const params = route.match(url, request, context);
    if (params) return { route, params };
  }
  return null;
}

export async function runRoute(match, request, url, dependencies, guards) {
  const { route, params } = match;
  recordRoute(route);
  if (dependencies.env?.INTERCONTEXT_NETWORK === 'off' && networkRoute(route.id)) {
    return Response.json({ error: 'network_unavailable' }, { status: 404 });
  }
  // No implicit allow policy, including for public routes.
  const guard = guards?.[route.auth];
  if (!guard) throw new Error('Missing HTTP route guard');
  const result = await guard({ request, url, params, dependencies });
  if (result instanceof Response) return result;
  routePhase('handler');
  return route.handle({ request, url, params, dependencies, authorization: result });
}

// These routes operate on the directory, event membership, matches, introductions or groups.
// Personal identity, sharing policy, direct agent calls, event programme and calendar routes stay live.
function networkRoute(id) {
  if (id === 'network.policy') return false;
  if (id.startsWith('d.m.')) return true;
  return /^(network\.|event-room\.|sim\.|web\.(connections|gathers|hf\.|sim$|viewed$|opened$)|ops\.(wanted|groups|links|neurips\.page)|admin\.(pairs|wanted|knock|conncard|conn\.|fold|graph-pid|index-check|presets|dir-|people-|matchpics|find-compare|life-clean|rewant|judge-parts|routetest)|registry\.any$|find\.post$)/.test(id);
}
