#!/usr/bin/env python3
"""NeurIPS 2026 author emails + own social accounts, qi's rounds after the 11-23 handoff.

Builds on the handoff files in pool/ (never in git): emails/{by_author,per_paper,unsure}.json (arXiv round),
openreview/{profiles.jsonl,hp_emails.jsonl,hp_social.jsonl,todo.json,papers_done.json}, progress/progress_{author,cv}.csv
(the last export of the per-author progress table: portal_cv and the CV/portal parts are frozen there, the CV files are
not on this machine), api/d1_core.sqlite (person / authorship / paper exported from D1).

emails.py `match` would rebuild by_author.json from emails/txt/, which was not handed over, so new sources land in
separate files (emails/*_more.json) and are merged here.

Stages (resumable; run any subset, comma separated):
  pdftodo   unread papers (not in per_paper.json) with an OpenReview PDF → qi/pdf_todo.json, most authors first
  pdftext   openreview/pdf/<pid>.pdf (from `node qi/or.mjs pdf`) → emails/txt_more/<pid>.txt, PDF deleted once read
  latex     arXiv LaTeX source of read papers whose authors are not all matched → emails/txt_more/<pid>.src
            (3 s apart, stops at the first 429/403; LATEX_LIMIT caps papers per run)
  match     emails in txt_more → authors (emails.py's rules) → emails/{by_author_more,per_paper_more,unsure_more}.json
  s2        Semantic Scholar paper batch → each author's S2 id, homepage, ORCID/DBLP ids → api/s2.json
  openalex  OpenAlex title lookup → each author's ORCID → api/openalex.json  (1 req/s, polite pool)
  orcid     ORCID public records → the links people list themselves → api/orcid.json  (2 req/s)
  homepages homepages found after the handoff (ORCID / GitHub / S2), hp_read.py's rules → api/hp_more.jsonl
  github    `gh api users/<u>` for every GitHub handle found → twitter_username, blog, followers → api/github.json
  build     progress/progress_author_new.csv, progress/progress_cv_new.csv (D1 copies, no email addresses),
            progress/author_contacts.csv (LOCAL ONLY: emails + accounts, author sources only, never cv/portal),
            progress/or_profile.csv, progress/or_homepage.csv, progress/pdf_paper.csv, progress/report.json
  d1        progress/*.csv → D1 instagent-neurips-public-context (changed rows only; no email addresses go in)
  contacts  progress/author_contacts.csv → D1 instagent-neurips-private-rnd.author_contact (addresses, by author_id;
            that database is bound to no Worker; addresses never go to git)

Accounts: `verified` = the person lists it themselves (OpenReview Personal Links, their homepage with the handle fitting
the name, their ORCID record, the twitter/blog fields of a verified GitHub account); `likely` = found by name
(S2 author record, homepage links whose handle does not fit). The two are never mixed.

Usage: qi/.venv/bin/python qi_enrich.py pdftodo,s2,openalex,orcid,github,build
"""
import csv, glob, io, json, os, re, sqlite3, subprocess, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from emails import emails_in, score, fold  # noqa: E402  (the arXiv round's extraction and name rules)

E, OR, PR, API, QI = (os.path.join(HERE, d) for d in ("emails", "openreview", "progress", "api", "qi"))
MORE = os.path.join(E, "txt_more")
for d in (MORE, API, PR):
    os.makedirs(d, exist_ok=True)
UA = {"User-Agent": "neurips-author-pool/1.0 (research; polite crawl; mailto:research@neu.rip)"}
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")



def _rp(s, p):
    return s[len(p):] if s.startswith(p) else s


def _rs(s, p):
    return s[:-len(p)] if p and s.endswith(p) else s

def load(p, d):
    return json.load(open(p)) if os.path.exists(p) else d


def save(p, o):
    json.dump(o, open(p + ".tmp", "w"), ensure_ascii=False)
    os.replace(p + ".tmp", p)


def jsonl(p):
    out = []
    if os.path.exists(p):
        for l in open(p):
            try:
                out.append(json.loads(l))
            except ValueError:      # a line still being written by or.mjs
                pass
    return out


def http(url, data=None, tries=6, binary=False, headers=None):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=90) as r:
                b = r.read()
            return b if binary else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(min(120, 8 * (k + 1)))
        except Exception:
            time.sleep(5 * (k + 1))
    return None


# ---------- papers and people (D1 export) ----------
_P = None


def papers():
    """pid → {title, arxiv, s2, forum, authors: [{id, name, inst}] in author order}"""
    global _P
    if _P is None:
        c = sqlite3.connect(os.path.join(API, "d1_core.sqlite"))
        pp = load(os.path.join(E, "per_paper.json"), {})
        _P = {}
        for pid, title, ax, s2, ft, orl in c.execute("select id, title, arxiv_id, s2_paper_id, fulltext_url, openreview_url from paper"):
            m = re.search(r"id=([\w-]+)", ft or "") or re.search(r"id=([\w-]+)", orl or "")
            _P[pid] = {"title": title, "arxiv": (pp.get(pid) or {}).get("arxiv") or ax or None, "s2": s2 or None,
                       "forum": m.group(1) if m else None, "authors": []}
        for pid, aid, name, inst in c.execute("select au.paper_id, p.id, p.name, coalesce(au.institution, p.institution) from authorship au join person p on p.id = au.person_id order by au.paper_id, au.pos"):
            if pid in _P:
                _P[pid]["authors"].append({"id": aid, "name": name, "inst": inst or ""})
    return _P


def toks(name):
    return [t for t in re.sub(r"[^a-z ]", " ", fold(name or "").replace("-", " ")).split() if t]


def same_name(a, b):
    """2 = same tokens, 1 = same last name + first initial (either order), 0 = no"""
    ta, tb = toks(a), toks(b)
    if not ta or not tb:
        return 0
    if sorted(ta) == sorted(tb) or "".join(ta) == "".join(tb):
        return 2
    for x, y in ((ta, tb), (tb, ta)):
        if x[-1] == y[-1] and x[0][0] == y[0][0]:
            return 1
        if x[0] == y[-1] and x[-1][0] == y[0][0]:     # family name first
            return 1
    return 0


