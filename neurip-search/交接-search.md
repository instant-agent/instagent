# search.neu.rip 交接（side project，11-23）

> **11-23 已接手并完成下文三件事**（已部署，浏览器实测通过）：
> 1. `neurip-search-rd` 已灌好：jobseeker 7,073 人（去重后）、cv 4,626 份、2,651 人对上论文作者。build_rd.py 的 INSERT 改成按大小分批（≤80 KB，D1 单条上限 100 KB）。worker 绑定 `RD`，jobseeker / cv 只在 R&D 模式可查，和公共表混查会报错让模型分两步。
> 2. sql 给页面最多 2,000 行、给模型 200 行；回答下面显示最大的那张结果表 + 「下载 CSV」，每条查询也各有 CSV。工具调用上限 14 轮，最后一轮强制作答。
> 3. 4,654 份 CV 全部传进私有 R2 `neurip-search-cvs`（upload_cvs.py，可续传；含少量 jpg/png/pptx/xlsx/zip）。结果表里有 cv_id 的行有「CV」按钮，带 key 下载，文件名 = 姓名-cv_id。
> 实测：「做大模型/agent 的 2026–27 毕业博士生」→ 207 人；「悉尼有 CV 做多模态的」→ 440 人，CV 下载为真 PDF。
> 之后按用户要求又改了（11-23 晚）：
> - 结果表：不显示任何 id 列，职务/头衔放前面，中文表头；默认 10 行，可展开、可检索；不能整表导出，勾选最多 20 行导出 CSV；简历一次最多 10 份，打成一个 zip（POST /api/cvs，服务端也限 10）；每行最右边固定一个 CV 下载图标。回答正文不写 id，按姓名挂 CV 图标。
> - 活动：side_event（121 场：悉尼 92、亚特兰大 8、巴黎 12）和 side_event_person（主办和嘉宾 462 人），放在 neurip-search-rd，两个模式都能查，用 build_events.py 生成（来源：Luma 公开页 + QRS socials 页 qrs_socials.html）。Luma 不公开完整嘉宾名单，普通参会者只有报名人数。
> - js_paper：求职者自己的论文，从公共库拷过来，用来查 oral/spotlight（build_js_paper.py）。
> - /api/ask 每 10 秒发一个空格，免得超过 Cloudflare 约 100 秒的空闲上限断开。
> - 示例卡片 12 张：招聘 6、销售 6，加了亚特兰大，以及问具体岗位、具体人的卡片。
> 未做：worker.js / page.html 还没提交到 git。

网络人检索工具：问一句话，模型先规划，再用 SQL、向量和关系图去查结构化数据，只按查到的结果回答，查询过程逐条展示。**这只是 search 这个 side project，不改公共库、邮件服务或产品本身。**

## 现在线上有什么

- 地址：**https://search.neu.rip**（带 key 的链接在 `~/Desktop/NeurIPS 2026/network-search-link.txt`，打开一次浏览器就记住；key 文件 `~/.config/instagent/neurip_search_key`）。
- 界面：和 neu.rip 聊天页同一套样式（颜色、气泡、顶部分段按钮、建议卡、底部输入条）。追问会带上最近 3 轮问答；每个回答下面能展开看用了哪些查询。
- 模型：Sonnet 5.5，走 Bedrock（Worker 的 secret `BEDROCK_KEY`，来自 `~/Desktop/aie shanghai/bedrock-long-term-api-key.csv`）。一次最多 10 轮工具调用，回答里的每个数字都必须来自工具结果。
- 4 个工具：

| 工具 | 做什么 |
|---|---|
| `sql` | 只读，一条 SELECT / WITH；只能查白名单里的表；凡是带 email 的列一律拒绝；强制 LIMIT 200 |
| `papers` | 按语义找论文：bge-m3 → Vectorize `neurips-2026-papers` |
| `people` | 按语义找人：Vectorize `neurips-2026-people-dims` |
| `neighbors` | 走关系图：合著、讲者、组织者（`edge`），或在 intent / interest / skills / tools / taste 上相近的人（`dim_edge`） |

- 两个模式：
  - **R&D**：公共表，加上 `attendee`（不含 email）、`progress_author`、`progress_cv`、`person_draft`。
  - **Public**：只有公共表，将来上线就用这个模式。
  - 现在两个模式都要 key；要不要对外开放由 Yi 决定。
- 实测通过的问题：悉尼参会者各国家人数、做 agent 安全的作者、Sahar Abdelnabi 的合作者。

## 代码和部署

