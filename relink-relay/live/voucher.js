// Codes for a drink at the Hilton's lobby bar (11-05, the user and the hotel; each person their own code, no pairs needed): 100 made ahead; a person's first connection card from
// now on carries one in its top-right corner, and every card after it the same one (11-06), each person their own, one code one drink; the hotel's staff look a code
// up on their page and redeem it once, and see how many went and when. At ALERT redeemed the page says to call the user
// (the hotel holds 5000 on account and tells them at the 45th: add money or stop).
export const VOUCHER = { N: 100, LEN: 3, ALPHA: "23456789ABCDEFGHJKMNPQRSTUVWXYZ", ALERT: 45 };

export function makeCodes(n = VOUCHER.N, rnd = (k) => crypto.getRandomValues(new Uint8Array(k))) {
  const out = new Set();
  while (out.size < n) out.add([...rnd(VOUCHER.LEN)].map((b) => VOUCHER.ALPHA[b % VOUCHER.ALPHA.length]).join(""));
  return [...out];
}
export const normCode = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

// the corner of the connection card (conncard.js): a coffee, a cola and a beer drawn small, one over each of the code's
// three letters (the user: "饮料和三个字母对齐"), then the bar's name and when, as wide as they are (11-05, the user: "卡上的字改成沪江 88 饮品码…加一下剪影")
// the Hilton's lobby bar, its first floor (the user: "希尔顿一层，就希尔顿大堂吧")
export const VOUCHER_NAME = { zh: "希尔顿大堂吧 · 饮品码", en: "HILTON LOBBY BAR" };
// when to go (11-05, the user: "请于今日14:00-19:00前往兑换")
export const VOUCHER_WHEN = { zh: "请于今日14:00-19:00前往兑换", en: "Redeem today 14:00–19:00" };
const DRINKS = [
  // coffee: a cup, its handle and steam
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h12v5.5A4.5 4.5 0 0 1 11.5 20h-3A4.5 4.5 0 0 1 4 15.5z" fill="currentColor"/><path d="M16 11.5h1.5a2.5 2.5 0 0 1 0 5H16" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 3.5c-1 1.2 1 2 0 3.3M12 3.5c-1 1.2 1 2 0 3.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  // cola: a bottle
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2h4v2.5c0 1.3 2.5 2.4 2.5 5V20a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2V9.5c0-2.6 2.5-3.7 2.5-5z" fill="currentColor"/><path d="M7.5 12.5h9v4h-9z" fill="var(--vband)"/></svg>`,
  // beer: a mug with its foam
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 8h10.5v11.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2z" fill="currentColor"/><path d="M15 10.5h1.8a2.2 2.2 0 0 1 2.2 2.2v2.6a2.2 2.2 0 0 1-2.2 2.2H15" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="6.5" cy="6.5" r="2.4" fill="currentColor"/><circle cx="10" cy="5.4" r="2.8" fill="currentColor"/><circle cx="13.3" cy="6.6" r="2.2" fill="currentColor"/></svg>`,
];
export function voucherBadge(code, light, zh) {
  if (!code) return "";
  const fg = light ? "#1d2124" : "#f2f1ee";
  return `<style>.vcode{position:absolute;top:18px;right:18px;z-index:3;padding:10px 14px 10px;border-radius:14px;text-align:center;--vband:${light ? "rgba(255,255,255,.85)" : "#2a2b2e"};
 background:${light ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.12)"};backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);border:1px solid ${light ? "rgba(29,33,36,.12)" : "rgba(242,241,238,.22)"};color:${fg}}
.vcode .in{width:124px}
.vcode small{display:block;font:500 10px/13px Geist,PuHuiTi,sans-serif;opacity:.7;margin-top:4px;white-space:nowrap;text-align:center}
.vcode.zh small,.vcode.zh .wh{text-align:justify;text-align-last:justify}.vcode.en small{letter-spacing:.16em;margin-right:-.16em}.vcode.en .wh{letter-spacing:0}
.vcode b{display:grid;grid-template-columns:repeat(3,1fr);justify-items:center;font:700 40px/42px Geist,sans-serif}
.vcode .dr{display:grid;grid-template-columns:repeat(3,1fr);justify-items:center;margin-bottom:4px;opacity:.7}.vcode .dr svg{width:16px;height:16px;display:block}
.vcode .wh{margin-top:1px;font:400 9px/12px Geist,PuHuiTi,sans-serif;opacity:.7;white-space:nowrap;text-align:center}</style>
<div class="vcode ${zh ? "zh" : "en"}"><div class="in"><div class="dr">${DRINKS.join("")}</div><b>${[...String(code).replace(/[^A-Z0-9]/g, "")].map((c) => `<span>${c}</span>`).join("")}</b><small>${zh ? VOUCHER_NAME.zh : VOUCHER_NAME.en}</small><div class="wh">${zh ? VOUCHER_WHEN.zh : VOUCHER_WHEN.en}</div></div></div>`;
}

