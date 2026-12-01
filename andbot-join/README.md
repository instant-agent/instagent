# lab.and.bot/join：把自己放进 and.bot（10-24）

## NeurIPS 社交正文抓取

第一批在 staging 读取个人站、GitHub、Bluesky 和 Hugging Face。第二批在生产读取 LinkedIn 和 X。两边通过 `CRAWL_PLATFORMS` 控制入队和运行的平台，变量未配置时不处理任务。现有 `*/5` cron 分轮运行 `crawl.js`。每次入队最多 20 人，队列上限 3,000 条任务。Worker 使用 `PRIV` 查找 `author_contact` 中的 `[verified:…]` 链接，在 `PRIV` 保存元数据与状态，在 `CRAWL` 保存全文和原图。个人站最多读 5 页，普通 fetch 失败后用无登录的 Browser Rendering，PDF 简历走 Workers AI。

LinkedIn 和 X 使用生产 cloud reader 的 A/B 登录及 Join 共用的站点节奏与暂停状态。LinkedIn 读取 headline、about 和当前职位，按同一节奏最多打开一次 `/recent-activity/shares/`，只保存作者 vanity 匹配、明确公开且可见的非转发帖。X 读取简介和 90 天内本人所发的最多 20 条带日期的帖子，含自回续帖和引用帖本人的文字。引用 ID 记入 D1 预览。两站头像共用挑图规则并识别默认头像。首次遇到验证、限速或登录墙时，两条线暂停读取该站 12 小时，触发的链接写入 `rate_limited` 或 `login_required`。缺少 cloud reader 登录、有同站 Join 云端任务、额度不足或浏览器启动失败时，抓取任务留队。抓取额外按账号线限制在站点日上限的 50%，可用 `READER_PACE` 的 `crawlDaily` 调整。首日可用 `CRAWL_DAILY_OVERRIDE` 设跨线的站点上限。`READER_LOCAL_SITES` 适用于 Join 草稿队列，crawl 的两站任务使用生产云登录。

**LinkedIn 经 Apify（11-30，Qi："都用 Apify"，接在 staging；默认关闭）**：用 Apify 上 HarvestAPI 的 LinkedIn Profile Scraper（不用 cookie）读本人 `/in/` 主页，代码在 `linkedin-apify.js`，需要 `APIFY_TOKEN`（只配在 `andbot-join-staging`）。
- 存下来的内容：
  - 一条 profile：姓名、headline、所在地、about；
  - 三条 page：经历（职位、公司、起止时间和描述）写在 `#experience`，教育写在 `#education`，论文和奖项写在 `#accomplishments`；
  - 头像：当场下载，因为 LinkedIn 的图片链接会过期。

  返回里的邮箱、注册时间、Premium、求职状态不保存。
- **预爬取**：`LINKEDIN_SOURCE=apify` 时，所有新入队的任务都自动带上 `linkedin`，不用改 `CRAWL_PLATFORMS`。写成 `apify:<run_id>,<run_id>` 时，这几个 run 只入队 `linkedin`（不再读主页等公开来源），其他 run 不带 `linkedin`。适合在本地 feed 还在给别的 run 入队时，单独跑 LinkedIn。
  - 每轮 cron 先取回已跑完的 Apify 批次，按提交时的地址逐人保存（改过名的主页也能对上）；再把最多 100 个等待中的人提交成一个新批次。
  - 不走浏览器线。公司页、帖子这类不是个人主页的地址，记为 `unrecognized`。
  - 一个批次失败或 45 分钟没跑完，这批人放回队列一次；第二次还不行，就记为失败。
  - token、套餐或余额有问题（401/402/403）时，停止提交 1 小时。
  - 节奏键是 `linkedin-apify`：两个批次至少间隔 1 分钟，每个 UTC 日最多提交 3,000 人，按 Starter 价约 $12。可以用 `READER_PACE` 调整。每日上限也可以用 secret `LINKEDIN_APIFY_DAILY` 单独设置：staging 开了 `keep_vars`，一直留着旧的 `READER_PACE` 普通变量，同名的 secret 加不进去（12-01，设为 10000）。
- **入驻**：`LINKEDIN_JOIN=on` 时，本人在 Join 里提交的 LinkedIn 主页当场经 Apify 读取，单人约 10–30 秒。
  - 设成逗号分隔的联系方式列表时，只对这些草稿生效，用于测试账号。
  - 主页不存在或没有公开时，提示跳过；Apify 不可用时，照旧进读取队列。
