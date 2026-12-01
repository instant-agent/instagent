#!/usr/bin/env python3
"""Hand the enrichment state to qi (11-23).
1. Folder ~/Desktop/NeurIPS 2026/openreview-and-emails-1123/ (+ .zip): the files qi needs to resume and to read, copied as they are now.
   They hold real e-mail addresses (per_paper, unsure, hp_emails) → local only, never git (the pool .gitignore covers every path).
2. D1 instagent-neurips-public-context, R&D tables WITHOUT addresses (flags, counts, public links, masked domains):
   or_profile (one row per OpenReview profile), or_homepage (one row per homepage read), pdf_paper (one row per arXiv PDF read).
Run: python3 export_qi.py [--d1]"""
import json, os, re, shutil, subprocess, sys, tempfile, time, zipfile

H = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.expanduser("~/Desktop/NeurIPS 2026/openreview-and-emails-1123")
FILES = ["openreview/profiles.jsonl", "openreview/hp_emails.jsonl", "openreview/hp_social.jsonl", "openreview/todo.json",
         "openreview/papers_done.json", "emails/unsure.json", "emails/per_paper.json", "emails/by_author.json"]
os.makedirs(OUT, exist_ok=True)
for f in FILES:
    d = os.path.join(OUT, f); os.makedirs(os.path.dirname(d), exist_ok=True); shutil.copy2(os.path.join(H, f), d)
# the two per-person progress tables (flags only, no addresses), as plain CSV next to the raw files
import glob
for src, dst in (("处理进度-作者-*.csv", "progress_author.csv"), ("处理进度-CV-*.csv", "progress_cv.csv")):
    fs = sorted(glob.glob(os.path.expanduser("~/Desktop/NeurIPS 2026/" + src)))
    if fs: shutil.copy2(fs[-1], os.path.join(OUT, dst))
stamp = time.strftime("%Y-%m-%d %H:%M")

L = lambda p: [json.loads(l) for l in open(os.path.join(H, p)) if l.strip()]
profiles = list({r["id"]: r for r in L("openreview/profiles.jsonl")}.values())   # a killed and restarted run can write a profile twice: keep the last
hp = {r["id"]: r for r in L("openreview/hp_emails.jsonl")}
for r in L("openreview/hp_social.jsonl"):
    if r["id"] in hp and "social" not in hp[r["id"]]:
        hp[r["id"]].update(social=r.get("social") or {}, **({"error": r["error"]} if "error" in r else {}))
pp = json.load(open(os.path.join(H, "emails/per_paper.json")))
done = json.load(open(os.path.join(H, "openreview/papers_done.json")))
todo = json.load(open(os.path.join(H, "openreview/todo.json")))

q = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"
KIND = {"Homepage": "homepage", "Google Scholar": "scholar", "LinkedIn": "linkedin", "DBLP": "dblp", "ORCID": "orcid", "Semantic Scholar": "s2",
        "GitHub": "github", "Github": "github", "X": "x", "Twitter": "x", "ACL Anthology": "acl", "Wikipedia": "wikipedia"}
prof_rows = []
for r in profiles:
    links = {}
    for k, u in r.get("links") or []:
        links.setdefault(KIND.get(k, "other"), u)
    domains = sorted({m.lower() for m in re.findall(r"\*+@([\w.-]+\.\w+)", r.get("emails") or "")})
    prof_rows.append((r["id"], r.get("name"), r.get("headline"), r.get("pid"), links.get("homepage"), links.get("scholar"), links.get("linkedin"),
                      links.get("github"), links.get("x"), links.get("dblp"), links.get("orcid"), links.get("s2"), ",".join(domains), len(r.get("links") or [])))
hp_rows = []
for i, r in hp.items():
    soc = r.get("social") or {}
    hp_rows.append((i, r.get("url"), "error" if r.get("error") else "yes", len(r.get("all") or []), len(r.get("fit") or []),
                    json.dumps({k: v for k, v in soc.items()}, ensure_ascii=False) if soc else None,
                    " ".join(sorted(k for k, v in soc.items() if v.get("conf") == "own"))))
