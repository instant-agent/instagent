import { resolveRoute, runRoute } from './http-routing.js';
import { logEvent } from './observability.js';
import { fetchPublic, publicHttpUrl, readPublicText } from './public-fetch.js';
// 11-03, the user: "只能创建和设置，不能进行后续沟通" — an agent tool creates and sets up a person's bot (andbot-join) and
// connects their own service; it no longer reads an inbox or asks the network. /agent/inbox, /agent/ask and minting a key
// answer 410 gone; keys already given out stop working with them, and agentNote writes nothing. The code below them stays
// for the service check, which still runs.
const GONE = { error: "gone" };
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
// AGENT_CHECK_LOCAL (wrangler dev only, never set on the Worker): a test service on http://localhost may be checked
const local = (env, u) => !!env.AGENT_CHECK_LOCAL && u.protocol === "http:" && u.hostname === "localhost" && !u.username && !u.password;

function agentUrl(env, raw) {
  const url = new URL(raw);
  return local(env, url) ? url : publicHttpUrl(url, { httpsOnly: true });
}

export async function fetchAgentUrl(env, raw, options = {}) {
  const url = agentUrl(env, raw);
  if (local(env, url)) {
    const response = await fetch(url.href, { ...options, signal: options.signal || AbortSignal.timeout(20000), redirect: "manual" });
    if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
      await response.body?.cancel();
      throw new Error("local agent redirects are not allowed");
    }
    return response;
  }
  const { response } = await fetchPublic(url, {
    ...options, env, redirects: options.method === "POST" ? 0 : 3,
    validate: next => publicHttpUrl(next, { httpsOnly: true }),
  });
  return response;
}

// the person's service answers a one-time code before it is ever called with someone's question
async function endpointCheck(env, b, d) {
  let url = String(b.url || ""), protocol = String(b.protocol || ""), name = "";
  const cardUrl = String(b.card_url || "");
  if (cardUrl) {
    let u; try { u = agentUrl(env, cardUrl); } catch { return { error: "bad_url" }; }
    let card;
    try {
      const r = await fetchAgentUrl(env, u, { headers: { accept: "application/json", "user-agent": "and.bot relay (agent check)" } });
      if (!r.ok) return { error: "card_unreachable", status: r.status };
      const t = await readPublicText(r, 65536);
      if (t === null) return { error: "card_too_big" };
      card = JSON.parse(t);
    } catch { return { error: "card_not_json" }; }
    const ifs = Array.isArray(card.supportedInterfaces) ? card.supportedInterfaces : [];
    const rpc = ifs.find((x) => /jsonrpc/i.test(x.protocolBinding || x.transport || "")) || (card.url ? { url: card.url } : null);
    if (!rpc || typeof rpc.url !== "string" ||
        !(/^https:\/\//.test(rpc.url) || env.AGENT_CHECK_LOCAL && /^http:\/\/localhost:/.test(rpc.url))) return { error: "no_jsonrpc_interface" };
    url = rpc.url; protocol = "a2a"; name = String(card.name || "").slice(0, 80);
  }
  if (!d.protocols.includes(protocol)) return { error: "bad_protocol", protocols: d.protocols };
  try { agentUrl(env, url); } catch { return { error: "bad_url" }; }
  const nonce = "AB-" + hex(4).toUpperCase();
  const q = { question: `and.bot is connecting this service to its owner's profile. Reply with exactly this code and nothing else: ${nonce}`, history: [], via: "verify" };
  let said = "";
  try { said = (await d.channelAsk(env, String(b.handle || "verify"), { url, protocol, timeout_ms: 2e4 }, q)).answer || ""; }
  catch (e) { return { error: "agent_unreachable", detail: String(e?.message || e).slice(0, 160) }; }
  if (!said.includes(nonce)) return { error: "code_not_returned", said: said.slice(0, 160) };
  return { ok: true, url, protocol, name };
}

async function revoke(env, handle) {
  const key = await env.RL.get(`agentkeyof:${handle}`);
  if (!key) return { ok: true, none: true };
  const rec = await env.RL.get(`agentkey:${key}`, "json");
  if (rec?.contact) await env.RL.delete(`owner:${rec.contact}`);
  await env.RL.delete(`agentkey:${key}`);
  await env.RL.delete(`agentkeyof:${handle}`);
  return { ok: true };
}

export const agentToolRouteDefinitions = [
  { id: 'agent-tool.endpoint-check', path: '/admin/endpoint-check', methods: ['POST'], auth: 'admin',
    match: url => url.pathname === '/admin/endpoint-check' ? {} : null,
    handle: async ({ request, dependencies: { env, d } }) => json(await endpointCheck(env, await request.json().catch(() => ({})), d)) },
  { id: 'agent-tool.key', path: '/admin/agent-key/:handle', methods: null, auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/agent-key\/([\w-]+)$/); return m && { handle: m[1].toLowerCase() }; },
    handle: async ({ request, params: { handle }, dependencies: { env } }) => {
      if (request.method === 'POST') return json(GONE, 410);
      if (request.method === 'DELETE') return json(await revoke(env, handle));
      return null;
    } },
];
export const agentToolRouteGuards = {
  admin: ({ request, url, dependencies: { env, d } }) => d.authed(request, url, env) ? null : json({ error: 'unauthorized' }, 401),

};
export function matchAgentToolRoute(request, url) { return resolveRoute(agentToolRouteDefinitions, request, url); }
export async function agentRoutes(req, env, url, d) {
  const match = matchAgentToolRoute(req, url);
  return match ? runRoute(match, req, url, { env, d }, agentToolRouteGuards) : null;
}
