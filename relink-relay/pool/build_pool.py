#!/usr/bin/env python3
"""Build a 50-person NeurIPS 2026 agent pool (internal test).

Sources per first author:
  neurips.cc schedule JSON  → paper title, city, poster session
  arXiv API                 → abstract, links in abstract/comments
  GitHub (gh CLI)           → profile bio, top repos, profile README, paper repo README
  homepage (GitHub blog)    → page text
  X bio via fxtwitter       → one-line bio
Output: pool/agents/<handle>.json  (Agent schema used by relink-relay)
"""
import json, os, random, re, subprocess, sys, time, unicodedata, urllib.parse, urllib.request, html

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "agents")
os.makedirs(OUT, exist_ok=True)
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "np26.json")
TARGET = {"Sydney": 22, "Atlanta": 16, "Paris": 12}
MIN_PERSONAL = 4000  # chars of personal context beyond the paper
UA = {"User-Agent": "Mozilla/5.0 relink-internal-test"}


def get(url, timeout=25, tries=4):
    # arXiv / fxtwitter rate-limit (429) and occasionally stall: back off and retry instead of failing the person.
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or k == tries - 1:
                raise
        except (TimeoutError, OSError):
            if k == tries - 1:
                raise
        time.sleep(4 * (k + 1))


def gh(path):
    try:
        out = subprocess.run(["gh", "api", path], capture_output=True, text=True, timeout=30)
        return json.loads(out.stdout) if out.returncode == 0 else None
    except Exception:
        return None


def strip_html(s):
    s = re.sub(r"<(script|style|nav|footer)[^>]*>.*?</\1>", " ", s, flags=re.S | re.I)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    return re.sub(r"\s+", " ", s).strip()


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z ]", "", s).strip()


def handle_of(name, taken):
    parts = norm(name).split()
    h = (parts[0] + (parts[-1] if len(parts) > 1 else ""))[:20] or "agent"
    base, i = h, 2
    while h in taken:
        h, i = f"{base}{i}", i + 1
    taken.add(h)
    return h


def arxiv(title):
    words = re.sub(r"[^\w\s]", " ", title).split()
    phrase = "ti:\"" + " ".join(words[:10]) + "\""
    keywords = " AND ".join(f"ti:{w}" for w in words if len(w) > 3)[:300]
    for q in (phrase, keywords):
        hit = arxiv_query(q, title)
        if hit:
            return hit
    return None


def arxiv_query(q, title):
    s = get(f"https://export.arxiv.org/api/query?search_query={urllib.parse.quote(q)}&max_results=5")
    time.sleep(3.1)  # arXiv asks for ≤1 request / 3s
    for e in re.findall(r"<entry>(.*?)</entry>", s, re.S):
        t = re.sub(r"\s+", " ", re.search(r"<title>(.*?)</title>", e, re.S).group(1)).strip()
        if norm(t)[:40] != norm(title)[:40]:
            continue
        summ = re.sub(r"\s+", " ", re.search(r"<summary>(.*?)</summary>", e, re.S).group(1)).strip()
        com = re.search(r"<arxiv:comment[^>]*>(.*?)</arxiv:comment>", e, re.S)
        aid = re.search(r"<id>(.*?)</id>", e).group(1).replace("http://", "https://")
        authors = [re.sub(r"\s+", " ", a).strip() for a in re.findall(r"<name>(.*?)</name>", e, re.S)]
        return {"title": t, "abstract": summ, "comment": com.group(1) if com else "", "url": aid, "authors": authors}
    return None


STOP = {"university", "institute", "technology", "science", "sciences", "national", "college", "school",
        "research", "laboratory", "department", "center", "centre", "academy", "the", "and", "of", "for", "inc"}


def inst_tokens(inst):
    return {w for w in norm(inst).split() if len(w) >= 4 and w not in STOP}


def title_tokens(title):
    return {w for w in norm(title).split() if len(w) >= 5}


def evidence(login, u, inst, title):
    """Why we believe this GitHub account is the NeurIPS author, or None."""
    hay = norm(" ".join(str(u.get(k) or "") for k in ("company", "bio", "blog", "location")))
    it = inst_tokens(inst)
    if it and it & set(hay.split()):
        return "github profile names the same institution"
    # Profile names a *different* institution → a namesake; repo overlap can't override that.
    if (u.get("company") or "").strip() and not (it & set(norm(u.get("company")).split())):
        return None
    repos = gh(f"users/{login}/repos?sort=updated&per_page=50") or []
    tt = title_tokens(title)
    for r in repos if isinstance(repos, list) else []:
        words = set(norm((r.get("name") or "").replace("-", " ").replace("_", " ") + " " + (r.get("description") or "")).split())
        if len(tt & words) >= 3:
            return f"repo {r['name']} matches the paper title"
    return None


