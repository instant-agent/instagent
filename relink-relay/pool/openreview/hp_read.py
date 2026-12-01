"""Read the homepages of OpenReview profiles (profiles.jsonl) for full email addresses.
Polite: one page per second, 15 s timeout, 600 KB max per page. Resumable: hp_emails.jsonl keeps one line per profile read.
Per page: mailto links + addresses in the text after undoing "[at]/(dot)" style obfuscation; keeps only addresses
whose local part fits the person's name (emails.score >= 5), plus all candidates for review.
Run: SSL_CERT_FILE=/etc/ssl/cert.pem python3 openreview/hp_read.py"""
import json, re, time, urllib.request, html, sys, os
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(D))
from emails import emails_in, score
sys.path.insert(0, D)
from social import social_links

OUT = os.path.join(D, "hp_emails.jsonl")
done = set()
if os.path.exists(OUT):
    for l in open(OUT):
        if l.strip():
            done.add(json.loads(l)["id"])

def deobf(t):
    t = html.unescape(t)
    t = re.sub(r"\s*\[\s*at\s*\]\s*|\s*\(\s*at\s*\)\s*|\s*\{\s*at\s*\}\s*|\s+at\s+(?=[\w-]+\s*(?:\[?dot\]?|\.))", "@", t, flags=re.I)
    t = re.sub(r"\s*\[\s*dot\s*\]\s*|\s*\(\s*dot\s*\)\s*|\s*\{\s*dot\s*\}\s*", ".", t, flags=re.I)
    return t

def name_of(r):
    n = r.get("name") or re.sub(r"\d+$", "", r["id"].strip("~")).replace("_", " ")
    return n

n = fit_n = fail = 0
for line in open(os.path.join(D, "profiles.jsonl")):
    r = json.loads(line)
    if r["id"] in done:
        continue
    hp = [u for k, u in r.get("links", []) if k == "Homepage" and u.startswith("http")]
    if not hp:
        continue
    u = hp[0]
    rec = {"id": r["id"], "name": name_of(r), "pid": r.get("pid"), "url": u}
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (research; polite crawl)"})
        b = urllib.request.urlopen(req, timeout=15).read(600000).decode("utf-8", "ignore")
        t = deobf(re.sub(r"<[^>]+>", " ", b))
        ems = {e.lower() for e, _ in emails_in(t)} | {m.lower() for m in re.findall(r"mailto:([\w.+-]+@[\w.-]+\.\w+)", b)}
        rec["all"] = sorted(ems)
        rec["fit"] = sorted(e for e in ems if score(e.split("@")[0], rec["name"]) >= 5)
        rec["social"] = social_links(b, rec["name"])
    except Exception as e:
        rec["error"] = str(e)[:120]
        fail += 1
    with open(OUT, "a") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    n += 1
    fit_n += bool(rec.get("fit"))
    if n % 50 == 0:
        print({"read": n, "with_fit": fit_n, "fail": fail}, flush=True)
    time.sleep(1.0)
print({"done": True, "read": n, "with_fit": fit_n, "fail": fail}, flush=True)
