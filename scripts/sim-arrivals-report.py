#!/usr/bin/python3
"""Numbers for the arrival run (sim-arrivals.py): discoverability over time, distribution, cost, starvation, modes.

  sim-arrivals-report.py <arrivals.json> [--early handles,...]

Reads <SIM30_DIR>/arrivals/events.jsonl and match-<n>.json. Prints a JSON summary and a short text table.
"""
import collections, glob, json, os, re, statistics, sys

DIR = os.environ.get("SIM30_DIR", "/private/tmp/claude-502/-Users-YI-Desktop-claude-public-Intercontext/9d1a281c-80e8-41fa-9eea-7e015e8805d8/scratchpad/sim30")
A = os.path.join(DIR, "arrivals")
plan = {p["id"]: p for p in json.load(open(sys.argv[1]))}
early = set(sys.argv[sys.argv.index("--early") + 1].split(",")) if "--early" in sys.argv else set()
ev = [json.loads(l) for l in open(os.path.join(A, "events.jsonl"))]
# the collector's copies (last/<at>.json) are complete, including runs whose HTTP reply timed out; else the driver's
last = sorted(glob.glob(os.path.join(A, "last", "*.json")))
runs = [json.load(open(f)) for f in last] if last else [json.load(open(f)) for f in sorted(glob.glob(os.path.join(A, "match-*.json")), key=lambda f: int(re.findall(r"(\d+)", os.path.basename(f))[0]))]
runs = [d for d in runs if d.get("at", "") >= "2026-11-02T18:50"]
match_ev = [e for e in ev if e["kind"] == "match"]

h2id = {e["handle"]: e["id"] for e in ev if e["kind"] == "confirm" and e.get("handle")}
built = {e["id"] for e in ev if e["kind"] == "built"}
info = {}
for h in early: info[h] = {"group": "early37", "mode": None, "richness": None, "arrive": -1}
for h, i in h2id.items():
    p = plan[i]; info[h] = {"group": "new100", "mode": p["mode"], "richness": p["richness"], "arrive": p["minute"], "answer": p["answer"], "role": p["role"].split(":")[0]}

def gini(xs):
    xs = sorted(xs); n = len(xs); s = sum(xs)
    return round(sum((2 * (i + 1) - n - 1) * x for i, x in enumerate(xs)) / (n * s), 3) if n and s else 0

# proposals over the runs: who is in one, who got a card (held), who is only suggested to others
inprop = collections.Counter(); held = collections.Counter(); quietonly = collections.Counter(); partners = collections.defaultdict(set)
per_run = []
for n, d in enumerate(runs, 1):
    props = d.get("proposals", [])
    seen_now = set()
    for p in props:
        ms = p.get("members", [])
        for m in ms:
            inprop[m] += 1; seen_now.add(m)
            partners[m] |= set(x for x in ms if x != m)
            st = (p.get("status") or {}).get(m)
            if st == "held": held[m] += 1
            if st == "quiet": quietonly[m] += 1
    me = match_ev[n - 1] if n - 1 < len(match_ev) else {}
    per_run.append({"run": n, "at": d.get("at"), "t": me.get("t"), "members": me.get("members"), "changed": len(d.get("changed", [])), "deferred": len(d.get("deferred", [])),
                    "proposals": len(props), "pairs": sum(p["kind"] == "pair" for p in props), "groups": sum(p["kind"] != "pair" for p in props),
                    "calls": d.get("calls"), "ms": d.get("ms"), "new_in_props": len(seen_now)})

# cards a person actually saw (cards counted in replies to their own messages)
saw = collections.Counter()
for e in ev:
    if e["kind"] == "say" and e.get("cards"): saw[e["id"]] += e["cards"]
answers = collections.Counter(e["sent"] for e in ev if e["kind"] == "answer")

members = [h for h in info if (info[h]["group"] == "early37") or h2id.get(h) in built]
def stats(hs):
    xs = [len(partners[h]) for h in hs]
    return {"n": len(hs), "zero": sum(1 for x in xs if not x), "mean_partners": round(statistics.mean(xs), 2) if xs else 0,
            "median": statistics.median(xs) if xs else 0, "max": max(xs) if xs else 0, "gini": gini(xs)}

by = collections.defaultdict(list)
for h in members:
    i = info[h]
    by["all"].append(h); by[i["group"]].append(h)
    if i["mode"]: by["mode:" + i["mode"]].append(h)
    if i["richness"]: by["rich:" + i["richness"]].append(h)
    if i["group"] == "new100": by["arrive:" + ("0-39" if i["arrive"] < 40 else "40-79" if i["arrive"] < 80 else "80-119")].append(h)
    if i.get("role"): by["role:" + i["role"]].append(h)

zero = [h for h in members if not partners[h]]
def why(h):
    i = info[h]; r = []
    if i.get("richness") == "thin": r.append("thin")
    if i.get("mode") == "quiet": r.append("quiet")
    if any(h in d.get("deferred", []) for d in runs[-1:]): r.append("still-deferred")
    if i.get("arrive", 0) >= 100: r.append("late")
    return r or ["?"]

calls = collections.Counter()
for d in runs:
    for k, v in (d.get("calls") or {}).items(): calls[k] += v
reviews = [e for e in ev if e["kind"] == "review_wait"]
out = {
    "people": {"arrived": sum(e["kind"] == "arrive" for e in ev), "confirmed": len(h2id), "built": len(built),
               "no_review": sum(e["kind"] == "no_review" for e in ev), "build_failed_events": sum(e["kind"] == "build_failed" for e in ev),
               "review_waits": collections.Counter(min(e["tries"], 10) for e in reviews)},
    "runs": per_run, "calls_total": dict(calls),
    "groups": {k: stats(v) for k, v in sorted(by.items())},
    "cards_seen": {"people_who_saw_any": sum(1 for v in saw.values() if v), "total": sum(saw.values())}, "answers": dict(answers),
    "zero_partners": {"count": len(zero), "why": collections.Counter("+".join(why(h)) for h in zero), "who": zero[:40]},
    "top_demanded": sorted(((h, len(partners[h])) for h in members), key=lambda x: -x[1])[:10],
    "errors": collections.Counter(e.get("error", "")[:60] for e in ev if e["kind"] == "error").most_common(8),
    "reply_latency_s": {"median_first": statistics.median([e["first_s"] for e in ev if e["kind"] == "say"] or [0]),
                        "p90_total": sorted([e["total_s"] for e in ev if e["kind"] == "say"] or [0])[int(0.9 * max(1, sum(e["kind"] == "say" for e in ev))) - 1]},
}
print(json.dumps(out, ensure_ascii=False, indent=1, default=str))
