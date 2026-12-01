// The words of a turn as a chat app shows them: paragraphs, picture markers as links or captions, and the inline marks
// LoopMessage renders. Format only, never the words. (Moved from index.js, 11-27; the entry passes its programme pattern
// and addresses to textOfTurn.)

// LoopMessage renders inline markup in the text on iMessage (*bold*, _italic_, __underline__) and WhatsApp (*bold*,
// _italic_, ~strike~): a connected bot's markdown keeps its structure in the chat. Format only, never the words.
// A URL can contain literal markdown punctuation. Hold it outside formatting, then restore it unchanged.
const urlPattern = () => /https?:\/\/[^\s\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]+/g;
function replaceImUrls(text, replace) {
  return String(text || '').replace(urlPattern(), (url, offset, source) => {
    const opener = /(?<![\w*_`])(\*{1,3}|_{1,3}|`)$/.exec(source.slice(Math.max(0, offset - 4), offset))?.[1];
    if (!opener) return replace(url);
    const before = source.slice(0, offset - opener.length);
    if ((before.match(/\\+$/)?.[0].length || 0) % 2) return replace(url);
    const trailing = url.match(/[.,!?;:)\]}]+$/)?.[0] || '';
    const end = url.length - trailing.length;
    const close = end - opener.length;
    if (url.slice(close, end) !== opener) return replace(url);
    return replace(url.slice(0, close)) + url.slice(close);
  });
}

export function imUrls(text) {
  const urls = [];
  replaceImUrls(text, url => { urls.push(url); return url; });
  return urls;
}
export function outsideImUrls(text, format) {
  const urls = [];
  const masked = replaceImUrls(text, url => `\u0004${urls.push(url) - 1}\u0005`);
  return format(masked).replace(/\u0004(\d+)\u0005/g, (part, i) => urls[i] ?? part);
}

