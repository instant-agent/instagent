#!/usr/bin/env python3
"""Reverse-funnel intake from Bluesky: people who posted their own NeurIPS 2026 acceptance.
Public search API (api.bsky.app), no login. Output feeds xfunnel.py (platform="bsky").
Usage: python3 bsky_search.py > bsky_candidates.json
"""
import json, re, sys, time, urllib.parse, urllib.request

API = "https://api.bsky.app/xrpc/app.bsky.feed.searchPosts"
QUERIES = [
    '"NeurIPS 2026" accepted', '"NeurIPS 2026" agent', '"NeurIPS 2026" agents', '"NeurIPS 2026" memory',
    '"NeurIPS 2026" multi-agent', '"NeurIPS 2026" LLM', '#NeurIPS2026 accepted', '#NeurIPS2026 paper',
    '"accepted at NeurIPS" 2026', '"accepted to NeurIPS" 2026', 'NeurIPS 2026 spotlight', 'NeurIPS 2026 oral',
    '#NeurIPS2026', 'NeurIPS2026', '"NeurIPS 26"', '"NeurIPS\'26"', 'neurips sydney paper', 'neurips paris paper',
    '"NeurIPS 2026" poster', '"NeurIPS 2026" preprint', '"NeurIPS 2026" arxiv', '"NeurIPS 2026" causal',
    '"NeurIPS 2026" RL', '"NeurIPS 2026" interpretability', '"NeurIPS 2026" theory', '"NeurIPS 2026" diffusion',
    '"NeurIPS 2026" neuroscience', '"NeurIPS 2026" datasets', '"NeurIPS 2026" camera-ready', '"NeurIPS 2026" student',
    '"NeurIPS 2026" self-improving', '"NeurIPS 2026" reasoning', '"NeurIPS 2026" alignment', '"NeurIPS 2026" benchmark',
]
ANNOUNCE = re.compile(r"accept|our (new )?(paper|work)|we('| a)re|excited|thrilled|happy to|got into|will present|see you|spotlight|oral", re.I)
WORKSHOP_ONLY = re.compile(r"\bworkshop\b", re.I)


def search(q, pages=3):
    out, cursor = [], None
    for _ in range(pages):
        url = f"{API}?q={urllib.parse.quote(q)}&limit=100&sort=latest" + (f"&cursor={cursor}" if cursor else "")
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "relink-pool/0.1"}), timeout=25) as r:
                j = json.load(r)
        except Exception as e:
            print(f"# {q}: {e}", file=sys.stderr); break
        out += j.get("posts", [])
        cursor = j.get("cursor")
        if not cursor:
            break
        time.sleep(0.6)
    return out


def main():
    seen = {}
    for q in QUERIES:
        for p in search(q):
            a, t = p.get("author", {}), (p.get("record") or {}).get("text", "")
            h = a.get("handle", "")
            if not h or h in seen or not ANNOUNCE.search(t) or "2026" not in t:
                continue
            if WORKSHOP_ONLY.search(t) and not re.search(r"main (track|conference)|E&D|datasets", t, re.I):
                continue  # workshop papers aren't in the main schedule
            seen[h] = {"platform": "bsky", "x": h, "name": a.get("displayName", ""), "text": t[:600]}
        print(f"# {q}: total {len(seen)}", file=sys.stderr)
    json.dump(list(seen.values()), sys.stdout, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
