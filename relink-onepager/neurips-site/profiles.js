// The hosted domain and the handles under it. <handle>.<SITE_DOMAIN> is that agent's own page; the names below are
// reserved for the deployment's own services and are never a handle.
export const DEFAULT_SITE_DOMAIN = "site.invalid";
// The domains the hosted service serves personal pages on. SITE_DOMAIN may name any of them (or a domain of your own).
export const HOSTED_DOMAINS = ["neu.rip", "and.bot", "insta.gent", "insta.moi", "neurips.bio", "instagt.me"];

export const siteDomain = (env) => String(env?.SITE_DOMAIN || DEFAULT_SITE_DOMAIN).toLowerCase().replace(/^\.+|\.+$/g, "");

export const SITE_HOSTS = new Set([
  "i", "api", "www", "relay", "mail", "find", "lab", "news", "connect", "hello", "join", "admin", "bot", "help",
  "support", "official", "archive", "system", "test", "login", "signin", "signup", "account", "accounts", "billing",
  "pay", "payment", "security", "verify", "status", "docs", "blog", "team", "staff", "root", "cdn", "static", "assets",
  "app", "apps", "dashboard", "console", "auth", "oauth", "sso", "mcp", "a2a", "agent", "agents", "registry", "home",
  "about", "contact", "press", "legal", "privacy", "terms", "abuse", "postmaster", "webmaster", "noreply", "hub",
  "search", "img", "send",
]);

// The handle a host names, or null: "<handle>.<domain>" on the configured domain, or "<handle>.localhost" locally.
export const profileHost = (host, domain = DEFAULT_SITE_DOMAIN) => {
  const h = String(host || "").toLowerCase();
  const match = h.match(/^([a-z0-9-]{2,30})\.([a-z0-9.-]+)$/);
  if (!match || (match[2] !== domain && match[2] !== "localhost") || SITE_HOSTS.has(match[1])) return null;
  return /^[a-z][a-z0-9-]{2,29}$/.test(match[1]) ? match[1] : null;
};
