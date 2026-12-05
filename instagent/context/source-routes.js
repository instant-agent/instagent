import { resolveRoute, runRoute } from '../http-routing.js';
import { requireProfile } from './profile-read.js';

const handleMatch = (pattern) => (url) => {
  const match = url.pathname.match(pattern);
  return match ? { handle: match[1].toLowerCase() } : null;
};
const sources = handleMatch(/^\/admin\/sources\/([\w-]+)$/);
const text = handleMatch(/^\/admin\/srctext\/([\w-]+)$/);

// Authentication is explicit, not inherited from a branch's position in index.js.
export const sourceRouteDefinitions = [
  { id: 'sources.text.read', path: '/admin/srctext/:handle', methods: ['GET'], auth: 'admin', match: text,
    handle: async ({ params, dependencies: d }) => d.json({ handle: params.handle, sources: await d.person(params.handle).sourcesWhole() }) },
  { id: 'sources.text.fill', path: '/admin/srctext/:handle', methods: ['POST'], auth: 'admin', match: text,
    handle: async ({ request, params, dependencies: d }) => {
      const body = await request.json().catch(() => ({}));
      return d.json(await d.person(params.handle).srcTextFill(body.sources, body.force === true));
    } },
  { id: 'sources.read', path: '/admin/sources/:handle', methods: ['GET'], auth: 'admin', match: sources,
    handle: async ({ url, params, dependencies: d }) => {
      const agent = d.person(params.handle);
      if (url.searchParams.get('crawl_merge') === '1') {
        return await requireProfile(agent, d.json) || d.json({ crawl_merge: 1 });
      }
      return d.json(url.searchParams.get('full') === '1' ? await agent.sourceFull() : await agent.sourceList());
    } },
  { id: 'sources.add', path: '/admin/sources/:handle', methods: ['POST'], auth: 'admin', match: sources, handle: writeSources('add') },
  { id: 'sources.extend', path: '/admin/sources/:handle/extend', methods: ['POST'], auth: 'admin',
    match: handleMatch(/^\/admin\/sources\/([\w-]+)\/extend$/), handle: writeSources('extend') },
  { id: 'sources.replace', path: '/admin/sources/:handle/replace', methods: ['POST'], auth: 'admin',
    match: handleMatch(/^\/admin\/sources\/([\w-]+)\/replace$/), handle: writeSources('replace') },
];

function writeSources(operation) {
  return async ({ request, params, dependencies: { person, publish, json } }) => {
    const handle = params.handle, agent = person(handle), body = await request.json();
    let result, refresh;
    if (operation === 'add' && body.prebuilt === true) {
      return json(await agent.addPrebuiltSource(body.sources?.[0], body.confirmed === true));
    }
    if (operation === 'extend') {
      result = await agent.extendSource(body.source);
      refresh = result.redigest;
    } else if (operation === 'replace') {
      result = await agent.replaceSource(body.source);
      refresh = !result.skipped;
    } else {
      result = await agent.addSources(body.sources || []);
      // A Join retry may still need to publish after the source was saved.
      refresh = result.added || (result.matched && (body.sources || []).some((source) => source?.source_key));
    }
    if (refresh) {
      const profile = await agent.profile(), digest = await agent.digest(true);
      await publish({ handle, name: profile.name, affiliation: profile.affiliation,
        city: profile.city, ...profile.venue ? { venue: profile.venue } : {}, focus: profile.focus, blurb: digest.blurb }, digest.summary);
    }
    return json(result);
  };
}

export function matchSourceRoute(request, url) { return resolveRoute(sourceRouteDefinitions, request, url); }

export async function sourceRoutes(request, url, dependencies, guards) {
  const match = matchSourceRoute(request, url);
  return match ? runRoute(match, request, url, dependencies, guards) : null;
}
