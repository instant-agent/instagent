#!/usr/bin/env python3
"""Atlanta author pool, social reach: public follower counts per person → atl/social/<file>.json

  X        known handle (from their homepage / Google) → profile in the logged-in Tabbit (followers, bio, link);
           no handle → X people search "<name>" and keep a cell only when the name matches AND the bio or link
           names their institution / homepage domain ("strong") or says they do AI / ML research ("likely")
  GitHub   followers + stars of own repos (gh api), for the verified GitHub link
  Hugging Face  quicksearch by name, kept only when the full name matches exactly; followers
  Academic citations / h-index come from Semantic Scholar (already in the record) and are kept apart from reach.

Writes to a separate folder, so it can run while atl_search.py rewrites people/*.json.
Stops X at the first rate-limit page; never solves a challenge.
Usage: SSL_CERT_FILE=/etc/ssl/cert.pem python3 atl_social.py --ids atl/sample200.json [--gap 20] [--no-x]
"""
import json, os, random, re, subprocess, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atl_pool import PEOPLE, D, norm  # noqa: E402

SOCDIR = os.path.join(D, "social")
os.makedirs(SOCDIR, exist_ok=True)
CLI = os.path.expanduser("~/.local/bin/tabbit-cli")
AI = re.compile(r"\b(ai|ml|machine learning|deep learning|llms?|nlp|computer vision|robotics|phd|ph\.d|professor|prof\.|"
                r"research(er)?|scientist|reinforcement|neural|neurips|icml|iclr|cvpr|acl|statistic|optimization|data science)\b", re.I)
STOPW = {"university", "institute", "technology", "science", "sciences", "national", "college", "school", "research",
         "laboratory", "department", "center", "centre", "academy", "the", "and", "of", "for", "inc", "at", "group", "labs", "lab"}
ALIAS = {"massachusetts institute of technology": ["mit"], "carnegie mellon university": ["cmu", "carnegiemellon"],
         "university of illinois urbana champaign": ["uiuc", "illinois"], "georgia institute of technology": ["georgiatech", "gatech"],
         "university of california berkeley": ["berkeley", "ucberkeley"], "university of california los angeles": ["ucla"],
         "university of california san diego": ["ucsd"], "university of southern california": ["usc"],
         "university of washington": ["uw", "uwcse"], "university of texas at austin": ["utaustin", "ut austin"]}

JS = r"""
const P = %s; const out = {};
const num = s => { const m = (s || '').replace(/,/g, '').match(/([\d.]+)\s*([KMB]?)/i); if (!m) return null;
  return Math.round(parseFloat(m[1]) * ({k: 1e3, m: 1e6, b: 1e9}[m[2].toLowerCase()] || 1)); };
const txt = async () => await page.evaluate(() => ((document.querySelector('[data-testid="primaryColumn"]') || document.body).innerText || '').slice(0, 3000));
// X's soft error ("Something went wrong. Try reloading.") is retried once after a pause; a real limit stops the run
const limited = async () => { if (/rate limit|try again later|verify you are human|unusual activity/i.test(await txt())) return true;
  if (/something went wrong/i.test(await txt())) { await page.waitForTimeout(15000); await page.reload({timeout: 30000}).catch(() => {});
    await page.waitForTimeout(4000); return /something went wrong|rate limit|try again later/i.test(await txt()); } return false; };
async function profile(h) {
  await page.goto('https://x.com/' + h, {waitUntil: 'domcontentloaded', timeout: 30000});
  await page.waitForSelector('[data-testid="UserName"], [data-testid="emptyState"]', {timeout: 15000}).catch(() => {});
  if (await limited()) return {blocked: true};
  return await page.evaluate(() => { const g = s => (document.querySelector(s) || {}).innerText || '';
    const f = [...document.querySelectorAll('a[href$="/verified_followers"], a[href$="/followers"]')].map(a => a.innerText)[0] || '';
    const fo = [...document.querySelectorAll('a[href$="/following"]')].map(a => a.innerText)[0] || '';
    return {name: g('[data-testid="UserName"]'), bio: g('[data-testid="UserDescription"]'), url: g('[data-testid="UserUrl"]'), followers: f, following: fo,
            verified: !!document.querySelector('[data-testid="UserName"] [data-testid="icon-verified"]')}; });
}
if (P.handle) { const r = await profile(P.handle); if (r.blocked) return JSON.stringify({blocked: true}); out.profile = r; out.profile.followers_n = num(r.followers); }
else {
  await page.goto('https://x.com/search?q=' + encodeURIComponent('"' + P.name + '"') + '&f=user', {waitUntil: 'domcontentloaded', timeout: 30000});
  // the sidebar's "Who to follow" also uses UserCell: wait for and read only the search column
  await page.waitForSelector('[data-testid="primaryColumn"] [data-testid="UserCell"], [data-testid="primaryColumn"] [data-testid="emptyState"]', {timeout: 15000}).catch(() => {});
  if (await limited()) return JSON.stringify({blocked: true});
  out.cells = await page.evaluate(() => [...document.querySelectorAll('[data-testid="primaryColumn"] [data-testid="UserCell"]')].slice(0, 6).map(c => {
    const a = [...c.querySelectorAll('a[href^="/"]')].map(x => x.getAttribute('href')).find(x => /^\/[A-Za-z0-9_]+$/.test(x));
    return {handle: a ? a.slice(1) : '', text: c.innerText.slice(0, 400)}; }));
}
return JSON.stringify(out);
"""


