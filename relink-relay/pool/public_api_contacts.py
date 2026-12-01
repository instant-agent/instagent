#!/usr/bin/env python3
"""Contacts from public, key-free sources (11-23, the user: Free Public API 值得试试). Needs s2/author_map.json (s2_authors.py) and openreview/profiles.jsonl.
  1. ORCID public API (pub.orcid.org, no token, 1 request/s): for every ORCID we have (OpenReview profile links + Semantic Scholar ids)
     /person → public e-mails, researcher-urls (homepage, GitHub, X, LinkedIn…). Rows "orcid:<id>".
  2. Homepages found by Semantic Scholar (homepage field) and by ORCID researcher-urls: read like hp_read.py (1 page/s, 15 s timeout,
     600 KB, mailto + "[at]/(dot)" de-obfuscation, name-fit, own/likely social accounts). Rows "s2:<authorId>" / "orcid:<id>".
All rows go to openreview/hp_emails.jsonl (same format as the OpenReview homepage reader: id, name, pid, url, all, fit, social[, error]),
so the merge (count3 / emails_merge.py), progress_table.py and export_qi.py pick them up. Resumable (ids already in the file are skipped).
Never solves a challenge: a "not a bot" page, a 403 or 429 on the host ends that source for this run.
Run: SSL_CERT_FILE=/etc/ssl/cert.pem python3 public_api_contacts.py"""
import html as HT, json, os, re, sys, time, urllib.request, urllib.error

H = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, H); sys.path.insert(0, os.path.join(H, "openreview"))
from emails import emails_in, score
from social import social_links

OUT = os.path.join(H, "openreview/hp_emails.jsonl")
done = {json.loads(l)["id"] for l in open(OUT) if l.strip()} if os.path.exists(OUT) else set()
urls_done = {json.loads(l).get("url") for l in open(OUT) if l.strip()} if os.path.exists(OUT) else set()
UA = "neurips-research/1 (polite crawl; 1 request/s)"
BOT = re.compile(r"not a bot|verify you are human|just a moment|captcha|access denied|attention required", re.I)


def emit(rec):
    with open(OUT, "a") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    done.add(rec["id"]); urls_done.add(rec.get("url"))


def deobf(t):
    t = HT.unescape(t)
    t = re.sub(r"\s*\[\s*at\s*\]\s*|\s*\(\s*at\s*\)\s*|\s*\{\s*at\s*\}\s*|\s+at\s+(?=[\w-]+\s*(?:\[?dot\]?|\.))", "@", t, flags=re.I)
    return re.sub(r"\s*\[\s*dot\s*\]\s*|\s*\(\s*dot\s*\)\s*|\s*\{\s*dot\s*\}\s*", ".", t, flags=re.I)


# ---- who we look for ----
people = {}   # orcid -> (name, pid)
for l in open(os.path.join(H, "openreview/profiles.jsonl")):
    r = json.loads(l)
    for k, u in r.get("links") or []:
        m = re.search(r"orcid\.org/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])", u or "")
        if k == "ORCID" and m: people.setdefault(m.group(1), (r.get("name") or "", r.get("pid")))
AM = json.load(open(os.path.join(H, "s2/author_map.json"))) if os.path.exists(os.path.join(H, "s2/author_map.json")) else {}
for oid, a in AM.items():
    o = (a.get("ext") or {}).get("ORCID")
    if o: people.setdefault(o, (a["name"], a["paper"]))
print("ORCIDs:", len(people), flush=True)

# ---- 1. ORCID ----
found_urls = []   # (id, name, pid, url)
n = ne = nu = 0
for orcid, (name, pid) in people.items():
    rid = "orcid:" + orcid
    if rid in done: continue
    try:
        req = urllib.request.Request(f"https://pub.orcid.org/v3.0/{orcid}/person", headers={"Accept": "application/json", "User-Agent": UA})
        j = json.loads(urllib.request.urlopen(req, timeout=30).read())
    except urllib.error.HTTPError as e:
        if e.code in (403, 429): print("ORCID throttled/blocked", e.code, "- stopping this source", flush=True); break
        emit({"id": rid, "name": name, "pid": pid, "url": f"https://orcid.org/{orcid}", "error": f"http {e.code}"}); time.sleep(1); continue
    except Exception as e:
        emit({"id": rid, "name": name, "pid": pid, "url": f"https://orcid.org/{orcid}", "error": str(e)[:100]}); time.sleep(1); continue
    ems = sorted({e["email"].lower() for e in ((j.get("emails") or {}).get("email") or []) if e.get("email")})
    ul = [(x.get("url-name") or "", (x.get("url") or {}).get("value") or "") for x in ((j.get("researcher-urls") or {}).get("researcher-url") or [])]
    syn = "".join(f'<a href="{u}">{n_}</a>' for n_, u in ul if u)
    rec = {"id": rid, "name": name, "pid": pid, "url": f"https://orcid.org/{orcid}", "all": ems,
           "fit": sorted(e for e in ems if score(e.split("@")[0], name) >= 5), "social": social_links(syn, name)}
    emit(rec); n += 1; ne += bool(ems); nu += bool(ul)
    for n_, u in ul:
        if u.startswith("http") and not re.search(r"orcid\.org|linkedin\.com|github\.com|twitter\.com|x\.com|scholar\.google|dblp\.org|semanticscholar|researchgate|youtube|wikipedia", u, re.I):
            found_urls.append((rid + "#" + str(len(found_urls)), name, pid, u))
    if n % 100 == 0: print("ORCID:", n, "public e-mail", ne, "with urls", nu, flush=True)
    time.sleep(1.0)
print("ORCID done:", n, "records | public e-mail", ne, "| with researcher urls", nu, flush=True)

# ---- 2. homepages (Semantic Scholar + ORCID researcher-urls) ----
for oid, a in AM.items():
    if a.get("homepage"): found_urls.append(("s2:" + a["s2"], a["name"], a["paper"], a["homepage"]))
todo = [x for x in found_urls if x[3] not in urls_done and x[0] not in done]
print("homepages to read:", len(todo), flush=True)
k = fit_n = fail = blocked = 0
for rid, name, pid, u in todo:
    rec = {"id": rid, "name": name, "pid": pid, "url": u}
    try:
        b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (research; polite crawl)"}), timeout=15).read(600000).decode("utf-8", "ignore")
        if BOT.search(b[:1500]): rec["error"] = "bot check page"; blocked += 1
        else:
            t = deobf(re.sub(r"<[^>]+>", " ", b))
            ems = {e.lower() for e, _ in emails_in(t)} | {m.lower() for m in re.findall(r"mailto:([\w.+-]+@[\w.-]+\.\w+)", b)}
            rec.update(all=sorted(ems), fit=sorted(e for e in ems if score(e.split("@")[0], name) >= 5), social=social_links(b, name))
    except Exception as e:
        rec["error"] = str(e)[:100]; fail += 1
    emit(rec); k += 1; fit_n += bool(rec.get("fit"))
    if k % 100 == 0: print("homepages:", k, "/", len(todo), "name-fit e-mail", fit_n, "failed", fail, "bot pages", blocked, flush=True)
    time.sleep(1.0)
print("homepages done:", k, "| name-fit e-mail", fit_n, "| failed", fail, "| bot pages", blocked, flush=True)
