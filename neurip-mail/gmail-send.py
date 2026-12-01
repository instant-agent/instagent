#!/usr/bin/env python3
# The Gmail channel's sender (11-30, the user: "第一批先用我的gmail邮箱发100"; "阿里和一些商业公司的用aiepeng发").
# Every minute: ask mail.neu.rip which gmail rows are due (their send_at passed, batch not on hold), take one, let the worker
# compose and record it (/admin/mailing/<b>/<id>/gmail), send it from aiepeng@gmail.com through Composio (GMAIL_SEND_EMAIL),
# and report the result (/admin/gmail-result/<send id>). At most DAY_CAP in any 24 hours, one mail per minute.
# usage: python3 gmail-send.py [--once] [--dry]
import json, os, subprocess, sys, tempfile, time

U = "https://mail.neu.rip"
K = open(os.path.expanduser("~/.config/instagent/neurip_mail_ops_key")).read().strip()
DAY_CAP = 150
ONCE, DRY = "--once" in sys.argv, "--dry" in sys.argv


def api(method, path, body=None):
    cmd = ["curl", "-s", "-m", "60", "-A", "neurip-mail-ops/1", "-X", method, "-H", f"Authorization: Bearer {K}", U + path]
    if body is not None:
        cmd[1:1] = ["-H", "content-type: application/json", "--data-binary", json.dumps(body)]
    out = subprocess.run(cmd, capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except Exception:
        return {"error": "bad answer: " + out[:200]}


def gmail(to, subject, html):
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump({"recipient_email": to, "subject": subject, "body": html, "is_html": True}, f)
        p = f.name
    try:
        r = subprocess.run(["composio", "execute", "GMAIL_SEND_EMAIL", "-d", "@" + p], capture_output=True, text=True, timeout=120)
        d = json.loads(r.stdout or "{}")
    except Exception as e:
        return False, None, str(e)
    finally:
        os.unlink(p)
    if d.get("successful"):
        return True, (d.get("data") or {}).get("id"), None
    return False, None, str(d.get("error") or r.stderr)[:300]


def sent_already(to, subject):
    time.sleep(20)
    q = {"query": f'in:sent to:{to} newer_than:1h', "max_results": 5, "include_payload": False}
    try:
        r = subprocess.run(["composio", "execute", "GMAIL_FETCH_EMAILS", "-d", json.dumps(q)], capture_output=True, text=True, timeout=120)
        d = json.loads(r.stdout or "{}")
        if d.get("outputFilePath"):
            d = json.load(open(d["outputFilePath"]))
        d = d.get("data", d)
        for x in d.get("messages", []):
            if (x.get("subject") or "").strip() == subject.strip():
                return x.get("messageId") or "found-in-sent"
    except Exception:
        # unknown: better a late mail than two; leave it failed without retry
        return "unknown"
    return None


def read_bounces():
    """mailer-daemon notices in the user's Gmail (last day): each failed address goes to the worker as a bounce"""
    import html as H, re
    q = {"query": "from:(mailer-daemon OR postmaster) newer_than:1d", "max_results": 30, "include_payload": True}
    r = subprocess.run(["composio", "execute", "GMAIL_FETCH_EMAILS", "-d", json.dumps(q)], capture_output=True, text=True, timeout=180)
    d = json.loads(r.stdout or "{}")
    if d.get("outputFilePath"):
        d = json.load(open(d["outputFilePath"]))
    d = d.get("data", d)
    n = 0
    for x in d.get("messages", []):
        t = H.unescape(x.get("messageText", ""))
        to = re.search(r"delivered to ([^\s]+@[^\s]+?) because", t) or re.search(r"Final-Recipient: rfc822; ([^\s]+)", t)
        why = re.search(r"Diagnostic-Code: smtp; ([^\n]{0,160})", t) or re.search(r"remote server was: ([^\n]{0,160})", t)
        if to:
            a = api("POST", "/admin/gmail-bounce", {"email": to.group(1), "reason": re.sub(r"\s+", " ", why.group(1)) if why else ""})
            n += a.get("marked", 0) or 0
    return n


def log(*a):
    print(time.strftime("%m-%d %H:%M:%S"), *a, flush=True)


while True:
    due = api("GET", "/admin/gmail-due?limit=1")
    if due.get("error"):
        log("due error", due["error"])
    elif due.get("sent_24h", 0) >= DAY_CAP:
        log("day cap reached", due["sent_24h"])
    elif due.get("rows"):
        r = due["rows"][0]
        if DRY:
            log("would send", r["batch"], r["invitee_id"], r["email"])
        else:
            m = api("POST", f"/admin/mailing/{r['batch']}/{r['invitee_id']}/gmail")
            if not m.get("ok"):
                log("compose", r["invitee_id"], m)
            else:
                ok, gid, err = gmail(m["to"], m["subject"], m["html"])
                if not ok:
                    # Composio may fail after Gmail took it ("if the tool may have already run, check before running it again"):
                    # a copy in Sent to this address with this subject in the last hour counts as sent, never a second mail
                    found = sent_already(m["to"], m["subject"])
                    if found and found != "unknown":
                        ok, gid, err = True, found, None
                    elif found == "unknown":
                        err = "unclear whether Gmail took it; not retried: " + str(err)
                # a failure before Gmail took it (auth, network) goes back to ready; Gmail's own bounces arrive later by mail
                retry = not ok and not str(err).startswith("unclear")
                api("POST", f"/admin/gmail-result/{m['send_id']}", {"ok": ok, "id": gid, "error": err, "retry": retry})
                log("sent" if ok else "FAILED", r["invitee_id"], m["to"], gid or err)
    if ONCE:
        break
    tick = globals().get("tick", 0) + 1
    globals()["tick"] = tick
    if tick % 10 == 0:
        try:
            m = read_bounces()
            if m:
                log("bounces marked", m)
        except Exception as e:
            log("bounce read failed", str(e)[:120])
    time.sleep(60)
