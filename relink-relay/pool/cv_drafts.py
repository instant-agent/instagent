#!/usr/bin/env python3
"""neu.rip person cards for the listed CV people (user 11-21: 我感觉线上这些人都没有个人信息啊). The site reads person_draft
(PC D1) and only the 108 demo scholars had rows. This builds rows in the same shape from each person's material
(the bot's sources: CV professional part, knock tags, homepage, GitHub, papers, LinkedIn / X / Scholar):
  intent / interest / taste / skills: {en, zh, g, q, from, u}   tools: {name, g, q, from, u}   repos: {name, url, en, zh, q, from, u}
Rules (memory: distilled profiles = true state): only what their own material states; every item carries a verbatim quote
that is checked against the source text, else dropped; sparse stays sparse; no e-mail, phone, GPA, grades, visa, salary or
job-seeking taken from the recruiting-portal CV (only if they say it on their own public page).
Paper authors only (person_id in the person table); attendees without a paper have no person row yet.
Output: prebuilt/drafts/<person_id>.json and prebuilt/person_draft_cv.sql (insert or replace, never delete).
Usage: python3 cv_drafts.py [workers] [handle ...]   then   python3 cv_drafts.py sql"""
import concurrent.futures as cf, glob, json, os, re, sys, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bedrock  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, "prebuilt", *a)
os.makedirs(P("drafts"), exist_ok=True)
GLYPHS = "agent bear book bow bowl briefcase bulb camera cap car chart chat chip code coffee coin cube eye flask gamepad gauge glasses globe heart image leaf link medal mic mountain note package paw pen pin plane rocket screen search shield skate video".split()
SYS = f"""You distil one researcher's own material into a small public card for the NeurIPS 2026 attendee site.
Return ONLY a JSON object with keys intent, interest, taste, skills, tools, repos (arrays; empty when the material says nothing).
- intent: what they want right now (≤2). interest: what they work on and care about (≤5). taste: what they personally like,
  outside or around work (≤3). skills: what they are good at (≤4). tools: named tools/frameworks/models they used (≤5; never an
  organisation's name). repos: their own public GitHub repositories (≤3).
- intent/interest/taste/skills item: {{"en": ≤5 plain words a non-expert gets, "zh": ≤10 汉字 natural Chinese, "g": one of {GLYPHS},
  "q": a VERBATIM quote (≤200 chars) copied exactly from the source text, "src": the [S#] number of that source}}.
- tools item: {{"name", "g", "q", "src"}}.  repos item: {{"name", "url": "https://github.com/<owner>/<repo>" from a source,
  "en", "zh", "q", "src"}}.
- Only what the material states. Never guess, never pad: a thin person gets a thin card.
- Never use e-mail, phone, GPA, grades, salary, visa, or job-seeking / availability. Exception: job seeking stated in their
  OWN public post (LinkedIn posts, X posts, homepage) may be one intent.
- The card is about this person: skip co-authors' or lab-mates' work and pages about someone else."""


def material(h):
    a = json.load(open(P("agents", h + ".json")))
    src = list(a["sources"])
    for sub in ("enrich", "written"):
        f = P(sub, h + ".json")
        if os.path.exists(f):
            src += json.load(open(f))["sources"]
    for bf in sorted(glob.glob(P("browser", h + ".*.json"))):
        src += [{"label": p["label"], "url": p["url"], "text": p["text"]} for p in json.load(open(bf)).get("pages", [])]
    seen, out = set(), []
    for s in src:
        k = (s.get("url") or s["label"]).rstrip("/")
        if k in seen:
            continue
        seen.add(k)
        out.append(s)
    return a, out


def norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[*_`“”‘’\"']", "", t or "")).strip().lower()


def one(h, pid):
    a, src = material(h)
    budget, parts = 60000, []
    for i, s in enumerate(src, 1):
        t = re.sub(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", " ", s["text"])[:6000]
        parts.append(f"[S{i}] {s['label']} — {s.get('url') or 'their CV'}\n{t}")
    user = f"Person: {a['name']}, {a.get('affiliation') or ''}\n\n" + "\n\n".join(parts)[:budget]
    txt, usage = bedrock.ask(SYS, user, max_tokens=4000)
    m = re.search(r"\{.*\}", txt, re.S)
    d = json.loads(m.group(0)) if m else {}
    out, dropped = {}, 0
    for k in ("intent", "interest", "taste", "skills", "tools", "repos"):
        keep = []
        for it in d.get(k) or []:
            try:
                s = src[int(str(it.get("src", "")).strip("[S]")) - 1]
            except Exception:
                dropped += 1
                continue
            q = str(it.get("q") or "")
            if not q or norm(q)[:120] not in norm(s["text"]):
                dropped += 1
                continue
            u = s.get("url") or ""
            u = u if u.startswith("https://") else ("https://" + u.split("://")[-1] if u else "")
            host = urllib.parse.urlparse(u).netloc.replace("www.", "") if u else "self-uploaded"
            lab = s["label"]
            if lab.startswith("CV (") or "from their CV" in lab:   # never say "recruiting portal" in public: that is a private roster fact
                lab, host = "Their CV", "self-written"
            row = {"q": q[:240], "from": f"{lab[:50]} · {host}", "u": u}
            if k == "tools":
                row = {"name": str(it.get("name") or "")[:40], "g": it.get("g") if it.get("g") in GLYPHS else "", **row}
            elif k == "repos":
                url = str(it.get("url") or "")
                if not re.fullmatch(r"https://github\.com/[\w.-]+/[\w.-]+", url):
                    dropped += 1
                    continue
                row = {"name": str(it.get("name") or url.rsplit("/", 1)[-1])[:50], "url": url, "en": str(it.get("en") or "")[:60], "zh": str(it.get("zh") or "")[:30], **row}
            else:
                row = {"en": str(it.get("en") or "")[:60], "zh": str(it.get("zh") or "")[:30], "g": it.get("g") if it.get("g") in GLYPHS else "", **row}
            keep.append(row)
        if k == "intent":   # wants taken from the recruiting-portal CV are job seeking: only their own public posts may say so
            keep = [t for t in keep if not t["from"].startswith("Their CV")]
        out[k] = keep
    json.dump({"person_id": pid, "handle": h, "facets": out, "dropped": dropped, "usage": usage, "built_at": time.strftime("%Y-%m-%d")},
              open(P("drafts", pid + ".json"), "w"), ensure_ascii=False, indent=1)
    return h, sum(len(v) for v in out.values()), dropped


def sql():
    lines = ["-- neu.rip person cards for the listed CV people (cv_drafts.py). Adds rows; never deletes the 108.",
             "create table if not exists person_draft (person_id TEXT PRIMARY KEY, facets TEXT, built_at TEXT, src TEXT);"]
    n = 0
    for f in sorted(glob.glob(P("drafts", "*.json"))):
        d = json.load(open(f))
        if not any(d["facets"].values()):
            continue
        esc = lambda s: s.replace("'", "''")
        lines.append(f"insert or replace into person_draft values ('{d['person_id']}', '{esc(json.dumps(d['facets'], ensure_ascii=False))}', "
                     f"'{d['built_at']}', 'relay:{d['handle']}');")
        n += 1
    open(P("person_draft_cv.sql"), "w").write("\n".join(lines) + "\n")
    print("rows", n, "→", P("person_draft_cv.sql"))


def main():
    if sys.argv[1:2] == ["sql"]:
        return sql()
    args = sys.argv[1:]
    w = int(args.pop(0)) if args and args[0].isdigit() else 6
    rows = json.load(open(P("cv500_for_drafts.json")))
    rows = [r for r in rows if r["person_id"] and (not args or r["handle"] in args)]
    todo = [r for r in rows if args or not os.path.exists(P("drafts", r["person_id"] + ".json"))]
    with cf.ThreadPoolExecutor(w) as ex:
        for f in cf.as_completed([ex.submit(one, r["handle"], r["person_id"]) for r in todo]):
            try:
                print(*f.result(), flush=True)
            except Exception as e:
                print("ERR", repr(e)[:200], flush=True)


if __name__ == "__main__":
    main()
