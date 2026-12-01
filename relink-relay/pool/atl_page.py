#!/usr/bin/env python3
"""Atlanta authors distribution page → ~/Desktop/NeurIPS 2026/亚特兰大作者分布-1111.html
Aggregates only (no person names). Re-run any time; the 200-sample block reads atl/people live.
"""
import collections, datetime, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "atl")
OUT = os.path.expanduser("~/Desktop/NeurIPS 2026/亚特兰大作者分布-1111.html")

d = json.load(open(os.path.join(D, "dist.json")))
rows = json.load(open(os.path.join(D, "rows.json")))
sample = set(json.load(open(os.path.join(D, "sample200.json"))))
n = len(rows)

KIND_ZH = {"academia": "高校", "industry": "公司", "lab/gov": "研究所 / 政府", "other": "其他 / 独立", "unknown": "未填机构"}
POS_ZH = {"first": "第一作者", "middle": "中间作者", "last": "末位作者"}
CC = {"US": "美国", "CN": "中国大陆", "GB": "英国", "CA": "加拿大", "SG": "新加坡", "HK": "中国香港", "KR": "韩国", "DE": "德国",
      "JP": "日本", "AU": "澳大利亚", "CH": "瑞士", "IL": "以色列", "AE": "阿联酋", "IN": "印度", "IT": "意大利", "VN": "越南",
      "FR": "法国", "TW": "中国台湾", "BD": "孟加拉", "NL": "荷兰", "SE": "瑞典", "FI": "芬兰", "DK": "丹麦", "RU": "俄罗斯",
      "NG": "尼日利亚", "SA": "沙特", "ES": "西班牙", "BR": "巴西", "?": "未识别"}

# institutions table: every institution with authors, kind, country, first/last counts, zh share
inst = collections.defaultdict(lambda: {"n": 0, "kind": "", "cc": "", "first": 0, "last": 0, "zh": 0})
for r in rows:
    x = inst[r["inst"]]
    x["n"] += 1; x["kind"] = r["kind"]; x["cc"] = r["country"]
    x["first"] += r["pos"] == "first"; x["last"] += r["pos"] == "last"; x["zh"] += r["zh"]
inst_rows = sorted(([k, v["n"], v["kind"], v["cc"], v["first"], v["last"], round(v["zh"] / v["n"], 2)] for k, v in inst.items()),
                   key=lambda t: -t[1])

zh_by_cc = []
for cc, c in d["country"][:8]:
    rr = [r for r in rows if r["country"] == cc]
    zh_by_cc.append([CC.get(cc, cc), len(rr), round(sum(r["zh"] for r in rr) / len(rr), 3)])
zh_by_pos = [[POS_ZH[p], round(sum(r["zh"] for r in rows if r["pos"] == p) / max(1, sum(1 for r in rows if r["pos"] == p)), 3)]
             for p in ("first", "middle", "last")]

kxp = collections.Counter()
for r in rows:
    kxp[(r["kind"], r["pos"])] += 1

# papers per author
npap = collections.Counter(min(r["npapers"], 5) for r in rows)

# 200 sample, live from atl/people
people = []
for f in os.listdir(os.path.join(D, "people")):
    if f[:-5].rsplit("-", 1)[-1] in sample:
        people.append(json.load(open(os.path.join(D, "people", f))))
searched = {f for f in os.listdir(os.path.join(D, "search"))} if os.path.isdir(os.path.join(D, "search")) else set()
tiers = collections.Counter(p.get("tier", "D") for p in people)
cov = lambda k: sum(1 for p in people if k in p["links"])
cover = [["学术记录（Semantic Scholar）", sum(1 for p in people if p.get("s2"))], ["个人主页", cov("homepage")],
         ["Google Scholar", cov("scholar")], ["LinkedIn", cov("linkedin")], ["OpenReview", cov("openreview")],
         ["GitHub", cov("github")], ["X", cov("x")], ["CV", cov("cv")],
         ["学校经历（本人页面写明）", sum(1 for p in people if p.get("background", {}).get("education"))],
         ["工作经历（本人页面写明）", sum(1 for p in people if p.get("background", {}).get("career"))]]
n_searched = sum(1 for p in people if p["handle"] + ".json" in searched or "homepage" in p["links"])

