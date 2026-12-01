#!/usr/bin/env python3
"""Public context library, step 1: import what pool/ already holds into one SQLite file
(same SQL as D1, so `wrangler d1 execute --file` can load it later).

Public facts only, each row naming its source. No personas, no private data, no new crawling.
Every build is checked by an independent subagent before it goes anywhere (pubctx/verify*.md).

  sources      newest atl/np26-*.json (official schedule, all venues; re-download with
                 curl -o atl/np26-MMDD.json https://neurips.cc/static/virtual/data/neurips-2026-orals-posters.json)
               s2cache (paper → arXiv / DBLP ids, kept only when the S2 title matches)
               {atl,syd,par}/ror.json (institution → ROR, kept only when the ROR name is covered by the string)
               events/pack.json (Luma side events)
               newest pubctx/sponsors-*.json (official sponsor API) + sponsors CSV for categories
               sched/latest.json (neurips_sched.py: every venue's calendar + each session's page: invited talks,
                 tutorials, workshops with their inner schedule, socials, affinity events, expo, competitions...)
               {atl,syd,par}/people/*.json (earlier deep records: links only, status 'unchecked')

Usage: python3 pubctx_build.py            → pubctx/pubctx.sqlite + pubctx/pubctx.sql + pubctx/report.json
"""
import csv, difflib, glob, html, json, os, re, sqlite3, unicodedata, datetime as dt

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pubctx")
os.makedirs(OUT, exist_ok=True)
DB = os.path.join(OUT, "pubctx.sqlite")
SPONSORS_CSV = os.path.expanduser("~/Desktop/NeurIPS 2026/NeurIPS2026-sponsors-full.csv")
VENUES = ("Atlanta", "Sydney", "Paris")

SCHEMA = """
CREATE TABLE source (id TEXT PRIMARY KEY, kind TEXT, url TEXT, fetched_at TEXT, note TEXT);
CREATE TABLE paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT,
  session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT,
  openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT,
  topic_area TEXT, topic TEXT, code_url TEXT, abstract TEXT, abstract_src TEXT, abstract_url TEXT, fulltext_url TEXT);
CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT,
  n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT,
  PRIMARY KEY (paper_id, person_id));
CREATE TABLE edge (src TEXT, rel TEXT, dst TEXT, w INTEGER, src_kind TEXT, PRIMARY KEY (src, rel, dst));
CREATE TABLE person_graph (person_id TEXT PRIMARY KEY, n_coauthors INTEGER, community INTEGER, community_size INTEGER, centrality REAL);
CREATE TABLE possible_same (a TEXT, b TEXT, name TEXT, institution TEXT, PRIMARY KEY (a, b));
CREATE TABLE org (ror_id TEXT PRIMARY KEY, name TEXT, types TEXT, country TEXT, src TEXT);
CREATE TABLE org_alias (raw TEXT PRIMARY KEY, ror_id TEXT);
CREATE TABLE event (slug TEXT PRIMARY KEY, url TEXT, name TEXT, start_utc TEXT, tz TEXT, city TEXT, area TEXT,
  approval INTEGER, availability TEXT, hosts TEXT, about TEXT, src TEXT);
CREATE TABLE sponsor (name TEXT, venue TEXT, tier TEXT, amount_usd INTEGER, website TEXT, tagline TEXT,
  blurb TEXT, category TEXT, src TEXT, PRIMARY KEY (name, venue));
CREATE TABLE link (person_id TEXT, kind TEXT, url TEXT, verification TEXT, status TEXT, src TEXT,
  PRIMARY KEY (person_id, kind, url));
CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT,
  when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT,
  abstract TEXT, link TEXT, url TEXT, src TEXT, PRIMARY KEY (session_id, pos));
CREATE INDEX session_venue ON session(venue, start_utc);
CREATE INDEX authorship_person ON authorship(person_id);
CREATE INDEX person_name ON person(name);
CREATE INDEX person_lname ON person(lower(name));
CREATE INDEX paper_venue ON paper(venue, start_utc);
"""

# rooms whose rows carry no "Atlanta/Sydney/Paris ..." session name (checked against the live site 11-17)
ROOM_VENUE = {"Hall 1-4": "Sydney", "Pyrmont Theatre": "Sydney", "TikTok Entertainment Center": "Sydney",
              "Grand Ballroom B2-B3": "Sydney", "Grand Ballroom 1": "Sydney", "Darling Harbour Theatre": "Sydney",
              "Parkside 1": "Sydney", "Hall C1": "Atlanta", "Hall C3": "Atlanta", "C111-112": "Atlanta",
              "Paris Poster Hall": "Paris", "Grand Amphithéâtre": "Paris"}
