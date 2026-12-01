#!/usr/bin/env python3
"""RETIRED (11-29, the user: "停用旧导入脚本"). Do not run, do not load what it wrote. Its table holds every attendee's
e-mail, and its load step put that table into instagent-neurips-public-context, which neu.rip, the Relay and
search.neu.rip read. On 11-24 attendee and contact_email moved to the private D1 (instagent-neurips-private-rnd) and
were dropped from the library; the job-portal people now come from neurip-search-rd.jobseeker into the private
invitee tables (relink-relay/pool/invitee_build.mjs, docs/INVITEE-CONTEXT.md). Running it stops at once; the code below
is kept only as the record of how the 11-23 table was built.

Public context library, attendees (11-23, the user: "institution 不放字段？？？…这个很奇怪", relayed by the interface
session): the people on the NeurIPS 2026 attendee list get their own table with their fields as columns, so the relay can
find and count people by organisation ("我想看看有哪些大客户来 比如大公司的人"). Until now only the 166 with a CV were in the
library, as person_draft rows with name and institution inside a JSON blob.

  (was: python3 pubctx_attendees.py → table attendee in pubctx/pubctx.sqlite + pubctx/attendees.sql; its load into
  the public library is withdrawn, see above)

Ids are "att:" + sha1(lower e-mail)[:12], the same as jobhunters.py and the person_draft rows, so the two join.
email: the address on the list, as a column (11-23, the user: "No email column. 感觉应该有这一列"), so a mail to an attendee
joins by id; the programme tool never prints it (public-context.js attLine), only mail sending reads it.
Kept out: the list's file name and its tags, has_cv (internal).
job_seeking: 1 for everyone on the NeurIPS job-hunters list, which is every row of this file today (11-23, the user: "是否找工作
的话，这个jobhunter里的都包括啊"), so "who is looking for a job" is a query, not a guess. The institution is linked to org (ror_id) the way
the authors' are: the exact string in org_alias, then the hand-checked table (org_manual.json), then a name that equals
an org's name or a known alias, word for word.
"""
import csv, hashlib, json, os, re, sqlite3, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pubctx_build import OUT, DB, manual_org, words, inst_of  # noqa: E402

CSV = os.environ.get("ATTENDEES_CSV") or os.path.expanduser("~/Desktop/NeurIPS 2026/NeurIPS2026-attendees.csv")
VEN = {"Sydney": "Sydney", "Atlanta": "Atlanta", "Paris": "Paris"}
TABLE = """CREATE TABLE attendee (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, country TEXT,
  location TEXT, venues TEXT, student TEXT, track TEXT, presenting TEXT, posters TEXT, job_seeking INTEGER, src TEXT,
  email TEXT);
CREATE INDEX attendee_ror ON attendee (ror_id);
CREATE INDEX attendee_inst ON attendee (institution);
CREATE INDEX attendee_job ON attendee (job_seeking);"""


def main():
    c = sqlite3.connect(DB)
    alias = dict(c.execute("select raw, ror_id from org_alias"))
    byname = {}
    for rid, name in c.execute("select ror_id, name from org"):
        byname.setdefault(" ".join(words(name)), rid)
    for raw, rid in alias.items():
        byname.setdefault(" ".join(words(raw)), rid)
    c.executescript("DROP TABLE IF EXISTS attendee;\n" + TABLE)
    c.execute("INSERT OR REPLACE INTO source VALUES ('attendees', 'list', NULL, ?, ?)",
              (str(int(os.path.getmtime(CSV))), "NeurIPS 2026 job-hunters list (attendees looking for a job): name, institution, country, where they attend, student, track, what they present"))
    n = linked = 0
    rows = list(csv.DictReader(open(CSV, encoding="utf-8-sig")))
    for r in rows:
        em = (r.get("email") or "").strip().lower()
        if not em or not (r.get("name") or "").strip():
            continue
        inst = inst_of((r.get("institution") or "").strip()) or ""
        rid = None
        if inst:
            rid = alias.get(inst)
            if not rid:
                v = manual_org(inst)
                if v:
                    rid = v["ror"]
                    c.execute("INSERT OR IGNORE INTO org VALUES (?, ?, ?, ?, 'ror+manual')", (rid, v["name"], ",".join(v.get("types") or []), v.get("country")))
            if not rid:
                rid = byname.get(" ".join(words(inst)))
        linked += bool(rid)
        loc = (r.get("location") or "").strip()
        venues = ",".join(VEN[x.strip()] for x in loc.split(",") if x.strip() in VEN)
        c.execute("INSERT OR REPLACE INTO attendee VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            "att:" + hashlib.sha1(em.encode()).hexdigest()[:12], r["name"].strip(), inst or None, rid,
            (r.get("country") or "").strip() or None, loc or None, venues or None,
            (r.get("student") or "").strip() or None, (r.get("track") or "").strip() or None,
            (r.get("presenting") or "").strip() or None, (r.get("posters") or "").strip() or None,
            1 if "job-hunters" in (r.get("src") or "") else 0, "attendees", em))
        n += 1
    c.commit()
    # the file to load: the table, the source row, and any org rows the hand-checked table added
    with open(os.path.join(OUT, "attendees.sql"), "w") as f:
        f.write("DROP TABLE IF EXISTS attendee;\n" + TABLE + "\n")
        for line in c.iterdump():
            if line.startswith('INSERT INTO "attendee" ') or (line.startswith('INSERT INTO "source" ') and "'attendees'" in line):
                f.write(line.replace('INSERT INTO "source"', 'INSERT OR REPLACE INTO "source"', 1) + "\n")
            elif line.startswith('INSERT INTO "org" '):
                f.write(line.replace('INSERT INTO "org"', 'INSERT OR IGNORE INTO "org"', 1) + "\n")
    att = set(r[0] for r in c.execute("select id from attendee"))
    drafts = 0
    try:
        drafts = c.execute("select count(*) from person_draft").fetchone()[0]
    except sqlite3.Error:
        pass
    print(json.dumps({"rows": len(rows), "attendees": n, "linked_to_org": linked, "person_draft_local": drafts,
                      "top_orgs": c.execute("select o.name, o.types, count(*) n from attendee a join org o on o.ror_id = a.ror_id group by o.ror_id order by n desc limit 12").fetchall(),
                      "unlinked_top": c.execute("select institution, count(*) n from attendee where ror_id is null and institution is not null group by 1 order by n desc limit 12").fetchall()},
                     ensure_ascii=False, indent=1))


RETIRED = ("pubctx_attendees.py is retired (11-29): attendee e-mails belong in the private D1 only. "
           "Use relink-relay/pool/invitee_build.mjs; see docs/INVITEE-CONTEXT.md.")

if __name__ == "__main__":
    sys.exit(RETIRED)
