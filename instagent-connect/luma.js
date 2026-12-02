// Luma through its official MCP (https://mcp.luma.com/): OAuth 2.1 + PKCE, the client identified by a Client ID Metadata
// Document we host (Luma supports no dynamic registration). Luma has no register/RSVP tool and its terms allow only public
// interfaces, so registration stays a one-tap link the person presses themselves; this module reads.

import { b64url, token } from "./crypto.js";

export const slugOf = (u) => { const m = String(u || "").match(/^https?:\/\/(?:www\.)?(?:lu\.ma|luma\.com)\/([A-Za-z0-9_-]+)/); return m ? m[1] : null; };

export const LUMA = {
  mcp: "https://mcp.luma.com/",
  resource: "https://mcp.luma.com",
  authorize: "https://luma.com/oauth/consent",
  token: "https://api.luma.com/oauth/token",
  revoke: "https://api.luma.com/oauth/revoke",
};

export const clientId = (origin) => `${origin}/oauth/client/luma.json`;
export const redirectUri = (origin) => `${origin}/oauth/luma/callback`;

export function clientMetadata(origin) {
  return {
    client_id: clientId(origin),
    client_name: "instagent",
    client_uri: "https://instagent.network",
    redirect_uris: [redirectUri(origin)],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

async function challenge(verifier) {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

// → {url, verifier}; state is ours (the one-time connect code)
export async function authorizeUrl(origin, state) {
  const verifier = token(48);
  const u = new URL(LUMA.authorize);
  u.searchParams.set("credential_type", "personal");
  for (const [k, v] of Object.entries({ response_type: "code", client_id: clientId(origin), redirect_uri: redirectUri(origin), state, code_challenge: await challenge(verifier), code_challenge_method: "S256", resource: LUMA.resource })) u.searchParams.set(k, v);
  return { url: u.toString(), verifier };
}

async function tokenCall(body, fetcher) {
  const r = await fetcher(LUMA.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(body).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`luma token ${r.status} ${j.error || ""}`.trim());
  return { access: j.access_token, refresh: j.refresh_token || body.refresh_token || null, expires: Date.now() + (+j.expires_in || 3600) * 1000 - 6e4 };
}

export const exchange = (origin, code, verifier, fetcher = fetch) =>
  tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin), client_id: clientId(origin), code_verifier: verifier, resource: LUMA.resource }, fetcher);

export const refresh = (origin, refreshToken, fetcher = fetch) =>
  tokenCall({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId(origin), resource: LUMA.resource }, fetcher);

export async function revoke(origin, tok, fetcher = fetch) {
  await fetcher(LUMA.revoke, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: tok, client_id: clientId(origin) }).toString() }).catch(() => {});
}

// ---- a minimal MCP client (Streamable HTTP): initialize, tools/list, tools/call; answers come as JSON or as SSE ----

async function rpcBody(r) {
  const type = r.headers.get("content-type") || "";
  const text = await r.text();
  if (type.includes("text/event-stream")) {
    let last = null;
    for (const block of text.split(/\n\n/)) {
      const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
      if (data) try { const j = JSON.parse(data); if (j.id != null) last = j; } catch {}
    }
    return last;
  }
  try { return JSON.parse(text); } catch { return null; }
}

