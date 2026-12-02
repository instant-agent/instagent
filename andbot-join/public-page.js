// Public personal pages whose initial HTML has no body text. This browser never receives the logged-in reader's
// cookies. Session guardrails limit hosts to the page and common CDNs; URL filtering also rejects private literals
// and local hostnames. This is a hostname policy, not DNS pinning.
import puppeteer from "@cloudflare/puppeteer";

const HTML_MAX = 2 * 1024 * 1024;
const PRIVATE_NAME = /(?:^|\.)(?:localhost|localdomain|local|internal|intranet|lan|home|arpa)$/i;
function publicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error("public_page_bad_url"); }
  const host = u.hostname.replace(/\.$/, "");
  // Reject IP literals altogether, including URL-normalized hexadecimal/octal IPv4 and IPv4-mapped IPv6.
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443") ||
      !host.includes(".") || host.includes(":") || /^[\d.]+$/.test(host) ||
      PRIVATE_NAME.test(host) || !/^[a-z\d.-]+$/i.test(host)) throw new Error("public_page_bad_url");
  return u;
}
async function within(ms, task, label) {
  let timer;
  try { return await Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`public_page_${label}_timeout`)), ms); })]); }
  finally { clearTimeout(timer); }
}

export async function readPublicPage(env, raw, { inspect, verify, validate } = {}) {
  const target = publicUrl(raw);
  validate?.(target);
  if (!env.BROWSER) throw new Error("public_page_no_browser");
  let browser, finished = false;
  // A launch that completes after its deadline still owns a browser that must be closed.
  const opening = puppeteer.launch(env.BROWSER, { protocolTimeout: 30000,
    guardrails: { allowedDomains: [target.hostname], allowedDomainSets: ["common-cdns"] },
  }).then(async value => {
    if (finished) { await value.close().catch(() => null); throw new Error("public_page_launch_timeout"); }
    browser = value;
    return value;
  });
  try {
    await within(30000, opening, "launch");
    const page = await within(10000, browser.newPage(), "page");
    await page.setRequestInterception(true);
    page.on("request", request => {
      let allowed = false;
      try {
        const u = publicUrl(request.url());
        const top = request.isNavigationRequest() && request.frame() === page.mainFrame();
        if (top) validate?.(u);
        allowed = /^(GET|HEAD)$/.test(request.method()) && (!top || u.origin === target.origin);
      } catch { /* abort unsafe URLs before the browser requests them */ }
      const action = allowed ? request.continue() : request.abort("blockedbyclient");
      action.catch(() => null); // the page may close while an intercepted request is being answered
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
