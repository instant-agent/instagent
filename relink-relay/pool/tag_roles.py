#!/usr/bin/env python3
"""Tag every source with whose words it is:
  self    — bio as owner: homepage, CV, own posts/replies, own blog/Substack, GitHub profile
  lead    — first-author papers, repos they own
  contrib — co-authored papers (not first author), repos owned by someone else / an org
Also writes the official author list + position into the NeurIPS paper source, so answers can say
"co-authored (4th of 9)" instead of crediting the whole paper to one person.
Usage: python3 tag_roles.py [handle ...]
"""
import html, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "agents")
SELF = re.compile(r"^(Personal homepage|Homepage|CV|PDF from homepage|x posts|x replies|X bio|Bluesky|Blog|Substack|Medium|GitHub profile|LinkedIn)", re.I)


def norm(s):
    return re.sub(r"[^a-z0-9 ]", "", html.unescape(s).lower()).strip()


def main():
    only = set(sys.argv[1:])
    sched = json.load(open(os.path.join(HERE, "np26.json")))["results"]
    by_title = {norm(p["name"]): p for p in sched}
    for f in sorted(os.listdir(OUT)):
        if only and f[:-5] not in only:
            continue
        path = os.path.join(OUT, f)
        a = json.load(open(path))
        me = norm(a["name"])
        login = (a.get("links", {}).get("github") or "").rstrip("/").split("/")[-1].lower()
        counts = {"self": 0, "lead": 0, "contrib": 0}
        for s in a["sources"]:
            lab = s["label"]
            if lab.startswith("NeurIPS 2026 paper"):
                title = s["text"].split("\n", 1)[0]
                p = by_title.get(norm(title)) or by_title.get(norm(a.get("focus", "")))
                if p:
                    names = [html.unescape(x["fullname"]) for x in p["authors"]]
                    pos = next((i for i, n in enumerate(names) if norm(n) == me), None)
                    if pos is not None:
                        s["role"] = "lead" if pos == 0 else "contrib"
                        s["author_pos"] = f"{pos + 1}/{len(names)}"
                        if "Authors (official schedule)" not in s["text"]:
                            s["text"] += f"\n\nAuthors (official schedule): {', '.join(names)}\n{a['name']} is author {pos + 1} of {len(names)}."
                s.setdefault("role", "contrib")
            elif lab.startswith("Paper:"):  # other arXiv papers from enrich_pool
                m = re.search(r"Authors: (.*)", s["text"])
                first = norm(m.group(1).split(",")[0]) if m else ""
                s["role"] = "lead" if first == me else "contrib"
            elif lab.startswith(("Repo README", "Paper code README")):
                owner = (re.search(r"github\.com/([^/]+)/", s["url"] + "/") or [None, ""])[1].lower()
                s["role"] = "lead" if login and owner == login else "contrib"
            elif SELF.match(lab):
                s["role"] = "self"
            else:
                s["role"] = "contrib"
            counts[s["role"]] += 1
        json.dump(a, open(path, "w"), ensure_ascii=False, indent=1)
        paper = next((s for s in a["sources"] if s["label"].startswith("NeurIPS 2026 paper")), {})
        print(f"{a['handle']:16} self {counts['self']:2} · lead {counts['lead']:2} · contrib {counts['contrib']:2} · NeurIPS {paper.get('author_pos', '?')}")


if __name__ == "__main__":
    main()
