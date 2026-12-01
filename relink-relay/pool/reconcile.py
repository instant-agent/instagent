#!/usr/bin/env python3
"""Parallel ingests race on the single KV directory entry (read-modify-write), so an entry can get lost.
Agents themselves are fine; this re-adds any local agent missing from the live directory, one at a time."""
import json, os, urllib.request
BASE = "https://relink-relay.luckily-app.workers.dev"
KEY = open(os.path.expanduser("~/.andbot/relink-test-key")).read().strip()
H = {"x-relay-key": KEY, "User-Agent": "relink-pool"}
live = {x["handle"] for x in json.load(urllib.request.urlopen(urllib.request.Request(BASE + "/registry", headers=H), timeout=30))}
here = {f[:-5] for f in os.listdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "agents"))}
import subprocess, sys
for h in sorted(here - live):  # sequential full ingest: also covers agents whose first ingest never happened
    subprocess.run([sys.executable, "ingest.py", h])
print(f"missing before: {len(here - live)} · local {len(here)}")
