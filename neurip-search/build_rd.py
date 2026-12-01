#!/usr/bin/env python3
"""R&D tables for search.neu.rip (11-23): job-portal job seekers + extracted CV fields → D1 neurip-search-rd.
E-mail from the portal list is kept (Internal mode shows it, 11-23 user); never a phone number. People are keyed by sha1(email)[:12], CVs by sha1(file name)[:12]
(the same cv_id as relink-relay/pool/progress_table.py).

  python3 build_rd.py                  → rd.sql (tables jobseeker, cv) + cv_upload.json (cv_id → local CV file)
  wrangler d1 execute neurip-search-rd --remote --yes --file rd.sql
Inputs: ~/Desktop/NeurIPS 2026/neurips-2026-job-hunters.xlsx (7,126 rows; some e-mails twice → first row kept),
relink-relay/pool/cvs/map.json (file → e-mail, name, author_id), cvs/out/<file>.json (Sonnet extraction),
prebuilt/cv/<file>.json record (location, seeking)."""
import json, os, re, hashlib, glob, openpyxl

POOL = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool"
HERE = os.path.dirname(os.path.abspath(__file__))
q = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"
jstr = lambda v: json.dumps(v, ensure_ascii=False) if v not in (None, "", [], {}) else None

M = json.load(open(f"{POOL}/cvs/map.json"))
by_email = {}
for fn, v in M.items():
    if v.get("email"):
        by_email.setdefault(v["email"].strip().lower(), fn)
pre = {}
for fp in glob.glob(f"{POOL}/prebuilt/cv/*.json"):
    d = json.load(open(fp)); pre[d.get("file")] = d

ws = openpyxl.load_workbook(os.path.expanduser("~/Desktop/NeurIPS 2026/neurips-2026-job-hunters.xlsx"), read_only=True).worksheets[0]
rows = list(ws.iter_rows(values_only=True)); h = rows[0]
sql = ["DROP TABLE IF EXISTS jobseeker;", "DROP TABLE IF EXISTS cv;",
       "CREATE TABLE jobseeker (id TEXT PRIMARY KEY, name TEXT, institution TEXT, country TEXT, venue TEXT, student TEXT, presenting TEXT, has_cv TEXT, cv_id TEXT, author_id TEXT, email TEXT);",
       "CREATE TABLE cv (cv_id TEXT PRIMARY KEY, jobseeker_id TEXT, author_id TEXT, name TEXT, headline TEXT, current_role TEXT, current_org TEXT, location TEXT, graduation_expected TEXT, research_areas TEXT, skills TEXT, languages TEXT, awards TEXT, education TEXT, experience TEXT, publications TEXT, seeking TEXT, summary TEXT, file_ext TEXT);"]
js, cvs, seen_js, seen_cv = [], [], set(), set()
for r in rows[1:]:
    d = dict(zip(h, r)); em = (d.get("Email") or "").strip().lower()
    if not em:
        continue
    jid = hashlib.sha1(em.encode()).hexdigest()[:12]
    if jid in seen_js:          # the portal export lists some people twice
        continue
    seen_js.add(jid)
    fn = by_email.get(em); cid = hashlib.sha1(fn.encode()).hexdigest()[:12] if fn else None
    aid = (M.get(fn) or {}).get("author_id") if fn else None
    js.append((jid, d.get("Name"), d.get("Institution"), d.get("Country"), d.get("Location"), d.get("Student"), d.get("Presenting"), d.get("Has CV"), cid, aid, em))
    if fn and cid not in seen_cv and os.path.exists(f"{POOL}/cvs/out/{fn}.json"):
        seen_cv.add(cid)
        o = json.load(open(f"{POOL}/cvs/out/{fn}.json")); p = (pre.get(fn) or {}).get("record") or {}
        cur = o.get("current") or {}
        cvs.append((cid, jid, aid, o.get("name") or d.get("Name"), o.get("headline"), cur.get("role"), cur.get("org"), p.get("location"), o.get("graduation_expected"),
                    "; ".join(o.get("research_areas") or []), "; ".join(o.get("skills") or []), "; ".join(o.get("languages") or []), "; ".join(o.get("awards") or []),
                    jstr(o.get("education")), jstr(o.get("experience")), jstr(o.get("publications_selected")), jstr(p.get("seeking")), o.get("summary"), os.path.splitext(fn)[1].lower()))
