import json, glob, os, re, csv, unicodedata, collections
import openpyxl
P = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/"
os.chdir(P)
EM = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+")
BAD = re.compile(r"\.(png|jpg|jpeg|gif|pdf|svg)$|^(example|your|name|email|xxx)@|@(example|domain|email)\.", re.I)

def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s or "") if not unicodedata.combining(c)).lower()

def toks(n):
    return [t for t in re.sub(r"[^a-z ]", " ", fold(n)).split() if len(t) >= 2]

def fits(name, email):
    loc = re.sub(r"[^a-z]", "", fold(email.split("@")[0]))
    ts = toks(name)
    if not ts:
        return False
    if any(len(t) >= 3 and t in loc for t in ts):
        return True
    if len(ts) >= 2 and (ts[0][0] + ts[-1] in loc or ts[-1][0] + ts[0] in loc or ts[0] + ts[-1][0] in loc):
        return True
    return False

parent = {}
def find(x):
    while parent.setdefault(x, x) != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x
def union(a, b):
    parent[find(a)] = find(b)

info = collections.defaultdict(lambda: {"names": set(), "src": collections.defaultdict(set)})  # email -> data

def add(email, name, src, tag=None):
    email = email.lower().strip().rstrip(".")
    if not email or BAD.search(email):
        return None
    info[email]["names"].add(name or "")
    info[email]["src"][src].add(tag or "")
    find("e:" + email)
    return email

def sheet(f):
    rows = list(openpyxl.load_workbook(f, read_only=True).worksheets[0].iter_rows(values_only=True))
    return [dict(zip(rows[0], r)) for r in rows[1:]]

d = os.path.expanduser("~/Desktop/NeurIPS 2026/")
# portal
portal = {}
for f in ("neurips-2026-job-hunters.xlsx", "job-hunters.xlsx"):
    for r in sheet(d + f):
        e = add(r.get("Email") or "", r.get("Name"), "portal", r.get("Location"))
        if e:
            portal[e] = r
# portal <-> author
jh = json.load(open("emails/jobhunters.json"))
for aid, r in jh.items():
    e = (r.get("email") or "").lower().strip()
    if e:
        union("e:" + e, "a:" + aid)
# authors (PDF)
by = json.load(open("emails/by_author.json"))
for aid, a in by.items():
    for e in a["emails"]:
        e2 = add(e, a["name"], "author-pdf", a["venue"])
        if e2:
            union("e:" + e2, "a:" + aid)
# CV
mp = json.load(open("cvs/map.json"))
cvown = cvother = 0
cv_unverified = set()
for fn, m in mp.items():
    t = ""
    p = "cvs/txt/" + fn + ".txt"
    if os.path.exists(p):
        t = open(p, errors="ignore").read()
    base = (m.get("email") or "").lower()
    name = m.get("name") or ""
    if base:
        add(base, name, "cv-file", "")
        if m.get("author_id"):
            union("e:" + base, "a:" + str(m["author_id"]))
    for e in {x.lower().rstrip(".") for x in EM.findall(t)}:
        if BAD.search(e):
            continue
        if e == base:
            continue
        if fits(name, e):
            add(e, name, "cv-text", "own")
            if base:
                union("e:" + e, "e:" + base)
            cvown += 1
        else:
            cv_unverified.add(e)
            cvother += 1
# OpenReview homepages (openreview/hp_emails.jsonl): name-fitting addresses, joined to the paper's author of the same name
import ast
pm = json.load(open("papers_master.json"))
hp_n = 0
for l in open("openreview/hp_emails.jsonl"):
    r = json.loads(l)
    if not r.get("fit"):
        continue
    aid = None
    try:
        au = ast.literal_eval(pm.get(r.get("pid"), {}).get("authors", "[]"))
    except Exception:
        au = []
    nf = fold(r["name"]).strip()
    for a in au:
        if fold(a.get("name", "")).strip() == nf:
            aid = a.get("id")
    for e in r["fit"]:
        e2 = add(e, r["name"], "homepage", r["id"])
        if e2:
            hp_n += 1
            if aid:
                union("e:" + e2, "a:" + str(aid))
print("homepage emails added", hp_n)
# persons
groups = collections.defaultdict(list)
for e in info:
    groups[find("e:" + e)].append(e)
print("distinct emails total", len(info))
print("by source:", {s: len({e for e in info if s in info[e]["src"]}) for s in ("portal", "author-pdf", "cv-file", "cv-text", "homepage")})
print("persons (merged)", len(groups))
multi = [g for g in groups.values() if len(g) >= 2]
print("persons with >=2 emails", len(multi), "max", max(len(g) for g in groups.values()))
print("emails sitting in those", sum(len(g) for g in multi))
print("cv-text own extra", cvown, "unverified (not name-like; could be referees)", len(cv_unverified - set(info)))
srcset = collections.Counter(tuple(sorted(s for s in ("portal", "author-pdf", "cv-file", "cv-text", "homepage") if any(s in info[e]["src"] for e in g))) for g in groups.values())
for k, v in srcset.most_common():
    print(v, k)
# domains
dom = collections.Counter(e.split("@")[1] for e in info)
print("gmail-ish", sum(v for k, v in dom.items() if k in ("gmail.com", "outlook.com", "hotmail.com", "163.com", "qq.com", "126.com", "yahoo.com", "icloud.com")))
# write csv
out = d + "邮件清单-1122.csv"
with open(out, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow(["name", "emails", "sources", "n_emails"])
    for g in groups.values():
        names = collections.Counter(n for e in g for n in info[e]["names"] if n)
        nm = names.most_common(1)[0][0] if names else ""
        srcs = sorted({s for e in g for s in info[e]["src"]})
        w.writerow([nm, " ; ".join(sorted(g)), ",".join(srcs), len(g)])
print("wrote", out)
json.dump(sorted(cv_unverified - set(info))[:50], open("/dev/stdout", "w"))