SYDNEY_AREAS = {"Darling Harbour", "Barangaroo", "The Rocks", "Haymarket"}
TZ_CITY = {"Australia/Sydney": "Sydney", "America/New_York": "Atlanta", "Europe/Paris": "Paris"}

STOP = set("""university univ of the and at in for de del der des di du la le les et y inc ltd llc co corp company
universidade universidad universitat universite universita universiteit hochschule
group lab labs laboratory laboratories research institute institution college school center centre
department dept system state national international foundation ai artificial intelligence technology
technologies tech science sciences engineering""".split())


ZONE = {"AEDT": 11, "AEST": 10, "EST": -5, "EDT": -4, "CET": 1, "CEST": 2}
MON = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}


def clock(s):
    """'8:00 AM', '11 a.m.', 'noon', '9:30 p.m.' -> (h, m)"""
    s = s.strip().lower().replace(".", "")
    if s == "noon":
        return 12, 0
    if s == "midnight":
        return 0, 0
    m = re.match(r"(\d{1,2})(?::(\d\d))?\s*(am|pm)?$", s)
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2) or 0)
    if m.group(3) == "pm" and h != 12:
        h += 12
    if m.group(3) == "am" and h == 12:
        h = 0
    return h, mi


def session_times(w):
    """'Fri, Dec 11, 2026 • 8:00 AM – 5:00 PM AEDT' or 'Sun 6 Dec 11 a.m. AEDT — noon AEDT' -> (start_utc, end_utc)"""
    w = re.sub(r"\s+", " ", w or "").replace("&bull;", "•")
    z = re.findall(r"\b(AEDT|AEST|EST|EDT|CET|CEST)\b", w)
    if not z:
        return None, None
    off = dt.timezone(dt.timedelta(hours=ZONE[z[0]]))
    m = re.match(r"\w+, (\w{3}) (\d+), (\d{4}) • (.+?) [–-] (.+?) \w+$", w)
    if m:
        mon, day, yr, a, b = MON[m.group(1)], int(m.group(2)), int(m.group(3)), m.group(4), m.group(5)
        d2 = None
    else:
        m = re.match(r"\w{3} (\d+) (\w{3}) (.+?) \w+ — (?:\w{3} (\d+) \w{3} )?(.+?) \w+$", w)
        if not m:
            return None, None
        day, mon, yr, a, b = int(m.group(1)), MON[m.group(2)], 2026, m.group(3), m.group(5)
        d2 = int(m.group(4)) if m.group(4) else None
    ca, cb = clock(a), clock(b)
    if not ca or not cb:
        return None, None
    st = dt.datetime(yr, mon, day, *ca, tzinfo=off)
    en = dt.datetime(yr, mon, d2 or day, *cb, tzinfo=off)
    if en < st:
        en += dt.timedelta(days=1)
    f = lambda x: x.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return f(st), f(en)


PLACEHOLDER = re.compile(r"^(coming soon|tbd|tba|to be announced)\.?$", re.I)


def clean_abstract(a):
    a = re.sub(r"^\s*Abstract:\s*", "", a or "").strip()
    return None if not a or PLACEHOLDER.match(a) else a


def item_utc(raw, sess_start_utc, zone):
    """an inner-schedule clock ('8:45 AM', shown in the session's zone, the site's conference time) on the session's
    local day; a clock well before the session's start is the next day"""
    c = clock(raw or "")
    if not c or not sess_start_utc or zone not in ZONE:
        return None
    off = dt.timezone(dt.timedelta(hours=ZONE[zone]))
    st = dt.datetime.strptime(sess_start_utc, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc).astimezone(off)
    t = st.replace(hour=c[0], minute=c[1])
    if t < st - dt.timedelta(hours=2):
        t += dt.timedelta(days=1)
    return t.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def newest(pattern, fallback=None):
    fs = sorted(glob.glob(os.path.join(HERE, pattern)))
    return fs[-1] if fs else fallback


