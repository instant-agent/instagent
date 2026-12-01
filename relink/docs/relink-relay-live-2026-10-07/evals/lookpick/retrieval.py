# What the bots do today on the single-person questions: which catalogue items their own retrieval brings in, and how
# many extra look-up passes they make (each pass is a full model call before the real answer)
import json, os, subprocess, time, concurrent.futures as cf
from cases import CASES
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
cats = {}
def cat(h):
    if h not in cats: cats[h] = json.loads(subprocess.run(["curl", "-s", "-m", "60", f"https://relink-relay.luckily-app.workers.dev/admin/catalog/{h}", "-H", f"x-relay-key: {K}"], capture_output=True, text=True).stdout)["items"]
    return cats[h]
single = [c for c in CASES if not c[2]]
for c in single: cat(c[1])
def run(c):
    t0 = time.time()
    out = subprocess.run(["curl", "-s", "-m", "200", "-X", "POST", f"https://relink-relay.luckily-app.workers.dev/a/{c[1]}/ask", "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps({"question": c[3]}, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: d = json.loads(out)
    except Exception: d = {"error": out[:200]}
    return c, d, time.time() - t0
with cf.ThreadPoolExecutor(5) as ex: R = list(ex.map(run, single))
covered = looked = 0; rows = []
for c, d, secs in R:
    src2items = {}
    for x in cats[c[1]]: src2items.setdefault(x["source_id"], []).append(x["id"])
    hits = {i for h in ((d.get("retrieval") or {}).get("hits") or []) for i in src2items.get(h.get("id"), [])}
    g = c[4][c[1]]; ok = all(hits & set(grp) for grp in g["must"])
    covered += ok; n_look = len(d.get("lookup") or []); looked += n_look > 0
    rows.append(f"  {c[0]:<12} retrieval has the needed item: {'yes' if ok else 'NO '} | look-ups {n_look} {[x.get('target','')[:50] for x in d.get('lookup') or []]} | {secs:.1f}s {d.get('error','')}")
print(f"retrieval already brings the needed item in {covered}/{len(single)}; the bot made extra look-ups in {looked}/{len(single)}")
for r in rows: print(r)
json.dump([(c[0], d, s) for c, d, s in R], open("retrieval.json", "w"), ensure_ascii=False, indent=1)
