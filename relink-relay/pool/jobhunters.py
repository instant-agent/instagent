#!/usr/bin/env python3
"""Sponsor-portal Job Hunters export (11-19, 7,126 people) → author pool.

Each row carries the poster ids the person presents (/virtual/2026/poster/<pid>) = our paper id, so a person is matched
to one author of those papers by name (exact after folding, else email-local/name score from emails.py).
Their email is self-registered, so it counts above the PDF match. Rows with no poster: name match across the pool,
kept only when unique. Output: emails/jobhunters.json (author id → row) + stats.
"""
import json, os, re, sys, collections, openpyxl
sys.argv = sys.argv[:1]
from emails import papers, fold, score, load, save
X = os.path.expanduser("~/Desktop/NeurIPS 2026/neurips-2026-job-hunters.xlsx")

def key(n): return " ".join(re.sub(r"[^a-z ]", " ", fold(n or "")).split())

def sheet(f):
    rows = list(openpyxl.load_workbook(f, read_only=True).worksheets[0].iter_rows(values_only=True))
    return [dict(zip(rows[0], r)) for r in rows[1:]]
# 11-19 two official exports: neurips-2026-job-hunters.xlsx (poster links + Has CV) is the base; job-hunters.xlsx (17 min
# later, no links/CV flag) only adds people the first lacks; their posters are found by the presented titles
R = sheet(X)
P = papers()
seen = {(r["Email"] or "").lower() for r in R}
T = {re.sub(r"[^a-z0-9]", "", fold(p["title"])): pid for pid, p in P.items()}
X2 = os.path.join(os.path.dirname(X), "job-hunters.xlsx")
for r in (sheet(X2) if os.path.exists(X2) else []):
    if (r["Email"] or "").lower() in seen:
        continue
    pres = (r.get("Presenting") or "")
    ids = [pid for t, pid in T.items() if len(t) > 15 and t in re.sub(r"[^a-z0-9]", "", fold(pres))]
    r.update({"Student": {"True": "Yes", "False": "No"}.get(r["Student"], r["Student"]), "Has CV": "?",
              "Poster Links": ", ".join(f"/virtual/2026/poster/{i}" for i in ids), "src": "job-hunters.xlsx"})
    R.append(r)
pool = collections.defaultdict(list)
for pid, p in P.items():
    for a in p["authors"]:
        pool[key(a["name"])].append(a)
out, how, att = {}, collections.Counter(), []
for r in R:
    pids = re.findall(r"/poster/(\d+)", r.get("Poster Links") or "")
    k = key(r["Name"]); loc = (r["Email"] or "").split("@")[0]
    cand = {a["id"]: a for pid in pids if pid in P for a in P[pid]["authors"]}
    hit = [a for a in cand.values() if key(a["name"]) == k]
    m = None
    if len(hit) == 1: m, h = hit[0], "poster + exact name"
    elif cand:
        sc = sorted(((max(score(loc, a["name"]), 0) + (5 if set(k.split()) & set(key(a["name"]).split()) else 0), a) for a in cand.values()), key=lambda x: -x[0])
        if sc[0][0] >= 6 and (len(sc) == 1 or sc[0][0] > sc[1][0]): m, h = sc[0][1], "poster + name/email fit"
    if not m and not any(p in P for p in pids):
        ids = {a["id"]: a for a in pool.get(k, [])}
        if len(ids) == 1 and not pids: m, h = next(iter(ids.values())), "name unique in pool (no poster)"
        elif ids:
            it = set(key(r.get("Institution")).split()) - {"university", "of", "the", "institute", "technology", "and", "inc"}
            fit = [a for a in ids.values() if it and it & set(key(a["inst"]).split())]
            if len(fit) == 1: m, h = fit[0], "name + institution in pool"
    if not m:
        att.append(r)
        how["no poster match" if pids and any(p in P for p in pids) else ("poster not in main track" if pids else "no poster, name not unique/absent")] += 1
        continue
    how[h] += 1
    out[m["id"]] = {"name": m["name"], "jh_name": r["Name"], "email": r["Email"], "inst": r["Institution"], "country": r["Country"],
                    "location": r["Location"], "student": r["Student"], "has_cv": r["Has CV"], "how": h, "pids": pids, "posters_other": [x for x in pids if x not in P], "src": r.get("src", "neurips-2026-job-hunters.xlsx")}
save("jobhunters.json", out)
by = load("by_author.json", {})
allA = {a["id"]: a for p in P.values() for a in p["authors"]}
print("rows", len(R), dict(how))
print("authors matched", len(out), "| already had PDF email", sum(1 for i in out if i in by),
      "| new email", sum(1 for i in out if i not in by))
print("PDF email agrees", sum(1 for i in out if i in by and out[i]["email"].lower() in by[i]["emails"]))
both = set(by) | set(out)
for v in ["atl", "syd", "par"]:
    ids = {i for i, a in allA.items() if a["venue"] == v}
    print(v, "authors", len(ids), "PDF", sum(1 for i in ids if i in by), "+jobhunters", sum(1 for i in ids if i in both))
print("total with email", len(both), "of", len(allA))


