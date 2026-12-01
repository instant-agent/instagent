#!/usr/bin/env python3
"""Second pass: make each verified agent as complete as i.and.bot.

The NeurIPS paper is one multi-author work — not the person. For every agent
already in pool/agents/ this adds, each as its own project source:
  • homepage sub-pages (about / research / publications / projects / blog / cv)
  • CV PDF linked from the homepage (pdftotext)
  • full READMEs of their top own repos (not only the paper repo)
  • their other arXiv papers — only ones sharing a co-author with the NeurIPS
    paper, so namesakes don't leak in
  • recent blog posts via RSS/Atom when the homepage advertises a feed
Usage: python3 enrich_pool.py [handle ...]
"""
import json, os, re, subprocess, sys, tempfile, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pool import get, gh, readme, strip_html, norm, OUT  # noqa: E402

SUB = re.compile(r"about|bio|research|publication|paper|project|blog|post|cv|resume|vita|news|talk|teaching", re.I)
MAX_PAGES, MAX_REPOS, MAX_PAPERS, MAX_POSTS = 6, 4, 8, 5


def page_links(base, html_text):
    host = urllib.parse.urlparse(base).netloc
    out = []
    for href, label in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>', html_text, re.S | re.I):
        u = urllib.parse.urljoin(base, href)
        if urllib.parse.urlparse(u).netloc != host:
            continue
        if SUB.search(href) or SUB.search(strip_html(label)):
            out.append(u)
    return list(dict.fromkeys(out))


def pdf_text(url):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        subprocess.run(["curl", "-sL", "-m", "40", "-A", "Mozilla/5.0", "-o", f.name, url], check=False)
        r = subprocess.run(["pdftotext", "-layout", f.name, "-"], capture_output=True, text=True, timeout=60)
        return re.sub(r"[ \t]+", " ", r.stdout).strip()


def arxiv_by_author(name, coauthors, skip_url):
    parts = norm(name).split()
    if len(parts) < 2:
        return []
    q = urllib.parse.quote(f'au:"{parts[-1]}_{parts[0]}"')
    s = get(f"https://export.arxiv.org/api/query?search_query={q}&max_results=40&sortBy=submittedDate")
    time.sleep(3.1)
    co = {norm(c) for c in coauthors if norm(c) != norm(name)}
    out = []
    for e in re.findall(r"<entry>(.*?)</entry>", s, re.S):
        url = re.search(r"<id>(.*?)</id>", e).group(1).replace("http://", "https://")
        if url.split("v")[0] == skip_url.split("v")[0]:
            continue
        authors = [re.sub(r"\s+", " ", a).strip() for a in re.findall(r"<name>(.*?)</name>", e, re.S)]
        if not any(norm(a) in co for a in authors):  # no shared co-author → maybe a namesake
            continue
        t = re.sub(r"\s+", " ", re.search(r"<title>(.*?)</title>", e, re.S).group(1)).strip()
        summ = re.sub(r"\s+", " ", re.search(r"<summary>(.*?)</summary>", e, re.S).group(1)).strip()
        date = re.search(r"<published>(.*?)</published>", e).group(1)[:10]
        out.append({"label": f"Paper: {t[:80]}", "url": url,
                    "text": f"{t} ({date})\nAuthors: {', '.join(authors[:8])}\n\n{summ}"})
        if len(out) >= MAX_PAPERS:
            break
    return out


def feed_posts(base, html_text):
    m = re.search(r'<link[^>]+type="application/(?:rss|atom)\+xml"[^>]+href="([^"]+)"', html_text, re.I)
    if not m:
        return []
    try:
        x = get(urllib.parse.urljoin(base, m.group(1)))
    except Exception:
        return []
    posts = []
    for it in re.findall(r"<(?:item|entry)>(.*?)</(?:item|entry)>", x, re.S)[:MAX_POSTS]:
        t = strip_html((re.search(r"<title[^>]*>(.*?)</title>", it, re.S) or [None, ""])[1])
        link = re.search(r"<link[^>]*?(?:href=\"([^\"]+)\"[^>]*/?>|>([^<]+)</link>)", it, re.S)
        u = (link.group(1) or link.group(2)).strip() if link else base
        body = re.search(r"<(?:content:encoded|content|description|summary)[^>]*>(.*?)</(?:content:encoded|content|description|summary)>", it, re.S)
        txt = strip_html(re.sub(r"<!\[CDATA\[|\]\]>", "", body.group(1))) if body else ""
        if len(txt) < 200:
            try:
                txt = strip_html(get(u))
            except Exception:
                pass
        if txt:
            posts.append({"label": f"Blog: {t[:80]}", "url": u, "text": txt[:8000]})
    return posts


