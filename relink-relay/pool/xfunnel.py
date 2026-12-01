#!/usr/bin/env python3
"""Reverse funnel: start from people who announced a NeurIPS 2026 paper on X
(socially active by construction), then verify against the official schedule.

Input  x_candidates.json: [{"x": "handle", "name": "display name", "text": "announcement tweet"}]
Gate   • display name matches an author (any position) of a paper in neurips.cc's 2026 schedule
       • if that name has several papers, the tweet must share title words with the chosen one
       • a homepage (from X profile or a verified GitHub) that contains the person's last name
       • ≥ MIN_PERSONAL chars of personal context beyond the paper
Usage: python3 xfunnel.py x_candidates.json
"""
import time, html, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv = sys.argv[:1] + [os.path.join(HERE, "np26.json")] + sys.argv[1:]  # build_pool reads argv[1] as SRC
from build_pool import (OUT, MIN_PERSONAL, arxiv, find_github, get, gh, handle_of,  # noqa: E402
                        norm, readme, strip_html, title_tokens, topic_score)

DROPPED = os.path.join(HERE, "agents_dropped")


def clean_name(n):
    n = re.sub(r"[\(\[\|·@].*$", "", n)                 # "Jane Doe (at NeurIPS)" / "Jane | PhD"
    n = re.sub(r"[^\w\s\-'.]", " ", n, flags=re.U)      # emoji
    return re.sub(r"\s+", " ", n).strip()


def x_profile(user):
    try:
        u = (json.loads(get(f"https://api.fxtwitter.com/{user}", 15)).get("user") or {})
    except Exception:
        return {}
    site = (u.get("website") or {}).get("url") or ""
    return {"name": u.get("name") or "", "bio": u.get("description") or "", "website": site,
            "followers": u.get("followers") or 0, "tweets": u.get("tweets") or 0}


def bsky_profile(handle):
    try:
        u = json.loads(get(f"https://api.bsky.app/xrpc/app.bsky.actor.getProfile?actor={handle}", 15))
    except Exception:
        return {}
    bio = u.get("description") or ""
    site = next((w for w in re.findall(r"(https?://[^\s]+|[\w-]+\.github\.io[^\s]*|[\w.-]+\.(?:com|org|net|io|ai|me|dev)/?[^\s]*)", bio)
                 if not re.search(r"bsky|twitter|x\.com|linkedin|scholar\.google", w)), "")
    return {"name": u.get("displayName") or "", "bio": bio, "website": site,
            "followers": u.get("followersCount") or 0, "tweets": u.get("postsCount") or 0}


def main():
    cands = json.load(open(sys.argv[2]))
    papers = [p for p in json.load(open(sys.argv[1]))["results"] if p.get("session") or p.get("eventtype")]
    by_author = {}
    for p in papers:
        try:
            # literals only, never code (11-23, audit 3.3)
            authors = p["authors"] if isinstance(p["authors"], list) else __import__("ast").literal_eval(p["authors"])
        except Exception:
            continue
        for k, a in enumerate(authors):
            by_author.setdefault(norm(html.unescape(a["fullname"])), []).append((p, k, authors))
    taken = {f[:-5] for f in os.listdir(OUT)}
    have_names = {norm(json.load(open(os.path.join(OUT, f)))["name"]) for f in os.listdir(OUT)}
    dropped = {norm(json.load(open(os.path.join(DROPPED, f)))["name"]) for f in os.listdir(DROPPED)} if os.path.isdir(DROPPED) else set()

    for c in cands:
        for attempt in range(3):  # fxtwitter rate-limits bursts (429 / read timeouts): back off and retry
            try:
                one(c, by_author, taken, have_names, dropped); break
            except Exception as e:
                if attempt == 2:
                    print(f"@{c['x']:18} ERR {str(e)[:80]}", flush=True)
                else:
                    time.sleep(30 * (attempt + 1))
        time.sleep(3)