- 目录：`~/Desktop/NeurIPS 2026/search-service/`
  - `worker.js`：工具、模型调用、`/api/ask`
  - `page.html`：界面
  - `wrangler.toml`：绑定
  - `build_rd.py`：生成 R&D 表，见下文
- 部署：手动，在上面的目录里跑 `arch -arm64 npx wrangler@4 deploy`。这个 Worker 不在 CI 的发布列表里。
- 绑定：
  - D1 `PUB` = `instagent-neurips-public-context`（只读）
  - `AI`
  - Vectorize `PAPERS`、`PEOPLE`
- 仓库：分支 `q/neurips-enrich-scripts` 里的 `neurip-search/`（`eb97d02`）。这次改的界面和 `page.html` 还**没有**提交。

## 进行到一半：用户 11-23 要的三件事

用户原话：「cv 的所有人就是找工作的…查表是不是可以更 sql 出更多人，并且可以下载 cv」。背景：现在的 `attendee` 表只有 2,981 人，`job_seeking` 全是 1，论文作者和门户对不上，所以「谁适合 Qwen」只找到很弱的名单。

### 1. 用完整的求职名单和 CV 字段（已建好库，还没灌成功）

- 新建了**私有** D1 `neurip-search-rd`（id `1ba23af6-c3ac-4b42-b892-8f9891a9cf42`），只给 search 用，没有绑定到其他任何地方。
- `build_rd.py` 生成两张表：
  - `jobseeker`：门户完整名单 7,126 人。列：id = sha1(email)[:12]，name、institution、country、venue（Sydney/Paris/Atlanta/Virtual）、student、presenting、has_cv、cv_id、author_id。
  - `cv`：约 4,626 份 CV 抽出的字段。列：cv_id、jobseeker_id、author_id、name、headline、current_role、current_org、location、graduation_expected、research_areas、skills、languages、awards，以及 JSON 形式的 education / experience / publications / seeking，还有 summary、file_ext。
  - 两张表都**不写邮箱和电话**。约 2,658 人能对上论文作者（author_id）。
- 上一次灌库失败了，原因是门户导出里有人重复。`build_rd.py` 已经按 id 去重，但**还没重跑**。接着做：
  1. `cd ~/Desktop/"NeurIPS 2026"/search-service && python3 build_rd.py`
  2. `arch -arm64 npx wrangler@4 d1 execute neurip-search-rd --remote --yes --file rd.sql`（脚本开头会先 DROP 旧表，失败时留下的半截数据也会一起清掉）
- 改 worker：
  - 加 D1 绑定 `RD` → `neurip-search-rd`。
  - 只在 R&D 模式里把 `jobseeker`、`cv` 加进白名单，查询送到 `RD`。
  - 两个库不能跨库 JOIN。同一条查询里如果既有 `jobseeker` / `cv`，又有公共表，就返回错误，让模型分两步查（先查人拿到 author_id，再去公共库查论文）。
  - 在 system prompt 的 R&D 表说明里补上这两张表。

### 2. 查出更多人，结果可以下载

- `sql` 工具：给界面最多 2,000 行，给模型的仍然只截前 200 行（另附总行数）。
- 在 `steps` 里带上完整的结果行。界面上在回答下方显示「结果表」，并加一个「下载 CSV」按钮。
- system prompt 改成：用户要找人时，用 SQL 返回**全部**符合的行（表格交给界面去展示），文字里只总结最相关的几个，不要随手只列 8 个。

### 3. 下载 CV（R2 已建好，还是空的）

- 私有 R2 bucket `neurip-search-cvs`，**不要绑定任何公开域名**。
- 要上传的文件：`build_rd.py` 会生成 `cv_upload.json`（cv_id → 本机文件，4,654 个，约 979 MB，主要是 pdf，另有 40 个 docx）。
- 做法建议：
  - 在 worker 里加 `PUT /admin/cv/<cv_id>`，要 key。
  - 用 Python 8 个线程逐个上传，对象名 `<cv_id><ext>`。
  - 加 `GET /api/cv/<cv_id>`，要 Bearer key，带 `content-disposition` 返回文件。
  - 界面上，结果表里有 `cv_id` 的行显示「CV」按钮：用 fetch 带上 key 取到 blob，再触发下载（`<a>` 链接带不了 header）。

## 规矩

- CV 数据只给 search 用：私有 D1 / R2，访问要 key，不进公共库、不进 git、不给第三方。`rd.sql`、`cv_upload.json` 不提交。
- 任何模式都不返回邮箱或电话。
- 不动公共库 `instagent-neurips-public-context`、邮件服务 `mail.neu.rip`、neu.rip 站点或 relay。
- 改完先在浏览器里实测（ego-browser；截图用 `page.cdp("Page.captureScreenshot")`，直接调 `page.screenshot` 在这个页面上会超时），再部署给用户。

