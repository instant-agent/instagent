// neu.rip's live board (11-30, the user: "参考一下 AIE 当时 Livehouse 的维度…把 neu.rip 的 feed 也做一个类似的，但因为用户量
//会更大，要做一个更好的东西…现在我们的东西就不要写在 Livehouse 里面了…切开一下"): Livehouse's measures for one node,
// read from the totals pulse.js keeps as rows come in (pulse_hour, pulse_person), so the counts cost the same at
// 500 people and at 15,000; only the few rare kinds (matching, connections, bots, opens) and the newest messages are
// read row by row, inside the window and the node's index. The invitation funnel comes from neurip-mail.
import { pulseInit, PULSE_AIE, HEAD, TOKEN_JS, KEY_BOX } from "./pulse.js";

export const NEURIP_NODE = "neurips-2026";

const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

export function pulseBoard(sql, { node = NEURIP_NODE, from = 0, now = Date.now() } = {}) {
  pulseInit(sql);
  const all = (q, ...a) => sql.exec(q, ...a).toArray(), one = (q, ...a) => all(q, ...a)[0] || {};
  const n = node === PULSE_AIE ? PULSE_AIE : node, f = Math.max(0, +from || 0), h0 = Math.floor(f / 36e5), hn = Math.floor(now / 36e5);
  const kinds = Object.fromEntries(all("SELECT kind, SUM(n) AS n FROM pulse_hour WHERE node = ? AND h >= ? GROUP BY kind", n, h0).map((r) => [r.kind, r.n]));
  // people: anyone who wrote, tapped, answered a card, opened the chat or joined in the window; new = first seen in it
  const P = one(`SELECT COUNT(*) AS people, SUM(first_at >= ?) AS fresh, SUM(joined) AS joined FROM pulse_person WHERE node = ? AND last_at >= ?`, f, n, f);
  // turns a person, on the web and in the apps: messages and taps over the people who made them in the window
  const T = all(`SELECT ch = 'web' AS web, SUM(n) AS m FROM pulse_hour WHERE node = ? AND h >= ? AND kind IN ('msg', 'tap') GROUP BY 1`, n, h0);
  const Pc = all(`SELECT ch, COUNT(*) AS people, SUM(first_at >= ?) AS fresh, SUM(joined) AS joined FROM pulse_person WHERE node = ? AND last_at >= ? GROUP BY ch`, f, n, f);
  const Mc = Object.fromEntries(all(`SELECT ch, SUM(n) AS m FROM pulse_hour WHERE node = ? AND h >= ? AND kind = 'msg' GROUP BY ch`, n, h0).map((r) => [r.ch, r.m]));
  const Tc = Object.fromEntries(all(`SELECT ch, SUM(n) AS m FROM pulse_hour WHERE node = ? AND h >= ? AND kind IN ('msg', 'tap') GROUP BY ch`, n, h0).map((r) => [r.ch, r.m]));
  const chans = Pc.map((r) => ({ ch: r.ch || "?", people: r.people, fresh: r.fresh || 0, joined: r.joined || 0, msgs: Mc[r.ch] || 0, turns: Tc[r.ch] || 0 })).sort((a, b) => b.people - a.people);
  const webP = Pc.filter((r) => r.ch === "web").reduce((s, r) => s + r.people, 0), imP = Pc.filter((r) => r.ch !== "web").reduce((s, r) => s + r.people, 0);
  const webT = T.find((r) => r.web)?.m || 0, imT = T.find((r) => !r.web)?.m || 0;
  // the last 48 hours, messages and new people an hour
  const hours = Array.from({ length: 48 }, (_, i) => ({ h: (hn - 47 + i) * 36e5, msg: 0, fresh: 0 }));
  for (const r of all("SELECT h, SUM(n) AS n FROM pulse_hour WHERE node = ? AND kind = 'msg' AND h > ? GROUP BY h", n, hn - 48)) { const x = hours[r.h - (hn - 47)]; if (x) x.msg = r.n; }
  for (const r of all("SELECT first_at / 3600000 AS h, COUNT(*) AS n FROM pulse_person WHERE node = ? AND first_at > ? GROUP BY 1", n, (hn - 47) * 36e5)) { const x = hours[r.h - (hn - 47)]; if (x) x.fresh = r.n; }
  // the rare kinds, row by row
  const rows = (kinds, lim = 5000) => all(`SELECT at, kind, who, d FROM pulse WHERE node = ? AND at >= ? AND kind IN (${kinds.map(() => "?").join(", ")}) ORDER BY id DESC LIMIT ?`, n, f, ...kinds, lim)
    .map((r) => { let d = {}; try { d = JSON.parse(r.d || "{}"); } catch {} return { ...d, at: r.at, kind: r.kind, who: r.who }; });
  const rare = rows(["match", "room", "conn", "bot", "card"]);
  const match = rare.filter((r) => r.kind === "match" || r.kind === "room"), conn = rare.filter((r) => r.kind === "conn");
  const knocks = conn.filter((r) => r.what === "knock").length, opened = conn.filter((r) => r.what === "open").length, mutual = conn.filter((r) => r.what === "open" && r.mutual).length;
  const bots = { built: rare.filter((r) => r.kind === "bot" && r.what === "built").length, listed: rare.filter((r) => r.kind === "bot" && r.what === "listed").length };
  const cards = rare.filter((r) => r.kind === "card").reduce((o, r) => (o[r.act || "?"] = (o[r.act || "?"] || 0) + 1, o), {});
  // speed: how long a turn took, on the web (tool rows) and in the apps (reply rows), over the newest 3,000 of each
  const ms = (k) => all("SELECT json_extract(d, '$.ms') AS ms FROM pulse WHERE node = ? AND at >= ? AND kind = ? ORDER BY id DESC LIMIT 3000", n, f, k).map((r) => +r.ms).filter((x) => x > 0);
  const tw = ms("tool"), rp = ms("reply");
  const speed = { turns: tw.length, p50: pct(tw, .5), p95: pct(tw, .95), im: rp.length, im50: pct(rp, .5), im95: pct(rp, .95) };
  // what they ask: the newest 600 messages, the same words said more than once first
  const said = all("SELECT at, who, json_extract(d, '$.text') AS text FROM pulse WHERE node = ? AND at >= ? AND kind = 'msg' ORDER BY id DESC LIMIT 600", n, f).filter((r) => r.text);
  const same = {};
  for (const r of said) { const k = String(r.text).toLowerCase().replace(/[\s\p{P}]+/gu, " ").trim(); if (!k) continue; (same[k] ||= { text: r.text, n: 0, who: new Set(), at: r.at }).n++; same[k].who.add(r.who); }
  const asked = Object.values(same).filter((x) => x.who.size > 1).sort((a, b) => b.who.size - a.who.size || b.n - a.n).slice(0, 20).map((x) => ({ text: x.text, people: x.who.size, n: x.n, at: x.at }));
  // what they open: papers, posters, sessions and lists (the relay's /opened)
  const op = {};
  for (const r of rows(["open"], 3000)) { const k = `${r.what || r.item || ""}|${r.id || r.ref || r.title || ""}`; (op[k] ||= { kind: r.what || r.item || "", title: r.title || r.id || r.ref || "", n: 0, who: new Set() }).n++; op[k].who.add(r.who); }
  const opens = Object.values(op).sort((a, b) => b.who.size - a.who.size || b.n - a.n).slice(0, 20).map((x) => ({ kind: x.kind, title: x.title, people: x.who.size, n: x.n }));
  const errs = all("SELECT json_extract(d, '$.where') AS w, COUNT(*) AS n FROM pulse WHERE node = ? AND at >= ? AND kind = 'err' GROUP BY 1 ORDER BY 2 DESC LIMIT 10", n, f);
  return {
    node: n, from: f, now, kinds, hours, chans, speed, asked, opens, errs, cards, bots,
    metrics: { people: P.people || 0, fresh: P.fresh || 0, joined: P.joined || 0, talkers: one("SELECT COUNT(*) AS n FROM pulse_person WHERE node = ? AND last_at >= ? AND msgs > 0", n, f).n || 0,
      msgs: kinds.msg || 0, taps: kinds.tap || 0, attempts: match.length, proposed: match.reduce((s, r) => s + (+r.proposed || 0), 0), knocks, opened, mutual,
      web: { people: webP, turns: webT }, im: { people: imP, turns: imT }, errors: kinds.err || 0 },
  };
}

