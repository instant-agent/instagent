#!/bin/sh
set -e
# 读 ~/.config/relink/cookies.txt（一个文件，每个网站一段），把填了的那几段合并进 reader_cookies.json，上传 READER_COOKIES，
# 然后把这几段清空（段落标题留着，下次接着填）。用法：sh site-cookie.sh
# 每个网站只留登录要用的那几项（下面 KEYS），其余丢掉。脚本不打印任何 cookie 的值。
python3 - <<'PY'
import json, os, re
KEYS = {
  "xiaohongshu": (["web_session", "a1", "webId"], ".xiaohongshu.com", "web_session"),
  "linkedin": (["li_at", "JSESSIONID", "bcookie", "bscookie", "lidc"], ".linkedin.com", "li_at"),
  "instagram": (["sessionid", "ds_user_id", "csrftoken", "mid", "ig_did"], ".instagram.com", "sessionid"),
  "x": (["auth_token", "ct0", "twid"], ".x.com", "auth_token"),
  "weibo": (["SUB", "SUBP", "SCF", "ALF"], ".weibo.com", "SUB"),
  "tiktok": (["sessionid", "sessionid_ss", "sid_tt", "sid_guard", "tt_chain_token", "msToken"], ".tiktok.com", "sessionid"),
  "douyin": (["sessionid", "sessionid_ss", "sid_tt", "sid_guard", "ttwid", "passport_csrf_token"], ".douyin.com", "sessionid"),
  "zhihu": (["z_c0", "d_c0"], ".zhihu.com", "z_c0"),
  "douban": (["dbcl2", "bid", "ck"], ".douban.com", "dbcl2"),
  "bilibili": (["SESSDATA", "bili_jct", "DedeUserID", "buvid3"], ".bilibili.com", "SESSDATA"),
  "jike": (["x-jike-access-token", "x-jike-refresh-token"], ".okjike.com", "x-jike-access-token"),
}
t = os.path.expanduser("~/.config/relink/cookies.txt"); p = os.path.expanduser("~/.config/relink/reader_cookies.json")
lines = open(t, encoding="utf-8").read().split("\n")
# sections: a line "[site]" starts one; comment lines start with #
sec, body, order = None, {}, []
for l in lines:
    m = re.match(r"^\[(\w+)\]\s*$", l.strip())
    if m: sec = m.group(1); order.append(sec); body.setdefault(sec, []); continue
    if sec and not l.strip().startswith("#"): body[sec].append(l)
d = json.load(open(p)) if os.path.exists(p) else {}
done, missing = [], []
for site in order:
    raw = "\n".join(body.get(site, [])).strip()
    if not raw: continue
    if site not in KEYS: missing.append(site + "（不认识的网站）"); continue
    names, domain, must = KEYS[site]
    if raw.lower().startswith("cookie:"): raw = raw[7:]
    kv = {}
    for x in re.split(r"[;\n]", raw):
        m = re.match(r"\s*([\w-]+)\s*[=:\t ]\s*(\S+)", x)
        if m and m.group(1) in names: kv[m.group(1)] = m.group(2)
    # only one value pasted (copied from Application > Cookies): it is the login cookie itself
    one = raw.strip().strip('"').strip("'")
    if not kv and one and not re.search(r"[\s;=]", one): kv[must] = one
    if must not in kv: missing.append(site + "（没找到 " + must + "，要登录后复制）"); continue
    d[site] = [{"name": k, "value": kv[k], "domain": domain, "path": "/", "secure": True, "httpOnly": k == must} for k in names if k in kv]
    done.append(site)
json.dump(d, open(p, "w"))
# clear what was taken; keep the headers and the comments
out, sec = [], None
for l in lines:
    m = re.match(r"^\[(\w+)\]\s*$", l.strip())
    if m: sec = m.group(1); out.append(l); continue
    if sec in done and not l.strip().startswith("#"): continue
    out.append(l)
open(t, "w", encoding="utf-8").write("\n".join(out))
print("已写入：", done or "（没有）")
if missing: print("没写入：", missing)
if not done: raise SystemExit(1)
PY
cd "$(dirname "$0")" && npx wrangler secret put READER_COOKIES < ~/.config/relink/reader_cookies.json
