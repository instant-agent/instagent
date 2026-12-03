export const HANDLE_DOMAINS = ["neu.rip", "insta.gent", "insta.moi", "neurips.bio", "instagt.me", "and.bot"];
// never a handle: the relay's reserved names (relink-relay/live/index.js RESERVED) and every name the address zones already
// use (DNS, 11-29: neu.rip img/hk/mail/search/send/rsend/simconn, and.bot hub/aie-origin/cf-bounce/edgeonereclaim…)
export const SITE_HOSTS = new Set(["i", "api", "www", "relink", "relay", "mail", "find", "lab", "onepager", "relay-cn", "saas-fallback", "news", "dian", "oral", "zone", "lw", "connect", "hello", "luckily", "tabbit", "tabbit-staging", "tabbit-test", "tab-popup", "catalyst", "anb", "aie", "33", "1terminal", "join", "admin", "andbot", "bot", "help", "support", "official", "archive", "system", "test", "login", "signin", "signup", "account", "accounts", "billing", "pay", "payment", "security", "verify", "status", "docs", "blog", "team", "staff", "root", "cdn", "static", "assets", "app", "apps", "dashboard", "console", "auth", "oauth", "sso", "mcp", "a2a", "agent", "agents", "registry", "home", "about", "contact", "press", "legal", "privacy", "terms", "abuse", "postmaster", "webmaster", "noreply", "hub", "aie-origin", "search", "img", "hk", "send", "rsend", "simconn", "cf-bounce", "edgeonereclaim", "option"]);

export function profileHost(host) {
  const match = String(host || "").toLowerCase().match(/^([a-z][a-z0-9-]{2,29})\.([a-z0-9.-]+)$/);
  return match && HANDLE_DOMAINS.includes(match[2]) && !SITE_HOSTS.has(match[1]) ? match[1] : null;
}
