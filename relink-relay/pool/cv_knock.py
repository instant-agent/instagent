#!/usr/bin/env python3
"""Knock tags from each CV (user 11-20: 按照现在 knock 的这种维度放): the review page's Knock kinds plus skill and stack (user 11-20: 还有skill 和 stack)
(andbot-join/aims.js): intent (what they want to achieve: positions, collaborators, people, resources), interest (fields,
topics), taste (food, drink, games, sports, hobbies). Only what the CV itself states; q is the CV's own words, verbatim.
Writes cvs/knock/<file>.json = {"items":[{"k","t","q"}]}. Usage: python3 cv_knock.py [N] [workers]"""
import concurrent.futures as cf, glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("BEDROCK_MODEL", "global.anthropic.claude-haiku-5-5")
import bedrock
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, "cvs")
OUT = os.path.join(D, "knock"); os.makedirs(OUT, exist_ok=True)
SYS = """You read one person's CV and write the tags for their profile's Knock step, in three kinds:
- intent: what they want to achieve this time - the kind of position they are seeking, people or collaborators they want, resources they look for. Only if the CV states it.
- interest: research fields and topics they work on or are into (specific, searchable: "diffusion language models", not "AI").
- skill: what they can do - methods, expertise, kinds of work they are good at ("RLHF reward modeling", "large-scale distributed training", "benchmark design"), not tools.
- stack: the concrete tools they use - programming languages, frameworks, libraries, platforms, hardware ("PyTorch", "JAX", "CUDA", "Kubernetes").
- taste: life tastes and play - food, drink, games, sports, music, pets, hobbies. Only if the CV states it.
Rules: only what the CV itself says; never guess, never add common knowledge; an empty kind stays empty. t is a short searchable line, at most 8 words, in the CV's language, rewritten from their words without adding anything. q is the matching passage of the CV copied verbatim, at most 120 characters. At most 3 intent, 8 interest, 8 skill, 12 stack, 5 taste. Interest is what they are into; skill is what they can do; stack is what they use - do not repeat one item across kinds. Never put email, phone, GPA, grades or addresses in t or q.
Output only JSON: {"items":[{"k":"intent|interest|skill|stack|taste","t":"","q":""}]}"""


def one(f):
    stem = os.path.basename(f)[:-4]
    o = os.path.join(OUT, stem + ".json")
    if os.path.exists(o):
        return None
    txt = open(f, errors="ignore").read()[:30000]
    if len(txt.strip()) < 200:
        return None
    for k in range(2):
        t, u = bedrock.ask(SYS, "<cv>\n" + txt + "\n</cv>", max_tokens=6000)
        s = t[t.find("{"): t.rfind("}") + 1]
        try:
            d = json.loads(s)
            break
        except Exception:
            d = None
    if d is None:
        return {"err": 1}
    low = txt.lower()
    items = []
    for x in d.get("items", []):
        if x.get("k") in ("intent", "interest", "skill", "stack", "taste") and x.get("t") and x.get("q"):
            x["quoted"] = " ".join(x["q"].lower().split())[:40] in " ".join(low.split())   # verbatim check, kept as a flag
            items.append(x)
    json.dump({"items": items, "usage": u}, open(o, "w"), ensure_ascii=False)
    return u


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 10**9
    w = int(sys.argv[2]) if len(sys.argv) > 2 else 16
    files = sorted(glob.glob(os.path.join(D, "txt", "*.txt")))[:n]
    tot = {"in": 0, "out": 0, "n": 0, "err": 0}
    with cf.ThreadPoolExecutor(w) as ex:
        for i, u in enumerate(ex.map(one, files)):
            if not u:
                continue
            if u.get("err"):
                tot["err"] += 1; continue
            tot["n"] += 1; tot["in"] += u.get("input_tokens", 0); tot["out"] += u.get("output_tokens", 0)
            if tot["n"] % 200 == 0:
                print("knock", i, tot, flush=True)
    print("knock done", tot)
