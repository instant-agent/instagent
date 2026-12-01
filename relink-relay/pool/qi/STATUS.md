# NeurIPS 2026 作者邮箱 + 社媒补全：任务说明与进度（qi，2026-11-27 15:30，已停止）

> 给接手的 agent：这份是**当前有效**的任务说明。`HANDBACK.md` 是 11-24 准备「交还」时写的，后来改成了分工（`SPLIT.md`），其中的数字已过时，只当历史看。
> 带邮箱的数据**不进 git**（本机的这些目录都被 git 忽略）。邮箱可以进 D1，但只进不绑定任何 Worker 的 `instagent-neurips-private-rnd`，不进 public-context（11-28 qi 更正：最初交接文档里"不上传"的说法是错的）。

## 1. 目标

对 NeurIPS 2026 的每位作者（37,218 人），拿到：
- **能发信的邮箱**：用来发邀请，目标 3 万封。
- **能确认是本人的社媒**：X、LinkedIn、GitHub、Google Scholar、Hugging Face、Bluesky、主页。

## 2. 分工（11-24 起，见 `SPLIT.md`）

| 谁 | 做什么 | 账号 |
|---|---|---|
| **qi（本分支）** | 只读 OpenReview **终版 PDF**（不在 arXiv 上的论文），拿邮箱 | qi 的 OpenReview 账号 |
| 原负责人 | OpenReview **作者档案** → 主页，拿社媒 / 主页 / 邮箱 | Yi 的账号 |

- 两边的网址完全不同，页面不会重复。**不要抓作者档案**（`qi/or.sh` 的 `MODES` 保持默认 `pdf`）。
- D1（11-28 起）：两边都抓完并已合并，五张研究表统一回**无前缀**表（`progress_author`、`progress_cv`、`or_profile`、`or_homepage`、`pdf_paper`），由本分支的 `qi_enrich.py d1` 写入，基准在 `progress/d1_last/`。原负责人的每小时任务已停，**不要再开**，否则两边会再次互相覆盖。旧的 `qi_` 表不再更新（`D1_PREFIX=qi_` 仍可写入）。search.neu.rip 的 R&D 模式会读 `progress_author` 和 `progress_cv`。

## 3. 当前进度（11-27 15:30，PDF 轮已按 qi 的要求停止）

| | 交接时（11-23） | 现在 |
|---|---|---|
| 有邮箱的作者 | 7,985 | **9,638** |
| 有已核实社媒的作者 | 495 | **1,555** |

**OpenReview 终版 PDF**：
- 已读 **1,197 / 3,650** 篇，全部成功（没有 404 / 失败）。剩 2,453 篇，涉及 8,809 个作者位次。断点在 `openreview/pdf_done.json`，续跑不会重复。
- 1,179 篇抽出 3,169 个邮箱，2,060 个对上了作者，**1,705 位作者第一次有邮箱**。
- 速度：稳定每小时 21–24 篇（每篇隔 2–3 分钟，每 25 篇休息 10 分钟）。剩下的单账号约 **4.5 天**。

**邮箱来源**（一个人可能多个来源）：arXiv PDF 7,716 · OpenReview PDF 1,787 · 主页 568 · LaTeX 307。

**已核实社媒**：Scholar 1,243 · LinkedIn 916 · GitHub 353 · X 239 · Bluesky 18 · HF 10。另有「可能是本人」的另记一列，不混在一起。

**`next_step` 分布**：

| 下一步 | 人数 | 谁做 |
|---|---|---|
| 读 OpenReview 终版 PDF | 6,899 | qi（已停，可续跑） |
| OpenReview 档案 → 主页 | 19,219 | 原负责人 |
| 有邮箱，还要找社媒 | 9,139 | 档案 / 主页 |
| 已完成（邮箱 + 已核实社媒） | 499 | — |
| 免费来源都试过了 | 1,461 | 付费补全由 Yi 决定 |
| 读主页 | 1 | 随时可跑 |

## 4. 运行状态：**11-27 15:30 全部停止**（PDF 轮、每小时刷新、巡检）

停止时已把积压的 PDF 全部抽文本、匹配、build，并增量上传到 D1 的 `qi_` 表（`qi_progress_author` 里 9,638 人有邮箱，和本地一致）。本地没有积压，D1 和本地一致。要续跑按第 7 节「恢复」做。

之前在跑的是：

