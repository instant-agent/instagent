import { observeWorker, withService, observeEnv, logSpan as boundarySpan } from "../relink-relay/live/observability.js";
// card-render: headless-browser jobs for relink-relay (service binding RENDER, entrypoint Render).
//   cards(deckId)          -> each card of instagent.network/d/<id> as a 1200x2598 JPEG in KV deckimg:<id>:c<i>:jpg
//   sheet(deckId, {from})  -> four of its cards from `from` as one picture of wide cards, KV deckimg:<id>:sheet<from>:jpg (WeChat)
//   figures(arxivId, ids)  -> the paper's own figures (caption hidden) as PNG base64, for the card model to look at
//   html(html, {width, scale}) -> a page given as HTML, shot whole as one PNG (bytes), for the project hub's report pictures
import puppeteer from "@cloudflare/puppeteer";
import { WorkerEntrypoint } from "cloudflare:workers";

const CARD_CSS = `(() => {
  const d = document.querySelector(".deck"); d.style.flexDirection = "column"; d.style.overflow = "visible"; d.style.alignItems = "center"; d.style.padding = "0";
  document.querySelector(".dots")?.remove(); document.querySelectorAll(".zoom").forEach((e) => e.remove());
  document.querySelectorAll(".card").forEach((c) => {
    Object.assign(c.style, { flex: "none", width: "400px", minHeight: "866px", height: "866px", paddingTop: c.querySelector(".hero") ? "0" : "36px", boxSizing: "border-box", borderRadius: "0", boxShadow: "none" });
    const f = c.querySelector(".foot"); if (f) f.style.paddingBottom = "34px";
  });
})()`;

const HTML_MAX = 200e3, HTML_TALL = 3000;

// reuse an idle browser session (fonts stay in its cache); open one only when none is free, kept alive 10 minutes
async function getBrowser(env) {
  const sessions = await puppeteer.sessions(env.BROWSER).catch(() => []);
  for (const s of sessions.filter((x) => !x.connectionId)) {
    try { return await puppeteer.connect(env.BROWSER, s.sessionId); } catch {}
  }
  return puppeteer.launch(env.BROWSER, { keep_alive: 600000, protocolTimeout: 120000 });
}