# ---- merge (user 11-19): matched job hunters join their author record; the rest become attendees ----
import csv, hashlib, time, shutil
VEN = {"Atlanta": "atl", "Sydney": "syd", "Paris": "par"}
ZH = {"atl": "亚特兰大", "syd": "悉尼", "par": "巴黎"}


def attend_of(loc):
    """Where a person will be, from their own registration (job-hunter Location)."""
    locs = [x.strip() for x in (loc or "").split(",") if x.strip()]
    return {"venues": [VEN[x] for x in locs if x in VEN], "virtual": "Virtual" in locs, "src": "portal job hunters (self-registered)"}


def tags_for(a, j):
    """One tag set for authors and attendees alike (user 11-19: 标签放全)."""
    t = []
    pv = sorted({(p.get("session") or "").split(" ")[0] for p in a.get("papers", [])} - {""})
    if a.get("papers"):
        t.append("作者")
        t += [f"论文·{ZH[VEN[v]]}" for v in pv if v in VEN]
        if any(p.get("pos") == 1 for p in a["papers"]): t.append("一作")
        if any(p.get("pos") == p.get("of") and p.get("of", 0) > 1 for p in a["papers"]): t.append("末位作者")
        if any("Oral" in (p.get("session") or "") for p in a["papers"]): t.append("Oral")
        if any((p.get("status") or "").startswith("官方页面已撤下") for p in a["papers"]): t.append("论文已撤下")
    if j:
        at = attend_of(j.get("location"))
        t.append("出席者")
        t += [f"出席·{ZH[v]}" for v in at["venues"]]
        if at["virtual"]: t.append("线上")
        if not at["venues"] and not at["virtual"]: t.append("出席地未填")
        if a.get("papers") and at["venues"] and not set(at["venues"]) & {VEN[v] for v in pv if v in VEN}: t.append("出席地≠论文地")
        t.append("求职")
        if j.get("has_cv") == "Yes": t.append("有CV")
        t.append({"Yes": "学生", "No": "非学生"}.get(j.get("student"), "学生?"))
        if j.get("posters_other"): t.append("其他赛道报告")
    return t
for v in ("atl", "syd", "par"):
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), v, "authors.json")
    A = json.load(open(f))
    n = 0
    for a in A:
        j = out.get(str(a["id"]))
        a["tags"] = tags_for(a, j)
        if j:
            a["jobhunter"] = {k: j[k] for k in ("email", "inst", "country", "location", "student", "has_cv", "how", "src")}
            a["attend"] = attend_of(j.get("location"))
            n += 1
        else:
            a.pop("jobhunter", None); a.pop("attend", None)
    json.dump(A, open(f + ".tmp", "w"), ensure_ascii=False); os.replace(f + ".tmp", f)
    print(v, "authors with job-hunter record", n)
ATT = []
for r in att:
    em = (r["Email"] or "").lower()
    pids = re.findall(r"/poster/(\d+)", r.get("Poster Links") or "")
    locs = [x.strip() for x in (r.get("Location") or "").split(",") if x.strip()]
    ATT.append({"id": "att:" + hashlib.sha1(em.encode()).hexdigest()[:12], "name": r["Name"], "email": r["Email"],
                "institution": r.get("Institution") or "", "country": r.get("Country") or "",
                "venues": [VEN[x] for x in locs if x in VEN], "location": r.get("Location") or "",
                "student": r.get("Student"), "has_cv": r.get("Has CV"), "presenting": r.get("Presenting") or "",
                "posters": pids, "track": "workshop/other track" if pids else "",
                "kind": ["job hunter"], "src": r.get("src", "neurips-2026-job-hunters.xlsx"),
                "attend": attend_of(r.get("Location")),
                "tags": tags_for({}, {"location": r.get("Location"), "has_cv": r.get("Has CV"), "student": r.get("Student"), "posters_other": pids})})
H = os.path.dirname(os.path.abspath(__file__))
json.dump(ATT, open(os.path.join(H, "attendees.json"), "w"), ensure_ascii=False)
C = collections.Counter
print("attendees", len(ATT), C(a["location"] for a in ATT).most_common(6), "presenting other-track", sum(1 for a in ATT if a["posters"]))
with open(os.path.expanduser("~/Desktop/NeurIPS 2026/NeurIPS2026-attendees.csv"), "w", encoding="utf-8-sig", newline="") as fh:
    w = csv.writer(fh); cols = ["name", "tags", "email", "institution", "country", "location", "student", "has_cv", "track", "presenting", "posters", "src"]
    w.writerow(cols)
    for a in ATT: w.writerow([", ".join(a[c]) if isinstance(a[c], list) else a[c] for c in cols])

# ---- tag summary over everyone ----
T = collections.Counter()
seen = set()
for v in ("atl", "syd", "par"):
    for a in json.load(open(os.path.join(H, v, "authors.json"))):
        if a["id"] in seen: continue
        seen.add(a["id"]); T.update(a["tags"])
for a in ATT: T.update(a["tags"])
print("people", len(seen) + len(ATT), "(authors", len(seen), "+ attendees", len(ATT), ")")
for k, n in T.most_common(): print(" ", k, n)