// the invitations, by batch: neurip-mail's funnel, and the same steps by group, tier, city and wave
export async function neuripMail(env) {
  if (!env.NEURIP_MAIL_KEY) return { error: "no key" };
  const get = (p) => fetch(`https://mail.neu.rip${p}`, { headers: { authorization: `Bearer ${env.NEURIP_MAIL_KEY}` } }).then((r) => r.ok ? r.json() : Promise.reject(new Error(`mail ${r.status}`)));
  const list = await get("/admin/mailing");
  const STEPS = [["sent_at", "已发"], ["delivered_at", "送达"], ["mail_open_at", "打开邮件"], ["link_open_at", "点开链接"], ["chat_at", "互动"], ["confirm_at", "确认"]];
  // test batches (review copies, the user's own copy) are not invitations (11-30, the user: "这两个删去")
  const batches = await Promise.all((Array.isArray(list) ? list : []).filter((b) => !/^test/i.test(String(b.id || ""))).slice(0, 12).map(async (b) => {
    const d = await get(`/admin/mailing/${encodeURIComponent(b.id)}`).catch((e) => ({ error: String(e.message) }));
    const rows = d.rows || [];
    const cut = (f) => { const o = {}; for (const r of rows) { const k = r[f] == null ? "—" : String(r[f]); const x = (o[k] ||= { k, n: 0, ...Object.fromEntries(STEPS.map(([s]) => [s, 0])) }); x.n++; for (const [s] of STEPS) if (r[s]) x[s]++; } return Object.values(o).sort((a, b) => b.n - a.n); };
    return { id: b.id, title: b.title || b.id, n: rows.length || b.n || 0, steps: STEPS.map(([s, l]) => ({ k: s, label: l, n: rows.filter((r) => r[s]).length })),
      bounced: rows.filter((r) => /bounce/i.test(r.status || "")).length,
      // by the way each mail went out (11-30, the user: "邀请栏里分下邮件渠道"); delivered as on mail.neu.rip/ops (Gmail sends get delivered_at 30 min after sending unless a bounce comes back)
      chans: Object.values(rows.filter((r) => r.sent_at).reduce((o, r) => { const k = r.channel || "—", x = (o[k] ||= { k, sent: 0, delivered: 0, bounced: 0, opened: 0, link: 0 }); x.sent++; if (r.delivered_at || r.status === "delivered") x.delivered++; if (/bounce/i.test(r.status || "")) x.bounced++; if (r.mail_open_at) x.opened++; if (r.link_open_at) x.link++; return o; }, {})),
      by: { channel: cut("channel"), grp: cut("grp"), tier: cut("tier"), venue: cut("venue"), wave: cut("wave") }, error: d.error || null };
  }));
  return { batches };
}

