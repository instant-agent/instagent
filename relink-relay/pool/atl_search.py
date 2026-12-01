#!/usr/bin/env python3
"""Atlanta author pool, search layer: find each person's own pages with Google in the
logged-in Tabbit browser (tabbit-cli), then verify and read them locally.

For every built person (atl/people/*.json) without a homepage:
  query  "<name>" <institution>          (Tabbit, one query every 8–14 s, batches of 15)
  keep   result links by kind: personal / faculty page, LinkedIn, Scholar, X, GitHub, OpenReview
  verify a page counts as theirs only when it names them (first + last name) and also names
         their institution or one of their Atlanta paper titles / co-authors
  read   accepted homepage → sub-pages (about / cv / bio), CV PDF, social links on the page
Stops at the first sign of throttling ("unusual traffic" / /sorry/), never solves a captcha.

Usage: SSL_CERT_FILE=/etc/ssl/cert.pem python3 atl_search.py [--limit N] [--batch 15]
"""
import json, os, random, re, subprocess, sys, time, urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atl_pool import PEOPLE, D, fetch, socials, lines, EDU, CAREER, SUB, tier, strip_html, norm  # noqa: E402

SDIR = os.path.join(D, "search")
os.makedirs(SDIR, exist_ok=True)
CLI = os.path.expanduser("~/.local/bin/tabbit-cli")
GAP = 40000  # ms between Google queries (+0–10 s jitter); 11-11 ~60 queries in 15 min got throttled
SKIP = re.compile(r"google\.|youtube\.|arxiv\.org|semanticscholar|dblp\.|aclanthology|ieeexplore|dl\.acm|springer|"
                  r"sciencedirect|researchgate|neurips\.cc|openreview\.net/(forum|pdf)|proceedings|paperswithcode|"
                  r"huggingface\.co/papers|wikipedia|facebook\.com|instagram\.com|ratemyprofessors|rocketreach|zoominfo|"
                  r"signalhire|contactout|\.pdf($|\?)", re.I)
STOPW = {"university", "institute", "technology", "science", "sciences", "national", "college", "school", "research",
         "laboratory", "department", "center", "centre", "academy", "the", "and", "of", "for", "inc", "at", "group"}

JS = r"""
const Q = %s; const WAIT = %d; const out = [];
for (const q of Q) {
  await page.goto('https://www.google.com/search?hl=en&num=10&q=' + encodeURIComponent(q.q), {waitUntil: 'domcontentloaded', timeout: 30000});
  await page.waitForTimeout(1500);
  const u = page.url();
  const body = (await page.evaluate(() => document.body.innerText)).slice(0, 4000);
  if (u.includes('/sorry/') || /unusual traffic|not a robot/i.test(body)) { out.push({id: q.id, blocked: true}); break; }
  const res = await page.evaluate(() => [...document.querySelectorAll('a h3')].slice(0, 10).map(h => {
    const a = h.closest('a'); const box = a.closest('div.g, div[data-hveid], div.MjjYud') || a.parentElement;
    const sn = box ? (box.querySelector('.VwiC3b, [data-sncf]') || {}).innerText || '' : '';
    return {t: h.innerText, u: a.href, s: sn.slice(0, 300)}; }));
  out.push({id: q.id, q: q.q, res});
  if (Q.length > 1) await page.waitForTimeout(WAIT + Math.floor(Math.random() * 10000));
}
return JSON.stringify(out);
"""


def tabbit(queries, rid):
    js = JS % (json.dumps(queries), GAP)
    r = subprocess.run([CLI, "nodejs", "--task", "atl-search", "--request-id", rid, "--timeout-ms", str(min(180000, 60000 + 16000 * len(queries)))],
                       input=js, capture_output=True, text=True, timeout=120 + 30 * len(queries))
    t = r.stdout
    i = t.find("{")
    d = json.loads(t[i:]) if i >= 0 else {}
    res = d.get("result") or {}
    v = res.get("value")
    if not v and res.get("resourceId"):   # large results are parked as a resource: page through it
        buf, off = "", 0
        while True:
            rr = subprocess.run([CLI, "resource", "--task", "atl-search", "--resource", res["resourceId"], "--offset", str(off),
                                 "--max-bytes", "200000"], capture_output=True, text=True, timeout=60).stdout
            j = json.loads(rr[rr.find("{"):])
            buf += j.get("data", "")
            if j.get("eof") or not j.get("nextOffset"):
                break
            off = j["nextOffset"]
        v = json.loads(buf)
    if not v:
        raise RuntimeError(t[:400] + r.stderr[:300])
    return json.loads(v)


def inst_tokens(s):
    return {w for w in norm(s).split() if len(w) >= 4 and w not in STOPW}


def theirs(p, text):
    """The page names the person (first + last) and their institution, a paper or a co-author."""
    t = norm(text)
    parts = norm(p["name"]).split()
    if len(parts) < 2 or parts[0] not in t or parts[-1] not in t:
        return False
    if inst_tokens(p["affiliation"]) & set(t.split()):
        return True
    for pp in p["papers"]:
        if norm(pp["title"])[:40] in t or any(norm(c).split()[-1:] and norm(c) in t for c in pp["coauthors"][:8]):
            return True
    return False


def kind(u):
    h = urllib.parse.urlparse(u).netloc.lower()
    if "linkedin.com" in h and "/in/" in u:
        return "linkedin"
    if "scholar.google" in h and "user=" in u:
        return "scholar"
    if h in ("x.com", "twitter.com", "www.x.com", "www.twitter.com"):
        return "x"
    if h == "github.com" and len(urllib.parse.urlparse(u).path.strip("/").split("/")) == 1:
        return "github"
    if "openreview.net" in h and "profile?id=" in u:
        return "openreview"
    if re.search(r"alphaxiv\.org/.*@|scholar\.archive|researchr\.org/profile|orkg|exaly\.com|ai2|scholargps", u, re.I):
        return "profile"
    if "orcid.org" in h:
        return "orcid"
    return None if SKIP.search(u) else "page"