def pick(name, authors):
    """the one author on a paper whose name fits (unique best), else None"""
    sc = sorted(((same_name(name, a["name"]), a) for a in authors), key=lambda x: -x[0])
    if sc and sc[0][0] and (len(sc) == 1 or sc[0][0] > sc[1][0]):
        return sc[0][1]
    return None


# ---------- OpenReview final PDFs ----------
def pdftodo():
    P, pp = papers(), load(os.path.join(E, "per_paper.json"), {})
    done = load(os.path.join(OR, "pdf_done.json"), {})
    todo = [{"pid": pid, "forum": p["forum"], "n": len(p["authors"])} for pid, p in P.items()
            if pid not in pp and p["forum"] and pid not in done]
    todo.sort(key=lambda x: -x["n"])
    save(os.path.join(QI, "pdf_todo.json"), todo)
    print(f"pdf_todo: {len(todo)} papers, {sum(x['n'] for x in todo)} author slots", flush=True)


def raw_pdf_text(b):
    """Text of a truncated PDF (only its first bytes were fetched, so there is no xref for pypdf): inflate every
    complete stream and join the strings of its text operators (Tj / TJ, a big negative kern = a space).
    11-24 check on arXiv 2511.19741: the first 400 KB gave the same 5 addresses as the whole PDF."""
    import zlib
    out = []
    for m in re.finditer(rb"stream\r?\n", b):
        s = m.end()
        e = b.find(b"endstream", s)
        if e < 0:
            break
        try:
            d = zlib.decompress(b[s:e])
        except Exception:
            continue
        if b"TJ" not in d and b"Tj" not in d:
            continue
        parts = []
        for arr in re.findall(rb"\[([^\]]*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj", d):   # linear: no .*? across the stream (11-25: one PDF hung)
            seg = arr[0] or arr[1]
            for sm in re.finditer(rb"\(((?:\\.|[^\\)])*)\)|(-?\d+\.?\d*)", seg):
                if sm.group(1) is not None:
                    parts.append(sm.group(1).decode("latin-1"))
                elif float(sm.group(2)) < -200:
                    parts.append(" ")
            parts.append(" ")
        out.append("".join(parts))
        if sum(len(x) for x in out) > 200_000:
            break
    return "\n".join(out)


def pdftext():
    import pypdf, logging
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    n = 0
    import signal
    def _alarm(*_):
        raise TimeoutError("pdf took over 30 s")
    signal.signal(signal.SIGALRM, _alarm)
    for f in sorted(glob.glob(os.path.join(OR, "pdf", "*.pdf"))):
        pid = os.path.basename(f)[:-4]
        signal.alarm(30)       # 11-25: one malformed PDF spun at 100% CPU; each file gets 30 s
        try:
            R = pypdf.PdfReader(f)
            t = "\n".join((R.pages[k].extract_text() or "") for k in range(min(2, len(R.pages))))
        except Exception:
            try:      # the first 400 KB only (or.mjs fetches a prefix): no xref, read the streams directly
                signal.alarm(30)
                t = raw_pdf_text(open(f, "rb").read())
            except Exception as e:
                t = f"__error__ {e}"
        finally:
            signal.alarm(0)
        open(os.path.join(MORE, pid + ".txt"), "w", encoding="utf-8", errors="replace").write(t)
        os.remove(f)
        n += 1
    print("pdftext:", n, "PDFs read", flush=True)


# ---------- arXiv LaTeX source ----------
def latex():
    import tarfile, gzip
    P, pp = papers(), load(os.path.join(E, "per_paper.json"), {})
    more = load(os.path.join(E, "per_paper_more.json"), {})
    tried = load(os.path.join(E, "latex_done.json"), {})
    def gap(pid):
        return len(P[pid]["authors"]) - (pp.get(pid) or {}).get("matched", 0) - (more.get(pid) or {}).get("matched", 0)
    todo = [pid for pid, d in pp.items() if d.get("arxiv") and pid in P and pid not in tried and gap(pid) > 0]
    todo.sort(key=lambda p: -gap(p))
    todo = todo[: int(os.environ.get("LATEX_LIMIT", "100000"))]
    print(f"latex: {len(todo)} sources to read", flush=True)
    for i, pid in enumerate(todo):
        a, out, st = pp[pid]["arxiv"], "", "ok"
        try:
            req = urllib.request.Request(f"https://arxiv.org/e-print/{a}", headers=UA)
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
                    st = "no-tex"
            for t in texts:
                t = re.sub(r"(?m)(?<!\\)%.*$", "", t)            # LaTeX comments carry old / other people's addresses
                for m in re.finditer(r"@", t):
                    out += t[max(0, m.start() - 400): m.start() + 120] + "\n---\n"
                    if len(out) > 60000:
                        break
        except urllib.error.HTTPError as e:
            if e.code in (429, 403):
                print("latex: throttled", e.code, "- stopping", flush=True)
                break
            st = "404" if e.code == 404 else None
        except Exception:
            st = None
        if st is None:
            time.sleep(3)
            continue
        if out:
            open(os.path.join(MORE, pid + ".src"), "w", encoding="utf-8").write(out)
        tried[pid] = st
        if i % 25 == 0:
            save(os.path.join(E, "latex_done.json"), tried)
            print(f"latex {i}/{len(todo)}", flush=True)
        time.sleep(3)
    save(os.path.join(E, "latex_done.json"), tried)


