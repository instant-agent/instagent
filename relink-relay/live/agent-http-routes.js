import { resolveRoute } from './http-routing.js';
import { readRpcBody, tooLargeRpc } from './rpc-limits.js';
import { namedProfile, profileOrNull, PROFILE_UNAVAILABLE } from './context/profile-read.js';

function agentMatch(pattern, aliases, lower = false) {
  return (url, request, { reserved }) => {
    const sub = url.hostname.match(/^([\w-]+)\.and\.bot$/)?.[1]?.toLowerCase();
    const own = sub && !reserved.has(sub) ? sub : null;
    if (own && aliases.includes(url.pathname)) return { handle: own };
    const match = url.pathname.match(pattern);
    return match ? { handle: lower ? match[1].toLowerCase() : match[1] } : null;
  };
}

export const publicAgentRoutes = [
  { id: 'agent.card.public', path: '/a/:handle/card', methods: ['GET'], auth: 'public-profile',
    match: agentMatch(/^\/a\/([\w-]+)\/(?:card|\.well-known\/agent-card\.json)$/, ['/card', '/.well-known/agent-card.json'], true),
    handle: ({ url, dependencies: d, authorization }) => d.json(d.card(authorization, url, d.env)) },
  // what anyone may see on a person's own address (1.3, 11-28: every chosen handle is <handle>.neu.rip at once, the
  // site building the page from here): name, institution, role, photo, venue, public facets; never what they look for
  { id: 'agent.profile.public', path: '/a/:handle/profile', methods: ['GET'], auth: 'public-profile',
    match: agentMatch(/^\/a\/([\w-]+)\/profile$/, ['/profile'], true),
    // while SCENE_PAGES is on, also the owner's switch, their scene and whether their agent answers visitors (context/scene-page.js,
    // given by the entry as sceneFields, sceneVisit and sceneLookPut, so this table stays importable without the runtime)
    handle: async ({ params, dependencies: d, authorization }) => d.json({ ...await d.personPublic(d.env, params.handle, authorization), ...await d.sceneFields(d.env, params.handle, authorization) }) },
  // a visitor's question on the person's own page (11-30, context/scene-page.js): this person's agent only, the visitor grant
  { id: 'agent.visit.public', path: '/a/:handle/visit', methods: ['POST'], auth: 'scene-visit',
    match: agentMatch(/^\/a\/([\w-]+)\/visit$/, [], true), handle: (input) => input.dependencies.sceneVisit(input) },
  // what a visitor can take away whole from that page (11-30, context/visit-downloads.js): the same guard and visitor grant
  { id: 'agent.downloads.public', path: '/a/:handle/downloads', methods: ['GET'], auth: 'scene-visit',
    match: agentMatch(/^\/a\/([\w-]+)\/downloads$/, [], true), handle: (input) => input.dependencies.sceneDownloads(input) },
  // the scene's text in a viewer's own language, made once (11-30, context/scene-page.js sceneLangRoute)
  { id: 'agent.scenelang.public', path: '/a/:handle/scene-lang', methods: ['POST'], auth: 'scene-visit',
    match: agentMatch(/^\/a\/([\w-]+)\/scene-lang$/, [], true), handle: (input) => input.dependencies.sceneLangRoute(input) },
  { id: 'agent.rpc.public', path: '/a2a/:handle', methods: ['POST'], auth: 'personal-key',
    match: agentMatch(/^\/a2a\/([\w-]+)$/, ['/'], true),
    handle: ({ params, dependencies: d, authorization: a }) => d.a2a(d.env, params.handle, a.rpc, a.grant, a.caller) },
];

// null methods preserves legacy card/mailbox behavior for methods other than GET.
// The public .well-known path alias historically did not accept admin credentials;
// only the personal-host alias does on the admin path.
export const adminAgentRoutes = [
  { id: 'agent.card.admin', path: '/a/:handle/card', methods: null, auth: 'admin',
    match: agentMatch(/^\/a\/([\w-]+)\/card$/, ['/card', '/.well-known/agent-card.json']),
    handle: async ({ url, params, dependencies: d }) => {
      const stub = d.doStub(d.env.PERSON, params.handle);
      const profile = await profileOrNull(() => stub.profile()).catch(() => undefined);
      if (profile === undefined) return d.json({ error: PROFILE_UNAVAILABLE }, 503);
      return profile ? d.json(d.card(profile, url, d.env)) : d.json({ error: 'not_found' }, 404);
    } },
  { id: 'agent.ask', path: '/a/:handle/ask', methods: ['POST'], auth: 'admin',
    match: agentMatch(/^\/a\/([\w-]+)\/ask$/, ['/ask']), handle: adminAsk },
  // a person's scene spec, written by ops (scripts/scenes/load-specs.mjs), checked against the manifest
  { id: 'agent.look.admin', path: '/a/:handle/look', methods: ['PUT'], auth: 'admin',
    match: agentMatch(/^\/a\/([\w-]+)\/look$/, [], true), handle: (input) => input.dependencies.sceneLookPut(input) },
  { id: 'agent.ping', path: '/a/:handle/ping', methods: ['POST'], auth: 'admin',
    match: agentMatch(/^\/a\/([\w-]+)\/ping$/, ['/ping']),
    handle: async ({ request, params, dependencies: d }) => d.json(await d.doStub(d.env.PERSON, params.handle).ping(await request.json())) },
  { id: 'agent.mailbox', path: '/a/:handle/mailbox', methods: null, auth: 'admin',
    match: agentMatch(/^\/a\/([\w-]+)\/mailbox$/, ['/mailbox']),
    handle: async ({ params, dependencies: d }) => d.json(await d.doStub(d.env.PERSON, params.handle).mailbox()) },
  { id: 'agent.rpc.admin', path: '/a2a/:handle', methods: ['POST'], auth: 'admin',
    match: agentMatch(/^\/a2a\/([\w-]+)$/, ['/']),
    handle: async ({ request, params, dependencies: d }) => {
      const body = await readRpcBody(request);
      return body.tooLarge ? d.json(tooLargeRpc(), 413) : d.a2a(d.env, params.handle, body.value);
    } },
];

