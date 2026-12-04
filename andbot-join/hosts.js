// Installation addresses. Reserved .invalid hosts keep incomplete setups offline.
//   SITE_DOMAIN   the personal-agent site, whose review page carries its own name (SITE_DOMAIN)
//   JOIN_ORIGIN   where the onboarding and review pages are served (JOIN_ORIGIN)
//   HANDLE_DOMAIN where each bot's <handle>.<domain> address is attached on the relay Worker (HANDLE_DOMAIN)
//   DEFAULT_NODE  the network node a bot joins when its draft names none (unset: none, and no member list is written)
const trim = (value) => String(value || "").trim();

export const siteDomain = (env) => trim(env?.SITE_DOMAIN).replace(/^\.+|\.+$/g, "").toLowerCase() || "site.invalid";
export const handleDomain = (env) => trim(env?.HANDLE_DOMAIN).replace(/^\.+|\.+$/g, "").toLowerCase() || siteDomain(env);
export const defaultNode = (env) => /^[a-z0-9-]{2,40}$/.test(trim(env?.DEFAULT_NODE)) ? trim(env.DEFAULT_NODE) : "";
export const joinOrigin = (env) => trim(env?.JOIN_ORIGIN).replace(/\/+$/, "") || "https://lab.invalid";
export const reviewPage = (env) => `${joinOrigin(env)}/join/review`;
