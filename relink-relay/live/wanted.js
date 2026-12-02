// A page for someone many people want to meet (11-05, the user: preset speakers first; "每个人都有一个链接和一个码"):
// aie.and.bot/d/m/<CODE>, the code their speaker link already carries (code:<CODE>). It shows who wants to meet them,
// three at a time with the rest a tap away, each card with 同意 / 不同意; everyone on it already said they want to, so
// 同意 connects them at once (both can write, both get the connection card). Below, one common IM to bind, with the code
// to send; the web keeps working as now, and once bound, what connected people send goes to the IM.

export const WANTED_SHOW = 3;

const T = {
  zh: { many: (n) => `${n} 位参会者想认识你`, lead: "他们都已经说了想认识你。点「同意」就接通，可以直接互相发消息。", yes: "同意", no: "不同意", more: (n) => `还有 ${n} 位想认识你 · 展开`,
    open: "已接通", declined: "已拒绝", card: "推荐卡上点了想认识", knock: "直接发了认识请求", both: "推荐卡上点了想认识，也发了请求", none: "还没有资料，只留了请求",
    im: "选一个常用 IM 接收他们的消息", send: (c) => `打开后发送这个码：${c}`, copy: "复制", copied: "已复制", web: "网页 · 飞书 · 钉钉",
    imNote: "不绑也能在这个网页里收；绑了之后，接通的人发给你的话、留的联系方式都会到你的 IM 里。", fail: "没成功，再点一次试试", empty: "现在还没有新的人在等你回复。", contact: "联系方式" },
  en: { many: (n) => n === 1 ? "1 person at AIE Shanghai wants to meet you" : `${n} people at AIE Shanghai want to meet you`, lead: "They have all said they'd like to meet you. Tap Accept and you're connected: you can message each other directly.", yes: "Accept", no: "Decline", more: (n) => `${n} more ${n === 1 ? "wants" : "want"} to meet you · show`,
    open: "Connected", declined: "Declined", card: "Said yes on a suggestion", knock: "Sent a request", both: "Said yes on a suggestion and sent a request", none: "No details yet, only a request",
    im: "Pick an app to get their messages", send: (c) => `Then send this code: ${c}`, copy: "Copy", copied: "Copied", web: "Web · Feishu · DingTalk",
    imNote: "You can keep receiving on this page; once an app is connected, what connected people send you, including any contact they share, goes there.", fail: "That didn't work, try again", empty: "Nobody new is waiting for your answer right now.", contact: "Contact" },
};
const PAL = ["#5f7fa3", "#b0704f", "#8a76a6", "#5e8f7a", "#9a8a5c", "#a8707a", "#4f8aa0", "#a0784f"];
const col = (s) => PAL[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % PAL.length];
const paper = (h) => "rgb(" + [1, 3, 5].map((i, k) => Math.round([251, 250, 246][k] * 0.82 + parseInt(h.slice(i, i + 2), 16) * 0.18)).join(",") + ")";

