# NeurIPS 2026 作者邮箱和社媒补全：交还报告（qi → 原负责人，2026-11-24）

> ⚠️ 这份报告本身不含邮箱，可以放进 git。但配套的数据目录 `neurips-handback-qi-1124/` 里有真实邮箱，**只能 AirDrop 或当面拷**：不进 git，不上传，不发群。

## 0. 为什么交还

qi 的 OpenReview 账号还在审核，剩下的大头（终版 PDF 和档案）都要用 OpenReview，qi 这边暂时做不了。另外，你那边的 OpenReview 抓取和每小时导出一直开着（见第 4 节），两边同时写 D1 会互相覆盖。所以工作交还给你，由你一个人继续。

## 1. 结果概览（对比交接时 11-23 22:58 的 `progress_author.csv`）

| | 交接时 | 现在 | 变化 |
|---|---|---|---|
| 作者总数 | 37,218 | 37,218 | |
| 有邮箱的作者 | 7,985 | **8,131** | **+146** |
| 有已核实社媒的作者 | 495 | **1,555** | **+1,060** |

邮箱来源：arxiv-pdf 7,716 · 主页 570 · LaTeX 318。LaTeX 那 318 个全都和 PDF 里的重复，所以 LaTeX 没有带来新的人。

**已核实社媒**（本人自己挂出来的）和**可能是本人**（按名字找到的）的账号数：

| 平台 | 交接时（已核实） | 现在（已核实） | 现在（可能是本人） |
|---|---|---|---|
| Google Scholar | 372 | 1,243 | 332 |
| LinkedIn | 261 | 916 | 273 |
| GitHub | 192 | 353 | 530 |
| X | 141 | 239 | 311 |
| Bluesky | 4 | 18 | 33 |
| Hugging Face | 3 | 10 | 40 |

**这 1,060 人的增量，大约 3/4 是重新统计出来的，不是新抓的**：
- 交接时的 `own_social` 只统计了从主页上找到的社媒。
- OpenReview 档案里本人挂的 Scholar 和 LinkedIn 早就抓到了，但没算进去，这次算进来了。

真正新抓到的来源有三个：
- **ORCID**：本人填的链接，1,347 条记录。
- **GitHub 个人页**：本人填的 X 账号和博客，500 个账号。
- **693 个新主页**：从 ORCID、GitHub、S2 里发现的。

## 2. 做了什么

### 2.1 D1（`instagent-neurips-public-context`）

1. **CV 和门户邮箱挪出了线上库**：
   - `contact_email`（13,653 行）和 `attendee`（2,981 行）先备份到 qi 本机 `pool/private_backup/`。
   - 再迁到新建的 **`instagent-neurips-private-rnd`**（id `69a91883-4ea2-434a-90a0-919d73b10e2f`）。这个库**不绑任何 worker**。
   - 最后从 public-context 里删掉了。删之前确认过：线上代码只用固定的查询，从来不读这两张表。
   - ⚠️ **请不要在 public-context 里重建这两张表**。研发核对时请查 `instagent-neurips-private-rnd`。
2. **五张研究表**（`progress_author`、`progress_cv`、`or_profile`、`or_homepage`、`pdf_paper`）：qi 用新结构上传过一次，后来被你的 `export_qi.py` 覆盖回了旧结构（见第 4 节）。新版本在交还目录 `pool/progress/` 里。

### 2.2 修掉的问题

| 问题 | 原因 | 修法 |
|---|---|---|
| `or_profile` 的 GitHub 和 X 两列全是空的 | OpenReview 的 Personal Links 根本没有 GitHub、X 这两种类型，大家都填在「Homepage」那一栏 | 改成**按链接域名**分类。档案里实际有 77 个 github.com、1 个 x.com |
| `contact_email` 按名字存，同名的人会被合并 | 作者里有 1,733 个名字对应不止一个人；`contact_email` 里有 298 个名字下挂了多个人的邮箱 | 作者来源一律按 `author_id` 存（`author_contacts.csv`） |
| `progress_author` 有 4 行 institution 里填的是邮箱 | 源数据录错了 | 重建时清空。**你的 `export_qi.py` 还会把它们写回 D1，请也加上这一步** |
| `progress_author` 比 `person` 多 8 个人 | `papers_sync` 同步了新论文，但 `person` 没有跟着重建 | 按并集处理。建议重建一次 `person` |
| `run.mjs` 抓姓名和 headline 时写死了 "Peng Yi" | 用的是登录账号在导航栏显示的名字，换个账号就失效 | `qi/or.mjs` 改成从页面标题取（**这一点还没在登录状态下验证过**） |

### 2.3 新来源各自的产出

