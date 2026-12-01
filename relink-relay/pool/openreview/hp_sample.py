import json, re, time, random, urllib.request, html, sys
sys.path.insert(0, "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool")
from emails import emails_in, score
P = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/openreview/profiles.jsonl"
rows = [json.loads(l) for l in open(P)]
hp = []
for r in rows:
    for k, u in r["links"]:
        if k == "Homepage" and u.startswith("http"):
            hp.append((r["id"], u))
random.seed(1)
random.shuffle(hp)
hp = hp[:60]
def deobf(t):
    t = html.unescape(t)
    t = re.sub(r"\s*\[\s*at\s*\]\s*|\s*\(\s*at\s*\)\s*|\s+at\s+(?=[\w-]+\s*(?:\[?dot\]?|\.))", "@", t, flags=re.I)
    t = re.sub(r"\s*\[\s*dot\s*\]\s*|\s*\(\s*dot\s*\)\s*", ".", t, flags=re.I)
    return t
ok = full = fetched = 0
out = []
for pid, u in hp:
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (research; polite crawl)"})
        b = urllib.request.urlopen(req, timeout=15).read(600000).decode("utf-8", "ignore")
    except Exception as e:
        out.append((pid, "fetch fail"))
        continue
    fetched += 1
    t = deobf(re.sub(r"<[^>]+>", " ", b))
    # mailto links
    mt = re.findall(r"mailto:([\w.+-]+@[\w.-]+\.\w+)", b)
    ems = {e for e, _ in emails_in(t)} | {m.lower() for m in mt}
    name = pid.strip("~").rsplit("_", 0)[0]
    name = re.sub(r"\d+$", "", name).replace("_", " ")
    fit = [e for e in ems if score(e.split("@")[0], name) >= 5]
    if ems:
        ok += 1
    if fit:
        full += 1
    out.append((pid, len(ems), fit[:2]))
    time.sleep(1.0)
print("sampled", len(hp), "fetched", fetched, "any email on page", ok, "email that fits the person's name", full)
for o in out[:15]:
    print(o)
