import { resolveRoute, runRoute } from './http-routing.js';
import { secretEqual } from './identity-im.js';
// Cookie-backed Web identities. All mutations require an explicit same-site UI request.
const COOKIE = "__Host-andbot_session";
const SESSION_SECONDS = 30 * 86400;
const MAX_BODY = 2048;
const identityEndpoints = [
  ["/identity/session", ["GET", "POST"]],
  ["/identity/begin", ["POST"]],
  ["/identity/preview", ["POST"]],
  ["/identity/confirm", ["POST"]],
  ["/identity/bindings", ["GET"]],
  ["/identity/unlink", ["POST"]],
  ["/identity/restore", ["POST"]],
  ["/identity/restore-web", ["GET", "POST"]],
  ["/identity/ownlink", ["POST"]],
  ["/identity/review", ["POST"]],
  ["/identity/onboarding", ["GET"]],
  ["/identity/onboarding/content", ["GET"]],
];

export const identityRouteDefinitions = identityEndpoints.map(([path, allowedMethods]) => ({
  id: 'identity.' + path.slice(10).replaceAll('/', '.'), path, methods: null,
  auth: 'identity-session', match: url => url.pathname === path ? {} : null,
  handle: ({ request, dependencies: { env } }) => executeIdentityRequest(request, env, path, allowedMethods),
}));
identityRouteDefinitions.push({
  id: 'identity.not-found', path: '/identity/*', methods: null, auth: 'identity-session',
  match: url => url.pathname.startsWith('/identity/') ? {} : null,
  handle: () => json({ ok: false, error: 'not_found' }, 404),
});
export function matchIdentityRoute(request, url) { return resolveRoute(identityRouteDefinitions, request, url); }
export const identityRouteGuards = {
  'identity-session': async ({ request, dependencies: { env } }) => {
    if (env.RELAY_ENV === 'staging' && !await secretEqual(request.headers.get('x-testenv') || '', env.TESTENV_CODE || '')) {
      // This gate used the Relay response format, not the identity cookie response.
      return new Response(JSON.stringify({ error: 'test_only' }, null, 2), {
        status: 403, headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    return null; // Origin, body and session checks remain in the handler, in their original order.
  },
};

function registry(env) {
  return env.IDENTITY.get(env.IDENTITY.idFromName("registry-v1"));
}

function tokenOf(req) {
  const matches = [...(req.headers.get("cookie") || "").matchAll(/(?:^|;\s*)__Host-andbot_session=([^;]*)/g)];
  // Reject ambiguous duplicate cookies and malformed values rather than guessing.
  return matches.length === 1 && /^[a-f0-9]{64}$/.test(matches[0][1]) ? matches[0][1] : "";
}

export function validIdentityWrite(req) {
  if (req.headers.get("x-andbot-request") !== "1") return false;
  const origin = req.headers.get("origin");
  const url = new URL(req.url);
  // aie.and.bot (10-31) is the AI Engineer Shanghai entry: a chat window that talks through the same /api as lab
  // www.neu.rip (11-18) is the NeurIPS 2026 entry, the same chat window in the NeurIPS node
  const production = new Set(["https://lab.and.bot", "https://relay.and.bot", "https://aie.and.bot", "https://www.neu.rip"]);
  if (production.has(origin)) return true;
  // a person's own NeurIPS address (11-19): <handle>.neu.rip and <handle>.insta.gent serve the same page as www.neu.rip
  // (instagent-neurips-agent, profiles.js); both zones are ours, so any name under them is our page
  // (1.3, 11-29) and the other addresses a person is offered, neurips.bio and instagt.me: the same page under every zone
  if (/^https:\/\/[a-z0-9-]{2,30}\.(?:neu\.rip|insta\.gent|neurips\.bio|instagt\.me)$/.test(origin || "")) return true;
  if (!origin) return false;
  try {
    const source = new URL(origin);
    return origin === url.origin && ["localhost", "127.0.0.1", "[::1]"].includes(source.hostname);
  } catch { return false; }
}

function json(data, status = 200, token) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  if (token) headers.set("set-cookie", `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`);
  return new Response(JSON.stringify(data), { status, headers });
}

function resultStatus(result) {
  if (result.ok) return 200;
  if (["session_required", "not_owner", "owner_required"].includes(result.error)) return 401;
  if (["too_many", "rate_limited", "too_many_attempts"].includes(result.error)) return 429;
  if (["already_bound", "conflict", "identity_conflict", "binding_conflict", "last_binding", "approved_by_other", "revoked", "proof_used"].includes(result.error)) return 409;
  if (["expired", "code_expired"].includes(result.error)) return 410;
  return 400;
}

async function bodyOf(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") || "")) return { error: "json_required", status: 415 };
  const size = Number(req.headers.get("content-length"));
  if (size > MAX_BODY) return { error: "too_large", status: 413 };
  const reader = req.body?.getReader();
  if (!reader) return { value: {} };
  let sizeRead = 0;
  const pieces = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    sizeRead += value.byteLength;
    if (sizeRead > MAX_BODY) { await reader.cancel(); return { error: "too_large", status: 413 }; }
    pieces.push(value);
  }
  const bytes = new Uint8Array(sizeRead);
  let offset = 0;
  for (const part of pieces) { bytes.set(part, offset); offset += part.byteLength; }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes) || "{}");
    return value && !Array.isArray(value) && typeof value === "object" ? { value } : { error: "bad_request", status: 400 };
  } catch { return { error: "bad_request", status: 400 }; }
}