- 两个开关都用 secret 设置，删掉就关闭，不需要重新部署。日志事件有 `linkedin_apify.started`、`.read`、`.run_failed`、`.start_failed`、`.check_failed`、`.join_failed`。

**LinkedIn 最近 30 天的帖子（12-01，Qi："需要抓这些 linkedin 中最近 30 天的帖子"，"全量抓"）**：
- 被 secret `LINKEDIN_POSTS_RUNS=<run>,<run>` 点名的 run 只入队 `linkedin_posts`，链接取自 `author_contact.linkedin`。
- 用 Apify 上 HarvestAPI 的 LinkedIn Profile Posts 抓最近一个月的帖子（`postedLimit: month`，每人最多 20 条，不要转发）。按作者只留本人的帖子，并且只留 31 天内的，写成 `kind='post'`，带发布时间。
- 30 天内没发帖的人记为 `ok`，原因写 `no_recent_posts`，不算失败，复跑也不会重抓。
- 平台名单独用 `linkedin_posts`，和 LinkedIn 主页信息的 `linkedin` 分开，所以并入时两者都会取到。
- 提交批次的方式和 LinkedIn 主页一样，共用 `LINKEDIN_APIFY_DAILY` 每日上限。每轮最多连续提交 5 批（主页和帖子都是），不再一轮只提交 1 批。

**读取暂停（12-01，Qi："x 的限流逻辑也改下，需要支持可解除暂停的接口"）**：
- 登录线遇到登录墙、验证或限流时，该网站暂停的时长默认 12 小时，可以用 secret `READER_PAUSE_HOURS`（0.25–24）调整。
- `POST /join/api/reader/unpause {site, line?}`（需要 `x-reader-key`）立刻解除该网站在指定线（不带 `line` 时为所有线）的暂停，返回解除前各线暂停到什么时候。
- `GET /join/api/reader/status` 新增 `sitePauses` 字段，列出每个网站在每条线上暂停到什么时候。原来的 `paused` 仍表示全局开关 `READER_PAUSE`。

**X 官方 API（11-30，备用：Qi 定为优先用现有 cookie 读，出问题再开；不设 `X_SOURCE` 时走 A/B 登录线）**：`X_SOURCE="api"` 且配置了 `X_BEARER_TOKEN` 时，X 改用官方 API（`x-api.js`），按量付费。每人查一次用户，再取 90 天内一页最多 40 条帖子（排除转发），按浏览器读取的同一口径保留最多 20 条本人原创、自回续帖及引用帖中本人的文字，头像换成 `_400x400`。受保护账号只存简介，账号不存在记 `account_missing`。
- crawl：X 任务不再占用 A/B 浏览器线，节奏键为 `x-api`，默认每秒 1 人、每小时 600 人、每天 2,000 人，可用 `READER_PACE` 的 `"x-api"` 调整；`CRAWL_DAILY_OVERRIDE` 只管浏览器线。遇到 API 的 429 限速，任务留队，等到 `x-rate-limit-reset` 后再读。
- Join：本人提交的 X 主页链接当场经 API 读出，不进 `_reader` 队列。staging 没有登录 cookie，也能读到。账号不存在时提示跳过。
- 余额用完（402 `CreditsDepleted`）、月度用量封顶（429 `usage-capped`）、401/403 或 X 5xx 时，记一条 `x_api.fallback`（`code` 为 `credits`、`usage_capped`、`unauthorized`、`forbidden` 或 `server`），这一轮回到原来的浏览器读取。每次 API 读取记 `x_api.read`，`count` 为帖子数。
- **每天轮询**（`X_POLL_DAYS`，0–30，不设即为 0，不轮询；默认不开，由 Qi 之后开启，开启时设为 7）：crawl 中经 API 读成功、账号未受保护的人，记下 X 用户 ID 和返回过的最新帖子 ID。此后每个 UTC 日的 00:30–01:30 之间读一次 `since_id` 之后的新帖，不再查用户。保留口径与首次读取相同，新帖写入同一个 run 的 `person_social_text`，并累加该行 `person_social_status` 的 `chars`、更新 `latest_at`，`at` 保持不变。因此接受邀请时的并入仍按原时间点取材料，之后轮询到的新帖进入「新找到的资料」。
  - 每轮 cron 最多轮询 200 人。遇到 429 限速，等到 `x-rate-limit-reset` 后再轮询；遇到余额或权限问题停止本轮；账号消失或改为受保护时，不再轮询这个人。
  - 第 `X_POLL_DAYS` 天后自动停止。同一人在新的 run 里再读一次时，从那次重新开始计天。
  - 进度：`GET /join/api/crawl/status` 返回的 `polling` 是该 run 仍在轮询的人数；日志里每次轮询记一条 `x_api.poll`，`count` 为新帖数。
  - 本人在 Join 里提交的 X 链接只读一次，不轮询。
