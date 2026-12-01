#!/usr/bin/env python3
"""Public context library, step 4: vectors for the sessions and what runs inside them, so a question finds them by
meaning in any language (11-23, the user: "我们 embedding 的这个模型…中英文它都可以的吗？…你看一下我 bio 里面，就有这样的处理
方式"). Papers had vectors (pubctx_embed.py); sessions were found by their words only, so "上下文有关的workshop" found
nothing in an English programme. Same model as the papers (Workers AI @cf/baai/bge-m3, 1024 dims), so one query vector
serves both indexes.

  python3 pubctx_embed_sessions.py      → pubctx/svec/<key>.json (cache, redone when the text changes)
                                          + pubctx/svectors.ndjson (every session and item)
  wrangler vectorize insert neurips-2026-sessions --file pubctx/svectors.ndjson
Ids: "s:<session id>", one session (its head, abstract and the items inside it); "luma:<id>" a side
event listed on Luma. Metadata: venue, type (session|luma).
Embeddings go through the Workers AI REST API with wrangler's own login (run `wrangler whoami` first if it fails).
"""
import hashlib, json, os, re, sqlite3, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pubctx")
VEC = os.path.join(OUT, "svec")
os.makedirs(VEC, exist_ok=True)
ACCOUNT = "9703892dd87aa43afd6c5ee96cf21c44"
PROXY = os.environ.get("HTTPS_PROXY", "http://127.0.0.1:7897")


def token():
    cfg = open(os.path.expanduser("~/Library/Preferences/.wrangler/config/default.toml")).read()
    return re.search(r'^oauth_token\s*=\s*"([^"]+)"', cfg, re.M).group(1)


def embed(texts, tok):
    req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/ai/run/@cf/baai/bge-m3",
                                 data=json.dumps({"text": texts}).encode(),
                                 headers={"content-type": "application/json", "authorization": f"Bearer {tok}"})
    op = urllib.request.build_opener(urllib.request.ProxyHandler({"https": PROXY}))
    for i in range(4):
        try:
            with op.open(req, timeout=120) as r:
                d = json.loads(r.read())
            if d.get("success"):
                return d["result"]["data"]
            raise RuntimeError(d.get("errors"))
        except Exception as e:
            if i == 3:
                raise
            print("retry", e, flush=True); time.sleep(3 * (i + 1))


def main():
    # one session, one vector (11-23, the user: "按照一个session去chunking就好…补全"; "为什么一个session要分成这么多块切啊"):
    # the session itself (kind, title, who runs it, its abstract) first, then the items inside it in order, as much as
    # the model reads (bge-m3 takes about 8k tokens; MAXC characters stays inside it). The head says what it is about;
    # a single paper inside a workshop is found by its words and in the papers' own index.
    # The side events listed on Luma are activities too ("所有活动的embedding…单独放"): one chunk each, id "luma:<id>".
    MAXC = 16000
    c = sqlite3.connect(os.path.join(OUT, "pubctx.sqlite")); c.row_factory = sqlite3.Row
    names = {}
    for n, k in c.execute("select lower(trim(name)), count(distinct session_id) from session_item group by 1"):
        names[n] = k
    # schedule slots with nothing of their own (Coffee Break, Opening Remarks, Invited Talk 2) carry no meaning: left out
    slot = lambda it: len(str(it["name"]).split()) <= 4 and (not (it["people"] or "").strip() or names.get(str(it["name"]).strip().lower(), 0) >= 2)
    rows = []
    for s in c.execute("select id, venue, kind, title, people, abstract from session order by id").fetchall():
        head = f"{s['kind']}: {s['title']}" + (f"\nBy: {s['people'][:300]}" if s["people"] else "")
        first = f"{head}\n{(s['abstract'] or '')[:1200]}".strip()
        items = [f"- {it['name']}" + (f" ({it['people'][:120]})" if it["people"] else "") for it in c.execute("select name, people from session_item where session_id = ? and name is not null and name != '' order by pos", (s["id"],)).fetchall() if not slot(it)]
        t = first
        for line in items:
            if len(t) + len(line) + 1 > MAXC:
                break
            t += "\n" + line
        rows.append((f"s:{s['id']}", t, {"venue": s["venue"] or "", "type": "session"}))
    luma = os.environ.get("LUMA_JS") or os.path.join(HERE, "..", "live", "luma-neurips.js")  # LUMA_JS: a copy from a branch
    if os.path.exists(luma):
        src = open(luma).read()
        for e in json.loads(src[src.index("["):src.rindex("]") + 1]):
            t = f"{e.get('kind') or 'Event'} (side event listed on Luma): {e['title']}" + (f"\nWhere: {e['place']}" if e.get("place") else "") + f"\n{(e.get('about') or '')[:1200]}"
            rows.append((e["id"], t, {"venue": e.get("venue") or "", "type": "luma"}))
    key = lambda k: re.sub(r"[^A-Za-z0-9_.-]", "_", k)
    todo = []
    for k, t, md in rows:
        h = hashlib.sha1(t.encode()).hexdigest()[:16]
        f = os.path.join(VEC, key(k) + ".json")
        if os.path.exists(f) and json.load(open(f)).get("h") == h:
            continue
        todo.append((k, t, h))
    print("to embed", len(todo), "of", len(rows), flush=True)
    tok = token()
    # batches by size: one call takes a long session alone, short ones twenty at a time (a call of 20 long ones got 400)
    batches, cur, size = [], [], 0
    for row in todo:
        if cur and (len(cur) >= 20 or size + len(row[1]) > 30000):
            batches.append(cur); cur, size = [], 0
        cur.append(row); size += len(row[1])
    if cur:
        batches.append(cur)
    done = 0
    for chunk in batches:
        for (k, t, h), v in zip(chunk, embed([t for _, t, _ in chunk], tok)):
            json.dump({"h": h, "values": [round(x, 6) for x in v]}, open(os.path.join(VEC, key(k) + ".json"), "w"))
        done += len(chunk)
        print("embedded", done, flush=True)
    n = 0
    with open(os.path.join(OUT, "svectors.ndjson"), "w") as f:
        for k, t, md in rows:
            fp = os.path.join(VEC, key(k) + ".json")
            if os.path.exists(fp):
                f.write(json.dumps({"id": k, "values": json.load(open(fp))["values"], "metadata": md}) + "\n"); n += 1
    print("svectors.ndjson", n)


if __name__ == "__main__":
    sys.exit(main())