export const NEURIP_LIVE_PAGE = `${HEAD("neu.rip livehouse")}
<style>
h1{font-size:30px;display:flex;align-items:center;gap:12px;margin:4px 0}h1 .tt{font-weight:650}
.live{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;letter-spacing:1.5px;color:var(--ac);border:1px solid var(--ln);border-radius:999px;padding:3px 10px 3px 8px}
.live .dot{position:relative;width:7px;height:7px;border-radius:50%;background:var(--ac)}
.live .dot::after{content:"";position:absolute;inset:0;border-radius:50%;background:var(--ac);animation:ring 1.8s ease-out infinite}
@keyframes ring{0%{transform:scale(1);opacity:.55}100%{transform:scale(3);opacity:0}}
@media (prefers-reduced-motion:reduce){.live .dot::after{animation:none}}
h3{font-size:14px;margin:22px 0 8px}
.win{display:flex;gap:6px;margin:10px 0 0}.win button{border:1px solid var(--ln);background:var(--card);color:var(--fg);border-radius:14px;padding:2px 12px;font:inherit;font-size:12px;cursor:pointer}.win button[aria-pressed=true]{background:var(--fg);color:var(--bg);border-color:var(--fg)}
.t small{display:block;color:var(--mu);font-size:11px;margin-top:1px}
.fun{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.fun div{background:var(--card);border:1px solid var(--ln);border-radius:10px;padding:8px 10px;position:relative;overflow:hidden}
.fun div i{position:absolute;left:0;bottom:0;height:3px;background:var(--ac)}.fun b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.fun span{color:var(--mu);font-size:12px}.fun em{font-style:normal;color:var(--mu);font-size:11px;margin-left:4px}
.cut{display:flex;gap:6px;margin:8px 0}.cut button{border:1px solid var(--ln);background:var(--card);color:var(--fg);border-radius:14px;padding:2px 10px;font:inherit;font-size:12px;cursor:pointer}.cut button[aria-pressed=true]{border-color:var(--fg)}
.bars{display:flex;align-items:flex-end;gap:2px;height:90px;border-bottom:1px solid var(--ln)}.bars div{flex:1;background:var(--ac);opacity:.8;min-height:1px;position:relative}.bars div.nw{background:var(--ok)}
.bars2{display:flex;justify-content:space-between;color:var(--mu);font-size:11px;margin-top:2px}
.two{display:grid;grid-template-columns:1fr;gap:16px}@media(min-width:900px){.two{grid-template-columns:1fr 1fr}}
.lst div{display:flex;gap:8px;padding:4px 0;border-bottom:1px solid var(--ln);font-size:13px}.lst div span:first-child{flex:1;word-break:break-word}.lst div span.n{color:var(--mu);font-variant-numeric:tabular-nums;white-space:nowrap}
.mu{color:var(--mu)}
.whox{display:inline-flex;align-items:center;gap:6px;font-size:12px;border:1px solid var(--ln);border-radius:14px;padding:2px 4px 2px 10px}.whox code{user-select:all;font-size:12px}.whox button{border:0;background:var(--card);color:var(--fg);border-radius:10px;padding:1px 8px;font:inherit;cursor:pointer}
.r .w[data-who]{white-space:normal;overflow:visible;word-break:break-all}
.mo summary,.bt summary{cursor:pointer;color:var(--mu);font-size:12px}.bt{margin:10px 0}.bt summary{font-size:13px;color:var(--fg)}
@media(max-width:700px){.fun{grid-template-columns:repeat(4,1fr)}}
</style>
${KEY_BOX}
<div id="app" hidden>
<h1><span class="tt">neu.rip livehouse</span><span class="live" aria-hidden="true"><span class="dot"></span>LIVE</span></h1>
<div class="win" id="win"><button data-w="today">今天</button><button data-w="24h">24 小时</button><button data-w="7d">7 天</button><button data-w="all">全部</button></div>
<div class="tiles" id="tiles"></div><details class="mo"><summary>更多</summary><div class="tiles" id="more"></div></details>
<h3>邀请</h3><div id="mail"></div>
<h3>最近 48 小时</h3><div class="bars" id="bars"></div><div class="bars2"><span id="b0"></span><span>消息 <b style="color:var(--ac)">■</b> 新人 <b style="color:var(--ok)">■</b></span><span>现在</span></div>
<div class="two"><div><h3>渠道</h3><table id="ch"></table></div><div><h3>速度和错误</h3><table id="sp"></table></div></div>
<h3>实时日志</h3>
<div class="flt" id="flt"></div>
<div class="flt"><input id="q" type="search" placeholder="搜用户说过的话" style="flex:1;min-width:180px;font:inherit;padding:4px 10px;border:1px solid var(--ln);border-radius:14px;background:var(--card);color:var(--fg)"><span id="whox" hidden class="whox"><span class="mu">只看</span> <code id="whoid"></code> <button type="button" id="whocp" title="复制">复制</button> <button type="button" id="whoclr" title="不再只看这个人">×</button></span></div>
<div class="pg" id="pg1"></div><div class="f" id="feed"></div><div class="pg" id="pg2"></div>
</div>
<script>
${TOKEN_JS("neurips")}
// served at relay.and.bot/neurips-live or through instagent.network/dashboard (neurip-dashboard), each with its own API path
var API_B=location.pathname.indexOf('/dashboard')===0?'/dashboard/api':'/ops/api/neurips';
var OPENB={},WIN='today',ONLY='',Q='',WHO='',PAGE=1,SIZE=50,ANCHOR=0,TOTAL=0,TOP=0,NEWER=0,SEEN=0,CUT='channel',MAIL=null;
try{var sz0=+localStorage.getItem('nr-live-size');if([50,100,300].indexOf(sz0)>=0)SIZE=sz0;WIN=localStorage.getItem('nr-live-win')||WIN}catch(e){}
var GROUPS=[['say','用户对话',['msg']],['out','网络回复',['out']],['tap','点击和打开',['tap','entry','open']],['net','网络延迟',['tool','reply']],['new','新人和 bot',['join','bot']],['match','匹配和认识',['match','card','room','conn','bcast']],['err','错误',['err','deny']]];
var GOF={};GROUPS.forEach(function(g){g[2].forEach(function(k){GOF[k]=g})});
var CH={web:'网页',feishu:'飞书',wxkf:'微信客服',dingtalk:'钉钉',whatsapp:'WhatsApp',imessage:'iMessage',email:'邮件',agent:'agent',mcp:'MCP',loop:'Loop'};
var CONN={knock:'敲门',open:'接通',accept:'同意',decline:'婉拒',withdraw:'撤回'};
function n0(x){return x==null?'—':Number(x).toLocaleString('zh-CN')}
function pc(a,b){return b?Math.round(a*100/b)+'%':''}
function sec(ms){return ms==null?'—':(Math.round(ms/100)/10)+' 秒'}
function hm(t){return new Date(t).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})}
function md(t){return new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'})}
function fromOf(w){var now=Date.now();if(w==='24h')return now-864e5;if(w==='7d')return now-7*864e5;if(w==='all')return 1;var d=new Date(now+8*36e5);d.setUTCHours(0,0,0,0);return d.getTime()-8*36e5}
function tile(v,l,s){return '<div class="t"><b>'+v+'</b><span>'+esc(l)+'</span>'+(s?'<small>'+esc(s)+'</small>':'')+'</div>'}
function board(){api(API_B+'?from='+fromOf(WIN)).then(function(r){return r.json()}).then(function(d){if(!d||!d.metrics)return;var m=d.metrics;
 // four numbers up front (11-30, the user: "前面那个数字太多了吧，全是数字"); the rest folded under 更多
 var turns=m.web.people+m.im.people?Math.round((m.web.turns+m.im.turns)*10/(m.web.people+m.im.people))/10:'—';
 document.getElementById('tiles').innerHTML=[tile(n0(m.people),'入网人数'),tile(n0(m.talkers),'说过话的人'),tile(turns,'人均轮次'),tile(n0(m.mutual),'双向接通')].join('');
 document.getElementById('more').innerHTML=[tile(n0(m.fresh),'新人'),tile(n0(m.msgs),'用户消息'),tile(n0(m.taps),'用户点击'),tile(n0((d.bots||{}).listed),'bot 上线'),
  tile(n0(m.attempts),'匹配轮次'),tile(n0(m.knocks),'认识请求'),tile(n0(m.opened),'接通'),
  tile(m.web.people?(Math.round(m.web.turns*10/m.web.people)/10):'—','网页人均轮次'),tile(m.im.people?(Math.round(m.im.turns*10/m.im.people)/10):'—','IM 人均轮次'),
  d.usage&&d.usage.cost!=null?tile('$'+(Math.round(d.usage.cost*100)/100),'模型成本'):'',tile(n0(m.errors),'错误')].join('');
 var mx=Math.max(1,Math.max.apply(null,d.hours.map(function(h){return h.msg+h.fresh})));
 document.getElementById('bars').innerHTML=d.hours.map(function(h){var t=esc(md(h.h)+' · 消息 '+h.msg+' · 新人 '+h.fresh);return '<div style="display:flex;flex-direction:column;justify-content:flex-end;height:100%;background:none;opacity:1" title="'+t+'"><div class="nw" style="height:'+(h.fresh*100/mx)+'%;flex:none"></div><div style="height:'+(h.msg*100/mx)+'%;flex:none"></div></div>'}).join('');
 document.getElementById('b0').textContent=md(d.hours[0].h);
 document.getElementById('ch').innerHTML='<tr><th>渠道</th><th>人</th><th>新人</th><th>消息</th><th>人均轮次</th></tr>'+(d.chans||[]).map(function(c){return '<tr><td>'+esc(CH[c.ch]||c.ch)+'</td><td class="n">'+n0(c.people)+'</td><td class="n">'+n0(c.fresh)+'</td><td class="n">'+n0(c.msgs)+'</td><td class="n">'+(c.people?Math.round(c.turns*10/c.people)/10:'—')+'</td></tr>'}).join('');
 var s=d.speed||{};document.getElementById('sp').innerHTML='<tr><th></th><th>中位</th><th>慢的 5%</th><th>次数</th></tr><tr><td>网页一轮</td><td class="n">'+sec(s.p50)+'</td><td class="n">'+sec(s.p95)+'</td><td class="n">'+n0(s.turns)+'</td></tr><tr><td>IM 回复</td><td class="n">'+sec(s.im50)+'</td><td class="n">'+sec(s.im95)+'</td><td class="n">'+n0(s.im)+'</td></tr>'
  +(d.errs||[]).map(function(e){return '<tr><td>'+esc(e.w||'错误')+'</td><td></td><td></td><td class="n">'+n0(e.n)+'</td></tr>'}).join('');
// (大家在问 taken off, 12-01, the user: "这个不用了")
 if(0)document.getElementById('asked').innerHTML=(d.asked||[]).map(function(a){return '<div><span>'+esc(a.text)+'</span><span class="n">'+a.people+' 人</span></div>'}).join('')||'<div class="mu"><span>—</span></div>';
 var OK={paper:'论文',poster:'海报',session:'议程',sheet:'列表'};
// (打开最多 taken off too, 12-01, the user: "这两个不要")
 if(0)document.getElementById('opens').innerHTML=(d.opens||[]).map(function(a){return '<div><span>'+(a.kind?'<span class="mu">'+esc(OK[a.kind]||a.kind)+'</span> ':'')+esc(a.title)+'</span><span class="n">'+a.people+' 人</span></div>'}).join('')||'<div class="mu"><span>—</span></div>';
})}
function mail(){api(API_B+(API_B==='/ops/api/neurips'?'-mail':'/mail')).then(function(r){return r.json()}).then(function(d){MAIL=d;drawMail()})}
function drawMail(){var el=document.getElementById('mail'),d=MAIL;if(!d)return;if(d.error||!(d.batches||[]).length){el.innerHTML='<div class="mu">—</div>';return}
 var CUTS=[['channel','渠道'],['grp','分组'],['tier','层级'],['venue','城市'],['wave','批次']];
 // one funnel for all invitations; each batch folded under it (11-30, the user: "可以放一个总数，然后展开再看各个批次")
 function fun(n,steps){var top=n||1;return '<div class="fun"><div><b>'+n0(n)+'</b><span>名单</span><i style="width:100%"></i></div>'+steps.map(function(s,i){var prev=i?steps[i-1].n:n;return '<div><b>'+n0(s.n)+'</b><span>'+esc(s.label)+'</span><em>'+pc(s.n,prev)+'</em><i style="width:'+(s.n*100/top)+'%"></i></div>'}).join('')+'</div>'}
 var tot=d.batches.reduce(function(a,b){return a+b.n},0),steps=d.batches[0].steps.map(function(s,i){return {k:s.k,label:s.label,n:d.batches.reduce(function(a,b){return a+b.steps[i].n},0)}});
 var CHN={resend:'Resend',gmail:'Gmail',alimail:'阿里邮箱'},cs={};d.batches.forEach(function(b){(b.chans||[]).forEach(function(c){var x=cs[c.k]||(cs[c.k]={k:c.k,sent:0,delivered:0,bounced:0,opened:0,link:0});['sent','delivered','bounced','opened','link'].forEach(function(f){x[f]+=c[f]})})});
 var cl=Object.keys(cs).map(function(k){return cs[k]}).sort(function(a,b){return b.sent-a.sent});
 if(cl.length){var sum={k:'合计',sent:0,delivered:0,bounced:0,opened:0,link:0};cl.forEach(function(c){['sent','delivered','bounced','opened','link'].forEach(function(f){sum[f]+=c[f]})});if(cl.length>1)cl.push(sum)}
 var ct=cl.length?'<table style="margin:10px 0 6px"><tr><th>渠道</th><th>已发</th><th>送达</th><th>退信</th><th>打开</th><th>点开链接</th></tr>'+cl.map(function(c){var v=function(n){return n0(n)+(c.sent?' <span class="mu">'+pc(n,c.sent)+'</span>':'')};return '<tr'+(c.k==='合计'?' style="font-weight:600"':'')+'><td>'+esc(CHN[c.k]||c.k)+'</td><td class="n">'+n0(c.sent)+'</td><td class="n">'+v(c.delivered)+'</td><td class="n">'+v(c.bounced)+'</td><td class="n">'+v(c.opened)+'</td><td class="n">'+v(c.link)+'</td></tr>'}).join('')+'</table>':'';
 el.innerHTML=fun(tot,steps)+ct+d.batches.map(function(b){
  var rows=b.by[CUT]||[];
  var t='<table><tr><th>'+esc(CUTS.filter(function(c){return c[0]===CUT})[0][1])+'</th><th>名单</th>'+b.steps.map(function(s){return '<th>'+esc(s.label)+'</th>'}).join('')+'</tr>'+rows.map(function(r){return '<tr><td>'+esc(r.k)+'</td><td class="n">'+n0(r.n)+'</td>'+b.steps.map(function(s){return '<td class="n">'+n0(r[s.k])+(r[s.k]?' <span class="mu">'+pc(r[s.k],r.n)+'</span>':'')+'</td>'}).join('')+'</tr>'}).join('')+'</table>';
  return '<details class="bt" data-b="'+esc(b.id)+'"'+(OPENB[b.id]?' open':'')+'><summary>'+esc(b.title)+' <span class="mu">'+n0(b.n)+' 人'+(b.bounced?' · 退信 '+b.bounced:'')+'</span></summary>'+fun(b.n,b.steps)+'<div class="cut">'+CUTS.map(function(c){return '<button data-c="'+c[0]+'" aria-pressed="'+(c[0]===CUT)+'">'+c[1]+'</button>'}).join('')+'</div>'+t+'</details>'}).join('');
 el.querySelectorAll('details.bt').forEach(function(x){x.ontoggle=function(){OPENB[x.getAttribute('data-b')]=x.open}});
 el.querySelectorAll('.cut button').forEach(function(b){b.onclick=function(){CUT=b.getAttribute('data-c');drawMail()}})}
function line(r){
  if(r.kind==='msg')return (r.first?'🆕 ':'')+esc(r.text);
  if(r.kind==='out'&&r.gone)return '↳ 没等到回复就离开了';
  if(r.kind==='out')return '↳ '+esc(r.text);
  if(r.kind==='tap')return esc('点了「'+(r.what||'')+'」');
  if(r.kind==='open')return esc('打开了'+(({paper:'论文',poster:'海报',session:'议程',sheet:'列表'})[r.what||r.item]||'')+'：'+(r.title||r.ref||''));
  if(r.kind==='conn')return esc((CONN[r.what]||r.what)+'：@'+(r.a||'')+(r.what==='knock'?' → @':' · @')+(r.b||'')+(r.mutual?'（双方都想认识）':''));
  if(r.kind==='entry')return '打开了对话';
  if(r.kind==='join')return '进入节点'+(r.via&&!CH[r.via]?'（'+esc(r.via)+'）':'');
  if(r.kind==='tool')return esc((r.tools||[]).join(' → ')+' · '+Math.round((r.ms||0)/100)/10+' 秒');
  if(r.kind==='reply')return esc('IM 回复用时 '+Math.round((r.ms||0)/100)/10+' 秒');
  if(r.kind==='bot')return esc((r.what==='built'?'bot 建好了，等本人确认':r.what==='listed'?'bot 上线':r.what||'bot')+' · @'+(r.handle||''));
  if(r.kind==='match')return esc(r.err?'匹配出错：'+r.err:'一轮匹配：提议 '+(r.proposed||0)+' 组，写了 '+(r.cards||0)+' 张卡片');
  if(r.kind==='card')return esc(({yes:'同意',no:'拒绝',later:'稍后'}[r.act]||r.act)+'了一张卡片');
  if(r.kind==='err')return esc((r.where||'')+'：'+(r.text||''));
  return esc(r.text||r.what||'');
}
function filters(){var el=document.getElementById('flt');el.innerHTML='<button data-g="" aria-pressed="'+(!ONLY)+'">全部</button>'+GROUPS.map(function(g){return '<button data-g="'+g[0]+'" aria-pressed="'+(ONLY===g[0])+'">'+g[1]+'</button>'}).join('');
 el.onclick=function(e){var b=e.target.closest('button');if(!b)return;ONLY=b.getAttribute('data-g');filters();PAGE=1;ANCHOR=0;log()};
 // the person's whole id, copyable (12-01, the user: "展示完整并且可以复制")
 var w=document.getElementById('whox');w.hidden=!WHO;document.getElementById('whoid').textContent=WHO;
 document.getElementById('whocp').onclick=function(){var b=this;(navigator.clipboard?navigator.clipboard.writeText(WHO):Promise.reject()).then(function(){b.textContent='已复制';setTimeout(function(){b.textContent='复制'},1200)},function(){var r=document.createRange();r.selectNodeContents(document.getElementById('whoid'));var s=getSelection();s.removeAllRanges();s.addRange(r)})};
 document.getElementById('whoclr').onclick=function(){WHO='';filters();PAGE=1;ANCHOR=0;log()}}
function pager(){var pages=Math.max(1,Math.ceil(TOTAL/SIZE));['pg1','pg2'].forEach(function(id){var el=document.getElementById(id);
 el.innerHTML='<button data-p="1" '+(PAGE<=1?'disabled':'')+'>第一页</button><button data-p="'+(PAGE-1)+'" '+(PAGE<=1?'disabled':'')+'>上一页</button><span>'+PAGE+' / '+pages+' · 共 '+n0(TOTAL)+' 条'+(NEWER?' · <a href="#" data-p="1">有 '+NEWER+' 条新的</a>':'')+'</span><button data-p="'+(PAGE+1)+'" '+(PAGE>=pages?'disabled':'')+'>下一页</button><span class="sp"></span><select>'+[50,100,300].map(function(s){return '<option '+(s===SIZE?'selected':'')+'>'+s+'</option>'}).join('')+'</select>';
 el.onclick=function(e){var b=e.target.closest('[data-p]');if(!b||b.disabled)return;e.preventDefault();PAGE=+b.getAttribute('data-p');if(PAGE===1)ANCHOR=0;else if(!ANCHOR)ANCHOR=TOP;log()};
 el.querySelector('select').onchange=function(e){SIZE=+e.target.value;try{localStorage.setItem('nr-live-size',SIZE)}catch(x){}PAGE=1;ANCHOR=0;log()}})}
function log(){var g=GROUPS.filter(function(x){return x[0]===ONLY})[0];
 var p=API_B+'?log=1&from='+fromOf(WIN)+'&limit='+SIZE+'&offset='+((PAGE-1)*SIZE)+(ANCHOR?'&before='+ANCHOR:'')+(g?'&only='+g[2].join(','):'')+(Q?'&q='+encodeURIComponent(Q):'')+(WHO?'&who='+encodeURIComponent(WHO):'');
 api(p).then(function(r){return r.json()}).then(function(d){if(!d||!d.rows)return;TOTAL=d.total;TOP=d.top;NEWER=d.newer||0;
  document.getElementById('feed').innerHTML=d.rows.map(function(r){var g=GOF[r.kind]||['net'];return '<div class="r'+(PAGE===1&&SEEN&&r.id>SEEN?' new':'')+'"><span class="w">'+hm(r.at)+'</span><span class="k k-'+g[0]+'">'+esc((g[1]||r.kind))+'</span><span class="w" data-who="'+esc(r.who||'')+'" style="cursor:pointer">'+esc((CH[r.ch]||r.ch||'')+(r.who?' · '+r.who:''))+'</span><span class="x">'+line(r)+'</span></div>'}).join('')||'<div class="r"><span></span><span></span><span></span><span class="x mu">—</span></div>';
  if(PAGE===1)SEEN=d.top;pager()})}
function start(){document.getElementById('app').hidden=false;
 document.querySelectorAll('#win button').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-w')===WIN);b.onclick=function(){WIN=b.getAttribute('data-w');try{localStorage.setItem('nr-live-win',WIN)}catch(e){}document.querySelectorAll('#win button').forEach(function(x){x.setAttribute('aria-pressed',x===b)});board();PAGE=1;ANCHOR=0;log()}});
 var t=null;document.getElementById('q').oninput=function(e){clearTimeout(t);t=setTimeout(function(){Q=e.target.value.trim();PAGE=1;ANCHOR=0;log()},400)};
 document.getElementById('feed').onclick=function(e){var w=e.target.closest('[data-who]');if(!w||!w.getAttribute('data-who'))return;WHO=w.getAttribute('data-who');ONLY='';filters();PAGE=1;ANCHOR=0;log()};
 filters();board();mail();log();setInterval(board,30000);setInterval(mail,120000);setInterval(function(){if(PAGE===1)log()},10000)}
if(TOK)start();else denied();
</script></main></body></html>`;
