#!/usr/bin/env python3
"""js_paper (11-23): each linked job seeker's NeurIPS papers, copied from the public D1 into neurip-search-rd,
so "job seekers with an oral" is one query (the two databases cannot be joined). Public data only.
  python3 build_js_paper.py <author_ids.json>  → js_paper.sql ; then wrangler d1 execute neurip-search-rd --remote --file js_paper.sql"""
import json, sys, subprocess, os
HERE = os.path.dirname(os.path.abspath(__file__))
ids = json.load(open(sys.argv[1])); rows = []
for i in range(0, len(ids), 400):
    chunk = ",".join("'" + str(x).replace("'", "") + "'" for x in ids[i:i + 400])
    q = ("SELECT a.person_id author_id, p.id paper_id, p.title, p.decision, p.eventtype, p.venue, p.session, p.start_utc, a.pos, a.of_n "
         f"FROM authorship a JOIN paper p ON p.id = a.paper_id WHERE a.person_id IN ({chunk})")
    out = subprocess.run(["arch", "-arm64", "npx", "wrangler@4", "d1", "execute", "instagent-neurips-public-context", "--remote", "--json", "--command", q],
                         cwd=HERE, capture_output=True, text=True).stdout
    rows += json.loads(out)[0]["results"]
cols = ["author_id", "paper_id", "title", "decision", "eventtype", "venue", "session", "start_utc", "pos", "of_n"]
qv = lambda v: "NULL" if v in (None, "") else (str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
sql = ["DROP TABLE IF EXISTS js_paper;", "CREATE TABLE js_paper (" + ", ".join(cols) + ");"]
b, size = [], 0
for r in rows:
    v = "(" + ",".join(qv(r.get(c)) for c in cols) + ")"
    if b and size + len(v.encode()) > 80000:
        sql.append("INSERT INTO js_paper VALUES " + ",".join(b) + ";"); b, size = [], 0
    b.append(v); size += len(v.encode()) + 1
if b: sql.append("INSERT INTO js_paper VALUES " + ",".join(b) + ";")
sql.append("CREATE INDEX jsp_author ON js_paper(author_id);")
open(os.path.join(HERE, "js_paper.sql"), "w").write("\n".join(sql) + "\n")
print("rows", len(rows), "authors", len({r["author_id"] for r in rows}))