# ---------- matching (emails.py rules, new sources only) ----------
def match():
    P = papers()
    have = set(load(os.path.join(E, "by_author.json"), {}))
    by, per, guess = {}, {}, {}
    pids = sorted({os.path.basename(f).rsplit(".", 1)[0] for f in glob.glob(os.path.join(MORE, "*.*"))})
    for pid in pids:
        if pid not in P:
            continue
        p, t, src = P[pid], "", []
        for ext, name in (("txt", "or-pdf"), ("src", "latex")):
            f = os.path.join(MORE, f"{pid}.{ext}")
            if os.path.exists(f):
                x = open(f, encoding="utf-8", errors="replace").read()
                if not x.startswith("__error__"):
                    t += "\n" + x
                    src.append(name)
        if not t.strip():
            continue
        ems = emails_in(t)
        got, left = {}, []
        for e, pos in ems:
            loc = e.split("@")[0]
            ranked = sorted(((score(loc, a["name"]), a) for a in p["authors"] if a["id"] not in got), key=lambda x: -x[0])
            if ranked and ranked[0][0] >= 5 and (len(ranked) == 1 or ranked[0][0] > ranked[1][0]):
                got[ranked[0][1]["id"]] = e
            else:
                left.append(e)
        for e in left:
            guess.setdefault(pid, []).append({"email": e})
        per[pid] = {"src": "+".join(src), "emails": len(ems), "authors": len(p["authors"]), "matched": len(got),
                    "new": sum(1 for a in got if a not in have)}
        for aid, e in got.items():
            a = next(x for x in p["authors"] if x["id"] == aid)
            d = by.setdefault(aid, {"name": a["name"], "emails": {}, "papers": []})
            d["emails"].setdefault(e, "+".join(src))
            if pid not in d["papers"]:
                d["papers"].append(pid)
    save(os.path.join(E, "by_author_more.json"), by)
    save(os.path.join(E, "per_paper_more.json"), per)
    save(os.path.join(E, "unsure_more.json"), guess)
    print(f"match: {len(per)} papers, {len(by)} authors with an email ({sum(1 for a in by if a not in have)} new)", flush=True)


# ---------- Semantic Scholar / OpenAlex / ORCID / GitHub ----------
def s2():
    P = papers()
    out = load(os.path.join(API, "s2.json"), {})       # pid → [{name, s2, homepage, orcid, dblp}]
    ids = [(pid, ("ARXIV:" + p["arxiv"]) if p["arxiv"] else p["s2"]) for pid, p in P.items() if (p["arxiv"] or p["s2"]) and pid not in out]
    print(f"s2: {len(ids)} papers to look up", flush=True)
    f = "authors.authorId,authors.name,authors.homepage,authors.externalIds"
    for i in range(0, len(ids), 400):
        chunk = ids[i:i + 400]
        r = http(f"https://api.semanticscholar.org/graph/v1/paper/batch?fields={f}", data=json.dumps({"ids": [x[1] for x in chunk]}).encode(),
                 headers={"Content-Type": "application/json"}, tries=10)
        if r is None:
            print("s2: batch failed, stopping (rerun later)", flush=True)
            break
        for (pid, _), rec in zip(chunk, r):
            out[pid] = [{"name": a.get("name"), "s2": a.get("authorId"), "homepage": a.get("homepage"),
                         "orcid": ((a.get("externalIds") or {}).get("ORCID")), "dblp": ((a.get("externalIds") or {}).get("DBLP") or [None])[0]}
                        for a in ((rec or {}).get("authors") or [])]
        save(os.path.join(API, "s2.json"), out)
        print(f"s2 {min(i + 400, len(ids))}/{len(ids)}", flush=True)
        time.sleep(3)


def _nt(t):
    return re.sub(r"[^a-z0-9]", "", fold(t or ""))


def openalex():
    P = papers()
    out = load(os.path.join(API, "openalex.json"), {})   # pid → [{name, orcid}] or [] when no title match
    todo = [pid for pid in P if pid not in out]
    print(f"openalex: {len(todo)} papers to look up", flush=True)
    # 11-24: without a key OpenAlex gives each IP a small free daily budget (resets 00:00 UTC) and answers 429 once it
    # is spent: stop at the first 429 and resume next run. OPENALEX_KEY (free key) lifts it.
    key = os.environ.get("OPENALEX_KEY")
    fails = 0
    for i, pid in enumerate(todo):
        t = P[pid]["title"] or ""
        q = re.sub(r"[,:|()\"]", " ", t)
        url = "https://api.openalex.org/works?per_page=5&select=title,authorships&mailto=research@neu.rip&filter=title.search:" + urllib.parse.quote(q)
        if key:
            url += "&api_key=" + urllib.parse.quote(key)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as resp:
                r = json.loads(resp.read())
            fails = 0
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print(f"openalex: 429 (daily budget spent) at {i}/{len(todo)} - stopping, resume after 00:00 UTC", flush=True)
                break
            fails += 1
            r = None
        except Exception:
            fails += 1
            r = None
        if r is None:
            if fails >= 5:
                print("openalex: 5 errors in a row - stopping", flush=True)
                break
            time.sleep(5)
            continue
        hit = next((w for w in r.get("results") or [] if _nt(w.get("title")) == _nt(t)), None)
        out[pid] = [] if not hit else [{"name": (a.get("author") or {}).get("display_name"),
                                        "orcid": ((a.get("author") or {}).get("orcid") or "").rsplit("/", 1)[-1] or None}
                                       for a in hit.get("authorships") or []]
        if i % 100 == 0:
            save(os.path.join(API, "openalex.json"), out)
            print(f"openalex {i}/{len(todo)}", flush=True)
        time.sleep(1)
    save(os.path.join(API, "openalex.json"), out)


def author_ids():
    """author_id → {orcid, s2, dblp, s2_homepage} from S2 + OpenAlex + OpenReview profiles (name fit on the same paper)"""
    P = papers()
    ids = {}
    for f, src in (("s2.json", "s2"), ("openalex.json", "openalex")):
        for pid, rows in load(os.path.join(API, f), {}).items():
            if pid not in P:
                continue
            for r in rows:
                a = pick(r.get("name"), P[pid]["authors"])
                if not a:
                    continue
                d = ids.setdefault(a["id"], {})
                if r.get("orcid"):
                    d.setdefault("orcid", r["orcid"])
                for k in ("s2", "dblp"):
                    if r.get(k):
                        d.setdefault(k, r[k])
                if r.get("homepage"):
                    d.setdefault("s2_homepage", r["homepage"])
    return ids


