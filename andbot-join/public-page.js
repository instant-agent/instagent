// Public personal pages whose initial HTML has no body text. This browser never receives the logged-in reader's
// cookies. Session guardrails limit hosts to the page and common CDNs; URL filtering also rejects private literals
// and local hostnames. Standalone fulfils browser HTTP requests through its DNS-pinning service.
import puppeteer from "@cloudflare/puppeteer";
import { fetchPublic, publicHttpUrl } from "../relink-relay/live/public-fetch.js";
import { boundedBytes } from "./social-http.js";

const HTML_MAX = 2 * 1024 * 1024;
function publicUrl(raw) {
  try { return publicHttpUrl(raw, { httpsOnly: true, defaultPort: true }); }
  catch { throw new Error("public_page_bad_url"); }
}

async function fulfilLocalRequest(env, request, url) {
  const headers = new Headers(request.headers());
  headers.delete("cookie");
  headers.delete("authorization");
  headers.set("accept-encoding", "identity");
  const { response } = await fetchPublic(url, { env, headers, method: request.method(), timeout: 12000, followRedirects: false });
  const outputHeaders = new Headers(response.headers);
  for (const header of ["content-encoding", "content-length", "set-cookie", "transfer-encoding"]) outputHeaders.delete(header);
  const body = request.method() === "HEAD" ? (await response.body?.cancel(), undefined) : await boundedBytes(response, 8 * 1024 * 1024);
  return request.respond({ status: response.status, headers: Object.fromEntries(outputHeaders), body });
}
async function within(ms, task, label) {
  let timer;
  try { return await Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`public_page_${label}_timeout`)), ms); })]); }
  finally { clearTimeout(timer); }
}

export async function readPublicPage(env, raw, { inspect, verify, validate, launchBrowser = (...args) => puppeteer.launch(...args) } = {}) {
  const target = publicUrl(raw);
  validate?.(target);
  if (!env.BROWSER) throw new Error("public_page_no_browser");
  let browser, finished = false;
  // A launch that completes after its deadline still owns a browser that must be closed.
  const opening = launchBrowser(env.BROWSER, { protocolTimeout: 30000,
    guardrails: { allowedDomains: [target.hostname], allowedDomainSets: ["common-cdns"] },
  }).then(async value => {
    if (finished) { await value.close().catch(() => null); throw new Error("public_page_launch_timeout"); }
    browser = value;
    return value;
  });
  try {
    await within(30000, opening, "launch");
    const page = await within(10000, browser.newPage(), "page");
    const localProxy = env.LOCAL_PUBLIC_FETCH_URL || env.LOCAL_PUBLIC_FETCH_KEY;
    if (localProxy) await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on("request", request => {
      let allowed = false, u;
      try {
        u = publicUrl(request.url());
        const top = request.isNavigationRequest() && request.frame() === page.mainFrame();
        if (top) validate?.(u);
        allowed = /^(GET|HEAD)$/.test(request.method()) && (!top || u.origin === target.origin);
      } catch { /* abort unsafe URLs before the browser requests them */ }
      const action = allowed
        ? localProxy ? fulfilLocalRequest(env, request, u).catch(() => request.abort("blockedbyclient")) : request.continue()
        : request.abort("blockedbyclient");
      return action.catch(() => null); // the page may close while an intercepted request is being answered
    });
    const response = await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 20000 });
    if (response?.headers?.()["cf-mitigated"] === "challenge") throw new Error("public_page_http_429");
    if (!response || response.status() >= 400) throw new Error(`public_page_http_${response ? response.status() : "failed"}`);
    if (verify) verify(page.url(), await within(10000, page.evaluate(() => document.documentElement?.outerHTML.slice(0, 32000) || ""), "verify"));
    await page.waitForFunction(() => (document.body?.innerText || "").replace(/\s+/g, " ").trim().length >= 80, { timeout: 10000 });
    const final = publicUrl(page.url());
    validate?.(final);
    if (final.origin !== target.origin) throw new Error("public_page_cross_origin");
    const size = await within(10000, page.evaluate(() => document.documentElement?.outerHTML.length || 0), "size");
    if (!size || size > HTML_MAX) throw new Error("public_page_html_too_large");
    const html = await within(10000, page.content(), "content");
    if (html.length > HTML_MAX) throw new Error("public_page_html_too_large");
    return { html, url: final.href, ...(inspect ? { pictures: await inspect(page, html) } : {}) };
  } finally {
    finished = true;
    if (browser) await within(5000, browser.close(), "close").catch(() => null);
  }
}
