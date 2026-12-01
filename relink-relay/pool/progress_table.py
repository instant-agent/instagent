#!/usr/bin/env python3
"""Per-person processing status (11-23, for qi: which people went through which step, which did not).
Writes two CSVs into ~/Desktop/NeurIPS 2026/ — flags and sources only, never an e-mail address:
  处理进度-作者-<mmdd>.csv  one row per author (papers_master.json): arXiv PDF read, e-mail found (source), OpenReview
                           profile, homepage read, homepage e-mail, own social accounts, has a portal CV, next step
  处理进度-CV-<mmdd>.csv    one row per job-portal CV: text, extracted, prebuilt, written to the relay (listed / unlisted)
Run: python3 progress_table.py [--d1]
  --d1  also reload D1 instagent-neurips-public-context tables progress_author / progress_cv (11-23: refreshed every hourly report)"""
import json, os, re, glob, csv, time, unicodedata, collections

H = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.expanduser("~/Desktop/NeurIPS 2026")
TAG = time.strftime("%m%d")
fold = lambda s: " ".join(re.sub(r"[^a-z ]", " ", "".join(c for c in unicodedata.normalize("NFKD", s or "") if not unicodedata.combining(c)).lower()).split())
J = lambda p, d=None: json.load(open(os.path.join(H, p))) if os.path.exists(os.path.join(H, p)) else d
L = lambda p: [json.loads(l) for l in open(os.path.join(H, p)) if l.strip()] if os.path.exists(os.path.join(H, p)) else []

PM = J("papers_master.json", {})
BA = J("emails/by_author.json", {})                 # author id -> arXiv PDF e-mails
PP = J("emails/per_paper.json", {})                 # paper id read on arXiv
DONE = J("openreview/papers_done.json", {})         # paper id -> profiles seen
PROF = L("openreview/profiles.jsonl")
HP = {r["id"]: r for r in L("openreview/hp_emails.jsonl")}
for r in L("openreview/hp_social.jsonl"):
    if r["id"] in HP and "social" in r and "social" not in HP[r["id"]]:
        HP[r["id"]]["social"] = r["social"]
CVMAP = J("cvs/map.json", {})
CV_AUTH = {str(v["author_id"]) for v in CVMAP.values() if v.get("author_id")}

# OpenReview profile per (paper, folded name)
prof_by = {}
for r in PROF:
    if r.get("pid") and r.get("name"):
        prof_by[(str(r["pid"]), fold(r["name"]))] = r

# rows from the public-API route (ORCID / Semantic Scholar homepages, public_api_contacts.py): id "orcid:…" / "s2:…", pid = a paper, name = the author's name
extra = {}
for i, r in HP.items():
    if str(i).startswith(("orcid:", "s2:")) and r.get("pid") and r.get("name"):
        k = (str(r["pid"]), fold(r["name"]))
        if k not in extra or (r.get("fit") and not extra[k].get("fit")): extra[k] = r

authors = collections.OrderedDict()
for pid, p in PM.items():
    for a in p.get("authors", []):
        aid = str(a.get("id") or "")
        if not aid:
            continue
        x = authors.setdefault(aid, {"id": aid, "name": a.get("name", ""), "inst": a.get("inst", ""), "papers": [], "venue": set()})
        x["papers"].append(pid)
        v = p.get("portal_location") or (p.get("session") or "").split(" ")[0]
        if v: x["venue"].add(v)