export function matchAgentRoute(request, url, reserved, admin) {
  // Public credentials retain the public protocol where it exists. Otherwise
  // identify an admin interface before its guard denies access (still 401).
  return (!admin && resolveRoute(publicAgentRoutes, request, url, { reserved })) ||
    resolveRoute(adminAgentRoutes, request, url, { reserved });
}

export function publicProfile({ params, dependencies: d }) {
  return namedProfile(d.doStub(d.env.PERSON, params.handle), d.json);
}

export async function personalKey(input) {
  // Preserve the protocol's profile -> body-size -> key -> rate -> scope order.
  const profile = await publicProfile(input);
  if (profile instanceof Response) return profile;
  const { request: req, params: { handle: ah }, dependencies: d } = input;
  const { env, json, hourly, nodeState, doStub, grantFor, eventsOf, inviteOnly, flagOn, ownerOf, grantWire } = d;
  const key = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const body = await readRpcBody(req);
  if (body.tooLarge) return json(tooLargeRpc(), 413);
  const rpc = body.value;
  const deny = (code, message, status) => json({ jsonrpc: "2.0", id: rpc?.id ?? null, error: { code, message } }, status);
  if (env.INTERCONTEXT_NETWORK === "off") {
    if (!/^mk_[a-f0-9]{24}$/.test(key)) return deny(-32001, "A personal connector key is required.", 401);
    try {
      const rec = await env.RL.get(`mcpkey:${key}`, "json");
      if (!rec?.contact || !rec.handle || await d.personOf(env, rec.contact) !== rec.handle) return deny(-32001, "Unknown connector owner.", 401);
      if (!await hourly(env, `a2a:${key}`, 60)) return deny(-32002, "rate limited", 429);
      const scope = await nodeState(env);
      const g = grantFor(scope, ah, { self: rec.handle, events: [], follows: [] });
      const grant = await doStub(env.PERSON, ah).personalGrant(grantWire(g), rec.handle);
      if (grant.level === "none") return deny(-32003, "The owner has not shared this agent with the caller.", 403);
      return { rpc, grant, caller: { contact: rec.contact, key } };
    } catch {
      return deny(-32000, "Permission check unavailable.", 503);
    }
  }
  if (!/^mk_[a-f0-9]{24}$/.test(key) || !await env.RL.get(`mcpkey:${key}`)) return deny(-32001, "Authorization: Bearer <key> required. Get a key at https://relay.and.bot/mcp-key", 401);
  if (!await hourly(env, `a2a:${key}`, 60)) return deny(-32002, "rate limited: 60 calls an hour per key", 429);
  // the key is a contact like any other (11-21, the user: "这个不行的，任何人进入，如果没有从特邀token进入，就必须去进行相关的
  // 注册"): the bot answers with what it opens to that contact, by the events both are in and its own rules. A key
  // nobody invited anywhere shares no event with anyone, so an invitation-only event's bots (listed or not) do not
  // answer it. Before, no grant was passed and every bot answered every key in full.
  const rec = await env.RL.get(`mcpkey:${key}`, "json").catch(() => null);
  if (env.RELAY_ENV === "staging" && !rec?.t) return deny(-32001, "Authorization: Bearer <key> required", 401);
  const ns = await nodeState(env).catch(() => null);
  if (!ns) return deny(-32000, "temporarily unavailable", 503);
  const events = rec?.contact ? await doStub(env.CONTACT, rec.contact + "|enam").nodesOf().catch(() => []) : [];
  const g = grantFor(ns, ah, { self: null, events, follows: [] });
  // (an event whose member list is not written counts everyone as a member, so it says nothing about this bot)
  if (!g || g.level === "none" || !g.shared?.length && eventsOf(ns, ah).some((e) => ns.members[e] !== null && inviteOnly(env, e))) return deny(-32003, "this bot is not open to this key: it answers the people it shares an event with", 403);
  const track = rec?.contact && await flagOn(env, "A2A_CONTEXT", rec.contact, () => ownerOf(env, rec.contact));
  return { rpc, grant: grantWire(g), caller: track ? { contact: rec.contact, key } : null };
}

async function adminAsk({ request, params: { handle }, dependencies: d }) {
  const { env, json, crossContext, askPerson } = d, b = await request.json();
  let about = {};
  if (Array.isArray(b.about) && b.about.length) {
    const pool = await env.RL.get('dir', 'json') || [];
    const cx = await crossContext(env, { log: [] }, pool, b.about, String(b.question || ''), handle).catch(() => ({}));
    about = { others: cx.others || [] };
  }
  const t0 = Date.now();
  const result = await askPerson(env, handle, String(b.question || ''), b.history || [], b.asker_role, null,
    { scene: b.scene || 'a2a', ...about, prefetch: b.prefetch !== false, grant: { level: 'all' } }, { via: 'api' });
  return json({ ...result, ms: Date.now() - t0 });
}