export function stripImMarkup(text) {
  // Consume inline code before emphasis so characters within it stay literal.
  return text.replace(/`([^`\n]+)`|(?<!\\)(\*{1,3})([^*\n]+)\2|(^|[^_\w\\])(_{1,3})([^_\n]+)\5(?![_\w])|\[\/?small\]/g,
    (_, code, _stars, bold, before, _underscores, italic) => code ?? bold ?? (italic === undefined ? '' : before + italic));
}

export function imMarkup(t) {
  return outsideImUrls(t, markup);
}
function markup(t) {
  // what is already final (code spans, converted headings and bold) is held aside, so the italic step cannot touch it
  const keep = [], hold = (x) => `\u0002${keep.push(x) - 1}\u0003`;
  let x = String(t || "").replace(/`[^`\n]+`/g, (m) => hold(m));
  x = x.replace(/^#{1,6}[ \t]*(.+?)[ \t]*#*[ \t]*$/gm, (_, h) => hold(`*${h.replace(/\*\*|__/g, "").trim()}*`));
  x = x.replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, (_, b) => hold(`*${b}*`));
  x = x.replace(/(^|[^_\w])__(?!\s)([^_\n]+?)(?<!\s)__(?![_\w])/g, (_, a, b) => a + hold(`*${b}*`));
  x = x.replace(/(^|[^*\w])\*(?![\s*])([^*\n]+?)(?<!\s)\*(?![*\w])/g, "$1_$2_");
  x = x.replace(/^>[ \t]?/gm, "\u258E ");
  return x.replace(/\u0002(\d+)\u0003/g, (_, k) => keep[+k]);
}
// iMessage shows a link's preview card as a bubble of its own and cuts the message around it (11-30, the iPhone test:
// "…可以留意" / the card / "官网。"; "…Parkside 1," / the card / the next paragraph). A card goes only when it can end the
// message: one link, the last thing in it, alone on its line or after a label ending in a colon. Otherwise the link
// stays inside the words, as text. Format only.
export function linkPreview(text) {
  const t = String(text || "").trimEnd(), urls = imUrls(t);
  if (!urls.length) return true;
  if (urls.length > 1 || !t.endsWith(urls[0])) return false;
  const line = t.slice(0, t.length - urls[0].length).split("\n").pop();
  return !line.trim() || /[:：][ \t]*$/.test(line);
}
// Chinese written with half-width punctuation ("事?", "1, 周三", 11-30 iPhone test): in a Chinese paragraph a , ? ! : ;
// next to a Chinese character becomes full-width, and a . right after one becomes 。. Links, code spans and English
// sentences (no Chinese character next to the mark) stay as written; a Chinese sentence ending on an English word ends on 。. Format only, never the words.
const HAN = "\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF";
const FULL = { ",": "，", "?": "？", "!": "！", ":": "：", ";": "；", ".": "。" };
const afterHan = new RegExp(`([${HAN}])[ \\t]*([,?!:;])[ \\t]*`, "g");
const stopAfterHan = new RegExp(`([${HAN}])\\.(?=[ \\t]*(?:$|\\n|[${HAN}]))[ \\t]*`, "g");
const beforeHan = new RegExp(`([A-Za-z0-9)\\]])[ \\t]*([,?!:;])[ \\t]*(?=[${HAN}])`, "g");
// (a sentence of a Chinese paragraph that ends on an English word: "也在做 agent." — not "e.g.")
const stopEnd = /(?<!\.[A-Za-z])([A-Za-z0-9)])\.(?=[ \t]*(?:\n|$))/g;
const chinese = (p) => { const han = (p.match(new RegExp(`[${HAN}]`, "g")) || []).length, latin = (p.match(/[A-Za-z]/g) || []).length; return han > 0 && han * 4 >= latin; };
export function zhPunct(text) {
  return outsideImUrls(String(text || ""), (t) => t.split(/(\n{2,})/).map((p) => {
    if (!chinese(p)) return p;
    const keep = [], hold = (x) => `\u0002${keep.push(x) - 1}\u0003`;
    const x = p.replace(/`[^`\n]+`/g, hold)
      .replace(afterHan, (_, c, m) => c + FULL[m])
      .replace(stopAfterHan, (_, c) => c + FULL["."])
      .replace(beforeHan, (_, c, m) => c + FULL[m])
      .replace(stopEnd, (_, c) => c + FULL["."]);
    return x.replace(/\u0002(\d+)\u0003/g, (_, k) => keep[+k]);
  }).join(""));
}
// Whose words a part is: the entry writes a bot's answer under a line of its @handle alone (whoLine), which the web page
// reads to show who answered. In a chat app that bare "@neurips-agenda" / "@qiushisun" meant nothing to the reader
// (11-30, the iPhone test): there it becomes words, "议程助手：", "Qiushi Sun 的 bot（@qiushisun）：". label(handle, zh)
// gives the line, or nothing to leave it as it is; zh is read from the words under it. Format only.
export function imSpeaker(text, label) {
  return String(text || "").replace(/(^|\n\n)@([\w-]+)\n(?=[^\n])([\s\S]*?)(?=\n\n|$)/g, (m, at, h, body) => {
    const l = label(h, new RegExp(`[${HAN}]`).test(body));
    return l ? `${at}${l}\n${body}` : m;
  });
}
// the line for one speaker: an event's preset agent by what it holds, a member's bot by its owner's name and handle
// who: { handle, name?, preset?: { name, mode } }
export function speakerLine(who, zh) {
  const h = who.handle, p = who.preset;
  if (p) return zh ? `${{ agenda: "议程助手", papers: "论文助手" }[p.mode] || p.name}：` : `${p.name}:`;
  const n = who.name && who.name.toLowerCase() !== String(h).toLowerCase() ? who.name : "";
  return zh ? `${n || `@${h}`} 的 bot${n ? `（@${h}）` : ""}：` : `${n ? `${n}'s bot (@${h})` : `@${h}'s bot`}:`;
}
// iMessage and WhatsApp take Chinese text right after a URL as part of the link ("https://relink.and.bot/\u8FD8\u662F"):
// a space goes between a URL and Chinese text or full-width punctuation that follows it. Format only.
export function urlSpace(t) {
  return String(t || "").replace(/(https?:\/\/[^\s\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]+)(?=[\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF])/g, "$1 ");
}
// An IM turn (imTurn) sends, after the parts that went out as they finished, what the reply has that they did not carry.
// It took the reply's paragraphs after the first n, n being the number of parts (round 6, 11-03): a part of several
// paragraphs (connTurn sends its lines as one) had all but its first sent again (Feishu: "已送达给 Siwei Gu", "好，记下了"
// and "接通之后……" twice), and parts that were not in the reply (the welcome said before an answer) used up its
// paragraphs (WhatsApp: "hi, which build is answering me right now?" got the welcome and never the answer). Compared by
// content now: a paragraph goes out unless a part already carried it.
export const imParas = (t) => String(t || "").replace(/^[ \t]+/gm, "").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
export function imLeft(paras, said) {
  const nz = (x) => String(x).replace(/^@[\w-]+\n/, "").replace(/\s+/g, "");
  const out = said.map(nz);
  return paras.filter((p) => { const k = nz(p); return k && !out.some((s) => s === k || k.length >= 8 && s.includes(k)); });
}
// a turn's parts, then what the reply has beyond them, as one text: a deck or photo marker becomes its caption and the
// deck's page (once a deck), a programme marker its caption or address
export function textOfTurn(parts, reply, programImage, programUrl) {
  const paras = imParas(reply);
  const all = [...parts.map((x) => String(x).trim()), ...paras.slice(parts.length)];
  const out = [], seen = /* @__PURE__ */ new Set();
  for (const t of all) {
    const m = t.match(/^\[\[img:\/api\/(?:d\/([a-f0-9]{10,24})\/c\d+\.jpg|p\/[a-f0-9]{16,32}\.jpg)\]\]\s*([\s\S]*)$/);
    if (m) { if (m[1] && !seen.has(m[1])) { seen.add(m[1]); out.push(`${m[2] ? m[2] + " " : ""}https://aie.and.bot/d/${m[1]}`); } continue; }
    const pg = t.match(programImage);
    if (pg) { out.push(pg[3] || programUrl(pg)); continue; }
    if (t) out.push(t);
  }
  return out.join("\n\n");
}
