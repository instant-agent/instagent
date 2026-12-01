#!/usr/bin/env python3
"""What the listed CV people wrote in their own CV, read in full (user 11-20: 更重要的是 CV 里面他们自己写过的，他没写过的你去搜，
可能价值也不大):
  • every paper under their CV's selected publications → its abstract from OpenAlex (arXiv rate-limits;
    kept only when the title matches and they are among the authors)
  • the other links they wrote: a GitHub repo → its README; any other page (project page, article, DOI) → its text
Skips what the bot already has (NeurIPS paper, cv_enrich sources). E-mails / phone numbers cut.
Output prebuilt/written/<h>.json; publish_enriched.py adds it to the live bot. Usage: python3 cv_written.py [handle ...]"""
import json, os, re, sys, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pool import get, readme, strip_html, norm  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, "prebuilt", *a)
os.makedirs(P("written"), exist_ok=True)
MAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"\+?\d[\d ()-]{8,}\d")
clean = lambda t: PHONE.sub(" ", MAIL.sub(" ", t)).strip()
tok = lambda t: set(norm(t).split())


def arxiv_titles(titles, last):
    qs = []
    for t in titles:
        w = [x for x in norm(t).split() if len(x) > 3][:8]
        if len(w) >= 3:
            qs.append("(" + " AND ".join(f"ti:{x}" for x in w) + ")")
    if not qs:
        return []
    x = get("https://export.arxiv.org/api/query?max_results=40&search_query=" + urllib.parse.quote(" OR ".join(qs)), timeout=40)
    out = []
    for e in re.findall(r"<entry>(.*?)</entry>", x, re.S):
        t = re.sub(r"\s+", " ", re.search(r"<title>(.*?)</title>", e, re.S).group(1)).strip()
        authors = [re.sub(r"\s+", " ", a).strip() for a in re.findall(r"<name>(.*?)</name>", e, re.S)]
        if not any(last in norm(a).split() for a in authors):
            continue
        want = next((w for w in titles if len(tok(w) & tok(t)) / max(1, len(tok(w) | tok(t))) >= 0.8), None)
        if not want:
            continue
        url = re.search(r"<id>(.*?)</id>", e).group(1).replace("http://", "https://")
        url = re.sub(r"v\d+$", "", url)
        summ = re.sub(r"\s+", " ", re.search(r"<summary>(.*?)</summary>", e, re.S).group(1)).strip()
        date = re.search(r"<published>(.*?)</published>", e).group(1)[:10]
        out.append({"label": f"Paper: {t[:80]}", "url": url, "role": "author",
                    "text": f"{t} ({date})\nAuthors: {', '.join(authors[:10])}\n\n{summ}"})
    return out


def openalex(titles, last):
    """OpenAlex (free, no key): one title search each; title must match and they must be an author."""
    out = []
    for t in titles:
        q = urllib.parse.quote(re.sub(r"[,:;!?()\[\]\"']", " ", t)[:200])
        try:
            j = json.loads(get(f"https://api.openalex.org/works?per_page=3&search={q}"
                               "&select=id,doi,title,publication_year,primary_location,authorships,abstract_inverted_index", timeout=30))
        except Exception:
            continue
        for w in j.get("results", []):
            wt = w.get("title") or ""
            if len(tok(wt) & tok(t)) / max(1, len(tok(wt) | tok(t))) < 0.8:
                continue
            authors = [(x.get("author") or {}).get("display_name", "") for x in w.get("authorships") or []]
            if not any(last in norm(a).split() for a in authors):
                continue
            inv = w.get("abstract_inverted_index") or {}
            pos = sorted((i, word) for word, ii in inv.items() for i in ii)
            abstract = " ".join(word for _, word in pos)
            if not abstract:
                break
            venue = ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
            url = (w.get("primary_location") or {}).get("landing_page_url") or w.get("doi") or w["id"]
            out.append({"label": f"Paper: {wt[:80]}", "url": url, "role": "author",
                        "text": f"{wt} ({w.get('publication_year')}{', ' + venue if venue else ''})\nAuthors: {', '.join(authors[:10])}\n\n{abstract}"})
            break
        time.sleep(0.3)
    return out


