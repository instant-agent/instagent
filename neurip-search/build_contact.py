#!/usr/bin/env python3
"""contact table for search.neu.rip Internal mode (11-24 user: 可以显示邮箱 / 导出的 csv 里要有邮箱).
Source: ~/Desktop/NeurIPS 2026/邮件清单-1122.csv (name, emails, sources). One row per person; name_key = lower-cased,
spaces collapsed, for name joins (side_event_person, person, jobseeker); same_name = how many people share that key —
a join on a shared name is a guess and the page/model must say so. Output contact.sql (0600, never committed).
  python3 build_contact.py && wrangler d1 execute neurip-search-rd --remote --yes --file contact.sql"""
import csv, os, re, collections
SRC = os.path.expanduser("~/Desktop/NeurIPS 2026/邮件清单-1122.csv")
HERE = os.path.dirname(os.path.abspath(__file__))
q = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"
key = lambda n: re.sub(r"\s+", " ", (n or "").strip().lower())
rows = [r for r in csv.DictReader(open(SRC, encoding="utf-8-sig")) if r.get("name") and r.get("emails")]
same = collections.Counter(key(r["name"]) for r in rows)
sql = ["DROP TABLE IF EXISTS contact;",
       "CREATE TABLE contact (name TEXT, name_key TEXT, email TEXT, emails TEXT, sources TEXT, same_name INTEGER);"]
batch, size = [], 0
for r in rows:
    ems = [e.strip() for e in re.split(r"[;,\s]+", r["emails"]) if "@" in e]
    if not ems:
        continue
    v = "(" + ",".join([q(r["name"].strip()), q(key(r["name"])), q(ems[0]), q("; ".join(ems)), q(r.get("sources")), str(same[key(r["name"])])]) + ")"
    if batch and size + len(v.encode()) > 80000:
        sql.append("INSERT INTO contact VALUES " + ",".join(batch) + ";"); batch, size = [], 0
    batch.append(v); size += len(v.encode()) + 1
if batch:
    sql.append("INSERT INTO contact VALUES " + ",".join(batch) + ";")
sql.append("CREATE INDEX contact_key ON contact(name_key);")
p = os.path.join(HERE, "contact.sql")
with open(os.open(p, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
    f.write("\n".join(sql))
print("contacts", len(rows), "shared names", sum(1 for k, c in same.items() if c > 1))
