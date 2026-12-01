#!/usr/bin/env python3
"""Public context library, step 3: one vector per paper for search by meaning (11-19, the user: 搞 — Vectorize on
Cloudflare). Text = title + official topic + abstract; model = Workers AI @cf/baai/bge-m3 (1024 dims, many languages,
so a Chinese question finds English papers), the same model the relay embeds questions with.

  1. cd embed && wrangler dev --port 8815     (local only: a Workers AI endpoint on localhost, see embed/wrangler.toml)
  2. python3 pubctx_embed.py [--limit N]       → pubctx/vec/<paper id>.json (cache, redone only when the text changes)
                                                 + pubctx/vectors.ndjson (every paper, for `wrangler vectorize insert`)
  3. wrangler vectorize insert neurips-2026-papers --file pubctx/vectors.ndjson   (upsert by paper id)
Metadata on each vector: venue, eventtype, topic_area (filterable in a query).
"""
import argparse, hashlib, json, os, sqlite3, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pubctx")
VEC = os.path.join(OUT, "vec")
os.makedirs(VEC, exist_ok=True)
EP = "http://127.0.0.1:8815/"


def text_of(p):
    t = p["title"] or ""
    if p["topic"]:
        t += f"\nTopic: {p['topic_area']} > {p['topic']}" if p["topic_area"] and p["topic_area"] != p["topic"] else f"\nTopic: {p['topic']}"
    if p["abstract"]:
        t += "\n" + p["abstract"][:1800]
    return t


def embed(texts):
    req = urllib.request.Request(EP, data=json.dumps({"texts": texts}).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())["vectors"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=10 ** 9)
    a = ap.parse_args()
    c = sqlite3.connect(os.path.join(OUT, "pubctx.sqlite"))
    c.row_factory = sqlite3.Row
    papers = c.execute("select id, title, topic_area, topic, abstract, venue, eventtype from paper order by id").fetchall()
    todo = []
    for p in papers:
        t = text_of(p); h = hashlib.sha1(t.encode()).hexdigest()[:16]
        f = os.path.join(VEC, f"{p['id']}.json")
        if os.path.exists(f) and json.load(open(f)).get("h") == h:
            continue
        todo.append((p, t, h))
    todo = todo[:a.limit]
    print("to embed", len(todo), "of", len(papers), flush=True)
    for i in range(0, len(todo), 50):
        chunk = todo[i:i + 50]
        for (p, t, h), v in zip(chunk, embed([t for _, t, _ in chunk])):
            json.dump({"h": h, "values": [round(x, 6) for x in v]}, open(os.path.join(VEC, f"{p['id']}.json"), "w"))
        print("embedded", i + len(chunk), flush=True)
    n = 0
    with open(os.path.join(OUT, "vectors.ndjson"), "w") as f:
        for p in papers:
            fp = os.path.join(VEC, f"{p['id']}.json")
            if not os.path.exists(fp):
                continue
            md = {k: p[k] for k in ("venue", "eventtype", "topic_area") if p[k]}
            f.write(json.dumps({"id": p["id"], "values": json.load(open(fp))["values"], "metadata": md}) + "\n"); n += 1
    print("vectors.ndjson", n)


if __name__ == "__main__":
    main()
