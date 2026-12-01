// instagent.network/dashboard (11-30, the user: "地址就配在instagent.network/dashboard + token"): neu.rip's livehouse,
// served by the relay (relink-relay/live/neurip-live.js) and passed through here unchanged. The token stays after # in
// the address, the page sends it as x-ops-token, and the relay checks it; nothing is kept here.
// /dashboard/mcp (11-30, the user: "给一下dashboard的使用md 里面也加上mcp"): the same numbers for an agent, as an MCP
// server (Streamable HTTP, stateless JSON); Authorization: Bearer <the same token>. Read-only.
import { MONITORING_PAGE } from './ops-page.js';
import { isMonitoringWindow, readMonitoring } from './ops-metrics.js';

const RELAY = "https://relay.and.bot";
const MAP = { "/dashboard": "/neurips-live", "/dashboard/": "/neurips-live", "/dashboard/api": "/ops/api/neurips", "/dashboard/api/mail": "/ops/api/neurips-mail" };

const relay = (path, tok) => fetch(RELAY + path, { headers: tok ? { "x-ops-token": tok } : {}, cf: { cacheTtl: 0 } });

const WINDOWS = { today: null, "24h": 864e5, "7d": 7 * 864e5, all: "all" };
function fromOf(w) {
  const now = Date.now();
  if (w === "all") return 1;
  if (WINDOWS[w]) return now - WINDOWS[w];
  const d = new Date(now + 8 * 36e5); d.setUTCHours(0, 0, 0, 0); return d.getTime() - 8 * 36e5;   // today, Beijing time
}
const GROUPS = { say: ["msg"], out: ["out"], tap: ["tap", "entry", "open"], net: ["tool", "reply"], new: ["join", "bot"], match: ["match", "card", "room", "conn", "bcast"], err: ["err", "deny"] };

const TOOLS = [
  { name: "livehouse_board", description: "neu.rip livehouse numbers for a time window: people in the network, people who talked, turns per person, mutual connections, messages, taps, bots, matching runs, requests to meet, channels, turn speed (p50/p95), errors, the last 48 hours by hour, questions asked by more than one person, most-opened papers/posters/sessions.",
    inputSchema: { type: "object", properties: { window: { type: "string", enum: Object.keys(WINDOWS), description: "today (Beijing time, default), 24h, 7d or all" } } } },
  { name: "livehouse_invites", description: "The invitation funnel per batch (list, sent, delivered, mail opened, link opened, chatted, confirmed), each batch also split by group, tier, city and wave.",
    inputSchema: { type: "object", properties: {} } },
  { name: "livehouse_log", description: "The live log, newest first: what people wrote, how the network answered, taps and opens, newcomers and bots, matching and connections, errors. People appear as short ids, never names or numbers.",
    inputSchema: { type: "object", properties: { window: { type: "string", enum: Object.keys(WINDOWS) }, group: { type: "string", enum: Object.keys(GROUPS) }, q: { type: "string", description: "words that must all be in what people wrote" }, who: { type: "string", description: "one person's short id from an earlier row" }, limit: { type: "integer", minimum: 1, maximum: 300 }, offset: { type: "integer", minimum: 0 } } } },
];

async function call(name, a, tok) {
  a = a || {};
  let path;
  if (name === "livehouse_board") path = `/ops/api/neurips?from=${fromOf(a.window)}`;
  else if (name === "livehouse_invites") path = "/ops/api/neurips-mail";
  else if (name === "livehouse_log") {
    const p = new URLSearchParams({ log: "1", from: String(fromOf(a.window || "all")), limit: String(Math.min(300, Math.max(1, +a.limit || 50))), offset: String(Math.max(0, +a.offset || 0)) });
    if (GROUPS[a.group]) p.set("only", GROUPS[a.group].join(","));
    if (a.q) p.set("q", String(a.q).slice(0, 100));
    if (a.who) p.set("who", String(a.who).slice(0, 40));
    path = `/ops/api/neurips?${p}`;
  } else throw Object.assign(new Error(`unknown tool ${name}`), { code: -32602 });
  const r = await relay(path, tok);
  if (r.status === 401) throw Object.assign(new Error("unauthorized"), { code: -32001 });
  if (!r.ok) throw new Error(`relay ${r.status}`);
  return r.json();
}

