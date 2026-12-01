import json, os, subprocess, statistics as st, concurrent.futures as cf, sys
from cases import CASES
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
def call(c):
    name, asked, others, q, gold = c
    out = subprocess.run(["curl", "-s", "-m", "60", "-X", "POST", "https://relink-relay.luckily-app.workers.dev/admin/lookpick", "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps({"question": q, "asked": asked, "others": others, "split": os.environ.get("SPLIT", "1") == "1"}, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: return c, json.loads(out)
    except Exception: return c, {"error": out[:200]}
with cf.ThreadPoolExecutor(6) as ex: R = list(ex.map(call, CASES))
json.dump([(c[0], r) for c, r in R], open(os.environ.get("OUT", "lookpick.json"), "w"), ensure_ascii=False, indent=1)
RULES = {"p>=0.5": lambda m: [x for x in m if x["p"] >= 0.5], "p>=0.4 + top2 per person if >=0.25": lambda m: [x for i, x in enumerate(m) if x["p"] >= 0.4 or (i < 2 and x["p"] >= 0.25)]}
GATE = os.environ.get("GATE", "1") == "1"
for T, rule in RULES.items():
    hit = n = sel = good = extra_cases = 0; lines = []
    for c, r in R:
        if "picks" not in r: lines.append(f"  {c[0]}: ERROR {r.get('error')}"); continue
        gold = c[4]; skip_others = GATE and r.get("needs_others") is not None and r["needs_others"] < 0.5
        chosen = [x for h in gold if not (skip_others and h != c[1]) for x in rule([y for y in r["picks"] if y["handle"] == h])]
        ok_case = True; why = []
        for h, g in gold.items():
            mine = {x["id"] for x in chosen if x["handle"] == h}
            for grp in g["must"]:
                if not mine & set(grp): ok_case = False; why.append(f"{h} missing {'/'.join(grp)}")
            allowed = {i for grp in g["must"] for i in grp} | set(g["ok"])
            wrong = mine - allowed
            sel += len(mine); good += len(mine & allowed)
            if wrong: why.append(f"{h} extra {sorted(wrong)}")
        n += 1; hit += ok_case
        if why: lines.append(f"  {c[0]}: {'; '.join(why)}  | top: {[(x['handle'][:6], x['id'], x['p']) for x in r['picks'][:4]]}")
    print(f"{T}: needed items found in {hit}/{n} questions; {good}/{sel} picked items were reasonable")
    for l in lines: print(l)
ms = [r["ms"] for c, r in R if "ms" in r]; tok = [r.get("input_tokens") or 0 for c, r in R if "ms" in r]; cost = [r.get("cost") or 0 for c, r in R if "ms" in r]
print(f"latency median {st.median(ms)/1e3:.2f}s max {max(ms)/1e3:.2f}s | input tokens median {st.median(tok)} max {max(tok)} | cost per call median ${st.median(cost):.5f}")