def apply(p, res):
    parts = norm(p["name"]).split()
    found = {"search": []}
    named = lambda s: parts and parts[0] in norm(s) and parts[-1] in norm(s)
    pages = []
    for r in res:
        k = kind(r["u"])
        found["search"].append(r)
        if not k:
            continue
        if k == "page":
            pages.append(r)
        elif k == "profile":
            if named(r["t"] + " " + r["s"]) and not any(s["url"] == r["u"] for s in p["sources"]):
                t = strip_html(fetch(r["u"]))
                if len(t) > 200 and theirs(p, t[:20000]):
                    p["links"].setdefault("profile_page", r["u"])
                    p["sources"].append({"label": "Profile page (aggregator)", "url": r["u"], "text": t[:5000]})
        elif k not in p["links"] and named(r["t"] + " " + r["s"]) and (k != "linkedin" or theirs_light(p, r)):
            p["links"][k] = r["u"].split("?")[0] if k != "scholar" else r["u"]
            p["verification"][k] = "Google result titled with their name" + (" + institution in snippet" if k == "linkedin" else "")
    if "homepage" not in p["links"]:
        for r in pages[:4]:
            raw = fetch(r["u"])
            t = strip_html(raw)
            if len(t) > 300 and theirs(p, t[:20000]):
                add_homepage(p, r["u"], raw, t)
                break
    return found


def theirs_light(p, r):
    return bool(inst_tokens(p["affiliation"]) & set(norm(r["t"] + " " + r["s"]).split()))


def add_homepage(p, url, raw, t):
    p["links"]["homepage"] = url
    p["verification"]["homepage"] = "Google result; page names them + their institution / paper / co-author"
    p["sources"].append({"label": "Personal homepage", "url": url, "text": t[:8000]})
    for k, v in socials(raw, p["name"]).items():
        p["links"].setdefault(k, v)
    host = urllib.parse.urlparse(url).netloc
    subs = [urllib.parse.urljoin(url, h) for h, lab in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>', raw, re.S | re.I)
            if SUB.search(h) or SUB.search(strip_html(lab))]
    pdfs = [u for u in subs if re.search(r"\.pdf($|\?)", u, re.I) and re.search(r"cv|resume|vita", u, re.I)]
    for u in [u for u in dict.fromkeys(subs) if urllib.parse.urlparse(u).netloc == host and not u.lower().endswith(".pdf")][:3]:
        st = strip_html(fetch(u))
        if len(st) > 200:
            p["sources"].append({"label": "Homepage page", "url": u, "text": st[:6000]})
    if pdfs:
        try:
            from enrich_pool import pdf_text
            ct = pdf_text(pdfs[0])
            if len(ct) > 300 and norm(p["name"]).split()[-1] in norm(ct):
                p["links"]["cv"] = pdfs[0]
                p["sources"].append({"label": "CV", "url": pdfs[0], "text": ct[:12000]})
        except Exception:
            pass


def main():
    a = sys.argv[1:]
    limit = int(a[a.index("--limit") + 1]) if "--limit" in a else 0
    batch = int(a[a.index("--batch") + 1]) if "--batch" in a else 1
    global GAP
    GAP = int(a[a.index("--gap") + 1]) * 1000 if "--gap" in a else 40000
    files = sorted(os.listdir(PEOPLE))
    if "--ids" in a:
        want = set(json.load(open(a[a.index("--ids") + 1])))
        files = [f for f in files if f[:-5].rsplit("-", 1)[-1] in want]
    todo = []
    for f in files:
        if os.path.exists(os.path.join(SDIR, f)):
            continue
        p = json.load(open(os.path.join(PEOPLE, f)))
        if "homepage" not in p["links"]:
            todo.append(f)
    if limit:
        todo = todo[:limit]
    print(f"{len(todo)} to search", flush=True)
    for k in range(0, len(todo), batch):
        chunk = todo[k:k + batch]
        P = {f: json.load(open(os.path.join(PEOPLE, f))) for f in chunk}
        qs = [{"id": f, "q": f'"{p["name"]}" {p["affiliation"]}'.strip()} for f, p in P.items()]
        try:
            out = tabbit(qs, f"s{int(time.time())}")
            time.sleep(GAP / 1000 + random.random() * 10)   # pacing lives here, outside tabbit's deadline
        except Exception as e:
            print("tabbit error:", repr(e)[:300], flush=True)
            time.sleep(60)
            continue
        for o in out:
            if o.get("blocked"):
                print("Google throttled — stopping. Resume later.", flush=True)
                return
            p = P[o["id"]]
            before = set(p["links"])
            found = apply(p, o["res"])
            own = " \n".join(s["text"] for s in p["sources"])
            p["background"] = {"education": lines(own, EDU, name=p["name"]), "career": lines(own, CAREER, name=p["name"])}
            p["tier"] = tier(p)
            json.dump(p, open(os.path.join(PEOPLE, o["id"]), "w"), ensure_ascii=False, indent=1)
            json.dump(found, open(os.path.join(SDIR, o["id"]), "w"), ensure_ascii=False)
            print(f"{p['tier']} {p['name'][:26]:26} +{','.join(sorted(set(p['links']) - before)) or '-'}", flush=True)


if __name__ == "__main__":
    main()
