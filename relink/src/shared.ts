// Shared types and helpers. The relay is a registry: it resolves addresses,
// checks permissions and serves context. It never judges fit and never calls an LLM.

export interface Env {
  ADDRESS: DurableObjectNamespace<import("./address").AddressDO>;
  NODE: DurableObjectNamespace<import("./node").NodeDO>;
  REGISTRY: DurableObjectNamespace<import("./registry").RegistryDO>;
  HOSTED: DurableObjectNamespace<import("./agent/hosted").HostedAgentDO>;   // agent layer, not the relay
  LLM_MODE?: string;
  ISSUER: string;
  ISSUER_DOMAIN: string;
  ADMIN_KEY: string;
  TOKEN_SECRET: string;
  PAIRWISE_SECRET: string;
}

export const PURPOSES = ["hire", "consult", "invest", "collab", "speak", "meet", "other"] as const;
export type Purpose = (typeof PURPOSES)[number];
export const TIERS = ["anonymous", "role_verified", "named"] as const;
export type Tier = (typeof TIERS)[number];
export const KINDS = ["ask", "talk", "ping", "reply", "notice"] as const;
export type Kind = (typeof KINDS)[number];
export const ACTIONS = ["read", "ask", "watch", "talk", "ping"] as const;
export type Action = (typeof ACTIONS)[number];

// Context sources an owner can bring. Raw content of local folders and coding
// sessions never reaches the relay: only items the owner selected and derived.
export const CONTEXT_KINDS = [
  "github", "x", "bluesky", "linkedin", "substack", "site", "paper", "openreview", "scholar",
  "local_folder", "claude_code_sessions", "codex_sessions", "file", "other",
] as const;

export type CredentialState = "draft" | "addressed" | "visible" | "frozen";

export type Proof = { method: "oauth" | "signed_post" | "email_code" | "binding_token" | "admin"; at: string };
export type ContextEntry = { id: string; kind: string; ref: string | null; status: "suggested" | "received" | "processed" | "failed"; proof: Proof | null };
export type Membership = { node: string; role: string; via: string; since: string; status: "active" | "pending" | "alumni" | "revoked" };

export type Credential = {
  address: string;
  handle: string;
  issuer: string;
  state: CredentialState;
  name?: string;
  issued_at: string;
  updated_at: string;
  context: ContextEntry[];
  reach: { type: string; target: string; proof?: Proof | null }[];
  nodes: Membership[];
  endpoint: { mode: "hosted" | "self_hosted" | "connected"; url?: string };
  level: "L0" | "L1" | "L2";
};

export type IntentScope = { actions: Action[]; purposes?: Purpose[]; topics?: string[]; nodes?: string[] };
export type Intent = {
  id: string;
  kind: "one_shot" | "event" | "standing";
  node?: string;
  title?: string;
  seeking?: string[];
  offering?: string[];
  publish?: "global" | "node" | "silent";
  scope: IntentScope;
  criteria?: { must?: string[]; nice?: string[]; not?: string[] };
  until?: string;
  status: "active" | "paused" | "done" | "expired";
  created_at?: string;
};

export type ChainLink =
  | { type: "intent"; id: string; kind: Intent["kind"]; scope: IntentScope }
  | { type: "agent"; sub: string }
  | { type: "relay" };

export type ReaderCard = {
  sub: string;
  tier: Tier;
  role?: string | null;
  headline?: string;
  themes?: string[];
  nodes?: { node: string; role: string }[];
  intent: { kind: Intent["kind"]; scope: IntentScope };
};

export type Envelope = {
  v: "andbot/0";
  id: string;
  kind: Kind;
  to: string;
  from: { sub: string; tier: Tier | "relay"; role?: string | null; name?: string | null };
  chain: ChainLink[];
  reader?: ReaderCard;
  via: string;
  purpose?: Purpose;
  why_you?: string[];
  body: { text: string; parts?: unknown[] };
  assessment?: Record<string, unknown>;
  outcome?: { decision: "skip" | "watch" | "propose"; summary?: string; proposal?: Record<string, unknown> };
  reply_to?: string | null;
  thread?: string | null;
  nonce: string;
  digest: string;
  hops: number;
  created_at: string;
  expires_at: string;
  ext?: Record<string, unknown>;
};

// Errors thrown inside a Durable Object cross RPC as plain Errors, keeping only
// the message, so status, code and extra fields are encoded into it and decoded
// again at the Worker boundary (fromError).
export class HttpError extends Error {
  constructor(public status: number, public code: string, public detail?: string, public extra?: Record<string, unknown>) {
    super(`andbot:${status}:${code}:${JSON.stringify({ detail: detail ?? null, extra: extra ?? null })}`);
  }
}
export function fromError(e: unknown): HttpError | null {
  if (e instanceof HttpError) return e;
  const m = String((e as any)?.message ?? "").match(/andbot:(\d{3}):([a-z_]+):(.*)$/s);
  if (!m) return null;
  let rest: { detail: string | null; extra: Record<string, unknown> | null } = { detail: null, extra: null };
  try { rest = JSON.parse(m[3]); } catch { /* keep defaults */ }
  return new HttpError(Number(m[1]), m[2], rest.detail ?? undefined, rest.extra ?? undefined);
}
export const bad = (code: string, message?: string, extra?: Record<string, unknown>) => new HttpError(400, code, message, extra);
export const forbidden = (code: string, message?: string, extra?: Record<string, unknown>) => new HttpError(403, code, message, extra);
export const notFound = (code = "not_found", message?: string) => new HttpError(404, code, message);

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
}

export const nowIso = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

export const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])$/;
export const RESERVED = new Set(["www", "api", "auth", "mail", "mcp", "relay", "find", "relink", "i", "n", "admin", "registry"]);

export function tierAtLeast(t: string, min: string | undefined) {
  if (!min) return true;
  return TIERS.indexOf(t as Tier) >= TIERS.indexOf(min as Tier);
}

// RFC 8785-style canonical JSON (sorted keys, no whitespace). Enough for our own payloads.
export function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
}

export async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function addressOf(env: Env, handle: string) {
  return `${handle}.${env.ISSUER_DOMAIN}`;
}
export function handleOf(env: Env, address: string) {
  const a = address.toLowerCase();
  const suffix = `.${env.ISSUER_DOMAIN}`;
  return a.endsWith(suffix) ? a.slice(0, -suffix.length) : a;
}

// Flat RPC stub types: every public method becomes async with its plain return type.
// (The generated Rpc types recurse too deeply for the checker on structured returns.)
export type Stub<T> = {
  [K in keyof T as T[K] extends (...a: any[]) => any ? K : never]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never;
};
export const addressStub = (env: Env, handle: string) =>
  env.ADDRESS.getByName(handle) as unknown as Stub<import("./address").AddressDO>;
export const nodeStub = (env: Env, node: string) =>
  env.NODE.getByName(node) as unknown as Stub<import("./node").NodeDO>;
export const registryStub = (env: Env) =>
  env.REGISTRY.getByName("registry") as unknown as Stub<import("./registry").RegistryDO>;
