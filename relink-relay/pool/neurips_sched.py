#!/usr/bin/env python3
"""NeurIPS 2026 official schedule (every venue's calendar page + each session's own page) -> one dated JSON snapshot,
plus a diff against the previous snapshot, so the public context library can hold the calendar and a daily check can
say what changed on the official site.

  python3 neurips_sched.py            fetch all three venues, write sched/sched-YYYYMMDD-HHMM.json + sched/latest.json,
                                       print and write sched/diff-*.md against the previous snapshot
  python3 neurips_sched.py --diff-only  compare the two newest snapshots again

Only public facts with their source URL and fetch time. Orals/posters already come from the official JSON
(pubctx_build.py); this adds everything else the calendar lists: invited talks, tutorials, workshops, socials, affinity
events, expo talks/panels/workshops, competitions, town hall, test of time, oral sessions, poster sessions.
Polite: 4 requests at a time, a pause between them, one retry.
"""
import concurrent.futures as cf, datetime as dt, glob, html, json, os, re, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("SCHED_OUT") or os.path.join(HERE, "sched")   # the daily job writes under ~/Library (macOS blocks it from Desktop)
BASE = "https://neurips.cc"
VENUES = {"sydney": "Australia/Sydney", "atlanta": "America/New_York", "paris": "Europe/Paris"}
UA = {"User-Agent": "Mozilla/5.0 (instagent public context; schedule check)"}


def get(url, tries=2):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception as e:
            if k == tries - 1:
                raise
            time.sleep(3)


def text(s):
    s = re.sub(r"<script.*?</script>|<style.*?</style>", "", s or "", flags=re.S)
    s = html.unescape(re.sub(r"<br\s*/?>|</p>|</div>|</li>", "\n", s))
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\n\s*\n+", "\n", s)).strip()


def calendar(venue):
    """rows from the venue's calendar page: day, start time as shown, kind, title, id, end time as shown, room class"""
    url = f"{BASE}/virtual/2026/loc/{venue}/calendar"
    t = get(url)
    rows = []
    # walk day columns, then time boxes, then sessions, in document order
    for day in re.finditer(r'<div class="hdrbox">(.*?)</div>(.*?)(?=<div class="hdrbox">|\Z)', t, re.S):
        dname = text(day.group(1))
        for tb in re.finditer(r'<div class="time">(.*?)</div>(.*?)(?=<div class="time">|\Z)', day.group(2), re.S):
            start = text(tb.group(1))
            for ev in re.finditer(r'<div class="eventsession([^"]*)">(.*?)(?=<div class="eventsession|\Z)', tb.group(2), re.S):
                cls, body = ev.group(1), ev.group(2)
                a = re.search(r'<a href="(/virtual/2026/[^"]+)">(.*?)</a>', body, re.S)
                if not a:
                    continue
                hdr = re.search(r'<div class="hdr-style">(.*?)</div>', body, re.S)
                end = re.search(r"<span class='end-time'>\(ends (.*?)\)</span>", body)
                room = re.search(r"\broom-([a-z0-9-]+)", cls)
                rows.append({"venue": venue.capitalize(), "day": dname, "start_shown": start,
                             "kind": text(hdr.group(1)).rstrip(":").strip() if hdr else "",
                             "title": text(a.group(2)), "path": a.group(1), "end_shown": end.group(1) if end else "",
                             "room_class": room.group(1) if room else ""})
            # oral sessions, poster sessions, Creative AI sessions, MLRC: a container block with its own title link
            for ev in re.finditer(r'<div class="([a-z0-9 -]*?)\s*pad\s+(room-[a-z0-9-]*)">\s*<div class="hdr\s+eventsession">\s*'
                                  r'<div class="sessiontitle">\s*<a href="(/virtual/2026/session/\d+)">\s*(.*?)<span class="sessiontime ?">\[(.*?)\]</span>',
                                  tb.group(2), re.S):
                rows.append({"venue": venue.capitalize(), "day": dname, "start_shown": start,
                             "kind": {"oral-session": "Oral Session", "session": "Poster Session", "creative-ai": "Creative AI",
                                      "reproducibility-track": "Reproducibility Track"}.get(ev.group(1).strip(), ev.group(1).strip()),
                             "title": text(ev.group(4)), "path": ev.group(3), "end_shown": ev.group(5),
                             "room_class": ev.group(2)[5:]})
    return url, rows