## 参考

- 记忆：`neurip-search-service.md`、`neurip-mail-service.md`
- 逐人处理进度：`relink-relay/pool/progress_table.py`
- 求职者国家分布（11-23 已算过）：带 CV 的 4,702 人，美国 38.8%、中国 7.7%、英国 6.0%……
  - 悉尼：美国 27%、中国 14%
  - 亚特兰大：美国 87%
  - 巴黎：法国 16%

## 11-24 防批量拉取 + 邮箱
- 邮箱：Internal 模式可显示（jobseeker.email、attendee.email）；Public 模式仍屏蔽；电话任何模式都没有。
- 每个页面 token（含已分发的主链接 OPS_KEY）都有配额，记在 RD.usage：提问 30 次/小时、150 次/天；表格默认显示 50 行（用户明确要更多时模型可设到 200，回答里给总数并建议缩小条件，不提供“下一批”），每次最多 200 行、每天 1,000 行；简历每天 60 份。超出返回 429 和中文提示。
- 上传简历、发/撤 token 只认 ADMIN_KEY（~/.config/instagent/neurip_search_admin_key），主链接已不能写。
- 发个人链接：POST /admin/token {label} → link；撤销：POST /admin/token/revoke {label}；用量：GET /admin/tokens。
- 11-24：标题改为 a network search；进入页面先显示限额和今日剩余（/api/quota）；表格取模型标记 table:true 的查询（否则最后一个）；活动名和人的主页链接可点；页面不缓存。
- 11-24：每次提问的 token / 缓存 / 成本记在 RD.ask_log；开了 prompt caching，模型只看 ≤100 行、每格 ≤240 字，5 个典型问题 $0.79 → $0.48。contact 表（邮件清单 14,167 人，build_contact.py）：Internal 模式下结果表按姓名自动补邮箱（同名的不补），CSV 导出带邮箱。role 显示为 主办/嘉宾。
- 11-24：试了 Haiku 5.5（/admin/ask 可指定模型），便宜约 15 倍但答偏、SQL 出错多，线上仍用 Sonnet。event_person_link（build_event_links.py）：活动主办/嘉宾与作者、求职者只按同一 LinkedIn / X / GitHub / 个人网站联表，只有一种证据时还要求姓名一致；37 条。
- 11-24：链接分 user / manager 两级（viewer.tier），manager 不限量；已发 5 个 user、2 个 manager，见 ~/Desktop/NeurIPS 2026/search-links-1124.txt。MCP：/mcp/<token>（或 /mcp + Bearer），只取数不调模型，工具 schema / sql / search_papers / search_people / neighbors / cv_url；文档 /docs/mcp；manager 页面有“复制 MCP 地址”。
- 11-24：召回排序——表格裁剪前先给整张结果补邮箱，按「有邮箱+有简历 > 有邮箱 > 有简历 > 其他」排序；模型在招聘/联系/约见类问题上设 contactable_only，去掉没有联系方式的人（活动嘉宾、计数、要全部时不设）。管理员打包简历上限 30。
- 11-24：用户链接也能用 MCP（页面有“复制 MCP 地址”），限额相同；用户链接禁止 group_concat / json_group_* / 递归 WITH，单格最长 4,000 字，防整库导出。每日额度按“去重”计：当天已返回过的人、已下载过的简历再来不计数（RD.seen）。
- 11-24 架构优化（典型招聘问题 30 秒 / $0.19 → 7–10 秒 / $0.04）：
  - 简历检索工具 cvs（MCP 里叫 search_cvs）：语义向量（Vectorize `neurips-2026-cvs`，按 cv_id，4,681 份，bge-m3）+ 全文索引（RD.cv_fts，FTS5）两路按倒数排名融合，结构化条件走 `where`（只允许 j.* / c.* 的简单条件）。重建：build_rd.py 生成的 rd.sql 已带 cv_fts；向量用 POST /admin/cv-index {offset} 循环到 done。
  - 回答：列表类问题只写总数 + 分布（服务端算 facets 给模型）+ 缩小条件，不重写表格里的行；模型只看前 30 行。
  - 流式：模型调用改 invoke-with-response-stream；/api/ask 返回逐行 JSON（{d} 文本、{r} 清空、{s,n} 一步查完、{out} 结果），页面边生成边显示。
  - 公开表副本：person / paper / authorship / session / link / org 每天 04:00（北京）由 Worker cron 从公开库只读复制到 RD（syncPublic，先写 <表>_new 再整表替换；手动 POST /admin/sync-public {table}），Internal 模式可与求职者表一条 SQL 联查。这六张表单独查时仍读公开库。
  - 接上现成索引：paper_fts（论文全文）可在 SQL 里用；sessions 工具（Vectorize `neurips-2026-sessions`）按语义找场次。
  - ask_log 新增 tools 列，记每步工具入参和行数。
