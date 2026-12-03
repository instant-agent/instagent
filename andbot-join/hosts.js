// Hosted addresses, set per deployment. The defaults point at the hosted service, so a personal Agent can use our
// domain without configuring anything; set these variables to serve everything from your own.
//   SITE_DOMAIN   the personal-agent site, whose review page carries its own name (default neu.rip)
//   JOIN_ORIGIN   where the onboarding and review pages are served (default https://lab.and.bot)
//   HANDLE_DOMAIN where each bot's <handle>.<domain> address is attached on the relay Worker (default and.bot)
//   DEFAULT_NODE  the network node a bot joins when its draft names none (unset: none, and no member list is written)
const trim = (value) => String(value || "").trim();

export const siteDomain = (env) => trim(env?.SITE_DOMAIN).replace(/^\.+|\.+$/g, "").toLowerCase() || "neu.rip";
export const handleDomain = (env) => trim(env?.HANDLE_DOMAIN).replace(/^\.+|\.+$/g, "").toLowerCase() || "and.bot";
export const defaultNode = (env) => /^[a-z0-9-]{2,40}$/.test(trim(env?.DEFAULT_NODE)) ? trim(env.DEFAULT_NODE) : "";
export const joinOrigin = (env) => trim(env?.JOIN_ORIGIN).replace(/\/+$/, "") || "https://lab.and.bot";
export const reviewPage = (env) => `${joinOrigin(env)}/join/review`;
