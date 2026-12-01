# NeurIPS 2026 的 D1 库：表、写入方与读取方

每张表由谁写、谁读、有没有个人信息、怎样导入，以本页为准。账号内全部 D1 库与表之间的关系见 [关系图](NEURIPS-D1-RELATIONS.html)（2026-11-29 的快照，行数随数据变化，关系以本页和代码为准）。行数为 2026-11-29 的只读计数。改表、删表或换写入方式前，先在全仓搜表名找读取方，并更新本页。受邀人与联系方式的设计见 [受邀人预建上下文](INVITEE-CONTEXT.md)。

## 规则

- 邮箱、电话只放私有库 `instagent-neurips-private-rnd`。公开库任何表都没有邮箱、电话、CV 编号列；新表也不能加。
- 人工迁移或导入线上库用 `wrangler d1 execute --command`。`--file` 导入会让整个库暂停，线上 Worker 正在读。crawl 的运行时写入走 Worker 的 D1 绑定。单条语句不超过 30,000 个字符（含 emoji、中日韩字符时，90,000 个字符就会超过 D1 单条 100 KB 的上限）。
- 整表替换时，先写 `<表>__new`，再用一条语句 `DROP TABLE <表>; ALTER TABLE <表>__new RENAME TO <表>` 换上，读取方不会读到写了一半的表。
- 每张表只有一个写入方。两个任务写同一张表曾经互相覆盖（11-24 的 `qi_` 表）。
- 公开库是线上库：一次只跑一条轻查询，不跑无索引的关联查询（11-28 一次相关子查询超过 CPU 上限，重置了线上库）。
- 删表前，先完整导出备份到 `~/intercontext-backups/`，再确认全仓没有读取方。

## `instagent-neurips-public-context`（公开库）

绑定：Relay（`PC_NEURIPS`，生产、staging、test）、neu.rip（`PC`）、search.neu.rip（`PUB`）、本地联调 `scripts/neurip-local/`。

| 表 | 行数 | 写入方 | 读取方 | 说明 |
| --- | --- | --- | --- | --- |
| `session` / `session_item` | 291 / 9,791 | `relink-relay/pool/pubctx_build.py` | Relay `public-context.js`、neu.rip、search | 官方日程 |
| `paper` / `paper_fts` / `item_fts` | 9,274 | `pubctx_build.py`（摘要 `pubctx_abstracts.py`） | 同上 | 论文与全文索引 |
| `sponsor` | 230 | `pubctx_build.py` | Relay、search | 赞助商 |
| `person` / `authorship` | 37,210 / 50,694 | `pubctx_build.py` | Relay、neu.rip、search | 作者与署名 |
| `edge` / `person_graph` / `possible_same` | 514,049 / 37,210 / 66 | `pubctx_build.py` | Relay、search | 合著关系图、疑似同一人 |
| `org` / `org_alias` | 1,261 / 2,702 | `pubctx_build.py` | Relay、search | 机构（ROR）与原始写法 |
| `link` / `source` | 774 / 9 | `pubctx_build.py` | search | 公开链接、资料来源 |
| `person_draft` | 604 | `relink-relay/pool/cv_drafts.py` | Relay、neu.rip（卡片、认领 bot） | `src` 为 `agents/<handle>.json`、`cv:<handle>` 或 `relay:<handle>` |
| `progress_author` / `progress_cv` | 37,218 / 4,671 | `relink-relay/pool/qi_enrich.py d1` | search（R&D） | 采集进度，只有标记，不含地址 |
| `or_profile` / `or_homepage` / `pdf_paper` | 36,525 / 23,018 / 9,211 | `qi_enrich.py d1` | 无 | 采集中间结果 |
| `dim_node` / `dim_edge` | 39,170 / 181,721 | **不在仓库里**（11-23 起由衣鹏的机器生成） | search 的 `neighbors` | 维度相近图；要重建或更新，需先找到生成脚本 |
| `attendee` | 7,116 | `relink-relay/pool/pubctx_attendee_public.mjs`（11-29） | Relay `public-context.js`（按机构找人、找求职者、按姓名查参会人） | 不含邮箱；`src` 为 `job-portal`（求职名单）或 `attendee-list`（旧参会名单），`job_seeking` 标记在找工作 |
| `side_event` / `side_event_person` / `event_person_link` / `social` | 121 / 577 / 27 / 2,215 | `relink-relay/pool/pubctx_from_search.mjs`（从 search 库复制） | 暂无 | `event_person_link` 只保留对上作者的行 |

