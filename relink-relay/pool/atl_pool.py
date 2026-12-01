#!/usr/bin/env python3
"""NeurIPS 2026 Atlanta: a background library of every author (academic, school, person).

Unlike build_pool.py (first authors only, strict GitHub+homepage gate, 50 people),
this keeps EVERY Atlanta author and records how far each one could be filled:

  L0  official schedule      name, institution, Atlanta papers, position, co-authors   (all, offline)
  L1  Semantic Scholar       author id (aligned by the paper), affiliations, h-index,
                             paper / citation counts, homepage, DBLP / ORCID ids
  L2  web                    homepage (S2 → verified GitHub blog), page must name the person;
                             sub-pages (about / cv / bio), CV PDF, GitHub profile,
                             social links published on the homepage (LinkedIn, X, Scholar, …)
  L3  background             education / career lines found in the person's own pages
                             (cues only here; the model reads the sources later)

Identity rule (same as the 108 demo): a page counts only when it is reached from the
paper (S2 author aligned by position + name) or from a verified GitHub, AND it names the person.

Usage:
  python3 atl_pool.py l0                     # build atl/authors.json from atl/np26.json
  python3 atl_pool.py run --sample 60        # stratified pilot, writes atl/people/*.json
  python3 atl_pool.py run --all [--limit N]  # the loop: resumable, skips people already done
  python3 atl_pool.py stats                  # coverage report → atl/stats.json
"""
import html, json, os, random, re, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pool import get, gh, strip_html, norm, find_github  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
VENUE = os.environ.get("VENUE", "Atlanta")   # VENUE=Sydney → pool/syd/
D = os.path.join(HERE, {"Atlanta": "atl", "Sydney": "syd", "Paris": "par"}[VENUE])
PEOPLE = os.path.join(D, "people")
CACHE = os.path.join(D, "s2cache")
for p in (D, PEOPLE, CACHE):
    os.makedirs(p, exist_ok=True)
S2 = "https://api.semanticscholar.org/graph/v1"
AF = "name,affiliations,homepage,hIndex,paperCount,citationCount,externalIds,url"
SUB = re.compile(r"about|bio|cv|resume|vita|research|people|team", re.I)
SOC = {
    "linkedin": r"linkedin\.com/in/[\w%-]+",
    "x": r"(?:twitter|x)\.com/(?!intent|share|home|search|i/)[A-Za-z0-9_]{2,15}\b",
    "scholar": r"scholar\.google\.[\w.]+/citations\?user=[\w-]+",
    "orcid": r"orcid\.org/\d{4}-\d{4}-\d{4}-\d{3}[\dX]",
    "openreview": r"openreview\.net/profile\?id=[^\"'\s<>&]+",
    "github": r"github\.com/(?!orgs/)[A-Za-z0-9-]{2,39}(?=[\"'/\s<])",
    "bluesky": r"bsky\.app/profile/[\w.-]+",
}
EDU = re.compile(r"\b(Ph\.?\s?D|doctoral|B\.?\s?S\.?c?|B\.?\s?Eng|M\.?\s?S\.?c?|M\.?\s?Eng|Bachelor|Master|undergraduate|advis(?:or|ed by)|supervis(?:or|ed by))\b", re.I)
CAREER = re.compile(r"\b(intern(?:ship)?|research scientist|postdoc|assistant professor|associate professor|professor|engineer at|founder|co-?founder|previously|prior to)\b", re.I)


def s2(path, body=None, tries=6):
    url = S2 + path
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                         headers={"User-Agent": "relink-atl-pool", "content-type": "application/json"},
                                         method="POST" if body else "GET")
            with urllib.request.urlopen(req, timeout=30) as r:
                out = json.loads(r.read())
            time.sleep(1.1)
            return out
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(5 * (k + 1))  # 429 when shared rate is used up
        except Exception:
            time.sleep(3 * (k + 1))
    return None


