#!/usr/bin/env python3
"""Keep adding the listed CV people's extra personal context to their live bots, the way a person adds material
themselves (user 11-20: 你就不断往里加就好了，就像他们自己在往里加一样).
Uses the relay's own-material path POST /admin/sources/<h> (the one andbot-join calls): only new sources (by url) are
embedded, the bot re-digests and its directory entry is refreshed; the bot is not rebuilt and the node member list
is not touched (whole-bot PUTs edit it, and parallel edits lost members).
Sources: prebuilt/enrich/<h>.json (cv_enrich.py) + prebuilt/browser/<h>.*.json (LinkedIn / X / Scholar in ego lite).
E-mail addresses and phone numbers are cut. One person at a time, each as soon as their material is read.
Loops every 2 min while the browser pass runs, then once more and exits. Log: prebuilt/added.json {h: [urls]}.
Usage: python3 publish_enriched.py [--once]"""
import glob, json, os, re, subprocess, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, "prebuilt", *a)
BASE = "https://relink-relay.luckily-app.workers.dev"
KEY = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
LOG = P("added.json")
MAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"\+?\d[\d ()-]{8,}\d")


def req(path, body=None, method="GET"):
    r = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), method=method,
                               headers={"x-relay-key": KEY, "content-type": "application/json", "User-Agent": "relink-ingest"})
    return json.loads(urllib.request.urlopen(r, timeout=300).read())


def material(h):
    out = []
    ef = P("enrich", h + ".json")
    if os.path.exists(ef):
        out += [{"label": s["label"], "url": s["url"], "text": s["text"]} for s in json.load(open(ef))["sources"]]
    wf = P("written", h + ".json")   # cv_written.py: papers and links from their own CV
    if os.path.exists(wf):
        out += [{"label": s["label"], "url": s["url"], "text": s["text"]} for s in json.load(open(wf))["sources"]]
    for bf in sorted(glob.glob(P("browser", h + ".*.json"))):
        out += [{"label": p["label"], "url": p["url"], "text": p["text"][:12000]} for p in json.load(open(bf)).get("pages", [])]
    for s in out:
        s["text"] = PHONE.sub(" ", MAIL.sub(" ", s["text"]))
    return out


def browser_running():
    up = lambda pat: subprocess.run(["pgrep", "-f", pat], capture_output=True).returncode == 0
    return (up("cv_browser_run.sh") and not os.path.exists(P("browser", "STOP"))) or up("cv_written.py") or up("cv_enrich.py")


def cycle(pick, log):
    n = 0
    for h in pick:
        new = [s for s in material(h) if s["url"] not in set(log.get(h, []))]
        if not new:
            continue
        try:
            r = req(f"/admin/sources/{h}", {"sources": new}, "POST")
        except Exception as e:
            print(h, "ERR", repr(e)[:160], flush=True)
            continue
        log[h] = sorted(set(log.get(h, [])) | {s["url"] for s in new})
        json.dump(log, open(LOG, "w"), indent=1)
        n += 1
        print(h, "sent", len(new), "added", r.get("added"), "chunks", r.get("chunks"), flush=True)
    return n


def main():
    pick = json.load(open(P("pick500.json")))
    log = json.load(open(LOG)) if os.path.exists(LOG) else {}
    while True:
        running = browser_running()
        n = cycle(pick, log)
        print(time.strftime("%H:%M"), "cycle: people updated", n, "| people with added material", len(log), flush=True)
        if "--once" in sys.argv or not running:
            return
        time.sleep(120)


if __name__ == "__main__":
    main()
