import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/loop.js");
// iMessage through LoopMessage: one turn's parts as rich-text messages with their pictures.
import { handlesLoad, showText, imHide } from "../handles.js";
import { readPart, deckUrl } from "./parts.js";
import { imUrls, outsideImUrls, stripImMarkup, linkPreview, zhPunct, imSpeaker } from "./text.js";

export const LOOP_SEND = "https://a.loopmessage.com/api/v1/message/send/";

// iMessage (11-03, the user: "纯文字排版，和网页现在效果差异太大了，排版是不是至少像whatsapp那样有一些段落感"): an answer goes
// out as one message, its paragraphs apart by blank lines and its markdown as iMessage's rich text, not a message per
// paragraph; when the first words are alone for 1.5 s they go at once so nobody waits on a slow answer. A programme
// picture goes with the words; the opening's posters with the welcome. Sent without `channel`: Loop drops rich text,
// attachments and the subject when it is set.
// format: { programImage, programUrl, turnText, markup, urlSpace, keep, speaker? } from the entry
// a part's words as the app shows them: whose bot speaks (format.speaker, imSpeaker), then the app's inline marks
const partWords = (o, format) => format.markup(format.speaker ? imSpeaker(o, format.speaker) : o);
export function loopOutbox(env, im, onSent = null, format) {
  const md = [], media = [], ps = [];
  let subject = null, chain = Promise.resolve(), running = false, last = 0;
  const gap = () => { const w = last + 1200 - Date.now(); return w > 0 ? new Promise((r) => setTimeout(r, w)) : null; };
  // textOnly: a paragraph on its way; the pictures and the subject go with the last message
  const out = (textOnly = false) => {
    const text = md.splice(0).join("\n\n"), m = textOnly ? [] : media.splice(0), s = textOnly ? null : subject, carried = textOnly ? [text] : [text, ...ps.splice(0)];
    if (!textOnly) subject = null;
    return text || m.length ? loopRich(env, im, text, m, s, format).then((id) => (onSent?.(id, carried), id)) : null;
  };
  return {
    menu: () => {},
    attach: (urls, subj) => { media.push(...urls); if (subj) subject = subj; },
    part: async (t) => {
      const p = readPart(t, format.programImage);
      // a deck's pictures go as pictures (11-03, the user's iMessage test: someone bound on the web who talks from
      // iMessage is a web- contact, so the finder sent picture parts, and each became its own onepager link)
      if (p.kind === "deck") { media.push(deckUrl(p.deck, p.card)); ps.push(p.text); if (p.caption.trim()) md.push(format.markup(p.caption.trim())); return; }
      if (p.kind === "programme") { media.push(format.programUrl(p.match)); if (p.caption.trim()) md.push(format.markup(p.caption.trim())); return; }
      // a person's photo as a picture too, when the entry gives its address (IM_PHOTO, 11-27); without it the photo is
      // left out, as before
      const photo = p.kind === "photo" && format.photoUrl?.(p.token);
      if (photo) { media.push(photo); ps.push(p.text); if (p.caption.trim()) md.push(format.markup(p.caption.trim())); return; }
      const o = format.turnText([p.text], "");
      if (!o) return;
      md.push(partWords(o, format));
      // each paragraph goes out once it is written (11-04, the user: "先成段落的就可以先下发，减少等待"): what has come
      // within a moment goes together as one message, and the next waits for it to land, since messages sent within a
      // second can arrive out of order; pictures wait for flush, with what is left
      // The 1.2 s gap is kept before the NEXT message, never after the last one (11-30, the user on a timing report: one
      // paragraph accepted at 0.73 s, then the sender slept 1.2 s + 0.7 s with nothing left to send and held the
      // person's queue for their next message)
      if (!running) {
        running = true;
        chain = chain.then(async () => {
          await new Promise((r) => setTimeout(r, 700));
          while (md.length && !media.length) {
            await gap();
            await out(true)?.catch((e) => projectLog.error("imessage part", 48, e));
            last = Date.now();
          }
          running = false;
        });
      }
    },
    flush: async () => {
      await chain;
      if (md.length || media.length) await gap();
      await out()?.catch((e) => projectLog.error("imessage answer", 57, e));
    }
  };
}