def crossref(titles, last):
    """Crossref (free, no key): for papers not on arXiv; kept when the title matches, they are an author and there is an abstract."""
    out = []
    for t in titles:
        try:
            j = json.loads(get("https://api.crossref.org/works?rows=3&select=title,abstract,author,DOI,container-title,issued&query.bibliographic="
                               + urllib.parse.quote(t[:250]), timeout=30))
        except Exception:
            continue
        for w in j.get("message", {}).get("items", []):
            wt = " ".join(w.get("title") or [])
            if len(tok(wt) & tok(t)) / max(1, len(tok(wt) | tok(t))) < 0.8:
                continue
            authors = [f"{a.get('given', '')} {a.get('family', '')}".strip() for a in w.get("author") or []]
            if not any(last in norm(a).split() for a in authors) or not w.get("abstract"):
                break
            year = ((w.get("issued") or {}).get("date-parts") or [[""]])[0][0]
            venue = " ".join(w.get("container-title") or [])
            out.append({"label": f"Paper: {wt[:80]}", "url": "https://doi.org/" + w["DOI"], "role": "author",
                        "text": f"{wt} ({year}{', ' + venue if venue else ''})\nAuthors: {', '.join(authors[:10])}\n\n{strip_html(w['abstract'])}"})
            break
        time.sleep(0.5)
    return out


def one(h):
    a = json.load(open(P("agents", h + ".json")))
    rec = json.load(open(P("cv", h + ".json")))["record"]
    last = (norm(a["name"]).split() or [""])[-1]
    have = {s["url"].rstrip("/").split("://")[-1] for s in a["sources"] if s.get("url")}
    ef = P("enrich", h + ".json")
    if os.path.exists(ef):
        have |= {s["url"].rstrip("/").split("://")[-1] for s in json.load(open(ef))["sources"]}
    have_titles = [s["text"][:200] for s in a["sources"] if s["label"].startswith("NeurIPS 2026 paper")]
    new = []

    def add(s):
        k = s["url"].rstrip("/").split("://")[-1]
        if k in have or len(s["text"]) < 300:
            return
        s["text"] = clean(s["text"])[:12000]
        new.append(s)
        have.add(k)

    pubs = [p.get("title") if isinstance(p, dict) else str(p) for p in (rec.get("publications_selected") or [])]
    pubs = [t for t in pubs if t and not any(len(tok(t) & tok(x)) >= 0.8 * len(tok(t)) for x in have_titles)][:10]
    if pubs:
        got = []
        try:   # one arXiv query per person (all titles OR-ed), then Crossref for the rest; OpenAlex's keyless budget runs out
            got = arxiv_titles(pubs, last)
        except Exception as e:
            print(h, "arxiv ERR", repr(e)[:80], flush=True)
        time.sleep(3.5)
        hit = lambda t: any(len(tok(t) & tok(g["label"][7:])) >= 0.8 * max(1, len(tok(g["label"][7:]))) for g in got)
        got += crossref([t for t in pubs if not hit(t)], last)
        for s in got:
            add(s)
    L = rec.get("links") if isinstance(rec.get("links"), dict) else {}
    for u in L.get("other") or []:
        m = re.search(r"(?:https?://)?(?:www\.)?[\w.-]+\.[a-z]{2,}[^\s,;)]*", u)
        if not m or "arxiv.org" in m.group(0) or "linkedin" in m.group(0):
            continue
        url = m.group(0) if m.group(0).startswith("http") else "https://" + m.group(0)
        try:
            g = re.match(r"https?://github\.com/([\w.-]+)/([\w.-]+)", url)
            if g:
                add({"label": f"Repo README: {g.group(2)}", "url": url, "text": readme(f"{g.group(1)}/{g.group(2)}")})
            elif "youtube.com" in url or "youtu.be" in url:
                o = json.loads(get("https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(url)))
                txt = f"{o.get('title')} — video by {o.get('author_name')} (linked in their CV)"
                new.append({"label": f"Video: {o.get('title','')[:80]}", "url": url, "text": txt}) if url not in have else None
            elif not url.lower().endswith(".pdf"):
                raw = get(url, timeout=25, tries=2)
                t = (re.search(r"<title[^>]*>(.*?)</title>", raw, re.S | re.I) or [None, ""])[1]
                if any(len(tok(strip_html(t)) & tok(x["label"][7:])) >= 0.8 * max(1, len(tok(x["label"][7:]))) for x in new if x["label"].startswith("Paper: ")):
                    continue   # the same paper already came in with its abstract
                add({"label": f"Linked in their CV: {strip_html(t)[:70] or urllib.parse.urlparse(url).netloc}", "url": url, "text": strip_html(raw)})
        except Exception:
            pass
    json.dump({"handle": h, "sources": new}, open(P("written", h + ".json"), "w"), ensure_ascii=False, indent=1)
    return len(new)


def main():
    todo = sys.argv[1:] or [h for h in json.load(open(P("pick500.json"))) if not os.path.exists(P("written", h + ".json"))]
    for h in todo:
        try:
            print(h, one(h), flush=True)
        except Exception as e:
            print(h, "ERR", repr(e)[:160], flush=True)


if __name__ == "__main__":
    main()