- 11-24 后续：
  - 检索读自己的副本：person / paper / authorship / session / session_item / link / org / paper_fts 都在 RD 有副本，只涉及这些表的查询一律走 RD；只有用到没副本的表（edge、person_graph、dim_*、attendee 等）才读公开库。起因：评测时几条重查询让公开库报 "D1 DB is overloaded"，会连累其他读公开库的服务。
  - 活动表 side_event 新增 featured（嘉宾名，已拼好）和 start_local（会场当地时间），活动列表一条查询出表；build_events.py 已带这两列。
  - 表格和回答长度的要求同时写在工具结果里（forModel.page），比只写在系统提示里管用。cvs 只用于找求职者；公司 / 团队 / 作者类问题走论文和作者表。
  - DeepSeek v4.1 flash 评测（/admin/ask {model:"deepseek"} 或 "deepseek_r"，经 bio-proxy 的 LLM.chat，仅文本，工具调用靠回复里的 JSON；只跑了公开模式 8 题）：约 4–8 秒 / 题、$0.002 / 题（按字符估算），但口径错误多（oral 未去重 264 vs 132、按 UTC 日期筛当地日期、年份猜成 2025），且不时吐出原生工具调用格式导致整题失败。线上仍用 Sonnet。



## 社媒粉丝（11-25）
- 用户：「库里没有粉丝数」→「这块可以加？」。RD 新表 `social`（两种模式都能查），来源是每天重建的社交节点工作簿 `NeurIPS2026-社交影响力节点-1116.xlsx`：作者·X（X 粉丝 + GitHub 关注，按姓名对到 person.id，同名用机构区分，对不上的 21 行不收）、KOL·X、小红书、Substack（关系为“无关”的不收）。共 2,215 行。
- `account_check`：confirmed / likely / unconfirmed（工作簿里标“待核”的；可能是同名的另一个人，回答里要说明）。粉丝数是 11 月中读取的，不是实时。
- 重建：`python3 build_social.py && arch -arm64 npx wrangler@4 d1 execute neurip-search-rd --remote --yes --file social.sql`。11-26 起接进每天 09:00 的 com.instagent.neurips-sched（社交段最后一步，在工作簿重建之后）；该段要等 /bin/bash 拿到「完全磁盘访问」才会真正执行。粉丝数本身来自 infl/x_prof.json（11-19 用浏览器逐个打开 X 主页读的），重建表不会刷新这些数。


## CV 里的手机号（11-26）
- 用户：「把所有cv里的手机抽出来 manager账号可以直接搜出来展示」，随后「每份最多收 2 个 不一定要限制。但国家码和手机号要完整带上」「找人就是有这个字段，没有的为空」「要开 直接标准字段 给manager mcp」。
- `build_phone.py`：读 relink-relay/pool/cvs/txt/ 每份 CV 的全文开头，收所有像电话的号码（+国家码 / 00 国家码、大陆手机号、Phone/Tel/Mobile/电话/手机 等标签后的数字，含字母间隔排版的数字），不限个数；用 phonenumbers 库校验并补全国家码：写了的照写的，否则大陆手机号 +86，否则 "(xxx) xxx-xxxx" 按 +1，否则按 jobseeker.country；cc_from 记来源。连在后面的多余数字（年份、页码）按"最长的有效号码"截掉。→ RD 表 `cv_phone(cv_id, jobseeker_id, phone, e164, country_code, region, cc_from, raw)`。4,860 份 CV 里 2,280 份有号码，共 2,352 个；24 个校验不过的丢弃。名单 7,126 人里只有 4,702 人传了简历，名单本身没有电话。
- 扫描结果缓存在 phone_raw.json（0600），重扫用 `--rescan`；phone.sql 也是 0600，都不进 git。
- 谁能看：manager 链接的网页（Internal 模式）和 manager 的 MCP。网页列表自动补"手机"列（国际格式），MCP 带 cv_id 的行自动带 `phone` 字段（E.164，多个用 " / "），没有号码的为空；列表不按有没有手机号筛选，除非用户明说"只要有手机号的"。user 链接、Public 模式、管理员评测接口里的第三方模型都查不到。
