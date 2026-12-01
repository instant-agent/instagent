#!/usr/bin/env python3
"""Upload CV files to the private R2 bucket via PUT https://search.neu.rip/admin/cv/<cv_id>?ext=… (key needed).
Reads cv_upload.json (from build_rd.py). Skips ids already listed in uploaded.txt; safe to re-run."""
import json, os, sys, urllib.request, concurrent.futures as cf, mimetypes, threading
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(os.path.expanduser("~/.config/instagent/neurip_search_admin_key")).read().strip()
up = json.load(open(os.path.join(HERE, "cv_upload.json")))
done_p = os.path.join(HERE, "uploaded.txt")
done = set(open(done_p).read().split()) if os.path.exists(done_p) else set()
lock = threading.Lock(); out = open(done_p, "a")
def put(item):
    cid, path = item
    ext = os.path.splitext(path)[1].lower() or ".pdf"
    ct = mimetypes.guess_type(path)[0] or "application/octet-stream"
    for attempt in range(3):
        try:
            req = urllib.request.Request(f"https://search.neu.rip/admin/cv/{cid}?ext={ext}", data=open(path, "rb").read(), method="PUT",
                                         headers={"authorization": "Bearer " + KEY, "content-type": ct, "user-agent": "neurip-search-upload"})
            with urllib.request.urlopen(req, timeout=120) as r:
                if r.status == 200:
                    with lock: out.write(cid + "\n"); out.flush()
                    return True
        except Exception as e:
            err = e
    print("fail", cid, err, file=sys.stderr); return False
todo = [(k, v) for k, v in up.items() if k not in done]
print("to upload", len(todo), "already", len(done))
ok = 0
with cf.ThreadPoolExecutor(8) as ex:
    for i, r in enumerate(ex.map(put, todo)):
        ok += r
        if i % 500 == 0: print(i, ok, flush=True)
print("uploaded", ok, "of", len(todo))
