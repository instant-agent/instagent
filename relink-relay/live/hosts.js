// Public addresses of this installation. Each comes from the environment; missing addresses use reserved .invalid names.
//   SITE_DOMAIN       the domain personal sites live under (<handle>.<domain>, www.<domain>)
//                     set to a zone you control
//   SITE_ORIGIN       the site's own origin, when it is not www.<SITE_DOMAIN>
//   RELAY_PUBLIC_URL  this relay's public origin (A2A, MCP, channel callbacks)
//   JOIN_ORIGIN       where an agent is created and reviewed (andbot-join)
//   SUPPORT_EMAIL     a contact address shown to people; nothing is shown without it
//   WEB_ORIGIN        the public web chat: card decks (/d/<deck>), account binding (/bind/), the welcome page
//   ASSET_ORIGIN      where shared fonts (/fonts) and saved documents (/md/<id>) are served
//   SERVICE_NAME      the name the service signs with (page titles, mail From, link previews)
//   SITE_TITLE        the network's own name in link previews and menus (for an event: the event's name)
// A local installation sets SELF_ORIGIN, which then serves all of them.
export const DEFAULT_SITE_DOMAIN = "site.invalid";
export const DEFAULT_RELAY_ORIGIN = "https://relay.invalid";
export const DEFAULT_JOIN_ORIGIN = "https://lab.invalid";
export const DEFAULT_WEB_ORIGIN = "https://chat.invalid";
export const DEFAULT_ASSET_ORIGIN = "https://assets.invalid";
export const DEFAULT_SERVICE_NAME = "Intercontext";

const bare = (d) => String(d || "").trim().replace(/^https?:\/\//, "").replace(/[/:].*$/, "").toLowerCase();
const origin = (u) => String(u || "").trim().replace(/\/+$/, "");

export const siteDomain = (env) => bare(env?.SITE_DOMAIN) || DEFAULT_SITE_DOMAIN;
export function siteHandle(env, hostname) {
  const [label, ...suffix] = hostname.toLowerCase().split(".");
  return /^[a-z0-9-]+$/.test(label) && suffix.join(".") === siteDomain(env) ? label : null;
}
export const siteOrigin = (env) => origin(env?.SITE_ORIGIN) || origin(env?.SELF_ORIGIN) || `https://www.${siteDomain(env)}`;
export const relayOrigin = (env, fallback = DEFAULT_RELAY_ORIGIN) => origin(env?.RELAY_PUBLIC_URL) || origin(env?.SELF_ORIGIN) || fallback;
export const joinOrigin = (env) => origin(env?.JOIN_ORIGIN) || origin(env?.SELF_ORIGIN) || DEFAULT_JOIN_ORIGIN;
// a person's own page: <handle>.<SITE_DOMAIN>, or the local site's /a/<handle> page
export const handleOrigin = (env, handle) => env?.SELF_ORIGIN ? `${origin(env.SELF_ORIGIN)}/a/${handle}` : `https://${handle}.${siteDomain(env)}`;
export const supportEmail = (env) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(env?.SUPPORT_EMAIL || "")) ? String(env.SUPPORT_EMAIL) : "";
export const webOrigin = (env) => origin(env?.WEB_ORIGIN) || origin(env?.SELF_ORIGIN) || DEFAULT_WEB_ORIGIN;
export const assetOrigin = (env) => origin(env?.ASSET_ORIGIN) || origin(env?.SELF_ORIGIN) || DEFAULT_ASSET_ORIGIN;
export const serviceName = (env) => String(env?.SERVICE_NAME || "").trim() || DEFAULT_SERVICE_NAME;
export const siteTitle = (env) => String(env?.SITE_TITLE || "").trim();
