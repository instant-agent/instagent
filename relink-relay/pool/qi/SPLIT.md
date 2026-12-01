# NeurIPS 2026 作者补全：OpenReview 分工（qi ⇄ 原负责人，2026-11-24）

qi 的 OpenReview 账号已经申请好了。从现在起**两个账号并行**，各抓各的，页面不重复，结果最后合并成一份。

## 1. 一句话分工

| | 谁 | 抓什么 | 账号 |
|---|---|---|---|
| **终版 PDF** | **qi** | 不在 arXiv 上的论文的 OpenReview 终版 PDF（3,650 篇），拿邮箱 | qi 的 |
| **作者档案** | **你** | 论文页 → 作者档案页（Personal Links），再读主页，拿社媒、主页和邮箱 | Yi 的（不变） |

**为什么这样分**：
- 两边打开的网址完全不同（`pdf?id=…` 和 `forum?id=…`、`profile?id=…`），不会把同一页打开两遍。
- 账号不同、机器不同，限流各算各的。
- 你现在的 `run.mjs` 只抓档案、从来不抓 PDF，所以你那边照常跑就行，只需要改一下顺序（见第 2 节）。

## 2. 你需要做的唯一改动：调整待办顺序

**问题**：qi 要读 PDF 的 3,650 篇论文里，有 3,487 篇也在你的档案待办里，而且排得很靠前（待办按缺口排序，不在 arXiv 上的论文缺口最大）。这批论文的作者邮箱，PDF 一篇只要 1 页就能拿到；你走「论文页 → 档案页 → 主页」要好几页。**两边会在同一批人身上重复补邮箱。**

**改法**：把这 3,487 篇挪到待办的最后。
- 先抓那 **约 4,560 篇已经在 arXiv 上读过 PDF、但作者还缺邮箱的论文**。对这批论文，档案 → 主页是唯一的免费路线。
- 最后再抓 qi 的 PDF 负责的那批。到那时邮箱基本有了，抓档案只是为了补社媒，社媒照样不会少。

**操作**（停掉 `run.mjs` 后执行一次，再重启）：

```bash
cd relink-relay/pool
cp openreview/todo.json openreview/todo.before-split.json
python3 -c "import json;t=json.load(open('openreview/todo.json'));q=set(json.load(open('qi/pdf_papers_qi.json'))['pids']);t.sort(key=lambda x:x['pid'] in q);json.dump(t,open('openreview/todo.json','w'))"
```

- `qi/pdf_papers_qi.json` 在 qi 发给你的数据目录 `neurips-handback-qi-1124/pool/qi/` 里，就是 qi 负责的 3,650 篇论文。
- 排序是稳定的：两组内部原来按缺口排的顺序都不变。已经抓完的论文（`papers_done.json`）不受影响。
- 在 11-23 的快照上试过：8,184 篇里，前 4,652 篇是 PDF 帮不上忙的，后面全是 PDF 那批。

## 3. D1：两边各写各的表，不再互相覆盖

现在你的 `export_qi.py` 每小时会把五张研究表（`progress_author`、`progress_cv`、`or_profile`、`or_homepage`、`pdf_paper`）整张覆盖一次。qi 这边写进去也会被覆盖。

- **你**：照常写这五张表，不用改。
- **qi**：改写到带 `qi_` 前缀的表（`qi_progress_author`、`qi_pdf_paper` 等），不碰你的五张表。
- **合并后**：等两边都抓完，统一成一套表、一个每小时刷新，到时候再商量保留谁的脚本。

请顺手修一个小问题：你的 `progress_author` 里有 4 行的 `institution` 填的其实是邮箱（作者 id 55558、70980、270998、457376），导出时把邮箱清掉就行（qi 用的正则：`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`）。

另外提醒：`contact_email` 和 `attendee` 已经从 public-context 挪到了单独的 `instagent-neurips-private-rnd`（不绑任何 worker），**请不要在 public-context 里重建这两张表**。

## 4. 交换文件（每天一次，或者各自跑完一大段时）

都是本机文件，**含邮箱的只能 AirDrop 或当面传**，不进 git，不上传。

| 方向 | 文件（`relink-relay/pool/` 下） | 用途 |
|---|---|---|
| 你 → qi | `openreview/profiles.jsonl`、`papers_done.json`、`hp_emails.jsonl`、`hp_social.jsonl` | qi 合并出逐人的进度表和联系表 |
| qi → 你 | `openreview/pdf_done.json`、`emails/by_author_more.json`、`per_paper_more.json`、`unsure_more.json`、`progress/author_contacts.csv` | PDF 读过哪些、补到了哪些邮箱 |

合并由 qi 用 `qi_enrich.py build` 来做：它读你的档案文件，加上 qi 的 PDF 结果和 API 缓存，产出 `progress_author_new.csv`（不含邮箱）和 `author_contacts.csv`（含邮箱，只有作者来源）。代码在分支 `q/neurips-enrich-qi`。

## 5. 规矩（两边一致）

- 节奏：每页隔 15–30 秒，每 25 页休息 10 分钟。
- 第一次遇到验证页或限流就停，冷却 1 小时 → 2 小时 → 4 小时；**从来不解验证码**。
- 社媒分两级：本人挂出的标 `verified`，按名字找到的标 `likely`，两者不混。
- 姓名对不上的邮箱放进 `unsure`，不进发送清单。
- CV 和门户数据不进 git、不进 public-context，交出去的清单要去掉 `cv-file`、`cv-text`、`portal` 来源。

## 6. 预计

| | 页数 | 速度 | 时间 |
|---|---|---|---|
| qi：终版 PDF | 3,650 | 一个账号一天约 900–1,900 页 | **约 2–4 天** |
| 你：档案（先抓 arXiv 那 4,560 篇） | 论文页 + 档案页，约 2.5 万页 | 同上 | 单账号要两周以上；想加快，就要加账号 |

PDF 预计能给 4,000–5,000 位作者补上邮箱，是接下来邮箱的主要增量。

## 7. 要你回复的

1. 同意这个分工吗？同意的话，按第 2 节调整一下待办顺序。
2. 第一次交换文件约在什么时候？建议 qi 的 PDF 跑满一天后。
3. 你的每小时导出，能不能顺手把 institution 里的邮箱清掉（第 3 节）？