def tabbit(payload, rid):
    r = subprocess.run([CLI, "nodejs", "--task", "atl-x", "--request-id", rid, "--timeout-ms", "75000"],
                       input=JS % json.dumps(payload), capture_output=True, text=True, timeout=150)
    t = r.stdout
    d = json.loads(t[t.find("{"):]) if "{" in t else {}
    v = (d.get("result") or {}).get("value")
    if not v:
        raise RuntimeError((t[:300] + r.stderr[:200]).replace("\n", " "))
    return json.loads(v)


def get(u):
    try:
        return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "relink-atl"}), timeout=20))
    except Exception:
        return None


def inst_tokens(s):
    n = norm(s)
    toks = {w for w in n.split() if len(w) >= 4 and w not in STOPW}
    for k, v in ALIAS.items():
        if k in n:
            toks |= set(v)
    return toks


def name_match(name, text):
    parts = norm(name).split()
    t = norm(text)
    return len(parts) >= 2 and parts[0] in t and parts[-1] in t


def judge_x(p, prof, handle_known):
    """How sure we are this X account is theirs."""
    if handle_known:
        return "from their own page"
    blob = norm(prof.get("bio", "") + " " + prof.get("url", ""))
    hp = urllib.parse.urlparse(p["links"].get("homepage", "")).netloc.lower().replace("www.", "")
    if hp and hp.split(".")[0] in blob.replace(" ", ""):
        return "strong: bio links their homepage"
    if inst_tokens(p["affiliation"]) & set(blob.split()) or any(a in blob.replace(" ", "") for a in inst_tokens(p["affiliation"]) if len(a) <= 6):
        return "strong: bio names their institution"
    if AI.search(prof.get("bio", "")):
        return "likely: name matches, bio says AI / research"
    return None


def x_layer(p, rid):
    h = re.sub(r"^https?://(www\.)?(x|twitter)\.com/", "", p["links"].get("x", "")).strip("/").split("/")[0].split("?")[0]
    if h:
        r = tabbit({"handle": h}, rid)
        if r.get("blocked"):
            return "blocked"
        pr = r.get("profile") or {}
        return {"handle": h, "followers": pr.get("followers_n"), "bio": pr.get("bio", "")[:300], "url": pr.get("url", ""),
                "verified_badge": pr.get("verified"), "match": judge_x(p, pr, True)} if pr.get("followers_n") is not None else None
    r = tabbit({"name": p["name"]}, rid)
    if r.get("blocked"):
        return "blocked"
    for c in r.get("cells", []):
        if not c["handle"] or not name_match(p["name"], c["text"].split("\n")[0]):
            continue
        bio = "\n".join(c["text"].split("\n")[3:])
        m = judge_x(p, {"bio": bio}, False)
        if m:
            time.sleep(6 + random.random() * 4)
            r2 = tabbit({"handle": c["handle"]}, rid + "p")
            if r2.get("blocked"):
                return "blocked"
            pr = r2.get("profile") or {}
            m2 = judge_x(p, pr, False) or m
            if pr.get("followers_n") is not None:
                return {"handle": c["handle"], "followers": pr["followers_n"], "bio": pr.get("bio", "")[:300], "url": pr.get("url", ""),
                        "verified_badge": pr.get("verified"), "match": m2 + " (found by X people search)"}
    return None


