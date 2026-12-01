"""Author emails for every accepted NeurIPS 2026 paper (Atlanta, Sydney, Paris).

User 11-18: every author's email matters; papers often list only the corresponding author, so each email is matched to a
specific author, the rest are counted and later filled from homepages / GitHub / social bios.

Stages (resumable, data in pool/emails/):
  arxiv   arXiv id per paper: S2 cache from the venue pools, else S2 /paper/search/match by title (1 req/s)
  pdf     arXiv PDF → text of the first two pages (text kept, PDF dropped); 3 s between downloads
  match   emails on the page → authors (name ↔ local part, then nearest name in the text); writes emails/by_author.json
  stats   coverage per venue
OpenReview is behind a challenge page, never worked around.
Usage: SSL_CERT_FILE=/etc/ssl/cert.pem python3 emails.py arxiv,pdf,match,stats
"""
import glob, io, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "emails")
TXT = os.path.join(D, "txt")
os.makedirs(TXT, exist_ok=True)
VEN = {"atl": "亚特兰大", "syd": "悉尼", "par": "巴黎"}


def load(n, d):
    p = os.path.join(D, n)
    return json.load(open(p)) if os.path.exists(p) else d


def save(n, o):
    p = os.path.join(D, n)
    json.dump(o, open(p + ".tmp", "w"), ensure_ascii=False)
    os.replace(p + ".tmp", p)


def papers():
    P = {}
    for v in VEN:
        for a in json.load(open(os.path.join(HERE, v, "authors.json"))):
            for p in a["papers"]:
                d = P.setdefault(p["pid"], {"title": p["title"], "venues": [], "authors": []})
                if v not in d["venues"]:
                    d["venues"].append(v)
                if a["id"] not in [x["id"] for x in d["authors"]]:
                    d["authors"].append({"id": a["id"], "name": a["name"], "inst": a.get("institution") or "", "venue": v})
    # author order as on the paper
    for p in json.load(open(max(glob.glob(os.path.join(HERE, "atl", "np26-*.json")))))["results"]:   # newest official page
        if p["id"] in P:
            order = {str(x["id"]): i for i, x in enumerate(p["authors"])}
            P[p["id"]]["authors"].sort(key=lambda x: order.get(str(x["id"]), 99))
    return P


def http(url, binary=False, tries=5):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "neurips-author-pool/1.0 (research; polite crawl)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
            return b if binary else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(6 * (k + 1))
        except Exception:
            time.sleep(4 * (k + 1))
    return None


def arxiv():
    P = papers()
    ax = load("arxiv.json", {})        # pid -> arxiv id or ""
    for v in VEN:                        # ids already found by the venue pools
        for f in glob.glob(os.path.join(HERE, v, "s2cache", "*.json")):
            pid = os.path.basename(f)[:-5]
            try:
                a = ((json.load(open(f)) or {}).get("externalIds") or {}).get("ArXiv")
            except Exception:
                a = None
            if pid in P and a and not ax.get(pid):
                ax[pid] = a
    if os.environ.get("RETRY"):          # papers not on arXiv yesterday may be today
        ax = {k: v for k, v in ax.items() if v}
    save("arxiv.json", ax)
    todo = [pid for pid in P if not ax.get(pid) and ax.get(pid) != "" ]
    print(f"{len(P)} papers, {sum(1 for x in ax.values() if x)} with arXiv, {len(todo)} to look up", flush=True)
    for i, pid in enumerate(todo):
        t = P[pid]["title"]
        ax[pid] = arxiv_title(t)
        if i % 50 == 0:
            save("arxiv.json", ax)
            print(f"arxiv {i}/{len(todo)} found so far {sum(1 for x in ax.values() if x)}", flush=True)
    save("arxiv.json", ax)
    print("arxiv done", sum(1 for x in ax.values() if x), "of", len(P), flush=True)


def _nt(t):
    return re.sub(r"[^a-z0-9]", "", fold(t))


def arxiv_title(t):
    """arXiv's own API (11-18: S2 search/match was rate limited). Exact title after normalising; 3 s between calls."""
    words = re.sub(r"[^\w\s-]", " ", t).split()
    q = " AND ".join("ti:" + w for w in words[:12] if len(w) > 2 and w.lower() not in ("and", "the", "for", "with", "via", "from"))
    for k in range(4):
        try:
            req = urllib.request.Request("http://export.arxiv.org/api/query?max_results=5&search_query=" + urllib.parse.quote(q),
                                         headers={"User-Agent": "neurips-author-pool/1.0 (research; polite crawl)"})
            x = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "ignore")
            break
        except Exception:
            time.sleep(10 * (k + 1))
    else:
        time.sleep(float(os.environ.get("ARXIV_GAP", 3)))
        return None          # unknown, retried next run
    time.sleep(float(os.environ.get("ARXIV_GAP", 3)))   # 11-23: 429 at 3 s on a retry day → ARXIV_GAP=8
    for m in re.finditer(r"<entry>.*?<id>http://arxiv.org/abs/([^<]+?)(?:v\d+)?</id>.*?<title>(.*?)</title>", x, re.S):
        if _nt(m.group(2)) == _nt(t):
            return m.group(1)
    return ""


