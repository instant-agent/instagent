# Picture cards under an answer, several ways: python3 lab.py answers   (fetch 5 answers + their material once)
#                                          python3 lab.py run NAME MODEL VISUAL(0/1)   (cards, deck page, images)
#                                          python3 lab.py sheet NAME1 NAME2 ...      (one side-by-side image per example)
import json, os, subprocess, sys, io, urllib.request, concurrent.futures as cf, re
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip()
B = "https://relink-relay.luckily-app.workers.dev"
EX = [("jiachengmiao", "Paper2Agent 是怎么把论文变成 agent 的？具体输入什么、输出什么？"),
      ("seonglaecho", "AgentRoom 里多个 coding agent 是怎么协作、避免冲突的？"),
      ("shashwatgoel", "FutureSim 是怎么评测 agent 的？整个流程是什么样的？"),
      ("tongnie", "AWM 的对抗训练是怎么做的？world model 怎么变成对手？"),
      ("rishidesai", "SWE-Marathon 和一般的 SWE benchmark 差在哪？")]
def post(path, body, t=400):
    out = subprocess.run(["curl", "-s", "-m", str(t), "-X", "POST", B + path, "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps(body, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: return json.loads(out)
    except Exception: return {"error": out[:300]}
cmd = sys.argv[1]
if cmd == "answers":
    def get(e):
        h, q = e; r = post(f"/a/{h}/ask", {"question": q, "scene": "chat"})
        return {"handle": h, "question": q, "answer": re.sub(r"\s*\[S\d+[^\]]*\]", "", r.get("answer", "")), "material": r.get("material", "")}
    with cf.ThreadPoolExecutor(5) as ex: A = list(ex.map(get, EX))
    json.dump(A, open("answers.json", "w"), ensure_ascii=False, indent=1)
    for a in A: print(a["handle"], len(a["answer"]), "chars answer,", len(a["material"]), "chars material")
elif cmd == "run":
    name, model, visual = sys.argv[2], sys.argv[3], sys.argv[4] == "1"
    A = json.load(open("answers.json"))
    def one(a):
        c = post("/admin/cards", {"handle": a["handle"], "question": a["question"], "answer": a["answer"], "material": a["material"], "under": True, "visual": visual, "model": model}, 400)
        cards = c.get("cards") or []
        if not cards: return {**a, "cards": 0, "error": c.get("error") or c.get("skipped") or "no cards"}
        d = post("/admin/deck", {"handle": a["handle"], "question": a["question"], "model": model, "cards": cards})
        rr = subprocess.run(["curl", "-s", "-m", "400", "-X", "POST", f"{B}/admin/render/{d['id']}", "-H", f"x-relay-key: {K}"], capture_output=True, text=True).stdout
        rj = json.loads(rr.strip() or "{}")
        return {"handle": a["handle"], "cards": len(cards), "deck": d.get("url"), "images": [x.get("url") for x in (rj.get("cards") or [])], "points": [x.get("point", "") for x in cards], "model_used": c.get("model_requested") or model}
    with cf.ThreadPoolExecutor(5) as ex: R = list(ex.map(one, A))
    json.dump(R, open(f"run-{name}.json", "w"), ensure_ascii=False, indent=1)
    for r in R: print(r["handle"], r.get("cards"), r.get("deck"), r.get("error", ""), r.get("points"))
elif cmd == "sheet":
    from PIL import Image, ImageDraw, ImageFont
    names = sys.argv[2:]; runs = [json.load(open(f"run-{n}.json")) for n in names]
    font = ImageFont.truetype("/System/Library/Fonts/PingFang.ttc", 26) if os.path.exists("/System/Library/Fonts/PingFang.ttc") else ImageFont.load_default()
    for i in range(len(runs[0])):
        cols = []
        for n, R in zip(names, runs):
            ims = []
            for u in (R[i].get("images") or []):
                try: ims.append(Image.open(io.BytesIO(subprocess.run(["curl", "-s", "-m", "60", u], capture_output=True).stdout)).convert("RGB"))
                except Exception as e: print("img", u, e)
            w = 800; col = Image.new("RGB", (w, 60 + sum(int(im.height * w / im.width) + 16 for im in ims) or 200), "white")
            dr = ImageDraw.Draw(col); dr.text((16, 14), f"{n}: {len(ims)} cards", fill="black", font=font)
            y = 60
            for im in ims:
                im = im.resize((w, int(im.height * w / im.width))); col.paste(im, (0, y)); y += im.height + 16
            cols.append(col)
        H = max(c.height for c in cols); sheet = Image.new("RGB", (sum(c.width for c in cols) + 24 * (len(cols) - 1), H), (230, 230, 230))
        x = 0
        for c in cols: sheet.paste(c, (x, 0)); x += c.width + 24
        out = f"sheet-{i+1}-{runs[0][i]['handle']}.jpg"; sheet.save(out, quality=85); print(out, sheet.size)
