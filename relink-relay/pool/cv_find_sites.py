#!/usr/bin/env python3
"""Find the own website / GitHub of listed CV people whose CV gave none (user 11-20: 他们自己会不会有自己的网站？那你也需要去做).
Candidates, in order:
  A. no search: GitHub profile `blog` field, <login>.github.io, sites written in their X / LinkedIn / Scholar pages
  B. Google results read in ego lite (prebuilt/google/<h>.json, written by cv_google.mjs)
A candidate is kept only if the page carries their full name AND their institution or a distinctive word from their CV /
paper; aggregators (LinkedIn, ResearchGate, people-search, news, ...) are never a homepage. A GitHub account linked from
the verified homepage is taken when its name matches.
Output prebuilt/found/<h>.json {homepage, github, why}; cv_enrich.py merges these over the CV's links.
Usage: python3 cv_find_sites.py todo      # write prebuilt/google_todo.json (people still without a site)
       python3 cv_find_sites.py verify    # check candidates A + B, write found/"""
import glob, json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pool import get, gh, strip_html, norm  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, "prebuilt", *a)
os.makedirs(P("found"), exist_ok=True)
BAD = re.compile(r"linkedin|researchgate|facebook|instagram|twitter\.com|//x\.com|youtube|scholar\.google|semanticscholar|dblp|orcid|"
                 r"arxiv|openreview|rocketreach|zoominfo|signalhire|contactout|crunchbase|wikipedia|medium\.com|github\.com|"
                 r"neurips\.cc|iclr\.cc|cvpr|aclanthology|ieeexplore|springer|sciencedirect|acm\.org|paperswithcode|huggingface|"
                 r"kaggle|glassdoor|indeed|apollo\.io|lusha|theorg|peoplebyname|idcrawl|clustrmaps|whitepages|spokeo|"
                 r"news|press|\.pdf$|google\.com|bing\.com|threads\.net|tiktok|reddit|quora|stackoverflow|x\.com/", re.I)
STOP = {"university", "institute", "of", "the", "and", "for", "technology", "college", "school", "department", "national", "research", "center", "centre", "lab", "inc",
        "artificial", "intelligence", "computer", "computing", "science", "sciences", "applied", "engineering", "design",
        "analysis", "statistical", "applications", "agents", "systems", "data", "mathematics", "learning", "machine",
        "state", "information", "electrical", "intern", "student", "graduate", "studies", "laboratory", "group"}


def info(h):
    a = json.load(open(P("agents", h + ".json")))
    rec = json.load(open(P("cv", h + ".json")))["record"]
    words = set()
    for t in [a.get("affiliation") or ""] + [str((e or {}).get("org") or "") for e in (rec.get("education") or []) + (rec.get("experience") or []) if isinstance(e, dict)]:
        words |= {w for w in norm(t).split() if len(w) >= 4 and w not in STOP}
    terms = set()
    for t in (rec.get("research_areas") or [])[:8] + [str((p or {}).get("title") if isinstance(p, dict) else p) for p in (rec.get("publications_selected") or [])[:6]]:
        terms |= {w for w in norm(str(t)).split() if len(w) >= 7}
    return a, rec, words, terms


def has_site(h):
    if os.path.exists(P("found", h + ".json")):
        return True
    e = json.load(open(P("enrich", h + ".json")))
    return any(s["label"] == "Personal homepage" or s["label"].startswith("Homepage") for s in e["sources"])


def verify(url, name, words, terms):
    try:
        raw = get(url, timeout=20, tries=2)
    except Exception:
        return None, None
    t = norm(strip_html(raw)[:6000])
    parts = norm(name).split()
    if len(parts) < 2 or not all(p in t for p in (parts[0], parts[-1])):
        return None, None
    tw = set(t.split())
    hit_w, hit_t = words & tw, terms & tw
    if hit_w or len(hit_t) >= 2:
        return ("names " + ", ".join(sorted(hit_w)[:2])) if hit_w else ("mentions " + ", ".join(sorted(hit_t)[:3])), raw
    return None, None


def candidates_a(h, a):
    out = []
    e = json.load(open(P("enrich", h + ".json")))
    for s in e["sources"]:
        if s["label"] == "GitHub profile":
            login = s["url"].rstrip("/").rsplit("/", 1)[-1]
            out.append(f"https://{login.lower()}.github.io/")
            out += ["https://" + m if not m.startswith("http") else m for m in re.findall(r"(?:https?://)?[\w.-]+\.[a-z]{2,6}(?:/[\w~./-]*)?", s["text"][:600])
                    if "." in m and not BAD.search(m)][:2]
    for bf in glob.glob(P("browser", h + ".*.json")):
        for p in json.load(open(bf)).get("pages", []):
            for m in re.findall(r"\b((?:[a-z0-9-]+\.)+(?:github\.io|com|me|io|net|org|ai|dev|site|page)(?:/[\w~.-]+)*)\b", p["text"][:1200]):
                if not BAD.search(m) and not m.startswith("github.io"):
                    out.append("https://" + m)
    return list(dict.fromkeys(out))


def gh_from(raw, name):
    parts = norm(name).split()
    for login in dict.fromkeys(re.findall(r"github\.com/([A-Za-z0-9-]{2,39})(?=[/\"'#?\s]|$)", raw)):
        if login.lower() in ("orgs", "features", "about", "sponsors", "topics", "collections"):
            continue
        u = gh(f"users/{login}") or {}
        if u.get("type") == "User" and (parts[-1] in norm(u.get("name") or "") or parts[-1] in login.lower()):
            return login
    return None


def main():
    pick = json.load(open(P("pick500.json")))
    if sys.argv[1] == "todo":
        todo = []
        for h in pick:
            if has_site(h) or os.path.exists(P("google", h + ".json")):
                continue
            a, rec, words, _ = info(h)
            aff = (a.get("affiliation") or "").split(",")[0][:60]
            todo.append({"h": h, "q": f'"{a["name"]}" {aff}'.strip()})
        json.dump(todo, open(P("google_todo.json"), "w"), ensure_ascii=False, indent=1)
        print("google todo", len(todo))
        return
    found = 0
    for h in pick:
        if has_site(h):
            continue
        a, rec, words, terms = info(h)
        cands = candidates_a(h, a)
        gf = P("google", h + ".json")
        if os.path.exists(gf):
            cands += [u for u in json.load(open(gf)).get("urls", []) if not BAD.search(u)]
        for u in list(dict.fromkeys(cands))[:10]:
            why, raw = verify(u, a["name"], words, terms)
            if why:
                g = gh_from(raw, a["name"])
                json.dump({"homepage": u, "github": g, "why": f"page carries their name and {why}"}, open(P("found", h + ".json"), "w"), indent=1)
                print(h, u, g or "", why, flush=True)
                found += 1
                break
    print("found", found)


if __name__ == "__main__":
    main()
