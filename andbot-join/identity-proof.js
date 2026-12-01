// Internal proof for exchanging an existing draft credential for a Web session.
// This does not create a bot or authorize a public handle supplied by a browser.
const MAX_BODY = 1024;
const DRAFT_ID = /^[a-f0-9]{16}$/;
const DRAFT_TOKEN = /^[a-f0-9]{32}$/;
const HANDLE = /^[a-z][a-z0-9-]{2,23}$/;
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
  // knocks and messages): before 11-11 it was written only when the person spoke again after the build, so someone who
  // built on the web or in WeChat and then waited heard nothing (eloise, 11-09: a match and four messages, all held);
  // a chat they already use is never replaced, and guest/bridge sessions (web-g, web-b) are no place to reach anyone
  if (/^web-[a-z0-9]{6,16}$/.test(value) && !/^web-[gb]/.test(value) && !await kv.get(`ownerc:${handle}`)) await kv.put(`ownerc:${handle}`, value);
  return value.startsWith("web-") ? "web" : value.includes("@") ? "email" : "phone";
}

function matchesBuild(card, build) {
  if (card?.["x-andbot"]?.handle !== build.handle || !["code", "im", "operator"].includes(build.by)) return false;
  const proof = card["x-andbot"].verification?.opt_in;
  if (typeof proof !== "string" || !Number.isFinite(build.started) || !Number.isFinite(build.done) || build.done < build.started) return false;
  const origin = build.by === "im"
    ? `self-submitted in chat${build.channel ? " (" + build.channel + ")" : ""}; built at the person's own request from that chat at `
    : `self-submitted on lab.and.bot/join; confirmed by ${build.by}${build.channel ? " via " + build.channel : ""} at `;
  if (!proof.startsWith(origin)) return false;
  const stamp = proof.slice(origin.length), at = Date.parse(stamp);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(stamp) && at >= build.started && at <= build.done;
}

export async function draftIdentityProof(storage, env, tokenHash) {
  const data = await storage.get(["tok", "meta"]);
  if (!await secretMatches(tokenHash, data.get("tok"))) return { ok: false, error: "invalid_draft_credential" };
  return completedBuildProof(data.get("meta"), env);
}

// The caller already authenticated a draft token or a server-selected owner.
// Recheck the original completed build against current ownership and bot provenance.
export async function completedBuildProof(meta, env) {
  const build = meta?.build;
  if (!meta || !DRAFT_ID.test(meta.id || "") || !build || !["done", "warnings"].includes(build.state) || meta.status !== "built") {
    return { ok: false, error: "bot_not_ready" };
  }
  if (!HANDLE.test(build.handle || "") || meta.handle !== build.handle ||
      !completedSteps(build, env)) {
    return { ok: false, error: "bot_not_ready" };
  }
  const contact = normalizedContact(build.contact), key = ownerKey(contact);
  if (!key) return { ok: false, error: "owner_unverified" };
  if (!env.RL || !env.RELAY || !env.OPS_KEY) return { ok: false, error: "proof_unavailable" };
  const exactOwner = await env.RL.get(exactOwnerKey(contact));
  if (exactOwner ? exactOwner !== build.handle : await env.RL.get(key) !== build.handle) {
    return { ok: false, error: "owner_mismatch" };
  }
  // This route reads the real PersonAgent profile; the public directory alone
  // could retain an entry after a bot was deleted or a build failed.
  const response = await env.RELAY.fetch(new Request(`https://relay/a/${build.handle}/card`, {
    headers: { "x-relay-key": env.OPS_KEY },
  }));
  if (!response.ok) return { ok: false, error: "bot_unavailable" };
  const card = await response.json().catch(() => null);
  // A deleted handle can be recreated. Match the profile's existing build
  // provenance too, so a stale owner key and old draft cannot claim the new bot.
  if (!matchesBuild(card, build)) return { ok: false, error: "bot_unavailable" };
  // Legacy backfill is permitted only after the complete draft credential,
  // original full contact and actual build provenance have all been checked.
  await persistExactOwner(env.RL, contact, build.handle);
  return { ok: true, handle: build.handle, contact, proofId: meta.id };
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