export class Render extends WorkerEntrypoint {
  constructor(ctx, env) { super(ctx, observeEnv(env)); }
  #destination(requested) {
    if (this.env.INTERCONTEXT_NETWORK === "off") {
      if (!this.env.PUBLIC_ORIGIN) throw new Error("card_origin_not_configured");
      return { base: new URL(this.env.PUBLIC_ORIGIN).origin, returnBytes: !!requested };
    }
    const accepted = /^https:\/\/relink-relay-[a-z0-9-]+\.luckily-app\.workers\.dev$/.test(requested || "");
    return { base: accepted ? requested : "https://instagent.network", returnBytes: accepted };
  }

  async ping(remoteLogContext = undefined) {
    return withService("card-render", this.env, () => boundarySpan("rpc.ping", {}, async () => {
    const t0 = Date.now(), steps = [];
    const browser = await puppeteer.launch(this.env.BROWSER, { protocolTimeout: 60000 });
    steps.push(["launch", Date.now() - t0]);
    try {
      const page = await browser.newPage(); steps.push(["page", Date.now() - t0]);
      await page.goto("https://example.com", { waitUntil: "load", timeout: 30e3 }); steps.push(["goto", Date.now() - t0]);
      const title = await page.title(); return { title, steps };
    } finally { await browser.close(); }

    }, remoteLogContext, "card-render"));
  }
  async status(remoteLogContext = undefined) {
    return withService("card-render", this.env, () => boundarySpan("rpc.status", {}, async () => {
    return { limits: await puppeteer.limits(this.env.BROWSER).catch((e) => String(e)), sessions: await puppeteer.sessions(this.env.BROWSER).catch((e) => String(e)) };

    }, remoteLogContext, "card-render"));
  }
  // o.origin: a test relay (its own KV, its own /d/ pages): the cards are shot from its page and their bytes come back,
  // for it to keep (11-03: the test environment's people cards never rendered, this worker read production's KV)
  async cards(id, scale, o = {}, remoteLogContext = undefined) {
    return withService("card-render", this.env, () => boundarySpan("rpc.cards", {}, async () => {
    if (!/^[a-f0-9]{10,24}$/.test(id)) throw new Error("bad id");
    const destination = this.#destination(o.origin);
    const origin = destination.returnBytes ? destination.base : "";
    const d = origin ? null : await this.env.RL.get(`deck:${id}`, "json");
    const n = origin ? Math.min(8, Math.max(0, +o.n || 0)) : d?.cards?.length || 0;
    if (!n) throw new Error("no deck");
    const tb = Date.now();
    const browser = await getBrowser(this.env);
    const connectMs = Date.now() - tb;
    // one page per card, viewport = one card, 4 at a time
    const shoot = async (i) => {
      const t = [Date.now()];
      const page = await browser.newPage();
      try {
        await page.setViewport({ width: 432, height: 900, deviceScaleFactor: 3, isMobile: true });
        await page.goto(`${destination.base}/d/${id}?render=1&card=${i}`, { waitUntil: "load", timeout: 45e3 });
        t.push(Date.now());
        await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))); });
        t.push(Date.now());
        await page.evaluate(CARD_CSS);
        const el = await page.$(".card");
        const box = await el.boundingBox();
        const buf = await page.screenshot({ type: "jpeg", quality: 90, clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
        t.push(Date.now());
        const overflow = await el.evaluate((c) => c.scrollHeight > c.clientHeight + 2);
        if (!origin) await this.env.RL.put(`deckimg:${id}:c${i}:jpg`, buf, { expirationTtl: 90 * 86400 });
        t.push(Date.now());
        // as base64 under its own name: "bytes" below is the size, and it overwrote the picture (stored as "147267")
        return { ...origin ? { b64: Buffer.from(buf).toString("base64") } : {}, url: `${destination.base}/d/${id}/c${i}.jpg`, h: Math.round(box.height), bytes: buf.byteLength, overflow, ms: { load: t[1] - t[0], fonts_imgs: t[2] - t[1], shot: t[3] - t[2], store: t[4] - t[3] } };
      } finally { await page.close().catch(() => {}); }
    };
    try {
      const out = new Array(n);
      const q = [...Array(n).keys()];
      // every shot ends (and closes its page) before the browser is let go: with Promise.all one failure disconnected
      // at once, and the pages still being shot stayed open in a session that is reused
      const rs = await Promise.allSettled(Array.from({ length: Math.min(8, n) }, async () => { while (q.length) { const i = q.shift(); try { out[i] = await shoot(i); } catch (e) { q.length = 0; throw e; } } }));
      const bad = rs.find((r) => r.status === "rejected");
      if (bad) throw bad.reason;
      out.connect_ms = connectMs;
      return out;
    } finally { browser.disconnect(); }

    }, remoteLogContext, "card-render"));
  }
  // one picture of four cards of the deck from o.from, as the relay lays them out (/d/<id>?sheet=<from>: wide cards one
  // under another, 11-05), kept as deckimg:<id>:sheet<from>:jpg; o.origin as in cards()
  async sheet(id, scale = 2, o = {}, remoteLogContext = undefined) {
    return withService("card-render", this.env, () => boundarySpan("rpc.sheet", {}, async () => {
    if (!/^[a-f0-9]{10,24}$/.test(id)) throw new Error("bad id");
    const destination = this.#destination(o.origin);
    const origin = destination.returnBytes ? destination.base : "";
    const from = Math.max(0, Math.min(40, +o.from || 0)), key = `deckimg:${id}:sheet${from}:jpg`;
    const browser = await getBrowser(this.env), t0 = Date.now();
    let page;
    try {
      page = await browser.newPage();
      await page.setViewport({ width: 836, height: 1700, deviceScaleFactor: Math.min(3, Math.max(1, +scale || 2)) });
      const foot = String(o.foot || "").slice(0, 160);
      await page.goto(`${destination.base}/d/${id}?render=1&sheet=${from}${foot ? `&foot=${encodeURIComponent(foot)}` : ""}`, { waitUntil: "load", timeout: 45e3 });
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))); });
      const el = await page.$(".deck"), box = await el.boundingBox();
      const buf = await page.screenshot({ type: "jpeg", quality: 86, clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
      if (!origin) await this.env.RL.put(key, buf, { expirationTtl: 90 * 86400 });
      return { ...origin ? { b64: Buffer.from(buf).toString("base64") } : {}, key, w: Math.round(box.width), h: Math.round(box.height), bytes: buf.byteLength, ms: Date.now() - t0 };
    } finally { await page?.close().catch(() => {}); await browser.disconnect(); }

    }, remoteLogContext, "card-render"));
  }
  // A report given as HTML, as one PNG (11-25, the user: "Yes, build it", the project hub's render_report_image; DingTalk
  // Markdown shows a picture only from a public https URL, and the hub keeps and serves the bytes this returns).
  // The page is the caller's own HTML, so it is only drawn, never run: scripts are off, and nothing is fetched but
  // pictures, fonts and style sheets over https (no other request leaves this browser, so a page cannot be used to
  // reach anything). Limits: 200 KB of HTML, 400 to 1200 px wide, at most 3000 px tall (cut there, and said: cut),
  // 20 s to load.
  async html(html, o = {}, remoteLogContext = undefined) {
    return withService("card-render", this.env, () => boundarySpan("rpc.html", {}, async () => {
    html = String(html ?? "");
    if (!html.trim()) throw new Error("no html");
    if (new TextEncoder().encode(html).byteLength > HTML_MAX) throw new Error(`html too large (${HTML_MAX / 1e3} KB at most)`);
    const width = Math.round(Math.min(1200, Math.max(400, +o.width || 800))), scale = Math.min(2, Math.max(1, +o.scale || 2));
    const browser = await getBrowser(this.env), t0 = Date.now();
    let page;
    try {
      page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on("request", (r) => { const u = r.url(); (u.startsWith("data:") || (u.startsWith("https://") && ["image", "font", "stylesheet"].includes(r.resourceType())) ? r.continue() : r.abort()).catch(() => {}); });
      // (a low viewport, so the page's height is its content's: the document is never shorter than the viewport, and with
      // 800 a five-line report came back as an 800-high picture, mostly blank. 11-25, the first live image)
      await page.setViewport({ width, height: 64, deviceScaleFactor: scale });
      await page.setContent(html, { waitUntil: "load", timeout: 20e3 });
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))); });
      const full = Math.ceil(await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0))) || 64;
      const height = Math.min(HTML_TALL, Math.max(40, full));
      const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
      return { png, width: width * scale, height: height * scale, css_width: width, css_height: height, ...full > HTML_TALL ? { cut: true, full_height: full } : {}, bytes: png.byteLength, ms: Date.now() - t0 };
    } finally { await page?.close().catch(() => {}); await browser.disconnect(); }

    }, remoteLogContext, "card-render"));
  }
  async figures(aid, ids, remoteLogContext = undefined) {
    return withService("card-render", this.env, () => boundarySpan("rpc.figures", {}, async () => {
    if (!/^[\w.\/-]{6,40}$/.test(aid)) throw new Error("bad arxiv id");
    const browser = await getBrowser(this.env);
    let page;
    try {
      page = await browser.newPage();
      await page.setViewport({ width: 1000, height: 1200, deviceScaleFactor: 2 });
      await page.goto(`https://arxiv.org/html/${aid}`, { waitUntil: "networkidle2", timeout: 45e3 });
      await page.addStyleTag({ content: ".ltx_figure{width:100%!important;max-width:820px!important;float:none!important;margin:24px auto!important;background:#fff} .ltx_figure figcaption{display:none!important}" });
      await new Promise((r) => setTimeout(r, 800));
      const out = [];
      for (const fid of (ids || []).slice(0, 2)) {
        const el = await page.$(`figure[id="${String(fid).replace(/"/g, "")}"]`);
        if (!el) continue;
        await el.scrollIntoView();
        await new Promise((r) => setTimeout(r, 500));
        const buf = await el.screenshot({ type: "png" });
        out.push({ id: fid, data: Buffer.from(buf).toString("base64") });
      }
      return out;
    } finally { await page?.close().catch(() => {}); browser.disconnect(); }

    }, remoteLogContext, "card-render"));
  }
}

export default observeWorker("card-render", { async fetch() { return new Response("card-render: internal only", { status: 404 }); } });