pp_rows = [(pid, v.get("arxiv"), len(v.get("emails") or []), v.get("authors"), v.get("matched"), len(v.get("unmatched") or []), "yes" if pid in done else "") for pid, v in pp.items()]

print("folder:", OUT, "| profiles", len(prof_rows), "homepages", len(hp_rows), "pdf papers", len(pp_rows), "| todo", len(todo), "done", len(done))

README = f"""# OpenReview 与邮箱文件（{stamp}）

这里是接手「作者邮箱和社媒」要用的原始文件。**里面有真实邮箱，只能留在本机：不进 git，不上传，不发群。**
放回仓库时的位置：`relink-relay/pool/` 下同名路径（这些路径已经在 `.gitignore` 里，复制进去不会被提交）。

| 文件 | 内容 | 怎么用 |
|---|---|---|
| `openreview/profiles.jsonl` | OpenReview 档案 {len(prof_rows):,} 个：名字、机构、打码邮箱（只有域名）、Personal Links（主页、Scholar、LinkedIn、DBLP、ORCID…） | **verified 社媒的主要来源**，每行一个档案，`pid` 是它出现的论文 |
| `openreview/hp_emails.jsonl` | 读过的主页 {len(hp_rows):,} 个：`all` 是页面上所有邮箱，`fit` 是和姓名对得上的，`social` 是 {{平台: {{url, conf}}}}，`error` 表示打不开 | 主页邮箱和社媒；`conf` 为 own（用户名对得上姓名）或 likely |
| `openreview/hp_social.jsonl` | 11-22 之前读过的主页补读的社媒 | 同上，和 hp_emails 合起来才完整 |
| `openreview/todo.json` | 待办论文（按缺口排序）：`pid`、`forum`、`gap`、`skip`（这篇里已经有邮箱的作者，不用再抓） | 断点续跑 |
| `openreview/papers_done.json` | 已抓完的论文 {len(done)} 篇（pid → 抓到的档案数） | 断点续跑：有了它和 todo.json，用你自己的 OpenReview 账号从断点接着跑，不会重复 |
| `emails/per_paper.json` | 每篇已读 PDF（{len(pp_rows):,} 篇）抽到的邮箱：`emails`、`authors`、`matched`、`unmatched` | 做 LaTeX 源码那一步时，用它判断哪些论文只有一个邮箱（`len(emails) <= 1` 而 `authors` 更多） |
| `emails/unsure.json` | {len(json.load(open(os.path.join(H, 'emails/unsure.json')))):,} 篇论文里姓名对不上的邮箱（`email` + 猜的作者） | **不能进发送清单**，要人工或再核对 |
| `emails/by_author.json` | 作者 id → 邮箱（姓名对得上的） | arXiv 轮的最终结果 |
| `progress_author.csv` | 逐人进度，{len(prof_rows) and 37218:,} 位作者一行：论文 PDF 读过没有、邮箱有没有和来源、OpenReview 档案、主页、确认的社媒、门户 CV、下一步（没有邮箱地址） | 和 D1 表 `progress_author` 内容一致；看「哪些人处理了、哪些没有」 |
| `progress_cv.csv` | 门户 CV 逐份进度，4,654 份一行：文字、字段抽取、预建 bot、是否写进 relay（没有邮箱地址） | 和 D1 表 `progress_cv` 一致 |

## 续跑 OpenReview 要注意

- `openreview/run.mjs` 在 GitHub 分支 `q/neurips-enrich-scripts`。它用已登录的 ego lite 浏览器，只开页面不调 API，每页隔 15–30 秒，每 25 页休息 10 分钟，第一次遇到限流就停，**从不解验证码**。
- **同一时间只能有一个人在跑**：我这边现在还在用 Yi 的账号跑；这份数据是 {stamp} 的快照。你要接着跑，先和 Yi 说，让我这边停掉，不然两边会重复抓、也更容易被限流。
- 限流后冷却时间翻倍：1 小时 → 2 小时 → 4 小时。

## Cloudflare 里的对应表（D1 `instagent-neurips-public-context`，**不含任何邮箱地址**）

- `or_profile`：每个 OpenReview 档案一行 —— `id`、`name`、`headline`、`pid`、`homepage`、`scholar`、`linkedin`、`github`、`x`、`dblp`、`orcid`、`s2`、`email_domains`（只有域名）、`n_links`
- `or_homepage`：每个读过的主页一行 —— `id`、`url`、`read`（yes / error）、`n_emails`、`n_fit_emails`、`social`（JSON）、`own_social`
- `pdf_paper`：每篇已读 PDF 一行 —— `paper_id`、`arxiv`、`n_emails`、`n_authors`、`n_matched`、`n_unmatched`、`or_done`
- 逐人进度是 `progress_author` / `progress_cv`（同样的内容也在上面两个 csv 里）。
- 例：`SELECT paper_id, n_emails, n_authors FROM pdf_paper WHERE n_emails <= 1 AND n_authors >= 3 ORDER BY n_authors DESC;`（只有一个邮箱的论文）

这些表是研发用的，线上不读。表每小时刷新一次（`python3 export_qi.py --d1`）。
"""
open(os.path.join(OUT, "README.md"), "w", encoding="utf-8").write(README)
zp = OUT + ".zip"
with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, fs in os.walk(OUT):
        for f in fs:
            z.write(os.path.join(root, f), os.path.relpath(os.path.join(root, f), os.path.dirname(OUT)))
