#!/usr/bin/env python3
"""side_event + side_event_person (11-23) → D1 neurip-search-rd. NeurIPS side events read from public Luma pages
(relink-relay/pool/events/ev + infl/events/evs) and the people those pages show (hosts, featured). Guest lists are not
public: only guest_count. Public page data only; no e-mail or phone.
  python3 build_events.py → events.sql ; wrangler d1 execute neurip-search-rd --remote --yes --file events.sql"""
import json, os, glob, re
P = os.path.expanduser("~/Desktop/claude/public/Intercontext/relink-relay/pool")
HERE = os.path.dirname(os.path.abspath(__file__))
q = lambda v: "NULL" if v in (None, "") else (str(int(v)) if isinstance(v, bool) else str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
NEUR = re.compile(r"neurips|nips", re.I)
evs = {}
for f in glob.glob(P + "/events/ev/*.json") + glob.glob(P + "/infl/events/evs/*.json"):   # newer folder last wins
    d = json.load(open(f)); e = d.get("event") or d; slug = os.path.basename(f)[:-5]
    evs[slug] = (d, e)
EV, PE = [], []
for slug, (d, e) in evs.items():
    city = e.get("city"); country = e.get("country")
    venue_city = "Sydney" if country == "Australia" else "Atlanta" if country == "United States" else "Paris" if country == "France" else None
    cal = d.get("calendar") or {}
    EV.append((slug, e.get("name"), e.get("start_at"), e.get("end_at"), e.get("tz"), venue_city, city, (e.get("venue") or {}).get("name") if isinstance(e.get("venue"), dict) else e.get("venue"),
               cal.get("name"), d.get("guest_count"), d.get("approval"), d.get("paid"), d.get("availability") if isinstance(d.get("availability"), str) else None,
               "; ".join(x.get("name", "") for x in d.get("hosts") or [] if isinstance(x, dict)),
               (d.get("description") or "")[:4000], d.get("url") or e.get("url") or f"https://luma.com/{slug}"))
    for role in ("hosts", "featured"):
        for x in d.get(role) or []:
            if not isinstance(x, dict): continue
            li = x.get("linkedin"); li = None if not li or "xxxx" in li else ("https://www.linkedin.com" + li if li.startswith("/") else li)
            xx = x.get("x"); xx = ("https://x.com/" + xx) if xx and not xx.startswith("http") else xx
            PE.append((slug, x.get("id") or x.get("luma_id") or x.get("name"), "host" if role == "hosts" else "featured", x.get("name"), x.get("bio"),
                       x.get("website"), li, xx, ("https://luma.com/user/" + x["username"]) if x.get("username") else None))
# QRS socials list (qrsntu.org/service/neurips26/socials/, saved as qrs_socials.html): all three cities, with kind + access
import html as H
QRS = {}
qp = os.path.join(HERE, "qrs_socials.html")
if os.path.exists(qp):
    for m in re.finditer(r'<li class="ms-ev[^"]*" id="ev-([^"]+)"([^>]*)>(.*?)</li>', open(qp, encoding="utf-8").read(), re.S):
        slug, attrs, body = m.group(1), dict(re.findall(r'data-([a-z-]+)="([^"]*)"', m.group(2))), m.group(3)
        t = lambda rx: (lambda mm: H.unescape(re.sub("<[^>]+>", "", mm.group(1))).strip() if mm else None)(re.search(rx, body, re.S))
        link = re.search(r'class="np-ext ms-signup" href="([^"]+)"', body)
        QRS[slug] = dict(name=t(r"<h3>(.*?)</h3>"), brand=t(r'<span class="ms-brand">(.*?)</span>'), city=(attrs.get("city") or "").title() or None,
                         start=attrs.get("iso-start"), end=attrs.get("iso-end"), place=H.unescape(attrs.get("venue") or "") or None,
                         kind=attrs.get("kind"), access=attrs.get("access"), url=link.group(1) if link else None)
known = {e[0] for e in EV}
EV = [e + ((QRS.get(e[0]) or {}).get("kind"), (QRS.get(e[0]) or {}).get("access")) for e in EV]
EV = [(e[0], e[1], e[2], e[3], e[4], e[5] or (QRS.get(e[0]) or {}).get("city"), *e[6:]) for e in EV]
for slug, x in QRS.items():
    if slug not in known:
        EV.append((slug, x["name"], x["start"], x["end"], None, x["city"], x["city"], x["place"], x["brand"], None, None, None, None, x["brand"], None, x["url"] or f"https://luma.com/{slug}", x["kind"], x["access"]))
seen = set(); PE = [p for p in PE if not ((p[0], p[1], p[2]) in seen or seen.add((p[0], p[1], p[2])))]
sql = ["DROP TABLE IF EXISTS side_event;", "DROP TABLE IF EXISTS side_event_person;",
       "CREATE TABLE side_event (slug TEXT PRIMARY KEY, name TEXT, start_utc TEXT, end_utc TEXT, tz TEXT, venue_city TEXT, city TEXT, place TEXT, calendar TEXT, guest_count INTEGER, approval INTEGER, paid INTEGER, availability TEXT, hosts TEXT, about TEXT, url TEXT, kind TEXT, access TEXT);",
       "CREATE TABLE side_event_person (slug TEXT, person_key TEXT, role TEXT, name TEXT, bio TEXT, website TEXT, linkedin TEXT, x TEXT, luma TEXT);"]
for name, rows in (("side_event", EV), ("side_event_person", PE)):
    b, size = [], 0
    for r in rows:
        v = "(" + ",".join(q(x) for x in r) + ")"
        if b and size + len(v.encode()) > 80000:
            sql.append(f"INSERT INTO {name} VALUES " + ",".join(b) + ";"); b, size = [], 0
        b.append(v); size += len(v.encode()) + 1
    if b: sql.append(f"INSERT INTO {name} VALUES " + ",".join(b) + ";")
# 11-24: featured guests and local start time kept on the event row, so one query gives the whole events table
sql += ["ALTER TABLE side_event ADD COLUMN featured TEXT;", "ALTER TABLE side_event ADD COLUMN start_local TEXT;", "UPDATE side_event SET featured = (SELECT group_concat(name, ', ') FROM (SELECT name FROM side_event_person p WHERE p.slug = side_event.slug AND p.role = 'featured' LIMIT 12)), start_local = CASE venue_city WHEN 'Sydney' THEN strftime('%Y-%m-%d %H:%M', start_utc, '+11 hours') WHEN 'Atlanta' THEN strftime('%Y-%m-%d %H:%M', start_utc, '-5 hours') WHEN 'Paris' THEN strftime('%Y-%m-%d %H:%M', start_utc, '+1 hours') END" + ";"]
sql += ["CREATE INDEX sep_slug ON side_event_person(slug);", "CREATE INDEX sep_name ON side_event_person(name);"]
open(os.path.join(HERE, "events.sql"), "w").write("\n".join(sql) + "\n")
from collections import Counter
print("events", len(EV), Counter(e[5] for e in EV), "| people rows", len(PE), "distinct", len({p[1] for p in PE}))