rows, tally = [], collections.Counter()
for aid, x in authors.items():
    on_arxiv = any(pid in PP for pid in x["papers"])
    pdf_email = aid in BA
    or_tried = any(pid in DONE for pid in x["papers"])
    prof = next((prof_by.get((pid, fold(x["name"]))) for pid in x["papers"] if (pid, fold(x["name"])) in prof_by), None)
    hp_url = bool(prof and any(k == "Homepage" for k, u in prof.get("links", [])))
    hp = HP.get(prof["id"]) if prof else None
    hpx = next((extra[(pid, fold(x["name"]))] for pid in x["papers"] if (pid, fold(x["name"])) in extra), None)
    if hpx and not (hp and (hp.get("fit") or hp.get("social"))):
        hp = hpx
        hp_url = hp_url or "orcid.org" not in (hpx.get("url") or "")
    hp_read = "error" if hp and hp.get("error") else ("yes" if hp else "")
    hp_email = bool(hp and hp.get("fit"))
    social = sorted(k for k, v in ((hp or {}).get("social") or {}).items() if v.get("conf") == "own")
    has_email = pdf_email or hp_email
    src = "+".join(s for s, ok in (("arxiv-pdf", pdf_email), ("homepage", hp_email)) if ok)
    if has_email: nxt = "done (e-mail)" + ("" if social else "; social: find homepage")
    elif not on_arxiv: nxt = "read OpenReview final PDF (paper not on arXiv)"
    elif not or_tried: nxt = "LaTeX source / OpenReview profile → homepage"
    elif prof and hp_url and not hp: nxt = "read homepage"
    else: nxt = "no free source left (paid lookup is Yi's call)"
    rows.append({"author_id": aid, "name": x["name"], "institution": x["inst"], "venue": "/".join(sorted(x["venue"])), "papers": len(x["papers"]),
                 "paper_on_arxiv_read": "yes" if on_arxiv else "", "email_found": "yes" if has_email else "", "email_source": src,
                 "openreview_paper_done": "yes" if or_tried else "", "openreview_profile": prof["id"] if prof else "",
                 "homepage_linked": "yes" if hp_url else "", "homepage_read": hp_read, "homepage_email": "yes" if hp_email else "",
                 "own_social": " ".join(social), "portal_cv": "yes" if aid in CV_AUTH else "", "next_step": nxt})
    tally["authors"] += 1; tally["email"] += has_email; tally["arxiv_read"] += on_arxiv; tally["profile"] += bool(prof); tally["social"] += bool(social)
    tally["next: " + nxt.split(";")[0]] += 1

fa = os.path.join(OUT, f"处理进度-作者-{TAG}.csv")
with open(fa, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

# job-portal CVs
pre = {}
for fp in glob.glob(os.path.join(H, "prebuilt/cv/*.json")):
    d = json.load(open(fp)); pre[d.get("file")] = d.get("handle")
listed, unlisted = set(), set()
for lg, bucket in (("cvs/publish500.log", listed), ("cvs/ingest_unlisted.log", unlisted), ("cvs/ingest_rest.log", unlisted)):
    p = os.path.join(H, lg)
    if os.path.exists(p):
        for l in open(p):
            m = re.match(r"\s*([a-z0-9-]+-[at][0-9a-f]+)\s+(?:True\b|\{.*'ok': True)", l)
            if m: bucket.add(m.group(1))
crow = []
for fn, v in CVMAP.items():
    h = pre.get(fn, "")
    crow.append({"cv_file_id": __import__("hashlib").sha1(fn.encode()).hexdigest()[:12], "name": v.get("name", ""), "author_id": v.get("author_id") or "",
                 "text": "yes" if os.path.exists(os.path.join(H, "cvs/txt", fn + ".txt")) or glob.glob(os.path.join(H, "cvs/txt", fn + "*")) else "",
                 "extracted": "yes" if os.path.exists(os.path.join(H, "cvs/out", fn + ".json")) else "",
                 "prebuilt_handle": h, "relay": "listed" if h in listed else ("unlisted" if h in unlisted else ("" if not h else "not written"))})
fc = os.path.join(OUT, f"处理进度-CV-{TAG}.csv")
with open(fc, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(crow[0])); w.writeheader(); w.writerows(crow)
ct = collections.Counter(r["relay"] or "no prebuilt" for r in crow)
print(fa); print(dict(tally)); print(fc); print(len(crow), "extracted", sum(r["extracted"] == "yes" for r in crow), dict(ct))

if "--d1" in __import__("sys").argv:
    import subprocess, tempfile
    q = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"
    today = time.strftime("%Y-%m-%d %H:%M")
    out = ["DROP TABLE IF EXISTS progress_author;", "DROP TABLE IF EXISTS progress_cv;"]
    for name, data, pk in (("progress_author", rows, "author_id"), ("progress_cv", crow, "cv_file_id")):
        cols = list(data[0])
        out.append(f"CREATE TABLE {name} ({', '.join(c + (' TEXT PRIMARY KEY' if c == pk else ' TEXT') for c in cols)}, updated TEXT);")
        for i in range(0, len(data), 200):
            out.append(f"INSERT INTO {name} ({','.join(cols)},updated) VALUES " + ",".join("(" + ",".join(q(r[c]) for c in cols) + f",'{today}')" for r in data[i:i + 200]) + ";")
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False) as f:
        f.write("\n".join(out) + "\n"); fn = f.name
    r = subprocess.run(["arch", "-arm64", "npx", "--yes", "wrangler@4", "d1", "execute", "instagent-neurips-public-context", "--remote", "--yes", "--file", fn],
                       cwd=os.path.expanduser("~/Desktop/NeurIPS 2026/mail-service"), capture_output=True, text=True)
    os.unlink(fn)
    print("d1:", "ok" if r.returncode == 0 else "FAILED " + (r.stderr or r.stdout)[-300:], today)