def detail(path):
    """the session's own page: kind, title, people line, room, time line with zone, abstract; workshop, invited talk,
    social, competition... pages (new layout) also give links, the inner schedule and speaker bios"""
    t = get(BASE + path)
    if '<h1 class="event-title"' in t:
        return detail_new(t)
    m = re.search(r'<h2 class="card-title main-title[^"]*"[^>]*>(.*?)</h2>', t, re.S)
    kind = re.search(r'<h3 class="text-center ">(.*?)</h3>', t, re.S)
    sub = re.search(r'<h3 class="card-subtitle[^"]*">(.*?)</h3>', t, re.S)
    room = re.search(r'<h5 class="text-center text-muted">(.*?)</h5>', t, re.S)
    when = re.search(r"<div>\s*((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w+ [^<]*?(?:AEDT|AEST|EST|EDT|CET|CEST)[^<]*)</div>", t, re.S)
    ab = re.search(r'id="abstract_details"[^>]*>(.*?)</div>\s*</div>', t, re.S)
    return {"kind_page": text(kind.group(1)) if kind else "", "title_page": text(m.group(1)) if m else "",
            "people": text(sub.group(1)) if sub else "", "room": text(room.group(1)) if room else "",
            "when": re.sub(r"\s+", " ", html.unescape(when.group(1))).strip() if when else "",
            "abstract": text(ab.group(1))[:6000] if ab else ""}


def detail_new(t):
    i = t.find('<h1 class="event-title"')
    head = t[max(0, i - 6000):i]
    body = t[i:]
    end = body.find('<footer')
    main = body[:end] if end > 0 else body[:200000]
    title = re.search(r'<h1 class="event-title"[^>]*>(.*?)</h1>', main, re.S)
    badge = re.findall(r'<span class="event-type-badge">(.*?)</span>', head, re.S)
    pills = [text(x) for x in re.findall(r'<span class="meta-pill">(.*?)</span>', head, re.S)]
    org = re.search(r'<div class="event-organizers">(.*?)</div>', main, re.S)
    acts = re.search(r'<div class="action-buttons">(.*?)</div>', main, re.S)
    links = [{"label": text(l), "url": u} for u, l in re.findall(r'<a href="(https?://[^"]+)"[^>]*>(.*?)</a>', acts.group(1) if acts else "", re.S)]
    ab = re.search(r'<div class="abstract-text-inner">(.*?)</div>\s*</div>', main, re.S)
    sched = []
    for r in re.finditer(r'<tr class="schedule-row"(.*?)</tr>', main, re.S):
        x = r.group(1)
        tm = re.search(r'<span class="schedule-time">(.*?)</span>', x, re.S)
        nm = re.search(r'<span class="schedule-event-name">(.*?)</span>', x, re.S)
        hr = re.search(r'<span class="schedule-event-name"><a href="([^"]+)"', x)
        ty = re.search(r'class="schedule-event-type">(.*?)</a>', x, re.S)
        au = re.search(r'<div class="schedule-authors">(.*?)</div>', x, re.S)
        sa = re.search(r'<div class="schedule-abstract">(.*?)</div>', x, re.S)
        sched.append({"time": text(tm.group(1)) if tm else "", "name": text(nm.group(1)) if nm else "",
                      "url": BASE + hr.group(1) if hr else "", "type": text(ty.group(1)) if ty else "",
                      "people": text(au.group(1)) if au else "",
                      "abstract": re.sub(r"\s*Link$", "", text(sa.group(1)))[:3000] if sa else "",
                      "link": (re.search(r'href="([^"]+)"', sa.group(1)) or [None, ""])[1] if sa else ""})
    bios = [{"name": text(n), "bio": text(b)[:3000]} for n, b in re.findall(
        r'<h4 class="speaker-bio-name">(.*?)</h4>\s*<div class="speaker-bio-text">(.*?)</div>', main, re.S)]
    when = next((p for p in pills if re.search(r"\d{4}", p)), "")
    room = next((p for p in pills if p != when), "")
    return {"kind_page": text(badge[-1]) if badge else "", "title_page": text(title.group(1)) if title else "",
            "people": text(org.group(1)) if org else "", "room": room, "when": when,
            "abstract": text(ab.group(1))[:12000] if ab else "", "links": links, "schedule": sched, "bios": bios}


def snapshot():
    os.makedirs(OUT, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc)
    snap = {"fetched_at": now.isoformat(timespec="seconds"), "sources": {}, "sessions": {}}
    for v in VENUES:
        url, rows = calendar(v)
        snap["sources"][v] = {"url": url, "rows": len(rows)}
        for r in rows:
            sid = r["path"].rstrip("/").split("/")[-1]
            key = f"{v}:{sid}"
            if key in snap["sessions"]:          # a session listed twice (e.g. two days) keeps every slot
                snap["sessions"][key]["slots"].append([r["day"], r["start_shown"], r["end_shown"]])
                continue
            snap["sessions"][key] = {**r, "id": sid, "url": BASE + r["path"], "slots": [[r["day"], r["start_shown"], r["end_shown"]]]}
        time.sleep(2)
    paths = sorted({s["path"] for s in snap["sessions"].values()})

    def one(p):
        time.sleep(0.4)
        try:
            return p, detail(p)
        except Exception as e:
            return p, {"error": str(e)[:200]}
    got = {}
    with cf.ThreadPoolExecutor(4) as ex:
        for p, d in ex.map(one, paths):
            got[p] = d
    for s in snap["sessions"].values():
        s.update(got.get(s["path"], {}))
    name = now.strftime("sched-%Y%m%d-%H%M.json")
    for f in (name, "latest.json"):
        json.dump(snap, open(os.path.join(OUT, f), "w"), ensure_ascii=False, indent=1)
    return os.path.join(OUT, name)


