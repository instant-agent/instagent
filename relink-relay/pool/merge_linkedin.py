#!/usr/bin/env python3
"""Merge LinkedIn reads (stashed by the Tabbit liBatch helper) into agents/*.json.
The account comes from a link on the person's own homepage (ig_li_links.json), so identity is settled.
Two sources: the profile (headline, experience, education, honors, volunteering) and their own posts.
Usage: python3 merge_linkedin.py linkedin.json
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from social_pool import add, save, OUT  # noqa: E402

import re

CUT = re.compile(r"(^|\n)(More profiles for you|People also viewed|People you may know|Get expert advice|You might like|Explore premium profiles|About\n\nAccessibility)")
NOISE = re.compile(r"^(· (1st|2nd|3rd\+?)|•\s*(1st|2nd|3rd\+?)|Follow|Message|More|Connect|Contact info|Verify now|Show all.*|Show more.*|…see more|Feed post number \d+|Loaded \d+ Posts posts|All activity|\d+\+? connections|connections|\d+\+?|.*has a verification.*|Verified members get.*)$")


def clean(t, name=""):
    m = CUT.search(t or "")
    t = t[:m.start()] if m else (t or "")
    lines = [l.strip() for l in t.split("\n")]
    out = [l for l in lines if l and not NOISE.match(l) and l != "·"]
    return "\n".join(out).strip()


TITLES = [("profile", "Profile"), ("experience", "Experience"), ("education", "Education"),
          ("honors", "Honors & awards"), ("volunteering", "Volunteering")]
for h, d in json.load(open(sys.argv[1])).items():
    path = os.path.join(OUT, h + ".json")
    if not os.path.exists(path):
        continue
    a = json.load(open(path))
    url = f"https://www.linkedin.com/in/{d['account']}/"
    for k in list(d):
        if k != "account":
            d[k] = clean(d[k])
    prof = "\n\n".join(f"## {t}\n{d[k]}" for k, t in TITLES if len(d.get(k) or "") > 30)
    n = add(a, "LinkedIn profile (own)", url, prof) if prof else 0
    if len(d.get("activity") or "") > 80:
        n += add(a, "LinkedIn posts (own)", url + "recent-activity/all/", d["activity"])
    a.setdefault("links", {})["linkedin"] = url
    save(a, path)
    print(f"{h:22} linkedin profile {len(prof):5} · posts {len(d.get('activity', '')):5}" + ("" if n else "  (unchanged)"))
