import { voucherBadge } from "./voucher.js";
// The card two people get when both said yes to meeting (11-05, the user on the knock cards v6: a dark card, a little dawn
// light in one corner, a bright silver edge; a short title like a prophecy, never a verdict on the two of them, which the
// line under it may give; each person in their own language only; the handles shown; "在这里就可以互相发消息了").
// One card per viewer (its line names the other one). The page is shot by card-render from /d/<deck>?render=1&card=0.
// Written fresh for every pair that both said yes, one block per person in that person's language (11-05, the user: "文案是
// 给每一对匹配的人的，为啥要复用啊？用模型做就完了呀…字段什么的每个人给一个"; "两个人 crush 碰上了之后生成的一组卡片").
// Colour: both with a colour of their own, the light card of the two colours blended (v4); else the dark card (the user:
// "如果他们各自都有底色，还是用你 V4 那个两种颜色渐变融合的版本；如果只有一方有颜色，或者两方都没有颜色的话，就用黑底那个版本").

// each person's pattern, picked by the model from what they work on
export const CC_MOTIFS = {
  rings: "memory, recall, loops, models that learn, research",
  stars: "networks, communities, graphs, people, marketplaces",
  waves: "voice, audio, music, signals, video",
  circuit: "hardware, robotics, chips, infrastructure, systems",
  strokes: "design, writing, art, creative tools, education",
  grid: "data, finance, products, analytics, operations",
};

// the rules for the copy, checked after the model (the user: ≤ 8 Chinese characters or 5 English words; every line one line)
export function ccTitleOk(t, zh) {
  const s = String(t || "").trim();
  if (!s || /[。.!！]$/.test(s)) return false;
  return zh ? s.replace(/[，,、\s]/g, "").length <= 8 : s.split(/\s+/).length <= 5 && s.length <= 24;
}
export function ccSubOk(t, zh) {
  const s = String(t || "").trim();
  return !!s && (zh ? s.length <= 22 : s.length <= 54);
}

// CC_SCHEMA: what the model returns, one block per person (a, b), each in that person's own language (lang)
export const CC_SCHEMA = { a: { title: "string", sub: "string", motif: "string" }, b: { title: "string", sub: "string", motif: "string" } };
export function ccPrompt(a, b) {
  const who = (p) => [`name: ${p.name || p.handle || "?"}`, p.handle ? `handle: @${p.handle}` : "", `reads: ${p.zh ? "Simplified Chinese" : "English"}`, p.aff ? `works at / on: ${p.aff}` : "", p.about ? `about them: ${p.about}` : "", p.aims ? `here for: ${p.aims}` : "", p.note ? `what they said or were shown when they said yes: ${p.note}` : ""].filter(Boolean).join("\n");
  const rule = (zh) => zh ? "Chinese: title at most 8 characters (e.g. 记住，再找回 / 先开口，再动起来), sub at most 20 characters" : "English: title at most 5 short words and 22 letters (e.g. First book, next story), sub at most 9 short words and 50 letters";
  const sys = `Two people at AIE Shanghai both said yes to meeting each other; they are now connected and can message each other. Write the pair of cards that tells them so: block "a" is the card person A receives, block "b" the card person B receives, each in that person's own language (A: ${a.zh ? "Chinese" : "English"}, B: ${b.zh ? "Chinese" : "English"}).

title: a very short line, like a prophecy of what may come of these two meeting, drawn from their own work. It does not describe or judge either of them and does not explain why they fit (that is the subtitle's job). No names, no handles, no full stop.
sub: one line under it, to the reader: why these two, concretely (what the other has that the reader is after, or the other way). Say what they are and do, never what they are not. No names.
motif: the pattern of the person the block is about, from what they work on (block a: A's, block b: B's): ${Object.entries(CC_MOTIFS).map(([k, v]) => `${k} (${v})`).join("; ")}.
Lengths: A's card, ${rule(a.zh)}; B's card, ${rule(b.zh)}.

Output ONLY JSON {"a": {"title": "...", "sub": "...", "motif": "..."}, "b": {"title": "...", "sub": "...", "motif": "..."}}`;
  return [{ role: "system", content: sys }, { role: "user", content: `Person A\n${who(a)}\n\nPerson B\n${who(b)}\n\nReply with the JSON only.` }];
}

