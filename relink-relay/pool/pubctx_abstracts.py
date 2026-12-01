#!/usr/bin/env python3
"""Public context library, paper abstracts (11-18, the user: "先能召回 index 好 abstract，然后全文可以考虑存下最终链接在字段里").

The official schedule JSON has no abstracts, and OpenReview and neurips.cc both ask for a human check or a sign-in, so
abstracts come from two open sources, each kept only when its title matches the programme's:
  1. arXiv's API, for papers whose arXiv id the S2 step already found (100 ids a call, 3 s apart)
  2. OpenAlex, searched by title for the rest (it indexes arXiv and other preprints); kept only at title ratio ≥ 0.93
Each answer is cached in pubctx/abs/<paper id>.json (also the misses), so a rerun only asks for what is new.
pubctx_build.py reads the cache into paper.abstract / abstract_src / fulltext_url.

Usage: python3 pubctx_abstracts.py [--only arxiv|openalex] [--limit N]
"""
import argparse, concurrent.futures as cf, difflib, glob, html, json, os, re, sqlite3, time, unicodedata, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "pubctx", "abs")
os.makedirs(CACHE, exist_ok=True)
UA = "instagent-public-context/1.0 (research programme index)"
# a free OpenAlex key lifts the anonymous search limit (read from a file, never printed)
KEYF = os.path.expanduser("~/.config/instagent/openalex_key")
OA_KEY = open(KEYF).read().strip() if os.path.exists(KEYF) else ""


def norm(t):
    t = unicodedata.normalize("NFKD", html.unescape(str(t or ""))).lower()
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def ratio(a, b):
    return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()


def get(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception as e:
            code = getattr(e, "code", None)
            if code in (400, 404):
                return None
            ra = 0
            try:
                ra = int(e.headers.get("retry-after") or 0)
            except Exception:
                pass
            time.sleep(max(ra + 1, 3 * (i + 1)))
    return None


def save(pid, d):
    json.dump(d, open(os.path.join(CACHE, f"{pid}.json"), "w"), ensure_ascii=False)


def cached(pid):
    return os.path.exists(os.path.join(CACHE, f"{pid}.json"))


def papers():
    c = sqlite3.connect(os.path.join(HERE, "pubctx", "pubctx.sqlite"))
    return c.execute("select id, title, arxiv_id from paper").fetchall()


def do_arxiv(rows, limit):
    todo = [(p, t, a) for p, t, a in rows if a and not cached(p)][:limit]
    print("arxiv to ask", len(todo), flush=True)
    ns = {"a": "http://www.w3.org/2005/Atom"}
    for i in range(0, len(todo), 100):
        chunk = todo[i:i + 100]
        url = "https://export.arxiv.org/api/query?" + urllib.parse.urlencode({"id_list": ",".join(a for _, _, a in chunk), "max_results": 100})
        body = get(url)
        got = {}
        if body:
            for e in ET.fromstring(body).findall("a:entry", ns):
                aid = re.sub(r"v\d+$", "", (e.findtext("a:id", "", ns) or "").rsplit("/abs/", 1)[-1])
                got[aid] = (re.sub(r"\s+", " ", e.findtext("a:title", "", ns)).strip(), re.sub(r"\s+", " ", e.findtext("a:summary", "", ns)).strip())
        for p, t, a in chunk:
            g = got.get(a)
            if g and g[1] and ratio(t, g[0]) >= 0.6:   # the id came from a title-checked S2 match already
                save(p, {"abstract": g[1], "src": "arxiv", "url": f"https://arxiv.org/abs/{a}", "pdf": f"https://arxiv.org/pdf/{a}", "title": g[0]})
            elif body:
                save(p, {"miss": "arxiv"}) if not g else save(p, {"miss": "arxiv-title", "title": g[0]})
        print("arxiv", i + len(chunk), "/", len(todo), flush=True)
        time.sleep(3)


def inv(ix):
    if not ix:
        return ""
    pos = sorted((i, w) for w, l in ix.items() for i in l)
    return " ".join(w for _, w in pos)


def one_openalex(pid, title):
    q = re.sub(r"[,:|()\[\]{}\"'!?]", " ", html.unescape(title))
    url = "https://api.openalex.org/works?" + urllib.parse.urlencode({"filter": f"title.search:{q}", "per-page": 5,
        "select": "id,title,abstract_inverted_index,primary_location,locations,ids,publication_year", **({"api_key": OA_KEY} if OA_KEY else {})})
    body = get(url)
    if body is None:
        return pid, None
    best = None
    for w in json.loads(body).get("results") or []:
        r = ratio(title, w.get("title"))
        if r >= 0.93 and w.get("abstract_inverted_index") and (not best or r > best[0]):
            best = (r, w)
    if not best:
        return pid, {"miss": "openalex"}
    w = best[1]
    pdf = next((l.get("pdf_url") for l in [w.get("primary_location") or {}] + (w.get("locations") or []) if l and l.get("pdf_url")), None)
    land = next((l.get("landing_page_url") for l in [w.get("primary_location") or {}] + (w.get("locations") or []) if l and l.get("landing_page_url")), None)
    arx = next((re.sub(r"v\d+$", "", u.rsplit("/", 1)[-1]) for u in [l.get("landing_page_url") or "" for l in (w.get("locations") or []) if l] if "arxiv.org/abs/" in u), None)
    return pid, {"abstract": inv(w["abstract_inverted_index"]), "src": "openalex", "url": land or w.get("id"), "pdf": pdf,
                 "openalex": w.get("id"), "arxiv": arx, "title": w.get("title"), "ratio": round(best[0], 3)}


def do_openalex(rows, limit):
    todo = [(p, t) for p, t, a in rows if not cached(p) or json.load(open(os.path.join(CACHE, f"{p}.json"))).get("miss") in ("arxiv", "arxiv-title")]
    todo = [x for x in todo if not (cached(x[0]) and json.load(open(os.path.join(CACHE, f"{x[0]}.json"))).get("miss") == "openalex")][:limit]
    print("openalex to ask", len(todo), flush=True)
    n = hit = 0
    with cf.ThreadPoolExecutor(4 if OA_KEY else 1) as ex:
        for pid, d in ex.map(lambda x: one_openalex(*x), todo):
            n += 1
            if d is not None:
                save(pid, d)
                hit += bool(d.get("abstract"))
            if n % (200 if OA_KEY else 20) == 0:
                print("openalex", n, "/", len(todo), "hits", hit, flush=True)
    print("openalex done", n, "hits", hit, flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--limit", type=int, default=10 ** 9)
    a = ap.parse_args()
    rows = papers()
    if a.only in (None, "arxiv"):
        do_arxiv(rows, a.limit)
    if a.only in (None, "openalex"):
        do_openalex(rows, a.limit)
    have = sum(1 for f in glob.glob(os.path.join(CACHE, "*.json")) if json.load(open(f)).get("abstract"))
    print("abstracts cached", have, "of", len(rows))