# ---------- L0 ----------
def l0():
    papers = [p for p in json.load(open(os.path.join(HERE, "atl", "np26.json")))["results"]
              if str(p.get("session") or "").startswith(VENUE)]
    A = {}
    for p in papers:
        names = [html.unescape(a["fullname"]) for a in p["authors"]]
        for i, a in enumerate(p["authors"]):
            r = A.setdefault(str(a["id"]), {"id": str(a["id"]), "name": html.unescape(a["fullname"]),
                                            "institution": html.unescape(a.get("institution") or ""), "papers": []})
            r["papers"].append({"pid": str(p["id"]), "title": html.unescape(p["name"]), "session": p.get("session"),
                                "start": (p.get("starttime") or "")[:16], "pos": i + 1, "of": len(names),
                                "openreview": p.get("paper_url"), "neurips": "https://neurips.cc" + p["virtualsite_url"],
                                "coauthors": [n for n in names if n != r["name"]]})
    json.dump(list(A.values()), open(os.path.join(D, "authors.json"), "w"), ensure_ascii=False)
    print(f"L0: {len(papers)} papers, {len(A)} authors")


# ---------- L1 ----------
def s2_paper(pp):
    f = os.path.join(CACHE, pp["pid"] + ".json")
    return json.load(open(f)) if os.path.exists(f) else None


PF = "title,externalIds,authors.name,authors.affiliations,authors.homepage,authors.hIndex,authors.paperCount,authors.citationCount,authors.externalIds,authors.url"


def resolve_papers(papers):
    """arXiv id by title (≤1 req/3 s, as build_pool), then Semantic Scholar /paper/batch (one call per 400).
    Only successes are cached; a paper not found stays uncached and is retried next run."""
    from build_pool import arxiv
    need = [pp for pp in papers if not os.path.exists(os.path.join(CACHE, pp["pid"] + ".json"))]
    ids = {}
    for i, pp in enumerate(need, 1):
        try:
            ax = arxiv(pp["title"])
        except Exception:
            ax = None
        if ax:
            ids[pp["pid"]] = "ARXIV:" + re.sub(r"v\d+$", "", ax["url"].rsplit("/", 1)[-1])
        if i % 20 == 0:
            print(f"  arXiv {i}/{len(need)} found {len(ids)}", flush=True)
    keys = list(ids.items())
    for k in range(0, len(keys), 400):
        chunk = keys[k:k + 400]
        res = s2(f"/paper/batch?fields={PF}", {"ids": [v for _, v in chunk]}, tries=10) or []
        for (pid, _), hit in zip(chunk, res):
            if hit:
                json.dump(hit, open(os.path.join(CACHE, pid + ".json"), "w"))
    print(f"  papers: {len(need)} new, arXiv {len(ids)}, S2 cached {sum(os.path.exists(os.path.join(CACHE, p['pid'] + '.json')) for p in need)}", flush=True)


def name_ok(a, b):
    a, b = norm(a).split(), norm(b).split()
    if not a or not b:
        return False
    if a == b:
        return True
    same_order = a[-1] == b[-1] and a[0][:1] == b[0][:1]
    swapped = a[0] == b[-1] and a[-1][:1] == b[0][:1]   # "Yang Junzhe" vs "Junzhe Yang"
    return same_order or swapped


def l1(r):
    for pp in r["papers"]:
        hit = s2_paper(pp)
        if not hit:
            continue
        auth = hit.get("authors") or []
        cand = auth[pp["pos"] - 1] if len(auth) >= pp["pos"] else None
        if not (cand and name_ok(cand["name"], r["name"])):
            cand = next((a for a in auth if name_ok(a["name"], r["name"])), None)
        if cand and cand.get("authorId"):
            a = dict(cand)
            a["matched_by"] = f"arXiv title → S2 paper, author {pp['pos']} of {pp['of']}"
            if hit.get("externalIds", {}).get("ArXiv"):
                pp["arxiv"] = "https://arxiv.org/abs/" + hit["externalIds"]["ArXiv"]
            return a
    return None


# ---------- L2 / L3 ----------
def fetch(url):
    try:
        return get(url, timeout=20, tries=2)
    except Exception:
        return ""


def socials(raw, name):
    """Social links on a page count only when the handle carries their name (X, GitHub, LinkedIn, Bluesky,
    OpenReview ~First_Last), or, for ids without a name (Scholar, ORCID), when the page title names them."""
    toks = [w for w in norm(name).split() if len(w) >= 3]
    title = norm(strip_html((re.search(r"<title[^>]*>(.*?)</title>", raw, re.S | re.I) or [None, ""])[1]))
    out = {}
    for k, p in SOC.items():
        for m in re.findall(p, raw, re.I):
            h = norm(re.sub(r"[_\-.%/=~]", " ", m.split("/", 1)[-1]))
            ok = any(t in h.replace(" ", "") for t in toks) if k not in ("scholar", "orcid") else bool(toks and toks[-1] in title)
            if ok:
                out[k] = "https://" + m.split("://")[-1]
                break
    return out


