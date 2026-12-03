export function domainName(value, fallback = "") {
  return typeof value === "string" && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(value) ? value : fallback;
}

export function personalSubdomain(hostname, domain) {
  if (!domain || !hostname.endsWith(`.${domain}`)) return null;
  const handle = hostname.slice(0, -domain.length - 1);
  return /^[a-z][a-z0-9-]{1,39}$/.test(handle) ? handle : null;
}

export function configuredWebHost(url, env = {}) {
  const configured = URL.parse(env.PERSONAL_WEB_ORIGIN || "");
  if (!configured || configured.protocol !== "https:" || configured.origin !== env.PERSONAL_WEB_ORIGIN || url.protocol !== "https:") return null;
  if (url.origin === configured.origin) return { origin: configured.origin, handle: null };
  if (url.port !== configured.port) return null;
  const handle = personalSubdomain(url.hostname, domainName(env.PERSONAL_HANDLE_DOMAIN));
  return handle ? { origin: configured.origin, handle } : null;
}
