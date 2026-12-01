#!/usr/bin/python3
"""The same conversations on the test environment and on the harness version (11-03), side by side.

Each case is a list of messages from one new web user (a fresh session on each side). The test environment is reached
the way the test page reaches it (aie.and.bot/api with x-testenv); the harness worker directly. Writes <out>.json and
<out>.md with every message, both replies and their timing.

  hcompare.py [out] [case-name ...]
"""
import concurrent.futures as cf, http.cookiejar, json, os, sys, time, urllib.request

HOME = os.path.expanduser("~/.config/relink")
CODE = open(f"{HOME}/testenv_code").read().strip()
NODE = "aie-shanghai-2026"
# side: (base, path prefix, switch the new session to the harness on the test environment)
SIDES = dict(x for x in {
    "current": ("https://aie.and.bot", "/api", False),
    "harness": ("https://relink-relay-harness.luckily-app.workers.dev", "", False),
    "sonnet": ("https://aie.and.bot", "/api", True),
}.items() if x[0] in os.environ.get("HC_SIDES", "current,harness").split(","))
KS = open(f"{HOME}/ops_key_staging").read().strip()
# cases: who the user is is in the words; every one starts as a new web user with no bot (setup), unless it says so
CASES = {
    "start-and-finish-zh": ["你好", "开始吧", "我在做语音 agent 的评测，想认识做 ASR 的人", "差不多了"],
    "start-1-midway": ["hi", "1", "I build eval tooling for LLM apps, mostly on https://github.com/langfuse/langfuse", "1", "that's it for now"],
    "thin-investor": ["开始", "投资", "早期", "就这些了"],
    "status-before": ["建好了吗？"],
    "status-en": ["ready?"],
    "program-question": ["Tell me about the session \"Building Agents: Yesterday, Today, Tomorrow\"", "who is giving it and when?"],
    "program-zh": ["11/6 下午主会场有什么", "那第二场讲什么"],
    "find-then-follow": ["有没有做 agent 沙箱的人", "第一个人在做什么"],
    "inbox-q": ["有人想认识我吗"],
    "menu-wifi": ["wifi 密码是多少", "菜单"],
    "ask-then-setup": ["这个网络是干嘛的", "好，那开始吧", "我是做 RL 的研究员，找实习", "好了先这样"],
    "settings-not-goal": ["开始", "联系方式只用邮箱，别主动给我推人", "想认识做 world model 的人", "就这样吧"],
    # from the user's own WhatsApp / Feishu e2e test (11-03): the introduction and "that's all" in one message; status of their own bot
    "intro-and-done": ["start", "I run the attendee network at this conference and want to meet people building eval tools. that's all"],
    "own-status": ["开始", "我在做 agent 评测平台，想认识做 RL 后训练的人", "我的 bot 现在什么状态？"],
    # the rerun (11-03): short answers right after being asked about themselves were read as programme questions
    "t2-thin": ["开始", "投资", "早期", "就这些了"],
    "t1-thin": ["做AI的，随便看看", "就这些"],
    "rag-thin": ["开始", "RAG，向量库", "就这些了"],
    "agent-infra-thin": ["开始吧", "做agent基础设施的", "差不多了"],
    "english-in-zh-names": ["start", "I'm looking for people building Physical AI, like 贾兴华's team", "bye"],
}


def opener():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def post(op, side, path, body, accept="application/json"):
    base, pre = SIDES[side][:2]
    req = urllib.request.Request(f"{base}{pre}{path}", data=json.dumps(body).encode(), method="POST", headers={
        "content-type": "application/json", "x-andbot-request": "1", "origin": "https://aie.and.bot", "x-testenv": CODE,
        "accept": accept, "user-agent": "Mozilla/5.0 (Macintosh) hcompare"})
    return op.open(req, timeout=180)


def retry(f, n=4):
    for i in range(n):
        try: return f()
        except Exception:
            if i == n - 1: raise
            time.sleep(2 * (i + 1))


def run_case(side, name, msgs):
    try: return run_case1(side, name, msgs)
    except Exception as e: return {"side": side, "case": name, "contact": None, "turns": [{"me": m, "net": [f"[failed {str(e)[:120]}]"], "first_s": None, "total_s": 0} for m in msgs]}


def run_case1(side, name, msgs):
    op = opener()
    contact = retry(lambda: json.load(post(op, side, "/identity/session", {}))["principal"]["contact"])
    if SIDES[side][2]:
        req = urllib.request.Request("https://relink-relay-staging.luckily-app.workers.dev/admin/harness", data=json.dumps({"contact": contact}).encode(), method="POST", headers={"x-relay-key": KS, "content-type": "application/json", "user-agent": "curl/8.7.1"})
        assert retry(lambda: json.load(urllib.request.urlopen(req, timeout=30))).get("on") is True
    turns = []
    for m in msgs:
        t0 = time.time(), []
        parts, final, first = [], None, None
        try:
            with post(op, side, "/chat", {"contact": contact, "text": m, "stream": True, "lang": "zh-Hans", "node": NODE}, "application/x-ndjson") as r:
                for line in r:
                    try:
                        d = json.loads(line)
                    except Exception:
                        continue
                    for k in ("text", "reply", "final", "error"):
                        if isinstance(d.get(k), str) and d[k].strip():
                            first = first or time.time() - t0[0]
                            if d.get("type") == "reply" and k == "reply":
                                final = d[k]
                            else:
                                parts.append(d[k] if k != "error" else f"[error {d[k]}]")
        except Exception as e:
            parts.append(f"[failed {str(e)[:120]}]")
        # the parts the final reply does not contain (held cards, the welcome), then the reply (as sim30.py reads it)
        parts = [p for p in parts if not final or p.strip() not in final] + ([final] if final else [])
        turns.append({"me": m, "net": parts, "first_s": round(first, 1) if first else None, "total_s": round(time.time() - t0[0], 1)})
    return {"side": side, "case": name, "contact": contact, "turns": turns}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "hcompare"
    names = sys.argv[2:] or list(CASES)
    jobs = [(side, n) for n in names for side in SIDES]
    with cf.ThreadPoolExecutor(6) as ex:
        res = list(ex.map(lambda j: run_case(j[0], j[1], CASES[j[1]]), jobs))
    json.dump(res, open(f"{out}.json", "w"), ensure_ascii=False, indent=1)
    by = {(r["case"], r["side"]): r for r in res}
    md = []
    for n in names:
        md.append(f"## {n}\n")
        for i, m in enumerate(CASES[n]):
            md.append(f"**Them:** {m}\n")
            for side in SIDES:
                t = by[(n, side)]["turns"][i]
                body = "\n\n".join(t["net"]) or "(nothing)"
                md.append(f"- *{side}* ({t['first_s']}s first / {t['total_s']}s):\n\n" + "\n".join("  > " + l for l in body.splitlines()) + "\n")
        md.append("")
    open(f"{out}.md", "w").write("\n".join(md))
    print(f"{out}.md")


if __name__ == "__main__":
    main()
