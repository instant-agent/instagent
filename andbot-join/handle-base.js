// A name as the start of a handle (11-03): Chinese is written in pinyin by the pinyin-pro library, not by a model. One
// small-model call wrote it before, and in the 100-arrival run 9 of 66 Chinese names got p-xxxxxx (the reply did not
// pass the check) and several others were wrong (田昊然 tianhoran, 方知远 fangjiyuan). Surnames are read as surnames
// (单 shan, 曾 zeng), ü is v (吕 lv), other words stay as they are. "" when nothing usable is left (a script it cannot
// read, or under 3 letters): the caller asks the model then. No hyphens (11-05, the user: "handle 里面不要加那个横杠吧，哪有 handle
// 里还有横杠的？"): Mingke Luo is mingkeluo, not mingke-luo.
import { pinyin } from "pinyin-pro";

export function handleBase(name) {
  const s = String(name || "").slice(0, 40);
  const zh = /[㐀-鿿]/.test(s) ? pinyin(s, { toneType: "none", surname: "head", v: true, nonZh: "consecutive", type: "array" }).join("") : s;
  const base = zh.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20);
  return /^[a-z][a-z0-9]{2,19}$/.test(base) ? base : "";
}
