#!/usr/bin/env python3
"""Upload pool/agents/*.json into relink-relay (one Durable Object per person)."""
import json, os, sys, urllib.request
BASE = os.environ.get("RELAY", "https://relink-relay.luckily-app.workers.dev")
KEY = open(os.path.expanduser("~/.andbot/relink-test-key")).read().strip()
HERE = os.path.dirname(os.path.abspath(__file__))
only = set(sys.argv[1:])
for f in sorted(os.listdir(os.path.join(HERE, "agents"))):
    h = f[:-5]
    if only and h not in only:
        continue
    body = open(os.path.join(HERE, "agents", f), "rb").read()
    req = urllib.request.Request(f"{BASE}/admin/agent/{h}", data=body, method="PUT",
                                 headers={"x-relay-key": KEY, "content-type": "application/json", "User-Agent": "relink-ingest"})
    try:
        print(h, urllib.request.urlopen(req, timeout=300).read().decode()[:200].replace("\n", " "))
    except urllib.error.HTTPError as e:
        print(h, "ERR", e.code, e.read().decode()[:300])
    except Exception as e:
        print(h, "ERR", repr(e)[:200])