def mtime(p):
    return dt.datetime.fromtimestamp(os.path.getmtime(p), dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def inst_of(s):
    """An author's institution as the programme lists it; an e-mail address some authors typed there is left out
    (audit verify9: a public library keeps no contact details)."""
    s = unesc(s)
    return None if re.search(r"[\w.+-]+@[\w-]+\.[\w.]+", s or "") else s


def unesc(s):
    s = s or ""
    for _ in range(8):           # the source double-encodes some fields (&amp;amp;…)
        t = html.unescape(s)
        if t == s:
            break
        s = t
    return s.strip()


def utc(s):
    if not s:
        return None
    s = s.replace(".000Z", "+00:00").replace("Z", "+00:00")
    return dt.datetime.fromisoformat(s).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def venue_of(p):
    s = p.get("session") or ""
    for v in VENUES:
        if s.startswith(v):
            return v
    return ROOM_VENUE.get(p.get("room_name"))


def words(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.findall(r"[a-z0-9]+", s)


SMALL = {"of", "the", "and", "at", "for", "de", "a", "s", "in"}
RAW_EXTRA = SMALL | set("""inc ltd llc co corp corporation company gmbh limited plc ag sa usa us uk china germany france
japan korea canada australia india singapore israel switzerland netherlands italy spain sweden department dept
university universidade universidad universitat universite universita universiteit""".split())


UNI = {"university", "universidade", "universidad", "universitat", "universite", "universita", "universiteit"}


def covers(src, dst, stop):
    """Every word of dst outside `stop` is covered by src: the same word (near-identical spelling,
    e.g. Goettingen/Gottingen), an acronym of a run of dst words (MIT, IIT, UT, UC), or u+word (UChicago)."""
    dst = [w for w in dst if w not in SMALL]
    covered = [False] * len(dst)
    for t in src:
        for i, w in enumerate(dst):
            if t == w or (len(t) >= 5 and len(w) >= 5 and difflib.SequenceMatcher(None, t, w).ratio() >= 0.88):
                covered[i] = True
            if t.startswith("u") and t[1:] == w:
                covered[i] = True
                if i and dst[i - 1] == "university":
                    covered[i - 1] = True
        for i in range(len(dst)):
            for j in range(i + 2, len(dst) + 1):
                if "".join(w[0] for w in dst[i:j]) == t:
                    for k in range(i, j):
                        covered[k] = True
    for i, w in enumerate(dst):                              # dst acronym spelled out in src
        if not covered[i] and len(w) >= 2:
            for a in range(len(src)):
                for b in range(a + 2, len(src) + 1):
                    if "".join(x[0] for x in src[a:b] if x not in SMALL) == w:
                        covered[i] = True
    return all(cv or w in stop for cv, w in zip(covered, dst))


def segments(raw):
    return [x for x in re.split(r"[,|/;()]| - ", raw or "") if words(x)]


SYSTEMS = {"State University of New York", "University of London", "University of California System",
           "University of Colorado System", "The University of Texas System", "University System of Maryland",
           "University of Wisconsin System", "University of North Carolina System", "University of Massachusetts System",
           "University System of Georgia", "University of Illinois System", "Texas A&M University System",
           "California State University System", "University of Hawaii System", "University of Minnesota System"}
CAMPUS = {"shenzhen", "guangzhou", "gz", "sz", "zhuhai", "weihai", "suzhou", "ningbo", "kunshan", "qatar", "dubai",
          "malaysia", "abu", "dhabi", "guang", "zhou", "baltimore", "newark", "camden", "shanghai", "omaha", "lincoln"}


def ror_ok(raw, ror_name):
    """Both ways: every distinctive word of the ROR name is in the institution string, and every word of
    one segment of the string is in the ROR name (so "Huawei Noah's Ark" never becomes "The Ark", "Royal
    Melbourne" never "Melbourne", "University College London" never "University of London"). Missing is
    better than wrong."""
    nw = words(re.sub(r"\([^)]*\)", " ", ror_name or ""))      # "(China)", "(Little Red Book)"
    if not [w for w in nw if w not in STOP and w not in SMALL]:
        return False
    base = re.sub(r"\s*\([^)]*\)", "", ror_name or "").strip()
    if base in SYSTEMS or base.endswith(" System"):             # a campus string must not become the system
        return False
    if (CAMPUS & set(words(raw))) - set(nw):                     # CUHK-Shenzhen is not CUHK
        return False
    extra = RAW_EXTRA if UNI & set(nw) else RAW_EXTRA - UNI
    segs = segments(raw)
    for i, seg in enumerate([raw] + segs):
        sw = words(seg)
        if i and other_org(segs, i - 1):
            continue
        if covers(sw, nw, STOP) and covers(nw, sw, extra):
            return True
    return False


ORGISH = {"institute", "institue", "institut", "university", "universidad", "universite", "universitat", "college",
          "lab", "labs", "laboratory", "school", "academy", "center", "centre", "hospital", "inc", "ltd", "company",
          "corporation", "corp", "gmbh", "foundation", "council", "agency", "ministry"}
DEPTISH = {"department", "dept", "faculty", "division", "program", "programme"}


def other_org(segs, i):
    """True when another segment of the string names a different organisation (not just a department):
    "Institue for Advanced Study, Princeton" must not become Princeton University."""
    for j, seg in enumerate(segs):
        w = set(words(seg))
        if j != i and (w & ORGISH) and not (w & DEPTISH):
            return True
    return False


BLOCK = set()                       # institution strings never mapped (audit 11-17: wrong single rows)
_bp = os.path.join(OUT, "org_block.json")
if os.path.exists(_bp):
    BLOCK = set(json.load(open(_bp))["raw"])
MANUAL = []
_mp = os.path.join(OUT, "org_manual.json")
if os.path.exists(_mp):
    for _k, _v in json.load(open(_mp)).items():
        MANUAL.append((re.compile(_v["patterns"]), _v))


def manual_org(raw):
    """Hand-checked table for the biggest companies and labs (pubctx/org_manual.json): the whole string,
    else one segment, must match a pattern fully."""
    segs = segments(raw)
    for i, seg in enumerate([raw] + segs):
        t = " ".join(words(seg))
        for rx, v in MANUAL:
            if rx.fullmatch(t):
                if i and (other_org(segs, i - 1) or (CAMPUS & set(words(raw))) - set(words(v["name"]))):
                    return None                                  # "University of Maryland, Baltimore County", "NYU, Abu Dhabi"
                return v
    return None


def norm_title(t):
    return " ".join(words(t))


# full-text search over every paper: title, abstract, topic and author names (porter stems English words)
FTS_SQL = """
CREATE INDEX IF NOT EXISTS paper_venue ON paper(venue, start_utc);
CREATE VIRTUAL TABLE paper_fts USING fts5(paper_id UNINDEXED, title, abstract, topic, authors, tokenize='porter unicode61 remove_diacritics 2');
INSERT INTO paper_fts SELECT p.id, p.title, coalesce(p.abstract, ''), coalesce(p.topic_area || ' ' || p.topic, ''),
  coalesce((SELECT group_concat(pe.name, ', ') FROM authorship au JOIN person pe ON pe.id = au.person_id WHERE au.paper_id = p.id), '')
  FROM paper p;
"""

# the talks and papers inside sessions, by their words (11-23: the LIKE scan of 9,791 items cost ~70 ms of D1 per search,
# and twelve conversations at once overloaded the database); rowid = session_item's, built on D1 from the loaded rows
SEARCH_SQL = """
CREATE INDEX IF NOT EXISTS person_lname ON person(lower(name));
DROP TABLE IF EXISTS item_fts;
CREATE VIRTUAL TABLE item_fts USING fts5(name, people, tokenize='porter unicode61 remove_diacritics 2');
INSERT INTO item_fts(rowid, name, people) SELECT rowid, coalesce(name, ''), coalesce(people, '') FROM session_item;
"""


def build_graph(c):
    """The library as a graph (11-19, the user: 官方分类和 graph 一定要用): edges between people, derived only from the
    programme itself, plus what each person's place in it is, computed once here so a query reads columns.
      coauthor   person <-> person, w = papers together (both directions, so one index serves both)
      organizes  person -> session (named among a session's organisers / speakers on its page)
      presents   person -> session (named on a talk or paper inside a session)
    A session name matches a person only when exactly one person has that exact name; otherwise no edge."""
    import networkx as nx
    c.execute("DELETE FROM edge"); c.execute("DELETE FROM person_graph")
    c.execute("""INSERT INTO edge SELECT a.person_id, 'coauthor', b.person_id, count(*), 'np26' FROM authorship a
                 JOIN authorship b ON a.paper_id = b.paper_id AND a.person_id <> b.person_id GROUP BY 1, 3""")
    uniq = {n: i for n, i, k in c.execute("SELECT lower(name), min(id), count(*) FROM person WHERE name IS NOT NULL GROUP BY 1") if k == 1}
    # a full name only (two words or more): a lone "Wang" or a handle like "Aj" never links a person (audit verify7)
    split = lambda t: [x.strip() for x in re.split(r"\s*[⋅·,;]\s*|\s+and\s+", str(t or "")) if len(x.split()) >= 2]
    for sid, ppl in c.execute("SELECT id, people FROM session").fetchall():
        for n in split(ppl):
            if n.lower() in uniq:
                c.execute("INSERT OR IGNORE INTO edge VALUES (?, 'organizes', ?, 1, 'sched')", (uniq[n.lower()], sid))
    pres = {}
    for sid, ppl in c.execute("SELECT session_id, people FROM session_item").fetchall():
        for n in split(ppl):
            if n.lower() in uniq:
                k = (uniq[n.lower()], sid); pres[k] = pres.get(k, 0) + 1
    c.executemany("INSERT OR IGNORE INTO edge VALUES (?, 'presents', ?, ?, 'sched')", [(a, b, w) for (a, b), w in pres.items()])
    c.execute("CREATE INDEX IF NOT EXISTS edge_dst ON edge(dst, rel)")
    # communities (Louvain, fixed seed) and centrality on the co-author graph
    g = nx.Graph()
    g.add_nodes_from(r[0] for r in c.execute("SELECT id FROM person"))
    g.add_weighted_edges_from(c.execute("SELECT src, dst, w FROM edge WHERE rel = 'coauthor' AND src < dst"))
    comms = sorted(nx.community.louvain_communities(g, weight="weight", seed=7), key=len, reverse=True)
    cid = {n: i for i, cm in enumerate(comms) for n in cm}
    size = {i: len(cm) for i, cm in enumerate(comms)}
    deg = dict(g.degree())
    pr = nx.algorithms.link_analysis.pagerank_alg._pagerank_python(g, weight="weight")  # pure Python: no scipy needed
    c.executemany("INSERT INTO person_graph VALUES (?, ?, ?, ?, ?)",
                  [(n, deg[n], cid[n], size[cid[n]], round(pr[n] * len(pr), 4)) for n in g.nodes])
    c.commit()
    return dict(c.execute("SELECT rel, count(*) FROM edge GROUP BY 1").fetchall())


def main():
    if os.path.exists(DB):
        os.remove(DB)
    c = sqlite3.connect(DB)
    c.executescript(SCHEMA)
    ins = lambda t, row: c.execute(f"INSERT OR IGNORE INTO {t} VALUES ({','.join('?' * len(row))})", row)

    np26 = newest("atl/np26-*.json", os.path.join(HERE, "atl", "np26.json"))
    ins("source", ("np26", "official", "https://neurips.cc/static/virtual/data/neurips-2026-orals-posters.json", mtime(np26),
                   os.path.basename(np26) + "; times carry -08:00 and are converted to UTC; oral rows are per talk"))
    rows = json.load(open(np26))["results"]

    # Institutions: hand-checked table first, then ROR matches that pass the two-way word check
    alias, rejected, manual_hits = {}, [], 0
    ins("source", ("ror", "derived", "https://ror.org", None, "institution string → ROR: pubctx/org_manual.json first, then atl/syd/par ror.json guarded both ways"))
    for r in rows:
        for a in r["authors"]:
            key = inst_of(a.get("institution"))
            if key and key not in alias:
                v = manual_org(key)
                if v:
                    alias[key] = v["ror"]
                    manual_hits += 1
                    ins("org", (v["ror"], v["name"], ",".join(v.get("types") or []), v.get("country"), "ror+manual"))
                    ins("org_alias", (key, v["ror"]))
    for f in sorted(glob.glob(os.path.join(HERE, "*", "ror.json"))):
        for raw, v in json.load(open(f)).items():
            key = unesc(json.loads(raw) if raw.startswith('"') else raw)
            if key in alias or key in BLOCK or not v or not v.get("ror"):
                continue
            if not ror_ok(key, v.get("name")):
                rejected.append([key, v.get("name")])
                continue
            rid = v["ror"].rsplit("/", 1)[-1]
            alias[key] = rid
            ins("org", (rid, v.get("name"), ",".join(v.get("types") or []), v.get("country"), "ror"))
            ins("org_alias", (key, rid))

    # S2 paper ids (paper level only; author alignment is the later deep step)
    s2 = {}
    for f in glob.glob(os.path.join(HERE, "*", "s2cache", "*.json")):
        try:
            d = json.load(open(f))
        except Exception:
            continue
        if d and d.get("paperId"):
            s2[os.path.basename(f)[:-5]] = d
    ins("source", ("s2", "api", "https://api.semanticscholar.org", None, "paper-level external ids; dropped when the S2 title differs"))

    abstracts = {}
    for f in glob.glob(os.path.join(OUT, "abs", "*.json")):
        try:
            d = json.load(open(f))
        except Exception:
            continue
        if d.get("abstract"):
            abstracts[os.path.basename(f)[:-5]] = d
    ins("source", ("abstracts", "api", "https://neurips.cc/api/miniconf/events/<id> + https://api.openalex.org", None,
                   "paper abstracts: the official event API (read with the user's signed-in neurips.cc session, one at a time), "
                   "else OpenAlex title search kept at title ratio >= 0.93 (pubctx_abstracts.py)"))
    people, seen, dup, s2_dropped = {}, set(), 0, []
    for p in rows:
        pid = str(p["id"])
        if pid in seen:          # the API's pages overlap: a few rows come twice
            dup += 1
            continue
        seen.add(pid)
        title = unesc(p["name"])
        e = s2.get(pid) or {}
        if e and difflib.SequenceMatcher(None, norm_title(title), norm_title(e.get("title"))).ratio() < 0.6:
            s2_dropped.append([pid, title, e.get("title")])
            e = {}
        ext = e.get("externalIds") or {}
        v = venue_of(p)
        # topic: the programme's own two-level area ("Computer Vision->Image and Video Generation")
        tp = unesc(p.get("topic")) if p.get("topic") not in (None, "", "None") else None
        area, sub = (tp.split("->", 1) + [None])[:2] if tp else (None, None)
        # abstract: pubctx_abstracts.py's cache (arXiv / OpenAlex, title-checked); full text: a link only, the
        # camera-ready PDF on OpenReview first, the preprint PDF otherwise
        ab = abstracts.get(pid) or {}
        arxiv = ext.get("ArXiv") or ab.get("arxiv")
        fm = re.search(r"forum\?id=([\w-]+)", p.get("paper_url") or "")
        full = f"https://openreview.net/pdf?id={fm.group(1)}" if fm else (f"https://arxiv.org/pdf/{arxiv}" if arxiv else ab.get("pdf"))
        # the official project link, made usable: a bare host gets https://, one broken by spaces is left out
        code = str(p.get("url") or "").strip()
        code = None if code in ("", "None") or " " in code else code if re.match(r"https?://", code) else ("https://" + code if re.match(r"[\w-]+(\.[\w-]+)+(/|$)", code) else None)
        ins("paper", (pid, title, p.get("decision"), p.get("eventtype"), v, unesc(p.get("session")) or None,
                      p.get("room_name"), p.get("poster_position") or None, utc(p.get("starttime")), utc(p.get("endtime")),
                      p.get("starttime"), p.get("paper_url") or None,
                      "https://neurips.cc" + p["virtualsite_url"] if p.get("virtualsite_url") else None,
                      arxiv, ext.get("DBLP"), e.get("paperId"), "np26" + ("+s2" if e else "") + ("+" + ab["src"] if ab.get("abstract") else ""),
                      area, sub or area, code, html.unescape(re.sub(r"([?&])token=[\w-]+&?", r"\1", ab["abstract"]).replace("?&", "?").rstrip("?")).replace("\r\n", "\n") if ab.get("abstract") else None, ab.get("src") if ab.get("abstract") else None,
                      ab.get("url") if ab.get("abstract") else None, full))
        n = len(p["authors"])
        for i, a in enumerate(p["authors"]):
            aid = str(a["id"])
            inst = inst_of(a.get("institution"))
            ins("authorship", (pid, aid, i + 1, n, inst))
            r = people.setdefault(aid, {"names": {}, "insts": {}, "venues": set(), "titles": set()})
            nm = unesc(a.get("fullname"))
            if nm:
                r["names"][nm] = r["names"].get(nm, 0) + 1
            if inst:
                r["insts"][inst] = r["insts"].get(inst, 0) + 1
            if v:
                r["venues"].add(v)
            r["titles"].add(norm_title(title))
    for aid, r in people.items():
        name = max(r["names"], key=r["names"].get) if r["names"] else None
        inst = max(r["insts"], key=r["insts"].get) if r["insts"] else None
        ins("person", (aid, name, inst, alias.get(inst) if inst else None, ",".join(sorted(r["venues"])),
                       len(r["titles"]), f"https://neurips.cc/virtual/2026/author/{aid}", "np26"))
    # same name + same institution under two ids: flagged, never merged
    c.execute("""INSERT OR IGNORE INTO possible_same SELECT a.id, b.id, a.name, a.institution FROM person a JOIN person b
                 ON a.name = b.name AND a.institution = b.institution AND a.id < b.id WHERE a.institution IS NOT NULL""")

    # Luma side events
    ev_path = os.path.join(HERE, "events", "pack.json")
    ins("source", ("luma", "public-page", "https://luma.com", mtime(ev_path), "side events collected 11-12"))
    evs = json.load(open(ev_path))
    for e in evs:
        city, area = e.get("city"), None
        if city in SYDNEY_AREAS:
            city, area = "Sydney", city
        city = city or TZ_CITY.get(e.get("tz"))
        ins("event", (e["slug"], e["url"], unesc(e["name"]), utc(e.get("start")), e.get("tz"), city, area,
                      int(bool(e.get("approval"))), e.get("availability"),
                      json.dumps(e.get("hosts") or [], ensure_ascii=False), e.get("about"), "luma"))

    # The official calendar of every venue, with each session's own page (neurips_sched.py)
    sc_path = os.path.join(HERE, "sched", "latest.json")
    n_sess = n_items = n_untimed = 0
    if os.path.exists(sc_path):
        sc = json.load(open(sc_path))
        ins("source", ("sched", "official", "https://neurips.cc/virtual/2026/loc/{sydney,atlanta,paris}/calendar",
                       sc["fetched_at"], "neurips_sched.py: calendar rows + each session page (sched/latest.json)"))
        for key, x in sc["sessions"].items():
            kind = x.get("kind_page") or x.get("kind")
            if kind == "Break" or x.get("error"):
                continue
            st, en = session_times(x.get("when"))
            n_untimed += st is None
            ins("session", (key, x["venue"], kind, x.get("title_page") or x.get("title"), st, en, x.get("when") or None,
                            x.get("room") or None, x.get("people") or None, clean_abstract(x.get("abstract")),
                            json.dumps(x.get("links") or [], ensure_ascii=False), json.dumps(x.get("bios") or [], ensure_ascii=False),
                            x["url"], "sched"))
            n_sess += 1
            zone = (re.findall(r"\b(AEDT|AEST|EST|EDT|CET|CEST)\b", x.get("when") or "") or [None])[0]
            for i, it in enumerate(x.get("schedule") or []):
                raw = it.get("time") or None
                ins("session_item", (key, i, f"{raw} {zone}" if raw and zone else raw, item_utc(raw, st, zone),
                                     it.get("name") or None, it.get("type") or None,
                                     it.get("people") or None, clean_abstract(it.get("abstract")), it.get("link") or None,
                                     it.get("url") or None, "sched"))
                n_items += 1

    # Sponsors: official API; the CSV only adds our category label
    cat = {}
    if os.path.exists(SPONSORS_CSV):
        for r in csv.DictReader(open(SPONSORS_CSV, encoding="utf-8")):
            cat[(r["name"].strip().lower(), r["venue"])] = r["category"]
    sp_path = newest("pubctx/sponsors-*.json")
    n_sp = 0
    if sp_path:
        ins("source", ("sponsors", "official", "https://neurips.cc/sponsors/api/sponsors/public/?year=2026", mtime(sp_path), os.path.basename(sp_path)))
        for L in json.load(open(sp_path))["locations"]:
            for lv in L["levels"]:
                for s in lv["sponsors"]:
                    nm = unesc(s["name"])
                    ins("sponsor", (nm, L["city"], lv["name"], lv.get("amount"), s.get("link"), unesc(s.get("tagline")) or None,
                                    unesc(s.get("blurb")) or None, cat.get((nm.lower(), L["city"])), "sponsors"))
                    n_sp += 1

    # Earlier deep records of NeurIPS authors: links only, never served until checked
    ins("source", ("deep-1111", "derived", None, None, "{atl,syd,par}/people/*.json, 11-11 pilot; links unchecked"))
    raw_links = []
    for f in glob.glob(os.path.join(HERE, "atl", "people", "*.json")) + glob.glob(os.path.join(HERE, "syd", "people", "*.json")) \
            + glob.glob(os.path.join(HERE, "par", "people", "*.json")):
        d = json.load(open(f))
        aid = d["handle"].rsplit("-", 1)[-1]
        ver = d.get("verification") or {}
        for k, u in (d.get("links") or {}).items():
            if u:
                raw_links.append((aid, k, u.strip(), ver.get(k)))
    owners = {}
    for aid, k, u, _ in raw_links:
        owners.setdefault(u.rstrip("/"), set()).add(aid)
    link_status = {}
    audit_rejects = set(json.load(open(os.path.join(OUT, "audit_rejects.json")))["persons"])
    for aid, k, u, ver in raw_links:
        if aid in audit_rejects:
            st = "rejected:audit"
        elif re.fullmatch(r"https?://(www\.)?openreview\.net/profile/?", u):
            st = "rejected:no-id"
        elif aid not in people:
            st = "rejected:no-person"
        elif len(owners[u.rstrip("/")]) > 1:
            st = "rejected:shared-url"
        else:
            st = "unchecked"
        link_status[st] = link_status.get(st, 0) + 1
        ins("link", (aid, k, u, ver, st, "deep-1111"))
    c.commit()
    n_edges = build_graph(c)

    q = lambda s: c.execute(s).fetchone()[0]
    rep = {
        "np26_file": os.path.basename(np26), "np26_rows": len(rows), "duplicate_rows_skipped": dup,
        "papers": q("select count(*) from paper"),
        "distinct_papers_by_title": q("select count(distinct lower(title)) from paper"),
        "by_eventtype": dict(c.execute("select eventtype, count(*) from paper group by 1").fetchall()),
        "papers_by_venue": dict(c.execute("select coalesce(venue,'?'), count(*) from paper group by 1").fetchall()),
        "papers_with_time": q("select count(*) from paper where start_utc is not null"),
        "papers_with_room": q("select count(*) from paper where room is not null"),
        "papers_with_position": q("select count(*) from paper where poster_position is not null"),
        "papers_with_arxiv": q("select count(*) from paper where arxiv_id is not null"),
        "papers_with_topic": q("select count(*) from paper where topic is not null"),
        "papers_with_abstract": dict(c.execute("select coalesce(abstract_src,'none'), count(*) from paper group by 1").fetchall()),
        "papers_with_fulltext_url": q("select count(*) from paper where fulltext_url is not null"),
        "papers_with_code_url": q("select count(*) from paper where code_url is not null"),
        "s2_dropped_title_mismatch": s2_dropped,
        "people": q("select count(*) from person"),
        "people_no_name": q("select count(*) from person where name is null or name=''"),
        "people_by_venue": dict(c.execute("select venues, count(*) from person group by 1").fetchall()),
        "people_with_ror": q("select count(*) from person where ror_id is not null"),
        "names_still_escaped": q("select count(*) from person where name like '%&%;%' or institution like '%&%;%'"),
        "possible_same_pairs": q("select count(*) from possible_same"),
        "authorships": q("select count(*) from authorship"),
        "orgs": q("select count(*) from org"), "manual_alias_strings": manual_hits,
        "people_with_manual_org": q("select count(*) from person p join org_alias a on a.raw=p.institution join org o on o.ror_id=a.ror_id where o.src='ror+manual'"), "ror_rejected": len(rejected), "ror_rejected_examples": rejected[:40],
        "events": len(evs), "events_by_city": dict(c.execute("select coalesce(city,'?'), count(*) from event group by 1").fetchall()),
        "sponsors": n_sp, "links": link_status,
        "edges": n_edges, "communities": q("select count(distinct community) from person_graph"),
        "sessions": n_sess, "sessions_untimed": n_untimed, "session_items": n_items,
        "sessions_by_venue_kind": {f"{v}/{k}": n for v, k, n in c.execute("select venue, kind, count(*) from session group by 1, 2").fetchall()},
    }
    json.dump(rep, open(os.path.join(OUT, "report.json"), "w"), ensure_ascii=False, indent=1)
    json.dump(rejected, open(os.path.join(OUT, "ror_rejected.json"), "w"), ensure_ascii=False, indent=0)
    with open(os.path.join(OUT, "pubctx.sql"), "w") as f:
        for line in c.iterdump():
            if line in ("BEGIN TRANSACTION;", "COMMIT;"):
                continue
            f.write(line + "\n")
    # the whole library in one file (11-19, the user: 整体上一起发): every library table dropped and rebuilt, then the
    # full-text index; D1's own tables (_cf_*) are never touched
    tables = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'paper_fts%'")]
    with open(os.path.join(OUT, "full.sql"), "w") as f:
        f.write("DROP TABLE IF EXISTS paper_fts;\n" + "".join(f"DROP TABLE IF EXISTS {t};\n" for t in tables))
        with open(os.path.join(OUT, "pubctx.sql")) as dump:
            f.write(dump.read())
        f.write(FTS_SQL)
    # the graph alone (edge + person_graph), to reload it without touching the rest
    with open(os.path.join(OUT, "graph.sql"), "w") as f:
        f.write("DROP TABLE IF EXISTS edge;\nDROP TABLE IF EXISTS person_graph;\n")
        for line in c.iterdump():
            if line.startswith(("CREATE TABLE edge ", "CREATE TABLE person_graph ", 'INSERT INTO "edge" ', 'INSERT INTO "person_graph" ', "CREATE INDEX edge_")):
                f.write(line + "\n")
    # the paper table alone (to reload it without touching the rest) and its full-text index; FTS5 is built on D1
    # from the loaded rows, so it stays out of the dump
    with open(os.path.join(OUT, "papers.sql"), "w") as f:
        f.write("DROP TABLE IF EXISTS paper_fts;\nDROP TABLE IF EXISTS paper;\n")
        for line in c.iterdump():
            if line.startswith('CREATE TABLE paper ') or line.startswith('INSERT INTO "paper" '):
                f.write(line + "\n")
        f.write(FTS_SQL)
    c.executescript(FTS_SQL)
    # load after pubctx.sql (or after session_item is reloaded): the name index and the items' full-text index
    with open(os.path.join(OUT, "search.sql"), "w") as f:
        f.write(SEARCH_SQL)
    c.executescript(SEARCH_SQL)
    c.commit()
    print(json.dumps({k: v for k, v in rep.items() if not k.endswith("examples")}, ensure_ascii=False, indent=1)[:3000])


if __name__ == "__main__":
    main()