// WhatsApp through LoopMessage (WA_OUTBOX, 11-27; kind 3, test accounts first). Before it, a WhatsApp turn went out a
// message per part, its markdown as written (**bold** with the stars), a link swallowing the Chinese right after it,
// and nothing tried again. Now: what is written within a moment goes as one message, in WhatsApp's own marks (*bold*,
// _italic_), through loopRich (the link spacing, the tries); each picture goes as its own message with its line, in
// its place among the words, as WhatsApp showed them before. Sent without `channel`, so Loop keeps the conversation's.
// format: as loopOutbox's
export function whatsappOutbox(env, im, onSent = null, format) {
  const md = [];
  let queue = Promise.resolve(), timer = null, lastPic = null;
  const send = (text, media, carried) => loopRich(env, im, text, media, null, format).then((id) => (onSent?.(id, carried), id));
  // words after pictures wait for the last picture before them to land (format.landed: the thread's delivery receipt or
  // Loop's status, capped; 11-30, the WhatsApp walk: "还有 2 位也相关" arrived before the card pictures, since a picture
  // lands slower than words sent right after it). Pictures go back to back, words after words as before
  const afterPics = async () => { const id = lastPic; lastPic = null; if (id && format.landed) await format.landed(id).catch(() => {}); };
  const words = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    const text = md.splice(0).join("\n\n");
    if (!text) return;
    queue = queue.then(async () => { await afterPics(); return send(text, [], [text]); }).catch((e) => projectLog.error("whatsapp part", 76, e));
  };
  const picture = (url, caption, part) => {
    words();
    const line = caption.trim() ? format.markup(caption.trim()) : "";
    queue = queue.then(async () => { const id = await send(line, [url], [part]); if (id) lastPic = id; }).catch((e) => projectLog.error("whatsapp picture", 81, e));
  };
  return {
    menu: () => {},
    part: async (t) => {
      const p = readPart(t, format.programImage);
      if (p.kind === "deck") return picture(deckUrl(p.deck, p.card), p.caption, p.text);
      if (p.kind === "programme") return picture(format.programUrl(p.match), p.caption, p.text);
      const photo = p.kind === "photo" && format.photoUrl?.(p.token);
      if (photo) return picture(photo, p.caption, p.text);
      const o = format.turnText([p.text], "");
      if (!o) return;
      md.push(partWords(o, format));
      // what comes within 0.7 s goes together; then it goes, so nobody waits on the rest of a slow answer
      if (!timer) timer = setTimeout(words, 700);
    },
    flush: async () => {
      words();
      await queue;
    }
  };
}

export async function loopRich(env, im, text, media = [], subject = null, format) {
  if (!env.LOOP_API_KEY) throw new Error("loop unavailable");
  await handlesLoad(env);
  // an ASCII "~" would strike through what lies between two of them ("1~2 天 … 3~4 人"): the same-looking ∼ instead
  // Chinese punctuation full-width where the words are Chinese (zhPunct, 11-30)
  text = outsideImUrls(imHide(showText(format.urlSpace(zhPunct(String(text || ""))))), part => part.replace(/~/g, "∼")).slice(0, 9e3);
  const urls = imUrls(text);
  // A link with Loop's markup characters is sent on the plain channel, but its bytes stay intact.
  const plainOnly = urls.some(u => /[_*~]/.test(u));
  const body = { contact: im.chat, ...text ? { text: plainOnly ? outsideImUrls(text, stripImMarkup) : text } : {}, ...media.length ? { attachments: media.slice(0, 10) } : {}, ...subject && !plainOnly ? { subject: String(subject).slice(0, 100) } : {}, ...plainOnly ? { channel: im.channel || "imessage" } : {}, ...env.LOOP_SENDER ? { sender: env.LOOP_SENDER } : {} };
  // a link's card only where it ends the message (linkPreview): elsewhere iMessage cut the sentence around it
  if (urls.length && !linkPreview(text)) body.preview = false;
  for (let i = 0; i < 3; i++) {
    const r = await fetch(LOOP_SEND, { method: "POST", headers: { Authorization: env.LOOP_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    // its message id, so a reply on it can be told apart (aboutMark)
    if (r?.ok) {
      const id = (await r.json().catch(() => null))?.message_id || null;
      if (id) await format.keep(env, id, body);
      return id;
    }
    if (r && r.status !== 429 && r.status < 500) throw new Error(`loop send ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
    // no wait after the last try (11-30: three 503s, the last answered at 4.6 s, the error only at 9.1 s)
    if (i < 2) await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
  }
  throw new Error("loop send failed");
}
