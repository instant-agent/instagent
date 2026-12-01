const PRODUCTION_ORIGIN = 'https://relink-relay.luckily-app.workers.dev';

// Tokens and images live in the issuing Relay's KV. Never point staging tokens at production.
export function photoUrl(env, token) {
  const origin = env.RELAY_ENV === 'staging' ? env.SELF_ORIGIN : PRODUCTION_ORIGIN;
  return origin && token ? new URL(`/p/${encodeURIComponent(token)}.jpg`, origin).href : null;
}
