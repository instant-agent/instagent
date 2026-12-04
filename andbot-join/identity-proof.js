// Internal proof for exchanging an existing draft credential for a Web session.
// This does not create a bot or authorize a public handle supplied by a browser.
import { logEvent } from "../relink-relay/live/observability.js";

const MAX_BODY = 1024;
const DRAFT_ID = /^[a-f0-9]{16}$/;
const DRAFT_TOKEN = /^[a-f0-9]{32}$/;
const HANDLE = /^[a-z][a-z0-9-]{2,23}$/;
const WEB_SESSION_CONTACT = /^web-s[a-f0-9]{12}$/;
const encoder = new TextEncoder();

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

export async function tokenDigest(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Web Crypto's HMAC verification compares fixed-sized digests without a
// JavaScript secret/string comparison, in Workers as well as the Node tests.
export async function secretMatches(provided, expected) {
  if (typeof expected !== "string" || !expected || typeof provided !== "string") return false;
  const [a, b] = await Promise.all([provided, expected].map((value) =>
    crypto.subtle.digest("SHA-256", encoder.encode(value))));
  const key = await crypto.subtle.importKey("raw", b, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const signature = await crypto.subtle.sign("HMAC", key, b);
  return crypto.subtle.verify("HMAC", key, signature, a);
}

function normalizedContact(contact) {
  const value = String(contact || "").trim();
  if (/^web-[a-z0-9]{6,16}$/.test(value)) return value;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 80) return value.toLowerCase();
  if (!/^\+?[\d ().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
}

export function exactOwnerKey(contact) {
  const normalized = normalizedContact(contact);
  return normalized ? `owner-exact:${normalized}` : null;
}

function ownerKey(contact) {
  const value = normalizedContact(contact);
  if (!value) return null;
  if (/^web-[a-z0-9]{6,16}$/.test(value)) return `owner:${value}`;
  if (value.includes("@")) return `owner:${value}`;
  return `owner:${value.slice(1).slice(-11)}`;
}

async function persistExactOwner(kv, contact, handle) {
  const key = exactOwnerKey(contact);
  if (!key || !HANDLE.test(handle || "")) return false;
  const owner = await kv.get(key);
  if (owner && owner !== handle) throw new Error("owner_conflict");
  if (owner !== handle) await kv.put(key, handle);
  return true;
}

// The legacy tail-number key remains a compatibility index. Only the exact
// contact key is suitable for importing a phone identity into the registry.
export async function persistOwnerBinding(kv, contact, handle) {
  const value = normalizedContact(contact);
  if (!value || !await persistExactOwner(kv, value, handle)) return null;
  await kv.put(ownerKey(value), handle);
  // a bot built from a chat is reached in that chat from the start (KV ownerc:<handle>, where the relay sends cards,
  // knocks and messages), so someone who built on the web or in a chat app and then waited is not left with every
  // match and message held; a chat they already use is never replaced, and guest/bridge sessions (web-g, web-b) are no
  // place to reach anyone
  if (/^web-[a-z0-9]{6,16}$/.test(value) && !/^web-[gb]/.test(value) && !await kv.get(`ownerc:${handle}`)) await kv.put(`ownerc:${handle}`, value);
  return value.startsWith("web-") ? "web" : value.includes("@") ? "email" : "phone";
}

export async function readBuildProvenance(env, handle) {
  if (!env.RELAY || !env.OPS_KEY || !HANDLE.test(handle || "")) return { error: "proof_unavailable" };
  try {
    const response = await env.RELAY.fetch(new Request(`https://relay/admin/agent/${handle}/build-provenance`, {
      headers: { "x-relay-key": env.OPS_KEY }, signal: AbortSignal.timeout(8000),
    }));
    const data = await response.json().catch(() => null);
    if (response.status === 404 && data?.error === "build_provenance_missing") return { error: "bot_unavailable" };
    if (!response.ok || data?.handle !== handle || typeof data.optIn !== "string" || !data.optIn || data.optIn.length > 512 ||
        (Object.hasOwn(data, "operationId") && (typeof data.operationId !== "string" || !data.operationId || data.operationId.length > 128))) {
      return { error: "proof_unavailable" };
    }
    return { optIn: data.optIn, operationId: data.operationId ?? null };
  } catch {
    return { error: "proof_unavailable" };
  }
}

function matchesBuild(provenance, build) {
  if (!["code", "im", "operator"].includes(build.by) || (build.id ?? null) !== provenance.operationId) return false;
  const proof = provenance.optIn?.replace(/^self-submitted on lab\.and\.bot\/join; /, "self-submitted on the onboarding page; ");
  if (typeof proof !== "string" || !Number.isFinite(build.started) || !Number.isFinite(build.done) || build.done < build.started) return false;
  const origin = build.by === "im"
    ? `self-submitted in chat${build.channel ? " (" + build.channel + ")" : ""}; built at the person's own request from that chat at `
    : `self-submitted on the onboarding page; confirmed by ${build.by}${build.channel ? " via " + build.channel : ""} at `;
  if (!proof.startsWith(origin)) return false;
  const stamp = proof.slice(origin.length), at = Date.parse(stamp);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(stamp) && at >= build.started && at <= build.done;
}

export async function draftIdentityProof(storage, env, tokenHash) {
  const data = await storage.get(["tok", "meta"]);
  if (!await secretMatches(tokenHash, data.get("tok"))) return { ok: false, error: "invalid_draft_credential" };
  return completedBuildProof(data.get("meta"), env);
}

export async function webEnrollmentProof(storage, env, contact) {
  if (!WEB_SESSION_CONTACT.test(contact || "")) return { ok: false, error: "invalid_web_enrollment" };
  const data = await storage.get(["meta", "webEnrollmentContact"]);
  const meta = data.get("meta"), build = meta?.build;
  const report = (reason) => {
    if (meta?.contact === contact && ["done", "warnings"].includes(build?.state)) {
      logEvent("web_enrollment.proof_denied", { reason, job_id: build.id });
    }
  };
  if (data.get("webEnrollmentContact") !== contact) {
    report("enrollment_marker_missing");
    return { ok: false, error: "invalid_web_enrollment" };
  }
  if (meta?.deleted || meta?.role?.handle || meta?.contact !== contact || meta.channel !== "web" ||
      build?.contact !== contact || build.channel !== "web" || build.by !== "im") {
    report("enrollment_source_mismatch");
    return { ok: false, error: "invalid_web_enrollment" };
  }
  const proof = await completedBuildProof(meta, env, { requireExact: true });
  if (!proof.ok) report(proof.error);
  return proof;
}

// The caller already authenticated a draft token or a server-selected owner.
// Recheck the original completed build against current ownership and bot provenance.
export async function completedBuildProof(meta, env, { requireExact = false } = {}) {
  const build = meta?.build;
  if (!meta || !DRAFT_ID.test(meta.id || "") || !build || !["done", "warnings"].includes(build.state) || meta.status !== "built") {
    return { ok: false, error: "bot_not_ready" };
  }
  if (!HANDLE.test(build.handle || "") || meta.handle !== build.handle ||
      !completedSteps(build, env) ||
      (requireExact && (typeof build.id !== "string" || !build.id))) {
    return { ok: false, error: "bot_not_ready" };
  }
  const contact = normalizedContact(build.contact), key = ownerKey(contact);
  if (!key) return { ok: false, error: "owner_unverified" };
  if (!env.RL || !env.RELAY || !env.OPS_KEY) return { ok: false, error: "proof_unavailable" };
  const exactOwner = await env.RL.get(exactOwnerKey(contact));
  if (exactOwner ? exactOwner !== build.handle : requireExact || await env.RL.get(key) !== build.handle) {
    return { ok: false, error: "owner_mismatch" };
  }
  const provenance = await readBuildProvenance(env, build.handle);
  if (provenance.error) return { ok: false, error: provenance.error };
  // A deleted handle can be recreated. Match the profile's existing build
  // provenance too, so a stale owner key and old draft cannot claim the new bot.
  if (!matchesBuild(provenance, build)) return { ok: false, error: "bot_unavailable" };
  // Legacy backfill is permitted only after the complete draft credential,
  // original full contact and actual build provenance have all been checked.
  if (!requireExact) await persistExactOwner(env.RL, contact, build.handle);
  return { ok: true, handle: build.handle, contact, proofId: meta.id };
}

export async function handleWebEnrollmentProof(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!await secretMatches(request.headers.get("x-claim-key"), env.CLAIM_KEY)) return json({ ok: false, error: "forbidden" }, 403);
  const body = await readBody(request);
  if (typeof body?.contact !== "string" || !WEB_SESSION_CONTACT.test(body.contact)) return json({ ok: false, error: "invalid_request" }, 400);
  try {
    const id = await env.RL.get(`imdraft:${body.contact}`);
    if (!DRAFT_ID.test(id || "")) return json({ ok: false, error: "proof_not_ready" }, 403);
    const proof = await env.DRAFT.get(env.DRAFT.idFromName(id)).webEnrollmentProof(body.contact);
    if (proof?.error === "proof_unavailable") return json({ ok: false, error: "proof_unavailable" }, 503);
    if (!proof?.ok) return json({ ok: false, error: "proof_not_ready" }, 403);
    if (proof.proofId !== id || proof.contact !== body.contact || !HANDLE.test(proof.handle || "")) return json({ ok: false, error: "proof_unavailable" }, 503);
    return json(proof);
  } catch {
    return json({ ok: false, error: "proof_unavailable" }, 503);
  }
}

async function readBody(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) return null;
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY)) return null;
  if (!request.body) return null;
  const reader = request.body.getReader(), chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handleIdentityProof(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!await secretMatches(request.headers.get("x-claim-key"), env.CLAIM_KEY)) {
    return json({ ok: false, error: "forbidden" }, 403);
  }
  const body = await readBody(request);
  if (!body || typeof body.draftId !== "string" || typeof body.token !== "string" ||
      !DRAFT_ID.test(body.draftId) || !DRAFT_TOKEN.test(body.token)) {
    return json({ ok: false, error: "invalid_request" }, 400);
  }
  try {
    const stub = env.DRAFT.get(env.DRAFT.idFromName(body.draftId));
    const proof = await stub.identityProof(await tokenDigest(body.token));
    if (proof?.error === "proof_unavailable") return json({ ok: false, error: "proof_unavailable" }, 503);
    if (!proof?.ok) return json({ ok: false, error: proof?.error || "proof_unavailable" }, 403);
    // A malformed internal reply must not turn into an ownership proof.
    if (proof.proofId !== body.draftId || !HANDLE.test(proof.handle || "") || !ownerKey(proof.contact)) {
      return json({ ok: false, error: "proof_unavailable" }, 503);
    }
    return json({ ok: true, handle: proof.handle, contact: proof.contact, proofId: proof.proofId });
  } catch {
    return json({ ok: false, error: "proof_unavailable" }, 503);
  }
}


