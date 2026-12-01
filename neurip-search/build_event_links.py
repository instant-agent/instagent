#!/usr/bin/env python3
"""Who among the side-event hosts / featured guests is a NeurIPS author or a job seeker — only when certain (11-24 user:
得准确才能匹配). A link is made only when the same account appears on both sides:
  linkedin  same linkedin.com/in/<slug>
  x         same X handle (CV link, public-library link, or the author ↔ X table where the 11-23 check said "yes")
  site      same personal site (host + path), GitHub user, or Google Scholar user id
A name alone never links, and an account claimed by two different people on the other side is dropped.
Inputs: side_event_person (RD, via wrangler), person + link (public library, read-only), CV links (pool/cvs/out + map.json),
Semantic Scholar homepages (pool/s2/author_map.json), author ↔ X (pool/infl/author_x.json + verify_out.json).
Output: event_links.sql → RD table event_person_link(slug, person_key, name, author_id, cv_id, jobseeker_id, matched_by, evidence).
  python3 build_event_links.py && wrangler d1 execute neurip-search-rd --remote --yes --file event_links.sql"""
import json, os, re, glob, hashlib, subprocess, urllib.parse, collections

HERE = os.path.dirname(os.path.abspath(__file__))
POOL = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool"
q = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"


def d1(db, sql):
    out = subprocess.run(["arch", "-arm64", "npx", "wrangler@4", "d1", "execute", db, "--remote", "--json", "--command", sql],
                         cwd=HERE, capture_output=True, text=True, check=True).stdout
    return json.loads(out[out.index("["):])[0]["results"]


def keys(url, kind=None):
    """normalised account keys for one URL / handle: ('linkedin', slug), ('x', handle), ('github', user), ('scholar', id), ('site', host/path)"""
    if not url or not isinstance(url, str):
        return []
    u = url.strip()
    if kind == "x" and not re.search(r"[./]", u):
        return [("x", u.lstrip("@").lower())]
    if not re.match(r"https?://", u):
        u = "https://" + u
    try:
        p = urllib.parse.urlparse(u)
    except ValueError:
        return []
    host = re.sub(r"^(www\.|m\.)", "", (p.hostname or "").lower())
    path = urllib.parse.unquote(p.path).strip("/")
    first = path.split("/")[0].lower() if path else ""
    if host.endswith("linkedin.com"):
        m = re.match(r"in/([^/?#]+)", path, re.I)
        return [("linkedin", m.group(1).lower())] if m else []
    if host in ("x.com", "twitter.com"):
        return [("x", first.lstrip("@"))] if first and first not in ("home", "intent", "share", "search", "i") else []
    if host == "github.com":
        return [("github", first)] if first else []
    if host.startswith("scholar.google."):
        m = re.search(r"user=([\w-]+)", p.query or "")
        return [("scholar", m.group(1))] if m else []
    if host.endswith("github.io"):
        return [("site", (host + "/" + path).rstrip("/").lower())] + ([("github", host.split(".")[0])] if not path else [])
    if host in ("luma.com", "lu.ma", "bsky.app", "openreview.net", "orcid.org", "") or not host:
        return []
    path = re.sub(r"(/index\.html?|/)$", "", path)
    return [("site", (host + ("/" + path if path else "")).lower())]


# ---- the other side: author_id / cv_id / jobseeker_id per account key ----
owner = collections.defaultdict(set)   # key -> {("author", id) | ("cv", cv_id, jobseeker_id)}

for r in d1("instagent-neurips-public-context", "SELECT person_id, kind, url FROM link WHERE kind IN ('homepage','linkedin','x','github','scholar','profile_page')"):
    for k in keys(r["url"], r["kind"]):
        owner[k].add(("author", str(r["person_id"])))

for aid, v in json.load(open(f"{POOL}/s2/author_map.json")).items():
    for k in keys(v.get("homepage")):
        owner[k].add(("author", str(aid)))

# author ↔ X: keyed by name; only handles the 11-23 check confirmed, only names that are one person in the library
verdict = json.load(open(f"{POOL}/infl/verify_out.json"))
names, aname = collections.defaultdict(list), {}
for r in d1("instagent-neurips-public-context", "SELECT id, name FROM person"):
    names[re.sub(r"\s+", " ", (r["name"] or "").strip().lower())].append(str(r["id"]))
    aname[str(r["id"])] = r["name"] or ""
