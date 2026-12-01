"""Social accounts a person links from their own homepage (11-22).
Profile URLs only (no videos, posts, repos, share buttons). One account per platform:
  own     the handle fits the person's name (emails.score >= 5)  -> theirs
  likely  no handle fits; the first such link in page order (often theirs, can be a student's or co-author's)
Scholar ids never fit a name, so Scholar is always "likely" unless it is the only Scholar link on the page."""
import re, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from emails import score

PLAT = [
    ("x", re.compile(r"https?://(?:www\.)?(?:x|twitter)\.com/(?!intent|share|home|search|hashtag|i/|login|explore)([A-Za-z0-9_]{1,15})/?(?:[?#].*)?$", re.I)),
    ("linkedin", re.compile(r"https?://(?:[a-z]{2,3}\.)?linkedin\.com/in/([^/?#]+)/?(?:[?#].*)?$", re.I)),
    ("github", re.compile(r"https?://(?:www\.)?github\.com/(?!orgs|topics|features|about|sponsors)([A-Za-z0-9-]+)/?(?:[?#].*)?$", re.I)),
    ("bluesky", re.compile(r"https?://bsky\.app/profile/([^/?#]+)/?$", re.I)),
    ("huggingface", re.compile(r"https?://huggingface\.co/(?!papers|datasets|spaces|models|docs|blog)([A-Za-z0-9_.-]+)/?$", re.I)),
    ("scholar", re.compile(r"https?://scholar\.google\.[a-z.]+/citations\?(?:.*&)?user=([\w-]{12})", re.I)),
    ("substack", re.compile(r"https?://([\w-]+)\.substack\.com/?$", re.I)),
    ("medium", re.compile(r"https?://(?:www\.)?medium\.com/@([\w.-]+)/?$", re.I)),
    ("youtube", re.compile(r"https?://(?:www\.)?youtube\.com/@([\w.-]+)/?$", re.I)),
    ("zhihu", re.compile(r"https?://(?:www\.)?zhihu\.com/people/([\w-]+)/?$", re.I)),
]
HREF = re.compile(r"""href=["'](https?://[^"'\s<>]+)""", re.I)

def social_links(html, name):
    found = {}
    for u in HREF.findall(html):
        u = u.replace("&amp;", "&")
        for plat, rx in PLAT:
            m = rx.match(u)
            if m:
                found.setdefault(plat, []).append((m.group(1), u))
                break
    out = {}
    for plat, items in found.items():
        uniq = list(dict.fromkeys(h.lower() for h, _ in items))
        fit = [(h, u) for h, u in items if plat != "scholar" and score(re.sub(r"[^a-z]", "", h.lower()), name) >= 5]
        if fit:
            out[plat] = {"url": fit[0][1], "conf": "own"}
        else:
            out[plat] = {"url": items[0][1], "conf": "own" if plat == "scholar" and len(uniq) == 1 else "likely"}
    return out