def add_profile_orcids(ids, om):
    """the ORCIDs people list on their OpenReview profile, added to author_ids()' (S2 / OpenAlex) where these have none.
    orcid() reads these records and accounts() uses them (11-28: accounts() used to see only the S2 / OpenAlex ones, so
    the 18,625 records read from profile links fed no homepage and no account)"""
    for a, link in om.items():
        for _, u in link["prof"].get("links") or []:
            m = re.search(r"orcid\.org/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])", u)
            if m:
                ids.setdefault(a, {}).setdefault("orcid", m.group(1))
    return ids


def orcid():
    ids = add_profile_orcids(author_ids(), or_author_map())
    out = load(os.path.join(API, "orcid.json"), {})    # orcid → {name, urls: [[label, url]], ext: [[type, value, url]]}
    todo = sorted({d["orcid"] for d in ids.values() if d.get("orcid")} - set(out))
    print(f"orcid: {len(todo)} records to read", flush=True)
    for i, o in enumerate(todo):
        r = http(f"https://pub.orcid.org/v3.0/{o}/person", headers={"Accept": "application/json"})
        if r is None:
            out[o] = None
        else:
            nm = ((r.get("name") or {}).get("given-names") or {}).get("value", "") + " " + (((r.get("name") or {}).get("family-name") or {}) or {}).get("value", "")
            urls = [[(u.get("url-name") or ""), (u.get("url") or {}).get("value")] for u in ((r.get("researcher-urls") or {}).get("researcher-url") or [])]
            ext = [[x.get("external-id-type"), x.get("external-id-value"), ((x.get("external-id-url") or {}) or {}).get("value")] for x in ((r.get("external-identifiers") or {}).get("external-identifier") or [])]
            out[o] = {"name": nm.strip(), "urls": [u for u in urls if u[1]], "ext": ext}
        if i % 100 == 0:
            save(os.path.join(API, "orcid.json"), out)
            print(f"orcid {i}/{len(todo)}", flush=True)
        time.sleep(0.5)
    save(os.path.join(API, "orcid.json"), out)


def github():
    acc = accounts(with_github=False)
    out = load(os.path.join(API, "github.json"), {})   # login → {twitter, blog, followers, name, bio, email(None)}
    todo = sorted({h for a in acc.values() for (k, h) in [(k, v["handle"]) for k, v in a.items() if k == "github" and v.get("handle")]} - set(out))
    print(f"github: {len(todo)} accounts to read", flush=True)
    for i, u in enumerate(todo):
        try:
            r = json.loads(subprocess.run(["gh", "api", f"users/{u}"], capture_output=True, text=True, timeout=60).stdout or "null")
        except Exception:
            r = None
        if r and r.get("login"):
            out[u] = {"name": r.get("name"), "twitter": r.get("twitter_username"), "blog": r.get("blog"), "followers": r.get("followers"),
                      "public_repos": r.get("public_repos"), "company": r.get("company")}
        else:
            out[u] = None
        if i % 100 == 0:
            save(os.path.join(API, "github.json"), out)
            print(f"github {i}/{len(todo)}", flush=True)
        time.sleep(0.8)
    save(os.path.join(API, "github.json"), out)


# ---------- homepages found after the handoff (ORCID / GitHub blog / S2) ----------
def _deobf(t):
    import html as _h
    t = _h.unescape(t)
    t = re.sub(r"\s*\[\s*at\s*\]\s*|\s*\(\s*at\s*\)\s*|\s*\{\s*at\s*\}\s*|\s+at\s+(?=[\w-]+\s*(?:\[?dot\]?|\.))", "@", t, flags=re.I)
    return re.sub(r"\s*\[\s*dot\s*\]\s*|\s*\(\s*dot\s*\)\s*|\s*\{\s*dot\s*\}\s*", ".", t, flags=re.I)


def homepages():
    """hp_read.py's rules for homepages no OpenReview profile led to: 1 page/s, 15 s timeout, 600 KB per page;
    addresses kept as `fit` only when the local part fits the name (score >= 5); social links by openreview/social.py.
    Writes api/hp_more.jsonl (one line per author, keyed by author_id). Resumable."""
    sys.path.insert(0, OR)
    from social import social_links
    out = os.path.join(API, "hp_more.jsonl")
    done = {r["author_id"] for r in jsonl(out)}
    read_via_or = {r.get("id") for f in ("hp_emails.jsonl", "hp_social.jsonl") for r in jsonl(os.path.join(OR, f))}
    om = or_author_map()
    names = {a["id"]: a["name"] for p in papers().values() for a in p["authors"]}
    todo = []
    for aid, a in accounts().items():
        h = a.get("homepage")
        if not h or aid in done or (aid in om and om[aid]["profile"] in read_via_or):
            continue
        todo.append((aid, h["url"], h["conf"], h["src"]))
    print(f"homepages: {len(todo)} to read", flush=True)
    n = fit_n = fail = 0
    for aid, u, conf, src in todo:
        rec = {"author_id": aid, "name": names.get(aid), "url": u, "url_conf": conf, "url_src": src}
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (research; polite crawl)"})
            b = urllib.request.urlopen(req, timeout=15).read(600000).decode("utf-8", "ignore")
            t = _deobf(re.sub(r"<[^>]+>", " ", b))
            ems = {e.lower() for e, _ in emails_in(t)} | {m.lower() for m in re.findall(r"mailto:([\w.+-]+@[\w.-]+\.\w+)", b)}
            rec["all"] = sorted(ems)
            rec["fit"] = sorted(e for e in ems if score(e.split("@")[0], rec["name"] or "") >= 5)
            rec["social"] = social_links(b, rec["name"] or "")
        except Exception as e:
            rec["error"] = str(e)[:120]
            fail += 1
        with open(out, "a") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        n += 1
        fit_n += bool(rec.get("fit"))
        if n % 50 == 0:
            print({"read": n, "with_fit": fit_n, "fail": fail}, flush=True)
        time.sleep(1.0)
    print({"homepages_done": True, "read": n, "with_fit": fit_n, "fail": fail}, flush=True)


