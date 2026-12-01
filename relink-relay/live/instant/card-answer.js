import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/card-answer.js");
import { cardOptLabel } from "./card-options.js";

// ---------- a suggestion card's page answered from the page itself (11-05): the WeChat 图文链接 a card becomes when its
// picture and menu don't both fit carries ?a=<token>, sealed for the one person it went to (AES-GCM, so authenticated and
// unreadable: their contact, the card's id, the deck, the language, an expiry; never the contact in the clear). With a
// token that opens for this deck, the page shows 想认识 / 稍后 / 不了; a tap posts to /d/<deck>/answer, which runs the
// same card answer a chat tap does (cardTap on that person's thread). Without one, the page is as before. ----------
export const CARD_PAGE_TTL = 7 * 864e5;
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function cardPageKey(env) {
  const secret = env.OPS_KEY || env.WEBHOOK_SECRET;
  if (!secret) return null;
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cardpage|${secret}`));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
// { contact, match, deck, zh } -> the token for that person's link (null without a key: the link goes without buttons)
export async function cardPageSeal(env, o, now = Date.now()) {
  const k = await cardPageKey(env);
  if (!k || !o?.contact || !o.match || !o.deck) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify([o.contact, o.match, o.deck, o.zh ? 1 : 0, Math.floor((now + CARD_PAGE_TTL) / 1e3)]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, body));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64u(out);
}
// the token back, only for this deck and before it expires; anything else (forged, edited, another deck, old) is null
export async function cardPageOpen(env, tok, deck, now = Date.now()) {
  try {
    const k = await cardPageKey(env), t = String(tok || "");
    if (!k || t.length < 40 || t.length > 600) return null;
    const u = unb64u(t);
    const body = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, k, u.slice(12));
    const [contact, match, d, zh, exp] = JSON.parse(new TextDecoder().decode(body));
    if (d !== deck || !(exp * 1e3 > now) || !contact || !match) return null;
    return { contact, match, deck: d, zh: !!zh };
  } catch { return null; }
}

// POST /d/<deck>/answer { a, act }: a tap on a card's page. Only a token sealed for this deck opens it; the card is
// answered on its viewer's own thread as their chat tap would be (cardTap), and what that says comes back to the page.
// A deck this relay doesn't have is 404 (aie.and.bot then asks the test environment, whose card it is).
export async function deckAnswer(req, env, deck, { json, hourly, doStub }) {
  if (!await env.RL.get(`deck:${deck}`)) return new Response("not found", { status: 404 });
  const b = await req.json().catch(() => ({}));
  const act = ["yes", "no", "later"].includes(b?.act) ? b.act : null;
  const t = act ? await cardPageOpen(env, b.a, deck) : null;
  if (!t) return json({ ok: false, done: true, text: act ? "这个链接已经失效了，回聊天里点卡片下面的选项。\nThis link has expired; answer from the chat instead." : "" }, act ? 403 : 400);
  if (!await hourly(env, `cardpage:${t.contact}`, 60)) return json({ ok: false, text: t.zh ? "点得太快了，稍后再试。" : "Too many taps; try again shortly." }, 429);
  const text = await doStub(env.CONTACT, t.contact + "|enam").cardTapOut(t.contact, { match: t.match, act }, cardOptLabel(act, t.zh)).catch((e) => (projectLog.error("card page tap", 52, e), null));
  if (text == null) return json({ ok: false, text: t.zh ? "没有发出去，再点一次试试。" : "That didn't go through. Try again." }, 502);
  return json({ ok: true, text });
}