def pdf():
    import pypdf
    ax = load("arxiv.json", {})
    todo = [(pid, a) for pid, a in ax.items() if a and not os.path.exists(os.path.join(TXT, pid + ".txt"))]
    print(f"{len(todo)} PDFs to read", flush=True)
    for i, (pid, a) in enumerate(todo):
        b = http(f"https://arxiv.org/pdf/{a}", binary=True)
        t = ""
        if b:
            try:
                R = pypdf.PdfReader(io.BytesIO(b))
                t = "\n".join((R.pages[k].extract_text() or "") for k in range(min(2, len(R.pages))))
                # footnotes with emails sometimes sit on the last page of the front matter only; the first two pages cover most
            except Exception as e:
                t = f"__error__ {e}"
        open(os.path.join(TXT, pid + ".txt"), "w", encoding="utf-8", errors="replace").write(t)
        if i % 50 == 0:
            print(f"pdf {i}/{len(todo)}", flush=True)
        time.sleep(3)


def src():
    """arXiv LaTeX source (e-print): author blocks often carry every author's email, which the PDF text drops.
    Reads only .tex/.bbl-free text up to 12 MB, keeps the lines with an '@' plus the 400 chars before each (names), drops the tarball.
    SRC_LIMIT=N caps papers per run; papers with the most unmatched authors go first; 3 s between downloads; stops at first 429/403."""
    import tarfile, gzip
    ax = load("arxiv.json", {})
    pp = load("per_paper.json", {})
    P = papers()
    def gap(pid):
        d = pp.get(pid) or {}
        return len(P[pid]["authors"]) - d.get("matched", 0) if pid in P else 0
    todo = [pid for pid, a in ax.items() if a and pid in P and not os.path.exists(os.path.join(TXT, pid + ".src")) and gap(pid) > 0]
    todo.sort(key=lambda p: -gap(p))
    todo = todo[: int(os.environ.get("SRC_LIMIT", "100000"))]
    print(f"{len(todo)} sources to read", flush=True)
    for i, pid in enumerate(todo):
        a = ax[pid]
        out = ""
        try:
            req = urllib.request.Request(f"https://arxiv.org/e-print/{a}", headers={"User-Agent": "neurips-author-pool/1.0 (research; polite crawl)"})
            b = urllib.request.urlopen(req, timeout=90).read(12_000_000)
            texts = []
            try:
                tf = tarfile.open(fileobj=io.BytesIO(b), mode="r:*")
                for m in tf.getmembers():
                    if m.isfile() and m.name.lower().endswith(".tex") and m.size < 2_000_000:
                        texts.append(tf.extractfile(m).read().decode("utf-8", "ignore"))
            except Exception:
                try:
                    texts.append(gzip.decompress(b).decode("utf-8", "ignore"))
                except Exception:
                    pass
            for t in texts:
                for m in re.finditer(r"@", t):
                    out += t[max(0, m.start() - 400): m.start() + 120] + "\n---\n"
                    if len(out) > 60000:
                        break
        except urllib.error.HTTPError as e:
            if e.code in (429, 403):
                print("throttled", e.code, "- stopping", flush=True)
                return
            out = "" if e.code == 404 else None
        except Exception:
            out = None
        if out is not None:
            open(os.path.join(TXT, pid + ".src"), "w", encoding="utf-8").write(out)
        if i % 25 == 0:
            print(f"src {i}/{len(todo)}", flush=True)
        time.sleep(3)


# ---------- matching ----------
def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower()


EM = re.compile(r"(\{[^{}@]{2,300}\}|\([^()@]{2,200}\)|\[[^\[\]@]{2,200}\]|[\w.+-]+)\s*@\s*([\w-]+(?:\.[\w-]+)+)")


def emails_in(t):
    t = t.replace("∗", "").replace("∗", "").replace("†", "").replace("‡", "")
    t = re.sub(r"(?<=[\w}])\s*\n\s*@", "@", t)
    out = []
    for m in EM.finditer(t):
        loc, dom = m.group(1), m.group(2).rstrip(".").lower()
        if dom.endswith((".png", ".jpg", ".pdf")) or len(dom) < 4:
            continue
        if loc[0] in "{([":
            parts = [x.strip() for x in re.split(r"[,;|/]|\s{1,}", loc[1:-1]) if x.strip()]
        else:
            parts = [loc]
        for p in parts:
            p = p.strip(".").lower()
            if re.fullmatch(r"[\w.+-]{1,64}", p):
                out.append((p + "@" + dom, m.start()))
    seen, res = set(), []
    for e, pos in out:
        if e not in seen:
            seen.add(e); res.append((e, pos))
    return res