def one(c, by_author, taken, have_names, dropped):
    if True:
        bsky = c.get("platform") == "bsky"
        prof = bsky_profile(c["x"]) if bsky else x_profile(c["x"])
        # schedule-forward candidates: the name comes from the official author list, the account from their homepage
        name = clean_name(c["name"] if c.get("sched") else (prof.get("name") or c.get("name") or ""))
        key = norm(name)
        tag = f"@{c['x']:18} {name[:26]:26}"
        if not key or key in have_names or key in dropped:
            print(tag, "skip (already seen)"); return
        hits = by_author.get(key, [])
        if not hits:
            print(tag, "no-author-match"); return
        tw = set(title_tokens(c.get("text", "")))
        scored = sorted(hits, key=lambda h: (-len(tw & set(title_tokens(html.unescape(h[0]["name"])))), -topic_score(h[0]["name"])))
        p, pos, authors = scored[0]
        overlap = len(tw & set(title_tokens(html.unescape(p["name"]))))
        multi = len(hits) > 1 and overlap < 2
        if multi:
            # Several papers under this exact name and the post names none: keep the earliest author position,
            # list every paper, and demand stronger identity proof below (homepage must name a title or institution).
            hits.sort(key=lambda h: h[1]); p, pos, authors = hits[0]
        title = html.unescape(p["name"])
        inst = html.unescape(authors[pos].get("institution") or "")
        verification = {"paper": f"NeurIPS 2026 official schedule (neurips.cc), author #{pos + 1} of {len(authors)}",
                        "social": (f"@{c['x']} — {c['evidence']}" if c.get("sched") else
                                   f"@{c['x']} announced this paper on {'Bluesky' if bsky else 'X'}" + (f" (title overlap {overlap})" if overlap else ""))}
        links = {"neurips": "https://neurips.cc" + p["virtualsite_url"]}
        links["bluesky" if bsky else "x"] = f"https://bsky.app/profile/{c['x']}" if bsky else f"https://x.com/{c['x']}"
        sources = []
        ax = arxiv(title)
        paper_text = f"{title}\n\nPresented at NeurIPS 2026, {p.get('session') or 'oral'}."
        others = [html.unescape(h[0]["name"]) for h in hits if h[0] is not p]
        if ax and any(norm(a).split()[-1:] == key.split()[-1:] for a in ax["authors"]):
            links["arxiv"] = ax["url"]; verification["arxiv"] = "title match + name in arXiv author list"
            paper_text = f"{ax['title']}\n\n{ax['abstract']}\n\nPresented at NeurIPS 2026, {p.get('session') or 'oral'}."
        if others:
            paper_text += "\n\nAlso at NeurIPS 2026 (same author name in the official schedule):\n" + "\n".join(f"- {t}" for t in others[:8])
        sources.append({"label": "NeurIPS 2026 paper (title + abstract)", "url": links.get("arxiv", links["neurips"]), "text": paper_text})
        bio = prof.get("bio", "")
        sources.append({"label": f"{'Bluesky' if bsky else 'X'} bio + NeurIPS announcement (own)", "url": links["bluesky" if bsky else "x"],
                        "text": f"Bio: {bio}\n\nAnnouncement: {c.get('text', '')}"})
        last = key.split()[-1]
        # Prefer the GitHub their own homepage links to; name+institution matching collides with namesakes
        # (two "Minki Kang"s at KAIST), so it is only the fallback.
        login, repo, why = None, None, None
        site = c.get("homepage") or prof.get("website") or ""
        if c.get("github") and (gh(f"users/{c['github']}") or {}).get("type") == "User":
            login, why = c["github"], "found with their homepage"
        if not login and site and not re.search(r"(x|twitter|linkedin)\.com", site):
            try:
                hp_html = get(site if site.startswith("http") else "https://" + site)
                for l in dict.fromkeys(re.findall(r'github\.com/([A-Za-z0-9-]+)(?:["/?#]|$)', hp_html)):
                    if (gh(f"users/{l}") or {}).get("type") == "User":
                        login, why = l, "linked from their own homepage"; break
            except Exception:
                pass
        if not login:
            login, repo, why = find_github(name, c.get("text", "") + " " + bio + " " + prof.get("website", ""), inst, title)
        homepage = site
        if login:
            u = gh(f"users/{login}") or {}
            links["github"] = f"https://github.com/{login}"; verification["github"] = why
            repos = sorted([r for r in (gh(f"users/{login}/repos?sort=updated&per_page=30") or []) if not r.get("fork")],
                           key=lambda r: -r.get("stargazers_count", 0))[:8]
            sources.append({"label": "GitHub profile", "url": links["github"],
                            "text": f"{u.get('name') or name} · {u.get('company') or ''}\nBio: {u.get('bio') or ''}\nTop repositories:\n" +
                                    "\n".join(f"- {r['name']} (★{r['stargazers_count']}): {r.get('description') or ''}" for r in repos)})
            if repo and (rr := readme(repo)):
                sources.append({"label": f"Paper code README ({repo})", "url": f"https://github.com/{repo}", "text": rr[:3500]})
            if not homepage and (u.get("blog") or "").strip():
                homepage = u["blog"].strip()
        if homepage and not homepage.startswith("http"):
            homepage = "https://" + homepage
        if homepage and not re.search(r"(x|twitter|github|linkedin)\.com", homepage):
            try:
                t = strip_html(get(homepage))
                if len(t) > 200 and last in norm(t):
                    links["homepage"] = homepage; verification["homepage"] = "linked from their own X/GitHub profile + contains their name"
                    sources.append({"label": "Personal homepage", "url": homepage, "text": t[:6000]})
            except Exception:
                pass
        personal = sum(len(s["text"]) for s in sources[1:])
        if multi and "homepage" in links:
            hp = norm(next((x["text"] for x in sources if x["label"] == "Personal homepage"), ""))
            titles = [html.unescape(h[0]["name"]) for h in hits]
            insts = [html.unescape(h[2][h[1]].get("institution") or "") for h in hits]
            named = any(len(set(title_tokens(t)) & set(hp.split())) >= 3 for t in titles) or \
                    any(it and len((set(norm(it).split()) - {"university", "of", "the", "institute", "and", "for"}) & set(hp.split())) >= 1 for it in insts)
            if not named:
                print(tag, f"multi-paper but homepage names none of the {len(hits)} papers/institutions — possible namesake"); return
            verification["paper"] += f"; {len(hits)} papers under this name, homepage confirms identity"
        # A short homepage is fine for someone who posts a lot: the X/Bluesky deep read fills them in
        # (and the final prune at 15k personal chars still applies).
        # --thin-ok: X deep read + LinkedIn now fill short-homepage people; the 15k prune after enrichment decides
        social = ((prof.get("tweets") or 0) >= 300 and personal >= 2000) or ("--thin-ok" in sys.argv and personal >= 1500)
        if "homepage" not in links or (personal < MIN_PERSONAL and not social):
            print(tag, f"thin-personal ({personal} chars{'' if 'homepage' in links else ', no homepage'})"); return
        for i, s in enumerate(sources, 1):
            s["id"] = f"S{i}"
        h = handle_of(name, taken)
        agent = {"handle": h, "name": name, "affiliation": inst, "city": (p.get("session") or "Oral").split(" ")[0],
                 "session": f"{p.get('session') or 'Oral'} · {p.get('starttime', '')[:16]}", "focus": title,
                 "links": links, "sources": sources, "verification": verification, "via": "x-funnel",
                 "x_stats": {"followers": prof.get("followers"), "tweets": prof.get("tweets")}}
        json.dump(agent, open(os.path.join(OUT, h + ".json"), "w"), ensure_ascii=False, indent=1)
        have_names.add(key)
        print(tag, f"ok → {h} · author #{pos + 1} · {len(sources)} src · {prof.get('tweets')} tweets · {title[:60]}", flush=True)


if __name__ == "__main__":
    main()
