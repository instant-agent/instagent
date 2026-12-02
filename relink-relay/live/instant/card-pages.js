import { CARD_OPT, cardOptLabel } from "./card-options.js";

// A card set as a phone web page: aie.and.bot/d/<id> (11-03, the user: the links should all be aie.and.bot; it serves
// production's cards and, when production has none by that id, the test environment's) (CSP: no script but ours, nothing loaded from elsewhere).
function cleanCard(h) {
  return String(h).replace(/<\s*(script|style|iframe|object|embed|svg:script|noscript|template|form|textarea|select|button|a|video|audio)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "").replace(/<\s*\/?\s*(script|style|iframe|object|embed|link|meta|img|image|video|audio|form|input|base|a|use|foreignObject)\b[^>]*>/gi, "").replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/(javascript|data)\s*:/gi, "blocked:").replace(/url\s*\(/gi, "blocked(").replace(/@import/gi, "");
}
// paper: ~12% of the card's colour over warm white, or an e-ink paper when it has none
function deckPaper(accent) {
  const m = /^#([0-9a-f]{6})$/i.exec(accent || "");
  if (!m || /^#0a84ff$/i.test(accent)) return "#f2efe8";
  const n = parseInt(m[1], 16), a = [n >> 16 & 255, n >> 8 & 255, n & 255], base = [251, 250, 246];
  return "#" + a.map((v, i) => Math.round(base[i] * 0.88 + v * 0.12).toString(16).padStart(2, "0")).join("");
}
// a card's colour (11-05, the user: every card came out the same off-white, only people whose bot page names a colour
// had one): that own colour first; else one of the base colours, the same one for a person every time (by handle);
// the page then lets the person's photo or avatar replace a base colour with its own (deckPage's script).
// Base colours are low-saturation papers, never white (the user: "别搞白色…几种低饱和度的，随机就行"), each with a
// darker dot of its own hue; dark text reads on all of them
const DECK_BASE = [["#e2e8db", "#6b8a5e"], ["#dee5ed", "#5b7a99"], ["#ede5d4", "#a07f4c"], ["#e6e0ed", "#7d6b9c"], ["#efdfd7", "#ad6a55"], ["#dbe8e5", "#4f8a85"], ["#eedfe4", "#a35d72"], ["#e5e3dc", "#7c776b"]];
export function deckAccent(c, d) {
  const own = String(c.accent || d.accent || "");
  if (/^#[0-9a-f]{6}$/i.test(own) && !/^#0a84ff$/i.test(own)) return { hex: own.toLowerCase(), paper: deckPaper(own), own: true };
  const k = String(c.handle || c.hero || c.name || d.handle || "").toLowerCase();
  if (!k) return { hex: "", paper: "", own: false };
  let h = 0;
  for (const ch of k) h = h * 31 + ch.codePointAt(0) >>> 0;
  const [paper, hex] = DECK_BASE[h % DECK_BASE.length];
  return { hex, paper, own: false };
}
// A sheet of a deck for WeChat customer service (11-05, the user: "横版的好，但左侧不用放那么大一张图，把它改成头像…负空间
// 可以更大一些"): four cards from `from`, each a wide card: the avatar (their photo when no avatar, their initial when
// neither), the name, where they are and @handle, the card's line and its first three points, all on one left edge; no
// number on the picture (the user: "用户也不会用数字来表达…文字输出的那一条里面放数字"), the text carries the numbers
export function deckSheetPage(d, id, from, pics, foot = "", toHant, localOrigin = "") {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const lines = (h) => String(h || "").replace(/\[\[FIG:[^\]]*\]\]/g, "").replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length > 1);
  const G = localOrigin ? "/fonts" : "https://instagent.network/fonts";
  const cards = d.cards.slice(from, from + 4).map((c, k) => {
    const i = from + k, a = deckAccent(c, d), L = lines(c.html), title = L[0] || c.point || "", pts = L.slice(1, 4);
    const pic = pics[i] === "a" ? `/d/${id}/a${i}.jpg` : pics[i] === "p" ? `/d/${id}/p${i}.jpg` : "";
    const av = pic ? `<img class="av" src="${pic}" alt="">` : `<span class="av ini" style="background:${a.hex || "#8a8f94"}">${esc(String(c.name || c.handle || "?").trim()[0] || "?")}</span>`;
    const sub = [c.aff, c.handle ? `@${c.handle}` : ""].filter(Boolean).map(esc).join(" · ");
    return `<section class="h" style="background:${a.paper || "#efede8"}"><div class="top">${av}<div class="who"><div class="nm">${esc(c.name || c.handle || "")}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>${title ? `<div class="tt">${esc(title)}</div>` : ""}${pts.length ? `<ul>${pts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</section>`;
  }).join("");
  const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="robots" content="noindex"><style>
@font-face{font-family:"Geist";font-weight:400;src:url(${G}/geist/Geist-Regular.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:700;src:url(${G}/geist/Geist-Bold.woff2) format("woff2")}
@font-face{font-family:"PuHuiTi";font-weight:400;src:url(${G}/puhuiti/puhuiti-400.woff2) format("woff2")}
@font-face{font-family:"PuHuiTi";font-weight:700;src:url(${G}/puhuiti/puhuiti-700${d.hant ? "t" : ""}.woff2) format("woff2")}
html,body{margin:0;background:#e9e7e1}.deck{display:flex;flex-direction:column;gap:12px;padding:12px;width:812px}
.h{height:400px;box-sizing:border-box;border-radius:12px;padding:36px 56px;color:#1d2124;font-family:Geist,PuHuiTi,sans-serif;display:flex;flex-direction:column;overflow:hidden}
.top{display:flex;align-items:center;gap:16px}
.av{flex:none;width:64px;height:64px;border-radius:50%;object-fit:cover;object-position:50% 30%}.av.ini{display:flex;align-items:center;justify-content:center;color:#fff;font:700 28px/1 Geist,PuHuiTi,sans-serif}
.who{min-width:0}.nm{font:700 24px/30px Geist,PuHuiTi,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sub{font:400 14px/20px Geist,PuHuiTi,sans-serif;color:#5f666b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tt{font:700 20px/29px Geist,PuHuiTi,sans-serif;margin:22px 0 10px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
ul{margin:0;padding:0;list-style:none;font:400 16px/26px Geist,PuHuiTi,sans-serif;color:#3d4246}li{margin:6px 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ft{border-radius:12px;background:#1d2124;color:#fff;padding:22px 56px;font:700 19px/28px Geist,PuHuiTi,sans-serif}
</style></head><body><main class="deck">${cards}${foot ? `<div class="ft">${esc(String(foot).slice(0, 160))}</div>` : ""}</main></body></html>`;
  return new Response(d.hant ? toHant(html) : html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; font-src ${localOrigin ? "'self'" : "https://instagent.network"}; img-src 'self'; base-uri 'none'; form-action 'none'` } });
}
// A bot's Markdown page (the MARKDOWN tool): rendered here, small and dependable: headings, paragraphs, lists, quotes,
// fenced code (with a copy button), tables, inline code, bold, italic, links.
function mdHtml(md) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>');
  const lines = String(md || "").replace(/\r/g, "").split("\n"), out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const f = l.match(/^\s*```\s*([\w+-]*)/);
    if (f) { const code = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]); i++; out.push(`<div class="code"><button class="copy">Copy</button><pre><code${f[1] ? ` data-lang="${esc(f[1])}"` : ""}>${esc(code.join("\n"))}</code></pre></div>`); continue; }
    const h = l.match(/^(#{1,6})\s+(.*)/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) { const rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]); const cells = rows.filter((r) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()))); out.push(`<table>${cells.map((c, k) => `<tr>${c.map((x) => k ? `<td>${x}</td>` : `<th>${x}</th>`).join("")}</tr>`).join("")}</table>`); continue; }
    if (/^\s*([-*]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l), items = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+[.)])\s+/, ""));
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    if (/^>\s?/.test(l)) { const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, "")); out.push(`<blockquote>${inline(q.join(" "))}</blockquote>`); continue; }
    if (!l.trim()) { i++; continue; }
    const para = []; while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*([-*]|\d+[.)])\s+|>|\s*\|)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join("\n")).replace(/\n/g, "<br>")}</p>`);
  }
  return out.join("\n");
}
export function docPage(d, id) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(d.title)}</title>
<style>
:root{color-scheme:light;--ink:#252933;--soft:#626b7b;--rule:#e2e6ec;--fill:#f8f9fb;--paper:#f5f6f8;--card:#fff;--accent:#2767d9;--code:#252933;--code-ink:#edf0f6}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--ink:#edf0f6;--soft:#a6afc0;--rule:#353c48;--fill:#1f232b;--paper:#1b1e25;--card:#232730;--accent:#86b0ff;--code:#1b1e25;--code-ink:#edf0f6}}
*{box-sizing:border-box}body{margin:0;padding:28px 20px 64px;background:var(--paper);color:var(--ink);font:16px/1.75 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;-webkit-font-smoothing:antialiased}main{max-width:1000px;margin:0 auto;padding:32px;background:var(--card);border:1px solid var(--rule);border-radius:10px;box-shadow:0 1px 2px #19243b05,0 3px 8px #19243b04;overflow-wrap:anywhere}h1{font-size:28px;line-height:1.35;letter-spacing:-.02em;margin:0 0 8px}.by{color:var(--soft);font-size:13px;margin-bottom:28px;padding-bottom:20px;border-bottom:1px solid var(--rule)}.by a{display:inline-flex;align-items:center;min-height:32px;padding:2px 8px;border:1px solid var(--rule);border-radius:6px;color:var(--accent);text-decoration:none}h2{font-size:21px;margin:28px 0 10px}h3{font-size:17px;margin:22px 0 8px}p,li{margin:8px 0}ul,ol{padding-left:22px}a{color:var(--accent);text-underline-offset:3px}a:focus-visible,button:focus-visible{outline:3px solid var(--accent);outline-offset:3px}img{max-width:100%;height:auto}code{font:13.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--fill);padding:2px 5px;border:1px solid var(--rule);border-radius:5px}.code{position:relative;margin:16px 0}.code pre{margin:0;padding:44px 16px 16px;background:var(--code);color:var(--code-ink);border-radius:8px;overflow-x:auto}.code pre code{background:none;border:0;padding:0;color:inherit}.copy{position:absolute;top:8px;right:8px;min-height:32px;padding:4px 10px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink);font-family:inherit;font-size:12px;font-weight:500;line-height:1.5;cursor:pointer}blockquote{margin:16px 0;padding:8px 16px;border-left:3px solid var(--accent);border-radius:0 8px 8px 0;background:var(--fill);color:var(--soft)}table{border-collapse:collapse;margin:16px 0;font-size:14px;display:block;overflow-x:auto}th,td{border:1px solid var(--rule);padding:10px 12px;text-align:left}th{background:var(--fill);font-weight:600}@media(max-width:600px){body{padding:16px 12px 40px}main{padding:20px 16px}h1{font-size:24px}.by a{min-height:44px}.copy{min-height:36px}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;transition:none!important}}
</style></head>
<body><main><h1>${esc(d.title)}</h1><div class="by">${esc(d.name || d.handle || "and.bot")}${d.handle ? ` · @${esc(d.handle)}` : ""} · <a href="/md/${id}.md" download>.md</a></div>
${mdHtml(d.md)}</main>
<script nonce="${nonce}">document.querySelectorAll(".copy").forEach(b=>b.addEventListener("click",()=>{navigator.clipboard.writeText(b.nextElementSibling.innerText).then(()=>{b.textContent="Copied";setTimeout(()=>b.textContent="Copy",1500)})}))</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src https: data:; font-src https:`, "x-robots-tag": "noindex", "cache-control": "public, max-age=300" } });
}
// In the deck page: a card without its own colour takes its photo's (hero, else avatar): the strongest hue among
// coloured pixels, skin tones left out, made a muted accent (saturation .3-.5, lightness ~.45) on an 18% paper; a grey or
// skin-only photo keeps the base colour. Images are same-origin, so the canvas can be read; it runs on load,
// before card-render's shot (that waits for every image, then takes two more round trips).
const DECK_PHOTO_TINT = `(()=>{const B=[251,250,246];const hsl=(r,g,b)=>{r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;if(!d)return[0,0,l];const s=d/(1-Math.abs(2*l-1));const h=mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return[h*60,s,l]};const rgb=(h,s,l)=>{const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h/60%2-1)),m=l-c/2;const[a,b,e]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return[a,b,e].map(v=>Math.round((v+m)*255))};const hex=a=>"#"+a.map(v=>v.toString(16).padStart(2,"0")).join("");const pick=im=>{try{const c=document.createElement("canvas");c.width=c.height=40;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(im,0,0,40,40);const p=x.getImageData(0,0,40,40).data,bins=Array.from({length:12},()=>({w:0,h:0,s:0}));let all=0;for(let i=0;i<p.length;i+=4){all++;const[h,s,l]=hsl(p[i],p[i+1],p[i+2]);if(s<.25||l<.16||l>.9)continue;if(h>=5&&h<=45&&s<.7&&l>.3)continue;const b=bins[Math.floor(h/30)%12];b.w+=s;b.h+=h*s;b.s+=s*s}const t=bins.reduce((a,b)=>b.w>a.w?b:a);if(t.w<all*.06)return"";const h=t.h/t.w,s=Math.min(.5,Math.max(.3,t.s/t.w));return hex(rgb(h,s,.45))}catch(e){return""}};const tint=(card,c)=>{const n=parseInt(c.slice(1),16),a=[n>>16&255,n>>8&255,n&255];card.style.background=hex(a.map((v,i)=>Math.round(B[i]*.82+v*.18)));card.style.setProperty("--acc",c)};document.querySelectorAll(".card:not([data-own])").forEach(card=>{const im=card.querySelector(".hero img")||card.querySelector("img.hav")||card.querySelector("img.av");if(!im)return;const go=()=>{const c=pick(im);if(c)tint(card,c)};im.complete&&im.naturalWidth?go():im.addEventListener("load",go)})})()`;
export function deckPage(d, id, { hasAvatar, render = false, avatars = [], photos = [], only = -1, ans = null, localOrigin = "", toHant } = {}) {
  if (render) ans = null;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const n = d.cards.length, G = localOrigin ? "/fonts/geist" : "https://instagent.network/fonts/geist";
  const title = d.cards[0]?.point || "and.bot";
  const figN = new Map((d.figs || []).map((f) => [f.id, f.n]));
  const figG = new Set((d.figs || []).filter((f) => f.gif && !render).map((f) => f.id));
  // [[FIG:id]] -> the paper's own figure, in one light frame for every deck
  const fill = (h) => h.replace(/\[\[FIG:([^\]\s]{1,40})\]\]/g, (_, fid) => figN.has(fid) ? `<a class="fig" href="/d/${id}/g${figN.get(fid)}.${figG.has(fid) ? "gif" : "png"}"><img src="/d/${id}/g${figN.get(fid)}.${figG.has(fid) ? "gif" : "png"}" alt=""><span class="zoom">点按放大</span></a>` : "");
  const linkRow = (c, i) => {
    const ls = render ? [] : c.links || (i === n - 1 ? d.links : null) || [];
    return ls.length ? `<div class="links">${ls.filter((l) => /^https:\/\//.test(l.url)).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join("")}</div>` : "";
  };
  const footer = `<div class="foot">${hasAvatar ? `<img class="av" src="/d/${id}/a.jpg" alt="">` : ""}${d.handle ? `<span>@${esc(d.handle)}</span>` : ""}</div>`;
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=432"><meta name="robots" content="noindex">
<title>${esc(title)}</title><meta property="og:title" content="${esc(title)}">${d.og ? `<meta property="og:image" content="${localOrigin || "https://aie.and.bot"}/d/${id}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ""}<meta property="og:site_name" content="${esc(d.handle ? "@" + d.handle : "and.bot")}">
<style>
@font-face{font-family:"Geist";font-weight:300;font-display:swap;src:url(${G}/Geist-Light.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:400;font-display:swap;src:url(${G}/Geist-Regular.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:500 600;font-display:swap;src:url(${G}/Geist-Medium.woff2) format("woff2")}
@font-face{font-family:"Geist";font-weight:700 900;font-display:swap;src:url(${G}/Geist-Bold.woff2) format("woff2")}
@font-face{font-family:"PuHuiTi";font-weight:300;font-display:swap;src:url(/d/${id}/f300.woff2) format("woff2")${render ? `,url(${localOrigin ? "" : "https://instagent.network"}/fonts/puhuiti/puhuiti-300.woff2) format("woff2")` : ""}}
@font-face{font-family:"PuHuiTi";font-weight:400 600;font-display:swap;src:url(/d/${id}/f400.woff2) format("woff2")${render ? `,url(${localOrigin ? "" : "https://instagent.network"}/fonts/puhuiti/puhuiti-400.woff2) format("woff2")` : ""}}
@font-face{font-family:"PuHuiTi";font-weight:700 900;font-display:swap;src:url(/d/${id}/f700.woff2) format("woff2")${render ? `,url(${localOrigin ? "" : "https://instagent.network"}/fonts/puhuiti/puhuiti-700${d.hant ? "t" : ""}.woff2) format("woff2")` : ""}}
html,body{margin:0;background:#e9e7e1;-webkit-text-size-adjust:100%}
.deck{display:flex;align-items:stretch;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:16px;scrollbar-width:none;${n === 1 ? "justify-content:center;" : ""}}
.deck::-webkit-scrollbar{display:none}
.card{flex:0 0 400px;display:flex;flex-direction:column;scroll-snap-align:center;border-radius:16px;overflow:hidden;background:${deckPaper(d.accent)};box-shadow:0 0 0 1px rgba(0,0,0,.06)}
.card span[style*="width: 6px"][style*="background: #8f969b"]{background:var(--acc,#8f969b)!important}
.card span[style*="width: 6px"][style*="solid #8f969b"]{border-color:var(--acc,#8f969b)!important}
.card>div:not(.foot):not(.hero):not(.hd):not(.links){background:transparent!important;margin:auto 0}
.card>.hero{margin:0;flex:none}
.card>.foot{margin-top:0}
.card{min-height:calc(100svh - 64px)}
.card>div:not(.foot):not(.links){width:400px!important;max-width:none!important}
.links{display:flex;flex-wrap:wrap;gap:8px;margin:0 24px;padding:0 0 14px}
.links a{display:inline-block;max-width:100%;box-sizing:border-box;padding:6px 11px;border-radius:999px;background:rgba(29,33,36,.06);color:#1d2124;text-decoration:none;font:400 12px/16px Geist,PuHuiTi,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.links a::after{content:" \u2197";color:#8f969b}
.fig{display:block;background:rgba(29,33,36,.05);border-radius:12px;padding:12px}
.hero{margin:0}
.hero img{display:block;width:100%;height:300px;object-fit:cover;object-position:50% 30%}
.hd{display:flex;align-items:center;gap:10px;margin:0 24px;padding:20px 0 0;font:300 13px/18px Geist,PuHuiTi,sans-serif;color:#5f666b}
.hd .hav{width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none}
.card.nohero>.hd{margin-top:auto}
.card.nohero>.hd+div{margin-top:0!important}
.hd .num{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:rgba(29,33,36,.08);color:#5f666b;font-weight:400;font-size:11px;align-self:center}
.hd .nm{font-weight:700;color:#1d2124;font-size:20px;line-height:26px}
.hd .who{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.hd .af{line-height:17px}
.fig img{display:block;width:100%;height:auto;border-radius:4px;background:#fff}
a.fig{position:relative;text-decoration:none}
.fig .zoom{display:block;margin-top:8px;text-align:right;font:300 11px/14px Geist,PuHuiTi,sans-serif;color:#5f666b}
.foot{display:flex;align-items:center;gap:8px;margin:0 24px;padding:12px 0 18px;border-top:1px solid rgba(29,33,36,.12);font:300 11px/16px Geist,PuHuiTi,sans-serif;color:#5f666b}
.foot .av{width:20px;height:20px;border-radius:50%;object-fit:cover;background:#eef0f0}
.dots{display:flex;justify-content:center;gap:6px;padding:2px 0 24px}
.dots i{display:block;width:6px;height:6px;border-radius:3px;background:#c9cdcf;transition:width .2s}
.dots i.on{width:16px;background:#5f666b}
${render ? "" : `
/* Browser chrome follows the app UI; the exported card canvas above is unchanged. */
:root{color-scheme:light;--page-bg:#f5f6f8;--page-line:#e2e6ec;--page-accent:#2767d9;--page-accent-bg:#edf3ff}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--page-bg:#1b1e25;--page-line:#353c48;--page-accent:#86b0ff;--page-accent-bg:#293b59}}
html,body{background:var(--page-bg)}
.deck{max-width:1200px;margin:0 auto;padding:24px 16px 16px;scroll-padding-inline:16px}
.card{border-radius:10px;box-shadow:0 0 0 1px var(--page-line),0 3px 8px #19243b08}
.links a{border:1px solid var(--page-line);border-radius:8px;background:var(--page-accent-bg);color:#2767d9;padding:8px 12px}
.links a:focus-visible,.fig:focus-visible{outline:3px solid var(--page-accent);outline-offset:3px}
.dots{padding-bottom:24px}.dots i{background:var(--page-line)}.dots i.on{background:var(--page-accent)}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;transition:none!important}}
`}
</style></head><body>
<main class="deck">${d.cards.map((c, i) => only >= 0 && i !== only ? "" : `<section class="card${c.name && !(photos || [])[i] ? " nohero" : ""}" data-i="${i}"${((a) => a.hex ? ` style="background:${a.paper};--acc:${a.hex}"${a.own ? " data-own" : ""}` : "")(deckAccent(c, d))}>${(photos || [])[i] ? `<div class="hero"><img src="/d/${id}/p${i}.jpg" alt=""></div>` : ""}${c.name ? `<div class="hd">${!(photos || [])[i] && (avatars || [])[i] ? `<img class="hav" src="/d/${id}/a${i}.jpg" alt="">` : ""}<span class="who"><span class="nm">${esc(c.name)}</span>${c.aff ? `<span class="af">${esc(c.aff)}</span>` : ""}</span></div>` : ""}${fill(cleanCard(c.html))}${linkRow(c, i)}${c.handle ? `<div class="foot">${(avatars || [])[i] && !(photos || [])[i] && !c.name ? `<img class="av" src="/d/${id}/a${i}.jpg" alt="">` : ""}<span>@${esc(c.handle)}</span></div>` : footer}</section>`).join("")}</main>
<script nonce="${nonce}">${DECK_PHOTO_TINT}</script>
${ans ? deckAnswerBar(ans.zh, nonce) : ""}
${n > 1 ? `<nav class="dots" aria-hidden="true">${d.cards.map((_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</nav>
<script nonce="${nonce}">(()=>{const d=document.querySelector(".deck"),b=[...document.querySelectorAll(".dots i")];d.addEventListener("scroll",()=>{const i=Math.round(d.scrollLeft/412);b.forEach((x,k)=>x.classList.toggle("on",k===i))},{passive:true})})()</script>` : ""}
</body></html>`;
  // PuHuiTi Heavy has no Traditional characters: a Traditional deck uses ExtraBold (puhuiti-700t, 10-14)
  return new Response(d.hant ? toHant(html) : html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": ans ? "private, no-store" : "public, max-age=300", "x-robots-tag": "noindex",
    ...ans ? { "referrer-policy": "no-referrer" } : {},
    "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; font-src 'self'${localOrigin ? "" : " https://instagent.network"}; img-src 'self' data:; script-src 'nonce-${nonce}';${ans ? " connect-src 'self';" : ""} base-uri 'none'; form-action 'none'` } });
}

function deckAnswerBar(zh, nonce) {
  const L = (act) => cardOptLabel(act, zh), ok = zh ? "收到" : "Got it", err = zh ? "没有发出去，再点一次试试。" : "That didn't go through. Try again.";
  return `<style>.ans{max-width:400px;margin:0 auto;padding:4px 16px 20px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.ans button{flex:1 1 0;min-width:88px;min-height:44px;font:600 16px/1.2 system-ui,-apple-system,"PingFang SC",sans-serif;border-radius:10px;border:1px solid var(--page-line,#e2e6ec);background:var(--page-accent-bg,#edf3ff);color:var(--page-accent,#2767d9);cursor:pointer}
.ans button.pri{background:var(--page-accent,#2767d9);border-color:var(--page-accent,#2767d9);color:#fff}
.ans button:disabled{opacity:.5;cursor:default}.ans button:focus-visible{outline:3px solid var(--page-accent,#2767d9);outline-offset:2px}
.ans .msg{flex-basis:100%;margin:4px 0 0;font:15px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif;color:inherit;white-space:pre-wrap;text-align:left}
.ans .msg:empty{display:none}</style>
<div class="ans" role="group" aria-label="${zh ? "回复这张卡片" : "Answer this card"}">${CARD_OPT.map(([, act], i) => `<button type="button" data-a="${act}"${i ? "" : ' class="pri"'}>${L(act)}</button>`).join("")}<p class="msg" role="status" aria-live="polite"></p></div>
<script nonce="${nonce}">(()=>{const b=document.querySelector(".ans"),o=b.querySelector(".msg"),bs=[...b.querySelectorAll("button")],a=new URLSearchParams(location.search).get("a");b.addEventListener("click",async(e)=>{const x=e.target.closest("button[data-a]");if(!x||!a)return;bs.forEach((y)=>y.disabled=true);let j=null;try{const r=await fetch(location.pathname.replace(/\/$/,"")+"/answer",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({a,act:x.dataset.a})});j=await r.json().catch(()=>null);if(r.ok&&j&&j.ok){bs.forEach((y)=>y.remove());o.textContent=j.text||${JSON.stringify(ok)};return}}catch(_){}o.textContent=(j&&j.text)||${JSON.stringify(err)};if(!(j&&j.done))bs.forEach((y)=>y.disabled=false)})})()</script>`;
}
