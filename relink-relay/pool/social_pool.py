#!/usr/bin/env python3
"""Third pass: personal voice. Finds each agent's own social accounts — only
links published on their homepage / GitHub, so they are the same person — and
adds posts as sources:
  • Bluesky   public API (no login)
  • Substack  /feed RSS
  • Medium    /feed RSS
  • X         handles written to x_handles.json; posts are read separately in the
              logged-in Tabbit browser and merged back with --merge-x x_posts.json
Usage: python3 social_pool.py            # discover + Bluesky/Substack/Medium
       python3 social_pool.py --merge-x x_posts.json
"""
import json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pool import get, gh, strip_html, OUT  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
PAT = {
    "x": r"(?:twitter|x)\.com/(?!intent|share|home|search|i/)([A-Za-z0-9_]{2,15})\b",
    "bluesky": r"bsky\.app/profile/([\w.-]+\.[\w.-]+)",
    "substack": r"([\w-]+)\.substack\.com",
    "medium": r"medium\.com/@([\w.-]+)",
    "instagram": r"instagram\.com/(?!p/|reel/|explore)([\w.]{2,30})",
    "zhihu": r"zhihu\.com/people/([\w-]+)",
    "xiaohongshu": r"xiaohongshu\.com/user/profile/([0-9a-f]{24})",
    "youtube": r"youtube\.com/(@[\w.-]+)",
}
BROWSER = ("x", "instagram", "zhihu", "xiaohongshu")  # need a logged-in session → Tabbit


def discover(a):
    hay = ""
    hp = a.get("links", {}).get("homepage")
    if hp:
        try:
            hay += get(hp)
        except Exception:
            pass
    login = (a.get("links", {}).get("github") or "").rstrip("/").split("/")[-1]
    if login:
        u = gh(f"users/{login}") or {}
        hay += f" {u.get('bio') or ''} {u.get('blog') or ''}"
        if u.get("twitter_username"):
            hay += f" x.com/{u['twitter_username']}"
        socials = gh(f"users/{login}/social_accounts") or []
        hay += " " + " ".join(s.get("url", "") for s in socials if isinstance(s, dict))
    hay += " " + " ".join(v for k, v in a.get("links", {}).items() if k in ("x", "bluesky"))
    found = {}
    for k, p in PAT.items():
        m = re.findall(p, hay, re.I)
        if m:
            found[k] = m[0]
    return found


def bluesky(handle, pages=4):
    """Own posts and own replies (each paired with the post it answers). Reposts skipped."""
    posts, replies, cursor = [], [], None
    for _ in range(pages):
        j = json.loads(get(f"https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor={handle}&limit=100&filter=posts_with_replies"
                           + (f"&cursor={urllib.parse.quote(cursor)}" if cursor else "")))
        for it in j.get("feed", []):
            if it.get("reason"):
                continue
            post = it.get("post", {})
            if (post.get("author") or {}).get("handle") != handle:
                continue
            rec = post.get("record", {})
            t = (rec.get("text") or "").strip()
            if not t:
                continue
            d = rec.get("createdAt", "")[:10]
            likes = (post.get("likeCount") or 0) + 2 * (post.get("repostCount") or 0) + 3 * (post.get("replyCount") or 0)
            par = ((it.get("reply") or {}).get("parent") or {})
            if rec.get("reply"):
                who = (par.get("author") or {}).get("handle", "")
                ptxt = ((par.get("record") or {}).get("text") or "").strip()
                ctx = "(own earlier in thread)" if who == handle else f"@{who}:"
                replies.append(f"[{d}] ↳ context — {ctx} {ptxt[:400]}\n   {handle} replied: {t}" + (f"  (engagement {likes})" if likes else ""))
            else:
                posts.append(f"[{d}] {t}" + (f"  (engagement {likes})" if likes else ""))
        cursor = j.get("cursor")
        if not cursor:
            break
    prof = json.loads(get(f"https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor={handle}"))
    return (prof.get("description") or ""), posts[:80], replies[:100]


def rss(url, n=6):
    x = get(url)
    out = []
    for it in re.findall(r"<item>(.*?)</item>", x, re.S)[:n]:
        t = strip_html((re.search(r"<title>(.*?)</title>", it, re.S) or [None, ""])[1].replace("<![CDATA[", "").replace("]]>", ""))
        link = strip_html((re.search(r"<link>(.*?)</link>", it, re.S) or [None, url])[1])
        body = re.search(r"<content:encoded>(.*?)</content:encoded>", it, re.S) or re.search(r"<description>(.*?)</description>", it, re.S)
        txt = strip_html(body.group(1).replace("<![CDATA[", "").replace("]]>", "")) if body else ""
        if txt:
            out.append({"title": t, "url": link, "text": txt[:10000]})
    return out


