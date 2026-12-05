// A name as the start of a handle: Chinese is written in pinyin by the pinyin-pro library, not by a model (a
// small-model call often failed the check or got names wrong). Surnames are read as surnames (单 shan, 曾 zeng), ü is
// v (吕 lv), other words stay as they are. "" when nothing usable is left (a script it cannot read, or under 3
// letters): the caller asks the model then. No hyphens: Ada Example is adaexample, not ada-example.
import { pinyin } from "pinyin-pro";

export function handleBase(name) {
  const s = String(name || "").slice(0, 40);
  const zh = /[㐀-鿿]/.test(s) ? pinyin(s, { toneType: "none", surname: "head", v: true, nonZh: "consecutive", type: "array" }).join("") : s;
  const base = zh.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20);
  return /^[a-z][a-z0-9]{2,19}$/.test(base) ? base : "";
}
