// Workers still enforce network egress. Check the URL before each request and
// drop credentials on cross-origin redirects, including public CDN redirects.
export function publicHttpUrl(raw, { httpsOnly = false, defaultPort = false } = {}) {
  const url = new URL(raw);
  const host = url.hostname.replace(/\.$/, "");
  if ((url.protocol !== "https:" && (httpsOnly || url.protocol !== "http:")) ||
      url.username || url.password || (defaultPort && url.port) ||
      !host.includes(".") || /^[\d.]+$/.test(host) || !/^[a-z\d.-]+$/i.test(host) ||
      /(?:^|\.)(?:localhost|localdomain|local|internal|intranet|lan|home|corp|arpa)$/i.test(host)) {
    throw new Error("fetch requires a public HTTP(S) URL");
  }
  return url;
}

export async function fetchPublic(raw, {
  fetcher = fetch, redirects = 5, validate, timeout = 20000, headers, signal, cf
} = {}) {
  let url = publicHttpUrl(raw);
  let requestHeaders = headers;
  for (let hop = 0; hop <= redirects; hop++) {
    validate?.(url);
    const response = await fetcher(url.href, {
      headers: requestHeaders, signal: signal || AbortSignal.timeout(timeout), redirect: "manual", ...cf && { cf }
    });
    const location = response.headers.get("location");
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return { response, url: url.href };
    await response.body?.cancel();
    if (hop === redirects) break;
    const next = publicHttpUrl(new URL(location, url));
    if (next.origin !== url.origin && requestHeaders) {
      requestHeaders = new Headers(requestHeaders);
      for (const key of ["authorization", "proxy-authorization", "cookie"]) requestHeaders.delete(key);
    }
    url = next;
  }
  throw new Error("too many redirects");
}