def social():
    """Reach = X followers (only accounts tied to them: own page / bio names institution or homepage; 'likely' shown, flagged)
    + GitHub followers. Top 5% of the measured people are the key people. Citations shown apart."""
    SD = os.path.join(D, "social")
    if not os.path.isdir(SD):
        return None
    recs = []
    for f in os.listdir(SD):
        if f[:-5].rsplit("-", 1)[-1] not in sample:
            continue
        r = json.load(open(os.path.join(SD, f)))
        x = r.get("x") or {}
        gh = r.get("github") or {}
        xf = x.get("followers") or 0
        sure = bool(x) and not (x.get("match") or "").startswith("likely")
        reach = xf + (gh.get("followers") or 0)
        recs.append({"name": r["name"], "aff": r["affiliation"], "x": x.get("handle", ""), "xf": xf, "xm": x.get("match", ""), "sure": sure,
                     "gh": gh.get("handle", ""), "ghf": gh.get("followers") or 0, "stars": gh.get("own_repo_stars") or 0,
                     "cit": (r.get("academic") or {}).get("citations") or 0, "h": (r.get("academic") or {}).get("h") or 0, "reach": reach})
    if not recs:
        return None
    recs.sort(key=lambda t: -t["reach"])
    k = max(1, round(len(recs) * 0.05))
    buckets = [["没找到 X", sum(1 for t in recs if not t["x"])], ["< 500", sum(1 for t in recs if t["x"] and t["xf"] < 500)],
               ["500–2,000", sum(1 for t in recs if 500 <= t["xf"] < 2000)], ["2,000–10,000", sum(1 for t in recs if 2000 <= t["xf"] < 10000)],
               ["10,000 以上", sum(1 for t in recs if t["xf"] >= 10000)]]
    return {"n": len(recs), "k": k, "key": recs[:k], "next": recs[k:k + 10], "buckets": buckets,
            "with_x": sum(1 for t in recs if t["x"]), "with_gh": sum(1 for t in recs if t["gh"]),
            "cut": recs[k - 1]["reach"] if len(recs) >= k else 0}


DATA = {
    "n": n, "papers": d["papers"], "multi": d["multi_paper_authors"], "zh": d["chinese_name_share"],
    "kind": [[KIND_ZH[k], c, k] for k, c in d["kind"]],
    "pos": [[POS_ZH[k], c] for k, c in sorted(d["position"], key=lambda t: ["first", "middle", "last"].index(t[0]))],
    "country": [[CC.get(k, k), c] for k, c in d["country"][:15]],
    "top": [[k, c, inst[k]["kind"]] for k, c in d["top_institutions"][:30] if k != "(none)"][:25],
    "industry": d["industry_top"][:20],
    "china": [[k, c, inst[k]["kind"]] for k, c in d["china_institutions"][:20]],
    "zh_kind": [[KIND_ZH[k], v] for k, v in d["chinese_name_by_kind"].items()],
    "zh_cc": zh_by_cc, "zh_pos": zh_by_pos,
    "kxp": [[KIND_ZH[k], [kxp[(k, p)] for p in ("first", "middle", "last")]] for k, _ in d["kind"]],
    "npap": [[f"{k} 篇" if k < 5 else "5 篇以上", npap[k]] for k in sorted(npap)],
    "inst": inst_rows,
    "s_n": len(people), "s_searched": n_searched,
    "s_tiers": [[t, tiers.get(t, 0)] for t in "ABCD"],
    "s_cover": cover,
    "s_kind": collections.Counter(next(r["kind"] for r in rows if r["id"] == i) for i in sample).most_common(),
    "built": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
    "soc": social(),
    "kind_zh": KIND_ZH,
}

