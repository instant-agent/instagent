# lab.and.bot/join：把自己放进 and.bot（10-24）

## 现在能做的
- **页面** `lab.and.bot/join?c=<活动码>`：放文字、整个文件夹、主要链接，放进来就开始读。每一项显示读到了什么，或者为什么跳过。
- **读法**
  - 文件走 Workers AI toMarkdown。
  - LinkedIn、X、Instagram 的导出包只读本人资料和帖子，私信、联系人一律不读（`exports.js`）。
  - 单独选的截图交给 Claude 逐字读出。
  - 个人网站读首页和最多 10 个站内链接。Claude 逐页判断内容与提交人的关系，并查看订阅里最近 12 篇文章的标题来判断作者归属。近 60 天最多读 8 篇全文。
  - GitHub 个人主页（包括 `?tab=repositories`）解析成功后，自动发现 `https://<login>.github.io/`。已有同名主页会关联到该账号；此前因归属不明而跳过的主页重新排队，保留原材料 ID 并升级版本。组织账号、单个仓库不会作为个人账号触发发现，链接额度、删除和确认冻结规则保持有效。
  - GitHub、Bluesky、Hugging Face 的公开资料默认读取，使用 `sources-api.js`。GitHub 读个人档案、同名 README、代表性仓库（最多读取 5 个 README）和近 90 天最多 30 条公开活动。Bluesky 读本人近 90 天原创帖。Hugging Face 读个人档案及最近更新的模型、数据集、Spaces。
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
- **确认之后建 bot**：Join 检查用户名与账号归属，向 Relay 提交草稿中的个人资料，再生成目录、语气、人物卡和头像，并保存授权关系。

## 绑定和密钥（只记名字，不记值）
- **绑定**
  - R2 `andbot-join`：上传的文件和读出的文字。
  - Durable Object `Draft`：每份草稿一个。名为 `_reader` 的实例是读取队列，`_ip:<地址>` 用来限流。
  - KV `RL`：和中继共用，存确认码 `code:J…`，写主人绑定 `owner:`。
  - 服务绑定：`RELAY`（管理接口）、`BIO_LLM`（bio-proxy 的 LLM，读截图和解读页面）。
  - `BROWSER`：Browser Rendering。
  - `READER_PAUSE=1` 暂停 cloud reader 的手动运行及 cron。`GET /join/api/reader/status` 返回 `paused`。部署时通过 Worker 变量设置。
  - `GITHUB_TOKEN` 用于 GitHub API，通过 secret 提供给 staging 和生产。
- **密钥**
  - `READER_KEY`：读取器接口用，本地副本在 `~/.config/relink/join_reader_key`；运营手动建 bot、测试时不限流也用它。
  - `READER_COOKIES`：要用户自己用文件导入，`wrangler secret put READER_COOKIES < 文件`。键是 `linkedin`、`instagram`、`x`、`xiaohongshu`，以及可选的 `weibo`、`zhihu`、`douban`、`bilibili`、`douyin`、`jike`、`juejin`、`sspai`、`xueqiu`；小红书至少要 `web_session`，最好连同 `a1`、`webId` 一起（domain `.xiaohongshu.com`）。
  - `READER_COOKIES_B`、`READER_COOKIES_B_2`、`READER_COOKIES_B_3`、`READER_STORAGE_B`（11-04）：第二组读取账号（B 组，11-03 由 Qi 上传），作为第二条线和 A 组（`READER_COOKIES`）并行读。三段 cookie 按平台合并，同一个 cookie 以后一段为准；`READER_STORAGE_B` 是即刻的 localStorage，只写进它自己的 origin。B 组不读少数派。每条线有自己的无头浏览器、自己的云电脑实例（`reader` / `reader-b`）和每个网站自己的节奏、暂停。`/join/api/reader/status` 的 `lines` 给出两组的结构（字段名、有没有值），不给值。见 `reader-lines.js`、`docs/READER-COOKIES.md` 第 7 节。
  - `X_BEARER_TOKEN`（11-30）：X 官方 API 的 App Bearer Token，`wrangler secret put X_BEARER_TOKEN` 写入 staging 和生产。和 `X_SOURCE` 一起才生效。
  - `APIFY_TOKEN`、`LINKEDIN_JOIN`（11-30）：LinkedIn 经 Apify 读取的 token 和个人草稿开关，见上文。只在 `andbot-join-staging` 上配置；开关用 secret 设置。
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
