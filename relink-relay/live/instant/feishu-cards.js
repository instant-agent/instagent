import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/feishu-cards.js");
// Card rendering and ordered CardKit updates for Feishu conversations.
import { CARD_OPT, cardOptLabel, deckKeys } from "./card-options.js";
import { handlesLoad, showDeep, imHide } from "../handles.js";
import { feishuApi, feishuMsg, feishuText, feishuImage, feishuImageUrl, feishuMedia, feishuAppOf, withFeishuApp } from "./feishu.js";
import { readPart, deckKey } from "./parts.js";

export function feishuCardOpts(c, imgKeys, zh) {
  return { config: { wide_screen_mode: true }, elements: [
    ...imgKeys.map((k) => ({ tag: "img", img_key: k, alt: { tag: "plain_text", content: "" }, mode: "fit_horizontal", preview: true })),
    { tag: "div", text: { tag: "plain_text", content: String(c.head || "").slice(0, 3e3) } },
    { tag: "action", actions: CARD_OPT.map(([, act], i) => ({ tag: "button", type: i ? "default" : "primary", text: { tag: "plain_text", content: cardOptLabel(act, zh) }, value: { k: "card", m: c.id, a: act } })) }] };
}
// a pair: its picture in the card with the options; a table: each one's picture as before, then the table's card with
// its options once, after them. Without the card (Feishu refused it), the pictures and the lines as before.
export async function feishuCards(env, im, media, c, zh, onSent = null) {
  return withFeishuApp(feishuAppOf(im), () => feishuCardsIn(env, im, media, c, zh, onSent));
}
async function feishuCardsIn(env, im, media, c, zh, onSent) {
  const ks = deckKeys(media);
  if (c.table) {
    const n = ks.length ? await feishuMedia(env, im, media, onSent) : 0;
    const r = await feishuMsg(env, im, "interactive", feishuCardOpts(c, [], zh)).catch((e) => (projectLog.error("feishu card opts", 20, e), null));
    if (r) { await onSent?.(r, [c.head]); return n || "card"; }
    if (n) await feishuText(env, im, c.head);
    return n;
  }
  const keys = [];
  for (const k of ks) { const key = await feishuImage(env, k.key).catch((e) => (projectLog.error("feishu card img", 26, e), null)); if (key) keys.push(key); }
  const r = await feishuMsg(env, im, "interactive", feishuCardOpts(c, keys, zh)).catch((e) => (projectLog.error("feishu card opts", 27, e), null));
  if (r) { await onSent?.(r, [...media || [], c.head]); return keys.length || "card"; }
  const n = ks.length ? await feishuMedia(env, im, media, onSent) : 0;
  if (n) await feishuText(env, im, c.head);
  return n;
}

