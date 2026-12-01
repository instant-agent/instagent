#!/usr/bin/env python3
"""Upload prebuilt/agents/<h>.json (public half only) as UNLISTED bots in neurips-2026: PUT /admin/agent/<h>?listed=0&node=neurips-2026.
The CV half (prebuilt/cv/) is never sent here. Logs to prebuilt/ingested.json; skips handles already done.
Usage: python3 ingest_prebuilt.py [N]"""
import json, os, sys, glob, time, urllib.request
BASE = os.environ.get("RELAY", "https://relink-relay.luckily-app.workers.dev")
KEY = open(os.path.expanduser(os.environ.get("RELAY_KEY_FILE", "~/.config/relink/ops_key"))).read().strip()
HERE = os.path.dirname(os.path.abspath(__file__))
# own log, so it never races publish_cv500.py writing prebuilt/ingested.json; both are read to skip what is done
LOG = os.path.join(HERE, "prebuilt", "ingested_unlisted.json")
done = json.load(open(LOG)) if os.path.exists(LOG) else {}
_other = os.path.join(HERE, "prebuilt", "ingested.json")
seen = set(done) | set(json.load(open(_other)) if os.path.exists(_other) else {})
n = int(sys.argv[1]) if len(sys.argv) > 1 else 20
PICK = os.path.join(HERE, "prebuilt", "pick500.json")
skip = set(json.load(open(PICK))) if os.path.exists(PICK) else set()     # the listed 500 (publish_cv500.py) are never written unlisted
import threading, concurrent.futures as cf
lock = threading.Lock()


def put(f):
    h = os.path.basename(f)[:-5]
    body = open(f, "rb").read()
    req = urllib.request.Request(f"{BASE}/admin/agent/{h}?listed=0&node=neurips-2026", data=body, method="PUT",
                                 headers={"x-relay-key": KEY, "content-type": "application/json", "User-Agent": "relink-ingest"})
    try:
        r = json.loads(urllib.request.urlopen(req, timeout=300).read())
        with lock:
            done[h] = {"ok": r.get("ok"), "listed": r.get("listed"), "at": time.strftime("%m-%d %H:%M")}
            json.dump(done, open(LOG, "w"), indent=1)
        print(h, r, flush=True)
    except urllib.error.HTTPError as e:
        print(h, "ERR", e.code, e.read()[:200], flush=True)     # not logged as done → retried next run
    except Exception as e:
        print(h, "ERR", repr(e)[:200], flush=True)


todo = []
for f in sorted(glob.glob(os.path.join(HERE, "prebuilt", "agents", "*.json"))):
    h = os.path.basename(f)[:-5]
    if h in seen or h in skip:
        continue
    if not json.load(open(f)).get("sources"):
        continue                      # nothing public: would be an empty bot
    todo.append(f)
with cf.ThreadPoolExecutor(int(os.environ.get("W", "4"))) as ex:
    list(ex.map(put, todo[:n]))
