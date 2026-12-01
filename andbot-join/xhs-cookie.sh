#!/bin/sh
set -e
# 把 ~/.config/relink/xhs_cookie.txt 里的小红书 cookie 合并进 reader_cookies.json，上传 READER_COOKIES，然后清空 txt
python3 - <<'PY'
import json,os
t=os.path.expanduser("~/.config/relink/xhs_cookie.txt"); p=os.path.expanduser("~/.config/relink/reader_cookies.json")
raw=open(t).read().strip()
if raw.lower().startswith("cookie:"): raw=raw[7:]
import re
kv={}
for x in re.split(r"[;\n]", raw):
    m=re.match(r"\s*(web_session|a1|webId)\s*[=:\t ]\s*(\S+)", x)
    if m: kv[m.group(1)]=m.group(2)
keep=[k for k in ("web_session","a1","webId") if kv.get(k)]
assert "web_session" in keep, "没找到 web_session"
d=json.load(open(p))
d["xiaohongshu"]=[{"name":k,"value":kv[k],"domain":".xiaohongshu.com","path":"/","secure":True,"httpOnly":k=="web_session"} for k in keep]
json.dump(d,open(p,"w")); open(t,"w").close()
print("已写入：",keep)
PY
cd "$(dirname "$0")" && npx wrangler secret put READER_COOKIES < ~/.config/relink/reader_cookies.json
