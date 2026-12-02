import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/wxkf-outbox.js");
// WeChat Customer Service: one turn's parts inside the conversation's window (48 hours, five messages).
import { wxkfSend, wxkfSendMsg, wxkfMenu, wxkfLeft, wxkfImage, wxkfImageUrl } from "./wxkf.js";
import { cardHead } from "./card-options.js";
import { readPart, deckKey } from "./parts.js";

// a turn as one text message, then its pictures (deck cards, people's photos) as images while the quota allows, one
// place kept for what comes later (an answer to their request). A deck whose cards can't all go keeps its link; and.bot
// links open with a warning inside WeChat, so pictures come first.
// waiting: how many requests wait for them (a menu item); format: { programImage, programUrl, turnText, link } from the entry
export function wxkfOutbox(env, im, waiting, format) {
  const texts = [], pics = [];
  let items = null, early = null, sending = null, sentEarly = false, closing = false;
  // WeChat shows nothing until a message arrives, and a turn can run on for seconds (a model call after "收到，在读了"):
  // the first text goes out by itself when nothing follows within 1.5 s; the rest waits for flush as before (11-01)
  const soon = () => {
    if (sentEarly || early) return;
    early = setTimeout(() => {
      if (closing || !texts.length) { early = null; return; }
      sentEarly = true;
      sending = wxkfSend(env, im.chat, texts.splice(0).join("\n\n")).catch((e) => projectLog.error("wxkf early", 22, e));
    }, 1500);
  };
  return {
    menu: (x) => { items = x; },
    part: async (t) => {
      const p = readPart(t, format.programImage);
      if (p.kind === "deck") { pics.push({ deck: p.deck, key: deckKey(p.deck, p.card) }); if (p.caption.trim()) texts.push(p.caption.trim()); return; }
      if (p.kind === "photo") { const h = await env.RL.get(`photo:tok:${p.token}`); if (h) pics.push({ key: `photo:${h}` }); if (p.caption.trim()) texts.push(p.caption.trim()); return; }
      if (p.kind === "programme") { pics.push({ url: format.programUrl(p.match) }); if (p.caption.trim()) texts.push(p.caption.trim()); return; }
      const o = format.turnText([p.text], "");
      if (o) { texts.push(o); soon(); }
    },
    flush: async () => {
      closing = true;
      if (early) clearTimeout(early);
      if (sending) await sending;
      // everything went out early but the step still has its items: they go under a short line of their own
      if (!texts.length && items?.length) texts.push(/[\u3400-\u9fff]/.test(items[0][1]) ? "点一下：" : "Tap one:");
      if (!texts.length && !pics.length) return;
      const go = pics.splice(0);
      let room = Math.max(0, await wxkfLeft(env, im.chat) - (texts.length ? 1 : 0) - 1);
      // someone's person card in an answer (a people deck: deck.handle "", each card theirs) goes with its own menu right
      // under it (想认识 → a request to meet them, 11-05); when both don't fit, as one link; a picture without a person as before
      const zh0 = /[\u3400-\u9fff]/.test(texts.join("")) || !/[a-z]{3}/i.test(texts.join("")), decks = {};
      for (const p of go) if (p.deck && !(p.deck in decks)) decks[p.deck] = await env.RL.get(`deck:${p.deck}`, "json").catch(() => null);
      const send = [], held = [];
      for (const p of go) {
        const d = p.deck && decks[p.deck], c = d && d.handle === "" ? d.cards?.[+String(p.key).split(":")[2].slice(1)] : null, who = c?.handle ? c : null;
        if (who && room >= 2) { send.push({ ...p, who }); room -= 2; }
        else if (who && room >= 1) { send.push({ ...p, who, link: true }); room -= 1; }
        else if (!who && room >= 1) { send.push(p); room -= 1; }
        else held.push(p);
      }
      const links = [...new Set(held.filter((p) => p.deck).map((p) => `https://aie.and.bot/d/${p.deck}`))];
      const text = [...texts.splice(0), ...links].join("\n\n");
      const n = text && waiting ? await waiting().catch(() => 0) : 0;
      const its = [...items || [], ...n ? [["m|inbox", `待处理（${n}）`]] : []];
      items = null;
      if (its.length && text) {
        const fits = (x) => new TextEncoder().encode(x).length <= 950, paras = text.split(/\n{2,}/);
        if (fits(text)) await wxkfMenu(env, im.chat, text, its);
        else if (paras.length > 1 && fits(paras[paras.length - 1])) { await wxkfSend(env, im.chat, paras.slice(0, -1).join("\n\n")); await wxkfMenu(env, im.chat, paras[paras.length - 1], its); }
        else await wxkfSend(env, im.chat, text);
      } else if (text) await wxkfSend(env, im.chat, text);
      for (const p of send) {
        const id = await (p.url ? wxkfImageUrl(env, p.url) : wxkfImage(env, p.key)).catch((e) => (projectLog.error("wxkf img", 68, p.key || p.url, e), null));
        const w = p.who, name = w ? `${w.name || w.handle}（@${w.handle}）` : "";
        if (w && p.link) { if (id) await format.link(env, im.chat, { title: name, desc: String(w.point || "").replace(/\s+/g, " ").slice(0, 120), url: `https://aie.and.bot/d/${p.deck}` }, id); continue; }
        if (id) await wxkfSendMsg(env, im.chat, "image", { media_id: id });
        if (w) await wxkfMenu(env, im.chat, cardHead(name, w.point, zh0), [[`n|${w.handle}`, zh0 ? "想认识 TA" : "I'd like to meet them"]]);
      }
    }
  };
}
