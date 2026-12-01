# The same question to the same bot, with the look-ahead and without: total time, look-up passes, what was given ahead
import json, os, subprocess, statistics as st, concurrent.futures as cf
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
from cases import CASES
pick = {"j-skill", "m-p2a", "k-courses", "t-impute", "r-length", "x-jj", "x-sj", "x-gr", "x-tk", "grp-bench-shashw", "grp-bench-rishid", "grp-bench-jiache"}
cases = [c for c in CASES if c[0] in pick]
def ask(c, ahead):
    body = {"question": c[3], "about": c[2], "scene": "chat", "prefetch": ahead}
    out = subprocess.run(["curl", "-s", "-m", "280", "-X", "POST", f"https://relink-relay.luckily-app.workers.dev/a/{c[1]}/ask", "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps(body, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: return json.loads(out)
    except Exception: return {"error": out[:200]}
jobs = [(c, a) for c in cases for a in (False, True)]
with cf.ThreadPoolExecutor(4) as ex: R = list(ex.map(lambda j: (j, ask(*j)), jobs))
by = {}
for (c, a), d in R: by.setdefault(c[0], {})[a] = d
json.dump(by, open("e2e.json", "w"), ensure_ascii=False, indent=1)
t_off, t_on, l_off, l_on = [], [], 0, 0
for name, v in by.items():
    off, on = v.get(False, {}), v.get(True, {})
    lo, ln = len(off.get("lookup") or []), len(on.get("lookup") or [])
    l_off += lo; l_on += ln
    if off.get("ms") and on.get("ms"): t_off.append(off["ms"]); t_on.append(on["ms"])
    print(f"  {name:<18} without {off.get('ms', 0)/1e3:5.1f}s {lo} look-ups | with {on.get('ms', 0)/1e3:5.1f}s {ln} look-ups | ahead {on.get('ahead')} {off.get('error', '')}{on.get('error', '')}")
print(f"look-up passes: without {l_off}, with {l_on} | median time without {st.median(t_off)/1e3:.1f}s, with {st.median(t_on)/1e3:.1f}s | total {sum(t_off)/1e3:.0f}s vs {sum(t_on)/1e3:.0f}s")
