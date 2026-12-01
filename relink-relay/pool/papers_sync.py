#!/usr/bin/env python3
"""One paper list from every source, schedule fields from the official page (user 11-19).

Sources
  atl/np26.json              official page, 11-11 (what the author pools were built from)
  newest atl/np26-MMDD.json  official page, refreshed daily by neurips_sched (09:00)
  portal CSV                 sponsor portal export (Recruitment & Data → Papers); may be older than the page

Rules (user 11-19: 两边的论文都保留，但是官方议程里按官方页面更新的。这个excel未必比页面新)
  - every paper seen in any source is kept; none is deleted
  - session / time / poster position / room come from the newest official page; the portal fills only papers
    the page does not have (source noted), and abstract / institutions where the page has none
  - status: 官方页面 / 官方页面已撤下 (seen 11-11, not today) / 官方页面暂无场次 / 仅门户导出
  - {atl,syd,par}/authors.json: paper entries get the newest schedule; papers new to a venue add their authors

Usage: python3 papers_sync.py   → papers_master.json + ~/Desktop/NeurIPS 2026/NeurIPS2026-论文总表.csv
"""
import csv, glob, json, os, re, shutil, time

HERE = os.path.dirname(os.path.abspath(__file__))
PORTAL = os.path.expanduser("~/Desktop/NeurIPS 2026/neurips-portal/papers-papers_2026.csv")
OUT_CSV = os.path.expanduser("~/Desktop/NeurIPS 2026/NeurIPS2026-论文总表.csv")
VEN = {"Atlanta": "atl", "Sydney": "syd", "Paris": "par"}


def oid(u):
    m = re.search(r"id=([\w-]+)", u or "")
    return m.group(1) if m else None


def venue(s):
    w = (s or "").split()
    return w[0] if w and w[0] in VEN else ""


