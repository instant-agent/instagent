# python3 run.py model1 model2 ... [--reps=2]  →  accuracy and latency per model, failures per case
import json, os, sys, subprocess, statistics, concurrent.futures as cf
from cases import CASES
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
B = "https://relink-relay.luckily-app.workers.dev"
reps = int(next((a.split("=")[1] for a in sys.argv if a.startswith("--reps=")), 2))
models = [a for a in sys.argv[1:] if not a.startswith("--")]
def call(model, c):
    name, route, text, exp = c[:4]
    body = {"text": text, "route": route, "model": model, "me": c[4] if len(c) > 4 else None}
    out = subprocess.run(["curl", "-s", "-m", "120", "-X", "POST", B + "/admin/routetest", "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps(body, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: return json.loads(out)
    except Exception: return {"error": out[:200]}
def check(d, exp):
    bad = []
    acts = exp["action"] if isinstance(exp["action"], list) else [exp["action"]]
    if d.get("action") not in acts: return [f"action={d.get('action')}"]
    for k, v in exp.items():
        if k == "action": continue
        if k == "compare_if_agents":
            if d.get("action") == "agents" and bool(d.get("compare")) != v: bad.append(f"compare={d.get('compare')}")
            continue
        got = d.get(k)
        if isinstance(v, set):
            g = {str(x).lstrip("@").lower() for x in (got or [])}
            if g != v: bad.append(f"{k}={sorted(g)}")
        elif isinstance(v, bool):
            if bool(got) != v: bad.append(f"{k}={got}")
        elif str(got or "").lstrip("@").lower() != v: bad.append(f"{k}={got}")
    return bad
jobs = [(m, i, r) for m in models for i in range(len(CASES)) for r in range(reps)]
with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(lambda j: (j, call(j[0], CASES[j[1]])), jobs))
report = {}
for (m, i, r), out in res:
    d = out.get("decision") or {}
    bad = check(d, CASES[i][3]) if d else [f"error {out.get('error', '')[:80]}"]
    R = report.setdefault(m, {"ok": 0, "n": 0, "ms": [], "fails": [], "topic": 0})
    R["n"] += 1; R["ok"] += not bad; R["ms"].append(out.get("ms") or 0); R["topic"] += bool(d.get("topic"))
    if bad: R["fails"].append(f"{CASES[i][0]}#{r}: {', '.join(bad)} | q={str(d.get('question') or d.get('query') or d.get('reply') or '')[:60]!r}")
json.dump({m: {**v, "ms": v["ms"]} for m, v in report.items()}, open(os.environ.get("OUT", "routeeval.json"), "w"), ensure_ascii=False, indent=1)
for m, R in report.items():
    ms = sorted(R["ms"])
    print(f"\n{m}: {R['ok']}/{R['n']} correct, topic field {R['topic']}/{R['n']}, latency median {statistics.median(ms)/1e3:.1f}s p90 {ms[int(len(ms)*0.9)-1]/1e3:.1f}s")
    for f in R["fails"]: print("   ", f)