- 开支上限在 X Developer Console 设置。每人费用约为一次用户读取 $0.01 加每条返回帖子 $0.005，单人上限约 $0.21。

**每轮读取（12-01，Qi："改成并行读取"，"github 按照顶格 5,000 来做"）**
- **并行**：每轮先逐个挑任务、预留各网站的读取间隔，再把主页、GitHub、Bluesky、HF、经 API 的 X 这些直接读取同时跑几个。默认 4 个，可以用 `CRAWL_PARALLEL`（1–16）调整。
- **每轮上限**：最多开始 60 次直接读取、最多处理 400 项，最长 3 分钟。
- **不变的部分**：经浏览器登录线读的 X 和 LinkedIn 仍然一个一个读，每轮最多 4 页；同一个网站的主页两次读取之间至少隔 20 秒。
- **GitHub、Bluesky、HF 的节奏**：
  - GitHub 每秒最多开始 1 人，Bluesky 和 HF 每 2 秒 1 人；
  - GitHub 按 token 自己每小时 5,000 次的上限读，每人约 15 次请求；剩余不到 `CRAWL_GITHUB_RESERVE` 次（默认 300，留给 Join 的 GitHub 读取）时停下；
  - 碰到 GitHub 限额（403 或 429，带重置时间）时，等到重置时间再读，任务留在队列里，不记成失败。

接口沿用 `READER_KEY`，请求头为 `x-reader-key`。

- `POST /join/api/crawl/enqueue` 接受 `{ "run_id": "first500-1129", "person_ids": ["p123"] }`。
- `GET /join/api/crawl/status?run_id=first500-1129` 返回待处理数及各平台结果。
- `POST /join/api/crawl/run` 手动跑一轮。

同一 `run_id` 中，已有状态的受邀人和平台不会重读。重跑请换 `run_id`。

Staging 的 workers.dev 入口为 `https://andbot-join-staging.luckily-app.workers.dev`，仅开放 `/join/api/crawl/*` 和 `/join/api/reader/status`，两者均检查 `x-reader-key`。`crawl/merge` 同时要求 `x-relay-key`。其余路径（含静态文件）返回 404，neu.rip 的 `STAGING_JOIN` 服务绑定沿用原入口。

部署前创建 `neurips-crawl` 桶，在私有库按 D1 规则用 `--command` 应用 `crawl-schema.sql`。生产使用已有 A/B 登录。生产运营请求通过 `ego-browser nodejs` 发到 `https://api.and.bot` 的既有路由，`workers_dev` 保持关闭。 [运行手册](../relink-relay/pool/social/RUNBOOK.md) [D1 规则](../docs/NEURIPS-D1.md) · [建表 SQL](crawl-schema.sql)

在仓库根目录运行 `node relink-relay/pool/social/report.mjs --run-id first500-1129` 生成 `out/` 下的逐人 CSV、汇总及名单。`--fixture` 可读离线 JSON，包含 `run_id`、可选 `as_of` 和 `roster`、以及 `texts`、`images`、`statuses` 三组行。分位数同时输出 `all`（含 0 字）和 `positive`（仅 `chars > 0`）。平台分母只计有已验证链接的人。`--as-of` 未指定时，默认取该 run 最大 `fetched_at`，无内容时间时取最近的状态时间。 [NeurIPS 社交正文与头像抓取](../docs/NEURIPS-SOCIAL-CRAWL.md)

## NeurIPS 接受邀请时并入材料

`crawl-merge.js` 在 staging 用 `PRIV` 和 `CRAWL` 读取材料。NeurIPS 站点在本人确认后经 `/join/api/adopt` 交付受邀人编号。已有 bot 在后台并入，尚在 Join 草稿内的 bot 在构建完成后并入。Relay 原样保存正文，以 `source_id` 写入索引和分段，并标记 `origin = prebuilt`。图集沿用 Relay 的图片审核，首选头像用 `pics.js` 的 `FIT` 尺寸和字节限制生成 avatar / photo。分享沿用 `defaultMode`。

