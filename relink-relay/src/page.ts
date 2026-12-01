export const CHAT_PAGE = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Relink 测试台</title><style>
:root{--bg:#faf8f5;--card:#fff;--t1:#1c1a17;--t2:#6b655c;--line:#e5e0d8;--accent:#e2553f}
@media(prefers-color-scheme:dark){:root{--bg:#151413;--card:#1f1d1b;--t1:#eee;--t2:#aaa;--line:#333;--accent:#ff7a63}}
body{margin:0;background:var(--bg);color:var(--t1);font:15px/1.6 -apple-system,"PingFang SC",sans-serif}
.w{max-width:780px;margin:0 auto;padding:24px 16px}h1{font-size:1.3rem;margin:0 0 4px}.s{color:var(--t2);font-size:.85rem;margin:0 0 12px}
.log{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;min-height:320px;max-height:62vh;overflow:auto;white-space:pre-wrap}
.me{color:var(--accent);margin-top:14px}.bot{margin-top:4px}.meta{color:var(--t2);font-size:.75rem}
form{display:flex;gap:8px;margin-top:12px}input{flex:1;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--t1);font:inherit}
button{padding:10px 16px;border-radius:10px;border:0;background:var(--accent);color:#fff;font:inherit}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0;max-height:120px;overflow:auto}.chip{font-size:.78rem;padding:2px 8px;border:1px solid var(--line);border-radius:99px;cursor:pointer;color:var(--t2)}
</style></head><body><div class="w"><h1>Relink 测试台</h1>
<p class="s">模拟一个 iMessage 号码背后的整个池子。「@handle 问题」指定人；「找做 X 的人」走找人；什么都不带就沿用上一位。点 bot 回复下方的「↩」可模拟长按回复。</p>
<div class="chips" id="chips"></div><div class="log" id="log"></div>
<form id="f"><input id="q" placeholder="比如：找做 agent 记忆的人" autocomplete="off"><button>发送</button></form>
<p class="s"><a href="#" id="reset">重置这个模拟联系人</a></p></div><script>
const k=new URLSearchParams(location.search).get('k');let rl;try{rl=localStorage.rlc||(localStorage.rlc=Math.random().toString(36).slice(2,8))}catch(e){rl='x'}
const contact='web-'+rl;let replyTo=null;const log=document.getElementById('log'),q=document.getElementById('q');
function add(c,t,m,mid){const d=document.createElement('div');d.className=c;d.textContent=t;log.appendChild(d);if(m){const e=document.createElement('div');e.className='meta';e.textContent=m;if(mid){const a=document.createElement('a');a.href='#';a.textContent='  ↩ 回复这条';a.onclick=ev=>{ev.preventDefault();replyTo=mid;q.placeholder='回复上面那条…';q.focus()};e.appendChild(a)}log.appendChild(e)}log.scrollTop=1e9}
fetch('/registry?k='+k).then(r=>r.json()).then(l=>{const c=document.getElementById('chips');l.forEach(a=>{const s=document.createElement('span');s.className='chip';s.textContent='@'+a.handle;s.title=a.name+' · '+(a.affiliation||'')+' · '+(a.focus||'');s.onclick=()=>{q.value='@'+a.handle+' ';q.focus()};c.appendChild(s)})});
document.getElementById('f').onsubmit=async e=>{e.preventDefault();const t=q.value.trim();if(!t)return;q.value='';q.placeholder='';add('me','你：'+t+(replyTo?'  (回复)':''));
const body={contact,text:t};if(replyTo)body.reply_to=replyTo;replyTo=null;
const r=await fetch('/debug/sim?k='+k,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json();
add('bot',j.reply||JSON.stringify(j),'路由：'+j.layer+(j.to?' → @'+j.to:''),j.message_id)};
document.getElementById('reset').onclick=async e=>{e.preventDefault();await fetch('/debug/reset?k='+k,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contact})});log.textContent=''};
</script></body></html>`;