const mdEsc = (t) => String(t || "").replace(/[&<>*_`~\[\]\\]/g, (c) => c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : `&#${c.charCodeAt(0)};`).replace(/\n+/g, " ");
function cardLink(url) {
  if (typeof url !== "string" || /[\u0000-\u001f\u007f]/.test(url)) return "";
  let target;
  try { target = new URL(url); } catch { return ""; }
  return (target.protocol === "http:" || target.protocol === "https:") && !target.username && !target.password ? target.href : "";
}
function markdownLink({ title, url }) {
  const target = cardLink(url);
  if (!target) return "";
  const href = target.replace(/[()\\]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `[${mdEsc(title).slice(0, 60)}](${href})`;
}
// one turn's parts on Feishu: a deck's pictures (c0, c1, ... pushed back to back) become one card -- its caption, the
// pictures (tap to enlarge) and a button to the full page; a person's photo goes as an image; the rest as text.
// A picture that can't be uploaded leaves the deck as its link, as on channels without pictures.
// onSent(result, parts): each message sent, with the parts it carried (its id is result.message_id)
export function feishuOutbox(env, im, onSent, format) {
  let deck = null, caption = "", keys = [], dparts = [];
  const sent = (r, ps) => (onSent ? onSent(r, ps) : null, r);
  const flush = async () => {
    if (!deck) return;
    const id = deck, cap = caption.trim(), ks = keys, url = `https://aie.and.bot/d/${id}`, ps = dparts;
    deck = null; caption = ""; keys = []; dparts = [];
    if (!ks.length) return format.sendText(env, im, `${cap ? cap + " " : ""}${url}`);
    const zh = /[\u3400-\u9fff]/.test(cap) || !cap;
    sent(await feishuMsg(env, im, "interactive", { config: { wide_screen_mode: true, enable_forward: true }, elements: [
      ...cap ? [{ tag: "markdown", content: cap }] : [],
      ...ks.map((k) => ({ tag: "img", img_key: k, mode: "fit_horizontal", preview: true, alt: { tag: "plain_text", content: "" } })),
      { tag: "action", actions: [{ tag: "button", type: "default", text: { tag: "plain_text", content: zh ? "\u6253\u5F00\u5B8C\u6574\u9875\u9762" : "Open the full page" }, url }] }
    ] }), ps);
  };
  const part = async (value) => {
    const p = readPart(value, format.programImage), t = p.text;
    if (p.kind === "deck") {
      if (deck && deck !== p.deck) await flush();
      deck = p.deck; dparts.push(t);
      if (p.caption) caption += (caption ? "\n" : "") + p.caption;
      const k = await feishuImage(env, deckKey(p.deck, p.card)).catch((e) => projectLog.error("feishu img", 61, e));
      if (k) keys.push(k);
      return;
    }
    await flush();
    if (p.kind === "photo") {
      const h = await env.RL.get(`photo:tok:${p.token}`);
      const k = h && await feishuImage(env, `photo:${h}`).catch((e) => projectLog.error("feishu photo", 69, e));
      if (k) sent(await feishuMsg(env, im, "image", { image_key: k }), [t]);
      if (p.caption) sent(await format.sendText(env, im, p.caption), [p.caption]);
      return;
    }
    if (p.kind === "programme") {
      const k = await feishuImageUrl(env, format.programUrl(p.match), format.userAgent).catch((e) => projectLog.error("feishu program img", 76, e));
      if (k) await feishuMsg(env, im, "image", { image_key: k });
      if (p.caption) await format.sendText(env, im, p.caption);
      return;
    }
    const out = format.turnText([t], "");
    if (out) sent(await format.sendText(env, im, out), [out]);
  };
  // a link-in-bio page as a card: its picture beside its name and line, its first links, a button to the page
  const bio = async (url, said, idx) => {
    await flush();
    const h = idx?.map?.[format.linkKey(url)], g = h && idx.who[h];
    const b = await format.bioRead(url, env);
    const zh = /[\u3400-\u9fff]/.test(said) || !/[a-z]{3}/i.test(format.stripLinks(said, idx));
    const scraped = b.name && b.name !== b.host && !b.name.startsWith(b.host + "/");
    const own = g && await env.RL.get(`photo:${h}`) !== null && await feishuImage(env, `photo:${h}`).catch((e) => projectLog.error("feishu guest photo", 91, e));
    const img = own || b.image && await feishuImageUrl(env, b.image, format.userAgent).catch((e) => projectLog.error("feishu bio img", 92, e));
    const name = g ? `${g.name}${g.aff ? " \u00B7 " + g.aff : ""}` : b.name;
    const line = g ? (scraped && b.line ? b.line : "") : b.line;
    const head = `**${mdEsc(name)}**${line ? "\n" + mdEsc(line) : ""}`;
    const links = b.links.map(markdownLink).filter(Boolean).join("\n");
    const page = cardLink(b.url);
    await feishuMsg(env, im, "interactive", { config: { wide_screen_mode: true, enable_forward: true }, elements: [
      img ? { tag: "column_set", flex_mode: "none", columns: [
        { tag: "column", width: "weighted", weight: 1, vertical_align: "top", elements: [{ tag: "img", img_key: img, mode: "fit_horizontal", preview: true, alt: { tag: "plain_text", content: "" } }] },
        { tag: "column", width: "weighted", weight: 3, vertical_align: "top", elements: [{ tag: "markdown", content: head }] }
      ] } : { tag: "markdown", content: head },
      ...links ? [{ tag: "markdown", content: links }] : [],
      ...page ? [{ tag: "action", actions: [{ tag: "button", type: "primary", text: { tag: "plain_text", content: zh ? "\u6253\u5F00\u9875\u9762" : "Open the page" }, url: page }] }] : [],
      { tag: "note", elements: [{ tag: "plain_text", content: g ? (zh ? `${b.host} \u00B7 @${h} \u5728\u8FD9\u4E2A\u7F51\u7EDC\u91CC\uFF0C\u53D1 @${h} \u548C TA \u7684 bot \u804A` : `${b.host} \u00B7 @${h} is in this network: send @${h} to talk with their bot`) : b.host }] }
    ] });
  };
  return { part, flush, bio };
}

// One turn as one Feishu card (CardKit, card JSON 2.0, streaming mode; needs cardkit:card:write and Feishu 7.20+).
// It is sent at once with a grey line saying what the bot is doing (the same lines as the web page's waiting bubble);
// text parts type out into it; a deck's first picture comes full width, the rest as a grid (tap to page through), each
// added as soon as it is uploaded, then the button to the full page; a person's photo as a picture. When done the grey
// line goes and streaming ends. If an update fails, the rest of the turn goes out as before (feishuOutbox).
export async function feishuStream(env, im, zh, box, format) {
  await handlesLoad(env);
  const ck = (p, method, body) => feishuApi(env, `/cardkit/v1/cards${p}`, { method, headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(imHide(showDeep(body))) }, feishuAppOf(im));
  const grey = (t) => `<font color='grey'>${String(t || "").replace(/[<>]/g, "")}</font>`;
  const { card_id: id } = await ck("", "POST", { type: "card_json", data: JSON.stringify({ schema: "2.0", config: { streaming_mode: true, streaming_config: { print_frequency_ms: { default: 30 }, print_step: { default: 2 }, print_strategy: "fast" } }, body: { elements: [{ tag: "markdown", element_id: "st", text_size: "notation", content: grey(zh ? "\u6B63\u5728\u5904\u7406\u2026" : "Working on it\u2026") }] } }) });
  if (!id) throw new Error("no card_id");
  const msgId = (await feishuMsg(env, im, "interactive", { type: "card", data: { card_id: id } }))?.message_id || null;
  let q = Promise.resolve(), seq = 0, k = 0, broken = false, any = false, first = "";
  let tid = null, buf = "", deck = null;
  // one update at a time, in order (each carries the next sequence number); true when it went through. Closing the
  // card still runs after a refused update (11-26), else the card stays "working" for good.
  const run = (f, cleanup = false) => (q = q.then(async () => {
    if (broken && !cleanup) return false;
    try { await f(++seq); return true; }
    catch (e) { broken = true; projectLog.error("feishu card op", 128, e); return false; }
  }));
  const add = (el) => run((sq) => ck(`/${id}/elements`, "POST", { type: "insert_before", target_element_id: "st", elements: JSON.stringify([el]), sequence: sq })).then((added) => { any ||= added; });
  const img = (key, eid) => ({ tag: "img", element_id: eid, img_key: key, scale_type: "fit_horizontal", preview: true, alt: { tag: "plain_text", content: "" } });
  const grid = (ks, eid) => ks.length === 1 ? img(ks[0], eid) : { tag: "img_combination", element_id: eid, combination_mode: ks.length === 2 ? "double" : ks.length === 3 ? "triple" : ks.length <= 6 ? "bisect" : "trisect", corner_radius: "6px", img_list: ks.slice(0, 9).map((x) => ({ img_key: x })) };
  const text = async (t) => {
    t = String(t || "").replace(/</g, "&lt;").replace(/>/g, "&gt;").trim();
    if (!t) return;
    first ||= t;
    if (!tid) {
      // a new text block starts with its first letter, so the rest types out
      tid = `t${++k}`, buf = t;
      await add({ tag: "markdown", element_id: tid, content: [...t][0] });
    } else buf += "\n\n" + t;
    const e = tid, b = buf;
    await run((sq) => ck(`/${id}/elements/${e}/content`, "PUT", { content: b, sequence: sq }));
  };
  const flush = async () => {
    if (!deck) return;
    const d = deck, url = `https://aie.and.bot/d/${d.id}`;
    deck = null;
    // no picture went up: the deck as its link, under its caption (already in the card) or alone
    if (!d.n) { if (d.tid) { tid = d.tid; buf = d.buf; } return text(url); }
    await add({ tag: "button", element_id: `b${++k}`, type: "default", size: "small", text: { tag: "plain_text", content: zh ? "\u6253\u5F00\u5B8C\u6574\u9875\u9762" : "Open the full page" }, behaviors: [{ type: "open_url", default_url: url }] });
  };
  const part1 = async (value) => {
    if (broken) return box.part(value);
    const p = readPart(value, format.programImage), t = p.text;
    if (p.kind === "deck") {
      if (deck && deck.id !== p.deck) await flush();
      if (!deck) { deck = { id: p.deck, cap: p.caption || "", n: 0, rest: [], gid: null, tid: null, buf: "" }; tid = null; if (p.caption) { await text(p.caption); deck.tid = tid; deck.buf = buf; tid = null; } }
      else if (p.caption) deck.cap += " " + p.caption;
      const key = await feishuImage(env, deckKey(p.deck, p.card)).catch((e) => projectLog.error("feishu img", 161, e));
      if (!key) return;
      const d = deck;
      if (!d.n++) return add(img(key, `i${++k}`));
      d.rest.push(key);
      if (!d.gid) { d.gid = `g${++k}`; return add(grid(d.rest, d.gid)); }
      const el = grid(d.rest, d.gid);
      return run((sq) => ck(`/${id}/elements/${d.gid}`, "PUT", { element: JSON.stringify(el), sequence: sq }));
    }
    await flush();
    if (p.kind === "photo") {
      const h = await env.RL.get(`photo:tok:${p.token}`);
      const key = h && await feishuImage(env, `photo:${h}`).catch((e) => projectLog.error("feishu photo", 174, e));
      if (key) { tid = null; await add({ tag: "img", element_id: `p${++k}`, img_key: key, scale_type: "crop_top", size: "large", preview: true, alt: { tag: "plain_text", content: "" } }); }
      if (p.caption) { tid = null; await text(p.caption); }
      return;
    }
    if (p.kind === "programme") {
      const key = await feishuImageUrl(env, format.programUrl(p.match), format.userAgent).catch((e) => projectLog.error("feishu program img", 181, e));
      if (key) { tid = null; await add({ tag: "img", element_id: `p${++k}`, img_key: key, scale_type: "fit_horizontal", preview: true, alt: { tag: "plain_text", content: "" } }); }
      if (p.caption) { tid = null; await text(p.caption); }
      return;
    }
    return text(format.turnText([t], ""));
  };
  const status = (t) => { if (!broken && t) run((sq) => ck(`/${id}/elements/st/content`, "PUT", { content: grey(t), sequence: sq })); };
  // parts can come at the same time (several bots answering at once): they go into the card one after another
  let pq = Promise.resolve();
  const after = (f) => (pq = pq.then(f).catch((e) => projectLog.error("feishu card part", 191, e)));
  // the part during which the card broke (an update refused: rate limit, a sequence clash, the network) goes out as a
  // message of its own: it was neither on the card nor sent, and the turn counted it as said (11-18). Its first
  // letter may stay on the card.
  const part = (t) => after(async () => { const was = broken; await part1(t); if (broken && !was) await box.part(t); });
  // once only: the turn closes it when done, and again in its finally when the turn failed (11-26)
  let closing;
  const close = () => closing ||= (async () => {
    await pq;
    await flush();
    await q;
    const sum = first.replace(/<[^>]*>|[*_`#>\[\]]|\(https?:[^)]*\)/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
    const removed = any && await run((sq) => ck(`/${id}/elements/st`, "DELETE", { sequence: sq }), true);
    if (!removed) await run((sq) => ck(`/${id}/elements/st/content`, "PUT", { content: grey("\u2026"), sequence: sq }), true);
    await run((sq) => ck(`/${id}/settings`, "PATCH", { settings: JSON.stringify({ config: { streaming_mode: false, ...sum ? { summary: { content: sum } } : {} } }), sequence: sq }), true);
    if (broken) await box.flush();
  })();
  return { part, flush: () => after(flush), status, close, text, id: () => broken ? null : msgId };
}
