# Build (or rebuild) every member's catalogue: POST /admin/catalog/<h>, six at a time, one retry
import json, os, subprocess, concurrent.futures as cf, statistics as st, sys
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
hs = [x["handle"] for x in json.load(open(sys.argv[1]))]
def build(h):
    for _ in range(2):
        out = subprocess.run(["curl", "-s", "-m", "280", "-X", "POST", f"https://relink-relay.luckily-app.workers.dev/admin/catalog/{h}", "-H", f"x-relay-key: {K}"], capture_output=True, text=True).stdout
        try:
            d = json.loads(out)
            if d.get("items"): return h, d
        except Exception: pass
    return h, None
with cf.ThreadPoolExecutor(6) as ex: R = list(ex.map(build, hs))
ok = [(h, d) for h, d in R if d]; bad = [h for h, d in R if not d]
items = [x for h, d in ok for x in d["items"]]
print(f"built {len(ok)}/{len(hs)}; failed: {bad}")
print(f"items {len(items)}: per person median {st.median([len(d['items']) for h, d in ok])} max {max(len(d['items']) for h, d in ok)}; read from our text {sum(x['read']=='db' for x in items)}, from the web {sum(x['read']=='web' for x in items)}")
print(f"with takeaway {sum(bool(x['takeaway']) for x in items)}, with keywords {sum(bool(x['keywords']) for x in items)}")
kinds = {}
for x in items: kinds[x["kind"]] = kinds.get(x["kind"], 0) + 1
print("kinds", sorted(kinds.items(), key=lambda t: -t[1]))
json.dump({h: d for h, d in ok}, open("catalogs.json", "w"), ensure_ascii=False)