# 11-23: CVs uploaded to the portal after the 11-19 list export (the list API has timed out since): the person is not in the
# xlsx, so no jobseeker row; the cv row carries the name written in the CV. Only files named in cvs-delta-1123/delta.json.
extra = {}
DELTA = os.path.expanduser("~/Desktop/NeurIPS 2026/neurips-portal/cvs-delta-1123/delta.json")
if os.path.exists(DELTA):
    for fn in json.load(open(DELTA))["added"]:
        op = f"{POOL}/cvs/out/{fn}.json"
        if fn in M or not os.path.exists(op):
            continue
        o = json.load(open(op)); cid = hashlib.sha1(fn.encode()).hexdigest()[:12]
        if not o.get("name") or cid in seen_cv:
            continue
        seen_cv.add(cid); cur = o.get("current") or {}; extra[cid] = f"{POOL}/cvs/raw/{fn}"
        # their jobseeker row (11-23, the user: the new people go into search too): the portal names the file after their
        # e-mail without punctuation, so the address printed in the CV that folds to the file name is theirs (same id as
        # the list will give them); institution = where the CV says they are now, else the latest school; has_cv Yes;
        # country / venue / student are not in a CV and stay empty until the list export works again
        flat = fn.split("-NeurIPS-2026")[0].lower(); tp = f"{POOL}/cvs/txt/{fn}.txt"
        em = next((e.lower() for e in re.findall(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", open(tp).read() if os.path.exists(tp) else "") if re.sub(r"[^a-z0-9]", "", e.lower()) == flat), None)
        jid = hashlib.sha1((em or "file:" + fn).encode()).hexdigest()[:12]
        if jid in seen_js:
            continue
        seen_js.add(jid); edu = o.get("education") or []
        js.append((jid, o.get("name"), cur.get("org") or (edu[0].get("school") if edu and isinstance(edu[0], dict) else None), None, None, None, None, "Yes", cid, None, em))
        cvs.append((cid, jid, None, o.get("name"), o.get("headline"), cur.get("role"), cur.get("org"), o.get("location"), o.get("graduation_expected"),
                    "; ".join(o.get("research_areas") or []), "; ".join(o.get("skills") or []), "; ".join(o.get("languages") or []), "; ".join(o.get("awards") or []),
                    jstr(o.get("education")), jstr(o.get("experience")), jstr(o.get("publications_selected")), jstr(o.get("seeking")), o.get("summary"), os.path.splitext(fn)[1].lower()))
for name, data in (("jobseeker", js), ("cv", cvs)):   # D1 caps one statement at 100 KB: batch by size, not count
    batch, size = [], 0
    for row in data:
        v = "(" + ",".join(q(x) for x in row) + ")"
        if batch and size + len(v.encode()) > 80000:
            sql.append(f"INSERT INTO {name} VALUES " + ",".join(batch) + ";"); batch, size = [], 0
        batch.append(v); size += len(v.encode()) + 1
    if batch:
        sql.append(f"INSERT INTO {name} VALUES " + ",".join(batch) + ";")
# full-text table behind the cvs search tool (11-24); after loading rd.sql also rebuild the vectors: POST /admin/cv-index {offset} until done
sql += ["DROP TABLE IF EXISTS cv_fts;", "CREATE VIRTUAL TABLE cv_fts USING fts5(cv_id UNINDEXED, body, tokenize='porter unicode61');",
        "INSERT INTO cv_fts SELECT cv_id, coalesce(headline,'')||' . '||coalesce(current_role,'')||' . '||coalesce(current_org,'')||' . '||coalesce(research_areas,'')||' . '||coalesce(skills,'')||' . '||coalesce(summary,'')||' . '||coalesce(publications,'')||' . '||coalesce(experience,'')||' . '||coalesce(seeking,'') FROM cv;"]
sql += ["CREATE INDEX js_country ON jobseeker(country);", "CREATE INDEX js_author ON jobseeker(author_id);", "CREATE INDEX cv_author ON cv(author_id);"]
open(os.path.join(HERE, "rd.sql"), "w").write("\n".join(sql) + "\n")
up = {hashlib.sha1(fn.encode()).hexdigest()[:12]: f"{POOL}/cvs/raw/{fn}" for fn in M if os.path.exists(f"{POOL}/cvs/raw/{fn}")}
up.update(extra)
json.dump(up, open(os.path.join(HERE, "cv_upload.json"), "w"))
os.chmod(os.path.join(HERE, "rd.sql"), 0o600)
print("jobseekers", len(js), "with cv", sum(1 for x in js if x[8]), "linked to an author", sum(1 for x in js if x[9]), "| cv rows", len(cvs), "| files to upload", len(up))
