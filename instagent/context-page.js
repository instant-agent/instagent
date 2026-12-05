// Pages kept as snapshots behind their own token. The page holds no data; opened with its own token (#t=…, scope = the
// page's name), it fetches the snapshot uploaded for it and shows it.
export const SNAPSHOT_PAGES = ["context", "report"];
export const snapshotShell = (name) => CONTEXT_SHELL.replace("/ops/api/context", `/ops/api/${name}`);
export const CONTEXT_SHELL = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>上下文</title>
<style>body{margin:0;font:15px/1.6 -apple-system,"PingFang SC",sans-serif;background:#111;color:#bbb;display:grid;place-items:center;min-height:100vh}</style></head>
<body><p id="m">读取中…</p><script>
(function(){var t=(location.hash.match(/t=([\\w-]+)/)||[])[1]||"";var m=document.getElementById("m");
if(!t){m.textContent="这个页面需要带 token 的链接";return}
fetch("/ops/api/context",{headers:{"x-ops-token":t},cache:"no-store"}).then(function(r){if(r.status===401)throw new Error("denied");if(!r.ok)throw new Error(String(r.status));return r.text()})
.then(function(h){document.open();document.write(h);document.close()})
.catch(function(e){m.textContent=e.message==="denied"?"token 不对，打不开":"还没有内容（"+e.message+"）"})})();
</script></body></html>`;