// the staff page: a code in, its state, 核销; the count and the latest redeemed with their time
// pin: the short address (aie.and.bot/code) asks the staff's 口令 once, kept on that phone (11-06, the user: "网址…简单一点")
// sample: a connection card's page with a code (conncard.js), shown under the counts so the staff know what to look for
export function voucherStaffPage(base, pin = false, sample = "") {
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>希尔顿大堂吧饮品码核销</title><style>
:root{--bg:#f4f3ef;--fg:#1d2124;--mute:rgba(29,33,36,.55);--line:rgba(29,33,36,.12);--card:#fff;--ok:#2f8f5b;--bad:#c0392b}
@media (prefers-color-scheme:dark){:root{--bg:#111214;--fg:#f2f1ee;--mute:rgba(242,241,238,.55);--line:rgba(242,241,238,.14);--card:#1b1c1f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 -apple-system,"PingFang SC",sans-serif}
main{max-width:480px;margin:0 auto;padding:20px 16px 40px}h1{font-size:20px;margin:0 0 16px}
.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:14px}
form{display:flex;gap:8px}input{flex:1;min-width:0;font:700 28px/1 ui-monospace,Menlo,monospace;letter-spacing:.2em;text-transform:uppercase;padding:12px;border:1px solid var(--line);border-radius:10px;background:transparent;color:var(--fg)}
button{font:600 16px/1 inherit;padding:0 18px;border:0;border-radius:10px;background:var(--fg);color:var(--bg);cursor:pointer}
button.go{width:100%;height:52px;margin-top:12px;background:var(--ok);color:#fff;font-size:18px}button.go:disabled{background:#9aa0a6;opacity:.55;cursor:not-allowed}
.st{font-size:18px;font-weight:600}.ok{color:var(--ok)}.bad{color:var(--bad)}.mute{color:var(--mute);font-size:14px}
.nums{display:flex;gap:10px}.nums div{flex:1;text-align:center}.nums b{display:block;font-size:28px}
.alert{background:#fff4d6;color:#7a5600;border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:14px}
ol{margin:0;padding-left:20px;font-size:14px}li{margin:2px 0}
.how b{display:block;font-size:16px;margin-bottom:6px}.how p{margin:0 0 6px;font-size:14px;line-height:1.6}.how .dk{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 2px}.how .dk span{border:1px solid var(--line);border-radius:999px;padding:3px 10px;font-size:14px}
.smp{position:relative;width:100%;aspect-ratio:400/470;overflow:hidden;border-radius:12px;margin-top:10px}.smp iframe{position:absolute;left:0;top:0;width:400px;height:470px;border:0;transform-origin:0 0}
</style></head><body><main><h1>希尔顿大堂吧饮品码核销</h1>
<div class="box" id="pinbox" style="display:none"><div class="mute" style="margin-bottom:8px">请输入核销口令（只需输入一次）</div><form id="pf"><input id="pin" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="口令" aria-label="口令"><button>进入</button></form><div id="pe" class="bad" style="margin-top:8px"></div></div>
<div id="main">
<div id="alert"></div>
<div class="box"><form id="f"><input id="c" maxlength="3" autocomplete="off" autocapitalize="characters" placeholder="码" aria-label="码"><button>查看</button></form><div id="r" style="margin-top:12px;min-height:26px"></div><button class="go" id="go" disabled>核销</button></div>
<div class="box"><div class="nums"><div><b id="used">–</b><span class="mute">已核销</span></div><div><b id="given">–</b><span class="mute">已发出</span></div><div><b id="left">–</b><span class="mute">还没核销</span></div></div></div>
<div class="box"><div class="mute" style="margin-bottom:6px">最近核销</div><ol id="log"></ol></div>
<div class="box how"><b>怎么核销</b><p>客人出示 a network 的连接卡片，码在卡片右上角（三位字母或数字）。一个人验一个码，可以在下面这些饮品里任选一杯：</p><div class="dk"><span>拿铁</span><span>美式</span><span>软饮</span><span>啤酒</span></div>${sample ? `<div class="mute" style="margin-top:10px">卡片样子（示例，码是 H4Q）</div><div class="smp"><iframe id="smp" srcdoc="${sample.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" scrolling="no" tabindex="-1"></iframe></div>` : ""}</div></div>
<script>
const B=${JSON.stringify(base)},PIN=${pin ? "true" : "false"};const $=(i)=>document.getElementById(i);
const kp=()=>{try{return localStorage.getItem("vpin")||""}catch(e){return ""}};
async function api(path,o){const r=await fetch(B+path,{...o||{},headers:PIN?{"x-pin":kp()}:{}});if(r.status===401||r.status===429){ask(r.status===429?"错误次数太多，请一小时后再试":kp()?"口令不对":"");throw new Error("pin")}return r.json();}
function ask(msg){$("main").style.display="none";$("pinbox").style.display="";$("pe").textContent=msg||"";}
$("pf").onsubmit=(e)=>{e.preventDefault();try{localStorage.setItem("vpin",$("pin").value.trim())}catch(x){}$("pinbox").style.display="none";$("main").style.display="";stats();};
const t=(ms)=>new Date(ms).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
async function stats(){try{const s=await api("/stats");$("used").textContent=s.used;$("given").textContent=s.given;$("left").textContent=s.given-s.used;
$("log").innerHTML=(s.recent||[]).map((x)=>"<li><b>"+x.code+"</b> · "+t(x.usedAt)+"</li>").join("")||"<span class=mute>还没有</span>";
$("alert").innerHTML=s.used>=s.alert?'<div class="alert">已核销 '+s.used+' 个，已到约定的 '+s.alert+' 个，请先联系主办方确认加钱还是停止。</div>':"";}catch(e){}}
async function look(code){try{show(await api("/c/"+encodeURIComponent(code)));}catch(e){}}
let cur=null;
function show(r){const el=$("r"),g=$("go");cur=r.state==="given"?r.code:null;g.disabled=!cur;
if(r.state==="given")el.innerHTML='<div class="st ok">可用 · '+r.code+'</div>';
else if(r.state==="used")el.innerHTML='<div class="st bad">已核销 · '+r.code+'</div><div class="mute">核销时间 '+t(r.usedAt)+'</div>';
else el.innerHTML='<div class="st bad">无效的码</div><div class="mute">没有发出过这个码，请让对方再看一下卡片</div>';}
$("go").onclick=async()=>{if(!cur)return;const g=$("go");g.disabled=true;try{show(await api("/c/"+cur,{method:"POST"}));stats();}catch(e){}};
$("c").oninput=()=>{cur=null;$("go").disabled=true;$("r").innerHTML="";};
$("f").onsubmit=(e)=>{e.preventDefault();const v=$("c").value.trim();if(v)look(v);};
stats();setInterval(stats,30000);
const fit=()=>{const f=$("smp");if(f)f.style.transform="scale("+(f.parentNode.clientWidth/400)+")";};fit();addEventListener("resize",fit);
</script></main></body></html>`;
}
