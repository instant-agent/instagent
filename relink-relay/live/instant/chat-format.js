export function lastJSON(raw, loose = null) {
  const t = String(raw || ""), found = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "{") continue;
    let depth = 0, str = false, end = -1;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (str) { if (c === "\\") j++; else if (c === '"') str = false; continue; }
      if (c === '"') str = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { end = j; break; }
    }
    if (end < 0) break;
    const seg = t.slice(i, end + 1);
    let v = null;
    try { v = JSON.parse(seg); } catch { try { v = loose ? loose(seg) : null; } catch { v = null; } }
    if (v && typeof v === "object") { found.push(v); i = end; }
  }
  return found.length ? found[found.length - 1] : null;
}
export function zhSaid(text) {
  const t = String(text || "");
  return /[㐀-鿿]/.test(t) && (ZH_WORD.test(t) || !EN_WORD.test(t));
}
export function contactKind(c) {
  c = String(c || "");
  if (!c) return "none";
  if (/^web-[lfkdw][0-9a-f]{10,14}$/.test(c) || !c.startsWith("web-")) return "im";
  if (/^web-e/.test(c)) return "email";
  if (/^web-[mg]/.test(c)) return "agent";
  return "web";
}
const ZH_WORD = /[的了想吗吧呢是也就不要说跟们我你他她这那都还再么嗯啊呀请]|谢谢|可以|没有|一下|认识/;
const EN_WORD = /\b(?:meet|and|skip|the|to|too|maybe|later|with|please|yes|no|not|join|happy|i|me|my|is|are|can|tell|want|would|like|sure|ok|okay|thanks|pass|both|them|him|her|that|this|for|of|a|an|any|anyone|did|who|what|hi|hey)\b/i;