运营可以在 staging 服务上发 `POST /join/api/crawl/merge`，使用 `OPS_KEY`，请求头 `x-relay-key`，请求体 `{ "handle": "example-bot", "person_id": "p123" }`。请先核对 handle 与归并后的受邀人编号对应。默认要求 `accepted_at`，未接受返回 403。显式传入 `"force": true` 可跳过接受要求，响应中的 `forced` 标明这一选项。首次读取以 `accepted_at` 为截止固定一个批次；只有存在 `ok` 状态时才固定空清单。响应报告各类材料的 `added`、`skipped`、`rejected` 和永久 `failed`，有待重试项目时返回 503。传入 `"reset_progress": true` 可清掉 `crawlMergeProgress` 并重放同一份清单，例如恢复重建后丢失的抓取来源。首次并入遇到本人编辑或已有同源时跳过。使用 workers.dev 入口时，另外带上 staging 的 `x-reader-key`。

本人从 neu.rip 打开 review 后，可在「上下文 → 新找到的资料」核对接受邀请后发现的正文和图片。候选元数据和本人决定保存在现有 `Draft`，原文及原图从 R2 读取。「加入」沿用首次并入的 Relay 写入和分享规则，并保留已有来源或头像。正文「加入」仅确认本版本，失败后仍可重试或拒绝。「不要」永久屏蔽该正文来源 ID，图片按原图哈希屏蔽。

