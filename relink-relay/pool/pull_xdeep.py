#!/usr/bin/env python3
"""Pull per-person X deep reads (stash xdeep_<handle>.json, written by xdeep.js) and merge them.
Usage: python3 pull_xdeep.py handle [handle ...]"""
import json, os, subprocess, sys, urllib.request
KEY = open(os.path.expanduser("~/.andbot/relink-test-key")).read().strip()
merged = {}
for h in sys.argv[1:]:
    req = urllib.request.Request(f"https://relink-relay.luckily-app.workers.dev/admin/stash/xdeep_{h}.json",
                                 headers={"x-relay-key": KEY, "User-Agent": "relink-pool"})
    body = urllib.request.urlopen(req, timeout=30).read().decode()
    if body.strip():
        merged.update(json.loads(body))
    else:
        print(h, "not stashed")
# X text can carry split surrogate pairs (math-styled letters); rejoin them, drop any lone halves
fix = lambda t: t.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
merged = json.loads(fix(json.dumps(merged, ensure_ascii=False)))
json.dump(merged, open("x_deep_pull.json", "w"), ensure_ascii=False)
subprocess.run([sys.executable, "social_pool.py", "--merge-x", "x_deep_pull.json"])