| 来源 | 跑了多少 | 产出 | 结论 |
|---|---|---|---|
| Semantic Scholar 论文批量接口 | 5,561 篇（有 arXiv id 的） | 作者 S2 id、ORCID、DBLP、主页（多数为空） | 主页只算「可能是本人」 |
| OpenAlex | 1/9,274 | — | 不带 key 时同一 IP 每天有免费额度，很快就用完（429，UTC 零点重置）。**要么申请免费 key，填进 `OPENALEX_KEY`，要么分很多天跑** |
| ORCID 公开记录 | 1,347 条 | 本人填的链接：主页 275、Scholar 75、LinkedIn 52、GitHub 41、X 25 | 姓名对得上，就算「已核实」 |
| GitHub `gh api users/<u>` | 500 个账号 | X 30、博客/主页 23、粉丝数 276 | 只信「已核实」的 GitHub 账号上挂的东西 |
| arXiv LaTeX 源码 | 876/4,692 篇后**停掉** | 677 个邮箱，只有 **2 个**是 PDF 里没有的；222 篇没有源码 | **产出太低，已从流程里去掉**：PDF 里只写通讯作者邮箱的论文，源码里通常也一样 |
| 新主页（hp_read 的规则） | 693 个（51 个打不开） | 277 个有对得上姓名的邮箱 → 有邮箱的人 **+132**；已核实社媒的人 +119 | 见下面的注意事项 |

**注意**：693 个主页里有 388 个来自 S2，S2 给的主页本身只算「可能是本人」。这些页面上挂的社媒一律标「可能是本人」；但页面上**对得上姓名**的邮箱（169 个）算进了有邮箱的人数。抽查过 5 个都对，不过 S2 给错主页的可能性比 ORCID 高。要更严的话，可以把这 169 个挪进 `unsure`。

### 2.4 规则（和交接文档一致，有两处收紧）

- **已核实**：本人自己挂出来的。来源包括 OpenReview 的 Personal Links；本人主页上用户名对得上姓名的链接；本人的 ORCID 记录；已核实的 GitHub 账号上填的 X 和博客。
- **可能是本人**：按名字找到的，或者来自 S2、来自用户名对不上姓名的主页链接。两类分开记，不混在一起。
- 收紧的两处：
  - 主页上的社媒，用户名对不上姓名的，从「已核实」降成「可能是本人」。
  - Medium 和知乎没有统计。

## 3. 文件在哪里

### 3.1 代码：分支 `q/neurips-enrich-qi`（从 `q/neurips-enrich-scripts` 拉出来的）

| 文件 | 作用 |
|---|---|
| `relink-relay/pool/qi_enrich.py` | 主脚本，按步骤跑：`pdftodo`、`pdftext`、`latex`、`match`、`s2`、`openalex`、`orcid`、`github`、`homepages`、`build`、`d1` |
| `relink-relay/pool/qi/or.mjs` | 用 Playwright 驱动一个独立的 Chrome profile，代替 ego-browser：`login` / `profiles` / `pdf`。节奏和停止规则和 `run.mjs` 一样。**还没在登录状态下跑过** |
| `relink-relay/pool/qi/or.sh` | 外层循环：先 PDF 后档案，遇到验证页就停，冷却 1 小时 → 2 小时 → 4 小时 |
| `relink-relay/pool/qi/refresh.sh` | 每小时跑一次 `build` + `d1`（**增量上传**：只传有变化的行，用普通 SQL 分批执行；用文件导入的话，导入期间整个库都会暂停服务） |
| `relink-relay/pool/qi/package.json` | `playwright@1.49.1`；Python 用 `qi/.venv`（`pypdf==5.1.0`） |
| `relink-relay/pool/.gitignore` | 新加：`progress/`、`private_backup/`、`openreview/.pw-profile/`、`api/`、`latex/` |

你要是继续用 ego-browser 和 `run.mjs`，`or.mjs` 可以不用；`qi_enrich.py` 两种方式都能接。

### 3.2 数据：`neurips-handback-qi-1124/`（19 MB，含邮箱，只能本地传）

按 `relink-relay/pool/` 下面的相对路径放回去就行，这些路径都已经被 git 忽略：

