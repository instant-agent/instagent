// Pictures in a person's material (10-29): each one looked at by Haiku 5.5, so a later question can find it by what is
// in it. Haiku copies the words and says what the picture shows; a picture dense with words is copied again by Sonnet
// (Haiku's copying is about two thirds as complete). Decoration, icons and avatars are dropped.
// Qwen3-VL since 11-03: OpenRouter refuses Anthropic models for this account
import { fetchPublic } from "../relink-relay/live/public-fetch.js";
export const VISION = "qwen/qwen3-vl-235b-a22b-instruct", DENSE = "qwen/qwen3-vl-235b-a22b-instruct";
// at most this many pictures per doc or site, and per person (one draft)
export const PER_DOC = 20, PER_PERSON = 100;
const MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const ASK = `你在帮一个人整理 TA 自己的材料里的图片，让以后别人提问时能按内容找到这张图。给出：
- text：图里的文字，逐字照抄，保持原语言和顺序；看不清写 [看不清]；没有字就空字符串
- what：一句话（不超过 40 字）说画面是什么，要具体到别人可能会问的东西（谁、在哪、在做什么、什么产品或活动），不要泛泛的“一张图片”
- type：poster / photo / screenshot / chart / decor 之一
- keep：这张图值不值得留进 TA 的材料（装饰、分隔线、图标、头像、纯背景为 false）
只依据图和给出的上下文，不要猜图里没有的信息。画面里的人不要猜性别和年龄，写“一个人”“两个人”或上下文里给出的名字；称呼人时用名字或 TA。`;
const COPY = "把这张图里的文字逐字抄下来，保持原来的语言和顺序。只抄看得到的，不要补充、不要总结、不要猜；看不清的地方写 [看不清]。只输出抄下来的文字。";

const TYPE = { poster: "海报", photo: "照片", screenshot: "截图", chart: "图表", decor: "装饰" };
const ctxText = (c) => [c.doc && `出自：${c.doc}`, c.caption && `图注：${c.caption}`, c.alt && `图片说明：${c.alt}`, c.before && `前文：${c.before}`, c.after && `后文：${c.after}`].filter(Boolean).join("\n");
const parse = (s) => { const t = String(s || "").replace(/^```(?:json)?|```$/gm, "").trim(); const m = t.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch (e) { return null; } };
const unclear = (t) => (String(t).match(/\[看不清\]/g) || []).length;
export function b64(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

// one picture → {text, what, type, keep}, or null when the model did not answer
export async function describe(env, { data, mime = "image/jpeg", ctx = {} }) {
  const img = { type: "image_url", image_url: { url: `data:${mime};base64,${data}` } };
  const c = ctxText(ctx);
  let r;
  try { r = await env.BIO_LLM.chat({ model: VISION, max_tokens: 1500, messages: [{ role: "user", content: [{ type: "text", text: `${ASK}${c ? `\n\n上下文：\n${c}` : ""}\n\n只输出 JSON：{"text":"","what":"","type":"","keep":true}` }, img] }] }); }
  catch (e) { return null; }
  const d = r && r.ok ? parse(r.text) : null;
  if (!d) return null;
  const out = { text: String(d.text || "").trim(), what: String(d.what || "").trim().slice(0, 120), type: TYPE[d.type] ? d.type : "photo", keep: d.keep !== false && d.type !== "decor" };
  // many words, or several it could not read: Sonnet copies them again
  if (out.keep && out.type !== "photo" && (out.text.length > 500 || unclear(out.text) >= 2)) {
    try {
      const s = await env.BIO_LLM.chat({ model: DENSE, max_tokens: 4000, messages: [{ role: "user", content: [{ type: "text", text: COPY }, img] }] });
      if (s && s.ok && String(s.text || "").trim()) { out.text = String(s.text).trim(); out.dense = true; }
    } catch (e) { /* Haiku's copy stays */ }
  }
  return out;
}

// several pictures, a few at a time; the result keeps their order
export async function describeAll(env, pics, at = 4) {
  const out = new Array(pics.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(at, pics.length) }, async () => {
    while (next < pics.length) { const i = next++; out[i] = await describe(env, pics[i]); }
  }));
  return out;
}

// the pictures worth keeping, as a section of the material
export function picSection(pics, seen) {
  const kept = pics.map((p, i) => ({ p, d: seen[i] })).filter((x) => x.d && x.d.keep);
  if (!kept.length) return "";
  return `## 图片（${kept.length} 张）\n\n` + kept.map(({ p, d }, i) => {
    const where = p.ctx && (p.ctx.caption || p.ctx.before) ? `\n位置：${p.ctx.caption ? `图注「${p.ctx.caption.slice(0, 60)}」` : `「${p.ctx.before.slice(0, 60)}」之后`}` : "";
    return `### 图 ${i + 1} · ${TYPE[d.type]}：${d.what}${where}${p.src ? `\n${p.src}` : ""}${d.text ? `\n图里的字：\n${d.text}` : ""}`;
  }).join("\n\n");
}
export const picNote = (seen) => { const n = seen.filter((d) => d && d.keep).length; return n ? `，看了 ${n} 张图` : ""; };
export const picNoteEn = (seen) => { const n = seen.filter((d) => d && d.keep).length; return n ? `, looked at ${n} picture${n === 1 ? "" : "s"}` : ""; };

/* ---------- pictures on a web page (personal sites) ---------- */
const SKIP_IMG = /(logo|icon|favicon|avatar|sprite|badge|emoji|spinner|loading|pixel|tracking|placeholder|blank|spacer)/i;
// the content pictures of a page's HTML: src (or lazy data-src / srcset's largest), alt; no svg, data: or icons
export function htmlImages(html, base) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0], attr = (n) => { const a = tag.match(new RegExp(`\\s${n}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i")); return a ? (a[2] ?? a[3] ?? "") : ""; };
    let src = attr("data-src") || attr("data-original") || attr("src");
    const set = attr("srcset") || attr("data-srcset");
    if (set) { const best = set.split(",").map((s) => s.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0))[0]; if (best && best[0]) src = best[0]; }
    if (!src || /^data:/i.test(src)) continue;
    let u; try { u = new URL(src.replace(/&amp;/g, "&"), base); } catch (e) { continue; }
    if (!/^https?:$/.test(u.protocol) || /\.svg(\?|$)/i.test(u.pathname) || SKIP_IMG.test(u.pathname)) continue;
    const w = Number(attr("width")) || 0, h = Number(attr("height")) || 0;
    if ((w && w < 120) || (h && h < 80)) continue;
    if (seen.has(u.href)) continue;
    seen.add(u.href); out.push({ src: u.href, alt: attr("alt").replace(/&amp;/g, "&").trim().slice(0, 200) });
  }
  return out;
}
// fetch one picture: a usable type and size (an icon-sized file is skipped), as base64
export async function fetchImage(src, ua, env) {
  try {
    const { response: r } = await fetchPublic(src, { env, headers: { "user-agent": ua, accept: "image/webp,image/jpeg,image/png,image/gif;q=0.9" } });
    if (!r.ok) return null;
    const mime = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!MIMES.includes(mime)) return null;
    const u8 = new Uint8Array(await r.arrayBuffer());
    if (u8.length < 12 * 1024 || u8.length > 4.5 * 1024 * 1024) return null;
    return { data: b64(u8), mime };
  } catch (e) { return null; }
}
export const okMime = (m) => MIMES.includes(String(m || "").toLowerCase());