def score(local, name):
    """How well an email local part fits a person's name (0 = no fit)."""
    loc = re.sub(r"[^a-z]", "", fold(local.split("+")[0]))
    toks = [re.sub(r"[^a-z]", "", t) for t in fold(name).replace("-", " ").split()]
    toks = [t for t in toks if t]
    if not toks or not loc:
        return 0
    first, last = toks[0], toks[-1]
    full = "".join(toks)
    cands = {full: 10, first + last: 10, last + first: 9, "".join(reversed(toks)): 9,
             first[0] + last: 8, last + first[0]: 7, first + last[0]: 7, "".join(t[0] for t in toks[:-1]) + last: 7,
             last: 5, first: 4}
    best = max((v for c, v in cands.items() if c and loc == c), default=0)
    if best:
        return best
    if len(last) >= 4 and last in loc and (first[0] in loc.replace(last, "", 1) or loc.startswith(first[:3])):
        return 6
    if len(first) >= 4 and first in loc and len(last) >= 3 and last[:3] in loc:
        return 6
    if len(last) >= 5 and last in loc:
        return 3
    return 0


def match():
    P = papers()
    ax = load("arxiv.json", {})
    by_author, per_paper, guess = {}, {}, {}
    for pid, p in P.items():
        f = os.path.join(TXT, pid + ".txt")
        if not os.path.exists(f):
            continue
        t = open(f).read()
        if t.startswith("__error__"):
            continue
        sf = os.path.join(TXT, pid + ".src")
        if os.path.exists(sf):
            t = t + "\n" + open(sf).read()
        ems = emails_in(t)
        got, left = {}, []
        for e, pos in ems:
            loc = e.split("@")[0]
            ranked = sorted(((score(loc, a["name"]), a) for a in p["authors"] if a["id"] not in got), key=lambda x: -x[0])
            if ranked and ranked[0][0] >= 5 and (len(ranked) == 1 or ranked[0][0] > ranked[1][0]):
                got[ranked[0][1]["id"]] = (e, "local part fits the name")
            else:
                left.append((e, pos))
        # unmatched emails: nearest author name printed just before the address (one-email-per-author layouts)
        tl = fold(t)
        for e, pos in left:
            best = None
            for a in p["authors"]:
                if a["id"] in got:
                    continue
                for m in re.finditer(re.escape(fold(a["name"]).split()[-1]), tl[:pos + 1]):
                    d = pos - m.start()
                    if 0 < d < 220 and (best is None or d < best[0]):
                        best = (d, a)
            if best:   # 11-18 spot check: often wrong → kept as a guess for the model pass, not as a match
                guess.setdefault(pid, []).append({"email": e, "guess": best[1]["name"]})
        per_paper[pid] = {"arxiv": ax.get(pid), "emails": [e for e, _ in ems], "authors": len(p["authors"]), "matched": len(got),
                          "unmatched": [e for e, _ in left if e not in [g[0] for g in got.values()]],
                          "head": t[:1800] if left else ""}
        for a in p["authors"]:
            if a["id"] in got:
                e, how = got[a["id"]]
                d = by_author.setdefault(a["id"], {"name": a["name"], "venue": a["venue"], "emails": {}, "papers": []})
                d["emails"].setdefault(e, how)
                if pid not in d["papers"]:
                    d["papers"].append(pid)
    save("by_author.json", by_author)
    save("per_paper.json", per_paper)
    save("unsure.json", guess)   # papers whose emails need a model to assign
    print("authors with an email:", len(by_author), flush=True)


def stats():
    P = papers()
    ax = load("arxiv.json", {})
    by = load("by_author.json", {})
    pp = load("per_paper.json", {})
    allA = {}
    for p in P.values():
        for a in p["authors"]:
            allA.setdefault(a["id"], a)
    rows = []
    for v, zh in VEN.items():
        ids = {i for i, a in allA.items() if a["venue"] == v}
        ps = [pid for pid, p in P.items() if v in p["venues"]]
        rows.append((zh, len(ps), sum(1 for pid in ps if ax.get(pid)), sum(1 for pid in ps if pid in pp),
                     len(ids), sum(1 for i in ids if i in by)))
    print("venue | papers | on arXiv | PDF read | authors | with email")
    for r in rows:
        print(" | ".join(str(x) for x in r))
    one = sum(1 for d in pp.values() if d["emails"] and len(d["emails"]) == 1 and d["authors"] > 1)
    none = sum(1 for d in pp.values() if not d["emails"])
    print(f"papers read: {len(pp)}; only one email on the page: {one}; no email at all: {none}")
    save("stats.json", {"rows": rows, "only_one": one, "none": none, "read": len(pp)})


if __name__ == "__main__":
    for st in (sys.argv[1] if len(sys.argv) > 1 else "arxiv,pdf,match,stats").split(","):
        {"arxiv": arxiv, "pdf": pdf, "src": src, "match": match, "stats": stats}[st]()
