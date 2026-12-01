# People search with and without widening the request: who is found (strong / partial), how long it takes
import json, os, subprocess, concurrent.futures as cf
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
QS = ["有没有做 JEV model 研究的？", "有没有做 decision model 或者小参数判别模型的人？", "谁在研究 LLM-as-a-judge 或者模型打分的校准？",
      "有没有人做模型路由，就是按请求挑合适的模型？", "有没有研究 AI 预测未来事件的人？", "谁在做 agent 的记忆？"]
def go(q, expand):
    out = subprocess.run(["curl", "-s", "-m", "280", "-X", "POST", "https://relink-relay.luckily-app.workers.dev/find", "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps({"query": q, "expand": expand}, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: return json.loads(out)
    except Exception: return {"error": out[:200]}
jobs = [(q, e) for q in QS for e in (False, True)]
with cf.ThreadPoolExecutor(2) as ex: R = list(ex.map(lambda j: (j, go(*j)), jobs))
by = {}
for (q, e), d in R: by.setdefault(q, {})[e] = d
json.dump(by, open(os.environ.get("OUT", "findexpand.json"), "w"), ensure_ascii=False, indent=1)
for q, v in by.items():
    print(f"\n## {q}")
    x = v[True].get("expansion") or {}
    print(f"   widened: {x.get('what', '')[:160]}")
    print(f"   searches: {x.get('queries')} unknown: {x.get('unknown')}")
    for e in (False, True):
        d = v[e]; m = d.get("matches") or []
        print(f"   {'with' if e else 'without':<7} {d.get('ms', 0)/1e3:4.1f}s {len(m)} people: " + ", ".join(f"{y['name']}({y.get('fit', '')[:1]})" for y in m) + (f" {d.get('error')}" if d.get("error") else ""))
