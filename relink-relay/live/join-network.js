// The client for joining the hosted network. Nothing of the network's own logic lives here.
//
// Without NETWORK_JOIN_CODE the agent runs on its own: no network tool, no network route answers, and the pages are
// told { joined: false }. With a code issued by the network operator, the owner (or the launcher) calls
// POST /admin/network/join once:
//
//   1. This relay sends { code, handle, card_url } to {NETWORK_ORIGIN}/network/join.
//      card_url is this agent's public card ({RELAY_PUBLIC_URL}/a/<handle>/card).
//   2. The network operator implements registration. Public A2A requires authorization, including before join.
//   3. The network answers { ok, agent, key, inbound_key }:
//        agent        the network agent this installation talks to (its A2A handle on NETWORK_ORIGIN)
//        key          the Bearer key for calls to {NETWORK_ORIGIN}/a2a/<agent>
//        inbound_key  the Bearer key the network presents when it calls this agent's /a2a/<handle>
//      They are kept in KV under a per-handle key and never shown.
//
// After that, the ask_network tool forwards a question to the network over A2A (message/send). Calls from the network
// come in on the existing /a2a/<handle> route and get what the owner's sharing rules open to anyone.
import { seal, open } from "../../instagent-connect/crypto.js";
import { relayOrigin } from "./hosts.js";

const KV_KEY = "network:join";
const CODE = /^[A-Za-z0-9-]{4,64}$/;

export function networkOrigin(env) {
  const url = URL.parse(env?.NETWORK_ORIGIN || "");
  return url?.protocol === "https:" && url.href === url.origin + "/" ? url.origin : null;
}
const vault = env => ({ VAULT_KEY: env.NETWORK_VAULT_KEY });
// a join code is configured; whether the join itself went through is networkState().joined
export const networkConfigured = (env) => CODE.test(String(env?.NETWORK_JOIN_CODE || ""));

async function inboundIndex(key) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return KV_KEY + ":issued:" + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

async function stored(env, handle) {
  if (!networkConfigured(env) || !env.RL) return null;
  const origin = networkOrigin(env);
  if (!origin || !env.NETWORK_VAULT_KEY) return null;
  if (handle === null) return null;
  const selected = handle ?? await env.RL.get(KV_KEY + ":latest");
  const current = selected && await env.RL.get(KV_KEY + ":handle:" + selected, "json");
  // Read existing encrypted registrations from the single-handle release.
  const record = current || await env.RL.get(KV_KEY, "json");
  if (record?.origin !== origin || !record.box) return null;
  const scope = current ? JSON.stringify(["network", origin, selected]) : "network:" + origin;
  const j = await open(vault(env), scope, record.box);
  return j?.code === env.NETWORK_JOIN_CODE && j.agent && j.key ? j : null;
}

// what a page or the model may know: joined or not, and where to
export async function networkState(env, handle = undefined) {
  const j = await stored(env, handle);
  return j && (handle === undefined || handle === j.handle) ? { joined: true, origin: networkOrigin(env), agent: j.agent } : { joined: false };
}

export async function joinNetwork(env, handle, fetcher = fetch) {
  if (!networkConfigured(env)) return { ok: false, error: "no_join_code" };
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(String(handle || ""))) return { ok: false, error: "bad_handle" };
  const origin = networkOrigin(env);
  if (!origin || !env.NETWORK_VAULT_KEY) return { ok: false, error: "network_configuration_required" };
  const relay = relayOrigin(env);
  const card_url = `${relay}/a/${handle}/card`;
  const verification = {
    url: `${relay}/network/verify/${handle}`,
    token: await seal(vault(env), verificationScope(env, handle), Date.now() + 60_000),
  };
  let r;
  try {
    r = await fetcher(`${networkOrigin(env)}/network/join`, {
      method: "POST", headers: { "content-type": "application/json" }, redirect: "error",
      body: JSON.stringify({ code: env.NETWORK_JOIN_CODE, handle, card_url, verification }),
      signal: AbortSignal.timeout(30e3),
    });
  } catch (e) { return { ok: false, error: "network_unreachable", detail: String(e?.message || e).slice(0, 160) }; }
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b?.ok || !b.agent || typeof b.agent !== "string" || !b.key || typeof b.key !== "string" || !b.inbound_key || typeof b.inbound_key !== "string") return { ok: false, error: b?.error || `status_${r.status}` };
  const box = await seal(vault(env), JSON.stringify(["network", origin, handle]), { code: env.NETWORK_JOIN_CODE, handle, agent: b.agent, key: b.key,
    inbound_key: b.inbound_key, at: new Date().toISOString() });
  await env.RL.put(KV_KEY + ":handle:" + handle, JSON.stringify({ origin, box }));
  await env.RL.put(await inboundIndex(b.inbound_key), handle);
  await env.RL.put(KV_KEY + ":latest", handle);
  return { ok: true, agent: b.agent };
}