| 进程 | 作用 | 日志 |
|---|---|---|
| `bash qi/or.sh` | PDF 轮：每 200 篇一批，批后自动 `pdftext,match,build`；遇到 429 / 验证页就停，冷却 1h→2h→4h 后重试 | `openreview/or_round.log` |
| `bash qi/refresh.sh` | 每小时 `build` + 增量上传五张研究表到 D1 | `progress/refresh.log` |
| 每小时巡检（Claude cron，会话级） | 查进程、进度、D1 安全，积压 PDF > 30 个时手动 `pdftext,match,build` | — |

这些都随 Claude 会话存活，会话结束就会停（11-26 停过 10 小时）。

## 5. 代码（本分支 `q/neurips-enrich-qi`，`relink-relay/pool/` 下）

| 文件 | 作用 |
|---|---|
| `qi_enrich.py` | 主脚本，分步骤：`pdftodo` `pdftext` `latex` `match` `s2` `openalex` `orcid` `github` `homepages` `build` `d1` |
| `qi/or.mjs` | Playwright 驱动独立 Chrome profile（`openreview/.pw-profile`，已登录 qi 账号）：`login` / `pdf` / `profiles` |
| `qi/or.sh` | PDF 轮外层循环（默认只跑 pdf） |
| `qi/refresh.sh` | 每小时 build + d1 |
| `qi/SPLIT.md` | 和原负责人的分工说明 |
| `qi/HANDBACK.md` | 11-24 的交还报告（已过时，仅作历史） |
| `qi/package.json` | `playwright@1.49.1`；Python 用 `qi/.venv`（`pypdf==5.1.0`） |

### 关键实现和踩过的坑

1. **下载 PDF 要在浏览器页面里 `fetch`，不能用 `ctx.request`。** Node 自己的连接到 openreview.net 只有约 12 KB/s，13 MB 的 PDF 要 10 分钟以上；Chrome 的 fetch 34 MB 只要 12 秒。
2. **OpenReview 不支持 Range**（`accept-ranges: none`）。所以在页面里读流，读到前 400 KB（`PDF_BYTES`）就 `cancel()`。邮箱都在第 1 页。
3. **截断的 PDF 用 pypdf 解析不了**（没有 xref）。`raw_pdf_text()` 直接 inflate 每个完整 stream，拼 Tj/TJ 的字符串。在 arXiv 2511.19741 上验证过：前 400 KB 和完整 PDF 找到的 5 个邮箱完全一样。
4. **PDF 限流是按数量，不是按间隔。** 15–30 秒和 45–75 秒两种间隔，都是读到第 26–27 篇就 429。改成 120–180 秒（约 24 篇/小时）以后再没出现过 429。**不要加快。**
5. **邮箱前面会粘上单词**（PDF 抽文本丢了空格：`Corresponding author: dcyang@` → `authordcyang@`）。`unglue()`：去掉开头的 to / author / contact / email 等词以后，如果和姓名的匹配分不降，就用去掉后的。Tolomei、Atefeh 这种本来就是这样开头的名字会保留。已改正 45 个。
6. **有的 PDF 会让正则卡死**（CPU 100%）：正则改成线性写法，每个文件最多 30 秒（`signal.alarm`）。
7. **`emails.py match` 会根据 `emails/txt/` 重写 `by_author.json`**，而 `emails/txt/` 没交过来。所以新来源单独存到 `emails/*_more.json`，由 `build` 合并。**不要在这台机器上跑 `emails.py match`。**
8. **D1 增量上传**：只传有变化的行（基线在 `progress/d1_last_qi/`），用 `--command` 分批执行。`--file` 导入会让整个库暂停服务，而线上 worker 也在用这个库。
9. OpenReview 的 Personal Links 没有 GitHub / X 这两种类型（大家填在 Homepage 栏），所以按**链接域名**分类。
10. **LaTeX 源码已停**：读了 876 篇，只多出 2 个 PDF 里没有的邮箱，已从 `next_step` 里去掉。
11. **OpenAlex 不带 key 会被限流**：按 IP 给一点每日免费额度，很快用完（429，UTC 零点重置）。现在只跑了 1/9,274。有 key 的话设 `OPENALEX_KEY`。

## 6. 数据在哪（本机，全部 git 忽略）

