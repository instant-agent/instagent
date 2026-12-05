// Small helpers about contact keys and message language, shared by the channels.

// A handle that is only a chat's own key (an account that has not chosen a handle yet).
const CHAT_KEY = /^c_[0-9a-f]{8,32}$/;
export const isChatKey = (h) => CHAT_KEY.test(String(h || ""));

// Which kind of channel a contact key belongs to: an IM chat, an email address, an agent tool or a web session.
export function contactKind(c) {
  c = String(c || "");
  if (!c) return "none";
  if (/^web-[lfkdw][0-9a-f]{10,14}$/.test(c) || !c.startsWith("web-")) return "im";
  if (/^web-e/.test(c)) return "email";
  if (/^web-[mg]/.test(c)) return "agent";
  return "web";
}

// Whether a short message is written in Chinese: CJK characters with a common Chinese word, or without any English word.
const ZH_WORD = /[的了想吗吧呢是也就不要说跟们我你他她这那都还再么嗯啊呀请]|谢谢|可以|没有|一下|认识/;
const EN_WORD = /\b(?:meet|and|skip|the|to|too|maybe|later|with|please|yes|no|not|join|happy|i|me|my|is|are|can|tell|want|would|like|sure|ok|okay|thanks|pass|both|them|him|her|that|this|for|of|a|an|any|anyone|did|who|what|hi|hey)\b/i;
export function zhSaid(text) {
  const t = String(text || "");
  return /[㐀-鿿]/.test(t) && (ZH_WORD.test(t) || !EN_WORD.test(t));
}