// a small seeded random, the same picture for the same two people
const seed = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ h >>> 15, 2246822507) ^ Math.imul(h ^ h >>> 13, 3266489909)) >>> 0) / 4294967296; };
const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lift = (acc, k = 0.45) => "rgb(" + hex2(acc).map((v) => Math.round(v + (255 - v) * k)).join(",") + ")";
const f1 = (x) => x.toFixed(1);
const DRAW = {
  rings: (R, x, y, c) => { let o = ""; for (let i = 0; i < 4; i++) { const r = 26 + i * 15, a = R() * 6.28, g = 0.5 + R() * 1.2; o += `<path d="M${f1(x + r * Math.cos(a))} ${f1(y + r * Math.sin(a))}A${r} ${r} 0 1 1 ${f1(x + r * Math.cos(a + 6.28 - g))} ${f1(y + r * Math.sin(a + 6.28 - g))}" fill="none" stroke="${c}" stroke-width="${i ? 0.9 : 1.6}" stroke-linecap="round" opacity="${i ? 0.5 : 0.95}"/>`; } return o; },
  stars: (R, x, y, c) => { let o = ""; const p = []; for (let i = 0; i < 10; i++) { const a = R() * 6.28, r = 12 + Math.sqrt(R()) * 62; p.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } p.forEach((q, i) => { if (i && R() < 0.55) { const z = p[R() * i | 0]; o += `<line x1="${f1(q[0])}" y1="${f1(q[1])}" x2="${f1(z[0])}" y2="${f1(z[1])}" stroke="${c}" stroke-width=".8" opacity=".45"/>`; } }); p.forEach((q, i) => { o += `<circle cx="${f1(q[0])}" cy="${f1(q[1])}" r="${i ? 1.6 : 3}" fill="${c}" opacity="${i ? 0.75 : 1}"/>`; }); return o; },
  waves: (R, x, y, c) => { let o = ""; for (let i = 0; i < 3; i++) { const yy = y - 22 + i * 22, amp = 6 + R() * 12, f = 0.05 + R() * 0.04, ph = R() * 6; let d = ""; for (let xx = x - 80; xx <= x + 80; xx += 4) { const e = Math.sin((xx - x + 80) / 160 * Math.PI); d += (xx === x - 80 ? "M" : "L") + xx + " " + f1(yy + Math.sin(xx * f + ph) * amp * e); } o += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${i ? 0.9 : 1.6}" opacity="${i ? 0.5 : 0.95}"/>`; } return o; },
  circuit: (R, x, y, c) => { let o = ""; for (let i = 0; i < 5; i++) { let a = x - 60 + (R() * 7 | 0) * 20, b = y - 50 + (R() * 6 | 0) * 20, d = `M${a} ${b}`; for (let k = 0; k < 3; k++) { if (R() < 0.5) a += (R() < 0.5 ? -1 : 1) * 20; else b += (R() < 0.5 ? -1 : 1) * 20; d += `L${a} ${b}`; } o += `<path d="${d}" fill="none" stroke="${c}" stroke-width="1" opacity=".55"/><circle cx="${a}" cy="${b}" r="2.4" fill="${c}"/>`; } return o; },
  strokes: (R, x, y, c) => { let o = ""; for (let i = 0; i < 4; i++) { const a = x - 50 + R() * 100, b = y - 45 + R() * 90, t = R() * 6.28, l = 30 + R() * 40, a2 = a + l * Math.cos(t), b2 = b + l * Math.sin(t); o += `<path d="M${f1(a)} ${f1(b)}Q${f1((a + a2) / 2 + (R() - 0.5) * 40)} ${f1((b + b2) / 2 + (R() - 0.5) * 40)} ${f1(a2)} ${f1(b2)}" fill="none" stroke="${c}" stroke-width="${i ? 1.1 : 2.4}" stroke-linecap="round" opacity="${i ? 0.5 : 0.95}"/>`; } return o; },
  grid: (R, x, y, c) => { let o = ""; for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) { if (R() < 0.7) continue; const s = 3 + R() * 4; o += `<rect x="${f1(x - 54 + i * 18 - s / 2)}" y="${f1(y - 45 + j * 18 - s / 2)}" width="${f1(s)}" height="${f1(s)}" fill="${c}" opacity="${f1(0.35 + R() * 0.5)}"/>`; } return o; },
};
const mark = (R, x, y, c) => { const n = 3 + (R() * 4 | 0), r = 10, t = R() * 6.28; return `<polygon points="${Array.from({ length: n }, (_, i) => `${f1(x + r * Math.cos(t + i * 6.28 / n))},${f1(y + r * Math.sin(t + i * 6.28 / n))}`).join(" ")}" fill="none" stroke="${c}" stroke-width="1.3"/>`; };
export function ccArt(o, me, light = false) {
  const pat = (p, x) => { const R = seed(p.key), m = DRAW[p.motif] ? p.motif : Object.keys(DRAW)[R() * 6 | 0], c = light ? p.acc : lift(p.acc); return `<g style="mix-blend-mode:${light ? "multiply" : "screen"}">${DRAW[m](R, x, 118, c)}${mark(R, x, 118, c)}</g>`; };
  return `<svg viewBox="0 0 400 230" xmlns="http://www.w3.org/2000/svg">${pat(o, 165)}${pat(me, 235)}</svg>`;
}
// the corner light: the two card colours, warmed
const dawn = (a, b) => { const x = hex2(a), y = hex2(b); return "rgba(" + x.map((v, i) => Math.round((v + y[i]) / 2 * 0.5 + [255, 200, 150][i] * 0.5)).join(",") + ",.62)"; };
export const CC_GREY = ["#5f7fa3", "#b0704f", "#8a76a6", "#5e8f7a", "#9a8a5c", "#a8707a"];
export function ccAccent(acc, key) { return /^#[0-9a-f]{6}$/i.test(acc || "") ? acc : CC_GREY[seed(key)() * CC_GREY.length | 0]; }
export const ccOwn = (acc) => /^#[0-9a-f]{6}$/i.test(acc || "");
// the light card's paper: base paper 82% + their colour 18% (as deckAccent)
const paper = (acc) => "rgb(" + hex2(acc).map((v, i) => Math.round([251, 250, 246][i] * 0.82 + v * 0.18)).join(",") + ")";

// d.conn: { zh, title, sub, me: {name, handle, acc, motif, key}, other: {...} }; av: data URLs for the two avatars
export function connCardPage(d, av = {}, render = false) {
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const k = d.conn, zh = !!k.zh, o = k.other, me = k.me, light = !!k.light;
  // ink and lines for each ground
  const ink = light ? "29,33,36" : "242,241,238", fg = light ? "#1d2124" : "#f2f1ee", ground = light ? `linear-gradient(90deg,${paper(o.acc)},${paper(me.acc)})` : `radial-gradient(42% 30% at 100% 0%,var(--dawn) 0%,transparent 100%),#111214`;
  const G = "https://instagent.network/fonts/geist", P = "https://instagent.network/fonts/puhuiti";
  const oName = `<b>${esc(o.name || o.handle)}</b>${o.handle ? ` @${esc(o.handle)}` : ""}`;
  const msg = zh ? `和 ${oName} 在这里就可以互相发消息了` : `Message ${oName} right here`;
  const face = (p, a) => a ? `<i style="background:url(${a}) center/cover"></i>` : `<i style="background:${light ? p.acc : lift(p.acc, 0.25)}">${esc(String(p.name || p.handle || "?").trim()[0] || "?")}</i>`;
  const tag = (p) => p.handle ? `@${esc(p.handle)}` : esc(p.name || "");
  return `<!doctype html><html lang="${zh ? "zh" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(k.title)}</title><style>
@font-face{font-family:Geist;font-weight:300;src:url(${G}/Geist-Light.woff2) format("woff2")}
@font-face{font-family:Geist;font-weight:400;src:url(${G}/Geist-Regular.woff2) format("woff2")}
@font-face{font-family:Geist;font-weight:500 600;src:url(${G}/Geist-Medium.woff2) format("woff2")}
@font-face{font-family:Geist;font-weight:700 900;src:url(${G}/Geist-Bold.woff2) format("woff2")}
@font-face{font-family:PuHuiTi;font-weight:300;src:url(${P}/puhuiti-300.woff2) format("woff2")}
@font-face{font-family:PuHuiTi;font-weight:400 600;src:url(${P}/puhuiti-400.woff2) format("woff2")}
@font-face{font-family:PuHuiTi;font-weight:700 900;src:url(${P}/puhuiti-700.woff2) format("woff2")}
*{box-sizing:border-box}
html,body{margin:0;background:${render ? light ? paper(o.acc) : "#111214" : "#e9e7e1"}}
.deck{display:flex;justify-content:center;padding:${render ? "0" : "24px 16px"}}
/* card-render sets a tall fixed card; this one is as tall as what it says */
.card{width:400px!important;max-width:100%;height:auto!important;min-height:0!important;padding:0!important;border-radius:${render ? "0" : "16px"}!important;overflow:hidden;color:${fg};position:relative;font-family:Geist,PuHuiTi,sans-serif;
 background:${ground}}
.card::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;
 background:linear-gradient(135deg,#fff 0%,rgba(236,239,243,.92) 22%,rgba(176,183,192,.62) 48%,rgba(238,241,245,.92) 76%,#fff 100%);
 -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.card svg{display:block;width:100%;height:auto}
.one{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}
.body{padding:4px 28px 0;display:flex;flex-direction:column;gap:4px}
.ttl{font:700 30px/40px Geist,PuHuiTi,sans-serif;letter-spacing:.01em}
.why{font:300 14px/22px Geist,PuHuiTi,sans-serif;color:rgba(${ink},.72);margin-top:6px}
.meet{margin:20px 28px 0;padding:16px 0 0;border-top:1px solid rgba(${ink},.1)}
.msg{font:400 13px/20px Geist,PuHuiTi,sans-serif;color:rgba(${ink},.8)}
.msg b,.ppl b{font-weight:600;color:${fg}}
.ppl{display:flex;align-items:center;gap:10px;margin-top:12px;font:300 12px/16px Geist,PuHuiTi,sans-serif;color:rgba(${ink},.55)}
.av{display:flex;flex:none}.av i{width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:${light ? "#fff" : "#111214"};font:600 12px/1 Geist,PuHuiTi,sans-serif;font-style:normal;box-shadow:0 0 0 2px ${light ? "#fff" : "#111214"}}.av i+i{margin-left:-8px}
.ok{margin-left:auto;display:inline-flex;align-items:center;gap:6px;color:rgba(${ink},.8);flex:none}.ok::before{content:"";width:6px;height:6px;border-radius:50%;background:#6fcf8f}
.foot{margin:18px 28px 0;padding:12px 0 18px;border-top:1px solid rgba(${ink},.1);font:300 11px/16px Geist,PuHuiTi,sans-serif;color:rgba(${ink},.4)}
</style></head><body><main class="deck"><section class="card${light ? " light" : ""}" style="--dawn:${dawn(o.acc, me.acc)}">${ccArt(o, me, light)}
<div class="body"><p class="one ttl"${String(k.title || "").length > (zh ? 7 : 18) ? ' style="font-size:26px"' : ""}>${esc(k.title)}</p>${k.sub ? `<p class="one why">${esc(k.sub)}</p>` : ""}</div>
<div class="meet"><p class="one msg">${msg}</p>
<div class="ppl"><span class="av">${face(o, av.other)}${face(me, av.me)}</span><span class="one"><b>${tag(o)}</b> · ${tag(me)}</span><span class="ok">${zh ? "已连上" : "Connected"}</span></div></div>
<div class="foot">a network@aie.sh</div>${voucherBadge(k.code, light, zh)}</section></main></body></html>`;
}