// d: {zh, code, sp: {name, org, talk, photo}, seekers: [{key, name, aff, handle, text, how: ["card"|"knock"], state, av, contact}], wechat}
export function wantedPage(d) {
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const L = d.zh ? T.zh : T.en, s = d.seekers || [], open = s.filter((x) => x.state !== "declined");
  const card = (p, i) => {
    const c = col(p.name || p.key), how = p.how.length > 1 ? L.both : p.how[0] === "knock" ? L.knock : L.card;
    const sub = [p.aff, p.handle ? `@${p.handle}` : ""].filter(Boolean).join(" · ");
    const face = p.av ? `<i style="background:url(${p.av}) center/cover"></i>` : `<i style="background:${c}">${esc(String(p.name || "?").trim()[0] || "?")}</i>`;
    const done = p.state === "open" ? `<div class="st ok">${L.open}</div>` : p.state === "declined" ? `<div class="st">${L.declined}</div>` : `<div class="opt"><button data-a="yes">${L.yes}</button><button data-a="no">${L.no}</button></div>`;
    return `<div class="pc${i >= WANTED_SHOW ? " later" : ""}" data-k="${esc(p.key)}" style="background:${paper(c)}"><div class="pch">${face}<span><b>${esc(p.name)}</b><small>${esc(sub)}</small></span></div>
<p>${p.text ? esc(p.text) : `<span class="mu">${L.none}</span>`}</p>${p.contact ? `<p class="ct">${L.contact}: ${esc(p.contact)}</p>` : ""}<div class="tag">${how}</div>${done}</div>`;
  };
  const rest = s.length - WANTED_SHOW;
  const sp = d.sp || {};
  return `<!doctype html><html lang="${d.zh ? "zh" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(sp.name)} · ${esc(L.many(open.length))}</title>
<meta property="og:title" content="${esc(L.many(open.length))}"><meta property="og:description" content="${esc(sp.name)} · AIE Shanghai"><style>
*{box-sizing:border-box}body{margin:0;background:#f4f3ef;color:#1d2124;font:14px/1.6 -apple-system,"PingFang SC",system-ui,sans-serif}
main{max-width:460px;margin:0 auto;padding:22px 16px 48px}.mu{color:#666}
.top{display:flex;gap:12px;align-items:center}.top img,.ini{width:56px;height:56px;border-radius:50%;object-fit:cover;flex:none}.ini{display:flex;align-items:center;justify-content:center;background:#ddd;font-style:normal;font-weight:600;font-size:20px}
.top b{display:block;font-size:18px}.top small{display:block;color:#666;font-size:12.5px}.top span.n{color:#E5342A;font-weight:600}
.lead{color:#555;font-size:13.5px;margin:14px 0 8px}
.pc{border-radius:14px;padding:12px 14px;margin:10px 0;border:1px solid rgba(0,0,0,.05)}.pc.later{display:none}.showall .pc.later{display:block}
.pch{display:flex;gap:10px;align-items:center}.pch i{width:34px;height:34px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-style:normal;font-weight:600;flex:none}.pch b{display:block}.pch small{color:#666;font-size:12px}
.pc p{margin:6px 0;font-size:13px;line-height:1.55;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.pc p.ct{-webkit-line-clamp:2;font-weight:600}
.tag{display:inline-block;font-size:11.5px;padding:1px 8px;border-radius:999px;background:rgba(29,33,36,.07)}
.opt{display:flex;gap:8px;margin-top:10px}.opt button{flex:1;padding:8px 0;border-radius:8px;background:#fff;border:1px solid #dcdfe3;font:500 14px/20px inherit;color:#2767d9;cursor:pointer}.opt button[data-a=yes]{background:#2767d9;color:#fff;border-color:#2767d9}.opt button:disabled{opacity:.5}
.st{margin-top:10px;font-weight:600;color:#666}.st.ok{color:#1a7f37}
.more{width:100%;text-align:center;color:#2767d9;font-size:13.5px;padding:9px;border:1px dashed #cfd3d8;border-radius:12px;background:none;cursor:pointer}.showall .more{display:none}
.im{margin-top:18px;padding-top:14px;border-top:1px solid #e0ded8}.im h3{margin:0 0 10px;font-size:15px}.im .row{display:flex;flex-wrap:wrap;gap:8px}
.im a,.im button.ch{padding:8px 14px;border-radius:999px;background:#1d2124;color:#fff;font-size:13px;text-decoration:none;border:0;cursor:pointer}
.code{display:flex;align-items:center;gap:8px;margin:12px 0 0;font-size:13px}.code b{font:600 16px ui-monospace,Menlo,monospace;letter-spacing:.08em}.code button{padding:4px 10px;border-radius:6px;border:1px solid #cfd3d8;background:#fff;cursor:pointer}
.imn{color:#666;font-size:12px;margin:10px 0 0}
</style></head><body><main id="m">
<div class="top">${sp.photo ? `<img src="${esc(sp.photo)}" alt="">` : `<i class="ini">${esc(String(sp.name || "?")[0])}</i>`}<div><b>${esc(sp.name)}</b>${sp.org || sp.talk ? `<small>${esc([sp.org, sp.talk].filter(Boolean).join(" · "))}</small>` : ""}<span class="n">${esc(L.many(open.length))}</span></div></div>
${s.length ? `<p class="lead">${L.lead}</p>${s.map(card).join("")}${rest > 0 ? `<button class="more" id="more">${L.more(rest)}</button>` : ""}` : `<p class="lead">${L.empty}</p>`}
<div class="im"><h3>${L.im}</h3><div class="row"><a href="${esc(d.wechat)}" target="_blank" rel="noopener">${d.zh ? "微信" : "WeChat"}</a><button class="ch" data-ch="whatsapp">WhatsApp</button><button class="ch" data-ch="sms">iMessage</button><a href="https://aie.and.bot/s/${esc(d.code)}">${L.web}</a></div>
<div class="code">${esc(L.send(d.code)).replace(esc(d.code), `<b>${esc(d.code)}</b>`)}<button id="cp">${L.copy}</button></div><p class="imn">${L.imNote}</p></div>
</main><script>
(function(){var C=${JSON.stringify(d.code)},L=${JSON.stringify({ copied: L.copied, fail: L.fail, open: L.open, declined: L.declined })};
var m=document.getElementById('more');if(m)m.onclick=function(){document.getElementById('m').classList.add('showall')};
document.getElementById('cp').onclick=function(e){try{navigator.clipboard.writeText(C);e.target.textContent=L.copied}catch(x){}};
document.querySelectorAll('.pc .opt button').forEach(function(b){b.onclick=function(){var pc=b.closest('.pc'),bs=pc.querySelectorAll('button');bs.forEach(function(x){x.disabled=true});
fetch(location.pathname+'/answer',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({k:pc.dataset.k,a:b.dataset.a})}).then(function(r){return r.json()}).then(function(j){
if(!j.ok)throw 0;var o=pc.querySelector('.opt'),t=document.createElement('div');t.className='st'+(j.state==='open'?' ok':'');t.textContent=j.state==='open'?L.open:L.declined;o.replaceWith(t)}).catch(function(){bs.forEach(function(x){x.disabled=false});b.textContent=L.fail})}});
document.querySelectorAll('button.ch').forEach(function(b){b.onclick=function(){fetch('/api/optin?channel='+b.dataset.ch+'&code='+C).then(function(r){return r.json()}).then(function(j){
var body=encodeURIComponent(j.body||C),n=String(j.phone||'').replace(/[^0-9+]/g,'');location.href=b.dataset.ch==='whatsapp'?'https://wa.me/'+n.replace('+','')+'?text='+body:'sms:'+n+'&body='+body})}});
})();</script></body></html>`;
}

