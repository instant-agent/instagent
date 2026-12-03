// The client for joining the hosted network. Nothing of the network's own logic lives here.
//
// Without NETWORK_JOIN_CODE the agent runs on its own: no network tool, no network route answers, and the pages are
// told { joined: false }. With a code issued by the network operator, the owner (or the launcher) calls
// POST /admin/network/join once:
//
//   1. This relay sends { code, handle, card_url } to {NETWORK_ORIGIN}/network/join.
//      card_url is this agent's public card ({RELAY_PUBLIC_URL}/a/<handle>/card).
//   2. The network verifies the agent the way it verifies any connected service: it reads the card, then sends a
//      one-time code over A2A to the card's JSON-RPC address, and the agent must say it back.
//   3. The network answers { ok, agent, key, inbound_key }:
//        agent        the network agent this installation talks to (its A2A handle on NETWORK_ORIGIN)
//        key          the Bearer key for calls to {NETWORK_ORIGIN}/a2a/<agent>
//        inbound_key  the Bearer key the network presents when it calls this agent's /a2a/<handle>
//      They are kept in KV under "network:join" and never shown.
//
// After that, the ask_network tool forwards a question to the network over A2A (message/send). Calls from the network
// come in on the existing /a2a/<handle> route and get what the owner's sharing rules open to anyone.
import { relayOrigin } from "./hosts.js";

export const DEFAULT_NETWORK_ORIGIN = "https://relay.and.bot";
const KV_KEY = "network:join";
const CODE = /^[A-Za-z0-9-]{4,64}$/;

export const networkOrigin = (env) => String(env?.NETWORK_ORIGIN || "").trim().replace(/\/+$/, "") || DEFAULT_NETWORK_ORIGIN;
// a join code is configured; whether the join itself went through is networkState().joined
export const networkConfigured = (env) => CODE.test(String(env?.NETWORK_JOIN_CODE || ""));

async function stored(env) {
  if (!networkConfigured(env) || !env.RL) return null;
  const j = await env.RL.get(KV_KEY, "json").catch(() => null);
  return j?.code === env.NETWORK_JOIN_CODE && j.agent && j.key ? j : null;
}

// what a page or the model may know: joined or not, and where to
export async function networkState(env) {
  const j = await stored(env);
  return j ? { joined: true, origin: networkOrigin(env), agent: j.agent } : { joined: false };
}

export async function joinNetwork(env, handle, fetcher = fetch) {
  if (!networkConfigured(env)) return { ok: false, error: "no_join_code" };
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(String(handle || ""))) return { ok: false, error: "bad_handle" };
  const card_url = `${relayOrigin(env)}/a/${handle}/card`;
  let r;
  try {
    r = await fetcher(`${networkOrigin(env)}/network/join`, {
      method: "POST", headers: { "content-type": "application/json" }, redirect: "error",
      body: JSON.stringify({ code: env.NETWORK_JOIN_CODE, handle, card_url }),
      signal: AbortSignal.timeout(30e3),
    });
  } catch (e) { return { ok: false, error: "network_unreachable", detail: String(e?.message || e).slice(0, 160) }; }
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b?.ok || typeof b.agent !== "string" || typeof b.key !== "string") return { ok: false, error: b?.error || `status_${r.status}` };
  await env.RL.put(KV_KEY, JSON.stringify({ code: env.NETWORK_JOIN_CODE, handle, agent: b.agent, key: b.key,
    inbound_key: typeof b.inbound_key === "string" ? b.inbound_key : "", at: new Date().toISOString() }));
  return { ok: true, agent: b.agent };
}

// a call from the network to this agent: true when it carries the inbound key the network was given at join time
export async function networkCaller(env, bearer) {
  const j = await stored(env);
  if (!j?.inbound_key || !bearer || bearer.length !== j.inbound_key.length) return false;
  let diff = 0;
  for (let i = 0; i < bearer.length; i++) diff |= bearer.charCodeAt(i) ^ j.inbound_key.charCodeAt(i);
  return diff === 0;
}

// one question to the network, answered as text; asker is the local agent's handle
export async function askNetwork(env, asker, question, fetcher = fetch) {
  const j = await stored(env);
  if (!j) return { ok: false, error: "not_joined" };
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
