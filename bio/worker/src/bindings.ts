import type { LocalPublicFetchBindings } from "../../../relink-relay/live/public-fetch.js";

export type Bindings = LocalPublicFetchBindings & {
  MODEL_PROVIDER?: string;
  MODEL_PROXY_ORIGIN?: string;
  MODEL_BASE_URL?: string;
  MODEL_NAME?: string;
  MODEL_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  OPENROUTER_VISION_MODEL?: string;
  DASHSCOPE_API_KEY: string;
  OPENROUTER_API_KEY: string;
  PROXY_SECRET: string;
  // "bedrock": Anthropic models from Amazon Bedrock through the configured model proxy, OpenRouter if it fails.
  // unset: OpenRouter. ("replicate", an older value, now means Bedrock too.)
  SONNET_VIA?: string;
  // RepGate's binding, no longer used (the Replicate line); the class stays until a migration deletes it
  REPLICATE_CAP?: string;
  REPLICATE_WAIT?: string;
  REP_GATE?: DurableObjectNamespace;
  // the sites a browser may call /ask from (abuse.ts): comma-separated domains, each with its subdomains
  ALLOWED_ORIGIN_DOMAINS?: string;
  // /ask abuse limits (abuse.ts): durable hourly + daily counts per client; caps per
  // address (a calling Worker's zone gets 5x); unset or invalid = 60 an hour, 200 a day. No RATE: in-memory limit only.
  RATE?: DurableObjectNamespace;
  ASK_HOUR_CAP?: string;
  ASK_DAY_CAP?: string;
  // Gates every Redis cache WRITE (prefill_cache / force / write-on-miss).
  // Unset = no writes at all (reads still work). Local copy: ~/.andbot/cache-admin-key
  CACHE_ADMIN_KEY?: string;
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
  DB: D1Database;
  VECTORIZE: VectorizeIndex;
  AI: Ai;
  // global daily hard cap on model spend in dollars over the last 24 hours (spendCapped, model-gateway.ts); unset = 3000,
  // invalid or <= 0 = no cap
  SPEND_HARD_CAP_USD?: string;
};