def lines(text, rx, n=12, name=""):
    """Sentences with an education / career cue that are about this person (their name or a pronoun)."""
    toks = [w for w in norm(name).split() if len(w) >= 2]
    me = re.compile(r"^(I|I'm|My|He|She|They|His|Her|Their)\b|\b(" + "|".join(map(re.escape, toks)) + r")\b", re.I) if toks else None
    seen, out = set(), []
    for s in re.split(r"(?<=[.;•·|])\s+|\n", text):
        s = s.strip()
        if 20 < len(s) < 300 and rx.search(s) and s not in seen and (not me or me.search(norm(s) if False else s)):
            seen.add(s); out.append(s)
        if len(out) >= n:
            break
    return out


def l2(r, s2a):
    links, sources, why = {}, [], {}
    last = norm(r["name"]).split()[-1] if norm(r["name"]) else ""
    hp = (s2a or {}).get("homepage")
    if hp:
        why["homepage"] = "Semantic Scholar author profile"
    login, _, gh_why = find_github(r["name"], "", r["institution"], r["papers"][0]["title"])
    if login:
        u = gh(f"users/{login}") or {}
        links["github"] = f"https://github.com/{login}"; why["github"] = gh_why
        sources.append({"label": "GitHub profile", "url": links["github"],
                        "text": f"{u.get('name') or ''} · {u.get('company') or ''} · {u.get('location') or ''}\nBio: {u.get('bio') or ''}"})
        if not hp and (u.get("blog") or "").strip():
            hp = u["blog"].strip(); why["homepage"] = "blog link on verified GitHub"
    if hp:
        hp = hp if hp.startswith("http") else "https://" + hp
        raw = fetch(hp)
        t = strip_html(raw)
        if len(t) > 200 and last and last in norm(t):
            links["homepage"] = hp
            sources.append({"label": "Personal homepage", "url": hp, "text": t[:8000]})
            for k, v in socials(raw, r["name"]).items():
                links.setdefault(k, v)
            host = urllib.parse.urlparse(hp).netloc
            subs = [urllib.parse.urljoin(hp, h) for h, lab in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>', raw, re.S | re.I)
                    if SUB.search(h) or SUB.search(strip_html(lab))]
            pdfs = [u for u in subs if re.search(r"\.pdf($|\?)", u, re.I) and re.search(r"cv|resume|vita", u, re.I)]
            for u in [u for u in dict.fromkeys(subs) if urllib.parse.urlparse(u).netloc == host and not u.lower().endswith(".pdf")][:3]:
                st = strip_html(fetch(u))
                if len(st) > 200:
                    sources.append({"label": "Homepage page", "url": u, "text": st[:6000]})
            if pdfs:
                try:
                    from enrich_pool import pdf_text
                    ct = pdf_text(pdfs[0])
                    if len(ct) > 300 and last in norm(ct):
                        links["cv"] = pdfs[0]
                        sources.append({"label": "CV", "url": pdfs[0], "text": ct[:12000]})
                except Exception:
                    pass
        else:
            why.pop("homepage", None)
    own = " \n".join(s["text"] for s in sources)
    bg = {"education": lines(own, EDU, name=r["name"]), "career": lines(own, CAREER, name=r["name"])}
    return links, sources, why, bg


def tier(p):
    if p["background"]["education"] and ("cv" in p["links"] or "linkedin" in p["links"] or "homepage" in p["links"]):
        return "A"   # school + career readable from the person's own documents
    if "homepage" in p["links"]:
        return "B"   # own page, background partly readable
    if p.get("s2"):
        return "C"   # academic record only
    return "D"       # schedule only


def handle(r):
    h = re.sub(r"[^a-z0-9]", "", norm(r["name"]))[:24] or "a"
    return f"{h}-{r['id']}"