HTML = r"""<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>亚特兰大作者分布</title>
<style>
:root{--bg:#f7f6f3;--card:#fff;--ink:#1d1d1b;--ink2:#55554f;--ink3:#8a8980;--line:#e6e4de;--grid:#efeee9;
--k-academia:#2a78d6;--k-industry:#eb6834;--k-lab:#1baf7a;--k-other:#eda100;--k-unknown:#a8a69c;--seq:#2a78d6;--seq2:#86b6ef}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#141413;--card:#1e1e1c;--ink:#f0efec;--ink2:#c3c2b7;--ink3:#8f8e85;--line:#33322f;--grid:#2a2a27;
--k-academia:#3987e5;--k-industry:#d95926;--k-lab:#199e70;--k-other:#c98500;--k-unknown:#6f6e67;--seq:#3987e5;--seq2:#1c5cab}}
:root[data-theme="dark"]{--bg:#141413;--card:#1e1e1c;--ink:#f0efec;--ink2:#c3c2b7;--ink3:#8f8e85;--line:#33322f;--grid:#2a2a27;
--k-academia:#3987e5;--k-industry:#d95926;--k-lab:#199e70;--k-other:#c98500;--k-unknown:#6f6e67;--seq:#3987e5;--seq2:#1c5cab}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.55 -apple-system,"PingFang SC","Helvetica Neue",sans-serif}
main{max-width:1080px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:26px;margin:0 0 6px;letter-spacing:-.01em}h2{font-size:16px;margin:0 0 4px}.sub{color:var(--ink2);margin:0 0 24px}
.note{color:var(--ink3);font-size:12px;margin:2px 0 14px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:12px;margin-bottom:16px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.tile b{display:block;font-size:26px;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.tile span{color:var(--ink2);font-size:12px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:760px){.grid{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px 18px 14px;margin-bottom:16px;min-width:0}
.bars{display:grid;grid-template-columns:minmax(90px,max-content) 1fr 52px;gap:5px 10px;align-items:center}
.bars .l{font-size:13px;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px}
.bars .t{height:14px;position:relative;cursor:default}.bars .t i{position:absolute;left:0;top:1px;bottom:1px;border-radius:0 4px 4px 0;background:var(--seq)}
.bars .t:hover i{filter:brightness(1.12)}.bars .v{font-size:12px;color:var(--ink2);text-align:right;font-variant-numeric:tabular-nums}
.stack{display:flex;height:28px;gap:2px;margin:6px 0 10px}.stack div{border-radius:3px;min-width:2px;cursor:default}
.stack div:first-child{border-radius:4px 3px 3px 4px}.stack div:last-child{border-radius:3px 4px 4px 3px}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--ink2)}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
a{color:var(--k-academia)}table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}
th,td{padding:6px 8px;border-bottom:1px solid var(--grid);text-align:right}th:first-child,td:first-child{text-align:left}
th{color:var(--ink3);font-weight:500;font-size:12px;cursor:pointer;user-select:none;white-space:nowrap}
.heat td.h{color:var(--ink)}
.scroll{max-height:460px;overflow:auto;border-top:1px solid var(--line)}
input[type=search]{width:100%;max-width:320px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit;margin:4px 0 10px}
.filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.filters select{padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit;margin:4px 0 10px}
#tip{position:fixed;pointer-events:none;background:var(--ink);color:var(--bg);font-size:12px;padding:6px 9px;border-radius:6px;opacity:0;transition:opacity .08s;z-index:9;max-width:280px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:1px}
ul.m{margin:6px 0 0;padding-left:18px;color:var(--ink2);font-size:13px}ul.m li{margin:3px 0}
.foot{color:var(--ink3);font-size:12px;margin-top:20px}
</style></head><body><main>
<h1>NeurIPS 2026 亚特兰大 · 作者分布</h1>
<p class="sub">官方议程里亚特兰大会场的全部论文作者，按论文署名的机构统计。分布部分只出总量和比例；"社媒影响力"一节列出 200 人样本中社媒影响力前 5% 的人（均为公开账号的公开数据）。</p>
<div class="tiles" id="tiles"></div>

<div class="card"><h2>机构类型</h2><p class="note">机构名对到 ROR 机构库得到类型和国家；没对上的大机构手工补。</p>
<div class="stack" id="kindStack"></div><div class="legend" id="kindLegend"></div></div>

<div class="grid">
<div class="card"><h2>国家 / 地区</h2><p class="note">按机构所在地，不是国籍。前 15。</p><div class="bars" id="country"></div></div>
<div class="card"><h2>作者位置</h2><p class="note">一人多篇时取最靠前的身份：任一篇第一作者算第一作者，否则任一篇末位算末位。</p><div class="bars" id="pos"></div>
<h2 style="margin-top:18px">每人在亚特兰大的论文数</h2><p class="note"></p><div class="bars" id="npap"></div></div>
</div>

<div class="card"><h2>人数最多的 25 个机构</h2><p class="note">颜色表示机构类型。</p><div class="legend" id="kindLegend2" style="margin-bottom:10px"></div><div class="bars" id="top"></div></div>

<div class="grid">
<div class="card"><h2>公司</h2><p class="note">同一公司的不同写法已合并（Facebook 归 Meta，Google Research 归 Google；Google DeepMind 单列）。</p><div class="bars" id="industry"></div></div>
<div class="card"><h2>中国大陆和港台机构</h2><p class="note">公司按总部算，ByteDance、Alibaba 的海外员工也计入。</p><div class="bars" id="china"></div></div>
</div>

<div class="card"><h2>机构类型 × 作者位置</h2><p class="note">人数；颜色越深人越多。200 人样本按这张表分层、按比例抽。</p><table class="heat" id="kxp"></table></div>

<div class="card"><h2>华人姓名占比（粗估）</h2><p class="note">按约 150 个拼音姓氏匹配姓名首尾词，只看总体比例，不对个人打标签。会漏掉粤语 / 闽南拼写（Chan、Ng、Lee），也会把部分韩国、越南姓氏算进来。全体：<b id="zhAll"></b></p>
<div class="grid" style="gap:24px"><div><h2 style="font-size:13px">按机构类型</h2><div class="bars" id="zhKind"></div></div>
<div><h2 style="font-size:13px">按国家 / 地区</h2><div class="bars" id="zhCc"></div><h2 style="font-size:13px;margin-top:14px">按作者位置</h2><div class="bars" id="zhPos"></div></div></div></div>

<div class="card"><h2>200 人样本 · 完整画像进度</h2><p class="note" id="sNote"></p>
<div class="grid" style="gap:24px"><div><h2 style="font-size:13px">分级</h2><div class="bars" id="sTier"></div>
<ul class="m"><li>A：本人页面写明学校 / 工作经历，且有 CV、LinkedIn 或主页</li><li>B：找到本人主页</li><li>C：只有学术记录</li><li>D：只有议程信息</li></ul></div>
<div><h2 style="font-size:13px">各项覆盖</h2><div class="bars" id="sCover"></div></div></div></div>

<div class="card" id="socCard"><h2>社媒影响力 · 前 5% 关键人</h2><p class="note" id="socNote"></p>
<table id="socKey"></table>
<div class="grid" style="gap:24px;margin-top:16px"><div><h2 style="font-size:13px">X 粉丝数分布</h2><div class="bars" id="socB"></div></div>
<div><h2 style="font-size:13px">紧随其后的 10 人</h2><table id="socNext"></table></div></div>
<ul class="m"><li>影响力 = X 粉丝 + GitHub 粉丝。X 账号只认本人页面链接的，或 X 简介写明其机构 / 主页的；仅凭"同名 + 简介写 AI"找到的标为「待核」。</li>
<li>Hugging Face 只能按姓名搜，同名太多，不计入。LinkedIn 粉丝数不抓。引用数（Semantic Scholar）单列，是学术影响力，不算社媒。</li></ul></div>

<div class="card"><h2>全部机构</h2><p class="note">共 <span id="instN"></span> 个机构写法（ROR 对上的已合并）。点表头排序。</p>
<div class="filters"><input type="search" id="q" placeholder="搜机构名"><select id="fk"><option value="">全部类型</option></select><select id="fc"><option value="">全部国家</option></select><span class="note" id="instCount" style="margin:0"></span></div>
<div class="scroll"><table id="inst"><thead><tr><th data-i="0">机构</th><th data-i="1">作者</th><th data-i="2">类型</th><th data-i="3">国家</th><th data-i="4">第一作者</th><th data-i="5">末位作者</th><th data-i="6">华人姓名</th></tr></thead><tbody></tbody></table></div></div>

<div class="card"><h2>数据与方法</h2><ul class="m">
<li>来源：neurips.cc 官方议程数据（orals-posters JSON），亚特兰大会场 1,803 篇论文，按作者 id 去重 7,901 人；机构是作者在论文里填的。</li>
<li>机构对照：ROR 机构库（api.ror.org）匹配类型（education / company / facility…）和国家；约 10% 作者的机构没对上国家，显示为"未识别"。</li>
<li>公司识别：名称含 NVIDIA、Amazon、Google、Meta、Microsoft、ByteDance、Alibaba 等的写法统一归到公司（含"大学"的联合署名除外）。</li>
<li>200 人样本：每人补 arXiv / Semantic Scholar 学术记录、GitHub，再用 Google（每 40–50 秒一次）找主页、LinkedIn、Scholar；页面要同时出现本人姓名和机构 / 论文 / 合作者才算本人的。遇到限流即停，不过验证码。</li>
</ul><p class="foot">生成于 <span id="built"></span> · 重新生成：python3 relink-relay/pool/atl_page.py</p></div>
</main><div id="tip"></div>
<script>
const D = __DATA__;
const $ = s => document.querySelector(s), fmt = x => x.toLocaleString('en-US'), pct = (a, b) => (100 * a / b).toFixed(a / b < .1 ? 1 : 0) + '%';
const KC = {academia: 'var(--k-academia)', industry: 'var(--k-industry)', 'lab/gov': 'var(--k-lab)', other: 'var(--k-other)', unknown: 'var(--k-unknown)'};
const tip = $('#tip');
document.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]');
  if (!t) { tip.style.opacity = 0; return; } tip.textContent = t.dataset.tip; tip.style.opacity = 1;
  const x = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8); tip.style.left = x + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });
function bars(el, data, opt = {}) {
  const max = opt.max || Math.max(...data.map(d => d[1])), tot = opt.total;
  $(el).innerHTML = data.map(d => { const w = (100 * d[1] / max).toFixed(1), c = opt.color ? opt.color(d) : 'var(--seq)';
    const v = opt.pct ? (100 * d[1]).toFixed(0) + '%' : fmt(d[1]);
    const tp = `${d[0]}：${opt.pct ? (100 * d[1]).toFixed(1) + '%' : fmt(d[1]) + ' 人'}${tot ? '，占 ' + pct(d[1], tot) : ''}${opt.extra ? opt.extra(d) : ''}`;
    return `<div class="l" title="${d[0]}">${opt.dot ? `<span class="dot" style="background:${c}"></span>` : ''}${d[0]}</div><div class="t" data-tip="${tp}"><i style="width:${w}%;background:${c}"></i></div><div class="v">${v}</div>`; }).join('');
}
const k = Object.fromEntries(D.kind.map(x => [x[2], x[1]]));
const us = D.country.find(c => c[0] === '美国');
$('#tiles').innerHTML = [[fmt(D.n), '位作者（去重）'], [fmt(D.papers), '篇论文'], [pct(k.academia, D.n), '来自高校'], [pct(k.industry, D.n), '来自公司'],
  [pct(us[1], D.n), '在美国机构'], [fmt(D.multi), '人有 2 篇以上'], [(D.zh * 100).toFixed(0) + '%', '华人姓名（粗估）']]
  .map(t => `<div class="tile"><b>${t[0]}</b><span>${t[1]}</span></div>`).join('');
$('#kindStack').innerHTML = D.kind.map(x => `<div style="flex:${x[1]};background:${KC[x[2]]}" data-tip="${x[0]}：${fmt(x[1])} 人，占 ${pct(x[1], D.n)}"></div>`).join('');
const leg = D.kind.map(x => `<span><i style="background:${KC[x[2]]}"></i>${x[0]} ${fmt(x[1])} · ${pct(x[1], D.n)}</span>`).join('');
$('#kindLegend').innerHTML = leg; $('#kindLegend2').innerHTML = D.kind.slice(0, 4).map(x => `<span><i style="background:${KC[x[2]]}"></i>${x[0]}</span>`).join('');
bars('#country', D.country, {total: D.n});
bars('#pos', D.pos, {total: D.n});
bars('#npap', D.npap, {total: D.n});
bars('#top', D.top, {total: D.n, color: d => KC[d[2]] || 'var(--seq)', dot: false});
bars('#industry', D.industry, {color: () => 'var(--k-industry)', extra: d => `，占公司作者 ${pct(d[1], k.industry)}`});
bars('#china', D.china, {color: d => KC[d[2]] || 'var(--seq)'});
const mx = Math.max(...D.kxp.flatMap(r => r[1]));
$('#kxp').innerHTML = '<tr><th></th><th>第一作者</th><th>中间作者</th><th>末位作者</th><th>合计</th></tr>' + D.kxp.map(r => {
  const s = r[1].reduce((a, b) => a + b, 0);
  return `<tr><td>${r[0]}</td>${r[1].map(v => `<td class="h" style="background:color-mix(in srgb, var(--seq) ${Math.round(8 + 60 * v / mx)}%, transparent)" data-tip="${r[0]} · ${fmt(v)} 人，占全体 ${pct(v, D.n)}">${fmt(v)}</td>`).join('')}<td>${fmt(s)}</td></tr>`; }).join('');
$('#zhAll').textContent = (D.zh * 100).toFixed(1) + '%';
bars('#zhKind', D.zh_kind, {pct: true, max: 1});
bars('#zhCc', D.zh_cc.map(r => [r[0], r[2], r[1]]), {pct: true, max: 1, extra: d => `（${fmt(d[2])} 人中）`});
bars('#zhPos', D.zh_pos, {pct: true, max: 1});
$('#sNote').textContent = `已建档 ${D.s_n} 人；Google 补搜进行中（已完成约 ${D.s_searched} 人）。样本构成：` + D.s_kind.map(x => `${D.kind_zh[x[0]]} ${x[1]}`).join('、') + '。';
bars('#sTier', D.s_tiers, {total: D.s_n});
bars('#sCover', D.s_cover, {total: D.s_n, max: D.s_n});
// institutions table
const KZ = D.kind_zh; $('#instN').textContent = fmt(D.inst.length);
[...new Set(D.inst.map(r => r[2]))].forEach(x => $('#fk').insertAdjacentHTML('beforeend', `<option value="${x}">${KZ[x] || x}</option>`));
const ccs = [...new Set(D.inst.map(r => r[3]))].sort();
ccs.forEach(x => $('#fc').insertAdjacentHTML('beforeend', `<option value="${x}">${x === '?' ? '未识别' : x}</option>`));
let sortI = 1, desc = true;
function draw() {
  const q = $('#q').value.trim().toLowerCase(), fk = $('#fk').value, fc = $('#fc').value;
  let r = D.inst.filter(x => (!q || x[0].toLowerCase().includes(q)) && (!fk || x[2] === fk) && (!fc || x[3] === fc));
  r.sort((a, b) => (a[sortI] > b[sortI] ? 1 : a[sortI] < b[sortI] ? -1 : 0) * (desc ? -1 : 1));
  const tot = r.reduce((s, x) => s + x[1], 0);
  $('#instCount').textContent = `${fmt(r.length)} 个机构 · ${fmt(tot)} 位作者`;
  $('#inst tbody').innerHTML = r.slice(0, 400).map(x => `<tr><td>${x[0].replace(/</g, '&lt;')}</td><td>${fmt(x[1])}</td><td><span class="dot" style="background:${KC[x[2]]}"></span>${KZ[x[2]] || x[2]}</td><td>${x[3] === '?' ? '—' : x[3]}</td><td>${x[4]}</td><td>${x[5]}</td><td>${Math.round(x[6] * 100)}%</td></tr>`).join('');
}
document.querySelectorAll('#inst th').forEach(th => th.onclick = () => { const i = +th.dataset.i; desc = sortI === i ? !desc : i !== 0 && i !== 2 && i !== 3; sortI = i; draw(); });
['#q', '#fk', '#fc'].forEach(s => $(s).addEventListener('input', draw)); draw();
$('#built').textContent = D.built;
const S = D.soc, esc = t => String(t).replace(/[<&"]/g, c => ({'<': '&lt;', '&': '&amp;', '"': '&quot;'}[c]));
if (!S) $('#socCard').style.display = 'none'; else {
  $('#socNote').textContent = `已测 ${S.n} / 200 人（进行中）；找到 X 账号 ${S.with_x} 人，GitHub ${S.with_gh} 人。前 5% = ${S.k} 人，门槛：影响力 ≥ ${fmt(S.cut)}。`;
  const row = (t, i) => `<tr><td>${i + 1}. ${esc(t.name)}<div class="note" style="margin:0">${esc(t.aff)}</div></td><td>${t.x ? `<a href="https://x.com/${t.x}" target="_blank">@${t.x}</a>${t.sure ? '' : ' <span class="note">待核</span>'}` : '—'}</td><td>${fmt(t.xf)}</td><td>${t.gh ? `<a href="https://github.com/${t.gh}" target="_blank">${t.gh}</a>` : '—'}</td><td>${fmt(t.ghf)}</td><td>${fmt(t.stars)}</td><td>${fmt(t.cit)}</td><td><b>${fmt(t.reach)}</b></td></tr>`;
  const head = '<tr><th>人</th><th>X</th><th>X 粉丝</th><th>GitHub</th><th>GH 粉丝</th><th>仓库星标</th><th>引用</th><th>影响力</th></tr>';
  $('#socKey').innerHTML = head + S.key.map(row).join('');
  $('#socNext').innerHTML = '<tr><th>人</th><th>X 粉丝</th><th>GH 粉丝</th><th>影响力</th></tr>' + S.next.map((t, i) => `<tr><td>${S.k + i + 1}. ${esc(t.name)}</td><td>${fmt(t.xf)}</td><td>${fmt(t.ghf)}</td><td>${fmt(t.reach)}</td></tr>`).join('');
  bars('#socB', S.buckets, {total: S.n});
}
</script></body></html>"""

open(OUT, "w").write(HTML.replace("__DATA__", json.dumps(DATA, ensure_ascii=False)))
print(OUT)