def github(p):
    u = p["links"].get("github", "")
    h = urllib.parse.urlparse(u).path.strip("/").split("/")[0] if u else ""
    if not h:
        return None
    r = subprocess.run(["gh", "api", f"users/{h}"], capture_output=True, text=True, timeout=30)
    try:
        d = json.loads(r.stdout)
    except Exception:
        return None
    stars = 0
    r2 = subprocess.run(["gh", "api", f"users/{h}/repos?per_page=100&type=owner", "--jq", "[.[].stargazers_count]|add"],
                        capture_output=True, text=True, timeout=30)
    try:
        stars = int(r2.stdout.strip() or 0)
    except ValueError:
        pass
    return {"handle": h, "followers": d.get("followers"), "own_repo_stars": stars}


def hf(p):
    d = get("https://huggingface.co/api/quicksearch?type=user&q=" + urllib.parse.quote(p["name"]))
    for u in (d or {}).get("users", [])[:5]:
        if norm(u.get("fullname", "")) == norm(p["name"]):
            o = get(f"https://huggingface.co/api/users/{u['user']}/overview") or {}
            return {"handle": u["user"], "followers": o.get("numFollowers"), "models": o.get("numModels"),
                    "match": "name only, unverified — not counted in reach"}
    return None


def academic(p):
    s = p.get("s2") or {}
    return {"citations": s.get("citationCount"), "h": s.get("hIndex"), "papers": s.get("paperCount")}


def main():
    a = sys.argv[1:]
    gap = int(a[a.index("--gap") + 1]) if "--gap" in a else 20
    files = sorted(os.listdir(PEOPLE))
    if "--ids" in a:
        want = set(json.load(open(a[a.index("--ids") + 1])))
        files = [f for f in files if f[:-5].rsplit("-", 1)[-1] in want]
    def stale(f):   # Google later found their X link on their own page: measure again
        q = os.path.join(SOCDIR, f)
        if not os.path.exists(q):
            return True
        s = json.load(open(q))
        return "--refresh-x" in a and "x" in json.load(open(os.path.join(PEOPLE, f)))["links"] and (s.get("x") or {}).get("match") != "from their own page"
    todo = [f for f in files if stale(f)]
    print(f"{len(todo)} to measure", flush=True)
    x_on = "--no-x" not in a
    for i, f in enumerate(todo, 1):
        p = json.load(open(os.path.join(PEOPLE, f)))
        rec = {"name": p["name"], "affiliation": p["affiliation"], "github": github(p), "hf": hf(p), "academic": academic(p)}
        if x_on:
            try:
                x = x_layer(p, f"x{int(time.time())}{i}")
            except Exception as e:
                print("tabbit error:", str(e)[:200], flush=True)
                time.sleep(60)
                continue
            if x == "blocked":
                print("X rate-limited — stopping X. Resume later.", flush=True)
                return
            rec["x"] = x
        json.dump(rec, open(os.path.join(SOCDIR, f), "w"), ensure_ascii=False, indent=1)
        xs = rec.get("x") or {}
        print(f"[{i}/{len(todo)}] {p['name'][:26]:26} X:{xs.get('followers', '-')} GH:{(rec['github'] or {}).get('followers', '-')} "
              f"HF:{(rec['hf'] or {}).get('followers', '-')}", flush=True)
        if x_on:
            time.sleep(gap + random.random() * 10)


if __name__ == "__main__":
    main()