def main():
    newest = max(glob.glob(os.path.join(HERE, "atl", "np26-*.json")))
    tag = os.path.basename(newest)[5:9]
    old = {str(p["id"]): p for p in json.load(open(os.path.join(HERE, "atl", "np26.json")))["results"]}
    new = {str(p["id"]): p for p in json.load(open(newest))["results"]}
    portal = {}
    for r in csv.DictReader(open(PORTAL, encoding="utf-8-sig")):
        i = oid(r.get("OpenReview Link"))
        if i:
            portal.setdefault(i, []).append(r)
    by_oid = {}
    for src in (old, new):
        for pid, p in src.items():
            o = oid(p.get("paper_url"))
            if o:
                by_oid[o] = pid

    M = {}
    for pid in list(old) + [x for x in new if x not in old]:
        p = new.get(pid) or old[pid]
        o = oid(p.get("paper_url"))
        pr = (portal.get(o) or [{}])[0] if o else {}
        if pid in new:
            st = "官方页面" if new[pid].get("session") else "官方页面暂无场次"
        else:
            st = f"官方页面已撤下 (11-11 有，{tag} 无)"
        sess = (new.get(pid) or {}).get("session") or ""
        d = {"pid": pid, "openreview": o, "title": p["name"], "status": st,
             "session": sess, "start": ((new.get(pid) or {}).get("starttime") or "")[:16],
             "poster": (new.get(pid) or {}).get("poster_position") or "", "room": (new.get(pid) or {}).get("room_name") or "",
             "sched_src": f"官方页面 {tag}" if sess else "",
             "session_1111": old[pid].get("session") if pid in old else "",
             "authors": [{"id": str(a["id"]), "name": a["fullname"], "inst": a.get("institution") or ""} for a in p["authors"]],
             "in_portal": bool(pr), "portal_session": pr.get("Parent Event", ""), "portal_location": pr.get("Location", ""),
             "abstract": pr.get("Abstract", ""), "institutions": pr.get("Institutions", ""),
             "decision": p.get("decision") or "", "neurips": f"https://neurips.cc/virtual/2026/poster/{pid}"}
        if not sess and pr.get("Parent Event"):
            d.update(session=pr["Parent Event"], poster=pr.get("Poster Position", ""), sched_src="门户导出 (官方页面无场次)")
        elif not sess and d["session_1111"]:
            d.update(session=d["session_1111"], sched_src="官方页面 11-11 (今日已无)")
        M[pid] = d
    for o, rows in portal.items():           # papers only in the export (none on 11-19, kept for later exports)
        if o in by_oid:
            continue
        r = rows[0]
        M["or:" + o] = {"pid": "or:" + o, "openreview": o, "title": r["Title"], "status": "仅门户导出", "session": r["Parent Event"],
                        "start": "", "poster": r.get("Poster Position", ""), "room": "", "sched_src": "门户导出",
                        "session_1111": "", "authors": [{"id": "", "name": n.strip(), "inst": ""} for n in r["Authors"].split(";") if n.strip()],
                        "in_portal": True, "portal_session": r["Parent Event"], "portal_location": r.get("Location", ""),
                        "abstract": r.get("Abstract", ""), "institutions": r.get("Institutions", ""), "decision": "", "neurips": ""}
    json.dump(M, open(os.path.join(HERE, "papers_master.json"), "w"), ensure_ascii=False)

    # ---- author pools ----
    report = {"updated": 0, "added_papers": [], "added_authors": 0, "withdrawn_marked": 0}
    for vname, v in VEN.items():
        f = os.path.join(HERE, v, "authors.json")
        shutil.copy(f, f + f".bak-{time.strftime('%m%d')}")
        A = json.load(open(f))
        byid = {str(a["id"]): a for a in A}
        have = set()
        for a in A:
            for pp in a["papers"]:
                have.add(pp["pid"])
                d = M.get(pp["pid"])
                if not d:
                    continue
                before = (pp.get("session"), pp.get("start"), pp.get("poster"))
                if d["status"].startswith("官方页面已撤下"):
                    pp["status"] = d["status"]
                    report["withdrawn_marked"] += 1
                elif d["sched_src"].startswith("官方页面 " + tag):
                    pp.update(session=d["session"], start=d["start"], poster=d["poster"], room=d["room"])
                    pp.pop("status", None)
                else:
                    pp["status"] = d["status"]
                pp["sched_src"] = d["sched_src"]
                report["updated"] += before != (pp.get("session"), pp.get("start"), pp.get("poster"))
        for pid, d in M.items():                       # papers now at this venue that the pool lacks
            if venue(d["session"]) != vname or pid in have or pid.startswith("or:"):
                continue
            names = [x["name"] for x in d["authors"]]
            for i, x in enumerate(d["authors"]):
                a = byid.get(x["id"])
                if not a:
                    a = {"id": x["id"], "name": x["name"], "institution": x["inst"], "papers": [], "added": f"papers_sync {tag}"}
                    A.append(a); byid[x["id"]] = a
                    report["added_authors"] += 1
                a["papers"].append({"pid": pid, "title": d["title"], "session": d["session"], "start": d["start"], "pos": i + 1,
                                    "of": len(names), "openreview": f"https://openreview.net/forum?id={d['openreview']}" if d["openreview"] else "",
                                    "neurips": d["neurips"], "coauthors": [n for n in names if n != x["name"]],
                                    "poster": d["poster"], "room": d["room"], "sched_src": d["sched_src"]})
            report["added_papers"].append((vname, d["title"][:70], len(names)))
        json.dump(A, open(f + ".tmp", "w"), ensure_ascii=False)
        os.replace(f + ".tmp", f)

    cols = ["status", "title", "session", "start", "poster", "room", "sched_src", "session_1111", "portal_session",
            "authors", "institutions", "openreview", "neurips", "decision"]
    with open(OUT_CSV, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(cols)
        for d in sorted(M.values(), key=lambda d: (d["status"] != "官方页面", d["session"], d["poster"])):
            w.writerow([("; ".join(x["name"] for x in d[c]) if c == "authors" else d[c]) for c in cols])
    st = {}
    for d in M.values():
        st[d["status"]] = st.get(d["status"], 0) + 1
    report["status"] = st
    report["moved_since_1111"] = sum(1 for d in M.values() if d["session_1111"] and d["session"] and d["session"] != d["session_1111"])
    json.dump(report, open(os.path.join(HERE, "papers_sync_report.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
