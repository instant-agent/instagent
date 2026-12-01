#!/usr/bin/env python3
"""Personal context for the listed CV people, the way the 108 demo scholars were built (build_pool → enrich_pool →
social_pool), starting from the links each person wrote in their own CV (so it is the same person, no name search):
  • personal homepage + its sub-pages (about / research / publications / projects / blog / cv), PDFs, RSS posts
  • GitHub profile (bio, README) + READMEs of their top own repos
  • their other arXiv papers sharing a co-author with their NeurIPS paper (paper authors only)
  • Bluesky / Substack / Medium found on the homepage or GitHub (public, no login)
X / LinkedIn / Scholar need a signed-in browser: handles are only recorded (socials) for a later, slow, read-only pass.
E-mail addresses and phone numbers are cut from every text. Output prebuilt/enrich/<handle>.json; cv_prebuild.py appends
these sources to the bot. Usage: python3 cv_enrich.py [workers] [handle ...]   (default: prebuilt/pick500.json)"""
import concurrent.futures as cf, json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pool import get, gh, readme, strip_html, norm, find_github  # noqa: E402
from enrich_pool import page_links, pdf_text, arxiv_by_author, feed_posts, MAX_PAGES, MAX_REPOS  # noqa: E402
from social_pool import PAT, bluesky, rss  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "prebuilt", "enrich")
os.makedirs(OUT, exist_ok=True)
MAIL = re.compile(r"[\w.+-]+\s*(?:@|\(at\)|\[at\]| at )\s*[\w-]+(?:\s*(?:\.|\(dot\)|\[dot\]| dot )\s*[\w-]+)+", re.I)
PHONE = re.compile(r"\+?\d[\d ()-]{8,}\d")


def clean(t):
    return PHONE.sub(" ", MAIL.sub(" ", t))


def url_of(v, kind):
    v = (v or "").strip()
    if not v:
        return ""
    if kind == "github":
        return "https://github.com/" + v.rstrip("/").split("github.com/")[-1].split("/")[0]
    return v if v.startswith("http") else "https://" + v