export class Mcp {
  constructor(access, { url = LUMA.mcp, fetcher = fetch, timeout = 8000 } = {}) { Object.assign(this, { access, url, fetcher, timeout, id: 0, session: null }); }
  async call(method, params, notify = false) {
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${this.access}`, "mcp-protocol-version": "2025-06-18" };
    if (this.session) headers["mcp-session-id"] = this.session;
    const body = notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id: ++this.id, method, params };
    const f = this.fetcher;   // call unbound: a property-call `this.fetcher()` gives global fetch the wrong `this` → "Illegal invocation" on Workers
    const r = await f(this.url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeout) });
    if (r.status === 401) { const e = new Error("luma unauthorized"); e.code = 401; throw e; }
    const sid = r.headers.get("mcp-session-id");
    if (sid) this.session = sid;
    if (notify) return null;
    const j = await rpcBody(r);
    if (!j) throw new Error(`luma mcp ${r.status}`);
    if (j.error) throw new Error(`luma mcp: ${j.error.message || j.error.code}`);
    return j.result;
  }
  async init() {
    if (this.ready) return;
    await this.call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "instagent", version: "1" } });
    await this.call("notifications/initialized", {}, true);
    this.ready = true;
  }
  async tools() { await this.init(); return (await this.call("tools/list", {})).tools || []; }
  async tool(name, args = {}) {
    await this.init();
    const res = await this.call("tools/call", { name, arguments: args });
    if (res && res.structuredContent) return res.structuredContent;
    const text = (res && res.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
    try { return JSON.parse(text); } catch { return { text }; }
  }
}

// which of Luma's tools lists the events I'm going to / hosting. Luma names its tools; we learn them once per connection
// and keep the choice, so a rename on their side is one log line and one change here.
export function pickTool(tools, want) {
  const names = tools.map((t) => ({ name: t.name, text: `${t.name} ${t.description || ""}`.toLowerCase() }));
  const rank = {
    // Luma's real tool names (2026-11): list_events (my events), search_events (discover), update_self (profile).
    // Only read tools — never a write tool like add_host/create_event. Word-boundary, since text is "name <description>".
    mine: [/\bmy[_ ]?events\b|events? i(?:'m| am)? (?:attend|going|register)|list.*(?:attending|registered|user[_ ]events)/, /\blist_events\b/, /\blist_.*events\b/],
    hosting: [/host(?:ing|ed)? events|events? i (?:host|manage)|list.*(?:hosting|managed)/, /\blist_events\b/],
    discover: [/\bsearch_events\b/, /search.*event|discover.*event|find.*event|explore.*event/],
    profile: [/\bupdate_self\b/, /update.*(?:profile|self)|edit.*profile|set.*profile/],
  }[want] || [];
  for (const re of rank) { const hit = names.find((n) => re.test(n.text)); if (hit) return hit.name; }
  return null;
}

// whatever shape Luma returns → [{title, start, end, url, loc, city, status, role, api_id}]
export function normEvents(data, role = "guest") {
  const list = Array.isArray(data) ? data : data?.entries || data?.events || data?.items || data?.data || data?.results || [];
  const out = [];
  for (const it of list) {
    const ev = it.event || it;
    const start = Date.parse(ev.start_at || ev.startAt || ev.start || "");
    if (!Number.isFinite(start)) continue;
    const end = Date.parse(ev.end_at || ev.endAt || ev.end || "") || start + 2 * 36e5;
    const geo = ev.geo_address_info || ev.geo_address_json || ev.location || {};
    const slug = ev.url || ev.slug || "";
    out.push({
      uid: `luma:${ev.api_id || ev.id || slug}`,
      api_id: ev.api_id || ev.id || null,
      title: ev.name || ev.title || "",
      start, end,
      url: slug ? (/^https?:/.test(slug) ? slug : `https://luma.com/${slug}`) : "",
      loc: typeof geo === "string" ? geo : (geo.full_address || geo.address || [geo.city, geo.region].filter(Boolean).join(", ") || ""),
      city: (typeof geo === "object" && (geo.city || geo.city_state)) || null,
      status: normStatus(it.guest?.approval_status || it.approval_status || it.guest_status || it.status || (role === "host" ? "hosting" : "")),
      role: it.role || (role === "host" ? "host" : "guest"),
      busy: true,
    });
  }
  return out;
}

export function normStatus(s) {
  const x = String(s || "").toLowerCase();
  if (!x) return "";
  if (/host/.test(x)) return "hosting";
  if (/approved|going|registered|confirmed|accepted|invited_going/.test(x)) return "going";
  if (/pending|requested|session/.test(x)) return "pending";
  if (/wait/.test(x)) return "waitlist";
  if (/declin|reject/.test(x)) return "declined";
  if (/cancel|not_going|left/.test(x)) return "cancelled";
  if (/invite/.test(x)) return "invited";
  return x.slice(0, 20);
}

// an event's public page, when andbot-join's hourly read doesn't have it yet: the same fields it keeps (events.js lumaEvent)
export function publicEvent(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html || "");
  if (!m) return null;
  let x;
  try { x = JSON.parse(m[1])?.props?.pageProps?.initialData?.data; } catch { return null; }
  if (!x || !x.event) return null;
  const e = x.event, g = e.geo_address_info || {};
  const person = (p) => p && p.api_id ? { name: p.name || "", bio: String(p.bio_short || "").trim() } : null;
  return {
    name: e.name, start_at: e.start_at, end_at: e.end_at, tz: e.timezone, city: g.city || null, venue: g.address || null,
    hosts: (x.hosts || []).map(person).filter(Boolean), featured: (x.featured_guests || []).map(person).filter(Boolean),
    guest_count: x.guest_count ?? null, approval: (x.ticket_types || []).some((t) => t.require_approval), phone: x.phone_number_requirement || null,
    questions: (x.registration_questions || []).map((q) => ({ type: q.question_type, label: String(q.label || "").slice(0, 300), required: !!q.required })),
  };
}