| 路径 | 内容 |
|---|---|
| `openreview/pdf_done.json` | PDF 读过哪些（pid → ok/404/…），断点 |
| `openreview/pdf_errors.json` | 同一篇失败次数（3 次记为 `error3`，不再重试） |
| `qi/pdf_todo.json` | PDF 待办（作者多的在前） |
| `emails/txt_more/` | PDF / LaTeX 抽出的文字 |
| `emails/by_author_more.json` 等 | 新来源匹配结果（含邮箱） |
| `api/` | S2 / OpenAlex / ORCID / GitHub 缓存、`hp_more.jsonl`、`d1_core.sqlite`（person / authorship / paper 的副本） |
| `progress/progress_author_new.csv` | 逐人进度（**不含邮箱**），对应 D1 `progress_author` |
| `progress/author_contacts.csv` | ⚠️ **含邮箱**：每人邮箱 + 来源 + 各平台账号（已核实 / 可能是本人）。只有作者来源，没有 cv 和 portal。`qi_enrich.py contacts` 把它按 `author_id` 同步到 D1 `instagent-neurips-private-rnd.author_contact`（只传变化的行，基准在 `progress/d1_last_private/`） |
| `progress/report.json` | 汇总数字 |
| `private_backup/` | ⚠️ `contact_email` / `attendee` 的备份（含 CV 和门户邮箱）。原表已迁到 D1 `instagent-neurips-private-rnd`。等原负责人确认后删除 |

D1 用 `CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44`，wrangler 已用 qi 的账号做了 OAuth 登录。

## 7. 常用操作（在 `relink-relay/pool/` 下）

```bash
# 状态
pgrep -fl "or.sh|or.mjs|refresh.sh"
tail -3 openreview/or_round.log
python3 -c "import json;from collections import Counter;print(Counter(json.load(open('openreview/pdf_done.json')).values()))"
cat progress/report.json

# 恢复（会话结束、进程停了之后）
qi/.venv/bin/python qi_enrich.py pdftext,match     # 先处理积压的 PDF
LIMIT=1 node qi/or.mjs pdf                         # 试读 1 篇，确认登录还有效
bash qi/or.sh >> openreview/or_round.log 2>&1 &    # PDF 轮
bash qi/refresh.sh >> progress/refresh.log 2>&1 &  # 每小时刷新

# 登录失效（日志出现 "probe failed … signed out"）：停掉 or.sh，让 qi 本人在弹出的 Chrome 里登录
node qi/or.mjs login
```

注意：
- 同一时间只能有一个 `or.mjs`，它们共用同一个浏览器 profile。重启前要确认旧进程已经退出（`pkill -f or.mjs`）。
- 冷却期间（日志里有 `cooldown_s`）照规矩等，不要绕过，**绝不解验证码**。

## 8. 规矩（必须遵守）

- 遇到限流第一次就停，从来不解验证码，冷却时间翻倍。
- 社媒分两级：本人挂出的是 `verified`，按名字找到的是 `likely`，不混在一起。
- 姓名对不上的邮箱放进 `unsure`，不进发送清单。
- CV 和门户数据不进 git、不进 public-context D1、不上传、不交给第三方。交出去的清单要去掉 `cv-file`、`cv-text`、`portal` 来源。
- 上传前会逐行检查，不能含邮箱地址；只传有变化的行，不用 `--file`。
- 付费补全、打码域名拼邮箱的验证、门户非作者进不进第一批发送：**由 Yi 决定，不要自己开**。

## 9. 待办 / 还没有回音的

1. **PDF 轮续跑**：剩 2,453 篇，约 4.5 天；跑完后 `build` + `d1`。
2. 原负责人：`SPLIT.md` 里要他把 qi 的 PDF 负责的论文排到档案待办最后，以及约定交换文件，这两件事还没有回音。他的每小时导出还在写无前缀表（11-26 19:14 还在写）。
3. ~~两边都跑完后合并、统一成一套表~~：11-28 已完成。另一台 Mac 的交接文件和衣鹏的文件都已合并，有邮箱的作者 15,611 位（旧基线 9,638），D1 统一写无前缀表。合并脚本和备份在本机 `~/intercontext-backups/neurips-merge-1128/`（不进 git）。
4. `private_backup/`：等原负责人确认 `instagent-neurips-private-rnd` 的数据没问题后删除。
5. 可选：申请 OpenAlex key，补 ORCID 链接，能多拿一些已核实社媒。
6. 预计上限：PDF 全部读完，有邮箱的作者大约 **10,500–11,000 人**，离 3 万还差很多。剩下的要不要付费补全，由 Yi 决定。
