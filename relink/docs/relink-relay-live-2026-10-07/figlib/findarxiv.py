# NeurIPS paper known only by its neurips.cc page: find it on arXiv by exact title (arXiv API), for the figure crawl
import json, sys, time, re, urllib.parse, os, subprocess
import xml.etree.ElementTree as ET
focus = json.load(open(sys.argv[1])); srcdir = sys.argv[2]; out = {}
norm = lambda t: re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()
for f in sorted(os.listdir(srcdir)):
    h = f[:-5]; s = json.load(open(os.path.join(srcdir, f))).get("sources", [])
    if not any(x["label"].startswith("NeurIPS 2026 paper") for x in s) or any("arxiv.org" in x.get("url", "") for x in s): continue
    title = focus.get(h, "")
    if len(title) < 12: continue
    q = urllib.parse.quote(title)
    try:
        # arXiv's own title search page (the export API was not answering on 10-11)
        html = subprocess.run(["curl", "-sL", "-m", "30", "-A", "Mozilla/5.0 relink-figlib", f"https://arxiv.org/search/?query={q}&searchtype=title&abstracts=hide&size=25"], capture_output=True).stdout.decode("utf-8", "replace")
        hit = None
        for m in re.finditer(r'arxiv\.org/abs/(\d{4}\.\d{4,5})(?:v\d+)?">[\s\S]*?<p class="title is-5 mathjax">([\s\S]*?)</p>', html):
            t = re.sub(r"<[^>]+>", "", m.group(2))
            if norm(t) == norm(title): hit = m.group(1); break
        print(h, "->", hit, "|", title[:70], flush=True)
        if hit: out[h] = [{"url": f"https://arxiv.org/html/{hit}", "label": "NeurIPS 2026 paper (found on arXiv by title)", "kind": "paper"}]
    except Exception as ex:
        print(h, "error", ex, flush=True)
    time.sleep(3.2)
json.dump(out, open(sys.argv[3], "w"), indent=1); print("found", len(out))