FIELDS = ("title", "kind", "room", "when", "people", "slots", "abstract", "links", "schedule", "bios")


def diff(a_path, b_path):
    a, b = json.load(open(a_path)), json.load(open(b_path))
    A, B = a["sessions"], b["sessions"]
    lines = [f"# NeurIPS 2026 schedule: {a['fetched_at']} → {b['fetched_at']}", ""]
    added = sorted(set(B) - set(A)); gone = sorted(set(A) - set(B))
    changed = []
    for k in sorted(set(A) & set(B)):
        d = [f for f in FIELDS if A[k].get(f) != B[k].get(f)]
        if d:
            changed.append((k, d))
    lines.append(f"added {len(added)} · removed {len(gone)} · changed {len(changed)} · now {len(B)} sessions")
    for k in added:
        s = B[k]; lines.append(f"- ADDED {k} [{s.get('kind')}] {s.get('title')} · {s.get('when') or s['slots']} · {s.get('room')} · {s['url']}")
    for k in gone:
        s = A[k]; lines.append(f"- REMOVED {k} [{s.get('kind')}] {s.get('title')} · {s['url']}")
    for k, d in changed:
        for f in d:
            o, n = A[k].get(f), B[k].get(f)
            if f == "abstract":
                o, n = f"({len(o or '')} chars)", f"({len(n or '')} chars)"
            lines.append(f"- CHANGED {k} {f}: {o!r} → {n!r} · {B[k]['url']}")
    out = os.path.join(OUT, "diff-" + os.path.basename(b_path).replace("sched-", "").replace(".json", ".md"))
    open(out, "w").write("\n".join(lines) + "\n")
    return out, len(added) + len(gone) + len(changed), "\n".join(lines)


def np26_diff(a_path, b_path):
    """what changed between two downloads of the official orals/posters JSON, by row id"""
    A = {str(r.get("id")): r for r in json.load(open(a_path))["results"]} if a_path else {}
    B = {str(r.get("id")): r for r in json.load(open(b_path))["results"]}
    add, gone = sorted(set(B) - set(A)), sorted(set(A) - set(B))
    fields = {}
    ch = []
    for k in set(A) & set(B):
        d = [f for f in set(A[k]) | set(B[k]) if A[k].get(f) != B[k].get(f)]
        if d:
            ch.append(k)
            for f in d:
                fields[f] = fields.get(f, 0) + 1
    print(f"CHANGED: rows {len(A)} -> {len(B)}; added {len(add)}, removed {len(gone)}, rows with changes {len(ch)}; fields {fields}")
    for k in add[:20]:
        print(f"- ADDED {k} {B[k].get('name')} · {B[k].get('session')} · {B[k].get('starttime')}")
    for k in gone[:20]:
        print(f"- REMOVED {k} {A[k].get('name')}")
    for k in sorted(ch)[:30]:
        d = {f: (A[k].get(f), B[k].get(f)) for f in set(A[k]) | set(B[k]) if A[k].get(f) != B[k].get(f) and f not in ("abstract",)}
        print(f"- {k} {B[k].get('name', '')[:70]}: " + "; ".join(f"{f}: {str(o)[:60]!r} -> {str(n)[:60]!r}" for f, (o, n) in d.items()))


if __name__ == "__main__":
    if "--np26-diff" in sys.argv:
        i = sys.argv.index("--np26-diff")
        np26_diff(sys.argv[i + 1] or None, sys.argv[i + 2])
        sys.exit(0)
    if "--diff-only" not in sys.argv:
        new = snapshot()
        print("wrote", new)
    snaps = sorted(glob.glob(os.path.join(OUT, "sched-*.json")))
    if len(snaps) >= 2:
        out, n, body = diff(snaps[-2], snaps[-1])
        print(body if n else f"no change since {os.path.basename(snaps[-2])}")
        print("diff:", out)
    else:
        s = json.load(open(snaps[-1]))
        by = {}
        for x in s["sessions"].values():
            by[(x["venue"], x.get("kind_page") or x["kind"])] = by.get((x["venue"], x.get("kind_page") or x["kind"]), 0) + 1
        print("first snapshot:", len(s["sessions"]), "sessions;", json.dumps(s["sources"]))
        for k in sorted(by):
            print(" ", k, by[k])