def find_github(name, text, inst="", title=""):
    """Prefer a GitHub user who owns/contributes to a repo linked from the paper."""
    target = norm(name)
    for owner, repo in re.findall(r"github\.com/([\w.-]+)/([\w.-]+)", text):
        repo = repo.rstrip(".")
        u = gh(f"users/{owner}")
        if u and u.get("type") == "User" and norm(u.get("name") or "") == target:
            return owner, f"{owner}/{repo}", "owns the code repo linked from the paper"
        contribs = gh(f"repos/{owner}/{repo}/contributors?per_page=8") or []
        for c in contribs if isinstance(contribs, list) else []:
            cu = gh(f"users/{c['login']}")
            if cu and norm(cu.get("name") or "") == target:
                return c["login"], f"{owner}/{repo}", "contributor to the code repo linked from the paper"
    res = gh("search/users?q=" + urllib.parse.quote(f'"{name}" in:name type:user') + "&per_page=5")
    hits = [i for i in (res or {}).get("items", [])]
    for i in hits:
        u = gh(f"users/{i['login']}")
        if u and norm(u.get("name") or "") == target:
            ev = evidence(i["login"], u, inst, title)
            if ev:
                return i["login"], None, "same name + " + ev
    return None, None, None


def readme(full):
    r = gh(f"repos/{full}/readme")
    if not r or "content" not in r:
        return ""
    import base64
    try:
        t = base64.b64decode(r["content"]).decode("utf-8", "replace")
    except Exception:
        return ""
    t = re.sub(r"<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", t)
    return re.sub(r"\n{3,}", "\n\n", t).strip()


def x_bio(user):
    try:
        j = json.loads(get(f"https://api.fxtwitter.com/{user}", 15))
        u = j.get("user") or {}
        return u.get("description") or ""
    except Exception:
        return ""


def build(paper):
    a0 = paper["authors"][0]
    name, inst = html.unescape(a0["fullname"]), html.unescape(a0.get("institution") or "")
    city = paper["session"].split(" ")[0] if paper.get("session") else "Oral"
    # Cheap gate first (no arXiv rate limit): a verified GitHub with a homepage,
    # otherwise there won't be enough personal context anyway.
    pre, _, _ = find_github(name, paper.get("url") or "", inst, html.unescape(paper["name"]))
    if not pre:
        return None, "no-verified-github"
    if not ((gh(f"users/{pre}") or {}).get("blog") or "").strip():
        return None, "no-homepage"
    ax = arxiv(html.unescape(paper["name"]))
    if not ax:
        return None, "no-arxiv"
    last = norm(name).split()[-1] if norm(name) else ""
    if not any(norm(a) == norm(name) or (last and norm(a).split()[-1:] == [last]) for a in ax["authors"][:2]):
        return None, "arxiv-author-mismatch"
    login, repo, gh_why = find_github(name, ax["abstract"] + " " + ax["comment"] + " " + (paper.get("url") or ""), inst, ax["title"])
    verification = {"paper": "NeurIPS 2026 official schedule (neurips.cc), first author",
                    "arxiv": "title match + first author in arXiv author list"}
    sources, links = [], {"neurips": "https://neurips.cc" + paper["virtualsite_url"], "arxiv": ax["url"]}
    sources.append({"label": "NeurIPS 2026 paper (title + abstract)", "url": ax["url"],
                    "text": f"{ax['title']}\n\n{ax['abstract']}\n\nPresented at NeurIPS 2026, {paper.get('session') or 'oral'}."})
    homepage = None
    if login:
        u = gh(f"users/{login}") or {}
        links["github"] = f"https://github.com/{login}"
        verification["github"] = gh_why
        repos = gh(f"users/{login}/repos?sort=updated&per_page=30") or []
        repos = sorted([r for r in repos if not r.get("fork")], key=lambda r: -r.get("stargazers_count", 0))[:8]
        rl = "\n".join(f"- {r['name']} (★{r['stargazers_count']}): {r.get('description') or ''}" for r in repos)
        sources.append({"label": "GitHub profile", "url": links["github"],
                        "text": f"{u.get('name') or name} · {u.get('company') or ''} · {u.get('location') or ''}\nBio: {u.get('bio') or ''}\nTop repositories:\n{rl}"})
        pr = readme(f"{login}/{login}")
        if pr:
            sources.append({"label": "GitHub profile README", "url": f"https://github.com/{login}/{login}", "text": pr[:3500]})
        if repo:
            rr = readme(repo)
            if rr:
                sources.append({"label": f"Paper code README ({repo})", "url": f"https://github.com/{repo}", "text": rr[:3500]})
        blog = (u.get("blog") or "").strip()
        if blog:
            homepage = blog if blog.startswith("http") else "https://" + blog
        if u.get("twitter_username"):
            links["x"] = f"https://x.com/{u['twitter_username']}"
            bio = x_bio(u["twitter_username"])
            if bio:
                sources.append({"label": "X bio", "url": links["x"], "text": bio})
    if homepage and "github.com" not in homepage:
        try:
            t = strip_html(get(homepage))
            if len(t) > 200 and last and last in norm(t):
                links["homepage"] = homepage
                sources.append({"label": "Personal homepage", "url": homepage, "text": t[:6000]})
                verification["homepage"] = "linked from verified GitHub + page contains the author's name"
        except Exception:
            pass
    if login:
        socials = gh(f"users/{login}/social_accounts") or []
        for sa in socials:
            if isinstance(sa, dict) and sa.get("url"):
                links.setdefault(sa.get("provider") or "social", sa["url"])
    social = [k for k in links if k not in ("neurips", "arxiv", "github", "homepage")]
    if not social and topic_score(ax["title"]) < 6:
        return None, "no-social (and not core theme)"
    personal = sum(len(s["text"]) for s in sources[1:])  # everything except the multi-author paper
    if "homepage" not in links or personal < MIN_PERSONAL:
        return None, f"thin-personal ({personal} chars{'' if 'homepage' in links else ', no homepage'})"
    for i, s in enumerate(sources, 1):
        s["id"] = f"S{i}"
    return {
        "name": name, "affiliation": inst, "city": city,
        "session": f"{paper.get('session') or 'Oral'} · {paper.get('starttime', '')[:16]}",
        "focus": ax["title"], "links": links, "sources": sources, "verification": verification,
    }, "ok"


