#!/usr/bin/env python3
"""Job-hunter CVs → pre-recorded personal context in our agent format (user 11-19/20).

User: 先做一轮简单的信息录入，不下钻挖掘 cv 里的链接，只到这一层 · 把他们的个人上下文先预录（就是我们已有的服务）· 用 sonnet 5.5.
Plan doc (规划-1119-1126/抽取器方案): CV → text → one model call → merge with the paper index → pre-built bot, unclaimed.

Stages (resumable, data in pool/cvs/, never on the shared page):
  unzip    portal zip (job-hunter-cvs.zip) → cvs/raw/
  text     PDF/DOCX text (all pages, capped) → cvs/txt/<file>.txt
  map      file → person (job-hunter row; author id when merged) → cvs/map.json
  extract  Sonnet 5.5 on Bedrock: only what the CV itself says; links listed, never opened → cvs/out/<file>.json
  build    prebuilt/agents/<h>.json (public material only, PUT ?listed=0) + prebuilt/cv/<h>.json (CV, owner-only, never chunked)
Usage: SSL_CERT_FILE=/etc/ssl/cert.pem python3 cv_prebuild.py unzip,text,map,extract,build [--limit N] [--workers 8]
"""
import concurrent.futures as cf, glob, hashlib, io, json, os, re, sys, unicodedata, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "cvs")
ZIP = os.path.expanduser("~/Desktop/NeurIPS 2026/neurips-portal/job-hunter-cvs.zip")
for sub in ("raw", "txt", "out"):
    os.makedirs(os.path.join(D, sub), exist_ok=True)
args = sys.argv[1:]
LIMIT = int(args[args.index("--limit") + 1]) if "--limit" in args else 0
WORKERS = int(args[args.index("--workers") + 1]) if "--workers" in args else 8
MAXCH = 24000


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s or "") if not unicodedata.combining(c)).lower()


def key(n):
    return " ".join(re.sub(r"[^a-z ]", " ", fold(n)).split())


def scan_partial(path):
    """Complete entries of a zip that may be cut off (no central directory): walk the local file headers in order."""
    import struct, zlib
    b = open(path, "rb").read()
    i, out = 0, []
    while True:
        i = b.find(b"PK\x03\x04", i)
        if i < 0 or i + 30 > len(b):
            break
        _, flag, meth, _, _, _, cs, _, fl, el = struct.unpack("<HHHHHIIIHH", b[i + 4:i + 30])
        name = b[i + 30:i + 30 + fl].decode("utf-8", "replace")
        start = i + 30 + fl + el
        if flag & 8 or cs == 0:
            j = b.find(b"PK\x03\x04", start)
            if j < 0:
                break                      # last entry may be cut: skip
            data = b[start:j]
            k = data.rfind(b"PK\x07\x08")
            data = data[:k] if k >= 0 and len(data) - k in (16, 24) else data[:-12]
        else:
            if start + cs > len(b):
                break
            data, j = b[start:start + cs], start + cs
        try:
            out.append((name, zlib.decompress(data, -15) if meth == 8 else data))
        except Exception:
            pass
        i = j
    return out


def unzip():
    """Full zip if present, else every partial cvs-part-*.zip (each attempt restarts from byte 0, so the largest part wins)."""
    full = ZIP
    parts = sorted(glob.glob(os.path.join(os.path.dirname(ZIP), "cvs-part-*.zip")), key=os.path.getsize, reverse=True)
    if os.path.exists(full):
        with zipfile.ZipFile(full) as z:
            ents = [(n, z.read(n)) for n in z.namelist() if not n.endswith("/")]
    elif parts:
        ents = scan_partial(parts[0])
    else:
        print("no zip yet"); return
    new = 0
    for n, data in ents:
        fn = os.path.basename(n)
        if not fn:
            continue
        dst = os.path.join(D, "raw", fn)
        if not os.path.exists(dst) or os.path.getsize(dst) != len(data):
            open(dst, "wb").write(data); new += 1
    print("entries", len(ents), "new", new, "e.g.", [n for n, _ in ents[:4]])


