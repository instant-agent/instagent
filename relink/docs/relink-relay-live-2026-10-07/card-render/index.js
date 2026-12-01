// card-render: headless-browser jobs for relink-relay (service binding RENDER, entrypoint Render).
//   cards(deckId)          -> each card of onepager.and.bot/d/<id> as a 1200x2598 JPEG in KV deckimg:<id>:c<i>:jpg
//   figures(arxivId, ids)  -> the paper's own figures (caption hidden) as PNG base64, for the card model to look at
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

// reuse an idle browser session (fonts stay in its cache); open one only when none is free, kept alive 10 minutes
async function getBrowser(env) {
  const sessions = await puppeteer.sessions(env.BROWSER).catch(() => []);
  for (const s of sessions.filter((x) => !x.connectionId)) {
    try { return await puppeteer.connect(env.BROWSER, s.sessionId); } catch {}
  }
  return puppeteer.launch(env.BROWSER, { keep_alive: 600000, protocolTimeout: 120000 });
}

export class Render extends WorkerEntrypoint {
  async ping() {
    const t0 = Date.now(), steps = [];
    const browser = await puppeteer.launch(this.env.BROWSER, { protocolTimeout: 60000 });
    steps.push(["launch", Date.now() - t0]);
    try {
      const page = await browser.newPage(); steps.push(["page", Date.now() - t0]);
      await page.goto("https://example.com", { waitUntil: "load", timeout: 30e3 }); steps.push(["goto", Date.now() - t0]);
      const title = await page.title(); return { title, steps };
    } finally { await browser.close(); }
  }
  async status() {
    return { limits: await puppeteer.limits(this.env.BROWSER).catch((e) => String(e)), sessions: await puppeteer.sessions(this.env.BROWSER).catch((e) => String(e)) };
  }
  async cards(id) {
    if (!/^[a-f0-9]{10,24}$/.test(id)) throw new Error("bad id");
    const d = await this.env.RL.get(`deck:${id}`, "json");
    const n = d?.cards?.length || 0;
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
        await page.goto(`https://onepager.and.bot/d/${id}?render=1&card=${i}`, { waitUntil: "load", timeout: 45e3 });
        t.push(Date.now());
        await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))); });
        t.push(Date.now());
        await page.evaluate(CARD_CSS);
        const el = await page.$(".card");
        const box = await el.boundingBox();
        const buf = await page.screenshot({ type: "jpeg", quality: 90, clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
        t.push(Date.now());
        const overflow = await el.evaluate((c) => c.scrollHeight > c.clientHeight + 2);
        await this.env.RL.put(`deckimg:${id}:c${i}:jpg`, buf, { expirationTtl: 90 * 86400 });
        t.push(Date.now());
        return { url: `https://onepager.and.bot/d/${id}/c${i}.jpg`, h: Math.round(box.height), bytes: buf.byteLength, overflow, ms: { load: t[1] - t[0], fonts_imgs: t[2] - t[1], shot: t[3] - t[2], store: t[4] - t[3] } };
      } finally { await page.close().catch(() => {}); }
    };
    try {
      const out = new Array(n);
      const q = [...Array(n).keys()];
      await Promise.all(Array.from({ length: Math.min(8, n) }, async () => { while (q.length) { const i = q.shift(); out[i] = await shoot(i); } }));
      out.connect_ms = connectMs;
      return out;
    } finally { browser.disconnect(); }
  }
  async figures(aid, ids) {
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
  }
}

export default { async fetch() { return new Response("card-render: internal only", { status: 404 }); } };
