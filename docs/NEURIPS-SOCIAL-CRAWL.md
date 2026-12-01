# NeurIPS 首批 500 人：社交正文与头像抓取（设计）

2026-11-29 定稿。需求原文：`NeurIPS首批500人-社交正文需求-qi.md`（Qi，11-28）。本页记录与需求原文不同或需求没写的决定，实现以本页为准。

## 1. 范围

- 名单：采样页 `NeurIPS2026-首批500人采样-1128.html` 的 500 人。按姓名、组别、机构对到私有库 `invitee`，500/500 唯一匹配。
- `person_id` = `invitee_id`（作者 `p<author_id>`，门户 `a<jobseeker_id>`）。
- 只抓私有库 `author_contact` 里标为 `[verified:…]` 的链接。门户组里 76 人只有 `jobseeker_id`，没有链接，记为"无来源"。
- 不碰邮箱，不发信，不重启 OpenReview 抓取。Scholar 和 ORCID 不抓。
- 用途：NeurIPS 会议。邀约欢迎语使用这些内容；接受邀请后把内容并进本人的 bot（见第 6 节）。

## 2. 在哪跑

- 第一批在 staging `andbot-join-staging`，读取主页、GitHub、Bluesky 和 Hugging Face。第二批在生产 `andbot-join`，读取 LinkedIn 和 X（11-29 改，因 staging 没有读取账号 cookie）。邀约用户的 bot 仍经 `neurips-site` 的 `STAGING_JOIN` 建在 staging。
- **11-30 更新：生产暂时只读 X。** 首次试跑时，LinkedIn 的 A、B 两条线都撞上登录墙（云端登录自 11-05 起已被吊销，见 `reader-lines.js` 的 `localSites`）。生产因此把 `CRAWL_PLATFORMS` 设为 `x`，LinkedIn 暂不抓，换别的读取方式后再开。
- **11-30 更新：X 优先用现有 cookie 读，出问题再开付费 API**（Qi 最终定："优先用现有的 cookie 进行爬取，如果后续有问题再开启付费 api 模式"）。
  - 现在：生产 `andbot-join` 用 A/B 登录线读 X（`CRAWL_PLATFORMS=x`），抓取额度由 `CRAWL_DAILY_OVERRIDE` 控制（11-30 为每天 60 次）。首批 31 人已经读完（`first500-x2-1130`）。
  - 出问题时（登录墙、验证、限速频繁，或额度跟不上）：打开官方 API，代码在 `andbot-join/x-api.js`，设 `X_SOURCE=api` 和 `X_BEARER_TOKEN` 即生效。开发者账号 Intercontext 已开通，还没充值。
  - 每天轮询由 `X_POLL_DAYS` 单独控制，默认不开，由 Qi 之后开启，开启时设为 `7`：经 API 读过的人每个 UTC 日读一次比上次新的帖子，新帖写进同一个 run。首批 31 人不重读，所以不会被轮询。
  - 只有走预爬取（crawl）的人会被轮询；本人在 Join 里提交的 X 链接只读一次。
  - staging 没有 X 登录 cookie，用 cookie 读期间，从 neu.rip 进入的新用户的 X 链接读不到；打开 API 后，staging 也走 API。
- **11-30 LinkedIn 第三方试测，第一家：Bright Data LinkedIn Profiles Scraper**（`relink-relay/pool/social/linkedin-probe.mjs`）：
  - 首批 500 人里有已核验 LinkedIn 的 144 人，送达 132 人（91.7%），另外 12 人返回 `dead_page`。用时约 7 分钟，按 $1.5/千条计约 $0.22。
  - 字段填充：现任公司 85%、教育 90%、头像 100%（其中 25 张是默认头像）、about 64%（多数截断在 90 字左右）、publications 29%、honors 39%、经历 3%、带日期的 posts 2%。
  - activity 有 87%：本人分享、点赞、评论的动态标题，没有日期，归不进"近期正文"。
  - 同一天测的 5 位公众人物各字段都齐全。普通成员只有访客可见的那部分资料。
  - 原方案（A/B 登录线）只试了 2 人，均失败。
  - 同一批 144 人重跑一次，结果完全相同。Bright Data 的使用政策只允许抓不登录也能看到的公开页面，换套餐也拿不到更多字段。