| 路径 | 内容 |
|---|---|
| `pool/progress/progress_author_new.csv` | 新版逐人进度：37,218 行，比原来多了 `paper_or_pdf_read`、`latex_read`、`likely_social` 三列，**不含邮箱** |
| `pool/progress/author_contacts.csv` | ⚠️ **含邮箱**：每人一行，`author_id`、邮箱和各自来源、主页、X、LinkedIn、GitHub、Scholar、HF、Bluesky、ORCID，每个账号都写明「已核实/可能是本人」和来源。**只有作者来源，没有 cv 和 portal** |
| `pool/progress/progress_cv_new.csv` | 原样保留，没有改过（qi 这边没有 CV 文件） |
| `pool/progress/or_profile.csv` / `or_homepage.csv` / `pdf_paper.csv` | D1 对应三张表的新版本：GitHub/X 按域名分列，只有邮箱域名 |
| `pool/progress/report.json` | 汇总数字 |
| `pool/emails/by_author_more.json` / `per_paper_more.json` / `unsure_more.json` | LaTeX 这一轮的匹配结果。`emails.py match` 会根据 `emails/txt/` 重写 `by_author.json`，所以新来源单独存，不和它混 |
| `pool/emails/latex_done.json`、`pool/emails/txt_more/*.src` | LaTeX 读过哪些（876 篇），以及源码里 `@` 前后的文字片段 |
| `pool/api/s2.json` / `openalex.json` / `orcid.json` / `github.json` | API 缓存，可以接着跑 |
| `pool/api/hp_more.jsonl` | 693 个新主页的读取结果：`all`、`fit`、`social`，以及主页地址的来源和可信度 |
| `pool/api/*.log` | 各轮的日志 |

**没有放进来的**：
- `private_backup/`：`contact_email` 和 `attendee` 的备份，含 CV 和门户邮箱。原件在你那边，这份留在 qi 本机，不再流转。你确认 `instagent-neurips-private-rnd` 没问题后，qi 就删掉它。
- `api/d1_core.sqlite`：从 D1 导出的 person / authorship / paper，随时可以重新导：`wrangler d1 export … --table person --table authorship --table paper`。

## 4. ⚠️ 冲突：你那边一直在跑

- 11-23 23:44 到 11-24 06:51（北京时间），你的 `export_qi.py` 大约每小时把五张研究表**整张覆盖成旧结构**一次。qi 上传的新结构、GitHub/X 的修复、institution 的清理，在线上都被覆盖掉了。
- `or_profile` 从 1,514 涨到 **2,016**，说明你的 OpenReview 抓取也一直在跑。
- qi 已经停掉了自己的 `refresh.sh`，现在 D1 只有你一个人在写。

**接手后建议**：
1. 用你最新的 `profiles.jsonl`、`papers_done.json`、`hp_emails.jsonl`、`hp_social.jsonl`，加上这份交还目录的数据，跑一次 `qi/.venv/bin/python qi_enrich.py build`。
2. 用 `FULL=1 … d1` 整表上传一次新结构。或者把 `qi_enrich.py` 里的这几处修复合进你的 `export_qi.py`：按域名分列、清理 institution、按 `author_id` 存。
3. 每小时刷新只留一套，你的或者 `qi/refresh.sh`，二选一。

## 5. 剩下的工作（按 `next_step` 分组）

| 下一步 | 人数 | 依赖 |
|---|---|---|
| 读 OpenReview 终版 PDF（论文不在 arXiv 上，`qi/pdf_todo.json` 有 3,650 篇） | 14,652 | OpenReview 账号；`node qi/or.mjs pdf` 或你自己的脚本 |
| 抓 OpenReview 档案，再读主页 | 13,429 | OpenReview 账号 |
| 有邮箱，还要找社媒 | 7,688 | 档案和主页 |
| 已完成（有邮箱，也有已核实社媒） | 443 | — |
| 免费来源都试过了 | 1,005 | 要不要付费补全，由 Yi 决定 |

邮箱接下来的主要增量要靠 OpenReview 终版 PDF：按交接文档的估计，能补 4,000–5,000 位作者，按慢节奏大约要 35–40 小时。

## 6. 还要 Yi 决定的（没变）

- 付费补全：建议等免费来源全做完再定。
- 用打码域名拼出来的邮箱，要不要付费验证。
- 只有门户邮箱、不是作者的人，要不要进第一批发送：建议第一批只发作者。

## 7. 怎么跑（在 `relink-relay/pool/` 下）

```bash
cd qi && npm install --ignore-scripts && python3 -m venv .venv && .venv/bin/pip install pypdf==5.1.0 && cd ..
qi/.venv/bin/python qi_enrich.py build                    # 重建进度表和联系表
SSL_CERT_FILE=/etc/ssl/cert.pem qi/.venv/bin/python qi_enrich.py homepages,build   # 读新发现的主页
OPENALEX_KEY=… qi/.venv/bin/python qi_enrich.py openalex,orcid,github,build        # 补 ORCID 链路
node qi/or.mjs login && bash qi/or.sh                     # OpenReview（PDF → 档案），用 Playwright 时
FULL=1 qi/.venv/bin/python qi_enrich.py d1                # 整表重传（第一次用新结构时）
```

D1 命令需要 `CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44`，脚本里已经写好了。
