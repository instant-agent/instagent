#!/usr/bin/python3
"""Drive many web users on the test environment (aie.and.bot web chat with x-testenv -> relink-relay-staging).

HARNESS copy (11-03): with SIM30_HARNESS=1 (the default here) every new session is put on the harness (POST
/admin/harness on the test environment) before its first message, so the same plans run on the same bots and matching
with the harness reading each turn. Its own directory (SIM30_DIR, default the harness session's scratchpad), never the
first run's.

Each persona id keeps its own cookie jar, so it stays one web user across calls; `new` throws the jar away
(a cleared session = a new user). Every message, reply and timing is appended to <dir>/log.jsonl.

  sim30.py send <id> <text> [<text> ...]   one message after another, waiting for each reply
  sim30.py new <id>                        forget this persona's session (next send is a new web user)
  sim30.py who                             persona id -> contact
  sim30.py thread <id> [from]              the staging conversation log for that persona
  sim30.py confirm <id> <name> [reach] [notify]   confirm the latest review link the way the review page does
"""
import fcntl, http.cookiejar, json, os, sys, time, urllib.request

HOME = os.path.expanduser("~/.config/relink")
CODE = open(f"{HOME}/testenv_code").read().strip()
KS = open(f"{HOME}/ops_key_staging").read().strip()
STAGING = "https://relink-relay-staging.luckily-app.workers.dev"
SITE = "https://aie.and.bot"
NODE = os.environ.get("SIM30_NODE", "aie-shanghai-2026-hx")
DIR = os.environ.get("SIM30_DIR", "/private/tmp/claude-502/-Users-YI-Desktop-claude-public-Intercontext/26c0b8ab-8b8b-41ee-8b8f-2d91bc13b0bc/scratchpad/hsim")
HARNESS = os.environ.get("SIM30_HARNESS", "1") == "1"
os.makedirs(f"{DIR}/jars", exist_ok=True)
WHO = f"{DIR}/who.json"


def retry(f, n=4):
    for i in range(n):
        try:
            return f()
        except urllib.error.HTTPError:
            raise
        except Exception:
            if i == n - 1:
                raise
            time.sleep(3 * (i + 1))


class Locked:
    """one writer at a time for the shared json files (many personas run in parallel threads or processes)"""
    def __enter__(self):
        self.f = open(f"{DIR}/.lock", "w"); fcntl.flock(self.f, fcntl.LOCK_EX); return self
    def __exit__(self, *a):
        fcntl.flock(self.f, fcntl.LOCK_UN); self.f.close()


def who():
    return json.load(open(WHO)) if os.path.exists(WHO) else {}


def opener(pid):
    jar = http.cookiejar.MozillaCookieJar(f"{DIR}/jars/{pid}.txt")
    if os.path.exists(jar.filename):
        jar.load(ignore_discard=True, ignore_expires=True)
    return jar, urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def post(op, path, body, accept="application/json"):
    req = urllib.request.Request(SITE + path, data=json.dumps(body).encode(), method="POST", headers={
        "content-type": "application/json", "x-andbot-request": "1", "origin": SITE, "x-testenv": CODE, "accept": accept, "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) sim30"})
    return op.open(req, timeout=240)


def contact(pid):
    jar, op = opener(pid)
    c = retry(lambda: json.load(post(op, "/api/identity/session", {}))["principal"]["contact"])
    jar.save(ignore_discard=True, ignore_expires=True)
    with Locked():
        w = who()
        if w.get(pid) != c and HARNESS:
            req = urllib.request.Request(f"{STAGING}/admin/harness", data=json.dumps({"contact": c}).encode(), method="POST",
                headers={"x-relay-key": KS, "content-type": "application/json", "user-agent": "curl/8.7.1"})
            assert json.load(urllib.request.urlopen(req, timeout=30)).get("on") is True, "harness switch"
        if w.get(pid) != c:
            w[pid] = c
            json.dump(w, open(WHO, "w"), indent=1)
    return c, jar, op