- **11-30 第二家：Apify 上的 HarvestAPI LinkedIn Profile Scraper**（同一批 144 人，`--provider apify`）：
  - 送达 137 人（95.1%），其中 10 人的主页已改名、跳到新地址；另有 7 人返回 not_found。
  - 字段填充：headline 100%、经历 96%（其中 76% 带描述，每人中位数 6 段）、教育 99%、现任公司 88%、头像 85%、about 69%（全文不截断，中位数 446 字，10%–90% 区间为 48–1,542 字）。不提供帖子。
  - 与 Bright Data 都送达的 132 人中，有 75 人的 about 比 Bright Data 多出 20 字以上；Bright Data 拿到而 HarvestAPI 没拿到的为 0 人。
  - 免费账户每次运行最多 10 人，分 15 批共约 12 分钟。按 $4/千人计约 $0.6。免费账户总共只能抓 200 个 profile。
  - 返回里有 `registeredAt`、`premium`、`openToWork` 等只有登录后才看得到的字段，说明它背后用的是 LinkedIn 登录态，违反 LinkedIn 条款的风险比 Bright Data 高。`emails` 字段全部为空。
  - 11-30 Qi 定为"都用 Apify"，接在 staging（`andbot-join/linkedin-apify.js`），预爬取和入驻两条路径都用。开关 `LINKEDIN_SOURCE=apify`（预爬取）和 `LINKEDIN_JOIN`（入驻）默认关闭，用法见 [Join README](../andbot-join/README.md#neurips-社交正文抓取)。
- `CRAWL_PLATFORMS` 控制 crawl 入队和运行，未设置时不处理任何平台。按名单分批入队，队列上限为 3,000 条任务。
- LinkedIn 和 X 使用生产已有的 A/B 登录。生产维持现有 `api.and.bot` 路由并关闭 `workers_dev`，运营 CLI 通过 `ego-browser nodejs` 访问。staging 使用带 `x-reader-key` 的 workers.dev 白名单入口。
- 两边均保留 `GITHUB_TOKEN`，生产 Join 读取 GitHub 时也会使用它。

## 3. 读取能力（crawl 和 join 共用同一份代码）

| 来源 | 读什么 | crawl 参数 | join 参数 |
|---|---|---|---|
| 个人主页 | 正文主体（去掉导航、页眉、页脚、脚本）；首页加 about / news / blog / research 入口 | 最多 5 页 | 首页 + 最多 10 个站内链接；订阅最近 12 篇标题判归属、近 60 天最多 8 篇全文 |
| 主页上的 PDF | PDF 简历用 Workers AI `toMarkdown` 解析 | 同上 | 同上 |
| GitHub | profile（bio、公司、地点）、profile README 全文；最近更新的 10 个仓库（名称、描述、topics、README 前 1,500 字）；近 90 天公开活动（推送、首次打开的 issue 和 PR、新建仓库、发布 release） | 同左 | 活动最多 30 条，最多读取 5 个仓库的 README |
| Bluesky | 近 90 天本人发的帖，不含转发和回复 | 同左 | 默认打开 |
| Hugging Face | profile；最近的 model / dataset / space 名称和说明 | 同左 | 默认打开 |
| LinkedIn（第二批） | headline、about、当前职位；帖子只在公开可见时抓 | A/B 账号 | 现状 |
| X（第二批） | 近 90 天本人原创帖，最多 20 条，不含转发和回复 | 官方 API（打开时），否则 A/B 账号 | 官方 API（打开时），否则现状 |

- 主页读取：先普通 fetch，失败再用 Browser Rendering（不带登录）。还不行就按失败原因记录。验证链接有非根路径时，只跟进该路径范围内的站内链接。crawl 只读取文件名或链接文字匹配 `cv|resume|vita|curriculum|简历` 的 PDF，并优先读取。
- 院系或实验室的人员列表页（`/people/`、`/faculty/` 这类多人页）记为"非个人页"，不存正文。`~user` 路径（如 `/~alice/`）按本人个人页处理（11-29 确认），只跟进该路径前缀下的站内链接。
- 不管 robots.txt。遇到验证、安全检查、限速立即停，记录原因，不解验证码。
- 原文不改写、不总结。仅有两处例外：仓库 README 取前 1,500 字，写入 R2 全文和 D1 预览前将邮箱（含 `[at]`、`(at)` 等写法）和电话号码分别替换为 `[email]` 和 `[phone]`。

## 4. 图片与头像

沿用 `andbot-join/read-page.js` 的 `pagePictures()`，把挑图规则抽成共享纯函数，crawl 和 join 都用：

1. 优先下载原图，单张最多 6 秒，整页原图下载最多 25 秒：取 `currentSrc`，有 srcset 时取最大的一张。换成大尺寸版本：X `_normal`→`_400x400`，GitHub `?s=460`，Scholar 换大图。下载失败再截图兜底。
2. 主页挑图：传入本人姓名，alt 或文件名含姓名的优先。排除路径含 `logo|icon|banner|favicon` 的图、SVG、明显不是方形的图。补上 `<picture>`、`data-src`、CSS 背景图；最后用 `og:image` 兜底。文件名或 alt 含 `qr|wechat|二维码` 的图跳过。
3. 默认头像识别，命中的不存，记为"默认头像"：
   - X：链接含 `default_profile_images`；
   - LinkedIn：链接在 `static.licdn.com` 下；
   - Bluesky：API 返回里没有 `avatar`；
   - GitHub：identicon（5×5 对称格、只有两种颜色）。
4. 每张图记 `how`。`site_selector` / `keyword` / `name` / `api` 可标记为头像，`top_square` / `og_image` 仅保存为照片。join 的个人网站头像继续要求 alt 或链接含头像关键词。
5. 用 `sha256` 去重，同一个人重复的图只存一份。R2 存原图；relay 要求的尺寸（`pics.js` FIT）在建 bot 时再做。
6. 首选头像顺序：主页本人照 > LinkedIn > GitHub > X > Bluesky > HF。

## 5. 存储

- **R2**：新建桶 `neurips-crawl`，两个 Join Worker 均绑定为 `CRAWL`。
  - 正文：`text/<run_id>/<person_id>/<source_id>.txt`
  - 图片：`img/<person_id>/<sha256>.<ext>`
- **D1**：私有库 `instagent-neurips-private-rnd`，两个 Join Worker 均绑定为 `PRIV`。三张抓取表由 crawl 按 run 写入。后续 run 保留之前的正文、图片和首选头像记录，报告按指定 run 统计。

```sql
CREATE TABLE person_social_text (
  source_id TEXT NOT NULL,      -- 稳定编号：sha1(person_id|platform|kind|url) 前 16 位；接受邀请时作为 sourceIndex 的 id
  person_id TEXT NOT NULL,      -- invitee_id
  platform TEXT NOT NULL,       -- homepage / github / bluesky / huggingface / linkedin / x
  kind TEXT NOT NULL,           -- profile / post / repo / page / activity
  url TEXT,
  text TEXT,                    -- 前 2,000 字预览
  text_ref TEXT,                -- R2 key，全文
  sha256 TEXT,                  -- 全文哈希
  chars INTEGER,                -- 全文字符数
  posted_at TEXT,               -- 发布时间，没有就空
  fetched_at TEXT NOT NULL,
  verified TEXT,                -- author_contact 里的原值，如 verified:openreview
  origin TEXT DEFAULT 'prebuilt',
  run_id TEXT NOT NULL,         -- 如 first500-1129
  PRIMARY KEY (source_id, run_id)
);
CREATE INDEX pst_person ON person_social_text (person_id, run_id);

CREATE TABLE person_social_image (
  person_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL,           -- avatar / photo
  url TEXT,                     -- 原图地址或来源页
  r2_key TEXT NOT NULL,
  mime TEXT, w INTEGER, h INTEGER, bytes INTEGER,
  how TEXT,
  is_primary INTEGER DEFAULT 0, -- 首选头像
  fetched_at TEXT NOT NULL,
  verified TEXT,
  run_id TEXT NOT NULL,
  PRIMARY KEY (person_id, sha256, run_id)
);

CREATE TABLE person_social_status (  -- 逐人逐平台的结果，汇总表从这里生成
  person_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  url TEXT,
  state TEXT NOT NULL,          -- ok / failed / skipped
  reason TEXT,                  -- 见第 7 节
  chars INTEGER, latest_at TEXT,
  run_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (person_id, platform, run_id)
);
```

写入遵守 `NEURIPS-D1.md` 的规则：Worker 用绑定写，单条语句不超过 30,000 字符；全文只放 R2。

## 6. 接受邀请时（方案 B）

- 抓到的内容以 `origin = prebuilt` 并进 bot：
  - 正文 → `sourceIndex`、`srctext` 和 `chunks`（全文从 R2 原样复制，不重新抓）；
  - 图片 → figlib；
  - 首选头像 → avatar / photo。
- 分享规则沿用现有逻辑（`defaultMode`），不为这次抓取另外写 `share`。
- 第三批由 staging Join 处理。本人明确点「确认」后，站点仅在浏览器使用 staging Relay 时通过 `ADOPT_KEY` 把归并后的 `invitee_id` 交给 `/join/api/adopt`。`/me` 对同一受邀人与 handle 的触发有五分钟节流。已有 bot 在后台写入。待建 bot 的草稿凭证须归属当前邀请，构建完成后在后台并入。无法验证归属时只记录接受。
- Join 用私有库 `invitee.handle` 原子绑定受邀人和 bot。相同绑定可重试，换绑或占用另一位受邀人的 handle 返回 `person_conflict`。
- 用 `accepted_at` 限定抓取时间，按 `person_social_status` 中该人的最后更新时间选择一个 run，并固定正文与图片清单。空清单须在该 run 有 `ok` 状态才固定，其他情况保持可重试。重试只跑清单里尚未结束的项目，缺失或变更的对象、解码失败及无法满足约束的尺寸记为 `failed`。重建时 Relay 保留完整的预建正文、索引及分段，并清理未能保留的来源去重标记。Relay 按来源 id、正文哈希及已有 URL 保留现存来源，图集按原图哈希或 JPEG 哈希去重，已有头像、照片和本人改过的头像设置优先。
- 接受时仍直接并入截止时间内的首批清单。接受后发现的新正文和图片（含同源有改动的正文）在本人打开 review 时记入该 bot 的 Join `Draft`，显示在「新找到的资料」，等待本人决定。接受早于首轮抓取时，首批清单待定，之后发现的资料可走候选确认。
- 候选记录来源 ID、平台、类型、URL、正文预览、R2 `text_ref` 或图片引用、SHA-256、发现时间及决定。`Draft` 和首次并入清单共用一个串行写入入口，沿用 review 的本人凭证，无需迁移 D1。全文和原图继续存 R2。
- 本人点「加入」才调用原 crawl 并入链路，以 `origin = prebuilt` 写入并沿用 `defaultMode` 和已有分享选择。同源的新版本使用独立索引条目，保留原文与已有头像。正文加入决定以 `source_id` 与 SHA-256 标识具体版本。加入失败后仍可重试或点「不要」。点「不要」永久屏蔽相同 `source_id`，图片按 SHA-256 屏蔽。
- 手动并入与重试见 [Join README](../andbot-join/README.md#neurips-接受邀请时并入材料)。

## 7. 失败原因

`no_source` 没有已验证链接（`skipped`） · `account_missing` 账号不存在 · `private` 内容私密 · `rate_limited` 限速或验证 · `empty` 页面为空 · `login_required` 未登录 · `dead_link` 链接失效 · `not_personal` 非个人页 · `not_html` 非 HTML · `default_avatar` 默认头像 · `unrecognized` 未识别 · `other` 其他。抓到内容时记为 `ok`，头像失败仍保留原因。

## 8. 交付与统计口径

- "有近期正文"：90 天内的 post 或 activity 至少一条。主页、README、profile 不算。
- 交付物：
  - 三张表；
  - 逐人汇总 CSV：每平台是否抓到、字符数、最近一条的时间、失败原因；
  - 汇总数：有近期正文的人数；字符数的中位数和 10%–90% 区间，按层（A–D，门户组单独一组）、按平台各输出含 0 字和仅 `chars > 0` 两套。按平台只计有已验证链接的人，失败原因统计排除 `skipped`，`as_of` 默认取该 run 最大 `fetched_at`；
  - 有近期正文 / 没有近期正文两份 `person_id` 名单。
- CSV 和统计放在 `relink-relay/pool/social/out/`（已 gitignore）。只提交生成它们的脚本 `relink-relay/pool/social/report.mjs`。

## 9. 分批

1. **第一批**：主页（含 PDF）、GitHub、Bluesky、HF；三张表、R2 桶、`READER_PAUSE`、共享挑图函数；文档更新。
2. **第二批**：LinkedIn 和 X 只处理 `author_contact` 的 `[verified:…]` 链接，每次入队最多 20 人，由现有 5 分钟 cron 分轮读取。抓取使用生产的 cloud reader A/B 登录，和 Join 共用各线的间隔、小时及日上限。LinkedIn 先读 headline、about 和当前职位，剩余额度和时间允许时才打开一次 `/recent-activity/shares/`，只保存作者 vanity 匹配、明确公开且可见的非转发帖。X 保存简介和最近 90 天的最多 20 条本人帖，含自回续帖和引用帖本人的文字，每条保留发布时间。引用 ID 存入 D1 预览。Join 的同站云端任务优先，crawl 有独立的日额度。首日上限与试跑步骤见运行手册。共用挑图逻辑保存头像与默认头像状态，正文和图片沿用 `CRAWL` 与三张 D1 表。首次遇到验证、限速或登录墙就记 `rate_limited` 或 `login_required`，并沿现有暂停机制让两条线停读该站 12 小时。触发墙的链接按已保存的内容判定状态，有内容记为 `ok`，无内容记为 `failed`，其他待处理链接留队。
3. **第三批**：接受邀请时并入 bot（第 6 节）。
4. **X 每天轮询（11-30）**：见第 2 节和 [Join README](../andbot-join/README.md#neurips-社交正文抓取)。
5. **后续**
   - 补齐运营与本人删除已并入抓取来源的接口（`DELETE /admin/sources/:h/:id`）。打开 `INVITEE_CONTACTS=on` 前必须补。
   - 由产品确认 LinkedIn/X 内容进 bot 时是否沿用 `agent` 默认模式。关闭 `SHARE_JUDGE` 时该模式等于直接复述。

## 10. 文档要同步更新

- `docs/NEURIPS-D1.md`：私有库的绑定方加上 `andbot-join-staging` 和 `andbot-join`；新增三张表；"只绑定 contacts"的说法改掉。
- `andbot-join/README.md`：crawl 任务、新来源、`READER_PAUSE`、`CRAWL` / `PRIV` / `GITHUB_TOKEN` 绑定。
- `docs/ARCHITECTURE.md` 第 362 行的私有库那一行。
