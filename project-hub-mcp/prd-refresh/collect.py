#!/usr/bin/env python3
# Collect what changed since the last PRD refresh: main commits, the product owner's
# messages in Claude sessions, changed memory notes, release-queue branches.
# Writes changes/*.txt and prints "nothing" when there is nothing new.
import glob, json, os, re, subprocess, sys, time

H = os.path.expanduser("~/Library/Application Support/instagent/project-hub")
REPO = f"{H}/repo"
ST = f"{H}/state"
CH = f"{H}/changes"
PROJ = os.path.expanduser("~/.claude/projects")
MEM = f"{PROJ}/-Users-YI-Desktop-claude-public-Intercontext/memory"

def sh(*a):
    return subprocess.run(a, cwd=REPO, capture_output=True, text=True).stdout

def read(p, d=""):
    try: return open(p).read().strip()
    except OSError: return d

os.makedirs(CH, exist_ok=True)
sh("git", "fetch", "-q", "origin")
sh("git", "checkout", "-q", "--detach", "origin/main")
new = sh("git", "rev-parse", "--short", "origin/main").strip()
old = read(f"{ST}/sha")
since = float(read(f"{ST}/ts", "0") or 0)
if not since:
    since = time.time() - 7 * 86400

log = sh("git", "log", "--reverse", "--stat=120", "--format=--- %h %ad%n%B", "--date=short", f"{old}..origin/main") if old else ""
open(f"{CH}/gitlog.txt", "w").write(log)

msgs = []
for f in glob.glob(f"{PROJ}/*/*.jsonl"):
    if os.path.getmtime(f) < since: continue
    for line in open(f, errors="ignore"):
        if '"type":"user"' not in line[:200]: continue
        try: o = json.loads(line)
        except ValueError: continue
        ts = o.get("timestamp", "")
        try: t = time.mktime(time.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
        except ValueError: continue
        if t < since or o.get("isMeta"): continue
        c = o.get("message", {}).get("content")
        texts = [c] if isinstance(c, str) else [x.get("text", "") for x in (c or []) if isinstance(x, dict) and x.get("type") == "text"]
        for s in texts:
            s = re.sub(r"<system-reminder>.*?</system-reminder>", "", s, flags=re.S).strip()
            if not s or s.startswith(("Caveat:", "[Request interrupted", "This session is being continued")) or "<command-" in s: continue
            msgs.append(f"[{ts[:16]}] {s[:2000]}")
msgs.sort()
open(f"{CH}/user.txt", "w").write("\n\n".join(msgs))

mem = [p for p in glob.glob(f"{MEM}/*.md") if os.path.getmtime(p) >= since and not p.endswith("MEMORY.md")]
open(f"{CH}/memory.md", "w").write("\n\n".join(read(p) for p in mem))

q = sh("git", "for-each-ref", "--sort=-committerdate", "--format=%(refname:short) %(committerdate:short) %(subject)", "refs/remotes/origin/q/")
open(f"{CH}/queue.txt", "w").write("\n".join(q.splitlines()[:80]))

open(f"{CH}/range.txt", "w").write(f"{old or '(first run)'}..{new}\nsince {time.strftime('%Y-%m-%d %H:%M', time.localtime(since))}\n")
print("nothing" if not log.strip() and not msgs and not mem else f"commits={log.count(chr(10)+'--- ')+(1 if log.startswith('--- ') else 0)} messages={len(msgs)} memory={len(mem)} new={new}")