def send(pid, text, lang="zh-Hans"):
    c, jar, op = contact(pid)
    t0 = time.time()
    parts, final, first = [], None, None
    with post(op, "/api/chat", {"contact": c, "text": text, "stream": True, "lang": lang, "node": NODE}, "application/x-ndjson") as r:
        for line in r:
            try:
                d = json.loads(line)
            except Exception:
                continue
            for k in ("text", "reply", "final"):
                if isinstance(d.get(k), str) and d[k].strip():
                    first = first or time.time() - t0
                    if d.get("type") == "reply" and k == "reply":
                        final = d[k]
                    else:
                        parts.append(d[k])
    jar.save(ignore_discard=True, ignore_expires=True)
    # a stream sends each paragraph as a part and then the whole reply again; lines held for this person (cards, knocks)
    # go out as parts ahead of it and are not in the reply (11-02 round 5: keeping only the longest hid every held card
    # shown above a people list): the parts the reply does not contain, then the reply
    reply = "\n\n".join([p for p in parts if not final or p.strip() not in final] + ([final] if final else []))
    rec = {"at": time.strftime("%H:%M:%S", time.gmtime(t0)), "id": pid, "contact": c, "sent": text, "reply": reply,
           "first_s": round(first or 0, 1), "total_s": round(time.time() - t0, 1)}
    with Locked(), open(f"{DIR}/log.jsonl", "a") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec


def thread(pid, start=0):
    c = who()[pid]
    u = f"{STAGING}/debug/thread?contact={urllib.parse.quote(c + '|enam')}&full=1"
    req = urllib.request.Request(u, headers={"x-relay-key": KS, "x-testenv": CODE, "user-agent": "curl/8.7.1"})
    return json.load(urllib.request.urlopen(req, timeout=30)).get("log", [])[start:]


def review_link(pid):
    import re
    link = None
    for l in open(f"{DIR}/log.jsonl"):
        r = json.loads(l)
        if r["id"] == pid:
            m = re.search(r"/review\?env=test#([0-9a-f]+)\.([0-9a-f]+)", r["reply"])
            link = m.groups() if m else link
    return link


def join(method, draft, token, body=None):
    req = urllib.request.Request(f"{SITE}/join/api/draft/{draft}/review", method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"x-join-token": token, "cookie": "aie_env=test", "content-type": "application/json", "origin": SITE,
                 "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) sim30"})
    try:
        return retry(lambda: json.load(urllib.request.urlopen(req, timeout=120)))
    except urllib.error.HTTPError as e:
        return {"http": e.code, "body": e.read().decode()[:400]}


def confirm(pid, name, reach="active", notify="digest"):
    link = review_link(pid)
    if not link:
        return {"error": "no review link yet"}
    d = join("GET", *link)
    aims = [{"k": a["k"], "t": a["t"]} for a in d.get("aims", [])]
    r = join("POST", *link, {"name": name, "aims": aims, "reach": reach, "notify": notify, "mode": "intro"})
    with Locked():
        w = json.load(open(f"{DIR}/confirmed.json")) if os.path.exists(f"{DIR}/confirmed.json") else {}
        w[pid] = {"name": name, "draft": link[0], "result": r, "aims": aims, "intro": d.get("intro", "")}
        json.dump(w, open(f"{DIR}/confirmed.json", "w"), ensure_ascii=False, indent=1)
    return {"aims": aims, "intro": d.get("intro", ""), "result": r}


if __name__ == "__main__":
    import urllib.parse
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "send":
        pid, msgs = args[0], args[1:]
        lang = "en" if pid.endswith("en") else "zh-Hans"
        for i, m in enumerate(msgs):
            if i:
                time.sleep(4)
            r = send(pid, m, lang)
            print(f"[{r['at']}] {pid} {r['contact']} ({r['first_s']}s/{r['total_s']}s)\n  << {m}\n  >> {r['reply'][:900]}".replace("\n\n", "\n"))
    elif cmd == "new":
        p = f"{DIR}/jars/{args[0]}.txt"
        os.path.exists(p) and os.remove(p)
        w = who(); w.pop(args[0], None); json.dump(w, open(WHO, "w"), indent=1)
        print("cleared", args[0])
    elif cmd == "who":
        print(json.dumps(who(), indent=1))
    elif cmd == "confirm":
        print(json.dumps(confirm(*args), ensure_ascii=False, indent=1)[:2500])
    elif cmd == "thread":
        for l in thread(args[0], int(args[1]) if len(args) > 1 else 0):
            print(l["at"][11:19], l["from"], l["text"][:600].replace("\n", " / "))
