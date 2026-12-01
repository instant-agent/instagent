"""Backfill social links for homepages read before 11-22 22:00 (hp_emails.jsonl rows without "social").
Same pace as hp_read.py (1 page/s). Writes hp_social.jsonl: {id, url, social}. Resumable.
Run: SSL_CERT_FILE=/etc/ssl/cert.pem python3 openreview/hp_social.py"""
import json, os, re, time, urllib.request
D = os.path.dirname(os.path.abspath(__file__))
import sys
sys.path.insert(0, D)
from social import social_links
OUT = os.path.join(D, "hp_social.jsonl")
done = {json.loads(l)["id"] for l in open(OUT)} if os.path.exists(OUT) else set()
todo = [r for r in map(json.loads, open(os.path.join(D, "hp_emails.jsonl"))) if "social" not in r and "error" not in r and r["id"] not in done]
n = hit = 0
for r in todo:
    try:
        req = urllib.request.Request(r["url"], headers={"User-Agent": "Mozilla/5.0 (research; polite crawl)"})
        b = urllib.request.urlopen(req, timeout=15).read(600000).decode("utf-8", "ignore")
        rec = {"id": r["id"], "url": r["url"], "social": social_links(b, r["name"])}
    except Exception as e:
        rec = {"id": r["id"], "url": r["url"], "error": str(e)[:120]}
    open(OUT, "a").write(json.dumps(rec) + "\n")
    n += 1; hit += bool(rec.get("social"))
    if n % 50 == 0: print({"read": n, "with_social": hit}, flush=True)
    time.sleep(1.0)
print({"done": True, "read": n, "with_social": hit}, flush=True)
