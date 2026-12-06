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

const redirectsWithLocation = [301, 302, 303, 307, 308];
const credentials = ["authorization", "proxy-authorization", "cookie", "x-api-key", "x-or-key", "signature", "signature-input"];

// Standalone supplies a loopback service which pins the connection to the checked DNS answers.
// Deployed Workers use their native network boundary. In both cases each redirect is checked here.
export async function fetchPublic(raw, {
  env, fetcher = fetch, redirects = 5, followRedirects = true, validate, timeout = 20000, headers, signal, cf, method = "GET", body,
} = {}) {
  let url = publicHttpUrl(raw);
  let requestHeaders = headers;
  let proxy;
  if (env?.LOCAL_PUBLIC_FETCH_URL || env?.LOCAL_PUBLIC_FETCH_KEY) {
    const origin = new URL(env.LOCAL_PUBLIC_FETCH_URL);
    if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || origin.username || origin.password || !origin.port ||
        !env.LOCAL_PUBLIC_FETCH_KEY) throw new Error("invalid local fetch configuration");
    proxy = new URL("/fetch", origin);
  }
  for (let hop = 0; hop <= redirects; hop++) {
    validate?.(url);
    const requestSignal = signal || AbortSignal.timeout(timeout);
    const response = proxy
      ? await fetch(proxy.href, {
        method: "POST", redirect: "manual", signal: requestSignal,
        headers: { "content-type": "application/json", "x-local-fetch-key": env.LOCAL_PUBLIC_FETCH_KEY },
        body: JSON.stringify({ url: url.href, headers: [...new Headers(requestHeaders)], method, body, timeout }),
      })
      : await fetcher(url.href, { method, body, headers: requestHeaders, signal: requestSignal, redirect: "manual", ...cf && { cf } });
    const location = response.headers.get("location");
    if (!followRedirects || !redirectsWithLocation.includes(response.status) || !location) {
      const final = !proxy && response.url ? publicHttpUrl(response.url) : url;
      if (final.href !== url.href) validate?.(final);
      return { response, url: final.href };
    }
    await response.body?.cancel();
    if (hop === redirects || method === "POST") break;
    const next = publicHttpUrl(new URL(location, url));
    if (next.origin !== url.origin && requestHeaders) {
      requestHeaders = new Headers(requestHeaders);
      for (const key of credentials) requestHeaders.delete(key);
    }
    url = next;
  }
  throw new Error("too many redirects");
}

export async function readPublicText(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    if (Number(response.headers.get("content-length")) > maxBytes) return null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) return null;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
