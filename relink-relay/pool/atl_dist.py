#!/usr/bin/env python3
"""Atlanta authors: who they are as a population, from the official schedule alone.

  ror     match every institution string to ROR (country, type: education / company / facility …), cached
  dist    distribution of all 7,901 authors → atl/dist.json
          by country, institution type, top institutions, author position (first / middle / last),
          Chinese-name share (pinyin surname list; aggregate only, never a per-person label)
  sample  stratified 200 (type × position, proportional, seed 26) → atl/sample200.json

Usage: SSL_CERT_FILE=/etc/ssl/cert.pem python3 atl_dist.py ror|dist|sample [N]
"""
import collections, json, os, random, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, {"Atlanta": "atl", "Sydney": "syd", "Paris": "par"}[os.environ.get("VENUE", "Atlanta")])
ROR = os.path.join(D, "ror.json")
A = json.load(open(os.path.join(D, "authors.json")))

PINYIN = set("""wang li zhang liu chen yang huang zhao wu zhou xu sun ma zhu hu guo he gao lin luo zheng liang xie song tang
han feng deng cao peng zeng xiao tian dong yuan pan cai jiang yu du ye cheng wei su lu ding ren shen yao jin fu zhong
dai cui tan xue fan qiu jia xia wan qian hou shi yin gu kong lai mo kang hao bai qin shao meng long duan lei tao xiong
qiao mao wen yan chang hong niu fang zou hua ou shang mei ni geng zhan chu ruan ji lou bao xing yue mu che xiang
min ling quan zhuo tong yi ning nie bi gan shu qu rong ai you shan hang qi lan miao sheng dou""".split())


def ror_match(s):
    for q in [s] + [x.strip() for x in re.split(r"[/;|]| and |,", s) if len(x.strip()) > 3][:2]:
        try:
            u = "https://api.ror.org/v2/organizations?affiliation=" + urllib.parse.quote(q)
            d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "relink-atl"}), timeout=30))
        except Exception:
            time.sleep(3)
            continue
        time.sleep(0.25)
        for it in d.get("items", []):
            if it.get("chosen"):
                o = it["organization"]
                loc = (o.get("locations") or [{}])[0].get("geonames_details", {})
                name = next((n["value"] for n in o["names"] if "ror_display" in n.get("types", [])), o["names"][0]["value"])
                return {"ror": o["id"], "name": name, "types": o.get("types", []), "country": loc.get("country_code", "")}
    return None


def ror():
    cache = json.load(open(ROR)) if os.path.exists(ROR) else {}
    todo = sorted({a["institution"].strip() for a in A} - set(cache) - {""})
    if "--retry" in sys.argv:   # misses were often network errors, not real misses
        todo = sorted(k for k, v in cache.items() if not v and k)
    print(f"{len(todo)} institutions to match", flush=True)
    for i, s in enumerate(todo, 1):
        cache[s] = ror_match(s)
        if i % 100 == 0:
            json.dump(cache, open(ROR, "w"), ensure_ascii=False)
            print(f"  {i}/{len(todo)}", flush=True)
    json.dump(cache, open(ROR, "w"), ensure_ascii=False)


INDUSTRY = re.compile(r"\b(inc|corp|ltd|llc|gmbh|labs?|technologies|google|deepmind|meta|microsoft|amazon|nvidia|apple|ibm|"
                      r"adobe|intel|salesforce|bytedance|alibaba|tencent|huawei|baidu|openai|anthropic|cursor)\b", re.I)


# ROR got these wrong or missed them (11-11 check of the largest strings)
FIX = {"Purdue University": ("Purdue University", "academia", "US"), "MIT": ("Massachusetts Institute of Technology", "academia", "US"),
       "UIUC": ("University of Illinois Urbana-Champaign", "academia", "US"), "UCLA": ("University of California, Los Angeles", "academia", "US"),
       "UCSD": ("University of California San Diego", "academia", "US"), "Stanford": ("Stanford University", "academia", "US"),
       "Scale AI": ("Scale AI", "industry", "US"),
       "Georgia Tech": ("Georgia Institute of Technology", "academia", "US"), "CMU": ("Carnegie Mellon University", "academia", "US"),
       "USC": ("University of Southern California", "academia", "US"), "MBZUAI": ("MBZUAI", "academia", "AE"),
       "University of Texas, Austin": ("University of Texas at Austin", "academia", "US"),
       "University of Wisconsin, Madison": ("University of Wisconsin–Madison", "academia", "US"),
       "The University of Hong Kong": ("University of Hong Kong", "academia", "HK"), "SUN YAT-SEN UNIVERSITY": ("Sun Yat-sen University", "academia", "CN"),
       "Korea University": ("Korea University", "academia", "KR"), "University of Maryland": ("University of Maryland, College Park", "academia", "US"),
       "The Pennsylvania State University": ("Pennsylvania State University", "academia", "US"),
       "Independent Researcher": ("(independent)", "other", ""), "Independent": ("(independent)", "other", ""),
       "Roblox": ("Roblox", "industry", "US"), "International Business Machines": ("IBM", "industry", "US"),
       "Xiaomi Corporation": ("Xiaomi", "industry", "CN"), "Cisco": ("Cisco", "industry", "US"), "Capital One": ("Capital One", "industry", "US"),
       "Advanced Micro Devices": ("AMD", "industry", "US"), "Qualcomm AI Research": ("Qualcomm", "industry", "US"),
       "Qualcomm": ("Qualcomm", "industry", "US"), "NEC Labs America": ("NEC Labs America", "industry", "US")}