# ---------- accounts ----------
PLAT = [("x", r"(?:^|\.)(?:x|twitter)\.com$", r"^/(?:#!/)?@?([A-Za-z0-9_]{1,15})/?$"),
        ("linkedin", r"(?:^|\.)linkedin\.com$", r"^/in/([^/?#]+)"),
        ("github", r"^github\.com$", r"^/([A-Za-z0-9-]{1,39})/?$"),
        ("scholar", r"^scholar\.google\.", r"^/citations"),
        ("huggingface", r"^huggingface\.co$", r"^/([A-Za-z0-9_.-]+)/?$"),
        ("bluesky", r"^bsky\.app$", r"^/profile/([^/?#]+)"),
        ("orcid", r"(?:^|\.)orcid\.org$", r"^/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])"),
        ("dblp", r"^dblp\.(?:org|uni-trier\.de)$", r"^/pid/"),
        ("s2", r"semanticscholar\.org$", r"^/author/")]
NOT_HANDLES = {"login", "share", "intent", "home", "search", "about", "orgs", "sponsors", "topics", "features", "settings", "explore", "i", "hashtag"}


def classify(url):
    """url → (platform, handle-or-None) or (None, None); github.io and other sites → ('homepage', None) by the caller"""
    try:
        u = urllib.parse.urlparse(url.strip())
    except Exception:
        return None, None
    host = _rp(_rp((u.hostname or "").lower(), "www."), "m.")
    for k, hre, pre in PLAT:
        if re.search(hre, host):
            m = re.search(pre, u.path or "/")
            if not m:
                return (k, None) if k in ("scholar",) else (None, None)
            h = m.group(1) if m.groups() else None
            if h and h.lower() in NOT_HANDLES:
                return None, None
            if k == "scholar":
                q = urllib.parse.parse_qs(u.query).get("user")
                h = q[0] if q else None
                if not h:
                    return None, None
            return k, h
    return None, None


def or_author_map():
    """author_id → {"profile": id, "prof": record} — the CSV's mapping first, then name fit on the profile's paper"""
    P = papers()
    profs = {r["id"]: r for r in jsonl(os.path.join(OR, "profiles.jsonl"))}
    m = {}
    for r in csv.DictReader(open(os.path.join(PR, "progress_author.csv"), encoding="utf-8-sig")):
        if r["openreview_profile"] in profs:
            m[r["author_id"]] = {"profile": r["openreview_profile"], "prof": profs[r["openreview_profile"]]}
    taken = {v["profile"] for v in m.values()}
    for pid_, rec in profs.items():
        if pid_ in taken or str(rec.get("pid")) not in P:
            continue
        nm = rec.get("name") or re.sub(r"\d+$", "", pid_.lstrip("~")).replace("_", " ")
        a = pick(nm, P[str(rec["pid"])]["authors"])
        if a and a["id"] not in m:
            m[a["id"]] = {"profile": pid_, "prof": rec}
    return m


def accounts(with_github=True):
    """author_id → {platform: {url, handle, conf, src}}; verified beats likely, the first source of each level is kept"""
    P = papers()
    out = {}
    def put(aid, url, conf, src, name=None, k=None, h=None):
        if not url:
            return
        if k is None:
            k, h = classify(url)
        if k is None:
            return
        if k in ("x", "github", "huggingface", "bluesky", "linkedin") and conf == "verified" and name and src.startswith("homepage") and h:
            conf = "verified" if score(re.sub(r"[^a-z0-9]", "", h.lower()), name) >= 5 else "likely"
        cur = out.setdefault(aid, {}).get(k)
        if cur is None or (cur["conf"] == "likely" and conf == "verified"):
            out[aid][k] = {"url": url, "handle": h, "conf": conf, "src": src}

    def put_home(aid, url, conf, src):
        if url and re.match(r"https?://", url) and classify(url)[0] is None:
            cur = out.setdefault(aid, {}).get("homepage")
            if cur is None or (cur["conf"] == "likely" and conf == "verified"):
                out[aid]["homepage"] = {"url": url, "handle": None, "conf": conf, "src": src}

    names = {a["id"]: a["name"] for p in P.values() for a in p["authors"]}
    om = or_author_map()
    prof2a = {v["profile"]: a for a, v in om.items()}
    # 1. OpenReview Personal Links (the person filled them in): kind by the address, not the label (11-23: GitHub / X
    #    have no label of their own on OpenReview, people put them under Homepage)
    for aid, v in om.items():
        for label, u in v["prof"].get("links") or []:
            if label == "Homepage" and classify(u)[0] is None:
                put_home(aid, u, "verified", "openreview")
            else:
                put(aid, u, "verified", "openreview")
    # 2. their homepage (read by hp_read / hp_social): conf own → verified, likely stays likely
    for f in ("hp_social.jsonl", "hp_emails.jsonl"):
        for r in jsonl(os.path.join(OR, f)):
            aid = prof2a.get(r.get("id"))
            if not aid:
                continue
            for k, s in (r.get("social") or {}).items():
                put(aid, s.get("url"), "verified" if s.get("conf") == "own" else "likely", "homepage", names.get(aid))
    # 2b. homepages found after the handoff (api/hp_more.jsonl): a page only "theirs" when the address itself is
    #     verified (ORCID / their GitHub); from an S2 guess everything on it stays likely
    for r in jsonl(os.path.join(API, "hp_more.jsonl")):
        aid = r["author_id"]
        for k, s in (r.get("social") or {}).items():
            own = s.get("conf") == "own" and r.get("url_conf") == "verified"
            put(aid, s.get("url"), "verified" if own else "likely", "homepage", names.get(aid))
    # 3. ORCID record (self-entered)
    ids = add_profile_orcids(author_ids(), om)
    orc = load(os.path.join(API, "orcid.json"), {})
    for aid, d in ids.items():
        o = d.get("orcid")
        if o:
            put(aid, f"https://orcid.org/{o}", "verified" if orc.get(o) and same_name(orc[o]["name"], names.get(aid, "")) else "likely",
                "orcid" if orc.get(o) else "s2/openalex", k="orcid", h=o)
        rec = orc.get(o) if o else None
        if rec and same_name(rec["name"], names.get(aid, "")):
            for _, u in rec["urls"]:
                if classify(u)[0]:
                    put(aid, u, "verified", "orcid")
                else:
                    put_home(aid, u, "verified", "orcid")
        if d.get("s2"):
            put(aid, f"https://www.semanticscholar.org/author/{d['s2']}", "likely", "s2", k="s2", h=d["s2"])
        if d.get("s2_homepage"):
            put_home(aid, d["s2_homepage"], "likely", "s2")
    # 4. a verified GitHub account's own twitter / blog fields
    if with_github:
        gh = load(os.path.join(API, "github.json"), {})
        for aid, a in out.items():
            g = a.get("github")
            r = gh.get(g["handle"]) if g and g.get("handle") else None
            if r and g["conf"] == "verified":
                if r.get("twitter"):
                    put(aid, f"https://x.com/{r['twitter']}", "verified", "github", k="x", h=r["twitter"])
                if r.get("blog"):
                    b = r["blog"] if r["blog"].startswith("http") else "https://" + r["blog"]
                    if classify(b)[0]:
                        put(aid, b, "verified", "github")
                    else:
                        put_home(aid, b, "verified", "github")
                a["github"]["followers"] = r.get("followers")
    return out


