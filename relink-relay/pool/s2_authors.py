#!/usr/bin/env python3
"""Free public API route to author homepages (11-23, the user: Free Public API 值得试试).
Semantic Scholar Graph API (no key; shared pool, so 429 → back off):
  A. POST /paper/batch  (500 ids/request, ARXIV:<id>) → each paper's authors with S2 authorId     [5,561 papers have an arXiv id]
  B. match S2 authors to OUR authors of that paper (same count → by position, checked on the name; else by name)
  C. POST /author/batch (1000 ids/request) → homepage, ORCID, DBLP names, affiliations
Output (resumable, one file per phase) in pool/s2/: paper_authors.json, author_map.json  (our author id → S2 record)
Then s2_homepages.py reads the homepages (1 page/s, mailto + de-obfuscation + name-fit) into openreview/hp_emails.jsonl as id "s2:<authorId>".
Run: SSL_CERT_FILE=/etc/ssl/cert.pem python3 s2_authors.py [--limit-papers N]"""
import json, os, re, sys, time, unicodedata, urllib.request, urllib.error

H = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(H, "s2"); os.makedirs(D, exist_ok=True)
API = "https://api.semanticscholar.org/graph/v1"
LIM = int(sys.argv[sys.argv.index("--limit-papers") + 1]) if "--limit-papers" in sys.argv else 0


def post(path, ids, fields):
    body = json.dumps({"ids": ids}).encode()
    for k in range(8):
        try:
            req = urllib.request.Request(f"{API}{path}?fields={fields}", data=body, headers={"Content-Type": "application/json", "User-Agent": "neurips-research/1 (public API, polite)"})
            return json.loads(urllib.request.urlopen(req, timeout=120).read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(min(60, 5 * (k + 1)) + 2); continue
            raise
        except Exception:
            time.sleep(5 * (k + 1))
    raise RuntimeError("semantic scholar: gave up on " + path)


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s or "") if not unicodedata.combining(c)).lower()


def letters(s):
    return re.sub(r"[^a-z]", "", fold(s))


def toks(s):
    return [t for t in re.sub(r"[^a-z ]", " ", fold(s)).split() if t]


def same_person(a, b):
    """our author name vs S2 author name: equal letters ('Jun-Zhe Yang' = 'Junzhe Yang'), same token set, or same last name + first initial."""
    if letters(a) == letters(b): return True
    ta, tb = toks(a), toks(b)
    if sorted(ta) == sorted(tb): return True
    if ta and tb and ta[-1] == tb[-1] and ta[0][0] == tb[0][0]: return True
    if ta and tb and ta[0] == tb[0] and ta[-1][0] == tb[-1][0] and len(ta) > 1 and len(tb) > 1: return True   # surname given first
    return False


PM = json.load(open(os.path.join(H, "papers_master.json")))
PP = json.load(open(os.path.join(H, "emails/per_paper.json")))
arx = {pid: v["arxiv"] for pid, v in PP.items() if v.get("arxiv") and pid in PM}
pids = sorted(arx)[:LIM] if LIM else sorted(arx)
print("papers with an arXiv id:", len(pids), flush=True)

# A. papers → S2 authors
f_pa = os.path.join(D, "paper_authors.json")
PA = json.load(open(f_pa)) if os.path.exists(f_pa) else {}
todo = [p for p in pids if p not in PA]
for i in range(0, len(todo), 500):
    chunk = todo[i:i + 500]
    res = post("/paper/batch", ["ARXIV:" + re.sub(r"v\d+$", "", arx[p]) for p in chunk], "authors.authorId,authors.name")
    for p, r in zip(chunk, res):
        PA[p] = [{"id": a.get("authorId"), "name": a.get("name")} for a in (r or {}).get("authors", [])] if r else None
    json.dump(PA, open(f_pa, "w")); print("A:", min(i + 500, len(todo)), "/", len(todo), flush=True); time.sleep(1.5)

# B. match to our authors
mine = {}   # our author id → (name, s2 id, paper)
ok = amb = 0
for p in pids:
    s2 = PA.get(p)
    if not s2: continue
    ours = [(a["id"], a["name"]) for a in PM[p].get("authors", [])]
    if len(ours) == len(s2):
        pairs = list(zip(ours, s2))
    else:
        pairs = []
        for oid, on in ours:
            c = [x for x in s2 if x["id"] and same_person(on, x["name"])]
            if len(c) == 1: pairs.append(((oid, on), c[0]))
    for (oid, on), x in pairs:
        if x["id"] and same_person(on, x["name"]):
            if oid in mine and mine[oid][1] != x["id"]: amb += 1; continue
            mine[oid] = (on, x["id"], p); ok += 1
print("B: our authors matched to an S2 author:", len(mine), "| conflicting ids skipped:", amb, flush=True)

# C. S2 author details
f_am = os.path.join(D, "author_map.json")
AM = json.load(open(f_am)) if os.path.exists(f_am) else {}
need = sorted({v[1] for v in mine.values()} - {a["s2"] for a in AM.values()})
detail = {}
f_det = os.path.join(D, "author_details.json")
if os.path.exists(f_det): detail = json.load(open(f_det))
need = [s for s in need if s not in detail]
for i in range(0, len(need), 1000):
    chunk = need[i:i + 1000]
    res = post("/author/batch", chunk, "name,homepage,externalIds,affiliations,paperCount,url")
    for s, r in zip(chunk, res):
        if r: detail[s] = {"name": r.get("name"), "homepage": r.get("homepage"), "ext": r.get("externalIds") or {}, "aff": r.get("affiliations") or [], "n": r.get("paperCount")}
    json.dump(detail, open(f_det, "w")); print("C:", min(i + 1000, len(need)), "/", len(need), flush=True); time.sleep(1.5)
AM = {oid: {"s2": s2, "name": n, "paper": p, **{k: detail.get(s2, {}).get(k) for k in ("homepage", "ext", "aff", "n")}} for oid, (n, s2, p) in mine.items()}
json.dump(AM, open(f_am, "w"))
hp = sum(1 for a in AM.values() if a.get("homepage"))
orc = sum(1 for a in AM.values() if (a.get("ext") or {}).get("ORCID"))
dbl = sum(1 for a in AM.values() if (a.get("ext") or {}).get("DBLP"))
print(f"authors with an S2 record {len(AM)} | homepage {hp} | ORCID {orc} | DBLP {dbl}")
