#!/usr/bin/env python3
"""Targets for the signed-in browser pass (ego lite, read-only): LinkedIn / Scholar / X handles taken from each listed CV
person's own CV, homepage or GitHub (prebuilt/enrich/*.json socials). Writes prebuilt/browser_todo.json (not yet read)."""
import glob, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
out = []
for f in sorted(glob.glob(os.path.join(HERE, "prebuilt", "enrich", "*.json"))):
    e = json.load(open(f)); s = e["socials"]; h = e["handle"]
    name = json.load(open(os.path.join(HERE, "prebuilt", "agents", h + ".json")))["name"]
    li = str(s.get("linkedin") or "").strip().strip("/")
    m = re.search(r"linkedin\.com/in/([\w%-]+)", li) or re.fullmatch(r"([\w-]{3,100})", li)
    if m:
        out.append({"h": h, "name": name, "kind": "linkedin", "url": f"https://www.linkedin.com/in/{m.group(1)}/"})
    m = re.search(r"user=([\w-]{12})", str(s.get("scholar") or ""))
    if m:
        out.append({"h": h, "name": name, "kind": "scholar", "url": f"https://scholar.google.com/citations?user={m.group(1)}&hl=en&pagesize=100"})
    x = str(s.get("x") or "")
    if re.fullmatch(r"\w{2,15}", x):
        out.append({"h": h, "name": name, "kind": "x", "url": f"https://x.com/{x}"})
done = {os.path.basename(f)[:-5] for f in glob.glob(os.path.join(HERE, "prebuilt", "browser", "*.json"))}
todo = [o for o in out if f"{o['h']}.{o['kind']}" not in done]
# interleave kinds so no site sees back-to-back loads
by = {}
for o in todo:
    by.setdefault(o["kind"], []).append(o)
mix = []
while any(by.values()):
    for k in ("linkedin", "x", "scholar"):
        if by.get(k):
            mix.append(by[k].pop(0))
json.dump(mix, open(os.path.join(HERE, "prebuilt", "browser_todo.json"), "w"), ensure_ascii=False, indent=1)
print(len(out), "targets", len(mix), "to read")