# ---------- build ----------
GLUE = re.compile(r"^(?:corresponding|correspondence|contributions?|authors?|e-?mails?|contact|addresses|address|mail|to)[._-]?")


def unglue(e, name):
    """PDF text loses spaces, so "Corresponding author: dcyang@…" reads as "authordcyang@…" and "to: gorlanski@…"
    as "togorlanski@…" (11-24). Drop such a leading word when what is left fits the name at least as well; a name that
    starts that way (Tolomei, Atefeh) fits worse without it and is kept."""
    loc, _, dom = e.partition("@")
    m = GLUE.match(loc)
    if not m or not dom or len(loc) - m.end() < 2:
        return e
    rest = loc[m.end():]
    return rest + "@" + dom if score(rest, name) >= max(score(loc, name), 5) else e


def build():
    P = papers()
    base = {r["author_id"]: r for r in csv.DictReader(open(os.path.join(PR, "progress_author.csv"), encoding="utf-8-sig"))}
    by = load(os.path.join(E, "by_author.json"), {})
    more = load(os.path.join(E, "by_author_more.json"), {})
    pp = load(os.path.join(E, "per_paper.json"), {})
    ppm = load(os.path.join(E, "per_paper_more.json"), {})
    pdone = load(os.path.join(OR, "papers_done.json"), {})
    # 11-27: the API round (qi/api_profiles.mjs) read the author profiles of every paper of both tracks in one go, so a
    # paper whose forum is in api_papers.json has had its OpenReview step, like a paper of the page round (papers_done)
    api_forums = {p["id"] for p in load(os.path.join(OR, "api_papers.json"), [])}

    def or_read(pid):
        return str(pid) in pdone or (P.get(str(pid)) or {}).get("forum") in api_forums
    pdf_done = load(os.path.join(OR, "pdf_done.json"), {})
    latex_done = load(os.path.join(E, "latex_done.json"), {})
    om = or_author_map()
    hp = {}
    for f in ("hp_emails.jsonl", "hp_social.jsonl"):
        for r in jsonl(os.path.join(OR, f)):
            d = hp.setdefault(r["id"], {})
            for k in ("url", "fit", "all", "error", "social"):
                if r.get(k) is not None:
                    d.setdefault(k, r[k])
    acc = accounts()
    hp_more = {r["author_id"]: r for r in jsonl(os.path.join(API, "hp_more.jsonl"))}
    people = {}
    for pid, p in P.items():
        for a in p["authors"]:
            people.setdefault(a["id"], {"name": a["name"], "inst": a["inst"], "papers": []})["papers"].append(pid)
    rows, contacts = [], []
    for aid in sorted(set(people) | set(base), key=lambda x: (len(x), x)):
        b, pe = base.get(aid, {}), people.get(aid, {"name": base.get(aid, {}).get("name"), "inst": "", "papers": []})
        prof = om.get(aid)
        h = hp.get(prof["profile"], {}) if prof else {}
        ems, srcs = {}, set()
        for e in (by.get(aid) or {}).get("emails", {}):
            ems.setdefault(e, set()).add("arxiv-pdf")
        for e, s in (more.get(aid) or {}).get("emails", {}).items():
            for x in s.split("+"):
                ems.setdefault(e, set()).add(x)
        for e in h.get("fit") or []:
            ems.setdefault(e, set()).add("homepage")
        hm = hp_more.get(aid) or {}
        for e in hm.get("fit") or []:
            ems.setdefault(e, set()).add("homepage")
        if hm and not h:
            h = {"error": hm["error"]} if hm.get("error") else {"fit": hm.get("fit")}
        fixed = {}
        for e, s in ems.items():
            fixed.setdefault(unglue(e, pe["name"] or ""), set()).update(s)
        ems = fixed
        for s in ems.values():
            srcs |= s
        # the baseline knew of homepage emails this machine may not map (profile ↔ author by name): keep its flag
        email_found = "yes" if ems or b.get("email_found") == "yes" else ""
        if not ems and b.get("email_source"):
            srcs |= set(b["email_source"].split("+"))
        a_acc = acc.get(aid, {})
        own = sorted(k for k, v in a_acc.items() if v["conf"] == "verified" and k not in ("homepage", "orcid", "dblp", "s2"))
        likely = sorted(k for k, v in a_acc.items() if v["conf"] == "likely" and k not in ("homepage", "orcid", "dblp", "s2"))
        papers_ = pe["papers"]
        read_ax = any(x in pp for x in papers_)
        read_or = any(pdf_done.get(x) == "ok" for x in papers_)
        unread = [x for x in papers_ if x not in pp and pdf_done.get(x) != "ok"]
        latex_open = [x for x in papers_ if x in pp and (pp[x].get("arxiv")) and x not in latex_done]
        or_done = any(or_read(x) for x in papers_) or b.get("openreview_paper_done") == "yes"
        hp_url = (prof and next((u for l, u in prof["prof"].get("links") or [] if l == "Homepage"), None)) or None
        home = a_acc.get("homepage", {}).get("url") or hp_url
        hp_read = ("error" if h.get("error") else "yes") if h else b.get("homepage_read", "")
        if email_found:
            nxt = "done (e-mail)" if own else "done (e-mail); social: find homepage"
        elif unread and any(P[x]["forum"] for x in unread):
            nxt = "read OpenReview final PDF (paper not on arXiv)"
        # 11-24: the LaTeX source is no longer a step: 876 sources read gave 677 addresses, 2 of them not already in the
        # PDF (papers that print only the corresponding author's address do the same in their source); round stopped
        elif not or_done:
            nxt = "OpenReview profile → homepage"
        elif home and not h:
            nxt = "read homepage"
        else:
            nxt = "no free source left (paid lookup is Yi's call)"
        inst = EMAIL.sub("", pe["inst"] or b.get("institution") or "").strip(" ,;")   # 4 rows carried an address here
        rows.append({"author_id": aid, "name": pe["name"], "institution": inst, "venue": b.get("venue", ""), "papers": len(papers_) or b.get("papers", ""),
                     "paper_on_arxiv_read": "yes" if read_ax else "", "paper_or_pdf_read": "yes" if read_or else "",
                     "latex_read": "yes" if any(x in latex_done for x in papers_) else "",
                     "email_found": email_found, "email_source": "+".join(sorted(srcs)),
                     "openreview_paper_done": "yes" if or_done else "", "openreview_profile": prof["profile"] if prof else b.get("openreview_profile", ""),
                     "homepage_linked": "yes" if home else "", "homepage_read": hp_read,
                     "homepage_email": "yes" if h.get("fit") else b.get("homepage_email", ""),
                     "own_social": " ".join(own), "likely_social": " ".join(likely),
                     "portal_cv": b.get("portal_cv", ""), "next_step": nxt})
        c = {"author_id": aid, "name": pe["name"], "institution": inst, "emails": " ".join(sorted(ems)),
             "email_sources": " ".join(f"{e}<{'+'.join(sorted(s))}>" for e, s in sorted(ems.items()))}
        for k in ("homepage", "x", "linkedin", "github", "scholar", "huggingface", "bluesky", "orcid"):
            v = a_acc.get(k)
            c[k] = f"{v['url']} [{v['conf']}:{v['src']}]" if v else ""
        c["github_followers"] = (a_acc.get("github") or {}).get("followers") or ""
        contacts.append(c)

    def wcsv(name, rs):
        with open(os.path.join(PR, name), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(rs[0]))
            w.writeheader()
            w.writerows(rs)
    wcsv("progress_author_new.csv", rows)
    wcsv("author_contacts.csv", contacts)
    os.chmod(os.path.join(PR, "author_contacts.csv"), 0o600)
    # progress_cv: frozen (the CV files are not on this machine)
    cv = list(csv.DictReader(open(os.path.join(PR, "progress_cv.csv"), encoding="utf-8-sig")))
    wcsv("progress_cv_new.csv", cv)
    # or_profile / or_homepage / pdf_paper: no addresses, email domains only; GitHub / X by address (were always empty).
    # A few self-listed links carry an address in the path or query (11-28: 5 of 36,525 profiles): left empty in these
    # D1 copies, kept in author_contacts.csv; d1() would otherwise refuse the whole table.
    def nomail(u):
        return "" if u and EMAIL.search(u) else u
    prof_rows = []
    for r in jsonl(os.path.join(OR, "profiles.jsonl")):
        k = {}
        for label, u in r.get("links") or []:
            kind = classify(u)[0] or ("homepage" if label == "Homepage" else None)
            if kind and kind not in k:
                k[kind] = u
        doms = sorted(set(re.findall(r"@([\w.-]+)", r.get("emails") or "")))
        prof_rows.append({"id": r["id"], "name": r.get("name"), "headline": r.get("headline"), "pid": r.get("pid"),
                          **{x: nomail(k.get(x, "")) for x in ("homepage", "scholar", "linkedin", "github", "x", "dblp", "orcid", "s2")},
                          "email_domains": " ".join(doms), "n_links": len(r.get("links") or [])})
    wcsv("or_profile.csv", prof_rows)
    hrows = []
    for pid_, d in hp.items():
        soc = d.get("social") or {}
        hrows.append({"id": pid_, "url": nomail(d.get("url")), "read": "error" if d.get("error") else "yes", "n_emails": len(d.get("all") or []),
                      "n_fit_emails": len(d.get("fit") or []), "social": json.dumps({k: nomail(v.get("url")) for k, v in soc.items()}),
                      "own_social": " ".join(sorted(k for k, v in soc.items() if v.get("conf") == "own"))})
    wcsv("or_homepage.csv", hrows)
    prow = []
    for pid, d in pp.items():
        m = ppm.get(pid) or {}
        prow.append({"paper_id": pid, "arxiv": d.get("arxiv"), "n_emails": len(d.get("emails") or []), "n_authors": d.get("authors"),
                     "n_matched": d.get("matched"), "n_unmatched": len(d.get("unmatched") or []), "or_done": "yes" if or_read(pid) else "",
                     "latex": latex_done.get(pid, ""), "n_matched_more": m.get("matched", 0)})
    for pid, st in pdf_done.items():
        if pid not in pp:
            m = ppm.get(pid) or {}
            prow.append({"paper_id": pid, "arxiv": "", "n_emails": m.get("emails", 0), "n_authors": len(P.get(pid, {}).get("authors", [])),
                         "n_matched": 0, "n_unmatched": 0, "or_done": "yes" if or_read(pid) else "", "latex": "or-pdf:" + st, "n_matched_more": m.get("matched", 0)})
    wcsv("pdf_paper.csv", prow)
    from collections import Counter
    rep = {"authors": len(rows), "with_email": sum(1 for r in rows if r["email_found"]),
           "email_sources": Counter(s for r in rows for s in r["email_source"].split("+") if s),
           "next_step": Counter(r["next_step"] for r in rows),
           "verified_accounts": Counter(k for r in rows for k in r["own_social"].split()),
           "authors_with_verified_social": sum(1 for r in rows if r["own_social"]),
           "likely_accounts": Counter(k for r in rows for k in r["likely_social"].split()),
           "or_profiles": len(prof_rows), "pdf_paper_rows": len(prow)}
    save(os.path.join(PR, "report.json"), rep)
    print(json.dumps(rep, ensure_ascii=False, indent=1), flush=True)