def text():
    import pypdf
    fs = sorted(glob.glob(os.path.join(D, "raw", "*")))
    done = 0
    for f in fs:
        out = os.path.join(D, "txt", os.path.basename(f) + ".txt")
        if os.path.exists(out):
            continue
        t = ""
        try:
            b = open(f, "rb").read()
            if f.lower().endswith(".pdf") or b[:4] == b"%PDF":
                R = pypdf.PdfReader(io.BytesIO(b))
                t = "\n".join((p.extract_text() or "") for p in R.pages[:8])
            elif f.lower().endswith(".docx"):
                with zipfile.ZipFile(io.BytesIO(b)) as z:
                    x = z.read("word/document.xml").decode("utf-8", "ignore")
                t = re.sub(r"<[^>]+>", " ", re.sub(r"</w:p>", "\n", x))
            else:
                t = b.decode("utf-8", "ignore")
        except Exception as e:
            t = f"__error__ {e}"
        open(out, "w", encoding="utf-8", errors="replace").write(t[:MAXCH])
        done += 1
    print("texts written", done, "of", len(fs))


def jh_rows():
    import openpyxl
    rows = list(openpyxl.load_workbook(os.path.expanduser("~/Desktop/NeurIPS 2026/neurips-2026-job-hunters.xlsx"),
                                       read_only=True).worksheets[0].iter_rows(values_only=True))
    return [dict(zip(rows[0], r)) for r in rows[1:]]