# Focus themes, best first: the people Relink most wants in the pool.
THEMES = [
    (3, r"self[- ]?improv|recursive(ly)? self|\brsi\b|self[- ]?evolv|self[- ]?refin|meta[- ]?learn\w* agent"),
    (3, r"multi[- ]?agent|agent[- ]?to[- ]?agent|\ba2a\b|social|society|collective|communicat\w*|negotiat|cooperat|collaborat"),
    (3, r"memory|context (engineering|management|window)|long[- ]?context|retriev\w* .*agent|personaliz"),
    (2, r"agentic|architecture|planning|tool[- ]?(use|call)|orchestrat|workflow|harness|scaffold"),
    (1, r"\bagents?\b|\bllm\b|language model"),
]


def topic_score(title):
    return sum(w for w, rx in THEMES if re.search(rx, title, re.I))


def main():
    data = json.load(open(SRC))["results"]
    papers = [r for r in data if r.get("session") and topic_score(html.unescape(r["name"])) >= 3
              and re.search(r"agent", r["name"], re.I)]
    random.Random(7).shuffle(papers)
    papers.sort(key=lambda r: -topic_score(html.unescape(r["name"])))  # stable: shuffled within a tier
    print(f"{len(papers)} candidate papers on focus themes", flush=True)
    have = {c: 0 for c in TARGET}
    taken, seen_names, n = set(), set(), 0
    for f in os.listdir(OUT):  # resume: keep agents already built
        a = json.load(open(os.path.join(OUT, f)))
        taken.add(a["handle"]); seen_names.add(norm(a["name"]))
        if a.get("city") in have: have[a["city"]] += 1
    for p in papers:
        city = p["session"].split(" ")[0]
        if city not in TARGET or have[city] >= TARGET[city]:
            continue
        nm = norm(p["authors"][0]["fullname"])
        if nm in seen_names:
            continue
        seen_names.add(nm)
        try:
            agent, why = build(p)
        except Exception as e:
            agent, why = None, f"err {e}"
        n += 1
        print(f"[{sum(have.values())}/50] {city:7} {p['authors'][0]['fullname'][:28]:28} {why}"
              + (f" · {len(agent['sources'])} src · gh: {agent['verification'].get('github', '-')}" if agent else ""), flush=True)
        if agent:
            agent["handle"] = handle_of(agent["name"], taken)
            json.dump(agent, open(os.path.join(OUT, agent["handle"] + ".json"), "w"), ensure_ascii=False, indent=1)
            have[city] += 1
        if sum(have.values()) >= sum(TARGET.values()):
            break
    print("done", have, "tried", n)


if __name__ == "__main__":
    main()
