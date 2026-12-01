// Keys (spec §5). v0 uses issuer-signed HS256 tokens in place of a full OAuth
// authorization server; the claims are the ones the spec asks the relay to rely on.

import { Env, HttpError, Tier, canonical } from "./shared";

export type Claims = {
  sub: string;                 // real principal id, e.g. "h:yipeng" (member) or "u:<id>" (asker); never forwarded
  typ: "member" | "asker";
  actor: "human" | "agent";    // a person sending themselves vs. their agent acting under an intent
  handle?: string;             // member tokens: the address this token acts for
  scopes?: string[];           // member scopes (§5.1)
  tier: Tier;
  role?: string | null;
  name?: string | null;        // only meaningful when tier is "named"
  exp: number;
};

const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signToken(env: Env, claims: Omit<Claims, "exp"> & { exp?: number }) {
  const body: Claims = { exp: Math.floor(Date.now() / 1000) + 30 * 86400, ...claims };
  const head = b64u(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64u(enc.encode(JSON.stringify({ iss: env.ISSUER, ...body })));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env.TOKEN_SECRET), enc.encode(`${head}.${payload}`));
  return `${head}.${payload}.${b64u(sig)}`;
}

export async function verifyToken(env: Env, token: string): Promise<Claims> {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) throw new HttpError(401, "bad_token");
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(env.TOKEN_SECRET), unb64u(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new HttpError(401, "bad_token");
  const c = JSON.parse(new TextDecoder().decode(unb64u(p))) as Claims & { iss: string };
  if (c.iss !== env.ISSUER) throw new HttpError(401, "bad_token", "wrong issuer");
  if (c.exp < Date.now() / 1000) throw new HttpError(401, "token_expired");
  return c;
}

export async function claimsFrom(env: Env, req: Request): Promise<Claims | null> {
  const a = req.headers.get("authorization") || "";
  const t = a.match(/^Bearer\s+(.+)$/i)?.[1];
  return t ? verifyToken(env, t) : null;
}

export function needScope(c: Claims | null, scope: string, handle?: string): Claims {
  if (!c) throw new HttpError(401, "unauthorized");
  if (c.typ !== "member" || !c.handle) throw new HttpError(403, "member_token_required");
  if (handle && c.handle !== handle) throw new HttpError(403, "wrong_address");
  if (!c.scopes?.includes(scope)) throw new HttpError(403, "missing_scope", `needs ${scope}`);
  return c;
}

// Pairwise subject (§5.2): stable per (principal, recipient), uncorrelatable across recipients.
export async function pairwiseSub(env: Env, principal: string, recipientHandle: string) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env.PAIRWISE_SECRET), enc.encode(`${principal}|${recipientHandle}`));
  return `pw_${b64u(sig).slice(0, 22)}`;
}

// Issuer signature over a published document (credential view, beacon). v0: HMAC
// over canonical JSON; v1 moves to JWS with keys at jwks_uri (§3.2).
export async function signDoc(env: Env, doc: Record<string, unknown>) {
  const { sig: _drop, ...rest } = doc as Record<string, unknown> & { sig?: unknown };
  const mac = await crypto.subtle.sign("HMAC", await hmacKey(env.TOKEN_SECRET), enc.encode(canonical(rest)));
  return { ...rest, sig: `hs256:${b64u(mac)}` };
}