def map_():
    """CV file → job-hunter row: by email or name in the file name, else the email/name printed in the CV."""
    R = jh_rows()
    by_em = {(r["Email"] or "").lower(): r for r in R}
    by_flat = {re.sub(r"[^a-z0-9]", "", e): r for e, r in by_em.items() if e}
    by_nm = {}
    for r in R:
        by_nm.setdefault(key(r["Name"]), []).append(r)
    jh = json.load(open(os.path.join(HERE, "emails", "jobhunters.json")))          # author id → row (merged authors)
    aid_by_em = {v["email"].lower(): k for k, v in jh.items()}
    M, how = {}, {}
    for f in sorted(glob.glob(os.path.join(D, "txt", "*.txt"))):
        fn = os.path.basename(f)[:-4]
        stem = key(re.sub(r"\.(pdf|docx?)$", "", fn, flags=re.I).replace("_", " ").replace("-", " "))
        t = open(f).read()
        r = None
        m0 = re.match(r"(.+?)-NeurIPS-2026", fn)          # portal names files <email without punctuation>-NeurIPS-2026.pdf
        if m0 and m0.group(1).lower() in by_flat:
            r, h = by_flat[m0.group(1).lower()], "file name = email"
        em = None if r else re.search(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", fn)
        if not r and em and em.group(0).lower() in by_em:
            r, h = by_em[em.group(0).lower()], "file name email"
        if not r:
            c = [x for k, x in by_nm.items() if k and k in stem]
            c = [x for xs in c for x in xs]
            if len(c) == 1:
                r, h = c[0], "file name"
        if not r:
            ems = {e.lower() for e in re.findall(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", t)} & set(by_em)
            if len(ems) == 1:
                r, h = by_em[ems.pop()], "email in CV"
        if not r:
            head = key(t[:400])
            c = [x for k, xs in by_nm.items() if len(k) > 6 and k in head for x in xs]
            if len(c) == 1:
                r, h = c[0], "name at top of CV"
        if r:
            e = (r["Email"] or "").lower()
            M[fn] = {"email": r["Email"], "name": r["Name"], "author_id": aid_by_em.get(e), "how": h}
        how[h if r else "unmatched"] = how.get(h if r else "unmatched", 0) + 1
    json.dump(M, open(os.path.join(D, "map.json"), "w"), ensure_ascii=False)
    print("mapped", len(M), how)


SYS = """You read one CV and record only what it says. Never guess, never add outside knowledge, never visit links.
Return JSON only, with these keys (omit a key or use [] when the CV does not say it):
{"name": str, "headline": str (one line: current role + org, in the CV's own terms),
 "current": {"role": str, "org": str, "since": str},
 "education": [{"degree": str, "field": str, "school": str, "start": str, "end": str, "advisor": str}],
 "experience": [{"role": str, "org": str, "start": str, "end": str, "what": str (<=25 words)}],
 "research_areas": [str], "skills": [str] (<=15), "publications_selected": [{"title": str, "venue": str, "year": str}] (<=8),
 "awards": [str] (<=6), "seeking": {"roles": [str], "start": str, "regions": [str], "text": str} (only if the CV states it),
 "graduation_expected": str, "languages": [str], "location": str,
 "links": {"homepage": str, "github": str, "scholar": str, "linkedin": str, "x": str, "openreview": str, "other": [str]},
 "summary": str (2-3 sentences, third person, factual, from the CV only)}"""


def extract():
    from bedrock import ask
    M = json.load(open(os.path.join(D, "map.json")))
    todo = [fn for fn in sorted(glob.glob(os.path.join(D, "txt", "*.txt")))
            if not os.path.exists(os.path.join(D, "out", os.path.basename(fn)[:-4] + ".json"))]
    todo = [f for f in todo if not open(f).read().startswith("__error__") and len(open(f).read().strip()) > 200]
    if LIMIT:
        todo = todo[:LIMIT]
    usage = {"in": 0, "out": 0, "n": 0, "err": 0}

    def one(f):
        fn = os.path.basename(f)[:-4]
        t = open(f).read()
        who = M.get(fn, {}).get("name", "")
        u, last = {}, ""
        for k in range(2):
            try:
                out, u = ask(SYS, f"Registered name: {who}\n\nCV text:\n{t}" + ("\n\nKeep every list short; return complete valid JSON." if k else ""), max_tokens=5000)
                m = re.search(r"\{.*\}", out, re.S)
                d = json.loads(m.group(0))
                break
            except Exception as e:
                last = str(e)[:200]
        else:
            return fn, None, last
        d["_file"] = fn
        json.dump(d, open(os.path.join(D, "out", fn + ".json"), "w"), ensure_ascii=False)
        return fn, u, None

    with cf.ThreadPoolExecutor(WORKERS) as ex:
        for i, (fn, u, err) in enumerate(ex.map(one, todo)):
            if err:
                usage["err"] += 1
                print("ERR", fn, err, flush=True)
            else:
                usage["n"] += 1
                usage["in"] += u.get("input_tokens", 0)
                usage["out"] += u.get("output_tokens", 0)
            if i % 50 == 0:
                print(f"extract {i}/{len(todo)}", usage, flush=True)
    print("extract done", usage)
    json.dump(usage, open(os.path.join(D, "usage-last.json"), "w"))


_ABS = {}


def paper_sources(papers):
    """One source per NeurIPS paper: title, abstract (pubctx/abs, else portal export), programme slot, co-authors."""
    if not _ABS:
        _ABS.update(json.load(open(os.path.join(HERE, "papers_master.json"))))
    out = []
    for i, p in enumerate(papers):
        a = {}
        fa = os.path.join(HERE, "pubctx", "abs", f"{p['pid']}.json")
        if os.path.exists(fa):
            a = json.load(open(fa))
        abstract = (a.get("abstract") or (_ABS.get(p["pid"]) or {}).get("abstract") or "").strip()
        slot = " · ".join(x for x in (p.get("session"), (p.get("start") or "").replace("T", " "), p.get("poster"), p.get("room")) if x)
        co = ", ".join(p.get("coauthors", []))
        text = "\n\n".join(x for x in (p["title"], abstract, f"NeurIPS 2026 · {slot}" if slot else "",
                                          f"Co-authors: {co}" if co else "") if x)
        out.append({"label": "NeurIPS 2026 paper (title + abstract)", "url": p.get("openreview") or p.get("neurips") or "",
                    "id": f"S{i + 1}", "role": "lead" if p.get("pos") == 1 else "author",
                    "author_pos": f"{p.get('pos')}/{p.get('of')}" if p.get("pos") else "", "text": text})
    return out


_PRIVATE = re.compile(r"GPA|\bgrade point|@|\+?\d[\d\s().-]{7,}\d|seeking|looking for|open to|available for|job market", re.I)


def cv_source(r, n):
    """User 11-20 option 1: the professional part of the CV goes into the bot (still unlisted until claimed).
    In: headline, education, experience, research areas, skills, selected publications, awards, summary.
    Out: email, phone, GPA, what they are seeking, links, location, languages."""
    sec = []
    if r.get("headline"):
        sec.append(r["headline"])
    if r.get("education"):
        sec.append("## Education\n" + "\n".join(
            " · ".join(x for x in (e.get("degree"), e.get("field"), e.get("school"),
                                   "–".join(y for y in (e.get("start"), e.get("end")) if y)) if x) for e in r["education"]))
    if r.get("experience"):
        sec.append("## Experience\n" + "\n\n".join(
            " · ".join(x for x in (e.get("role"), e.get("org"), "–".join(y for y in (e.get("start"), e.get("end")) if y)) if x)
            + (f"\n{e['what']}" if e.get("what") and not _PRIVATE.search(e["what"]) else "") for e in r["experience"]))
    if r.get("research_areas"):
        sec.append("## Research areas\n" + ", ".join(r["research_areas"]))
    # skills now go to the knock tags as skill / stack (knock_source), not repeated here
    if r.get("publications_selected"):
        sec.append("## Selected publications\n" + "\n".join(
            " · ".join(str(x) for x in (p.get("title"), p.get("venue"), p.get("year")) if x) for p in r["publications_selected"]))
    if r.get("awards"):
        sec.append("## Awards\n" + "\n".join(r["awards"]))
    summ = re.sub(r"\s*\((?:[^()]*\bGPA\b[^()]*)\)|[,;]?\s*(?:with\s+)?(?:a\s+)?(?:cumulative\s+)?GPA\s*(?:of\s*)?[:\s]*[\d.]+\s*(?:/\s*[\d.]+)?", "", r.get("summary") or "", flags=re.I)
    summ = " ".join(x for x in re.split(r"(?<=[a-z0-9)]{2}[.!?])\s+(?=[A-Z])", summ) if x and not _PRIVATE.search(x))
    if summ:
        sec.append("## Summary\n" + summ)
    if not sec:
        return []
    return [{"label": "CV (NeurIPS 2026 recruiting portal, self-uploaded)", "url": "", "id": f"S{n + 1}", "role": "self",
             "text": "\n\n".join(sec)}]


_CONTACT = re.compile(r"GPA|@|\+?\d[\d\s().-]{7,}\d", re.I)


def _unspace(q):
    """PDF text with letter spacing ("E a r l y  M a r s") back to words ("Early Mars")."""
    w = q.split()
    if w and sum(len(x) == 1 for x in w) > 0.6 * len(w):
        q = re.sub(r"\s{2,}", "\x00", q).replace(" ", "").replace("\x00", " ")
    return q


def knock_source(file, n):
    """User 11-20 (按照现在 knock 的这种维度放): the CV's knock tags (cv_knock.py) in the review page's three kinds, as the
    same source a self-onboarded person gets from andbot-join (aims.js aimsText); q = the CV's own words."""
    f = os.path.join(D, "knock", (file or "") + ".json")
    items = json.load(open(f)).get("items", []) if os.path.exists(f) else []
    items = [dict(x, q=_unspace(x["q"])) for x in items if not _CONTACT.search(x["t"] + " " + x["q"])]
    if not items:
        return [], []
    aims = [{"id": "a%d" % (i + 1), "k": x["k"], "t": x["t"], "q": x["q"], "src": "docs"} for i, x in enumerate(items)]
    def g(k):
        return "\n".join('- %s　Their words: "%s"' % (x["t"], x["q"]) for x in aims if x["k"] == k)
    parts = ["What their CV says they want this time, what they are into, what they can do, the tools they use, what they like to eat, drink and play. Not yet confirmed by them."]
    for k, h in (("intent", "This time"), ("interest", "Interests"), ("skill", "Skills"), ("stack", "Stack"), ("taste", "Taste")):
        if g(k):
            parts.append("## %s\n%s" % (h, g(k)))
    return [{"label": "This time, interests, skills and stack (from their CV, not yet confirmed)", "url": "", "id": "S%d" % (n + 1), "role": "self",
             "text": "\n\n".join(parts)}], aims


def build():
    """Two files per person (11-20, relay read: a CV in sources would reach blurb, summary, directory, search, answers to
    others and identity(); there is no per-source visibility):
      prebuilt/agents/<h>.json  public material only (papers, programme, tags from public/portal-roster facts) → PUT
                                /admin/agent/<h>?listed=0&node=neurips-2026 (built, not findable)
      prebuilt/cv/<h>.json      CV record, owner-only → a separate store the relay never chunks (prep:<h> key 'cv'),
                                shown to the person after claim; never in sources, blurb, directory or matching
    """
    M = json.load(open(os.path.join(D, "map.json")))
    A = {}
    for v in ("atl", "syd", "par"):
        for a in json.load(open(os.path.join(HERE, v, "authors.json"))):
            A.setdefault(str(a["id"]), a)
    ATT = {a["email"].lower(): a for a in json.load(open(os.path.join(HERE, "attendees.json")))}
    for sub in ("agents", "cv"):
        os.makedirs(os.path.join(HERE, "prebuilt", sub), exist_ok=True)
    CITY = {"atl": "Atlanta", "syd": "Sydney", "par": "Paris"}
    # independent review 11-20 (intercontext-d1, cvs/review_1120): files that are not a usable CV of their own (duplicate,
    # empty scan, unreadable, not a CV) are skipped; wrong-person and name-only author links are cut (RELINK)
    RV = os.path.join(D, "review_1120")
    RELINK = json.load(open(os.path.join(RV, "relink.json"))) if os.path.exists(os.path.join(RV, "relink.json")) else {}
    SKIP = set(json.load(open(os.path.join(RV, "exclude.json")))) - set(RELINK) if os.path.exists(os.path.join(RV, "exclude.json")) else set()
    written = set()
    n = 0
    for f in sorted(glob.glob(os.path.join(D, "out", "*.json"))):
        d = json.load(open(f))
        m = M.get(d.get("_file"))
        if not m or d.get("_file") in SKIP:
            continue
        fix = RELINK.get(d.get("_file"), {})
        if fix.get("drop_map_identity"):      # the map's name/e-mail belonged to another registrant: the CV's own name, no e-mail
            m = dict(m, name=d.get("name") or m["name"], email="", author_id=None)
        elif fix.get("drop_author_id"):       # named like an author but not that author (namesake)
            m = dict(m, author_id=None)
        au = A.get(str(m.get("author_id"))) if m.get("author_id") else None
        at = ATT.get((m["email"] or "").lower())
        base = au or at or {}
        # own pattern (-a<author id> / -t<attendee hash>), never equal to an existing bot's handle (plain names, -<digits>)
        handle = re.sub(r"[^a-z0-9]", "", key(m["name"]))[:24] + "-" + ("a" + str(au["id"]) if au else
                 "t" + ((at or {}).get("id") or hashlib.sha1(d["_file"].encode()).hexdigest())[-8:])
        base_, suf_ = handle.rsplit("-", 1)
        base_ = base_ or "cv"                                  # a name with no Latin letters folds to nothing
        handle = base_[: 30 - len(suf_) - 1] + "-" + suf_      # the identity registry takes handles of at most 30 characters
        written.add(handle)
        papers = (au or {}).get("papers", [])
        knock = knock_source(d.get("_file"), len(papers) + 1)
        pub_lines = []
        for p in papers:
            pub_lines.append(f"{p['title']} — NeurIPS 2026, {p.get('session','')} {p.get('start','')} {p.get('poster','')}".strip())
        agent = {"handle": handle, "name": m["name"], "affiliation": base.get("institution") or ((d.get("current") or {}).get("org") or ""),
                 # public half = official programme only; portal roster facts (attending city, job hunting, CV, student) stay in cv/
                 "city": ", ".join(sorted({(p.get("session") or "").split(" ")[0] for p in papers} - {""})),
                 "focus": papers[0]["title"] if papers else (d.get("headline") or ", ".join((d.get("research_areas") or [])[:4])),
                 "links": {"neurips": papers[0]["neurips"]} if papers and papers[0].get("neurips") else {},
                 # same shape as the 108 demo scholars' paper source (pool/agents: label/url/id/role/author_pos, title + abstract)
                 "sources": paper_sources(papers) + cv_source(d, len(papers)) + knock[0],
                 "coauthors": sorted({c for p in papers for c in p.get("coauthors", [])})[:40],
                 "tags": [t for t in base.get("tags", []) if t in ("作者", "一作", "末位作者", "Oral") or t.startswith("论文·")],
                 "author_id": (au or {}).get("id"), "attendee_id": (at or {}).get("id")}
        cv = {"handle": handle, "name": m["name"], "visibility": "owner-only after claim; not in matching, search, cards or answers",
              "source": "NeurIPS 2026 sponsor recruiting portal (self-uploaded CV)", "file": d.get("_file"), "contact": m["email"],
              "record": {k: v for k, v in d.items() if not k.startswith("_")}, "links_unread": True,
              "aims": knock[1],     # pre-filled Knock chips (src docs) for their review page after claim
              "portal": {"tags": base.get("tags", []), "attend": base.get("attend"), "presenting": (at or {}).get("presenting", "")}}
        ef = os.path.join(HERE, "prebuilt", "enrich", handle + ".json")
        if os.path.exists(ef):   # cv_enrich.py: homepage / GitHub / blogs from the links in their own CV (as the demo scholars)
            en = json.load(open(ef))
            agent["sources"] += en["sources"]
            for i, s_ in enumerate(agent["sources"], 1):
                s_["id"] = f"S{i}"
            lk = en.get("links") or {}
            for k in ("homepage", "github", "scholar"):
                if lk.get(k):
                    v = lk[k] if k != "github" or "/" in lk[k] else "github.com/" + lk[k]
                    if k == "scholar" and "scholar.google" not in v:
                        continue
                    agent["links"][k] = v if v.startswith("http") else "https://" + v
            cv["links_unread"] = False
        wf = os.path.join(HERE, "prebuilt", "written", handle + ".json")
        if os.path.exists(wf):   # cv_written.py: abstracts of the papers and pages of the links written in their CV
            agent["sources"] += json.load(open(wf))["sources"]
        for bf in sorted(glob.glob(os.path.join(HERE, "prebuilt", "browser", handle + ".*.json"))):
            # cv_browser_read.mjs: LinkedIn / Scholar / X read signed-in in ego lite, only pages carrying their name
            for pg in json.load(open(bf)).get("pages", []):
                txt = re.sub(r"\+?\d[\d ()-]{8,}\d", " ", re.sub(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", " ", pg["text"]))
                agent["sources"].append({"label": pg["label"], "url": pg["url"], "text": txt[:12000]})
        for i, s_ in enumerate(agent["sources"], 1):
            s_["id"] = f"S{i}"
        json.dump(agent, open(os.path.join(HERE, "prebuilt", "agents", handle + ".json"), "w"), ensure_ascii=False)
        json.dump(cv, open(os.path.join(HERE, "prebuilt", "cv", handle + ".json"), "w"), ensure_ascii=False)
        n += 1
    stale = 0
    for sub in ("agents", "cv"):
        for f in glob.glob(os.path.join(HERE, "prebuilt", sub, "*.json")):
            if os.path.basename(f)[:-5] not in written:
                os.remove(f); stale += 1
    print("prebuilt", n, "skipped", len(SKIP), "relinked", len(RELINK), "stale removed", stale)


if __name__ == "__main__":
    for st in args[0].split(","):
        {"unzip": unzip, "text": text, "map": map_, "extract": extract, "build": build}[st]()