for _u in ["Northeastern University", "Princeton University", "Northwestern University", "University of Texas at Austin", "New York University",
           "University of Georgia", "University of Texas at Arlington", "University of Texas at Dallas", "University of Massachusetts at Amherst",
           "Florida Atlantic University", "Ohio State University"]:
    FIX[_u] = (_u, "academia", "US")
BRANDS = ["NVIDIA", "Amazon", "Google DeepMind", "Google", "Microsoft", "Meta", "Apple", "ByteDance", "Alibaba", "Adobe", "IBM",
          "Salesforce", "OpenAI", "Anthropic", "Huawei", "Tencent", "Meituan", "Intel", "Snap", "Baidu", "Ant Group"]
HQ = {"Google DeepMind": "GB", "ByteDance": "CN", "Alibaba": "CN", "Huawei": "CN", "Tencent": "CN", "Meituan": "CN", "Baidu": "CN", "Ant Group": "CN"}


def brand(s):
    for b in BRANDS:
        if re.search(r"\b" + re.escape(b), s, re.I) and not re.search(r"univ|college", s, re.I):
            return b
    if re.search(r"\bfacebook\b", s, re.I):
        return "Meta"


def kind(a, cache):
    s0 = a["institution"].strip()
    if s0 in FIX:
        return FIX[s0][1], FIX[s0][2], FIX[s0][0]
    b = brand(s0)
    if b:
        r = cache.get(s0)
        return "industry", HQ.get(b, (r or {}).get("country") or "US"), b
    r = cache.get(s0)
    if r:
        t = r["types"]
        k = "academia" if "education" in t else "industry" if "company" in t else "lab/gov" if set(t) & {"facility", "government", "healthcare", "nonprofit", "funder"} else "other"
        return k, r["country"], r["name"]
    s = a["institution"]
    if not s.strip():
        return "unknown", "", "(none)"
    return ("industry" if INDUSTRY.search(s) else "academia" if re.search(r"univ|college|institut|school|école|ecole", s, re.I) else "other"), "", s


def position(a):
    ps = {("first" if x["pos"] == 1 else "last" if x["pos"] == x["of"] and x["of"] > 1 else "middle") for x in a["papers"]}
    return "first" if "first" in ps else "last" if "last" in ps else "middle"


def chinese_name(n):
    w = re.sub(r"[^a-z ]", " ", n.lower()).split()
    return bool(w) and (w[-1] in PINYIN or w[0] in PINYIN)


def dist():
    cache = json.load(open(ROR)) if os.path.exists(ROR) else {}
    rows = []
    for a in A:
        k, c, nm = kind(a, cache)
        rows.append({"id": a["id"], "kind": k, "country": c or "?", "inst": nm, "pos": position(a),
                     "zh": chinese_name(a["name"]), "npapers": len(a["papers"])})
    C = lambda key: collections.Counter(r[key] for r in rows)
    n = len(rows)
    out = {
        "authors": n, "papers": len({p["pid"] for a in A for p in a["papers"]}),
        "matched_to_ror": sum(1 for a in A if cache.get(a["institution"].strip())),
        "kind": C("kind").most_common(), "position": C("pos").most_common(),
        "country": C("country").most_common(25),
        "top_institutions": C("inst").most_common(40),
        "industry_top": collections.Counter(r["inst"] for r in rows if r["kind"] == "industry").most_common(25),
        "china_institutions": collections.Counter(r["inst"] for r in rows if r["country"] in ("CN", "HK", "TW", "MO")).most_common(25),
        "chinese_name_share": round(sum(r["zh"] for r in rows) / n, 3),
        "chinese_name_by_kind": {k: round(sum(r["zh"] for r in rows if r["kind"] == k) / max(1, sum(1 for r in rows if r["kind"] == k)), 3) for k, _ in C("kind").most_common()},
        "multi_paper_authors": sum(1 for r in rows if r["npapers"] > 1),
        "kind_x_position": collections.Counter(f"{r['kind']}|{r['pos']}" for r in rows).most_common(),
    }
    json.dump(out, open(os.path.join(D, "dist.json"), "w"), ensure_ascii=False, indent=1)
    json.dump(rows, open(os.path.join(D, "rows.json"), "w"), ensure_ascii=False)
    print(json.dumps({k: v for k, v in out.items() if k not in ("top_institutions",)}, ensure_ascii=False)[:3500])


def sample(N=200):
    rows = json.load(open(os.path.join(D, "rows.json")))
    rnd = random.Random(26)
    cells = collections.defaultdict(list)
    for r in rows:
        cells[(r["kind"], r["pos"])].append(r["id"])
    pick = []
    for key, ids in sorted(cells.items()):
        k = max(1, round(N * len(ids) / len(rows)))
        pick += rnd.sample(ids, min(k, len(ids)))
    pick = pick[:N]
    json.dump(pick, open(os.path.join(D, "sample200.json"), "w"))
    print(len(pick), collections.Counter(next(f"{r['kind']}|{r['pos']}" for r in rows if r["id"] == i) for i in pick).most_common())


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "dist"
    {"ror": ror, "dist": dist, "sample": lambda: sample(int(sys.argv[2]) if len(sys.argv) > 2 else 200)}[cmd]()