for nm, v in json.load(open(f"{POOL}/infl/author_x.json")).items():
    h = (v.get("handle") or "").lstrip("@").lower()
    if h and (verdict.get(h) or verdict.get(v.get("handle") or "") or {}).get("verdict") == "yes" and len(names.get(nm, [])) == 1:
        owner[("x", h)].add(("author", names[nm][0]))

cvmap, cvname = json.load(open(f"{POOL}/cvs/map.json")), {}
for fp in glob.glob(f"{POOL}/cvs/out/*.json"):
    fn = os.path.basename(fp)[:-5]
    o = json.load(open(fp)); links = o.get("links") or {}
    vals = []
    for kind, v in (links.items() if isinstance(links, dict) else []):
        vals += [(kind, x) for x in (v if isinstance(v, list) else [v])]
    meta = cvmap.get(fn) or {}
    cid = hashlib.sha1(fn.encode()).hexdigest()[:12]
    cvname[cid] = o.get("name") or meta.get("name") or ""
    jid = hashlib.sha1(meta["email"].strip().lower().encode()).hexdigest()[:12] if meta.get("email") else None
    for kind, v in vals:
        for k in keys(v, "x" if kind in ("x", "twitter") else None):
            owner[k].add(("cv", cid, jid or ""))
            if meta.get("author_id"):
                owner[k].add(("author", str(meta["author_id"])))

# ---- event side ----
rows = d1("neurip-search-rd", "SELECT slug, person_key, name, website, linkedin, x FROM side_event_person")
out, stats = [], collections.Counter()
for r in rows:
    found = {}
    for col in ("linkedin", "x", "website"):
        for k in keys(r[col], "x" if col == "x" else None):
            hits = owner.get(k)
            if not hits:
                continue
            authors = {h[1] for h in hits if h[0] == "author"}
            cvs = {(h[1], h[2]) for h in hits if h[0] == "cv"}
            if len(authors) > 1 or len(cvs) > 1:      # one account, several people: not certain
                stats["ambiguous"] += 1
                continue
            found.setdefault("author", set()).update(authors)
            found.setdefault("cv", set()).update(cvs)
            found.setdefault("by", []).append(f"{k[0]}:{k[1]}")
    if not found.get("by"):
        continue
    if len(found.get("author", ())) > 1 or len(found.get("cv", ())) > 1:   # two accounts point at two people
        stats["conflict"] += 1
        continue
    aid = next(iter(found.get("author") or [None]))
    cid, jid = next(iter(found.get("cv") or [(None, None)]))
    by = sorted({b.split(":")[0] for b in found["by"]})
    # one kind of evidence only (a site, or one account): the names must agree too — sources like Semantic Scholar
    # sometimes attach someone else's homepage (ktran.de on another Tran)
    if len(by) < 2:
        n0 = re.sub(r"[^a-z]", "", (r["name"] or "").lower())
        others = [re.sub(r"[^a-z]", "", x.lower()) for x in (aname.get(aid or "", ""), cvname.get(cid or "", "")) if x]
        if not any(o and n0 and (o == n0 or o.startswith(n0) or n0.startswith(o) or o.endswith(n0) or n0.endswith(o)) for o in others):
            stats["dropped: one source, names differ"] += 1
            continue
    out.append((r["slug"], r["person_key"], r["name"], aid, cid, jid or None, "+".join(by), "; ".join(found["by"])[:300]))
    stats["linked"] += 1
    stats["author"] += bool(aid); stats["cv"] += bool(cid)
    for b in by:
        stats["by " + b] += 1

sql = ["DROP TABLE IF EXISTS event_person_link;",
       "CREATE TABLE event_person_link (slug TEXT, person_key TEXT, name TEXT, author_id TEXT, cv_id TEXT, jobseeker_id TEXT, matched_by TEXT, evidence TEXT);"]
for i in range(0, len(out), 200):
    sql.append("INSERT INTO event_person_link VALUES " + ",".join("(" + ",".join(q(x) for x in t) + ")" for t in out[i:i + 200]) + ";")
open(os.path.join(HERE, "event_links.sql"), "w").write("\n".join(sql))
print("event people", len(rows), "accounts on the other side", len(owner), dict(stats))