os.chmod(zp, 0o600)
print("zip:", zp, os.path.getsize(zp) // 1024, "KB")

if "--d1" in sys.argv:
    out = ["DROP TABLE IF EXISTS or_profile;", "DROP TABLE IF EXISTS or_homepage;", "DROP TABLE IF EXISTS pdf_paper;",
           "CREATE TABLE or_profile (id TEXT PRIMARY KEY, name TEXT, headline TEXT, pid TEXT, homepage TEXT, scholar TEXT, linkedin TEXT, github TEXT, x TEXT, dblp TEXT, orcid TEXT, s2 TEXT, email_domains TEXT, n_links INTEGER, updated TEXT);",
           "CREATE TABLE or_homepage (id TEXT PRIMARY KEY, url TEXT, read TEXT, n_emails INTEGER, n_fit_emails INTEGER, social TEXT, own_social TEXT, updated TEXT);",
           "CREATE TABLE pdf_paper (paper_id TEXT PRIMARY KEY, arxiv TEXT, n_emails INTEGER, n_authors INTEGER, n_matched INTEGER, n_unmatched INTEGER, or_done TEXT, updated TEXT);"]
    for name, data in (("or_profile", prof_rows), ("or_homepage", hp_rows), ("pdf_paper", pp_rows)):
        for i in range(0, len(data), 150):
            out.append(f"INSERT INTO {name} VALUES " + ",".join("(" + ",".join(q(x) if not isinstance(x, int) else str(x) for x in row) + f",'{stamp}')" for row in data[i:i + 150]) + ";")
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False) as f:
        f.write("\n".join(out) + "\n"); fn = f.name
    r = subprocess.run(["arch", "-arm64", "npx", "--yes", "wrangler@4", "d1", "execute", "instagent-neurips-public-context", "--remote", "--yes", "--file", fn],
                       cwd=os.path.expanduser("~/Desktop/NeurIPS 2026/mail-service"), capture_output=True, text=True)
    os.unlink(fn)
    print("d1:", "ok" if r.returncode == 0 else "FAILED " + (r.stderr or r.stdout)[-300:])