`relink-relay/pool/pubctx_attendees.py` 已停用：它建的 `attendee` 表带邮箱。

## 已删除的表（2026-11-29，备份在 `~/intercontext-backups/neurips-retire-1129/`）

| 库 | 表 | 行数 | 原因 |
| --- | --- | --- | --- |
| 公开库 | `event` | 35 | 已被 `side_event` 取代；search 从 11-29 的版本起不再读取。`pubctx_build.py` 的全量导入仍会建这张表，导入后可再删 |
| 私有库 | `attendee` | 2,981 | 带邮箱的旧参会名单；其中 2,977 人已在求职名单里，另外 4 人已进入 `invitee`。`pubctx_attendee_public.mjs` 改为从备份读取这 4 人 |
| 私有库 | `contact_email` | 13,653 | 按姓名存、同名合并的邮箱，`findEmail` 改写后已没有读取方 |

## `instagent-neurips-private-rnd`（私有库）

绑定方是 `instagent-neurips-contacts`（`PRIV`，`relink-onepager/neurips-contacts/`，对外开放 RPC）、`andbot-join-staging` 和生产 `andbot-join`（均为 `PRIV`，NeurIPS 社交正文抓取）。

| 表 | 行数 | 写入方 | 读取方 | 说明 |
| --- | --- | --- | --- | --- |
| `invitee` | 20,858 | `relink-relay/pool/invitee_build.mjs load`、`invited`、`own`，联系方式服务（状态和 `handle`），新增 `andbot-join-staging`（通过 `PRIV` 一次性绑定 `handle`） | 联系方式服务、staging Join | 受邀人与状态，`handle` 与 `invitee_id` 一对一 |
| `contact_candidate` | 30,431 | `invitee_build.mjs load` | 联系方式服务 | **含邮箱、电话** |
| `contact_decision` / `contact_access` | — | 联系方式服务 | 联系方式服务 | 本人的确认、访问记录（不记值） |
| `author_contact` | 37,218 | `qi_enrich.py contacts` | 两个 Join Worker 的 crawl 查询作者编号、姓名及已验证的社交链接。`invitee_build.mjs` 读同源本地 CSV | **含邮箱**，作者联系方式的来源 |
| `person_social_text` | — | 两个 Join Worker 的 crawl | `relink-relay/pool/social/report.mjs` | 按 run 保存正文预览、字符数、日期、哈希和 R2 引用 |
| `person_social_image` | — | 两个 Join Worker 的 crawl | `relink-relay/pool/social/report.mjs` | 按受邀人、SHA-256 和 run 保存的图片元数据及首选头像 |
| `person_social_status` | — | 两个 Join Worker 的 crawl | crawl 进度接口及 `relink-relay/pool/social/report.mjs` | 每批次、受邀人和平台的结果与失败原因 |

在私有库用 `--command` 应用 [crawl-schema.sql](../andbot-join/crawl-schema.sql)。正文全文和原图位于 staging 的 `CRAWL` 桶。见 [NeurIPS 社交正文抓取设计](NEURIPS-SOCIAL-CRAWL.md)。

## `neurip-search-rd`（search.neu.rip 的库）

绑定：search.neu.rip（`RD`）。写入方都是 `neurip-search/build_*.py`，在衣鹏的机器上运行；公开库表的副本每天同步一次。

| 表 | 行数 | 说明 |
| --- | --- | --- |
| `jobseeker` | 7,114 | 招聘门户名单，**含邮箱**；编号为邮箱 SHA-1 前 12 位，与 `att:` 编号同规则 |
| `cv` / `cv_phone` | 4,681 / 2,352 | CV 抽取内容、CV 中的电话（**含电话**） |
| `contact` | 14,167 | 按姓名存的邮箱，search 的内部模式在用。没有人员编号：按姓名回填时，只给作者表和求职者表里恰好一人用这个名字的行（11-30，`neurip-search/worker.js` 的 `onePerson`） |
| `social` / `side_event` / `side_event_person` / `event_person_link` / `js_paper` | — | 公开页面数据与关联 |
| `person` 等副本 | — | 公开库表的每日副本 |
| `viewer` / `usage` / `seen` / `ask_log` | — | search 自己的运营记录 |

本仓库读取它的脚本：`invitee_build.mjs fetch`、`pubctx_from_search.mjs`、`pubctx_attendee_public.mjs`。