def enrich(h):
    agent = json.load(open(os.path.join(HERE, "prebuilt", "agents", h + ".json")))
    rec = json.load(open(os.path.join(HERE, "prebuilt", "cv", h + ".json")))["record"]
    L = dict(rec.get("links")) if isinstance(rec.get("links"), dict) else {}
    ff = os.path.join(HERE, "prebuilt", "found", h + ".json")
    if os.path.exists(ff):   # cv_find_sites.py: own site / GitHub found and verified for a CV that gave none
        fd = json.load(open(ff))
        L.update({k: fd[k] for k in ("homepage", "github") if fd.get(k) and not L.get(k)})
    name, last = agent["name"], (norm(agent["name"]).split() or [""])[-1]
    have = {s["url"].rstrip("/").split("://")[-1] for s in agent["sources"]}
    new, socials, hay = [], {}, ""

    def add(label, url, text, need_name=True):
        text = clean(text).strip()
        key = url.rstrip("/").split("://")[-1]
        if key in have or len(text) < 300 or (need_name and last and last not in norm(text)):
            return
        new.append({"label": label, "url": url, "text": text[:12000]})
        have.add(key)

    hp = url_of(L.get("homepage"), "homepage")
    if hp and "github.com" not in hp and "linkedin" not in hp:
        try:
            root = get(hp)
            hay += root
            add("Personal homepage", hp, strip_html(root))
            for u in page_links(hp, root)[:MAX_PAGES]:
                try:
                    if u.lower().endswith(".pdf"):
                        add("CV (PDF from homepage)" if re.search(r"cv|resume|vita", u, re.I) else "PDF from homepage", u, pdf_text(u))
                    else:
                        add("Homepage: " + (urllib.parse.urlparse(u).path.strip("/") or "page"), u, strip_html(get(u)))
                except Exception:
                    pass
            for p in feed_posts(hp, root):
                add(p["label"], p["url"], p["text"], need_name=False)
        except Exception:
            pass

    login = url_of(L.get("github"), "github").rsplit("/", 1)[-1] if L.get("github") else ""
    if not login:   # as build_pool: a GitHub user with the same name AND the same institution or a repo matching their work
        cvtxt = " ".join(s["text"] for s in agent["sources"] if s["label"].startswith("CV"))
        try:
            login, _, why = find_github(name, cvtxt, agent.get("affiliation") or "", agent.get("focus") or "")
            if login:
                socials["github_by_name"] = why
        except Exception:
            login = None
    if login:
        u = gh(f"users/{login}") or {}
        if u.get("login"):
            bio = "\n".join(x for x in [u.get("name"), u.get("bio"), u.get("company"), u.get("location"), u.get("blog")] if x)
            prof = readme(f"{login}/{login}")
            # short bios are kept too (the demo's GitHub profile sources are often one line + repos)
            gtxt = (bio + ("\n\n" + prof if prof else "")).strip()
            if gtxt:
                new.append({"label": "GitHub profile", "url": f"https://github.com/{login}", "text": clean(gtxt)[:12000]})
                have.add(f"github.com/{login}")
            hay += f" {u.get('bio') or ''} {u.get('blog') or ''}"
            if u.get("twitter_username"):
                hay += f" x.com/{u['twitter_username']}"
            hay += " " + " ".join(s.get("url", "") for s in (gh(f"users/{login}/social_accounts") or []) if isinstance(s, dict))
            repos = gh(f"users/{login}/repos?sort=updated&per_page=50") or []
            repos = sorted([r for r in repos if not r.get("fork") and r["name"].lower() != login.lower()],
                           key=lambda r: -r.get("stargazers_count", 0))[:MAX_REPOS]
            for r in repos:
                add(f"Repo README: {r['name']}", r["html_url"], readme(r["full_name"]), need_name=False)

    for u in (L.get("other") or []):   # their own papers linked in the CV: arXiv abstract
        m = re.search(r"arxiv\.org/(?:abs|pdf)/(\d{4}\.\d{4,5})", u)
        if m:
            try:
                e = get("https://export.arxiv.org/api/query?id_list=" + m.group(1))
                t = re.sub(r"\s+", " ", re.search(r"<entry>.*?<title>(.*?)</title>", e, re.S).group(1)).strip()
                summ = re.sub(r"\s+", " ", re.search(r"<summary>(.*?)</summary>", e, re.S).group(1)).strip()
                au = [re.sub(r"\s+", " ", a).strip() for a in re.findall(r"<name>(.*?)</name>", e, re.S)]
                add(f"Paper: {t[:80]}", f"https://arxiv.org/abs/{m.group(1)}", f"{t}\nAuthors: {', '.join(au[:8])}\n\n{summ}")
            except Exception:
                pass
    paper = next((s for s in agent["sources"] if s["label"].startswith("NeurIPS 2026 paper")), None)
    if paper and agent.get("coauthors"):
        try:
            for p in arxiv_by_author(name, agent["coauthors"], paper["url"]):
                add(p["label"], p["url"], p["text"], need_name=False)
        except Exception:
            pass

    hay += " " + " ".join(str(L.get(k) or "") for k in ("x", "linkedin", "scholar")) + " " + " ".join(L.get("other") or [])
    for k, p in PAT.items():
        m = re.findall(p, hay, re.I)
        if m:
            socials[k] = m[0]
    for k in ("linkedin", "scholar", "openreview"):
        if L.get(k):
            socials[k] = L[k]
    if socials.get("bluesky"):
        try:
            desc, posts, replies = bluesky(socials["bluesky"])
            u = f"https://bsky.app/profile/{socials['bluesky']}"
            if posts:
                add("Bluesky posts", u, (desc + "\n\n" + "\n".join(posts)).strip(), need_name=False)
            if replies:
                add("Bluesky replies with context", u + "#replies", "\n".join(replies), need_name=False)
        except Exception:
            pass
    for k, feed in (("substack", "https://{}.substack.com/feed"), ("medium", "https://medium.com/@{}/feed")):
        if socials.get(k):
            try:
                for p in rss(feed.format(socials[k])):
                    add(f"{k.capitalize()}: {p['title'][:80]}", p["url"], p["text"], need_name=False)
            except Exception:
                pass

    json.dump({"handle": h, "sources": new, "socials": socials, "links": {k: v for k, v in L.items() if v}},
              open(os.path.join(OUT, h + ".json"), "w"), ensure_ascii=False, indent=1)
    return h, len(new), sum(len(s["text"]) for s in new), sorted(socials)


def main():
    args = sys.argv[1:]
    w = int(args.pop(0)) if args and args[0].isdigit() else 6
    todo = args or json.load(open(os.path.join(HERE, "prebuilt", "pick500.json")))
    # new, or a site found (prebuilt/found) after the last enrich
    stale = lambda h: not os.path.exists(os.path.join(OUT, h + ".json")) or (
        os.path.exists(os.path.join(HERE, "prebuilt", "found", h + ".json")) and
        os.path.getmtime(os.path.join(HERE, "prebuilt", "found", h + ".json")) > os.path.getmtime(os.path.join(OUT, h + ".json")))
    todo = [h for h in todo if args or stale(h)]
    with cf.ThreadPoolExecutor(w) as ex:
        for f in cf.as_completed([ex.submit(enrich, h) for h in todo]):
            try:
                print(*f.result(), flush=True)
            except Exception as e:
                print("ERR", repr(e)[:200], flush=True)


if __name__ == "__main__":
    main()