def build(r):
    s2a = l1(r)
    links, sources, why, bg = l2(r, s2a)
    p = {"handle": handle(r), "name": r["name"], "affiliation": r["institution"], "city": "Atlanta",
         "papers": r["papers"], "s2": s2a, "links": links, "verification": why, "background": bg,
         "sources": sources, "built": time.strftime("%Y-%m-%d %H:%M")}
    for k, v in (s2a or {}).get("externalIds", {}).items():
        if k == "ORCID":
            p["links"].setdefault("orcid", "https://orcid.org/" + v)
    p["tier"] = tier(p)
    return p


def run(sample=0, limit=0, ids=None):
    A = json.load(open(os.path.join(D, "authors.json")))
    done = {f.rsplit("-", 1)[-1][:-5] for f in os.listdir(PEOPLE)}
    if sample:
        rnd = random.Random(11)
        first = [r for r in A if any(x["pos"] == 1 for x in r["papers"])]
        lastp = [r for r in A if any(x["pos"] == x["of"] and x["of"] > 1 for x in r["papers"]) and r not in first]
        mid = [r for r in A if r not in first and r not in lastp]
        todo = rnd.sample(first, sample // 3) + rnd.sample(mid, sample // 3) + rnd.sample(lastp, sample - 2 * (sample // 3))
    elif ids:
        want = set(ids)
        todo = [r for r in A if r["id"] in want]
    else:
        todo = sorted(A, key=lambda r: (-len(r["papers"]), r["id"]))
    todo = [r for r in todo if r["id"] not in done]
    if limit:
        todo = todo[:limit]
    resolve_papers(list({pp["pid"]: pp for r in todo for pp in r["papers"]}.values()))
    print(f"{len(todo)} to build ({len(done)} already)", flush=True)
    for i, r in enumerate(todo, 1):
        time.sleep(2.0)  # GitHub user search allows 30/min
        try:
            p = build(r)
        except Exception as e:
            print(f"[{i}] {r['name']}: err {e!r}"[:200], flush=True)
            continue
        json.dump(p, open(os.path.join(PEOPLE, p["handle"] + ".json"), "w"), ensure_ascii=False, indent=1)
        print(f"[{i}/{len(todo)}] {p['tier']} {r['name'][:26]:26} {r['institution'][:28]:28} "
              f"s2:{'y' if p['s2'] else '-'} h{(p['s2'] or {}).get('hIndex', '-')} "
              f"{','.join(k for k in p['links'])} edu:{len(p['background']['education'])}", flush=True)


def stats():
    P = [json.load(open(os.path.join(PEOPLE, f))) for f in sorted(os.listdir(PEOPLE))]
    n = len(P) or 1
    has = lambda f: sum(1 for p in P if f(p))
    S = {"people": len(P),
         "tiers": {t: has(lambda p, t=t: p["tier"] == t) for t in "ABCD"},
         "s2_matched": has(lambda p: p["s2"]),
         "s2_affiliation": has(lambda p: (p["s2"] or {}).get("affiliations")),
         "homepage": has(lambda p: "homepage" in p["links"]),
         "github": has(lambda p: "github" in p["links"]),
         "cv_pdf": has(lambda p: "cv" in p["links"]),
         "linkedin": has(lambda p: "linkedin" in p["links"]),
         "x": has(lambda p: "x" in p["links"]),
         "scholar": has(lambda p: "scholar" in p["links"]),
         "education_lines": has(lambda p: p["background"]["education"]),
         "career_lines": has(lambda p: p["background"]["career"]),
         "own_text_chars_median": sorted(sum(len(s["text"]) for s in p["sources"]) for p in P)[len(P) // 2] if P else 0}
    S["pct"] = {k: round(100 * v / n) for k, v in S.items() if isinstance(v, int) and k != "people" and k != "own_text_chars_median"}
    json.dump(S, open(os.path.join(D, "stats.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(S, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda k: int(a[a.index(k) + 1]) if k in a else 0
    if not a or a[0] == "l0":
        l0()
    elif a[0] == "run":
        ids = json.load(open(a[a.index("--ids") + 1])) if "--ids" in a else None
        run(sample=opt("--sample"), limit=opt("--limit"), ids=ids)
    elif a[0] == "papers":   # resolve every Atlanta paper (arXiv → S2 batch) without building people
        resolve_papers(list({pp["pid"]: pp for r in json.load(open(os.path.join(D, "authors.json"))) for pp in r["papers"]}.values()))
    elif a[0] == "stats":
        stats()
