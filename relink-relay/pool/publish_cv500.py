#!/usr/bin/env python3
"""The first CV people live in the real neurips-2026 node (user 11-20: 我们先放500个cv人在这个真实环境里吧。是可以进行search和人的
发现匹配的; attendees need no paper: 有可能什么都没有的人进来).

Picks N prebuilt bots with the most material (CV background + knock tags, papers when they have them), at least a third of
them attendees without a paper, and PUTs each WITHOUT listed=0: in the directory and the neurips-2026 member list
(status simulated, the same as the demo researchers), so search and people matching find them.
Logs prebuilt/listed.json and marks them in prebuilt/ingested.json so the unlisted run never overwrites them.
Usage: python3 publish_cv500.py [N]   (dry run: DRY=1)"""
import glob, json, os, sys, time, urllib.request
BASE = os.environ.get("RELAY", "https://relink-relay.luckily-app.workers.dev")
KEY = open(os.path.expanduser(os.environ.get("RELAY_KEY_FILE", "~/.config/relink/ops_key"))).read().strip()
HERE = os.path.dirname(os.path.abspath(__file__))
N = int(sys.argv[1]) if len(sys.argv) > 1 else 500
LISTED = os.path.join(HERE, "prebuilt", "listed.json")
ING = os.path.join(HERE, "prebuilt", "ingested.json")


def score(d):
    src = d.get("sources") or []
    cv = [s for s in src if s["label"].startswith("CV")]
    kn = [s for s in src if "from their CV" in s["label"]]
    if not cv or not kn:
        return None
    tags = kn[0]["text"].count("\n- ")
    if tags < 4:
        return None
    return sum(len(s["text"]) for s in src) + 300 * tags


def main():
    rows = []
    for f in glob.glob(os.path.join(HERE, "prebuilt", "agents", "*.json")):
        d = json.load(open(f))
        s = score(d)
        if s is not None:
            rows.append((s, d["handle"].rsplit("-", 1)[1].startswith("t") or not d.get("author_id"), f))
    rows.sort(reverse=True)
    att = [r for r in rows if r[1]][: N // 3]
    rest = [r for r in rows if r not in att][: N - len(att)]
    pick = att + rest
    print("candidates", len(rows), "picked", len(pick), "attendees without paper", len(att))
    json.dump([os.path.basename(r[2])[:-5] for r in pick], open(os.path.join(HERE, "prebuilt", "pick500.json"), "w"))
    if os.environ.get("DRY"):
        for r in pick[:10]:
            print(r[0], r[1], os.path.basename(r[2]))
        return
    listed = json.load(open(LISTED)) if os.path.exists(LISTED) else {}
    ing = json.load(open(ING)) if os.path.exists(ING) else {}
    import threading, concurrent.futures as cf
    lock = threading.Lock()

    def put(f):
        h = os.path.basename(f)[:-5]
        req = urllib.request.Request(f"{BASE}/admin/agent/{h}?node=neurips-2026", data=open(f, "rb").read(), method="PUT",
                                     headers={"x-relay-key": KEY, "content-type": "application/json", "User-Agent": "relink-ingest"})
        try:
            r = json.loads(urllib.request.urlopen(req, timeout=300).read())
            with lock:
                listed[h] = ing[h] = {"ok": r.get("ok"), "listed": True, "at": time.strftime("%m-%d %H:%M")}
                json.dump(listed, open(LISTED, "w"), indent=1)
                json.dump(ing, open(ING, "w"), indent=1)
            print(h, r.get("ok"), r.get("chunks", ""), flush=True)
        except urllib.error.HTTPError as e:
            print(h, "ERR", e.code, e.read()[:200], flush=True)
        except Exception as e:
            print(h, "ERR", repr(e)[:200], flush=True)

    todo = [f for _, _, f in pick if os.path.basename(f)[:-5] not in listed]
    with cf.ThreadPoolExecutor(int(os.environ.get("W", "4"))) as ex:
        list(ex.map(put, todo))
    print("listed", len(listed))


if __name__ == "__main__":
    main()