async function mcp(req) {
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (req.method === "GET") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!tok) return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Authorization: Bearer <token> required" } }, 401);
  const body = await req.json().catch(() => null);
  const one = async (m) => {
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32600, message: "invalid request" } };
    if (m.id === undefined) return null;   // a notification
    try {
      if (m.method === "initialize") return { jsonrpc: "2.0", id: m.id, result: { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "neu.rip livehouse", version: "1.0.0" } } };
      if (m.method === "ping") return { jsonrpc: "2.0", id: m.id, result: {} };
      if (m.method === "tools/list") return { jsonrpc: "2.0", id: m.id, result: { tools: TOOLS } };
      if (m.method === "tools/call") {
        const d = await call(m.params?.name, m.params?.arguments, tok);
        return { jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify(d) }] } };
      }
      return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "method not found" } };
    } catch (e) {
      if (m.method === "tools/call" && !e.code) return { jsonrpc: "2.0", id: m.id, result: { isError: true, content: [{ type: "text", text: String(e.message || e) }] } };
      return { jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: String(e.message || e) } };
    }
  };
  if (Array.isArray(body)) { const out = (await Promise.all(body.map(one))).filter(Boolean); return out.length ? json(out) : new Response(null, { status: 202 }); }
  const out = await one(body);
  return out ? json(out, out.error?.code === -32001 ? 401 : 200) : new Response(null, { status: 202 });
}

const monitoringHeaders = {
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
};

async function monitorAuthorized(token, secret) {
  const valid = /^[A-Za-z0-9_-]{43}$/;
  if (!valid.test(token || '') || !valid.test(secret || '')) return false;
  const encoder = new TextEncoder();
  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  const message = encoder.encode('ops-page:api-monitoring');
  const [candidate, expected] = await Promise.all([
    crypto.subtle.importKey('raw', encoder.encode(token), algorithm, false, ['sign']),
    crypto.subtle.importKey('raw', encoder.encode(secret), algorithm, false, ['verify']),
  ]);
  const signature = await crypto.subtle.sign('HMAC', candidate, message);
  return crypto.subtle.verify('HMAC', expected, signature, message);
}

async function monitorApi(req, env, url) {
  const json = (body, status) => Response.json(body, { status, headers: monitoringHeaders });
  if (!await monitorAuthorized(req.headers.get('x-ops-token'), env?.OPS_MONITOR_TOKEN)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const window = url.searchParams.get('window') ?? '24h';
  if (!isMonitoringWindow(window)) return json({ error: 'invalid_window' }, 400);
  // Use complete minutes, so the same upper bound can be entered in the Cloudflare console.
  const now = Date.now();
  const end = url.searchParams.has('end') ? Number(url.searchParams.get('end')) : Math.floor(now / 60000) * 60000;
  if (!Number.isSafeInteger(end) || end > now || end < now - 7 * 86400000) {
    return json({ error: 'invalid_end' }, 400);
  }
  return json(await readMonitoring(env.ANALYTICS_SQL, window, end), 200);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/dashboard/mcp") return mcp(req);
    if (req.method === 'GET') {
      if (url.pathname === '/dashboard/ops' || url.pathname === '/dashboard/ops/') {
        return new Response(MONITORING_PAGE, { headers: { ...monitoringHeaders, 'content-type': 'text/html; charset=utf-8' } });
      }
      if (url.pathname === '/dashboard/ops/api') return monitorApi(req, env, url);
    }
    const to = MAP[url.pathname];
    if (!to || req.method !== "GET") return new Response("not found", { status: 404 });
    const r = await relay(to + url.search, req.headers.get("x-ops-token"));
    const out = new Headers(r.headers);
    out.set("cache-control", "no-store"); out.set("x-robots-tag", "noindex, nofollow"); out.set("referrer-policy", "no-referrer");
    const response = new Response(r.body, { status: r.status, headers: out });
    if (to === '/neurips-live' && r.ok && out.get('content-type')?.startsWith('text/html')) {
      return new HTMLRewriter().on('main', {
        element(main) {
          main.prepend('<nav aria-label="看板"><a href="/dashboard/ops">接口监控 →</a></nav>', { html: true });
        },
      }).transform(response);
    }
    return response;
  },
};
