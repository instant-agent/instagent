import { webOrigin } from "../hosts.js";
export const KNOCK_LABELS = (zh) => zh ? ["接收 TA 的消息", "把我的联系方式发给 TA", "以后再说", "不了（TA 不会知道）"] : ["Take their messages", "Send them my contact", "Later", "No thanks (they won't be told)"];
export const CARD_OPT = [["y", "yes"], ["l", "later"], ["n", "no"]];
export const cardOptLabel = (act, zh) => (zh ? { yes: "想认识", later: "稍后", no: "不了" } : { yes: "I'd like to meet", later: "Later", no: "No thanks" })[act];
// a deck's pictures by their addresses (/d/<deck>/<deck>-c<n>.jpg), in order: KV key and public address
export function deckKeys(media, env) {
  const out = [];
  for (const u of media || []) {
    const m = String(u).match(/\/d\/([a-f0-9]{10,24})\/(?:[a-f0-9]{10,24}-)?(c\d+)\.jpg$/);
    if (m) out.push({ deck: m[1], key: `deckimg:${m[1]}:${m[2]}:jpg`, url: `${webOrigin(env)}/d/${m[1]}/${m[1]}-${m[2]}.jpg` });
  }
  return out;
}
// the words above a card's options: its own lines (who each one is), and the one-line why when it is short and in the
// reader's language
export function cardHead(text, why, zh) {
  const t = String(text || "").trim(), w = String(why || "").replace(/\s+/g, " ").trim();
  return w && w.length <= 90 && /[\u3400-\u9fff]/.test(w) === !!zh && !t.includes(w) ? `${t}\n${w}` : t;
}