def enrich(a):
    have = {s["url"] for s in a["sources"]}
    new, last = [], norm(a["name"]).split()[-1]
    hp = a.get("links", {}).get("homepage")
    if hp:
        try:
            root = get(hp)
            for u in page_links(hp, root)[:MAX_PAGES]:
                if u in have:
                    continue
                try:
                    if u.lower().endswith(".pdf"):
                        t = pdf_text(u)
                        label = "CV (PDF)" if re.search(r"cv|resume|vita", u, re.I) else "PDF from homepage"
                    else:
                        t, label = strip_html(get(u)), "Homepage: " + (urllib.parse.urlparse(u).path.strip("/") or "page")
                    if len(t) > 300 and last in norm(t):
                        new.append({"label": label, "url": u, "text": t[:12000]})
                        have.add(u)
                except Exception:
                    pass
            new += [p for p in feed_posts(hp, root) if p["url"] not in have]
        except Exception:
            pass
    login = (a.get("links", {}).get("github") or "").rstrip("/").split("/")[-1]
    if login:
        repos = gh(f"users/{login}/repos?sort=updated&per_page=50") or []
        repos = sorted([r for r in repos if not r.get("fork") and r["name"].lower() != login.lower()],
                       key=lambda r: -r.get("stargazers_count", 0))[:MAX_REPOS]
        for r in repos:
            url = r["html_url"]
            if url in have:
                continue
            t = readme(r["full_name"])
            if len(t) > 200:
                new.append({"label": f"Repo README: {r['name']}", "url": url, "text": t[:12000]})
                have.add(url)
    paper = a["sources"][0]
    co = re.search(r"Authors: (.*)", paper["text"])
    coauthors = a.get("coauthors") or []
    if not coauthors:
        # pull the NeurIPS paper's author list back from arXiv
        try:
            s = get("https://export.arxiv.org/api/query?id_list=" + paper["url"].rsplit("/", 1)[-1])
            time.sleep(3.1)
            coauthors = [re.sub(r"\s+", " ", x).strip() for x in re.findall(r"<name>(.*?)</name>", s, re.S)]
            a["coauthors"] = coauthors
        except Exception:
            coauthors = []
    new += [p for p in arxiv_by_author(a["name"], coauthors, paper["url"]) if p["url"] not in have]
    a["sources"] += new
    for i, s in enumerate(a["sources"], 1):
        s["id"] = f"S{i}"
    return len(new)


def atomic_json(path, obj):
    # (11-23, audit 3.2) written beside the file and moved over it: a stop half-way leaves the old file whole
    import tempfile
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(path)), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=1)
            f.flush(); os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp): os.unlink(tmp)
        raise


def main():
    only = set(sys.argv[1:])
    failed = 0
    for f in sorted(os.listdir(OUT)):
        if not f.endswith(".json"):
            continue
        h = f[:-5]
        if only and h not in only:
            continue
        path = os.path.join(OUT, f)
        try:
            with open(path, encoding="utf-8") as fp:
                a = json.load(fp)
        except (ValueError, OSError) as e:
            print(f"{h:22} UNREADABLE {e}", flush=True); failed += 1
            continue
        if a.get("enriched") and not only:
            continue
        try:
            n = enrich(a)
            a["enriched"] = True
            atomic_json(path, a)
            chars = sum(len(s["text"]) for s in a["sources"])
            print(f"{h:22} +{n} sources → {len(a['sources'])} sources, {chars:,} chars", flush=True)
        except Exception as e:
            print(f"{h:22} ERR {e}", flush=True); failed += 1
    if failed:
        sys.exit(f"{failed} failed")


if __name__ == "__main__":
    main()