function completedSteps(build, env) {
  return build.steps?.ingest === "done" && build.steps?.owner === "done" &&
    (build.steps?.member === "done" || (env.INTERCONTEXT_NETWORK === "off" && build.steps?.member === "skipped"));
}

export async function persistOwnerStateIndex(env, meta) {
  if (!DRAFT_ID.test(meta?.id || "") || !HANDLE.test(meta?.build?.handle || "") || meta.status !== "built" || !["done", "warnings"].includes(meta.build.state) || !completedSteps(meta.build, env)) return;
  await env.RL.put(`onboarding:${meta.build.handle}`, JSON.stringify({
    draftId: meta.id, buildId: meta.build.id || null, started: meta.build.started,
  }));
}

const take = (value, fields) => Object.fromEntries(fields.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
export function safeOwnerState(state) {
  const meta = state.meta, build = meta.build;
  const result = {
    readOnly: true,
    meta: { ...take(meta, ["name", "nameSource", "lang", "handle", "node", "created", "status"]),
      id: `bot:${build.handle}:${build.id || build.started}`,
      build: take(build, ["handle", "state", "steps", "notes", "started", "done", "sourceItems"]),
    },
    items: state.items.map(item => ({
      ...take(item, ["iid", "kind", "path", "label", "title", "url", "role", "status", "chars", "preview", "note", "version", "added", "size", "type"]),
      contentAvailable: item.status === "done" && (!build.sourceItems || build.sourceItems.some(source => source.iid === item.iid && source.version === (item.version || 1))),
    })),
    ...take(state, ["phase", "revision", "stateSeq", "activity", "sum"]),
    allowedActions: Object.fromEntries(Object.keys(state.allowedActions).map(key => [key, false])),
  };
  return result;
}

export async function handleOwnerState(request, env) {
  const url = new URL(request.url), review = url.pathname.endsWith("/owner-review");
  if (request.method !== (review ? "POST" : "GET")) return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!await secretMatches(request.headers.get("x-claim-key"), env.CLAIM_KEY)) return json({ ok: false, error: "forbidden" }, 403);
  const handle = url.searchParams.get("handle"), hint = url.searchParams.get("draftId");
  if (!HANDLE.test(handle || "") || (hint && !DRAFT_ID.test(hint))) return json({ ok: false, error: "invalid_request" }, 400);
  const content = url.pathname.endsWith("/owner-content"), iid = url.searchParams.get("iid");
  if (content && !/^[a-z0-9]{1,16}$/.test(iid || "")) return json({ ok: false, error: "invalid_request" }, 400);
  try {
    const index = await env.RL.get(`onboarding:${handle}`, "json");
    const draftId = DRAFT_ID.test(index?.draftId || "") ? index.draftId : hint;
    if (!draftId) return json({ ok: false, error: "owner_state_not_found" }, 404);
    const stub = env.DRAFT.get(env.DRAFT.idFromName(draftId));
    const expected = index?.draftId === draftId ? { buildId: index.buildId, started: index.started } : null;
    const identityId = url.searchParams.get("identityId"), userId = url.searchParams.get("userId");
    if (review && (!/^web:[a-zA-Z0-9:_-]{1,100}$/.test(identityId || "") || !/^[a-zA-Z0-9:_-]{1,100}$/.test(userId || ""))) return json({ ok: false, error: "invalid_request" }, 400);
    const result = review ? await stub.ownerReview(handle, expected, { identityId, userId, handle }) : await stub.ownerState(handle, expected, content ? iid : null);
    if (result?.error === "proof_unavailable") return json({ ok: false, error: "owner_state_unavailable" }, 503);
    if (!result?.ok) return json({ ok: false, error: result?.error || "owner_state_unavailable" }, result?.error === "owner_state_not_found" || result?.error === "content_not_found" ? 404 : 403);
    if (review) {
      if (result.handle !== handle || result.draftId !== draftId || !DRAFT_TOKEN.test(result.token || "") || !Number.isFinite(result.until) || result.until <= Date.now()) return json({ ok: false, error: "owner_state_unavailable" }, 503);
      return json({ ok: true, handle, draftId, token: result.token, until: result.until });
    }
    return json(result);
  } catch {
    return json({ ok: false, error: "owner_state_unavailable" }, 503);
  }
}