# ---------- D1 ----------
# 11-24 split with the previous owner: his hourly job wrote the five unprefixed tables while qi's copies went to
# qi_-prefixed tables, so neither overwrote the other. 11-28: both rounds are done and merged here (qi: "无前缀表统一成合并后
# 的结果"), so this writes the unprefixed set again, as main's copy of this script does; the baseline is progress/d1_last/.
# His hourly job must stay off, or the two would overwrite each other again. D1_PREFIX=qi_ writes the old qi_ set.
D1_PREFIX = os.environ.get("D1_PREFIX", "")
D1_TABLES = {D1_PREFIX + t: f for t, f in (("progress_author", "progress_author_new.csv"), ("progress_cv", "progress_cv_new.csv"),
             ("or_profile", "or_profile.csv"), ("or_homepage", "or_homepage.csv"), ("pdf_paper", "pdf_paper.csv"))}


def d1():
    """Bring the five research tables in D1 up to date (no email addresses: checked before upload).
    Only rows that changed since the last upload go up (progress/d1_last/), as plain statements in small batches:
    a --file import pauses the whole database, which the live worker also reads. FULL=1 recreates the tables."""
    _d1_sync("instagent-neurips-public-context", D1_TABLES, os.path.join(PR, "d1_last" + ("_" + D1_PREFIX.rstrip("_") if D1_PREFIX else "")),
             emails_allowed=False)


