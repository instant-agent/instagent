export function photoUrl(env, token) {
  const origin = env.SELF_ORIGIN;
  return origin && token ? new URL(`/p/${encodeURIComponent(token)}.jpg`, origin).href : null;
}