async function rateKey(req) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(req.headers.get("cf-connecting-ip") || "unknown"));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function webPrincipal(req, env) {
  const token = tokenOf(req);
  if (!token || !env.IDENTITY) return null;
  const result = await registry(env).call("session", { token });
  return result.ok ? result.principal : null;
}

export async function handleIdentityRequest(req, env) {
  const url = new URL(req.url), match = matchIdentityRoute(req, url);
  return match ? runRoute(match, req, url, { env }, identityRouteGuards) : null;
}

async function executeIdentityRequest(req, env, path, methods) {
  if (!methods.includes(req.method)) return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!env.IDENTITY) return json({ ok: false, error: "not_configured" }, 503);
  let body = {};
  if (req.method === "POST") {
    if (!validIdentityWrite(req)) return json({ ok: false, error: "forbidden_origin" }, 403);
    const parsed = await bodyOf(req).catch(() => ({ error: "bad_request", status: 400 }));
    if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
    body = parsed.value;
  }
  try {
    const store = registry(env), token = tokenOf(req);
    const session = token ? await store.call("session", { token }) : { ok: false, error: "session_required" };
    if (path === "/identity/session" && req.method === "POST") {
      if (session.ok) { const status = await store.call("status", { identity: session.principal }); return json(status, resultStatus(status)); }
      const created = await store.call("createSession", { rateKey: await rateKey(req) });
      if (!created.ok) return json(created, resultStatus(created));
      return json({ ok: true, principal: created.principal, pending: null }, 200, created.token);
    }
    if (!session.ok) return json({ ok: false, error: "session_required" }, 401);
    const identity = session.principal;
    if (path === "/identity/session") { const status = await store.call("status", { identity }); return json(status, resultStatus(status)); }
    if (path === "/identity/review") {
      if (!identity.handle) return json({ ok: false, error: "owner_required" }, 401);
      if (!env.JOIN || !env.JOIN_CLAIM_KEY) return json({ ok: false, error: "owner_state_unavailable" }, 503);
      const allowed = await store.call("rate", { rateKey: await rateKey(req), action: "review" });
      if (!allowed.ok) return json(allowed, resultStatus(allowed));
      const receipt = await store.call("onboardingDraft", { identity });
      if (!receipt.ok) return json(receipt, resultStatus(receipt));
      const target = new URL("https://join/join/api/owner-review");
      target.searchParams.set("handle", identity.handle);
      target.searchParams.set("identityId", identity.id);
      target.searchParams.set("userId", identity.userId);
      if (/^[a-f0-9]{16}$/.test(receipt.draftId || "")) target.searchParams.set("draftId", receipt.draftId);
      const response = await env.JOIN.fetch(new Request(target, {
        method: "POST", headers: { "x-claim-key": env.JOIN_CLAIM_KEY }, signal: AbortSignal.timeout(15000),
      }));
      const result = await response.json();
      const current = await store.call("session", { token });
      if (!current.ok || current.principal.handle !== identity.handle || current.principal.userId !== identity.userId) return json({ ok: false, error: "session_required" }, 401);
      if (!response.ok || !result.ok) return json({ ok: false, error: response.status === 404 ? "owner_state_not_found" : "owner_state_unavailable" }, response.status === 404 ? 404 : 503);
      if (result.handle !== identity.handle || !/^[a-f0-9]{16}$/.test(result.draftId || "") || !/^[a-f0-9]{32}$/.test(result.token || "") || !Number.isFinite(result.until) || result.until <= Date.now()) return json({ ok: false, error: "owner_state_unavailable" }, 503);
      return json({ ok: true, url: `/join/review#${result.draftId}.${result.token}` });
    }
    if (path === "/identity/onboarding" || path === "/identity/onboarding/content") {
      if (!identity.handle) return json({ ok: false, error: "owner_required" }, 401);
      if (!env.JOIN || !env.JOIN_CLAIM_KEY) return json({ ok: false, error: "owner_state_unavailable" }, 503);
      const content = path.endsWith("/content");
      const iid = new URL(req.url).searchParams.get("iid");
      if (content && !/^[a-zA-Z0-9_-]{1,80}$/.test(iid || "")) return json({ ok: false, error: "bad_item" }, 400);
      const receipt = await store.call("onboardingDraft", { identity });
      if (!receipt.ok) return json(receipt, resultStatus(receipt));
      const target = new URL(content ? "https://join/join/api/owner-content" : "https://join/join/api/owner-state");
      target.searchParams.set("handle", identity.handle);
      if (/^[a-f0-9]{16}$/.test(receipt.draftId || "")) target.searchParams.set("draftId", receipt.draftId);
      if (content) target.searchParams.set("iid", iid);
      const response = await env.JOIN.fetch(new Request(target, {
        headers: { "x-claim-key": env.JOIN_CLAIM_KEY }, signal: AbortSignal.timeout(15000),
      }));
      const result = await response.json();
      // A slow read may outlive a revocation or cookie rotation.
      const current = await store.call("session", { token });
      if (!current.ok || current.principal.handle !== identity.handle || current.principal.userId !== identity.userId) return json({ ok: false, error: "session_required" }, 401);
      if (!response.ok || !result.ok) return json({ ok: false, error: response.status === 404 ? "owner_state_not_found" : "owner_state_unavailable" }, response.status === 404 ? 404 : 503);
      if (content) {
        if (result.iid !== iid || typeof result.content !== "string") return json({ ok: false, error: "owner_state_unavailable" }, 503);
        return json({ ok: true, iid, content: result.content });
      }
      if (!result.state?.readOnly || result.state.meta?.handle !== identity.handle) return json({ ok: false, error: "owner_state_unavailable" }, 503);
      return json({ ok: true, state: result.state });
    }
    let result;
    if (path === "/identity/begin") result = await store.call("begin", { identity, rateKey: await rateKey(req) });
    if (path === "/identity/preview" || path === "/identity/confirm") {
      const code = String(body.code || "").trim().toUpperCase();
      if (!/^B[A-HJ-NP-Z2-9]{10}$/.test(code)) return json({ ok: false, error: "bad_code" }, 400);
      result = await store.call(path.endsWith("preview") ? "preview" : "confirm", { identity, code });
    }
    if (path === "/identity/bindings") result = await store.call("list", { identity });
    if (path === "/identity/unlink") {
      if (typeof body.id !== "string" || !body.id || body.id.length > 300) return json({ ok: false, error: "bad_identity" }, 400);
      result = await store.call("unlink", { identity, id: body.id });
    }
    if (path === "/identity/restore") {
      if (!/^[a-f0-9]{16}$/.test(body.draftId || "") || !/^[a-f0-9]{32}$/.test(body.token || "")) return json({ ok: false, error: "bad_proof" }, 400);
      if (!env.JOIN || !env.JOIN_CLAIM_KEY) return json({ ok: false, error: "restore_unavailable" }, 503);
      const allowed = await store.call("rate", { rateKey: await rateKey(req), action: "restore" });
      if (!allowed.ok) return json(allowed, resultStatus(allowed));
      const proofResponse = await env.JOIN.fetch(new Request("https://join/join/api/identity-proof", {
        method: "POST", headers: { "content-type": "application/json", "x-claim-key": env.JOIN_CLAIM_KEY },
        body: JSON.stringify({ draftId: body.draftId, token: body.token }),
      }));
      const proof = await proofResponse.json().catch(() => null);
      if (proofResponse.status >= 500 || proofResponse.status === 404) return json({ ok: false, error: "restore_unavailable" }, 503);
      if (!proofResponse.ok || !proof?.ok || !/^[a-z][a-z0-9-]{2,23}$/.test(proof.handle || "") || proof.proofId !== body.draftId) return json({ ok: false, error: "proof_not_ready" }, 403);
      result = await store.call("attachWebOwner", { token, handle: proof.handle, proofId: proof.proofId });
    }
    if (path === "/identity/restore-web") {
      const eligibility = req.method === "GET";
      if (Object.keys(body).length) return json({ ok: false, error: "bad_proof" }, 400);
      if (identity.handle) return eligibility ? json({ ok: true, eligible: false }) : json({ ok: false, error: "already_bound" }, 409);
      if (identity.provider !== "web" || !/^web-s[a-f0-9]{12}$/.test(identity.contact)) return json({ ok: false, error: "owner_required" }, 401);
      if (!env.JOIN || !env.JOIN_CLAIM_KEY) return json({ ok: false, error: "restore_unavailable" }, 503);
      const allowed = await store.call("rate", { rateKey: await rateKey(req), action: eligibility ? "web_enrollment_status" : "restore" });
      if (!allowed.ok) return json(allowed, resultStatus(allowed));
      const response = await env.JOIN.fetch(new Request("https://join/join/api/web-enrollment-proof", {
        method: "POST", headers: { "content-type": "application/json", "x-claim-key": env.JOIN_CLAIM_KEY },
        body: JSON.stringify({ contact: identity.contact }), signal: AbortSignal.timeout(10000),
      }));
      const proof = await response.json().catch(() => null);
      if (response.status >= 500 || response.status === 404) return json({ ok: false, error: "restore_unavailable" }, 503);
      if (!response.ok || !proof?.ok || proof.contact !== identity.contact ||
          !/^[a-z][a-z0-9-]{2,23}$/.test(proof.handle || "") || !/^[a-f0-9]{16}$/.test(proof.proofId || "")) {
        return eligibility ? json({ ok: true, eligible: false }) : json({ ok: false, error: "proof_not_ready" }, 403);
      }
      if (eligibility) {
        const status = await store.call("webEnrollmentEligibility", { token, handle: proof.handle, contact: identity.contact });
        return json({ ok: true, eligible: status.eligible === true });
      }
      result = await store.call("attachWebOwner", { token, handle: proof.handle, proofId: proof.proofId, enrollmentContact: identity.contact });
    }
    // a one-time owner link the relay gave in the person's own chat (my_page, KV ownlink:<code>, 15 min): spent here, on
    // first use, and this browser becomes that bot's owner (11-30)
    if (path === "/identity/ownlink") {
      const code = String(body.code || "");
      if (!/^[a-f0-9]{24}$/.test(code)) return json({ ok: false, error: "bad_proof" }, 400);
      const allowed = await store.call("rate", { rateKey: await rateKey(req), action: "restore" });
      if (!allowed.ok) return json(allowed, resultStatus(allowed));
      const link = await env.RL.get(`ownlink:${code}`, "json").catch(() => null);
      if (!link?.h || !/^[a-z][a-z0-9-]{1,40}$/.test(link.h)) return json({ ok: false, error: "proof_not_ready" }, 403);
      await env.RL.delete(`ownlink:${code}`).catch(() => {});
      result = await store.call("attachOwnerLink", { token, handle: link.h, linkId: code });
    }
    if (result.ok && (path === "/identity/confirm" || path === "/identity/restore" || path === "/identity/restore-web" || path === "/identity/ownlink")) {
      const rotated = await store.call("rotateSession", { token });
      if (!rotated.ok) return json(rotated, resultStatus(rotated));
      return json({ ...result, principal: rotated.principal }, 200, rotated.token);
    }
    return json(result, resultStatus(result));
  } catch {
    // Do not expose cookies, draft proofs, or internal service errors to clients or logs.
    return json({ ok: false, error: "temporarily_unavailable" }, 503);
  }
}