Relay 需先具备预建来源写入和条件图片写入能力（Join 会验证对应的管理接口）。本流程使用既有的 `INVITEE_CONTACTS` 开关控制页面自动触发。 [批次实现说明](../docs/NEURIPS-SOCIAL-CRAWL.md#6-接受邀请时方案-b)

## 现在能做的
- **页面** `lab.and.bot/join?c=<活动码>`：放文字、整个文件夹、主要链接，放进来就开始读。每一项显示读到了什么，或者为什么跳过。
- **读法**
  - 文件走 Workers AI toMarkdown。
  - LinkedIn、X、Instagram 的导出包只读本人资料和帖子，私信、联系人一律不读（`exports.js`）。
  - 单独选的截图交给 Claude 逐字读出。
  - 个人网站读首页和最多 10 个站内链接。Claude 逐页判断内容与提交人的关系，并查看订阅里最近 12 篇文章的标题来判断作者归属。近 60 天最多读 8 篇全文。
  - GitHub 个人主页（包括 `?tab=repositories`）解析成功后，自动发现 `https://<login>.github.io/`。已有同名主页会关联到该账号；此前因归属不明而跳过的主页重新排队，保留原材料 ID 并升级版本。组织账号、单个仓库不会作为个人账号触发发现，链接额度、删除和确认冻结规则保持有效。
  - GitHub、Bluesky、Hugging Face 的公开资料默认读取，和 NeurIPS crawl 共用 `sources-api.js`。GitHub 读个人档案、同名 README、代表性仓库（最多读取 5 个 README）和近 90 天最多 30 条公开活动。Bluesky 读本人近 90 天原创帖。Hugging Face 读个人档案及最近更新的模型、数据集、Spaces。
  - GitHub 账号与同名主页的关联只用于资料归属，不推断项目角色；跨站重定向不会继承关联。自动发现的主页不存在或读取失败时跳过，不阻塞其他资料。
  - 个人站点初始正文低于现有 `THIN=200` 权重阈值且包含页面脚本时，用 `public-page.js` 执行 JavaScript 后再转文字。使用现有 `BROWSER`，不带登录 cookie；会话限制到目标主机及常见 CDN，限制读取时间并关闭浏览器。失败时提示重试或提供导出文件，不把标题或加载占位当完整简历。主机过滤不是 DNS pinning。
  - 旧草稿可在未确认、未开始构建时重新提交 GitHub 个人主页或同名 Pages 链接，补读 GitHub 账号并关联重读；已有确认码的草稿需先取消确认。
  - 不让程序读取的网站（403/429/503）就跳过，提示用户粘贴内容或传截图，不绕过。
- **要登录或要浏览器才能看的主页**：网站列表和“什么算本人主页”都在 `sites.js`，三个读取的地方共用。只有列表里网站的本人主页地址才排进读取队列，每份草稿每个网站只排一个；不是“程序读不了就换浏览器读”。
  - LinkedIn `/in/<id>`、Instagram、X、小红书 `/user/profile/<id>`：云端只在 `READER_COOKIES` 里有这个网站的登录时读，否则等本地。
  - 国内平台（10-28 加，已部署）：微博 `weibo.com/u/<id>`、`weibo.com/<名字>`、`weibo.cn`；知乎 `/people/<id>`；豆瓣 `/people/<id>`；B站 `space.bilibili.com/<id>`；抖音 `/user/<id>`；即刻 `/u/<id>`；掘金 `/user/<id>`；少数派 `/u/<id>`；雪球 `/u/<id>`。
    - 短链接（`v.douyin.com`、`t.cn`、`b23.tv`、`xhslink.com`）先用普通 fetch 跟跳转，落到本人主页才排队。
    - 云端没有登录也会试一次；`READER_COOKIES` 里填了这个网站就带上登录。遇到登录墙或验证，同样暂停 12 小时、转给本地。
    - 读法是一个通用读取器加每个网站几条选择器：名字、简介、最近内容的标题或开头（最多 40 条）；选择器没读到就退回页面标题、description 和主体文字（最多 8000 字）。选择器还没在真实页面上核对过。
    - 公众号文章、小宇宙这类普通网页能直接读的，照旧走普通读取。
  - 公开的飞书 / Lark 文档（10-28 加，未部署）：`*.feishu.cn`、`*.larksuite.com` 的 `/wiki/`、`/docx/`、`/docs/`。云端浏览器不登录，只读访客看得到的页面（不调飞书内部接口），不转本地。
    - 正文是虚拟滚动的：分步滚到底，按 `data-block-id` 收叶子块文字，按第一次出现的顺序；同时收左侧目录树和正文里的链接。
    - 目录树里同一个知识库的文档算本人的，一并读，每份草稿最多 15 篇，同一个浏览器会话，每篇间隔 3 秒；每篇记成一条材料，带标题和地址。
    - 正文里离开这个知识库的链接（别处的飞书文档或别的网站）最多 6 个，只读一层，"先理解再保留"判断是本人或关于本人的才留。
    - 不公开（登录页、没有权限）记进没读到的记录，提示设成"互联网上获得链接的人可阅读"或导出 PDF；不暂停网站。
  - 小红书（10-28 加，已部署）：
    - `xhslink.com` 短链接先用普通 fetch 跟跳转，落到个人主页才排队；分享链接里的 `xsec_token`、`xsec_source` 保留，其他参数去掉。
    - 单篇笔记（`/explore/…`、`/discovery/item/…`）不读，提示发自己的主页链接、截图或粘贴简介。
    - 只开主页这一页，读名字、小红书号、简介、标签、关注和获赞数、最近笔记的标题（最多 40 条）；不点开任何笔记，所以没有正文摘录。
    - 登录弹窗、滑块、"安全限制"、"访问频繁"都算验证：小红书暂停 12 小时，转给本地，不绕过。
  - 云端读取器 `reader-cf.js`：每 5 分钟跑一次，用 `READER_COOKIES` 里存的登录态。每次跑 4 分钟，4 条线同时读不同网站（11-02，按开幕一小时 500 人建 bot 设计）；同一网站两页之间至少 20 秒，每小时最多 120 页；LinkedIn 大约每 20 秒一页（再随机多等 0–10 秒），每小时最多 180 页、每天最多 1000 页（11-02 压测后定；`READER_PACE` 可以按部署改），必须用专门的读取账号，第一次遇到验证就暂停；超出的排着。没读出来的不让本人补发，回复「后面会处理好再补进来」，记进没读到的记录（`/join/api/misses`），需要时人工处理（11-02）。讲者、组织者先读；其余按谁读过的页数少先读，再按先来后到。队列最多 3000 条，超出丢最早的并计数。状态接口给出每个网站排了多少、最久等了几分钟、预计还要多久。云电脑同时开 2 个窗口。遇到验证就把这个网站暂停 12 小时，转给本地。第一次没读到（出错或没有文字，不含验证）的页面，第二次换一条路读：平时用无头浏览器的网站这次交给云电脑，TikTok 这次交给无头浏览器（11-02）。遇到验证不换路，照样暂停。
  - 本地读取器 `reader-local/reader.mjs`：需要时手动跑，用本机已登录的 Tabbit。
- **没读到东西的记录**（10-28）：放进来、读了但没得到可用内容的，都记一条，留给运营人工处理。
  - 记录的情况：网站不让程序读、短链接没打开、不是本人主页、看不出和本人的关系、要登录、文件格式读不了、没读到文字、读到的不到 200 字、读的时候出错、遇到人工验证、登录后也没读到、排队一天了还没读到（cron 每 5 分钟检查一次）。文件夹里的图片、代码文件、同一网站第二个主页这类有意跳过的不记。
  - 每条：id、时间、草稿、名字、联系方式和渠道（有的话）、内容（链接或文件名）、原因代码、说明。存在 Durable Object `_misses`，保留最近 1000 条。
  - 接口（要 `x-reader-key`）：`GET /join/api/misses?status=open|resolved|all`；`POST /join/api/misses/<id>/resolve {text?, note?}`，带 text 就把它作为本人材料放进那份草稿，再标成已处理。
  - 中继可以报聊天里没读到的东西：`POST /join/api/im/miss {contact, channel, item, code, reason}`，要 `x-claim-key`。中继那边还没接。
  - 本地：`node misses.mjs` 看还没处理的；`node misses.mjs resolve <id> <文件>` 把整理好的文字放进去；`node misses.mjs close <id> [备注]` 只标记。
- **确认之后建 bot**：Draft 的 alarm 按 `pool/build_speaker.py` 的顺序，一步一步调中继的管理接口：
  1. ingest：导入材料（`PUT /admin/agent`）
  2. member：加入活动，状态记为 claimed
  3. catalog：整理目录
  4. style：语气卡
  5. cards：人物卡（pcard、personal、generic）
  6. avatar：头像，有 GitHub 时用 GitHub 的
  7. owner：KV `owner:<号码后 11 位>` 或 `owner:<邮箱>` 写入用户名

  10-24 用虚构测试人建在测试活动 `join-test` 里测过：39 秒建好，之后已删除。

## 绑定和密钥（只记名字，不记值）
- **绑定**
  - R2 `andbot-join`：上传的文件和读出的文字。
  - Durable Object `Draft`：每份草稿一个。名为 `_reader` 的实例是读取队列，`_ip:<地址>` 用来限流。
  - KV `RL`：和中继共用，存确认码 `code:J…`，查目录 `dir`，写主人绑定 `owner:`。
  - 服务绑定：`RELAY`（管理接口）、`BIO_LLM`（bio-proxy 的 LLM，读截图和解读页面）。
  - `BROWSER`：Browser Rendering。
  - `READER_PAUSE=1` 暂停 cloud reader 的手动运行及 cron。`GET /join/api/reader/status` 返回 `paused`。部署时通过 Worker 变量设置。
  - `GITHUB_TOKEN` 用于 GitHub API，通过 secret 提供给 staging 和生产。
  - `CRAWL` 和 `PRIV` 是 staging 的 NeurIPS crawl 绑定，分别指向 R2 `neurips-crawl` 和 D1 `instagent-neurips-private-rnd`。
- **密钥**
  - `READER_KEY`：读取器接口用，本地副本在 `~/.config/relink/join_reader_key`；运营手动建 bot、测试时不限流也用它。
  - `READER_COOKIES`：要用户自己用文件导入，`wrangler secret put READER_COOKIES < 文件`。键是 `linkedin`、`instagram`、`x`、`xiaohongshu`，以及可选的 `weibo`、`zhihu`、`douban`、`bilibili`、`douyin`、`jike`、`juejin`、`sspai`、`xueqiu`；小红书至少要 `web_session`，最好连同 `a1`、`webId` 一起（domain `.xiaohongshu.com`）。
  - `READER_COOKIES_B`、`READER_COOKIES_B_2`、`READER_COOKIES_B_3`、`READER_STORAGE_B`（11-04）：第二组读取账号（B 组，11-03 由 Qi 上传），作为第二条线和 A 组（`READER_COOKIES`）并行读。三段 cookie 按平台合并，同一个 cookie 以后一段为准；`READER_STORAGE_B` 是即刻的 localStorage，只写进它自己的 origin。B 组不读少数派。每条线有自己的无头浏览器、自己的云电脑实例（`reader` / `reader-b`）和每个网站自己的节奏、暂停。`/join/api/reader/status` 的 `lines` 给出两组的结构（字段名、有没有值），不给值。见 `reader-lines.js`、`docs/READER-COOKIES.md` 第 7 节。
  - `X_BEARER_TOKEN`（11-30）：X 官方 API 的 App Bearer Token，`wrangler secret put X_BEARER_TOKEN` 写入 staging 和生产。和 `X_SOURCE` 一起才生效。
  - `APIFY_TOKEN`、`LINKEDIN_SOURCE`、`LINKEDIN_JOIN`（11-30）：LinkedIn 经 Apify 读取的 token 和两个开关，见上文。只在 `andbot-join-staging` 上配置；开关用 secret 设置。
  - `X_POLL_DAYS`（11-30）：X 每天轮询的天数，默认不设，由 Qi 之后开启（开启时设为 `7`），用 secret 设置，理由同 `X_SOURCE`。
  - `X_SOURCE`（11-30）：设为 `api` 打开上面的 X 官方 API 读取，不设或其他值仍走浏览器线。用 secret 设置，不写进 `wrangler.toml` 的 vars（同名 var 无法再用 secret 覆盖）。
  - `OPS_KEY`：中继管理接口用。
  - `CLAIM_KEY`：中继通知"这个码确认了"时用，本地副本在 `~/.config/relink/join_claim_key`。
- **变量** `CONFIRM_LIVE`：现在是 "0"，页面上只留用户名、不发码。中继补丁上线后改成 "1"。
- **运营手动建**：`POST /join/api/draft/<id>/build {handle, contact?, node?}`，请求头带 `x-reader-key`。

## 还要改中继的部分（还没改）
本地中继代码里有一个等待部署的飞书、企业微信补丁，属于另一个会话，见 memory `andbot-feishu-wecom`。所以这部分排在它之后，或者和它一起上线。

1. **认出确认码**：`ContactThread.inbound` 里有两处查 `code:<码>`，一处是单独发码，一处是码夹在 "I'm in!" 那句里。查到的条目带 `join` 时：
   - `POST https://join/join/api/claim {code, contact, channel}`，请求头带 `x-claim-key`，走服务绑定 `JOIN` 到 andbot-join；
   - 回一句："收到，正在用你在网页上放进来的内容建你的 bot，好了告诉你。"
   - 不再当活动码处理，加入活动由建 bot 的 member 那一步来做。
2. **建好后通知本人**：新加一个管理接口 `POST /admin/notify {contact, text}`，要 OPS_KEY，按这个联系人的渠道发一条消息。andbot-join 在最后一步调它。
3. **中继配置**：加服务绑定 `JOIN`（andbot-join），加密钥 `JOIN_CLAIM_KEY`，值和 andbot-join 的 `CLAIM_KEY` 相同。
4. 上线后把 andbot-join 的 `CONFIRM_LIVE` 改成 "1"。

## 在 IM 里补充（设计，还没做）
iMessage、WhatsApp、飞书里发文件或链接，进同一条读取流程：
- 没带问题的附件或链接：bot 问一句"要把这个加进你的资料吗？"，点 👍 就加进去。
- 说"加进我的资料"：直接加。
- 说"我要补充资料"：之后发的都收进草稿，直到说"好了"。

谁的东西，按发消息的账号算。这同样要改中继。

## 更多来源（10-28，sources.js，已建好，未部署）
都按访客看到的读，用公开接口和页面自带的数据（oEmbed、RSS、JSON-LD、__NEXT_DATA__），普通 fetch，不用 key、不开浏览器、不登录。读不出来就走原来的路。
- **YouTube**：频道（`/@名字`、`/channel/`、`/c/`、`/user/`）读频道简介，加上 RSS 里最近 15 个视频的标题和简介；单个视频（watch、youtu.be、shorts、live）读标题、频道、发布日期、完整简介。字幕没有公开的读法，不读。
- **Spotify**：节目（`/show/`）读 JSON-LD 里的名字、出品方、简介，再从 embed 页拿最新一集，读它的单集页简介（公开页面只给到最新一集）；单集（`/episode/`）读标题和简介；艺人、专辑、歌曲、歌单读标题和公开简介。短链 `spoti.fi`、`spotify.link` 先解析。
- **小宇宙**：播客（`/podcast/<id>`）读名字、作者、主播、简介，以及最近 15 期的节目介绍（每期最多 1500 字）；单集（`/episode/<id>`）读标题和完整节目介绍；用户页读昵称和简介。短链 `xyzfm.link` 先解析。
- **即刻**：主页地址先读公开分享页 `m.okjike.com/users/<id>`（名字、认证、简介、最近 20 条动态），不够 200 字才进浏览器读取队列。
- **Bonjour**：`bonjour.bio/<名字>` 读名字、简介、整页文字和上面的链接（最多 8 个）。这些链接作为新条目往下读一层（depth 1），每个都要经过"先理解再保留"，只留本人的或讲本人的。
- 别人链过来的（depth 1）这几类页面，也要过同一个判断。
- 读不到的进"读不到"日志，新加两个原因：`not_found`（视频或节目找不到、不公开）、`not_profile`（不是个人主页）。

## 这次想达成、兴趣，和确认页（10-31，未部署）
流程：聊天里放东西 → 读的时候开放地问这次想达成什么、对什么感兴趣 → 读完发确认页 → 确认后才建 bot、才能拿联系方式和被转达。原型：https://claude.ai/artifact/WMrpxbJGqQLevqLJf5xS7d
- **聊天里说的**（`aims.js`）：`POST /join/api/im/say {contact, text, channel?, node?, name?, lang?}`，要 `x-claim-key`。没有草稿就新建。Sonnet 4.6 把这句话变成对清单的修改：新增（intent 想达成 / interest 兴趣，短句 t + 逐字原话 q）、给某条加限定 note（如「对方问起才说」）、删掉。和这些无关的话不改。返回 `{draft, aims, changed}`，回复由中继的 bot 自己写。原话不是逐字的就用整句代替。每人最多 20 条。
- **确认页链接**：`POST /join/api/im/review {contact}` → `{url, until, …}`，`url` 是 `https://aie.and.bot/review#<草稿>.<口令>`。口令单独存（`rtok`），7 天有效，和网页自己的口令并存。
- **确认页** `site/join/review.html`：介绍（`GET …/intro`，按材料和清单写，变了才重写）、清单（点字直接改、切换类别、删、用一句话补 `POST …/say`）、两栏「对所有人公开 / Agent 来换」（点一下换边；公开主页和个人网站默认公开，文件、文字、飞书文档、联系方式默认 Agent 来换）、去找人（主动 / 安静）、有人找你时（马上 / 攒着：每小时、每晚 21:00、每周一早上）、怎么出现（由 bot 介绍 / 像我一样聊，必选）。
- **确认** `POST …/review`：存偏好；没建过就按聊天账号建（同 im/build）；写 KV：
  - `review:<contact 小写>` = `{handle, at, draft}`：中继凭这个判断「确认过」，没有就只搜 archive，不给联系方式、不转达。
  - `prefs:<handle>` = `{reach, notify, every, mode, reviewed, lanes, aims}`：之后聊天里再说的（im/say）也会同步过去。
- **建 bot**：材料每份带 `open: "all"|"ask"`；清单作为一份材料「这次想达成和兴趣（本人在聊天里说的）」，带原话和限定；文档里多一个 `prefs`。建好后 `imdraft:<contact>` 不再过期，之后说的还进同一份草稿。
- **中继要接的**（中继会话的事）：读的时候把回答发到 im/say；「就这些了」改调 im/review 发链接（im/build 照旧可用）；按 `review:<contact>` 拦联系方式和转达；按 `prefs:<handle>` 处理主动 / 安静、通知节奏和出现方式。

## 11-18 代码 review 后改的（PR #68，测试通过，未在线上验证）
- **订阅源日期**：RSS / Atom 条目的日期以前只留前 25 个字符，RFC 822 日期丢了时区，带毫秒和时区偏移的日期整个解析失败（作品没有日期）。现在留 40 个字符。
- **读取队列的重试次数**：草稿正在读别的条目时租约会被退回，这次不算一次尝试。以前同一份草稿的第二个登录站点链接约 10 秒后就被当成「试过两次」放弃，页面一次都没打开过。
- **「读好了」通知发不出去时**：一分钟后再试，之后每次加倍，最长一小时。以前每 5 秒试一次，直到草稿过期。
- **建 bot 的每一步**：只把自己的 `build` 和 `status` 写回 `meta`，不再用这一步开始时读到的整份 `meta` 覆盖。以前这一步运行的几秒里别处写入的 `reviewed`、`agent` 会被抹掉。自动确认（autoConfirm）等 handle 的那段时间里用户指定的 handle，现在以用户指定的为准。
- **确认页**：
  - 第一个链接还在读时可以再加第二个（请求体带 `whileBusy: true`，和聊天进来的一样）；录入页照旧。
  - 确认成功后停止后台轮询；后台轮询失败一次不再把整页换成错误页，8 秒后再看。
  - 整理「兴趣」（`POST …/taste`）在模型返回后按当时的清单合并，期间删掉或改过的条目不会回来。
- **在线 bot 上编辑文档**（edit.md）：`open` 沿用确认页那一格显示的值，也就是建 bot 时发出的值。以前没动过的格子在存储里没有记录，编辑后一律变成 `ask`。上线后新加的链接（`/late`）仍固定为 `ask`。
- **上线后加的文件**（`/late-file`）：bot 没收下（未上线、无权限）时，把已写进 R2 的文件删掉。
- **录入页上传**：`/batch` 没登记成功或被拒绝时，这批文件回到「失败，可重试」，不再一直停在「正在核对上传结果」。
- **本机补读**（`reader-local/backfill.mjs`）：写中继失败时不再把这条「读不到」标成已处理。
- 删掉没人调用的 `Draft.allow`、`hourlyCap` 和 worker.js 里没用到的两个常量。
