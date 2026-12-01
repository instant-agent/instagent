#!/usr/bin/env python3
"""Turn subagent search results (sched_out_*.json) into xfunnel candidates.
Only people with a verified, active X or Bluesky account go on; everything still passes xfunnel's checks."""
import glob, json, sys
out = []
for f in sorted(glob.glob("sched_out_*.json")):
    for r in json.load(open(f)):
        if not (r.get("x") or r.get("bluesky")):  # "active" is often unknown to the subagent; xfunnel + the 15k prune decide
            continue
        base = {"name": r["name"], "text": r["title"], "sched": True, "evidence": r.get("evidence") or "",
                "homepage": r.get("homepage"), "github": r.get("github")}
        out.append({**base, "platform": "x", "x": r["x"].lstrip("@")} if r.get("x") else {**base, "platform": "bsky", "x": r["bluesky"].lstrip("@")})
json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