// The message to send each of them, and the page it is copied from (/ops/wanted#t=<token>; 11-05, the user: "我可能就发
// 一个网页给他…部署到一个项目的这个地址里"). The line is the user's: the community app, how many left a note, a name or
// two with what they do ("括号就打在机构和职业上"; only when known), "你如果有空可以看看", any app reaches them.
// desc: {name: [zh, en]}, what each one does, from their own material.
export function wantedMessages(rec, seekers, desc, code) {
  const link = `https://aie.and.bot/s/${code}?m`, wait = (seekers || []).filter((s) => s.state === "wait"), n = wait.length;
  const pick = [];
  for (const s of [...wait].filter((s) => !/^(参会者|An attendee)/.test(s.name)).sort((a, b) => !desc[a.name] - !desc[b.name])) {
    if (desc[s.name] && pick.some((p) => desc[p.name]?.[0] === desc[s.name][0])) continue;
    pick.push(s);
    if (pick.length === 2) break;
  }
  const nm = String(rec.name || ""), zf = /[㐀-鿿]/.test(nm) ? nm.split(/[\s（(]/)[0] : nm.split(/\s/)[0], ef = (nm.replace(/^[^A-Za-z]*/, "").split(/\s/)[0]) || nm;
  const zw = pick.map((s) => s.name + (desc[s.name] ? `（${desc[s.name][0]}）` : "")).join("、"), ew = pick.map((s) => s.name + (desc[s.name] ? ` (${desc[s.name][1]})` : "")).join(" and ");
  const zh = `${zf}你好！我们这次 AIE shanghai 社区的开发者共创了一个小应用。这两天上面已经有 ${n} 个人给你留言，想认识你${pick.length ? n > 1 ? `，包括 ${zw}` : `：${zw}` : ""}。你如果有空可以看看：${link}\n不管他们在哪个 IM 里面，你都可以很方便地用自己最习惯的 IM 去和他们沟通。`;
  const en = `Hi ${ef}! Developers in the AIE shanghai community built a small app together. Over the two days, ${n} ${n === 1 ? "person" : "people"} on it left you a note saying they'd like to meet you${pick.length ? n > 1 ? `, including ${ew}` : `: ${ew}` : ""}. Have a look when you have a moment: ${link}\nWhichever messaging app they're on, you can talk to them from the one you use most.`;
  return { n, link, preview: `${link}&preview`, zh, en, waiting: wait.map((s) => s.name) };
}

export const WANTED_OPS_PAGE = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>讲者链接与文案</title><style>
:root{--bg:#f4f3ef;--card:#fff;--ink:#1d2124;--mu:#666;--ln:#e0ded8;--warn:#fff7e6;--wl:#f0d9a8}
@media(prefers-color-scheme:dark){:root{--bg:#161616;--card:#1f1f1f;--ink:#eee;--mu:#9a9a9a;--ln:#333;--warn:#2a2416;--wl:#5a4a20}}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.6 -apple-system,"PingFang SC",sans-serif}main{max-width:1100px;margin:0 auto;padding:24px 16px 60px}
h1{font-size:21px;margin:0 0 4px}.mu{color:var(--mu)}section{background:var(--card);border:1px solid var(--ln);border-radius:12px;padding:14px 18px;margin:14px 0}
h3{margin:0;font-size:17px}h3 span{font-weight:400;color:var(--mu);font-size:13px}.l{margin:6px 0;word-break:break-all}.l a,.l code{font:13px ui-monospace,Menlo,monospace}
.g{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:760px){.g{grid-template-columns:1fr}}.k{margin:6px 0 2px;font-size:12px;color:var(--mu)}
pre{white-space:pre-wrap;font:13.5px/1.6 inherit;background:var(--bg);border-radius:8px;padding:10px 12px;margin:0 0 6px}button{padding:4px 10px;border-radius:6px;border:1px solid var(--ln);background:var(--card);color:var(--ink);cursor:pointer;font-size:12.5px}
.who{font-size:12.5px;color:var(--mu);margin:8px 0 0}.box{background:var(--warn);border:1px solid var(--wl);border-radius:10px;padding:10px 14px;margin:12px 0}
</style></head><body><main><h1>被很多人找的讲者 · 链接与文案</h1><p class="mu" id="st">读取中…</p>
<div class="box"><b>只用「预览」链接自己看。</b>「发给讲者的链接」点开只是看，什么都不会改；但从那里跳进某个 IM 之后，讲者的 bot 就归那个 IM 账号，所以<b>只发给讲者本人</b>，不要发到群里。名单和人数是实时的：被人找、还没认领的讲者都在这里（11-06 补上了今天新被找的），文案按"这两天"写。</div>
<div id="list"></div></main><script>
(function(){var TOK='';var m=location.hash.match(/t=([A-Za-z0-9_-]{16,})/);if(m){TOK=m[1];try{localStorage.setItem('ops:wanted',TOK)}catch(e){}history.replaceState(null,'',location.pathname)}else{try{TOK=localStorage.getItem('ops:wanted')||''}catch(e){}}
var esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
fetch('/ops/api/wanted',{headers:{'x-ops-token':TOK}}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(d){
document.getElementById('st').textContent=d.people.length+' 位 · 人数是现在实时的';
document.getElementById('list').innerHTML=d.people.map(function(p){var mm=p.msg;return '<section><h3>'+esc(p.name)+' <span>'+mm.n+' 位在等</span></h3>'
+'<p class="l">预览（不会改动任何东西）：<a href="'+esc(mm.preview)+'" target="_blank">'+esc(mm.preview)+'</a></p>'
+'<p class="l">发给讲者的链接：<code>'+esc(mm.link)+'</code> <button data-c="'+esc(mm.link)+'">复制链接</button></p>'
+'<div class="g"><div><p class="k">中文'+(p.zh===true?'（建议用这条）':'')+'</p><pre>'+esc(mm.zh)+'</pre><button data-c="'+esc(mm.zh)+'">复制中文</button></div>'
+'<div><p class="k">English'+(p.zh===false?'（建议用这条）':'')+'</p><pre>'+esc(mm.en)+'</pre><button data-c="'+esc(mm.en)+'">Copy English</button></div></div>'
+'<p class="who">在等的人：'+esc(mm.waiting.join('、'))+'</p></section>'}).join('');
}).catch(function(e){document.getElementById('st').textContent=String(e.message)==='401'?'这个链接没有权限，请用带 #t= 的完整链接打开。':'没读到，刷新一下。'})
document.addEventListener('click',function(e){var b=e.target.closest('button[data-c]');if(!b)return;navigator.clipboard.writeText(b.dataset.c).then(function(){var t=b.textContent;b.textContent='已复制';setTimeout(function(){b.textContent=t},1200)})})})();
</script></body></html>`;
