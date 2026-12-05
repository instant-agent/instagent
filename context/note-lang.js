// The reader's notes in two languages (Chinese or English by the person's system language and the language they
// typed in, English first). A read result's skip / error / note holds the Chinese words, with the English beside it as
// skip_en / error_en / note_en; an item keeps note (Chinese) and note_en. Older items have only note (Chinese, or
// English on an English draft) and are shown as they are. The language is picked where a note is shown (the review and
// join pages, the chat, an agent's MCP reply), never when it is read: one item is seen by the person on their page and
// by their agent over MCP.

// the fields a read result says why with, in the order an item takes its note from them
const FIELDS = ["skip", "error", "note"];

// {field: zh, field_en: en}
export const both = (field, zh, en) => ({ [field]: zh, [`${field}_en`]: en });
export const skipped = (reason, zh, en) => ({ ...both("skip", zh, en), reason });
// an error whose message is Chinese and whose .en is English
export const failure = (zh, en) => Object.assign(new Error(zh), { en });
// a thrown error as a read result: {error, error_en?}
export function errorOf(e, max = 160) {
  const out = { error: String(e?.message || e).slice(0, max) };
  if (e?.en) out.error_en = String(e.en).slice(0, max);
  return out;
}
// the note an item takes from a read result (skip, else error, else note) with its English, [zh, en]; fallback when none
export function resultNote(r, fallback = ["", ""]) {
  for (const f of FIELDS) if (r?.[f]) return [String(r[f]), String(r[`${f}_en`] || "")];
  return fallback;
}
// an item's note set in both languages; no English leaves only note
export function putNote(item, zh, en, max = 200) {
  delete item.missReason;
  item.note = String(zh || "").slice(0, max);
  if (en) item.note_en = String(en).slice(0, max); else delete item.note_en;
  return item;
}
// joins note parts with the punctuation of each language, leaving out the empty ones
export const joinZh = (...parts) => parts.filter(Boolean).join("；");
export const joinEn = (...parts) => parts.filter(Boolean).join("; ");
// an item's (or a result's) note in lang: Chinese only for "zh", else English; an older item has only the one it had
export function noteIn(x, lang, field = "note") {
  const zh = x?.[field] ? String(x[field]) : "", en = x?.[`${field}_en`] ? String(x[`${field}_en`]) : "";
  return lang === "zh" ? zh || en : en || zh;
}
// the language some text is written in, by its script alone (never its words): "zh" when Han characters carry it, "en"
// when Latin letters do, else fallback. Four Latin letters weigh about one Han character (a word against a character),
// so an English sentence with a Chinese name in it stays English and a Chinese one with a product name stays Chinese
export function langOfText(text, fallback = "en") {
  const s = String(text || ""), han = (s.match(/\p{Script=Han}/gu) || []).length, latin = (s.match(/\p{Script=Latin}/gu) || []).length;
  if (han >= 2 && han * 4 >= latin) return "zh";
  if (latin >= 2 && han * 4 < latin) return "en";
  return fallback;
}
// a lang as given ("zh-CN", "en-US", "zh", "en") made "zh" or "en"; anything else, or nothing, is English
export const langCode = (lang) => /^zh/i.test(String(lang || "")) ? "zh" : "en";
