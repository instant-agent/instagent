#!/usr/bin/python3
"""People arriving over time on the test environment, with the matching job on a 15-minute schedule.

  sim-arrivals.py <arrivals.json> [--speed 1.0] [--match-every 15] [--only-extra handles,...]

Each person arrives at their `minute` (scaled by --speed), onboards with their own messages, confirms the review page
the way the page does (name, reach = their mode, notify), retries a failed build, then comes back at their `after`
times; when cards are waiting they answer them by their `answer` policy. The matching job
(POST /admin/match/run) runs every --match-every minutes over everyone built so far plus --only-extra.
Everything goes to <SIM30_DIR>/arrivals/: events.jsonl (one line per thing that happened), match-<n>.json (each run).
"""
import json, os, random, re, sys, threading, time, urllib.request
import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("sim30", os.path.join(HERE, "sim30.py"))
sim = importlib.util.module_from_spec(spec); spec.loader.exec_module(sim)

args = sys.argv[1:]
plan = json.load(open(args[0]))
speed = float(args[args.index("--speed") + 1]) if "--speed" in args else 1.0
every = float(args[args.index("--match-every") + 1]) if "--match-every" in args else 15.0
extra = [h for h in (args[args.index("--only-extra") + 1].split(",") if "--only-extra" in args else []) if h]
OUT = os.path.join(sim.DIR, "arrivals"); os.makedirs(OUT, exist_ok=True)
lock = threading.Lock()
built = {}                      # persona id -> handle
T0 = time.time()
random.seed(7)


def now_min():
    return round((time.time() - T0) / 60 * speed, 2)


def log(kind, **kw):
    with lock:
        with open(os.path.join(OUT, "events.jsonl"), "a") as f:
            f.write(json.dumps({"t": now_min(), "at": time.strftime("%H:%M:%S", time.gmtime()), "kind": kind, **kw}, ensure_ascii=False) + "\n")


def wait_until(minute):
    while now_min() < minute:
        time.sleep(min(20, max(1, (minute - now_min()) * 60 / speed)))


CARD = re.compile(r"(可能值得认识|你们三位可以一起聊|可以凑一桌聊|might be worth meeting|worth meeting|the three of you|could share a table|有 \d+ 位想认识你|有人想认识你|would like to meet you)", re.I)


def say(p, text):
    lang = "en" if p["lang"] == "en" else "zh-Hans"
    try:
        r = sim.send(p["id"], text, lang)
        log("say", id=p["id"], sent=text, reply=r["reply"][:1500], first_s=r["first_s"], total_s=r["total_s"],
            cards=len(CARD.findall(r["reply"])))
        return r["reply"]
    except Exception as e:
        log("error", id=p["id"], sent=text, error=str(e)[:300])
        return ""


def answer_cards(p, reply):
    n = len(CARD.findall(reply))
    if not n or p["answer"] == "never":
        return
    pol = p["answer"]
    zh = p["lang"] != "en"
    pick = {"yes": "1", "no": "2", "later": "3"}.get(pol) or random.choice(["1", "1", "2", "3"])
    log("answer", id=p["id"], cards=n, policy=pol, sent=pick)
    time.sleep(3)
    say(p, pick)


def person(p):
    wait_until(p["minute"])
    log("arrive", id=p["id"], richness=p["richness"], mode=p["mode"], role=p["role"])
    for i, m in enumerate(p["onboard"]):
        if i: time.sleep(4)
        say(p, m)
    link = sim.review_link(p["id"])
    # links wait in the reader's queue at a busy event: ask again every 3 minutes for up to 30, as a person would
    tries = 0
    while not link and tries < 10:
        time.sleep(180 / speed if tries else 20); tries += 1
        say(p, "好了吗？就这些了" if p["lang"] != "en" else "is it ready? that's all"); link = sim.review_link(p["id"])
    log("review_wait", id=p["id"], tries=tries, got=bool(link))
    if not link:
        log("no_review", id=p["id"]); return
    with lock:
        r = sim.confirm(p["id"], p["name"], p["mode"], p.get("notify", "now"))
    handle = (r.get("result") or {}).get("handle")
    log("confirm", id=p["id"], handle=handle, result=r.get("result"), aims=[a["t"] for a in r.get("aims", [])])
    if not handle:
        return
    # the build: wait for it, retry once if a step failed
    t_build = None
    for k in range(40):
        time.sleep(15)
        b = (sim.join("GET", *link).get("build") or {})
        if b.get("state") == "done":
            t_build = now_min(); break
        if b.get("state") == "failed" and k < 39:
            log("build_failed", id=p["id"], steps=b.get("steps"))
            req = urllib.request.Request(f"{sim.SITE}/join/api/draft/{link[0]}/build/retry", method="POST", data=b"{}",
                headers={"x-join-token": link[1], "cookie": "aie_env=test", "content-type": "application/json", "origin": sim.SITE, "user-agent": "Mozilla/5.0 sim30"})
            try: urllib.request.urlopen(req, timeout=120)
            except Exception as e: log("retry_error", id=p["id"], error=str(e)[:200])
    log("built" if t_build else "build_timeout", id=p["id"], handle=handle)
    if not t_build:
        return
    with lock:
        built[p["id"]] = handle
    for a in sorted(p.get("after", []), key=lambda x: x["at"]):
        wait_until(t_build + a["at"])
        answer_cards(p, say(p, a["say"]))


def matcher(stop):
    n = 0
    while not stop.is_set():
        stop.wait(every * 60 / speed)
        if stop.is_set() and n: break
        with lock:
            hs = sorted(set(built.values()) | set(extra))
        if not hs:
            continue
        n += 1
        u = f"https://relink-relay-staging.luckily-app.workers.dev/admin/match/run?node={sim.NODE}&only={','.join(hs)}"
        req = urllib.request.Request(u, method="POST", headers={"x-relay-key": sim.KS, "user-agent": "curl/8.7.1"})
        t = time.time()
        try:
            d = json.load(urllib.request.urlopen(req, timeout=300))
        except Exception as e:
            log("match_error", n=n, error=str(e)[:300]); continue
        json.dump(d, open(os.path.join(OUT, f"match-{n}.json"), "w"), ensure_ascii=False)
        log("match", n=n, members=len(hs), changed=len(d.get("changed", [])), deferred=len(d.get("deferred", [])),
            proposals=len(d.get("proposals", [])), calls=d.get("calls"), ms=d.get("ms"), wall_s=round(time.time() - t, 1))


stop = threading.Event()
m = threading.Thread(target=matcher, args=(stop,), daemon=True); m.start()
ts = [threading.Thread(target=person, args=(p,)) for p in plan]
for t in ts: t.start()
for t in ts: t.join()
stop.set(); m.join(timeout=600)
log("end", built=len(built))
print("done", len(built), "built of", len(plan))