def add(a, label, url, text):
    for s in a["sources"]:
        if s["url"].rstrip("/") == url.rstrip("/"):
            if len(text) <= len(s["text"]):
                return 0
            s.update(label=label, text=text)  # a deeper re-read upgrades the earlier, thinner one (e.g. bare "X bio")
            return 1
    a["sources"].append({"label": label, "url": url, "text": text})
    return 1


def save(a, path):
    for i, s in enumerate(a["sources"], 1):
        s["id"] = f"S{i}"
    json.dump(a, open(path, "w"), ensure_ascii=False, indent=1)


def main():
    if "--merge-x" in sys.argv:
        posts = json.load(open(sys.argv[sys.argv.index("--merge-x") + 1]))
        base = {"x": "https://x.com/{}", "instagram": "https://www.instagram.com/{}/",
                "zhihu": "https://www.zhihu.com/people/{}", "xiaohongshu": "https://www.xiaohongshu.com/user/profile/{}"}
        for h, plats in posts.items():
            if not re.fullmatch(r"[\w-]{1,64}", str(h)):  # a handle, never a path (11-23, audit 4.6)
                continue
            path = os.path.join(OUT, h + ".json")
            if not os.path.exists(path):
                continue
            a = json.load(open(path))
            for plat, d in plats.items():
                if not d.get("posts") and not d.get("bio"):
                    continue
                url = base[plat].format(d["account"])
                n = add(a, f"{plat} posts (own)", url,
                        (f"Bio: {d.get('bio', '')}\n\n" if d.get("bio") else "") + "\n\n".join(d.get("posts", [])))
                # Replies are where the real voice is: kept as their own source, each paired with what it answers.
                if d.get("replies"):
                    n += add(a, f"{plat} replies with context (own)", url.rstrip("/") + "/with_replies",
                             "Each item: the post being replied to (context), then this person's reply.\n\n" + "\n\n".join(d["replies"]))
                print(f"{h:22} {plat} posts {len(d.get('posts', []))} · replies {len(d.get('replies', []))}" if n else f"{h:22} {plat} unchanged")
            save(a, path)
        return
    xh = {}
    for f in sorted(os.listdir(OUT)):
        path = os.path.join(OUT, f)
        a = json.load(open(path))
        if a.get("social_done"):
            if any(k in a.get("social", {}) for k in BROWSER):
                xh[a["handle"]] = {k: a["social"][k] for k in BROWSER if k in a["social"]}
            continue
        found = discover(a)
        a["social"] = found
        got = []
        try:
            if "bluesky" in found:
                bio, posts, replies = bluesky(found["bluesky"])
                url = f"https://bsky.app/profile/{found['bluesky']}"
                if posts:
                    add(a, "Bluesky posts (own)", url, (f"Bio: {bio}\n\n" if bio else "") + "\n\n".join(posts))
                if replies:
                    add(a, "Bluesky replies with context (own)", url + "/replies",
                        "Each item: the post being replied to (context), then this person's reply.\n\n" + "\n\n".join(replies))
                got.append(f"bsky {len(posts)} posts / {len(replies)} replies")
        except Exception as e:
            got.append(f"bsky err {e}")
        for k, feed in (("substack", "https://{}.substack.com/feed"), ("medium", "https://medium.com/feed/@{}")):
            if k in found:
                try:
                    items = rss(feed.format(found[k]))
                    for it in items:
                        add(a, f"{k.title()}: {it['title'][:80]}", it["url"], it["text"])
                    got.append(f"{k} {len(items)}")
                except Exception as e:
                    got.append(f"{k} err {e}")
        if any(k in found for k in BROWSER):
            xh[a["handle"]] = {k: found[k] for k in BROWSER if k in found}
        a["social_done"] = not any(" err " in g for g in got)
        save(a, path)
        print(f"{a['handle']:22} {json.dumps(found)}  {' · '.join(got)}", flush=True)
    json.dump(xh, open(os.path.join(HERE, "browser_targets.json"), "w"), indent=1)
    print(f"\nAccounts to read in Tabbit: {len(xh)} people → browser_targets.json")


if __name__ == "__main__":
    main()
