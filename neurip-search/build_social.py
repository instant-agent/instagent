#!/usr/bin/env python3
"""Public social reach (followers) for search (11-25, the user on "库里没有粉丝数": "这块可以加？").
Source: the social-node workbook (~/Desktop/NeurIPS 2026/NeurIPS2026-社交影响力节点-1116.xlsx, rebuilt daily by infl_book.py),
which already drops X matches the 11-23 check judged wrong and marks the doubtful ones 待核.
  作者·X    NeurIPS authors' X followers and GitHub followers -> person_id when the name (and institution, for shared names)
            picks one person in the library; an author row that names no single person is left out
  KOL·X     X accounts around NeurIPS 2026 (organisers, event hosts, commentators), with their relation; 无关 left out
  小红书     Xiaohongshu accounts that posted about NeurIPS 2026, with their relation; 无关 left out
  Substack  newsletters (subscribers)
Output: social.sql -> RD table social. Only public counts from public profiles; no contact data.
  python3 build_social.py && wrangler d1 execute neurip-search-rd --remote --yes --file social.sql"""
import json, os, re, subprocess, collections, openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
BOOK = os.path.expanduser("~/Desktop/NeurIPS 2026/NeurIPS2026-社交影响力节点-1116.xlsx")
q = lambda v: "NULL" if v in (None, "") else (str(int(v)) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
norm = lambda s: re.sub(r"\s+", " ", str(s or "").strip().lower())
VENUE = {"悉尼": "Sydney", "亚特兰大": "Atlanta", "巴黎": "Paris", "多地": "several"}


def d1(sql):
    out = subprocess.run(["arch", "-arm64", "npx", "wrangler@4", "d1", "execute", "instagent-neurips-public-context", "--remote", "--json", "--command", sql],
                         cwd=HERE, capture_output=True, text=True, check=True).stdout
    return json.loads(out[out.index("["):])[0]["results"]


def venues(v):
    return ", ".join(VENUE.get(x.strip(), x.strip()) for x in re.split(r"[、,;；/]", str(v or "")) if x.strip()) or None


def num(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


people = collections.defaultdict(list)
for r in d1("SELECT id, name, institution FROM person"):
    people[norm(r["name"])].append(r)


def person_of(name, inst):
    c = people.get(norm(name), [])
    if len(c) == 1:
        return c[0]["id"]
    i = norm(inst)
    hit = [p for p in c if i and p["institution"] and (norm(p["institution"]) in i or i in norm(p["institution"]))]
    return hit[0]["id"] if len(hit) == 1 else None


def check_of(how):
    h = str(how or "")
    if "待核" in h:
        return "unconfirmed"
    if h.startswith(("strong", "from their own", "own GitHub")):
        return "confirmed"
    return "likely"   # name and field agree, not contradicted by the 11-23 check


wb = openpyxl.load_workbook(BOOK, read_only=True)
rows, stats = [], collections.Counter()
sheet = lambda n: list(wb[n].iter_rows(values_only=True))

A = sheet("作者·X")
H = {k: i for i, k in enumerate(A[0])}
for r in A[1:]:
    name, inst = r[H["姓名"]], r[H["机构"]]
    pid = person_of(name, inst)
    if not pid:
        stats["author: no single person"] += 1
        continue
    how, ven = r[H["账号怎么对上的"]], venues(r[H["会场"]])
    h = str(r[H["X 账号"]] or "").lstrip("@")
    if h and num(r[H["X 粉丝"]]) is not None:
        rows.append((pid, name, "X", h, "https://x.com/" + h, num(r[H["X 粉丝"]]), inst, ven, check_of(how), str(how or "")[:200], "NeurIPS 2026 author", "author sheet"))
        stats["author X"] += 1
    if num(r[H["GitHub 关注"]]) is not None:
        rows.append((pid, name, "GitHub", None, None, num(r[H["GitHub 关注"]]), inst, ven, "confirmed", "linked from their own page", "NeurIPS 2026 author", "author sheet"))
        stats["author GitHub"] += 1

K = sheet("KOL·X")
H = {k: i for i, k in enumerate(K[0])}
for r in K[1:]:
    rel = str(r[H["与 NeurIPS 2026 的关系"]] or "")
    if not rel or rel.startswith("无关"):
        continue
    h = str(r[H["X 账号"]] or "").lstrip("@")
    rows.append((None, r[H["名称"]], "X", h, "https://x.com/" + h if h else None, num(r[H["X 粉丝"]]), None, venues(r[H["会场"]]), None, str(r[H["简介"]] or "")[:200], rel, "KOL"))
    stats["KOL X"] += 1

X = sheet("小红书")
H = {k: i for i, k in enumerate(X[0])}
for r in X[1:]:
    rel = str(r[H["与 NeurIPS 2026 的关系"]] or "")
    if not rel or rel.startswith("无关"):
        continue
    rows.append((None, r[H["名称"]], "Xiaohongshu", None, r[H["主页"]], num(r[H["粉丝"]]), None, venues(r[H["会场"]]), None, str(r[H["简介"]] or "")[:200], rel, "Xiaohongshu"))
    stats["Xiaohongshu"] += 1

S = sheet("Substack")
H = {k: i for i, k in enumerate(S[0])}
for r in S[1:]:
    rel = str(r[H["与 NeurIPS 2026 的关系"]] or "")
    if rel.startswith("无关"):
        continue
    rows.append((None, r[H["专栏"]], "Substack", None, r[H["链接"]], num(r[H["订阅"]]), None, None, None, str(r[H["文章"]] or "")[:200], rel or None, "Substack"))
    stats["Substack"] += 1

sql = ["DROP TABLE IF EXISTS social;",
       "CREATE TABLE social (person_id TEXT, name TEXT, platform TEXT, handle TEXT, url TEXT, followers INTEGER, org TEXT, venue TEXT, account_check TEXT, how TEXT, relation TEXT, source TEXT);"]
for i in range(0, len(rows), 150):
    sql.append("INSERT INTO social VALUES " + ",".join("(" + ",".join(q(x) for x in t) + ")" for t in rows[i:i + 150]) + ";")
sql += ["CREATE INDEX social_person ON social(person_id);", "CREATE INDEX social_followers ON social(followers);"]
open(os.path.join(HERE, "social.sql"), "w").write("\n".join(sql))
print(len(rows), dict(stats))
