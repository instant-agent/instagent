import { defaultAvatar, githubIdenticon, imageInfo } from "./social-pictures.js";

export const UA = "Mozilla/5.0 (compatible; and.bot-join/1.0; +https://lab.and.bot/join)";
const PRIVATE_NAME = /(?:^|\.)(?:localhost|localdomain|local|internal|intranet|lan|home|arpa)$/i;

export class SocialError extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

export function publicUrl(raw, allowHttp = false) {
  let u;
  try { u = new URL(raw); } catch { throw new SocialError("dead_link"); }
  const host = u.hostname.replace(/\.$/, "");
  if (!(u.protocol === "https:" || (allowHttp && u.protocol === "http:")) || u.username || u.password || u.port ||
      !host.includes(".") || host.includes(":") || /^[\d.]+$/.test(host) ||
      PRIVATE_NAME.test(host) || !/^[a-z\d.-]+$/i.test(host)) throw new SocialError("dead_link");
  return u;
}

// Never forward credentials to a redirect target. Validate each public URL before fetching it.
export async function socialFetch(raw, { fetcher = fetch, headers, redirects = 4, httpsOnly = false, signal, validate } = {}) {
  let url = publicUrl(raw, !httpsOnly);
  for (let i = 0; i <= redirects; i++) {
    validate?.(url);
    const requestSignal = signal || AbortSignal.timeout(20000);
    const response = await fetcher(url.href, { headers: { "user-agent": UA, ...headers }, redirect: "manual", signal: requestSignal });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status > 399 || !location) return { response, url: url.href };
    await response.body?.cancel();
    const next = publicUrl(new URL(location, url), !httpsOnly);
    if (headers?.authorization && next.origin !== url.origin) throw new SocialError("dead_link");
    url = next;
  }
  throw new SocialError("dead_link");
}

export function challengePage(html) {
  return /cf-chl-|cdn-cgi\/challenge-platform|<title[^>]*>\s*just a moment|verify (?:that )?you are human|checking your browser before|complete the security check|too many requests|access denied[^<]*captcha|captcha challenge|请完成(?:安全)?验证|访问频繁/i.test(html);
}

export function responseReason(response, missing = "dead_link", site) {
  const status = response.status;
  if ((site === "linkedin" && status === 999) || status === 429 || status === 503 || response.headers.get("cf-mitigated") === "challenge" ||
      (status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after")))) return "rate_limited";
  if (status === 401) return "login_required";
  if (status === 403) return "private";
  if (status === 404 || status === 410) return missing;
  return response.ok ? null : "other";
}

export function browserResponseReason(response, site) {
  if (!response) return null;
  return responseReason({ status: response.status(), ok: response.ok(), headers: new Headers(response.headers()) }, "account_missing", site);
}

export async function boundedBytes(response, max) {
  if (Number(response.headers.get("content-length")) > max) {
    await response.body?.cancel();
    throw new SocialError("other");
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader(), chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) { await reader.cancel(); throw new SocialError("other"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export async function downloadPicture(src, site, fetcher = fetch, signal = AbortSignal.timeout(6000)) {
  if (defaultAvatar(site, src)) return { default: true };
  const { response, url } = await socialFetch(src, { fetcher, signal, headers: { accept: "image/*" } });
  const reason = responseReason(response);
  if (reason) {
    if (reason === "private" && response.headers.get("content-type")?.includes("html")) {
      const body = await boundedBytes(response, 2 * 1024 * 1024).catch(() => null);
      if (body && challengePage(new TextDecoder().decode(body))) throw new SocialError("rate_limited");
    } else await response.body?.cancel();
    throw new SocialError(reason);
  }
  if (defaultAvatar(site, url)) { await response.body?.cancel(); return { default: true }; }
  const bytes = await boundedBytes(response, 8 * 1024 * 1024);
  const info = imageInfo(bytes);
  if (!info?.w || !info?.h) {
    if (response.headers.get("content-type")?.includes("html") && challengePage(new TextDecoder().decode(bytes.subarray(0, 32000)))) throw new SocialError("rate_limited");
    return null;
  }
  if (site === "github" && await githubIdenticon(bytes, info)) return { default: true };
  return { ...info, bytes };
}