# 11-28, qi: "新建 author_contact 表，把邮箱传上去，按 author_id 存". The addresses go to D1, never to git, and only to
# instagent-neurips-private-rnd: it is bound to no Worker (public-context is read by neu.rip, the Relay and search.neu.rip).
# Keyed by author_id, unlike contact_email there, which is keyed by name and folds namesakes together.
CONTACT_DB = "instagent-neurips-private-rnd"
CONTACT_TABLES = {"author_contact": "author_contacts.csv"}


def contacts():
    """progress/author_contacts.csv → D1 instagent-neurips-private-rnd.author_contact, one row per author_id, the same
    changed-rows-only upload as d1() (baseline progress/d1_last_private/)."""
    _d1_sync(CONTACT_DB, CONTACT_TABLES, os.path.join(PR, "d1_last_private"), emails_allowed=True)


def _d1_sync(db, tables, last_dir, emails_allowed):
    def q(v):
        return "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"
    if emails_allowed and db != CONTACT_DB:
        sys.exit(f"d1: addresses go only to {CONTACT_DB}, not {db}")
    env = {**os.environ, "CLOUDFLARE_ACCOUNT_ID": "9703892dd87aa43afd6c5ee96cf21c44"}
    def run(stmts):
        r = subprocess.run(["arch", "-arm64", "npx", "-y", "wrangler@4", "d1", "execute", db, "--remote", "--yes", "--command", "\n".join(stmts)],
                           cwd=os.path.expanduser("~"), env=env, capture_output=True, text=True)
        if r.returncode:
            sys.exit("d1: FAILED " + (r.stdout + r.stderr)[-600:])
    os.makedirs(last_dir, exist_ok=True)
    stamp = time.strftime("%Y-%m-%d %H:%M")
    total = 0
    for t, f in tables.items():
        rs = list(csv.DictReader(open(os.path.join(PR, f), encoding="utf-8-sig")))
        bad = [] if emails_allowed else [r for r in rs if any(EMAIL.search(v or "") for v in r.values())]
        if bad:
            sys.exit(f"d1: {t} has {len(bad)} rows with an email address, not uploading")
        cols = list(rs[0])
        key = cols[0]
        lp = os.path.join(last_dir, f)
        last = {} if os.environ.get("FULL") or not os.path.exists(lp) else {r[key]: r for r in csv.DictReader(open(lp, encoding="utf-8"))}
        lcols = list(next(iter(last.values()))) if last else None
        if not last or lcols != cols:          # first upload or new columns: recreate the table
            run([f"DROP TABLE IF EXISTS {t};", f"CREATE TABLE {t} ({key} TEXT PRIMARY KEY, " + ", ".join(f"{c} TEXT" for c in cols[1:]) + ", updated TEXT);"])
            last = {}
        changed = [r for r in rs if last.get(r[key]) != r]
        gone = [k for k in last if k not in {r[key] for r in rs}]
        stmts, size = [], 0
        for r in changed:
            s = f"INSERT OR REPLACE INTO {t} ({','.join(cols)},updated) VALUES (" + ",".join(q(r[c]) for c in cols) + f",'{stamp}');"
            if size + len(s) > 90_000:
                run(stmts); stmts, size = [], 0
            stmts.append(s); size += len(s)
        for k in gone:
            stmts.append(f"DELETE FROM {t} WHERE {key} = {q(k)};")
        if stmts:
            run(stmts)
        with open(lp, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=cols)
            w.writeheader()
            w.writerows(rs)
        total += len(changed) + len(gone)
        print(f"d1: {t} {len(changed)} rows up, {len(gone)} removed", flush=True)
    print(f"d1: ok, {total} changes", flush=True)


if __name__ == "__main__":
    for st in (sys.argv[1] if len(sys.argv) > 1 else "build").split(","):
        {"pdftodo": pdftodo, "pdftext": pdftext, "latex": latex, "match": match, "s2": s2, "openalex": openalex,
         "orcid": orcid, "github": github, "homepages": homepages, "build": build, "d1": d1, "contacts": contacts}[st]()
