export function photoUrl(env, token) {
  const origin = env.SELF_ORIGIN || env.RELAY_PUBLIC_URL;
  return origin && token ? new URL(`/p/${encodeURIComponent(token)}.jpg`, origin).href : null;
}