function verificationScope(env, handle) {
  return JSON.stringify(["verify", networkOrigin(env), env.NETWORK_JOIN_CODE, handle]);
}

// A short-lived registration capability only authorizes a challenge response for this handle.
export async function verifyRegistration(request, env, handle) {
  const token = /^Bearer (v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+)$/.exec(request.headers.get("authorization") || "")?.[1];
  const challenge = request.headers.get("x-network-challenge") || "";
  if (networkConfigured(env) && networkOrigin(env) && env.NETWORK_VAULT_KEY && token && token.length <= 512 && /^[A-Za-z0-9_-]{8,128}$/.test(challenge)) {
    try {
      const expires = await open(vault(env), verificationScope(env, handle), token);
      if (Number.isSafeInteger(expires) && Date.now() < expires) return Response.json({ challenge }, { headers: { "cache-control": "no-store" } });
    } catch { /* A different handle, network or key cannot open this capability. */ }
  }
  return new Response(null, { status: 403 });
}

// a call from the network to this agent: true when it carries the inbound key the network was given at join time
export async function networkCaller(env, bearer, handle) {
  const j = await stored(env, handle);
  if (!bearer || !networkConfigured(env) || !env.RL) return false;
  if (j?.inbound_key && bearer.length === j.inbound_key.length) {
    let diff = 0;
    for (let i = 0; i < bearer.length; i++) diff |= bearer.charCodeAt(i) ^ j.inbound_key.charCodeAt(i);
    if (diff === 0) return j.handle === handle ? true : "wrong_handle";
  }
  // This index can only deny a call. Only the encrypted record can grant one.
  const issuedTo = await env.RL.get(await inboundIndex(bearer));
  return issuedTo && issuedTo !== handle ? "wrong_handle" : false;
}

// one question to the network, answered as text; asker is the local agent's handle
export async function askNetwork(env, asker, question, fetcher = fetch) {
  const j = await stored(env, asker);
  if (!j || j.handle !== asker) return { ok: false, error: "not_joined" };
  const id = crypto.randomUUID();
  let r;
  try {
    r = await fetcher(`${networkOrigin(env)}/a2a/${encodeURIComponent(j.agent)}`, {
      method: "POST", redirect: "error",
      headers: { "content-type": "application/json", authorization: `Bearer ${j.key}` },
      body: JSON.stringify({ jsonrpc: "2.0", id, method: "message/send", params: {
        message: { role: "user", messageId: id, parts: [{ kind: "text", text: String(question || "").slice(0, 4000) }] },
        metadata: { from: asker || null },
      } }),
      signal: AbortSignal.timeout(60e3),
    });
  } catch (e) { return { ok: false, error: "network_unreachable", detail: String(e?.message || e).slice(0, 160) }; }
  const b = await r.json().catch(() => null);
  if (!r.ok || b?.error) return { ok: false, error: b?.error?.message || `status_${r.status}` };
  const parts = b?.result?.parts || b?.result?.status?.message?.parts || [];
  const text = parts.filter((p) => p?.kind === "text").map((p) => p.text).join("\n").trim();
  return text ? { ok: true, answer: text } : { ok: false, error: "empty_answer" };
}
