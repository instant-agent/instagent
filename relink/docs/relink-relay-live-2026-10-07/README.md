# relink-relay 线上热改记录（2026-10-07）

源码不在这台机器上。下面这些改动是直接在 Cloudflare 上下载的线上 bundle（`index.js`，esbuild 产物）里改的，再用本目录的 `wrangler.toml` 以 `no_bundle` 部署。**拉通源码后，要把这些改动合回 `src/`，否则下次从源码部署会被覆盖。**

- Worker：`relink-relay`（账号 aiepeng@gmail.com，`relink-relay.luckily-app.workers.dev`，LoopMessage webhook 指向 `/loop`）
- 改之前的版本：`b02528f9-2580-4bc2-b5e1-1912095f0d84`（2026-10-06 08:36 UTC），即 `index.before.js`
- 现在的版本：`662e49c4-5424-450a-aa4a-8faab090a164`，即 `index.after.js`
- 完整差异：`live.patch`（`diff -u index.before.js index.after.js`）
- 回滚：`npx wrangler rollback --name relink-relay`，或指定上面的版本号

## 部署记录

| 版本 | 时间 (UTC) | 内容 |
|---|---|---|
| `535b9201` | 15:15 | 去掉 `【】` 前缀，@handle；路由不再推说"没法判断" |
| `1a5c10cd` | 15:54 | 新增公开的 `POST /chat` |
| `8570b3e2` | 15:55 | 修 `terms()` 误译、沾边标点、理由被截断 |
| `5b8573f5` | 16:4x | 找人会搜每个人的全部原始资料（生活兴趣也能找到）；宽松 JSON 解析 |
| `e0a06ace` | 16:4x | 路由：按生活兴趣找人一律走 find |
| `a019fdf8` | 16:5x | 路由：reply 的适用范围收紧，加代码兜底（问"有没有人/谁"一律 find） |
| `220e67ba` | 17:xx | `OPS_KEY`；补充目录 `dir:extra`；单条封顶 8 人 + 「更多」；手机号识别本人 |
| `c25bd98b` | 17:xx | 摘要加 `life` 字段（digest v2），并对 110 人全部重新生成 |
| `1b84ff5d` / `75e8937c` | 17:xx | 方向按 topic 原文判断（investing 实为找投资）；find 最多 16 人；空的「更多」不再重搜 |
| `3dda802a` | 10-08 | `/chat` 支持 NDJSON 流式（ack + 每 4 秒 ping + reply），手机网络不再因空闲断连 |
| `5ea8c3e9` | 10-08 | find：不许在回复里说出 roster 字段名 |
| `d1de2103` | 10-08 | iMessage 入站改为 DO 队列 + alarm 处理（waitUntil 30 秒上限会掐断长搜索） |
| `758454c4` | 10-08 | find 最多 10 人、每条理由一句、max_tokens 1600：典型找人 40s → 17–26s |
| `45fbc0ae` / `b1f9ad86` | 10-08 | 路由：打招呼和 opt-in 句（I'm in!）直接回欢迎语，不再走 find；研究者人数只算有参会城市的 |
| `662e49c4` | 10-08 | 成员专属欢迎语（KV `hints:<handle>`）；路由知道发信人的组织，「我们」写进 find 查询 |

## 改动清单（对应源码文件按 bundle 里的 `// src/xxx.ts` 注释推断）

### `src/contact.ts`（ContactThread）
1. **去掉所有 `【】` 前缀**
   - 单人 agent 回复：`【某某 的 agent】\n…` → `@handle\n…`
   - 路由直接回复：`【Relink】…` → 直接回复正文
   - 找人：`【Relink 找人】\n…` → 直接给结果
   - 多人汇总（`fanout`）：去掉 `【Relink · 问了 N 位的 agent】` 抬头
2. **路由 prompt（`decide`）**
   - 新增：在全体里评判、排序的问题（谁最强、谁的论文最有希望、谁最可能拿最佳论文、该见谁）一律走 `find`，`query` 就用原问题；不许回复"没法判断"。
   - 新增：按任何东西找人（工作，或生活：宠物、游戏、运动、吃、音乐、城市）都是 `find`；不许说"只了解研究、不了解私生活"。
   - `reply` 动作的说明收紧为：只用于问清是哪个人、不找任何人的寒暄、重新开始；问"有没有人 / 谁 / 有么 / 哪些人"的一律不是 reply。
   - `reply` 的写法要求加上：纯文本、不用 `【】` 等括号标签、提人用 @handle。
   - 解析改用 `looseJSON`（见 9）。
   - **代码兜底**：路由给出 `reply`，但原话像在问人（有没有 / 有么 / 有吗 / 谁 / 哪些人 / 哪位 / 找…人 / who / anyone / people），且当前没有上一轮找人结果时，改成 `find`（`layer: "router-guard"`）。
3. **`fanout` prompt**：加上"不用 `【】` 括号标签，提人用 @handle"。

### `src/shared.ts`（或 `plain` / `terms` 所在文件）
4. **`plain()` 兜底**：行首短的 `【…】` 标签整个删掉，其余 `【x】` 只去括号保留文字。
5. **`terms()` 误译**：`代理` → `agent` 的替换改为排除 `代理损失 / 代理模型 / 代理变量 / 代理指标 / 代理函数 / 代理任务 / 代理商 / 代理权`（原来会把 surrogate loss 译成"agent 损失"）。

### `src/directory.ts` 或 `find()` 所在文件
6. **`find()` prompt**
   - 新增：请求可以关于工作也可以关于生活；工作类按工作判断，其余按 `FROM THEIR OWN MATERIAL` 里的原文判断；不许说"与研究无关"。
   - 新增：请求是评判类（最有希望、最强、可能获奖）时，按对其 NeurIPS 工作的判断排序，intro 给出结论和把握，每条 why 说清这篇工作强在哪；这是基于公开工作的判断，要给，不许拒。
   - 新增：JSON 字符串里不许用英文双引号，标题用书名号或弯引号。
   - `max_tokens` 1500 → 2500。
7. **沾边标记**：去掉 `〔沾边〕` / `[adjacent] ` 前缀；改成在理由末尾去掉句号后加"，算沾边。"（英文 ` (adjacent).`）。
8. **找人时搜每个人的全部原始资料**
   - 原来 `find()` 只看目录里的一行摘要（`digest()` 只写研究主题、项目、观点），生活方面的内容（宠物、游戏、爱好）看不到。
   - 现在对目录里每个人并行调用新增的 `PersonAgent.evidence(qvec)`：用查询向量和这个人**全部 chunk** 算余弦，取最接近的 2 段（不调 LLM、不 rerank）。
   - 按最高分取前 25 人，把这 2 段原文（各 ≤240 字，带来源名）附在 roster 那一行的 `FROM THEIR OWN MATERIAL:` 后面。
   - 实测"网吧打游戏"类问题约 20 秒，比原来慢；人数多了要考虑缓存或先用摘要粗筛。
9. **`looseJSON()`**：模型常在 JSON 字符串里放裸英文双引号（`"Peng"`），`JSON.parse` 失败后原来的正则兜底会在引号处截断，导致"名单中有两位名字含"这种半句回复。新函数先正常解析，失败时把字符串内部"后面不能结束值"的引号转义后再解析。`find()` 和 `decide()` 都改用它。

### `src/index.ts`（fetch 路由）
10. **新增公开接口 `POST /chat`**（放在 `authed()` 检查之前，给 one-pager 的网页对话框用，`https://onepager.and.bot`）
    - 请求 `{contact, text, reply_to?}`，返回 `{reply, to, message_id}`；支持 `OPTIONS` 预检，CORS `*`
    - `contact` 必须匹配 `^web-[a-z0-9]{6,16}$`；`web-` 联系人的回复只进 outbox，不走 LoopMessage
    - 单条 ≤ 500 字
    - 限流（KV `RL`，键 `chatrl:*`，2 小时过期）：每 IP 每小时 40 条，全站每小时 1500 条，超出返回 429
    - 实现见 `live.patch` 里的 `publicChat`

### 第二批（17:00 后）
11. **第二把运维密钥 `OPS_KEY`**：`authed()` 现在接受 `TEST_KEY` 或 `OPS_KEY`。`OPS_KEY` 是这台机器新设的 secret（值在这台机器 `~/.config/relink/ops_key`），`TEST_KEY` 没动。
12. **补充目录 KV `dir:extra`**（源文件 `data/pool-extra/dir-extra.json`）：每人 `home`（常住地，多数由单位推断，标了 `home_basis`）、`conference_city`、`seeks`（NeurIPS intent 实验里的 seeking，最多 4 条；陈宇森的 4 条由运营方给出）。`find()` 的 roster 行加上 `conference city`、`home`、`SAYS THEY ARE LOOKING FOR`，prompt 说明三者含义，并要求按 topic 原文判断方向（实验里 aspect=investing 的人其实是在找投资）。
13. **单条封顶 8 人**：`FIND_CAP = 8`，模型最多给 16 人；超出的行存进 `route.finder.rest`，回复末尾提示「还有 N 位也相关，要看的话回『更多』」；路由判为 `more` 且有 `rest` 时直接取下一批，不重新检索；没有上一轮时回一句问需求。
14. **手机号识别本人**：KV `owner:<号码后 11 位或后 10 位>` → handle（也支持 `owner:<email>`）。`inbound` 先 `ownerOf(contact)`，路由 prompt 写明"发信人是 @handle"，问自己的事交给自己的 agent；找人时把本人排除；问到本人 agent 时 `askerRole` 标为本人。`web-` 联系人不参与识别。已登记：yipeng 的两个号码。
15. **摘要 v2**：`digest()` 增加 `life` 字段（爱好、运动、音乐、游戏、宠物、家乡、语言），并额外读本人帖子 / 回复 / 主页 / 简历更深的 chunk；`blurb` 和用于向量的 `summary` 都带上 `Life:`。缓存键改为 `digest:v2`，110 人已用 `/admin/redigest` 全部重算。
16. **新增成员**：`yipeng`（`data/pool-extra/yipeng.json`，153 chunks）、`chenyusen`（`data/pool-extra/chenyusen.json`，公开报道整理，8 chunks）。

### 第三批（10-08）
17. **`/chat` 流式**：请求体 `stream: true` 或 `Accept: application/x-ndjson` 时，返回 NDJSON：先 `{"type":"ack"}`，处理期间每 4 秒 `{"type":"ping"}`，最后 `{"type":"reply",...}`（出错为 `{"type":"error"}`）；用 `ctx.waitUntil` 跑。不带这两个标记时仍是原来的整包 JSON。CORS 允许头加了 `accept`。原因：找人要 20–50 秒，手机网络会断掉长时间没有数据的连接。
18. **find prompt**：不许在回复里提 roster 的字段名（SAYS THEY ARE LOOKING FOR 等），用平常话说。

19. **iMessage 入站走队列**：`loopWebhook` 不再 `ctx.waitUntil(inbound)`，改为 `await ContactThread.enqueue(contact, text, threadRef)`，立即回 200。`enqueue` 把消息追加到 DO storage 的 `queue` 并 `setAlarm(now)`；`alarm()` 逐条取出调用 `inbound`。原因：响应返回后 `waitUntil` 只有 30 秒，带全量资料检索的找人要 15–50 秒，超时就没有回复。
20. **find 变短**：最多 10 人（原 16），`why` 限一句（≤40 字 / 25 词），`max_tokens` 2500 → 1600。

21. **问候与 opt-in 句**：`decide()` 开头先判断：去掉撇号和标点后是 hi/hello/你好/嗨/在吗……，或以 `im in` 开头（LoopMessage 共享号码的 opt-in 正文 `I'm in! "!gwSa"`），直接返回 `reply`（`layer: "greeting"`），按发信人是否已识别带上名字；人数用 `pool.filter(a => a.city).length`。

22. **成员专属欢迎语**：问候时读 KV `hints:<handle>`（`name_zh/name_en`、`examples_zh/examples_en`），称呼本人并列出示例问题。已写入 `hints:chenyusen`（源文件 `data/pool-extra/hints-chenyusen.json`），以及 `owner:<陈宇森的号码> → chenyusen`。
23. **发信人的组织**：`inbound` 把 `affiliation` 传进 `decide`；路由 prompt 写明「我们 / our company」指发信人的组织，写 find 查询时要写出组织名。

### 第四批（10-09）：多轮上下文
24. **问候语**：开场白里的「agent」改称「bot」（"…研究者的 bot 都在这儿"）。
25. **路由跟着当前对话走**：路由 prompt 加一段——正在和某人对话时，没点别人名字、也不是找人的消息（追问、"什么是 X"、"对啊 / 就是这个 / 再说说"、对这个人的纠正或评论，如「他是男生」「不对」）都交给这个人的 agent；纠正和评论永远不是 find；question 用前文补全成独立的一句，纠正原样保留。明显错别字按上下文改正（casual AI → causal AI）。
26. **路由解析失败时**：原来一律走 find；现在若当前正在和某人对话（`route.last === route.active`），交给这个人（`layer: router-fallback-active`）。
27. **对话中 find 没结果时**：若正在和某人对话，先跑 find，零结果就改交给这个人（`layer: find-empty-active`），不再回「无法从花名册中匹配」；有结果则直接用这次 find 的结果，不多算一次。
28. **单独一个数字 / 名字**：路由给出的 question 若只是「2」「第三个」或这个人的名字，代码改写成「介绍一下 X 的工作，还有最近在做什么」（按对话语言），`layer: router-pick`。原来 agent 收到裸数字会用英文回「不知道 2 指什么」。
29. **记忆更长**：每个人的 history 从最近 6 条（3 轮）改为 10 条（5 轮），`ask()` 里 `history.slice(-10)`；路由看到的对话记录 `route.log` 从 10 条改为 16 条。
30. **检索带上前文**：`ask()` 把最近 4 条 history 传给 `retrieve()` → `rewriteQuery(env, query, who, context)`；改写 prompt 要求用前文解析追问、改正错别字。原来只用当前这句检索，「对啊就是问这个」查不到东西。
31. **agent 的 SCOPE**：删掉「Not general AI news」和「Off-topic → steer back」两句的一刀切；改为：围绕这个人的概念题（什么是 X）先用一两句讲清是什么，再讲这个人怎么做，不许拒绝；只有与这个人和领域都无关的（写代码、新闻、天气）才拉回。新增：「对啊 / 就是这个」= 照你上一句提议做；被纠正（事实、名字、性别 / 代词）时简短接受、之后照用；提问者在对话里说出的代词算「已说明」。
32. **固定提示语跟对话语言**：新增 `zhOf(text, route)`：当前句有中文 → 中文；是三个以上英文单词的句子 → 英文；否则看最近 3 条用户消息有没有中文。用于「更多」「想问谁就直接说…」等固定句和 find 的语言。原来用户回 "more" 或数字时会冒出英文 "Name anyone (or a number)…"。
33. **find 文案**：不许复述请求（「请求是…」），不许说花名册 / 名单 / 池子 / 数据库；intro 开头的「名单中 / 名单里」由代码去掉；「更多」时说明这是上面几位之外的人，不说「没人做这个」；用户消息末尾再提醒一次不用他 / 她（英文 no he/she）。

34. **`GET /optin?channel=sms|whatsapp`**（公开、无鉴权、`Access-Control-Allow-Origin: *`）：服务端请求共享 opt-in 链接 `https://opt-in.imsg.link/opt-in/SavS0/?type=shared&channel=…`（`redirect: "manual"`），从 `Location` 里取出当前号码，返回 `{"channel","phone"}`。原因：共享发信号会轮换，one-pager 以前写死的 +1 786 645 4793 / WhatsApp +1 408 636 8580 已失效，iPhone 上点按钮变成发绿色短信、送不到；而 iOS Chrome 不跟随到 `sms:` 的跳转，所以页面不能直接用 opt-in 链接，要先问到号码再拼 `sms:` / `wa.me`。

35. **Durable Object 固定在北美**：所有 `env.CONTACT/PERSON.getByName(x)` 改为 `doStub(ns, x)` = `ns.get(ns.idFromName(x), { locationHint: "enam" })`（同一个 id，已有对象和数据不变，只影响新建）。原因：对象建在第一次请求的机房，大陆 / 香港访客会把对话对象建在亚洲，从那里出去的 OpenRouter 请求拿不到 Anthropic 模型。网页聊天的对象名改为 `contact + "|enam"`，让已经建在亚洲的旧对象不再被用（只丢网页聊天记录，iMessage 联系人不变）。
36. **custom domain `relay.and.bot`**：`wrangler.toml` 加了 `[[routes]] pattern = "relay.and.bot", custom_domain = true`（`workers_dev` 仍为 true，LoopMessage webhook 不变）。截至 10-10 注册成功但 DNS 一直 NXDOMAIN，页面没有用它；可以删掉。
37. **one-pager 不再直连 workers.dev**：`relink-onepager` 改为 worker + assets（`worker.js`，`run_worker_first = ["/api/*"]`，service binding `RELAY → relink-relay`），页面请求 `/api/chat`、`/api/optin`，由 one-pager worker 转给 relay。原因：`*.workers.dev` 在中国大陆不可达，关掉美区 VPN 网页聊天就没回复。

38. **大陆 / 香港访客的 LLM 调用（改在 bio-proxy）**：relay 日志里 country=CN 的请求 `bio LLM 403`（OpenRouter 拒绝 Anthropic 模型），relay 自己的 `OPENROUTER_API_KEY` 也已 401，最后落到 Workers AI。第 35 条（对象固定在北美）没有解决：子请求仍带着访客的国家。现在线上 `bio-proxy` 的 `LLM.chat()` 遇到 403 会经 Vercel 代理（`vercel-proxy-nine-black.vercel.app`，美东）重试，记录在 `Intercontext/bio/worker/live-2026-10-10/`。relay 的 `OPENROUTER_API_KEY` 需要换成有效的 key（或删掉这一层兜底）。

39. **第一人称分身**：person agent 的 prompt 改为「你是 X 的分身 bot，用第一人称、X 的语气回答」：说「我在做… / 我去过…」，不用旁观口吻（"看博客和帖子能拼出…""从公开资料来看"）；只有不确定（资料没覆盖、是推断、是私事）时，结尾加一句「（我是 X 的 bot，这个没把握，当面问我更准。）」；确定时不加。不替本人答应见面、承诺、排时间（"这个得我本人来定"）；提问者是本人时用「你」。ATTRIBUTION 相应改成「我提出 / 我参与了，第 k 作者」。fanout 的综合 prompt 注明各 agent 是第一人称，综合时用第三人称写名字。
40. **段落流式推送**：新增 `llmStream()`（调 bio-proxy 新的 `LLM.chatStream()`，失败退回整段 `llm()`）和 `splitParas()` / `paragraphs()`（按空行切段，与网页气泡一致）。`PersonAgent.ask(…, onPara)`、`fanout(…, onPara)`、`find(…, onPart)` 每写完一段就交出去；find 从流里的 JSON 逐个取出完整的 match 对象，intro 等到第一个人出来再一起发（零结果时不发，所以「对话中 find 没结果 → 交给当前的人」不会漏出 intro）。`ContactThread.inbound(…, onPart)`：网页由 `/chat` 传入回调，写成 NDJSON `{"type":"part","text"}`；iMessage 没有回调，每段直接作为一条单独的消息发出；流没覆盖的尾巴（「更多」提示、对比后的人名列表）最后补发；已经分段发过的 iMessage 不再整段重发。`reply` 事件带 `parts` 数。实测：首段 9–10 秒到，整段原来要 16–21 秒。

41. **webhook 记录**：`loopWebhook` 通过鉴权后，把每个事件的 `event`、`sender`（LoopMessage 的 sender id）、`channel`、联系人（只留后 4 位）、正文前 40 字记进 KV `loop:recent`（最近 100 条），`GET /debug/loop`（需 OPS_KEY）读取。用来回答「发到某个号码的消息到底有没有进来」。10-10 的记录显示：opt-in 链接轮换出的新号码（+1 408 549 5568 等）收到的 iMessage 没有任何 webhook，旧号码 +1 786 645 4793（sender id 1a22a78e-…）正常。
42. **分身的 bot 句**：不确定时写「（我是 X 的 bot，这个没把握，当面问 X 本人更准。）」，不再写「当面问我」；替本人推掉约见写「这个得 X 本人来定」；第三人称提到本人时用名字，不用他 / 她，不用～。关于本人生活、口味、爱好的问题算本人的事，不当作跑题拉回，资料里没有就用 bot 句。

43. **opt-in 送达回执（同日撤回页面部分）**：页面上的识别码和检查已删掉，默认消息恢复为 LoopMessage 给的原文；relay 的 `/optin-status` 和记录识别码的代码还在，不带识别码时不起作用，可删。原设计：one-pager 给每台设备生成 5 位识别码，附在默认消息末尾（`I'm in! "!gwSa" #k7f3c`）。`loopWebhook` 收到带 `#xxxx` 的 `message_inbound` 时写 KV `optin:tok:<码>`（1 天），公开的 `GET /optin-status?t=<码>` 返回 `{received, channel}`。页面在用户点了 iMessage / WhatsApp 按钮、回到页面后每 5 秒查一次：收到了就提示「已连上」，60 秒还没收到就提示换渠道或直接在网页里问。问候判断（`/^im in\b/`）不受识别码影响。页面按钮：iMessage 固定 +1 786 645 4793（轮换出的新号码 iMessage 不转给 and.bot），WhatsApp 跟着 opt-in 链接当前的号码（新号码的 WhatsApp 是通的）。

44. **图片 / PDF**：webhook 接受只有附件、没有文字的 `message_inbound`（原来直接丢弃）；`enqueue`/`alarm`/`inbound` 带上附件 URL。`inbound` 先用 `readImages()`：relay 自己下载附件（最多 2 个、≤15 MB），图片转 base64 `image_url`、PDF 转 `file`，交给 bio-proxy 的 Claude，按「海报 / 论文 → 谁做的、介绍一下；名牌名片 → 介绍此人；简历 → 池子里谁相关；食物运动地点 → 谁也喜欢」改写成一句消息，再照常路由；看不懂就请对方用文字说。`/debug/sim` 支持 `att`。
45. **追加资料的接口**：`PersonAgent.addSources()`（不清空，按 url 跳过已有的，接着编号 S<n>，清 style/digest 缓存）和 `sourceList()`；`GET /admin/sources/<h>` 看现有资料，`POST /admin/sources/<h>` 追加并重算 digest、更新目录。给「个人主页上的本人附件（CV、slides、论文）」入库用。
46. **对话分段**：每个联系人一份记忆，但 2 小时以上的间隔、发信号码（LoopMessage sender）变化、重新发 opt-in / 问候时，开始新的一段：清掉「当前在聊的人」和上一轮名单，在 log 里写一行 `--- new conversation (…) ---`；路由 prompt 写明分隔线以上只是背景，之后不点名就不接上之前的人（「刚才那个 Kevin」这类明确回指可以）。log 每条带时间，路由看到「[N min / h ago]」。`route.lastAt`、`route.sender`、`route.prev`。
47. **防编造**：分身 prompt 加两条：以第一人称说的任何关于自己的事实（住过哪、喜欢什么、经历、推荐、看法）必须在 CONTEXT 里，不许为显得像本人而补；被质疑（「你怎么知道」「是真的吗」）时查 CONTEXT，没有就明确收回并道歉。路由：对 agent 刚说的话的质疑交回那个人的 agent，不自己回、不当 find。人物回答不再退回 Workers AI（Llama）：`llm(…, strict)` / `llmStream(…, strict)`，失败时回「（暂时连不上，稍后再问一次。）」。

48. **超时**：`withTimeout()`；流式调用开始 30 秒内要有流、之后 40 秒没新文字或整段超过 120 秒就放弃并退回一次性调用；一次性调用 90 秒超时。原因：回归测试里一次「更多」卡了 170 秒以上（流停住，reader 一直等）。
49. **路由 / 文案**：和某人对话时，问「你最喜欢… / 你觉得… / 你在哪…」不管话题（吃饭、地点、生活）都交给这个人，不当 find（原来「你最喜欢亚特兰大哪家餐厅」被当成找人）。find 的 intro 不许和名单自相矛盾。`plain()` 去掉残留的 `**` 和 `\*`。

50. **等待进度**：`inbound(…, onStatus)`；`/chat` 流里多一种 `{"type":"status","text"}`。路由判定后报「正在问 X 的 bot…」「正在问 N 位的 bot…」「正在网络里找相关的 bot…」；`find(…, onStatus)` 在读完资料后报「读了 N 位的资料，M 位可能相关，正在挑…」；`fanout(…, status)` 在各位回完后报「N 位都回了，正在汇总…」。网页把它显示在等待气泡里，不再读秒。iMessage 不发进度。

51. **进度跟对象走**：消息里有 `@handle` 时，路由判定前就报「正在问 X 的 bot…」；正在和某人对话、且消息不像找人（没有谁 / 有没有 / who…）时，先报「X 的 bot 正在看…」；判定后，接着问同一个人报「X 的 bot 正在回复…」，换人才报「正在问 X 的 bot…」。判定后的进度移到「对话中先跑 find」之前，顺序不再颠倒。网页 6 秒内没有进度才显示泛泛的「正在问网络里的 bot…」。

52. **放宽关联、修重复**：find prompt 改为「像认识所有人的朋友那样撒网」：除了完全对上的，资料里有真实相近关联的也算（问 Dota：玩别的游戏、爱电竞、组游戏局、做游戏 AI / 游戏上的 RL），标 partial 并在 why 里写出具体关联，不许编关联。分身：资料里没有原问的事时，给出最接近的真实关联，再加 bot 句（「严格于事实不等于冷淡」）。流式名单改用 `completeObjects()` 按括号配对逐个取完整的 match 对象（不依赖字段顺序和转义），并按 handle 去重；最后补发时跳过已经发过的段落和同一个 @handle（原来流里漏掉一人后编号错位，补发时重复了一个人）。

53. **用户的话不进 bot 的记忆**：核对过：PersonAgent 里只有 `ingest` / `addSources`（管理端）、`digest` / `style`（只读本人资料生成）、`ping`（专门接口）会写存储，`ask()` 不写任何东西；对话记录只存在发问者自己的 ContactThread 里，只作为同一个人、同一位对象的上下文。prompt 去掉「提问者说的代词算已说明」，改为：提问者说的是提问者的话，不是你的资料——他们自己的爱好、游戏、计划、看法不许之后当成你的事；被纠正时礼貌接受、不争辩，但不当作你公开写过的事；代词直接用名字。复测：用户说「我只玩暗黑破坏神」后再问「那你自己玩什么」，回答「没公开写过」。

54. **多人追问 / 汇总 / 送达顺序**（陈宇森 10-11 WhatsApp 那段对话暴露）：① fanout 给每位 agent 的问题加上说明「有人从名单里点了你（和另外几位一起），想更了解你。TA 的原话：「…」。只说你自己，简短」，原来直接转「1 2 两位有更多的信息吗？」，一位反问「1 2 指什么」，一位答成了自己的第 1、2 篇论文。② 汇总 prompt：一句开头，每人 2–4 行，全文约 200 字以内，不用「---」和标题，不倒简历；没被问就不给邮箱电话；agent 是替人说话的 bot，它的「很乐意聊」不是本人表态，不许写成「X 明确表示有兴趣」。③ 汇总后的人名列表和「想深入聊哪一位」合成一条。④ iMessage / WhatsApp 分段发送时两条之间至少隔 1.4 秒（原来 1 秒内连发，WhatsApp 上短消息先到，长段落后到，看起来像结束语之后又冒出两份简历）。

55. **几个人各自答，少让网络 bot 说话**：路由给出 `agents` 时，只有消息要求比较 / 排序（比较、对比、谁更、哪个更、区别、排名、compare、rank…）才走 `fanout` 汇总；否则走新的 `askEach()`：每位的 bot 同时开始答（问题说明「有人从名单里点了你…TA 的原话…只说你自己」，带上这位的历史），按名单顺序逐段推送（第一位写完才推第二位），每位的问答写进各自的 history，最后一句「想接着和哪一位聊，直接说名字」。分身 prompt：一条回复最多一两个链接；被问「多说说你」时讲在做什么、为什么在乎、一个看法、在找什么，不列主页 / X / LinkedIn / GitHub 账号，没被问不给联系方式；由你来回答，不许把提问者推去别处（看主页、发邮件、直接联系），没把握的部分用 bot 句。最后补发改为去空白后比对，避免重复。复测：「1 2 两位有更多的信息吗？」第一段 7.6 秒到，两位各自第一人称讲；「比较一下这两位」才出汇总。

56. **说话风格卡 v4**：`style(name, force)`，缓存键 `style:v4`（新增资料时一并清掉）。取样：本人 `role=self` 的材料，按回复 → 帖子 → 博客 → 主页排序，排除 CV / 论文摘要 / 论文 / 海报，最多 14 段；先算几个硬指标（中文占比、平均句长、每千字 emoji、每百句感叹号 / 问号），一起给模型。输出是概括而不是清单：Sounds like / Tone / In conversation / Languages 四行，必要时加一行「Words they sometimes use」（偶尔用，不是每句都用），要求写出和一般 ML 研究者的不同、不许用空泛形容词，样本少就照实说；再附最多 3 句原话「只为找感觉，不许引用或照搬」。prompt 里改为「HOW X SOUNDS — 是感觉不是清单：用来定语气和节奏，内容和对方的问题优先，不许硬塞原话或口头禅，说法要有变化」。新增 `GET/POST /admin/style/<h>`（看 / 重算）；110 人已全部重算。

57. **整份替换来源**：`PersonAgent.replaceSource(src)`：按 label（其次 url）找到原来源，删掉它的 chunks、重新切块嵌入、保留原 id；没有就新建。`POST /admin/sources/<h>/replace {source}`，之后重算 digest、更新目录，清掉风格卡缓存。给每 3 天一次的社交更新用（本机 launchd + 登录着的 Tabbit 抓 X / LinkedIn，Bluesky / RSS 走公开接口），脚本在 `relink-onepager/.eval/social-refresh/`。

58. **追加而不是替换**：`PersonAgent.extendSource(src, digestAfter=3000)`：按 label（其次 url）找到来源，新内容切块后接在原来源后面（同一个 source_id，idx 接着编），旧内容不动；累计新文字到约 3000 字才重算 digest、更新目录，风格卡不动。`POST /admin/sources/<h>/extend {source}`。第 57 条的 `/replace` 保留但社交更新不用它。更新脚本只发上次之后的新条目；按活跃度定频率（近一个月有更新：每 3 天；1–6 个月：约每周；半年以上没发：约每 4 周），arXiv 只在能确认是本人（合作者重合、单位一致或本人页面链接）时才收新论文，GitHub 每 3 天。

59. **风格卡只用确定是本人写的话（v5）**：缓存键 `style:v5`。取样只从 X / Bluesky 回复（"replied:" 之后）、本人帖子、本人博客 / Substack / Medium 长文里抽本人的句子；回复的上下文、转发 / 引用（RT @、Reposted、Quote、整句引号）、纯链接、过短的句子一律不算（转发仍留在资料里当兴趣线索）。够量才生成：本人句子 ≥ 8、合计 ≥ 600 字，且回复 ≥ 3 或原创帖子 ≥ 12 或长文段落 ≥ 6；不够就不生成。没有卡时 prompt 改为「没有可靠的本人发言样本，不模仿任何人、不编口癖，像研究者在走廊里轻松聊天那样：平实、自然、简洁」。不再退回用主页正式文字凑卡。重算结果：110 人中 50 人有卡，60 人没有。

60. **风格卡加入本人写的非正式自述；新增「人物基本面」一行（`persona:v2`）**：
    - 取样：主页 / X bio / LinkedIn About / GitHub profile README 里**第一人称、口语化**的句子（emoji、感叹、缩写、"in my free time"、哈哈 / 呀 / 吧 等）算本人表达，并入样本；第三人称、正式的简介（"X is a PhD student at…"）只当背景信息，不决定口吻。只有自述不够出卡：自述句 ≥ 4 时，还需要回复 / 帖子 / 长文合计 ≥ 6 才能补足门槛。生成卡时正式自述作为「仅背景」附在后面。重算后 110 人中 52 人有卡。
    - 人物基本面（每次回答都带上，只用来定语域）：
      - **当前角色**：由模型从本人的自述（主页标题行、X bio、LinkedIn、简历开头、第一人称句子）读出，可以同时有多个（"PhD student at Princeton; founder at Tokenless (YC S26)"）。规则：导师、合作者的头衔不算；有时间线时取最新一步；没写的不加（不加资历、不扩写拿不准的缩写如 SR、MTS）；没写就为空。每个角色完整保留，超过约 160 字符时丢掉后面的角色。模型失败时退回规则提取。
      - **代词**：只在本人写出时使用（LinkedIn 代词栏、bio 里的 she/her、he/him 等），共 10 人；从不按名字或照片猜。
      - **出生年份**：只在资料里写明时使用（目前只有陈宇森，1992，来自公开报道）。
    - prompt 新增一行 `ABOUT <名>, for register only: roles: …; pronouns … (stated by them); born …`，说明「一人多角色很正常，按角色调整正式程度，不套刻板印象」。
    - `/admin/style/<h>` 返回 `persona`（含 evidence，用于核对）；POST 加 `?only=persona` 时只重算这一行，不重写风格卡。
    - 110 人中 109 人有角色行，Junde Wu 的资料里没有写明角色。

61. **具体需求的找人：每位被选中者的 bot 自己说「怎么对得上」；角色行不再卡长度**：
    - 匹配器先输出 `specific`：有明确需求（在做的产品 / 功能 / 系统、明确问题、带要求的岗位）为 true，泛泛浏览（谁做 RL、谁玩 Dota）为 false。
    - specific 时最多选 4 人（`DEEP_CAP`），按实质判断（方法解决什么问题、系统做什么、结果如何），不按关键词撞车。每个人一被选中，就并行请这个人的 bot（`ContactThread.pitch` → `PersonAgent.ask`，完整检索）用第一人称讲：哪项具体工作对得上、怎么帮上。
    - 长度：通常 2–4 句，长要长得有必要；还有别的相关工作没说时，结尾问一句「要展开吗？」。
    - 答案按名单顺序逐条发出，每条一个段落，格式 `序号. 名字（单位）/ 回答 / @handle`。这条消息记在这个人名下，回复它会回到这个人的 bot；回答也写进这个人的 history，方便追问。
    - 浏览类请求不变（短名单，最多 8 人）。
    - 匹配器读到的每人本人资料片段从 2 段 × 240 字加到 3 段 × 400 字。
    - 角色行只防模型失控（约 400 字符），不再丢角色。
    - 测试：「千问办公在做 Agent Flow，想把企业里多步骤的 agent 工作流做稳、做可追溯」→ Saurabh Jha、Ruida Wang（Lean4Agent）、David Schmotz（trace integrity）、Boxuan Zhang（AgentForesight）等，各自讲到具体方法和结果，约 35 秒全部发完。

62. **本人照片：问到才发**：
    - 来源：本人主页上的头像 / 照片（文件名或 alt 含 profile、avatar、headshot 或本人名字），其次是 GitHub 头像。
    - 逐张人工核对，只留「一个真人的照片」；卡通、动漫、logo、徽章、油画、风景、看不到脸的都不用。不对外貌、性别、年龄做任何判断。
    - 结果：80 人有照片（主页 61、GitHub 19），30 人没有。
    - 存储：缩到 512px JPEG，存在 KV `photo:<h>`，元数据在 `photo:meta:<h>`（token、来源、页面），按随机 token 在 `GET /p/<token>.jpg` 提供（不列目录、noindex）；网页经 `/api/p/…` 走一页纸的代理，大陆也能打开。
    - 管理：`POST /admin/photo/<h>`（原始 JPEG，头部 `x-photo-kind`、`x-photo-page`）、`DELETE /admin/photo/<h>`、`GET /admin/photos`。
    - 触发：`PHOTO_RE`（照片、头像、长什么样、怎么认出、photo、look like、recognize…）且路由到单个人时，告诉这个人的 bot 照片会随后发出：bot 只说「这是我放在主页上的照片」，不描述长相；没有照片时说「我这里没有自己的照片」。
    - 发送：IM 里照片挂在 bot 的第一条消息上（LoopMessage `attachments`，https URL），bot 那句「这是我放在主页上的照片」就是说明，不再另发一条说明（10-11 真机 iMessage 看到重复后改掉）。网页在 bot 的话后面发一个 `[[img:/api/p/<token>.jpg]]` 段落，页面只接受这个路径格式，渲染成图片气泡。没有流式段落时，照片随最后那条整段消息一起发。
    - 规则：以后发任何附件（论文、示意图、便签图），标题和说明都并进第一条消息，不单独发。
    - 真机：iMessage 收图正常（10-11）；WhatsApp 还没测。

63. **「对得上」卡片（实验，只给人看，agent 之间不用）**：
    - **生成**：`POST /admin/cards {handle, question, answer, accent, model, previous?, issues?}`，把一条回答画成 1–3 张手机卡片。规则在 `CARD_SYS`：
      - 一张卡讲一个点，没有封面，不复述问题。
      - 每张卡正文约 160 字以内，超了就拆到下一张。
      - 宽 400，高度随内容。
      - 只用 Geist + 普惠体，标题字重 700。
      - 回答里有数字才画长短；没有数字就用文字比较。
      - 底栏只写 `<handle>.and.bot`，没有页头、头像、来源行。
      - 不写 LaTeX，只用回答里的事实。
      - 带 `previous` + `issues` 时是修复轮：渲染后发现的问题交回给模型重排。
    - **页面**：`POST /admin/deck` 存成 KV `deck:<id>`（90 天），对外地址是 `onepager.and.bot/d/<id>`（一页纸新增 `/d/*` 转发到 relay）。
      - 页面版宽 432，左右滑动，带页码点。
      - 模型写的 HTML 先过滤脚本、外链、事件属性，再加 CSP（只允许我们自己带 nonce 的那段脚本，不从别处加载任何东西）。
      - 字体：Geist 放在一页纸 `/fonts/geist/`；普惠体每套卡做子集，`POST /admin/deckfont/<id>/<300|400|700>`，页面从 `/d/<id>/f<w>.woff2` 加载。
    - **模型**：bio-proxy 白名单 10-11 加了 `anthropic/claude-sonnet-5.5`，记录在 Intercontext `bio/worker/live-2026-10-10`。
    - **对比实验**（6 类真实问题：需求对接、概念关系、系统数据流、结果对比、机制、两人对比）：
      - Sonnet 4.6：每组 1–2 张，2 组要修一轮，13–21 秒（修复再加约 16 秒）。
      - Sonnet 5.5：每组 2 张，全部一次通过，18–23 秒；图更像图（数据流带反馈回路、逐行对照表、分层结构）。
    - **待做**：
      - 接进对话：网页聊天显示等待状态；IM 先发一句「正在生成详细内容，请稍等」。
      - 截图出图片（用 Cloudflare Browser Rendering）。
      - IM 里比较「图片组」和「网页链接」两种形式。
      - 普惠体 3.0 的 Regular / Medium / Bold 还要用户下载。

64. **图片卡片上线（第一版）**：
    - **触发**：单人回答之后，KV `cards:on` = "1" 时检查。回答太短（不到 200 字）不画；再用 5.5 判断"值不值得画"——研究工作、方法、系统、结果、对比、流程才画，闲聊、行程、爱好、是否题不画。agent 之间永远不画。
    - **论文原图（按需，不预置）**：先找 arXiv id（回答里的链接优先，否则用这个人的 NeurIPS 论文），抓 `arxiv.org/html/<id>` 的图注清单，让 5.5 按图注挑 0–2 张，只截这几张。
    - **生成与渲染**：`makeCards`（5.5，带图）生成卡片，存成 `deck:<id>`，交给新的 `card-render` Worker 截图：
      - `card-render` 的入口是 `Render`：`cards(id)` 输出 1200×2598 JPEG（iPhone 19.5:9，顶部和底部留出安全区），`figures(aid, ids)` 截论文的图。
      - relay 通过 service binding `RENDER` 调用它。浏览器绑定在 wrangler 里叫 "Browser Run"；`@cloudflare/puppeteer` 必须用 1.4.0，1.0.4 会连接超时。
      - 渲染时页面带 `?render=1`，加载一页纸 `/fonts/puhuiti/` 的完整普惠体；普通访问只用每套卡的子集，没有就用系统字体。
    - **发送**：
      - IM：先发一句「正在生成图解，请稍等…」，然后一条消息带全部图片，文字是第一张卡的要点加张数。
      - 网页：每张图作为一个 `[[img:/api/d/<id>/c<n>.jpg]]` 段落，页面渲染成图片气泡。
    - **强调色**：KV `accent:<handle>`，取自主页链接色；没有就用蓝色。
    - **实测**（@yinglunzhu RefGRPO 问题）：文字约 22 秒，之后图片约 35 秒（判断、截图、生成、渲染），2 张，用上了论文的 Figure 1。
    - **其他**：
      - 测试口令「测试卡片」：发图片组、图加链接、只发链接三种格式，结果记在 `/debug/testlog`。之前 WhatsApp 两条带图的发送失败，是我把附件参数传错了（变成 "find" 字符串），已修。
      - `card-render` 源码放在本目录 `card-render/`。

65. **找人卡片、介绍人卡片；文字生成全部切到 Sonnet 5.5**：
    - **模型**：`textModel(env)`（路由、匹配、摘要、风格卡、读图等）和 `personModel(env)`（每个人 bot 的回答）都默认 `anthropic/claude-sonnet-5.5`；设 `TEXT_MODEL` / `PERSON_MODEL` 变量可以切回。
      - 对比：6 人 × 3 题 × 两个模型，共 36 个回答。4.6 有 4–5 处把资料里没有的动机或爱好说成本人的；5.5 句句有出处、中文更自然、平均 10.0 秒（4.6 是 11.2 秒）。
      - 5.5 爱以"我没写过"开头，已加规则：先讲资料里有的，没写过的放到最后一句，配上 bot 那句话。
      - `POST /admin/ask/<h> {question, model}` 用于同题对比。
    - **找人卡片**（`cards:on` 时）：
      - `find(..., quiet)` 只流式发出开场那句，每个人的材料收集起来；开卡片时也不再做逐人深答。
      - `peopleCards`：每人一张，并行生成（`PERSON_CARD`：小红书或 Instagram 那种温和的人物帖口吻，不是名片或简历）。页面加上照片、名字、单位、很淡的序号和底栏，一次渲染，一条消息发出全部卡片，最后一条文字提示"回数字或名字"。卡片失败就退回文字名单。
      - 8 人实测：生成 12 秒、渲染 9–10 秒；加上找人，总共约 46–51 秒。
    - **介绍人卡片**：问"介绍一下 / 是谁"时，`INTRO_CARDS` 生成 2–3 张，每张一个角度（主线、代表工作配原图、在找什么），第一张带照片。
    - **代词**：所有卡片都不按名字或照片判断性别，只用本人写明的代词（来自 `persona:v2`），否则用名字或 TA。
    - **溢出**：有照片的卡正文约 170 字，照片高 220px；`card-render` 返回每张卡是否溢出，8 张实测都没有。
    - **WhatsApp**：LoopMessage 的 WhatsApp 通道收下图片、回执也报"已送达"，但图片从未出现（测了单图、指定渠道、小图）。WhatsApp 联系人暂时改发卡片网页链接；已在客服线程里问 LoopMessage（邮件 10-11）。`send()` 会记住每个联系人的渠道（`channel`）。
    - **待做**：
      - 每人一张底卡预先生成（`pcard:<h>`），提问时只填"为什么是他"那一句。
      - 渲染复用常驻浏览器，目标总等待约 25–30 秒。

66. **底卡预生成、并行渲染；回答不再说"我是 bot"**：
    - **底卡**：`makeBaseCard` → KV `pcard:<h>`，110 人都已生成，约 2 分钟。
      - 材料：资料摘要、本人写的"在找什么"、本人写明的代词、有没有照片。
      - 内容和具体问题无关，顶部留 `[[WHY]]` 空位；找人时把匹配器那句"为什么对得上"填进去，不再调模型（8 人只要 0.34 秒）。
      - 英文对话仍然现场生成。
      - `POST /admin/pcard/<h>` 可以单独重做一个人。
    - **格式**（用户 10-11 反馈"太密、段太长"）：每张卡 3–4 个短要点，每条一行到一行半，是完整的一句话；数字带着条件。有照片约 110 字，没有约 150 字。底卡、找人卡、介绍卡都用这个格式。
    - **渲染**：
      - `card-render` 复用空闲的浏览器会话（`puppeteer.sessions` / `connect`，保活 10 分钟），结束时只断开不关闭。
      - 每张卡单独一个页面（`/d/<id>?render=1&card=i`），视口就是一张卡，8 路并行。
      - 分段耗时：打开约 0.8 秒，字体和图片约 0.5 秒，3 倍截图 1.4–2.4 秒，存储约 0.5 秒。
    - **实测**："我想找做 agent 安全、prompt injection 方向的人"，从发问到 8 张卡全部发出 22 秒（找人约 12.6 秒，卡片约 9.3 秒）。
    - **人的回答**：用户要求"不要老说我是 bot，没有必要"。
      - 默认不加任何声明；只在对方要本人做决定或承诺时（约见、答应合作、钱、私事），用一句话说要本人确认。
      - 事实仍然必须有出处；推测可以说，但要说得像推测（"我猜""看我做的方向，我大概会"），也可以有自然的感受。
      - 示例按提问语言给出（之前中英混写，导致英文问题被用中文回答）。

67. **人物卡第二版：人物特点档 + 按问题现写，照片铺顶，每人一个颜色，个人一句**：
    - **人物特点档**（KV `pchar:<h>`，110 人）：
      - `makeCharacter` 从 `cardMaterial()` 写成：本人最近的帖子和回复（倒序最多 30 条）、主页或 LinkedIn 的自我介绍、摘要、风格卡。
      - 分四段：WORK、BEYOND RESEARCH、AT NEURIPS、VOICE。不直接显示，只给写卡的模型当材料。
    - **个人一句**（`makePersonal` → `pchar.personal {zh, en, evidence}`）：
      - 只写爱好、口味、地方、习惯、个人偏好；背景经历也算（用户确认）。
      - 用禁用词表挡掉明显在讲工作的句子：研究、论文、实验室、博士、教授、benchmark、NeurIPS、paper、research、career。AI、数据集这类词曾误伤"对抗失控 AI 的密室"，已经不再算违规。
      - 最多试 3 次，生成失败时保留原来那句。
      - 105 人有这一句，5 人资料里确实没有，卡片上就不写这一条。
    - **按问题现写**：
      - `POINTS_SYS` 根据召回的本人原文、人物特点档和匹配器的理由，写一句标题和 3 条要点，`pointsCard` 模板负责排版；个人一句放在最后，用空心圆点。
      - 卡片上不出现主语，`noSubject` 会去掉漏写的他 / 她 / TA / 我。
      - 每张最多 1000 tokens，之前 450 时 JSON 被截断。
      - 8 个请求错开 150 毫秒，每张最多试 2 次、每次 8 秒，整套卡总时限 14 秒，到时没写好的换成简单卡。
      - 边找边写：`find(..., onMatch)` 每挑定一个人就开始写他的卡（`cardFor`）。
      - 所有发给模型的文字先经过 `wellFormed`，去掉被截断 emoji 留下的半个字符。
    - **版式**：
      - 有照片的卡，照片铺满顶部 300px（之前因为内容居中的样式，顶上留了一条缝）。
      - 没有大照片的人，名字左边放本人的小头像；卡片上不显示序号。
      - 底色：KV `accent:<h>`，110 人都有（69 人主页色、11 人头像色、30 人马卡龙色），按 10% 铺成很淡的底。
    - **发送顺序**（iMessage）：
      - 依次是：开场、名单（序号、名字、单位、@ID，最后一行"下面是他们各自的介绍（左右滑）"）、只有图片的一条、"想问谁就回数字"。
      - 每条等 LoopMessage 的 `message_delivered` 回执（`ack` / `waitAck`）后再发下一条：纯文字最多等 6 秒，带图最多等 15 秒。
    - **WhatsApp**：照常发完整文字，再附一条图文版链接；每个联系人第一次收到时提示一次"在 iMessage 里问，图片会直接发在对话里"（`waNote`）。
    - **实测**：开场约 11 秒，名单约 15 秒，卡片约 30 秒。
    - **调试入口**：`/admin/points/<h>`、`/admin/personal/<h>`。

68. **性别和背景：只用本人写的依据，但列人不再过严；兜底卡改用预先写好的要点**：
    - **用户反馈**："性别不能错，但现在比重太大了"。之前只认明写的代词，"找中国女生"只能找到 1 位。
    - **`PersonAgent.identity()`**：
      - 模型从本人的自我介绍（主页、简介、LinkedIn、CV）里读两件事，都要附原文引用：性别（只认指向本人的称呼，例如"X is… Her research"、代词栏、Ms./Mr.、她/他）和华人背景（中文名、在中国长大、在中国大陆 / 香港 / 台湾读书）。
      - 引用必须真的出现在材料里，而且要含表示性别的词；建池程序留下的说明文字（"Linked from his homepage"）不算。
      - 从不按名字或照片判断。
      - 110 人：48 人有华人背景依据；性别能确认 18 人（1 女 17 男），其余是第一人称主页，本来就没写。
      - 汇总存 KV `dir:identity`，匹配器的名单里每人带一行"identity, from their own writing"。
    - **匹配规则**：涉及性别或背景的请求，先列依据吻合的人；再列满足其余条件、但性别没写的人，标为部分匹配，理由里写明"资料里没写性别"，交给用户看照片判断。bot 自己从不断言性别。
      - 实测"想找找中国女生"：开场"没有人在资料里同时写明是女生又有中国背景；下面是有中国背景、但资料里没写性别的人"，列出 7–8 位。
    - **WhatsApp**：链接那条改叫"更多图文（可以左右滑）"。
    - **兜底卡**：`makeGeneric` 为每人预先写 3 条和具体问题无关的要点（`pchar.generic_zh`，110 人都有）。现写的卡在 14 秒总时限内没出来时，用"匹配器的理由 + 这些要点 + 个人一句"拼一张，版式和正常卡一样。
      - 单次调用上限 12 秒（上游变慢时每张要 7.5–10 秒，之前 8 秒的上限会超时）。
      - 实测 8 张全部按问题现写成功，写卡加渲染 19 秒。

69. **iMessage 串图、测试口令下线、"算沾边"、WhatsApp 措辞、照片标识、网页版链接**：
    - **iMessage 串图（严重）**：每组卡片的图都叫 c0.jpg、c1.jpg…，LoopMessage / iMessage 按文件名复用发过的附件。于是新卡组的第 1 张总显示成最早发过的 c0.jpg（Seonglae Cho 的 AgentRoom 测试卡），后几张显示成以前某组人物卡的 c1、c2。
      - 线上的图本身是对的：直接打开 `/d/<id>/c0.jpg` 就是新图。
      - 改为每张图用独立文件名 `/d/<id>/<id>-c<n>.jpg` 发出（`uniqueName`），路由两种名字都认。
    - **测试口令下线**：「测试卡片」「测试单图」两段删除，它们反复发那张 AgentRoom 测试卡。`/debug/testlog` 保留，只读。
    - **"算沾边"**：列表里部分匹配的人，程序会自动在理由后补"，算沾边。"。68 项把所有没写性别的人都标成部分匹配后，每行都带这句。
      - 去掉自动后缀，改由匹配器在理由里写清楚沾边在哪（"相邻方向：…"）。
    - **WhatsApp 链接那条**：每次都写"更多图文：<链接>"，下一行"使用 iMessage 可直接收到图片，左右滑动查看。"（找人卡和回答卡两处）。一次性的 `waNote` 不再调用。
    - **照片标识（只给匹配器用，不对外说）**：
      - 用户反馈：问"华人女生 / 小姐妹"，列出来的大多是照片明显是男生的人。
      - `makeLook`：Sonnet 5.5 看本人主页或 GitHub 上的照片（没有就用头像），判断是不是一个人的真实照片、看起来是女性还是男性，看不清记 unclear。存 KV `look:<h>`；`POST /admin/looks` 汇总成 `dir:look`，只回计数。
      - 102 人有照片或头像，79 人判断明确；本人写过性别的 13 人，照片判断全部一致。
      - 只在请求涉及性别时（`GENDER_Q`）放进匹配器名单，而且只给本人没写性别的人；本人写的永远优先。
      - 规则：只列依据或照片相符的人，两样都没有的不列。理由和开场白里不提性别，也不说怎么选的（不写"资料里没写性别"，不写"她"）；也不用来决定他/她。
      - 实测「想找找中国女生」列出 2 位：池子里按本人写的或照片判断为女性的一共 9 人，其中有华人背景依据的就这 2 位。「想认识一些可以在亚特兰大玩的小姐妹」列出 3 位，理由都不提性别。
    - **卡片措辞**：写要点时把卡底已有的个人一句告诉模型，要点里不再重复（之前有张卡把跑步、游泳写了两遍）；不提性别、长相和怎么选的。
    - **网页版链接**（图片里没有）：每张人物卡底部加一排本人链接，最多 3 个，依次是这张卡要点来源的项目 / 博文 / 论文、主页、博客（`personLinks`）。
      - 回答卡组的最后一张放回答里提到的链接、论文和主页。
      - 跳过 X 回复、LinkedIn 动态、CV 等。主页实际是 LinkedIn 或 X 的，按域名标。

70. **个人图库（含 GIF）、按回答挑图、WhatsApp 说明、回答中断兜底**：
    - **个人图库**：
      - 本机抓取脚本 `relink-onepager/.eval/figlib/crawl.mjs`（无头 Chrome，强制浅色模式）。抓每个人自己的页面：主页及子页、博客 / Substack / Medium、arXiv HTML、GitHub 仓库 README、项目页。
      - 截每个 figure 类元素的最终画面。会动的（滚动时才画出来的 SVG / CSS、页面里的 GIF、视频）录成 GIF。截图前隐藏弹窗；太小的元素不滚动过去，免得提前触发旁边图的动画。
      - 每张交给 relay `POST /admin/figlib/<h>`。Sonnet 5.5 看缩小图分类：work / illustration / event / photo / junk，只丢 junk（logo、图标、徽章、弹窗、别人的内容、看不清的）。
      - 同时写检索索引：标题、所属项目、画了什么、结论（带数字和条件）、专有名词。图存 KV `figimg:<h>:<id>` / `figgif:<h>:<id>`，索引和向量（Qwen embedding）存 PersonAgent 的 SQL 表 `figs`。
      - 结果：110 人共 3,255 张（论文 2,223、主页 628、仓库 286、博客 107、项目 11；作品图 3,100 多）。72 张 GIF，每人中位数 24 张，4 人没有。
      - 有 29 人的 NeurIPS 论文只有 neurips.cc 链接，按标题在 arXiv 找到 2 篇（Hanan Gani、Naoto Iwase），已补。另外 27 篇在 OpenReview：网页和 API 都要求人机验证，不绕过，等用户在 Tabbit 里手动通过后再下 PDF（`figlib/openreview.mjs`）。
    - **按回答挑图（`pickFigures`）**：
      - 召回：拿回答（占 0.65）和问题（0.35）对图的向量做语义匹配；再看图的专有名词在回答里出现了几个，越罕见的词权重越高。两路按名次融合（RRF）。回答里链接到的页面上的图额外加分。默认只用作品图，问到活动 / 照片 / 插图时才放开其他类型。取前 6 张。
      - 核对：模型只在图展示的正是回答里某一句话说的东西时才选，最多 2 张，两张要展示不同的东西，必须原文引用那一句；引用在回答里找不到就不要。每张图只放在那一句所在的卡片上。
      - 评测（13 题）：该配图的 9 题都配对了图；"平时喜欢做什么""找什么样的合作者""什么时候到亚特兰大"不配图。
      - 论文页已在图库里就不再现场读 arXiv。
    - **GIF**：网页版直接播 GIF。iMessage 先发卡片，再单独发一条 GIF（`/d/<id>/<id>-g<n>.gif`）。
    - **WhatsApp 说明**：
      - 每个号码前 3 条图片链接回复加一行"服务商正在修复 WhatsApp 传图，因此收到的是链接，可以换用 iMessage 直接看图文卡片。"，第 4 条起只发链接。卡片链接和照片链接都算。
      - 链接那行改叫"更多图文详情"。
    - **回答中断兜底**：
      - 起因：bio-proxy 在上游中途断开时照常结束流，回答停在"所以我一度以为毕业"。
      - 流式：断开、卡住，或结束原因不是 stop（bio-proxy 打上 `live-2026-10-12` 补丁后才有），或（没有结束原因时）最后一句不完整，都从断开处续写（`resumeText`，最多 2 次），补完那一段再发。
      - 一轮处理：每条消息处理时记 `inflight`（已发出的内容）并设 180 秒看门狗闹钟。
        - 出错或对象中途重启时补救：什么都没发出去就重跑一次；某人的回答发了一半，就让那个人的 bot 接着把剩下的说完，不重复；找人结果发了一半，就说一声请再问一次。
        - 再失败只发一句"抱歉，这条我这边没处理完。你再发一次，我重新来。"
      - LoopMessage 发送：5xx、429 或网络错误再试两次（间隔 1.5 秒、3 秒）。
      - 网页聊天：一条都还没发出时失败，自动重跑一次。
      - 调试入口：`/admin/resume`、`/debug/recover`（只限 web 联系人）、`/admin/figpick/<h>`、`/admin/figindex/<h>`。

71. **回答时现查本人的页面和仓库；全文搜索；bio-proxy 结束标记上线**：
    - **起因**：问 Jiachen"有哪些别人的论文"，bot 说手上没有清单。她资料里关于 ara-paperbench 只有 GitHub 个人页上的一行描述，建池时只收了她的 4 个仓库，32 篇的清单根本不在资料里。
    - **现查（`PersonAgent.lookup`）**：
      - 第一遍回答时，资料里缺具体内容（清单、名字、数字、细节）但指明了出处的，模型只输出一行 `[[LOOKUP: <URL>]]` 或 `[[LOOKUP: search: <词>]]`，这一行不会发给用户。
      - 系统去查，结果作为 `[S0]` 加进 CONTEXT，再答一遍。
      - 只查本人自己的地方：GitHub 只限他们自己的账号（读 README、顶层目录，常见集合目录再深一层）；其他页面只限他们资料来源里出现过的域名，外加 arXiv。规则里写明本人的 GitHub 账号，所以只提了仓库名、没给链接的也能查。
      - 实测：问"ara-paperbench 里有哪些别人的论文"，bot 去查 github.com/AmberLJC/ara-paperbench，列出 PaperBench 23 篇、RE-Bench 5 个任务等。普通问题不触发现查，耗时不变；触发现查的约 18–21 秒。
      - 规则加强：对方点名问本人的某个东西（仓库、项目、文章、论文、演讲），资料里没有时必须先查；没查过不许说"没有"或"你记错了"，查不到就说"没找到"。
      - 110 个 bot 共用 `PersonAgent.ask`，全部生效，agent 之间互问和找人时的各自说明也一样。用 Shashwat Goel 验证：问 menuapp，查到是 BetterMenu；问不存在的仓库，回答"没找到"；普通问题不查。
      - 现查之前先发一条，说清去哪查、大概多久（`lookNote`，套模板，不调模型），例如"我去翻一下 GitHub 上的 tinker-cookbook-delta-belief，大概十几秒。"或"我在自己的资料里搜一下「…」，几秒钟。"。只在对话里发（IM、网页），agent 之间互问不发。
      - i.and.bot（用户自己的 bio bot，bio-proxy /ask）是另一套，按用户意思暂时不动。

72. **Channeling：问到某人时转给他自己的 bot（规范 §7.5、§8.4.1）**：
    - 目的：自己部署 bot 的人不用改自己的项目，就能接进网络。问到他时，由他自己的 bot 来答，Relink 托管的版本只做兜底。这也是以后兼容各种自部署 bot 的关键。
    - 登记：KV `endpoint:<handle>` = `{url, protocol, system?, model?, max_tokens?, timeout_ms?}`，由 `PUT/GET/DELETE /admin/endpoint/<h>` 管理。地址只有 relay 知道。
    - 协议：
      - `andbot/0`：原生，POST `<url>/ask`，带信封。
      - `a2a`：JSON-RPC `message/send`。
      - `openai-chat`：chat completions。
      - `sse-text`：发消息列表，收 `data: {"text"}` 流，直到 `{"done"}`；i.and.bot 现成的接口就是这种。
    - `askPerson` / `channelAsk`：
      - 先调本人的 bot；20 秒内一个字都没收到，或者调用失败，就由托管的 bot 用快照回答。
      - 流式回答中途断了，已经发出的部分保留，不换成另一个口吻重答。
      - 每条回答都记 `answered_by`：`endpoint`、`snapshot` 或 `hosted`。
      - 对话里问某人、找人时各人的说明、agent 之间互问（`/a/<h>/ask`、A2A）都走这条路径。要照片时、以及中断后补完回答时，仍由托管 bot 回答。
    - 给对方 bot 看的发问者标识是 `pairwise`：按"发问者 + 收件人"算 HMAC，对方反推不出号码。
    - 格式整形 `chatShape`：网页风格的 markdown 转成聊天气泡，去掉分隔线，单独一行的小标题并到下一段。只改格式，不改字。
    - 第一个端点：`yipeng` → `https://api.and.bot/ask`（`sse-text`）。用户原来的项目一行没改。实测通过网络问"你最近在做什么"，`answered_by: endpoint`，约 16–26 秒。回答保持 i.and.bot 原来的第三人称口吻。用户定了原则：口吻由接入的 bot 自己决定，relay 不加任何关于口吻、长度、人设的指令。`endpoint.system` 只能由 bot 的主人自己设，yipeng 没设。
    - 规范：`relink/spec/andbot-v0.md` 新增 §8.4.1"Endpoint protocols (channeling)"。§7.5、§4.1、§14 相应更新。不能验证 relay 签名的现有 bot，只有本来就公开的才能接入，记为 `L1-compat`。

73. **被问的 bot 能看到前文，也能读别人的资料来对比点评**：
    - 起因：
      - 问"jiacheng & jiachen 你们的研究简直一样，有啥差异啊"，两个 bot 都说"我没法替另一位说话"。多人提问的模板里写着"只说你自己"。
      - 接着问"yipeng 你也关注上下文复利，看一下他们两的研究，你怎么看相互差异？"，被路由当成了找人，没认出"他们两"指谁。
      - 每个 bot 只看得到它自己和用户之间的那几轮。
    - 路由：
      - 点名某人、问的又是别人的事，交给被点名的人，并输出 `about`：问题涉及的其他人，从对话里解析出来。
      - 每次判断顺带标出 `topic` 和 `new_topic`，作为对话分段标记，不额外调用模型。
    - `crossContext`：被问的 bot 会拿到：
      - 当前这一段对话，最多 10 轮；更早的段只留话题名，不全量塞进去，免得占满上下文窗口。
      - 问题涉及的那几个人的简介，以及他们本人资料里和这个问题最接近的 5 段。
      - 托管 bot 在 CONTEXT 后面多出 THE CONVERSATION SO FAR 和 OTHER PEOPLE 两块，外加一条规则：别人的事只按别人的资料、以别人的名义说；和自己的关系按自己的资料说；看法是自己的看法。不得因为问的是别人就拒答，提到别人一律用名字，不用他、她、TA。
      - 接入的 bot 收到的是同样的内容，作为带标签的参考资料，放在提问原话前面，不附加任何指令。
    - 多人一起问（`askEach` / `fanout`）：每个 bot 都能看到其他几位的资料。模板改成"用你自己的口吻回答，问到差异时说清各自做什么、差在哪"；接入的 bot 收到的是用户原话，不是这个模板。
    - `chatShape` 增加：markdown 表格转成每行一条，用"·"分隔。
    - 实测（按截图重放）：
      - 第一问，两个 bot 都结合对方的资料讲清差异：Jiacheng 偏统计推断是否站得住，Jiachen 偏让研究产出 agent-native、能复利的基础设施。提到对方用名字。
      - 第二问，yipeng（接入的 i.and.bot）拿到对话和两人的资料，用自己的"上下文复利"框架来点评："可靠性护城河" vs "基础设施替换"。
    - 规范 §8.4.1 增加"Conversation context"一条。

74. **接入 bot 的回答也配图，用它自己的颜色；记录每轮是谁答的**：
    - 用户发现 yipeng 那轮后面跟了"我画出来给你看…"和一组卡片。核实下来：文字是 i.and.bot 生成的（只有接入 bot 的回答才会把表格转成逐行），卡片是网络的画图工具做的。
    - 用户的意见：画图可以，相当于接入的 bot 在用网络里的工具；默认开着，bot 多可以都试试；但颜色要和它自己的页面一致。
    - 实现：
      - 接入 bot 的回答默认配图，主人可以用 `endpoint.cards: false` 关掉。
      - 登记时可以带上 `site`（bot 自己的页面）。relay 从页面里读 `theme-color`，读不到就读 `--accent` / `--primary` 这类 CSS 变量，写进 `accent:<h>`；主人也可以直接指定 `accent`。
      - yipeng 登记时 `site` 填的是 `https://i.and.bot`，读到 `#2d5a3d`（页面浅色模式的主色）。实测卡片是淡绿底、深绿强调色，内容全部来自它的回答。
    - 每次调用接入 bot 都留一条记录 `channel:recent`（最近 50 条：bot、协议、谁答的、耗时、是否中断、出错原因、来自哪个渠道），`GET /debug/channel` 查看。
    - 规范 §8.4.1 增加"Network tools"一条。
    - **iMessage / WhatsApp 里保留要点格式**（`imMarkup`）：LoopMessage 支持在正文里写简单标记，iMessage 有 `*粗体*`、`_斜体_`、`__下划线__`，WhatsApp 有 `*粗体*`、`_斜体_`、`~删除线~`。接入 bot 的 markdown 回答按这个转换，只改格式：
      - 标题和 `**粗体**` 变成 `*粗体*`，单个星号的斜体变成 `_斜体_`，引用前面加 ▎。
      - 代码片段原样保留，snake_case 里的下划线不会被当成斜体。
      - 托管 bot 的回答不变，它们不写 markdown。

75. **接入 bot 的口吻被我们打包的上下文带偏了：改成结构化标注，历史只带它自己答过的**：
    - 现象：yipeng（i.and.bot）在对比 Jiacheng 和 Jiachen 时，突然用"我说的上下文复利""我做 Relink"的第一人称。它平时是"Peng 目前……"这种第三人称的问答 bot 口吻。
    - 查实（`GET /debug/history?owner=<h>&h=<bot>`，不输出号码），没有混入别的 bot 的提示词（接入 bot 不收任何 system），原因有两个：
      1. 附给它的对话记录里有其他人 bot 的第一人称发言，只用"XX's bot:"区分；提问又用"你"称呼它。
      2. 历史里有一条接入之前托管版的回答（"你是 Yi Peng 本人——这个 agent 的 owner"），被当成它自己的回答发了过去。
    - 改法：
      - 上下文改成带标签的块：`<network_context source="central network" note="…">`，里面是 `<conversation>`（每轮按 speaker 标成 `asker`、`agent`（带 handle 和名字）、`you`）和 `<people>`（每人的简介和 passage），最后是 `<question from="asker">`。`note` 只说明这块数据是什么，不下指令。按用户要求，叫"中心网络"，不叫 Relink 网络。
      - `history` 表加 `src` 列，记录每轮是谁答的。发给接入 bot 的历史只带 `src=endpoint` 的轮次。多人提问时，接入 bot 那一轮存用户原话，不存我们的模板。
    - 实测重放：yipeng 回到自己的口吻，开头是"这是个好问题，让我用'上下文复利'这个框架来拆解一下"，然后用第三人称分析两人："Jiacheng 的上下文是推断链……纵向加深""Jiachen 的上下文是基础设施层……横向扩展"。
    - 规范 §8.4.1："Conversation context"一条改成带标签的格式，新增"Own history only"一条。
    - 不再提 Relink（用户要求）。模型看得到的、对外发出的地方都改了：
      - 托管 bot 人设里的 "in Relink" 改成 "in this network"；路由提示词里的 "in Relink" 删掉。
      - 对话记录里的 "Relink people-search" 改成 "people search"。
      - 发给接入 bot 的意图 id `relink-chat` 改成 `network-chat`；user-agent 改成 `and.bot relay` / `and.bot-lookup`。
      - A2A 名片的机构名改成 "and.bot (internal test)"，扩展字段 `x-relink` 改成 `x-andbot`；测试台页面标题也改了。
      - 只在内部用的保留子域名列表和 HMAC 兜底字符串不改；各人资料里本来写着的 Relink（比如 yipeng 的项目）不动。

76. **路由去掉关键词规则，改用模型判断**：
    - 起因：问"你是谁"被一条兜底规则当成了找人（`router-guard`：回复里只要出现"谁 / 有没有 / who…"就强制改成找人）。这条是以前路由模型较弱时加的。用户的意见：用 Sonnet 5.5 不需要这么蠢的兜底规则。
    - 删掉 `router-guard`。路由每次判断时顺带输出几个判断字段，不额外调用模型：
      - `agent`：`photo`（想看这个人的样子）、`intro`（要介绍这个人）
      - `agents`：`compare`（要比较、排名或汇总，否则各自回答）
      - `find`：`gender`（按性别筛人）
    - 这些字段取代原来的 `PHOTO_RE`、多人提问时的比较关键词表（漏了"差异"）、配图时的介绍关键词表和 `GENDER_Q`。只有模型漏了某个字段时，才退回原来的关键词规则。
    - 保留纯机械的规则：开头只有"你好""hi"时的问候快速通道、选列表里第几个人的数字解析、语言判断。
    - 网络自己的回复用 and.bot 的身份。实测"你是谁？"答"我是 and.bot，NeurIPS 2026 研究者们的 bot 都在这个网络里……"。
    - 9 个路由用例全对：三个找人问题、"jiachen 是谁"（intro）、"haizhang 长什么样"（photo）、"想找找中国女生"（gender）、"你们有啥差异 / 谁的工作更扎实"（compare）。

77. **接入 bot 用它自己的人设提示词；按用户要求删回对话；网络汇总不用代词**：
    - 用户觉得 yipeng 的回答"不像 i.and.bot"，怀疑发出前被网络的模型重写了。
      - 核实：没有重写。那一轮历史的 `src=endpoint`，原文还带着它自己的 `**粗体**`。
      - 真正的原因：i.and.bot 网页在浏览器里会带上自己的系统提示词（`SYSTEM_PROMPT`：衣鹏及Bot、第三人称、加粗关键词、短横线列表、话题范围等），我们直接调 `api.and.bot/ask` 时没带，接口就退回了默认的"简介站问答 bot"设定。
    - `endpoint.system_from: {url, var}`：relay 从 bot 自己的页面读出 `const <var> = \`…\`` 这段提示词，每次调用时原样带上，每天重读一次，读失败就沿用上一份。这是 bot 自己的提示词，不是网络加的指令，符合"口吻由它自己决定"的原则。
      - yipeng 设为 `{url: "https://i.and.bot", var: "SYSTEM_PROMPT"}`，读到 6389 字。
      - 实测：开头是"这里是衣鹏及Bot……以下是他近期的主要动向"；点评时说"用衣鹏的'上下文复利'框架来看……是同一个系统的两个不同层"，和网页一致。
    - 删回对话（用户要求，想从那三张 Paper2Agent 卡片接着重新问）：
      - `ContactThread.threadState()` / `trimThread(keepLog, keepHistoryId)`，对应 `GET /debug/thread?owner=<h>` 和 `POST /debug/thread/trim?owner=<h>`。号码由 `owner:` 绑定解析，同一个号码有多种写法时，取最近有活动的那条对话，不输出号码。
      - 删掉了 8 条对话记录和 8 条 bot 历史，回到 Jiacheng 的 Paper2Agent 卡片那一轮，当前对象是 jiachengmiao。手机上的消息由用户自己删。
      - 模拟重发："Jiachen & jiacheng 你们……怎么看和对方研究的差异"会交给两个人（`compare: true`），不再交给 yipeng。
    - 网络汇总（compare）的提示词里也写明：提到人用名字或 @handle，不用他、她、TA。

78. **一起问的人要一起答；先查清楚再答；代词只用有依据的；称呼 Peng**：
    - 现象：用户重发"jiachen & jiacheng ~~你们名字像……和对方研究的区别是什么？"，只交给了 Jiacheng，而且没附上 Jiachen 的资料，回答是"我这边没有他们的材料"。用户：是不是缺规则？应该先在内部循环查清楚再答，不是上来就乱答。
    - 改法：
      - 路由规则：点名两人或以上，或者用"你们"一起称呼，就交给每一个被点名的人（`agents`），哪怕正在和其中一人聊。重放后变成 `agents` + `compare`。
      - `namedIn`：消息里明确提到的网络成员（@handle、handle、全名、在池子里唯一的名、中文名）会作为 `about` 一并带上，被问的 bot 总能拿到他们的资料。这只是认名字，不改路由。
      - 新的现查目标 `[[LOOKUP: person: <名字>]]`：问题涉及某个成员、手头又没有他的资料时，bot 自己去读他的公开简介和最相关的段落。
      - 现查改成循环：最多 3 轮，每轮都能再要一次现查，结果依次以 `[S0]`、`[S01]`… 加进上下文；只有第一次在聊天里发"我去看一下……"，查清楚才回答。实测问 Jiacheng"你和 Jiachen Liu 的区别"，它先查了 `person: Jiachen Liu`，再对比作答。
    - 代词：
      - 用户的意见：不一定只能用名字，Jiachen 显然是女生。核实：Jiachen 自己的材料里没写过代词，依据只有照片判断。
      - 定为：代词只用本人写过的（`dir:identity`）或运营方确认的（KV `pronoun:<h>`，`PUT /admin/pronoun/<h>`）。照片判断仍只在内部用，不设代词。Jiachen 已由运营方确认为"她 / she"。
      - OTHER PEOPLE、接入 bot 的 `<person pronoun="…">`、person 现查的结果里都带上这一项；没有依据的就用名字。
    - yipeng 称呼改为 Peng：
      - 主人在登记信息里加 `endpoint.system_extra`，放在 i.and.bot 自己的提示词后面："在网络里一律称 Peng，中文也是；自称 Peng & Bot"。
      - 实测开头是"这里是 Peng & Bot。以下是 Peng 近期……"，全文没有"衣鹏"。relay 没有改它的字。

79. **别人的资料改成"给 ID，自己查"**：
    - 用户的意见：与其把一包资料（简介加 5 段）塞给被问的 bot，不如只给对方的 ID，由这个 bot 调工具去查对方的研究库；资料包里有什么不清楚，也不一定够。中心网络代查也可以。
    - 托管 bot：
      - OTHER PEOPLE 只列出"涉及谁"：handle、名字、单位、有依据的代词、一句话简介，不再预先挑段落。
      - 规则：讲别人的具体工作前，先用 `[[LOOKUP: person: @handle | 想了解什么]]` 去查，每人一次，最多 3 轮。
      - 现查用的是对方 PersonAgent 的 `retrieve`：和本人 bot 用的同一套（改写问题、语义加关键词召回、重排），查询词由被问的 bot 自己决定，返回 8 段，带来源和链接。
      - 实测：Jiacheng 的 bot 查了 `person: Jiachen Liu | research focus, main projects and papers`，再对比作答，用了已确认的"她"。
    - 接入 bot（调不了我们的工具）：中心网络用同一套 `retrieve` 替它查（每人 6 段），放进 `<people>`。
    - 引用标记清理改为同时认全角和半角括号，模型写出的 `[S0】` 不会再漏给用户。
    - 实测：
      - 两人一起问时，网络汇总里写了"两人对对方的描述基本一致"，说明双方都查到了对方的资料。
      - 问 yipeng 时，i.and.bot 按它自己提示词里的范围规则婉拒点评第三方（"我聊的是 Peng 自己的作品和观点"）。这是它自己的判断，要不要放开由主人通过 `system_extra` 决定。

80. **i.and.bot 提示词放开"评价别人"；多人提问各自原话作答，网络不改写**：
    - i.and.bot（Pages 项目 `yi-peng-bio`，直接上传，生产分支 main，单个 index.html，没有 Functions）：
      - 用户同意修改原提示词。SCOPE 新增：别人请 Peng 评价其他人的研究时属于话题范围，结合 Peng 自己的上下文和框架作答，分清哪些出自对方资料、哪些是 Peng 的看法。"第三方技术分析不答"改为"不是在问 Peng 怎么看的第三方技术分析不答"。
      - 上传前把 Cloudflare 改写过的邮箱还原，并去掉它注入的解码脚本，上线后 Cloudflare 会再次自动处理。
      - 用户确认后部署。记录在 `Intercontext/bio/i-and-bot-live-2026-10-12/`（`index.before.html`、`site/index.html`、`deploy.sh`）。
      - 网络重新登记后读到新提示词（6856 字）。实测 yipeng 用"上下文复利"三层飞轮点评两人：Jiachen 卡在 Output 层，Jiacheng 卡在 Input 层的可信度。
    - 多人提问：
      - 用户的意见：一看就不是各自人设独立回答的，又成了网络在回答。原因是原来的 `compare` 路径（`fanout`）会让网络模型把各 bot 的回答汇总改写成一条。
      - 现在一律走 `askEach`：每个 bot 拿自己的提示词和资料独立回答，原话发出，各自先查对方资料。`fanout` 删除。
      - 路由的 `compare` 改为只在用户问网络本身、要它跨人下判断时为真（谁更强、排个序、谈论"他们"）。对着"你们"说话时为假。为真时，在各 bot 回答之后，网络补 1–3 句收尾判断，不替换它们的话。
      - 实测："你们……分别看看"由两个 bot 各自第一人称作答，网络不插话；"他们俩谁更扎实"由两个 bot 各自表态，网络最后补一句。
    - 查人提示语显示名字（"我去看一下 Jiacheng Miao 的公开资料"）。没有可依据代词的人，资料里明确标注"none given, so refer to them by name"；实测"他"0 次，已确认的 Jiachen 用"她"。

81. **发往 iMessage / WhatsApp 的格式处理**（用户反馈：链接 `https://relink.and.bot/还是` 打不开，"可能要看看输出格式处理"）。拿 yipeng 的一段真实回答在本地按线上顺序走了一遍（`chatShape` → 拆段 → `imMarkup` → `plain` → `urlSpace`），查出并修了：
    - **网址后紧跟汉字**（`[…](https://relink.and.bot/)还是…` 转成纯文本后，iMessage 把"还是"也算进了链接）。`urlSpace`：所有 LoopMessage 文本里，网址和紧跟的汉字或全角标点之间补一个空格。
    - **二级列表的缩进被压没了**：`terms()` 里"多个空格合成一个"的规则吃掉了行首缩进。改为只合并行内的连续空格；`plain()` 先转列表符号（•、◦），再做其他处理。
    - **接入 bot 的用词被改了**：`terms()` 的术语统一（如 智能体 → agent）也作用到了接入 bot 的回答上。现在接入 bot 的段落带 `raw` 标记，`plain(t, {words: false})` 只转格式，不改字。托管 bot 照旧统一术语。
    - **加粗的单行小标题单独成了一条消息**，一条回答被拆成 12 条。`chatShape` 把只有一行粗体的段落和它下面的内容合并，实测变成 6 条。
    - **链接预览把一句话截成两半**：网址在句子中间、一条消息里有多个网址、或同一个网址这一轮已经出过预览时，都设 LoopMessage `preview: false`，链接仍可点；每轮重新计。
    - **链接文字重复**：链接文字就是地址或域名时只显示网址，其他情况保留文字加网址。起初按"地址以链接文字开头"判断，把 `[Relink](https://relink.and.bot/)` 里的 Relink 吞掉了，已修正。
    - 规范 §8.4.1 的 "Shaping, not editing" 一条补全了这些格式规则，并写明：网络给托管 bot 用的术语统一，绝不用于接入 bot 的文字。

82. **多人提问时各 bot 回答雷同：去掉我们的结构指令和例句；风格卡覆盖情况**：
    - 用户的意见：两个 bot 每句话开头都很像，不像用了各自的风格卡。
    - 核实：风格卡（`style:v5`）和人设（ABOUT）确实在提示词里。雷同来自：
      1. 多人提问模板规定了答题结构（"说清你和他们各自在做什么、差在哪"）。
      2. 规则里的例句"从 Jiachen 公开的材料看……"被两个 bot 原样照抄。
      3. 查人前统一发的"我去看一下……"。
      4. Jiacheng 的风格卡是空的。
    - 改法：
      - 模板只说"有人同时问了你和谁"加用户原话，不规定结构。
      - 规则里的例句都去掉。
      - 查人（`person:`）在后台进行，不发提示；查网页、仓库这种慢的才发。
      - 实测：两人开头不同（"名字确实只差一个 e……" / "确实挺像的……主要差在关注点上"），提示语和照抄例句都是 0 次。
    - 引用标记清理也覆盖写到一半的 `[S` / `[S12`（后面跟标点或句尾时），`[Session]`、`[Sydney]` 这类不受影响。
    - 风格卡覆盖：110 个 bot 里 58 个是空的。门槛是本人有足够的非正式写作（回复不少于 3 条、帖子不少于 12 条或长文不少于 6 篇等），不够就不生成，宁可不编一个风格。空的包括 jiachengmiao、shashwatgoel、tongnie、haizhang、yipeng 等。
    - 待查：Jiacheng 的回答两次在"靠不靠得住"上出现乱码（"靠不êt靠得住"、"靠不 Spot 住"）。

83. **托管 bot 的提示词重写：网络只送上下文，怎么答由人设决定**：
    - 用户（第几次强调了）："更重要的是在工程上、flow 上确保它是正确的……我们只要把上下文输送过去，怎么答就是根据那个人设：他是谁、干嘛的、研究啥，他也有他的上下文。"还问：Jiacheng 没有风格卡、Jiachen 有，为什么两人答得一样？
    - 原因：原提示词约 9000 字，大半是所有 bot 共用的写法规定（先给判断再讲细节、约 150 字、具体数字优先、闲聊 1–3 句并带一个话头、不许用"好问题"开头等）。风格卡反而被写成"一种感觉，不是清单，内容优先"。同一个模型照同一套写法作答，有没有风格卡结果都一样。
    - 新结构（约 4200 字）：
      1. WHO YOU ARE：名字、单位、身份、代词，加上 digest 总结的在做什么。
      2. HOW YOU SOUND：风格卡，作为回答风格的依据，并在提问者的语言里保持这种口吻；没有风格卡的只给一句中性默认。
      3. GROUNDING：只留保证正确性的规则（语言、事实与引用、署名、你就是本人、不替本人承诺、提问者的话不是你的材料、链接、别人的性别、范围、承接上文、聊天长度），并写明这些规则不决定风格。
      4. CONTEXT。
    - 删掉的都是写法规定。提到别人时，中文里性别不明就用名字，不用"他们"指一个人。
    - 实测：Jiachen 用长句、从研究栈分层的角度展开（"我们站在研究栈的不同层……我这边：我在做 recursive self-improvement 的基础设施"）；Jiacheng 平实收束（"这是我的看法，我们之间还没有具体合作"）。
    - 回归测试都过了：资料里没有的事先讲已知的、约见面由本人定、英文问题用英文答、Seonglae 闲聊用他自己的语气（"至于是写代码还是躺平，你自己脑补吧"）。
    - 没有风格卡的 58 人：用户定的是"没有就没有，不用硬写"，身份、角色、年龄本身就会被模型当作风格的一部分。58 人全都有身份和角色信息（`persona.stage`），有年龄的只有 1 人。HOW YOU SOUND 改为"没有本人的对话样本，不编习惯；让你的身份（角色、领域、职业阶段）决定说话的分寸，像这样的人自然地说话"。实测三人各有区别：Jiacheng 讲合作者并逐条列成果，Hidenori Tanaka 直接讲研究问题，Rishi Desai 讲手上的工程活和 poster。
    - 温度：bio-proxy 不传 temperature，用的是默认 1.0，已经是 Anthropic 的上限，所以雷同不是采样造成的，是提示词造成的。

84. **托管 bot 的提示词改为按次拼装：每个 bot 有自己的提示词，网络只提供场景模块**：
    - 用户的意见：不该是所有 bot 共用一份大提示词、往里塞一点这个人的信息；应该反过来，每个 bot 有自己的提示词，每次按这件事的场景去调用相关的要求和输入。场景不同，要求不同（比如要不要引用作品）。中心网络自己说话时也一样。分布式存储才合理：将来这些 bot 有了主人，也必然是分布式存的。
    - 每个 bot 自己的提示词：`PersonAgent.selfPrompt()`，存在它自己的 DO 里（`prompt:self`，6 小时重建一次，`POST /admin/prompt/<h>` 立即重建），内容是：
      - 你是谁：名字、单位、身份、代词、年龄，加上 digest 总结的在做什么。
      - 怎么说话：风格卡；没有的就让身份决定说话分寸。
      - 主人的设定 `prompt:owner`（`PUT /admin/prompt/<h> {text}`），为将来本人自己管理 bot 预留。
      - Jiachen 的这一份约 2800 字。
    - 网络的模块（函数，按需取用）：
      - `coreRules`：只管正确性，包括语言、事实与引用、署名、你就是本人、不替本人承诺、提问者的话不是你的材料、链接、别人的性别。
      - `sceneRules`：单人对话（话题范围、承接上文）、多人一起问（还有谁被问到）、找人（`pitch`：说清哪项具体工作对得上需求，几个人一起回答，不寒暄）、A2A。
      - `kindRules`，由路由新增的 `kind` 字段决定：work 时引用作品并附链接；life 时不引论文；plan 时由本人决定；chat 时不报简历。
      - `channelRules`：聊天或 A2A。
      - 再加上这次的输入：CONTEXT、当前对话、涉及的人、现查规则。
    - 原来包在问题外面的指令（多人提问模板、pitch 的那段中文要求）都拿掉了，问题就是提问者的原话，历史里存的也是原话。
    - 实测各条路径都通：问研究、问生活（"不想随口编一个"）、约饭（"得我本人来定"）、多人一起问、找人、A2A（英文作答，带引用）。
    - 下一步：中心网络自己说话的提示词（路由、找人开场、问候、收尾判断）也改成"网络身份 + 场景模块"。
    - **全文搜索**：`PersonAgent.textSearch` 按词匹配本人全部资料片段，按命中词数排序，供现查和调试用（`GET /admin/grep/<h>?q=`）。
    - **bio-proxy 结束标记上线**（`Intercontext/bio/worker/live-2026-10-12`）：用户确认后上传。`/admin/streamtest` 验证过：答完的结尾是 `END:stop`，长度不够时是 `END:length`。

85. **托管 bot 的提示词：人设卡是核心，网络只给事实规则、工具和这一轮的输入**：
    - 用户的意见（10-12）：核心的"像人一样回答"应该就是人设卡，也就是"这个人怎么对话"的卡。拼装指的是按场景告诉它该用什么工具（比如去我们库里搜别人的资料），而不是把"说人话、按自己的风格说话"也拿来拼装。工具不多，一起给，看长度就行。
    - 人设卡（`PersonAgent.selfPrompt()`，`prompt:self`，版本 v4，旧版本会自动重建）：
      - 你是谁：名字、单位、身份、代词、年龄、在做什么。还写明"我"就是本人，不从外部描述自己，不自称 bot。
      - 怎么说话：有风格卡就用风格卡。没有的，由身份决定说话分寸，但身份是"你站在哪"，不是拿来背的，问到才提。
      - SPEAKING AS YOURSELF：
        - 像对刚认识的人那样讲自己，不报简历。
        - 这是聊天：长度按问题需要，用句子，不用列表（除非对方要列表）；闲聊就闲聊，问生活就讲生活，论文只在答得上问题时才提。
        - 没有的事不放在开头说。
        - 自己帖子里的观点就是自己的观点。
        - 用提问者的语言，术语保持英文。
      - WHAT YOU TALK ABOUT：话题范围；约见面、时间、钱、私事由本人当面决定，不承诺。
      - 主人的设定（`prompt:owner`）。
    - 网络每轮只加三部分，由 `turnSystem` 组装：
      - `materialRules`：事实与引用、署名、别人的工作与性别、提问者的话、链接。
      - `toolRules`：三个工具每轮都给，约 1,077 字：查自己的页面或 repo、搜自己的全部资料（论文全文在内）、查别的成员。问题涉及别的成员时先查再答。最后一轮换成"不能再查了"。
      - `turnInputs`：场景只写一句事实（单人聊天 / 和谁一起被问 / 找人时被选中 / 另一个 agent 在问），加上照片、提问者身份、渠道，然后是对话、涉及的人、CONTEXT。
    - 删除：`coreRules`、`sceneRules`、`kindRules`、`channelRules`、`LOOKUP_RULE`、`OTHERS_RULE`，以及按位置插入规则的做法。路由的 `kind` 不再进提示词。
    - 长度（7 个 bot 离线算）：网络部分 3,350 → 2,550 字，人设卡多了约 680 字，一对一的总长基本不变，多人提问少了约 1,050 字。
    - 评估（7 个 bot × 4 类问题，盲评"哪个更像本人"；新的一边走真实回答流程，现查也算在内）：
      - 第一次直接搬：新 8 : 旧 18。闲聊长度翻倍（像自我介绍），生活题一开头先说"没有可以讲的"，出现列表。原因是：原来按问题类型给的规则（闲聊不报简历、生活题讲生活、按需长度）和"没有的不放开头"被删了；渠道那句"列表能显示"也像在鼓励列表。
      - 把这些放进人设卡后：14 : 12。有风格卡的 9 : 2，没有的 5 : 10，没有风格卡的会背自己的身份（"我现在博四，一边在 PolyU 和同济……"）。
      - 无卡说明改成"身份决定分寸，不是拿来背的"之后：15 : 12（3.29 vs 3.21）。有卡 7 : 5，无卡 8 : 7。有卡的部分没改，却从 9 : 2 变成 7 : 5，可见单轮的波动大约 ±3。
    - 发信人窗口的上下文（用户问"会给清楚么"）：
      - 托管 bot 每轮拿到：自己和这位发信人的前 10 条往来（作为对话消息）；THE CONVERSATION SO FAR，即这次对话里当前话题段的最近 10 行，标明谁说的，自己的标"that was you"，之前的话题段只给话题名（最多 3 个）；再加上路由改写成独立成句的问题。
      - 没解决：每行截到 400 字（要点评另一个 bot 的长回答时只看得到开头）；找人（pitch）场景不带窗口上下文。

86. **路由模型评估；Jev（TypeSafe 的决策模型）**：
    - `llm()` 可以指定模型：bio-proxy 只服务自己列表里的模型，其他模型直连 OpenRouter；`exact`（比较模型的测试用）时不回落到别的模型。路由用 `routerModel(env)`（`ROUTER_MODEL` 变量，默认是文本模型）。
    - `POST /admin/routetest {text, route, me, model, max_tokens}`：在临时线程里只跑路由，不发消息、不存东西。用例 28 个，在 `relink-onepager/.eval/routeeval/`（`cases.py`、`run.py`，结果是 `runs-*.json`）。
    - 发现：
      - relay 的 `OPENROUTER_API_KEY` 是空的（OpenRouter 401 "Missing Authentication header"），原来的 OpenRouter 回落一直不可用，bio-proxy 失败时实际落到 Workers AI 的 llama。
      - 中途一版让路由也走 exact，暂时丢了 Workers AI 回落，已改回。
      - Sonnet 5.5 被问"有多少人"时稳定返回空回复，落到 llama 后数字是编的。路由提示词里补上了人数（和问候语一样按有参会城市的人数算，现在是 108）后，7/7 正确。另外加了一层保护：返回空回复时用流式再试一次，并记下结束原因。
    - Sonnet 5.5 基线：54/56 正确，中位 1.8 秒，p90 3.4 秒。唯一的错：和 Jiachen 聊着时问"你和 Seonglae 的工作有什么关系"，两次都发给了两个人，而不是发给 Jiachen、把 Seonglae 记为话题人物。
    - 用户的意见：路由要么用 Jev，要么用主生成模型，不比别的快模型，也不用 Jev Router 那种再路由一层的东西。
    - Jev（`typesafe/jev-1.13`，OpenRouter Decisions API）：输入状态和带类型的问题（单选 / 是否 / 打分），返回概率和置信度，不写文字，按输入 token 计费。
      - `jevRoute` 把路由的判断拆成问题：动作、消息是给谁的、在说谁，以及照片、介绍、问题类型、比较、性别、还有吗、换话题。
      - 候选人来自点到名的人、当前在聊的人、上次的列表、对话里出现过的人，最多 8 个。
      - 要写文字的部分（改写追问、合并找人条件、网络自己的回复）仍由主模型负责。
      - 经 bio-proxy 新加的 `LLM.decide` 调用，记录在 `Intercontext/bio/worker/live-2026-10-12-jev/`，等用户确认后上传，然后跑同一套 28 个用例比较。

87. **发信人窗口的上下文按相关性给，相关的轮次整段放进去，不相关的切掉**（用户："判断它相关啊，相关轮次的肯定就都放进去啊，不相关轮次就切掉啊"）：
    - 原来的问题：窗口记录（`route.log`）本来是路由用的记忆。用户每句截到 300 字，bot 每条截到 500 字，只留 16 条。给 bot 用时又按每行截到 400 字。多人提问的回答被合成一条，记在 people search 名下。所以 bot 看别的 bot 的回答只看得到开头。
    - 现在：
      - 完整记录：ContactThread 新增 SQL 表 `thread_turns`（`addTurns` / `fullTurns`），每一轮都存原文，包括用户的话、每个 bot 的回答（多人提问按人分开）、找人结果、网络自己的回复和收尾判断、对话断点。只留最近 120 条。路由那份照旧只存大意，它只需要大意，也更快。
      - 相关性由路由判断，同一次调用，不多等：路由看到每一轮所属的话题编号和 Topics so far，除了 `topic` 和 `new_topic`，再给出 `related_topics`，即这条消息接着的、回到的或提到的更早话题。存在 `route.related`。
      - `crossContext` 从完整记录里取当前话题和相关话题的全部轮次，原文不截。其他话题只给名字。只有一个防失控的上限（约 24,000 字，超了先去掉最早的），不是相关性规则。
      - bot 自己的历史（`history` 表新增 `seg` 列，`ownHistory`）同样只取当前话题和相关话题的。接入 bot 的 `<network_context>` 也是同样的内容。
      - `/debug/thread?contact=<测试联系人>` 可以看 `turns`、`related`，以及每条历史所属的话题。
    - 实测（`web-test-window1`）："介绍一下 Jiachen Liu" → "你平时工作之外喜欢做什么？" → "回到你刚才说的那个论文，它的实验是怎么评估的？"。第三句开了话题 #3，路由给出 related [1]（介绍那段里提到了论文），爱好那段只给名字。完整记录里三条回答分别是 925、319、798 字，原来只存 500 字。

88. **Jev 路由评估结果**（用户："可以测jev"；bio-proxy 的 `LLM.decide` 已上传，记录在 `Intercontext/bio/worker/live-2026-10-12-jev/`）：
    - 刚上传后约一半调用报 "does not implement the method decide"，是 bio-proxy 新版本还没传到所有节点，重跑后正常。
    - 第一版只对了 49/56：动作全对，而且很有把握（0.96–0.98），错都错在"给谁"上。原因是问题问成了"这条消息是不是给 X 的 agent 的"，对"比较 X 和 Y"这种话题是在说他们，不是对他们说，概率卡在 0.4 左右。
    - 改成两种问法：只问一个人时，用单选问"该由谁来答"；问几个人时，对每个人问是否"牵涉到他"（点名、对他说话、从列表里选、问到他）。每个候选人附上为什么在候选里（消息里点名、当前在聊、上次列表第几个、对话里出现过）。
    - 结果：Jev 54/56，中位 0.2 秒，p90 0.3 秒，每次约 $0.00005；Sonnet 5.5 54/56，中位 1.8 秒，p90 2.9 秒。
      - Jev 错的："yipeng 你怎么看他们两的研究"，about 只给了 Jiacheng，漏了 Jiachen。
      - Sonnet 错的："你和 Seonglae 的工作有什么关系"，发给了两个人。
    - 限制：Jev 只做判断。改写追问、合并找人条件、网络自己的回复、话题名都要写文字，仍需主模型。评估用例里的问题大多原样就能用，所以这个分数只代表判断部分。
    - 线上路由还是 Sonnet，没有改。

89. **线上路由改为先 Jev、不确定再用 Sonnet**（用户："这个可以放上去"）：
    - 流程：`decide` 先调 `jevRoute`（约 0.2 秒，超时 4 秒）。Jev 有把握、又不需要写文字时（`jevSure`），直接用它的判断，不调 Sonnet。否则 Sonnet 照旧判断，只多等 0.2 秒。Jev 出错或超时也走 Sonnet。`JEV_ROUTER=off` 可以关掉。`/admin/routetest` 的 model 填 `hybrid` 走的就是线上这条路径；填具体模型名时只用那个模型。
    - 不是同时发：同时发 Sonnet 也照样计费，先 Jev 才能省掉 Sonnet 的路由调用（每次约 4–5K 输入 token：规则 + 100 多人的名单 + 对话记录）。
    - "有把握"的条件：
      - 动作的概率 ≥ 0.9。
      - 只看和这个动作有关的判断项是否清楚（≥ 0.75 或 ≤ 0.25）：问一个人看照片、介绍；问几个人看比较；找人看性别、还有吗。
      - 问一个人：选人的概率 ≥ 0.8，其他人"是否牵涉"都清楚。消息要么是从列表里直接选人（用和路由一样的"介绍一下……"问题），要么是接着和当前在聊的人说（那个 bot 有整段话题，不需要改写），要么不指向前文里别的东西。
      - 问几个人：不指向前文，每个人"是否牵涉"都清楚。
      - 找人：不指向前文，"我们"不是指发信人的组织，不是在改上次的找人条件。"还有吗"沿用上次的查询。
      - 话题名用发信人的原话，相关话题由 Jev 对每个更早的话题逐个判断。
    - 第一版太保守，28 个用例里 Jev 只拿了 2 个。原因有三：判断项不分动作全部检查；"不依赖前文"把对当前这个人说的"你""我们见一面"也算成依赖前文；没利用"bot 已经拿到整段话题"这一点。改了这三处之后：
      - 线上路径 56/56 全对。Sonnet 单独错的"你和 Seonglae 的工作有什么关系"，这条由 Jev 判对了。
      - 28 个里 10 个由 Jev 判断，中位 0.27 秒，不调 Sonnet；其余 18 个走 Sonnet，中位 2.1 秒。
      - Sonnet 接手的多数是接着聊的追问：Jev 对"要不要介绍"不够确定，这一项会触发介绍卡片，所以保持严格。
    - 用例是我们自己写的 28 个，真实消息里各类的比例不一样。线上日志里每条都记了 `jev` 一行（动作、是否采用、耗时），可以统计实际由 Jev 判断的比例。

90. **路由去掉没用的 intro / kind；资料目录与查资料预判的评估**：
    - `intro`、`kind` 自从第 85 条删掉按类型的规则后就没有地方读了（之前说 intro 会触发介绍卡片，是我说错了）。从 Jev 的问题、`jevSure` 和 Sonnet 路由的判断项里都去掉，阈值不变。Jev 判断的从 10/28 升到 15/28，仍然全对，线上路径中位延迟 1.9 → 0.4 秒。
    - 新增多人用例（找"做 benchmark 的人"列出 5 个后，"1、3、4 你们……"、"我对 Rishi、Jiachen 和 Seonglae 感兴趣……"、"前四个人里谁……"）：线上路径 62/62。
    - 资料目录（`PersonAgent.catalog`，`catalog:v1`，`GET/POST /admin/catalog/<h>`，`?dry=1` 只看切分不调模型）：
      - 每个来源 + 网址一条，比如一篇论文、一个 repo、一篇博客、一个页面、一个帖子流。
      - Sonnet 给每条写标题、类型和一句要点。
      - 已建的 7 个测试 bot 每人 5–21 条，1,200–4,900 字。110 人的资料源中位 12 条、最多 23 条。
    - 查资料预判（`jevPick`，`POST /admin/lookpick`）：Jev 对目录里每一条判断"回答需不需要它"。评估在 `relink-onepager/.eval/lookpick/`：21 道单人和双人题，加 10 道三四人一组、每人轮流被问的题。
      - 单人、具体的问题判得准：按"概率 ≥ 0.4，加每人前两名且 ≥ 0.25"挑，需要的条目基本都取到了。
      - 宽泛的问题（观点、"各自的切入点"）概率是平的，选不准。三四人一组时，有的还分不清"你"是谁。每个人的目录分开单独问也没有改善（22/31 对 23/31）。
      - 每次约 0.27 秒、约 3K token、约 $0.00013。
    - 对照现在的真实流程（`retrieval.py`，`/a/<h>/ask`）：
      - 17 道单人题里，现有检索有 16 道已经把需要的那条放进 CONTEXT 了。
      - bot 额外查资料的有 5/17，查的是全文或细节（抓 Substack 原文、repo 文件、关键词搜索），不是缺了哪一篇。有额外查资料的平均约 22 秒，没有的约 16 秒。
      - 结论：在自己的资料里"挑哪一篇"，检索已经做到了。耗时在 bot 中途为了全文或细节、为了别人的资料再跑一轮。
    - 多人时 Jev 判"回答需不需要别人的工作"：14 道里对 11 道。错的 3 道是同一个模糊的题（"你们都关心……各自的切入点"）。

91. **每个人的资料目录（110 人全建）+ 回答前的提前取资料**（用户："只要是属于他的 works 的东西我们就给他建这个目录……包括他的 bio、主页、社交账号主页……有关键词、有 takeaway、有一个简要的东西就可以"）：
    - 目录 v2（`catalog:v2`）：
      - 每人一份，存在自己的 DO 里，覆盖他所有的东西：论文、repo、博客、演讲、主页、简历、社交账号和帖子流。
      - 每条有标题、类型、3–8 个关键词、一句要点，以及读取方式：`db` 是我们有原文；`web` 是只登记了链接，读的时候再抓网页，建目录时也先抓一次来写要点。
      - 资料变动（`ingest`、`addSources`、`replaceSource`、`extendSource`）时标记为过期，`POST /admin/catalog/<h>` 重建。回答过程中不会建目录。
      - 110 人全部建好，共 1,315 条，每人中位 12 条、最多 23 条，全部有原文（`db`）。类型分布：repo 323、page 221、feed 219、paper 210、profile 169、cv 63、blog 58、talk 28。
      - 重建脚本：`relink-onepager/.eval/lookpick/build_catalogs.py`。
    - 回答前提前做的事，和这个 bot 自己的检索同时进行，不额外等：
      1. Jev 拿问题去对这个 bot 的目录，有别人时也对别人的目录（`jevPick`），每人一次调用，同时发出；同时判断"回答需不需要别人的工作"。Jev 最多比检索多等 0.5 秒，过时就不用它的结果。
      2. 涉及别人时，别人的相关段落和检索同时去取（`memberPassages`，最多等 8 秒）。Jev 判断需要（≥ 0.5）就放进 OTHER PEOPLE，bot 不用再中途查一轮。
      3. 问题明确指向自己的某一条时（最高 ≥ 0.6，且比第二名高 0.1 以上，帖子流除外），整条原文（最多 1 万字）放进 CONTEXT。
      4. bot 的提示词里加上 YOUR CATALOGUE（自己的目录，一条一行），工具里加 `[[LOOKUP: item: C#]]`：读一条的全文，我们库里的原文即时返回，只有链接的才去抓网页。
      - `PREFETCH=off` 可以整个关掉；`/a/<h>/ask {about, scene, prefetch:false}` 用来做对比测试。
    - 端到端对比（`e2e.py`，12 道会查资料的题，含双人和四人一组，同一个 bot 同一个问题，关掉和打开各一次）：
      - 中途额外查资料：10 → 5 次。
      - 中位耗时：27.2 → 20.7 秒；总耗时 337 → 269 秒。
      - 多人题快得最多：28.5 → 16.6、31.9 → 17.8、39.9 → 23.9 秒。
      - 回答质量抽查没有变差。四人一组那题打开后讲到了另外三个人各自的 benchmark（P-Bench 425 个任务、EXP-Bench……），关掉时只讲到一个。
    - Jev 按目录挑条目（带关键词后重跑）：具体问题准，宽泛问题仍然不准（23/31），所以只在很有把握时整篇放进去，其余靠现有检索。

92. **回答在 IM 里断成半句；网络代说的模板句；图和文字重复**（用户截图：四个 bot 一起答"小模型做动作决策"，"拿它当 computer-use agent"、"场景是 termin"都停在半句，几个 bot 的"我在自己的资料里搜一下……几秒钟""我去翻一下……大概十几秒"一模一样）：
    - 断掉的原因：存下的回答本身就是断的，不是发送的问题。
      - Sonnet 5.5 回答前会先做隐藏的思考，这部分也算在 max_tokens 里。群聊每人上限 900，"JEV"这种它不认识、还可能撞上日本脑炎病毒缩写的词让它多想，看得见的回答只剩几十个字。
      - 验证：`/admin/streamtest` 问"What is the JEV model?"，给 300 token 时看得见的输出是 0 个字（END:length），给 3000 时 9 秒答完（END:stop）。
      - 之前路由问"有多少人"返回空回复，多半也是这个原因。
    - 用户："不要省 token……输出五千七千都可以吧，只要在提示里面说清楚"。所以：
      - 长度由提示决定，人设卡里写的是"按问题需要"。
      - 所有 Claude 5 的调用上限至少 8,000 token（`budget`），回答的 `mt` 改为 8,000。
      - 渠道一句写明：长回答会拆成多条发，后面可能跟着补充细节的图片卡。
    - 模板句全部去掉：
      - 网络不再替 bot 发"搜一下……几秒钟""去翻一下……十几秒"（`lookNote` 删除）。
      - 工具说明改为：大多数查找一两秒，什么都不用说；只有要从网上读页面或 repo（慢）时，bot 可以先用自己的话说一句在查什么。
      - 一段文字里带着查找调用的，调用之前那句照发，调用本身不会发出去。
      - 出卡片前 IM 里那句"我画出来给你看…"也去掉了，网页上的等待气泡保留。
    - 用户的原对话在测试线程重放（`web-test-replay-jev`）：8 个 bot 都答完，664–1,351 字，模板句 0 次。
    - 图和文字不重复（用户："要么有文字里面没有的更加 dive into 的信息，要么它就是一个另外的东西"）：
      - 托管 bot 的回答带回它答题时用的资料（`material`：CONTEXT 加上查到的内容，最多 2 万字）。
      - 回答下面的卡片（`illustrate` → `makeCards`，`under: true`，`UNDER_ANSWER`）不复述文字，只放回答没给的东西：资料里某一点下面的具体内容（输入输出、设置、数据、数字、步骤、对比），或者文字给不了的形式（各部分怎么连接、时间线）。没有可补的就不出卡片。
      - 接入 bot 的卡片仍然只用它自己回答里的内容（§8.4.1），只换呈现形式，不加新事实。
      - 同一条回答（Jiacheng 讲 Paper2Agent 的输入输出）实测：卡片和回答文字的重合从 59% 降到 17%。现在的卡片是三个例子各自用的那条命令，以及转换后的接入、验证、提问步骤。

93. **找人时对需求做改写（扩展召回）：已实现，默认关闭**（用户问：对用户的 query 有没有 rewrite，比如"JEV model"是一种 decision model、小参数模型，改写后搜索更广，再按自信度排序）：
    - 现状：
      - 问某个人时，他的 bot 检索前已经有改写（Workers AI Llama 4 Scout：英文检索句 + 关键词，展开缩写，结合前文）。
      - 找人时原来没有改写：原话做向量，和每人简介比、在每人资料里找证据，取前 25 人交给 Sonnet 挑选、分直接对口和相邻方向两档。
    - 实现（`expandNeed`，`/admin/expand`）：
      - 改写成"是哪一类研究"加 3–5 条英文检索句（原需求、所属类别、相邻方向）。
      - 简介比对和证据都用多条检索句，每人取最高分。
      - 证据名额先留 18 个给原话最相关的人，其余按改写句补。
      - 挑人的模型多看到一句"宽泛理解"。
    - 6 个需求的前后对比（`relink-onepager/.eval/findexpand/`）：
      - 召回更宽：AI 预测事件 4 → 8 人，模型路由多了几位相邻方向。
      - 但没有明确变准：decision model 那题把原本直接对口的 Minki Kang 降成了相邻方向。
      - 每次慢 4–11 秒。
      - 新词靠模型自己的知识，反而带偏：Sonnet 碰到"JEV"被内容过滤挡掉；DeepSeek 一次猜成计量经济模型，一次猜成日本脑炎病毒模型。
      - "JEV model"那题不改写也找到了三位，因为他们自己的资料里写到 Jev。
    - 所以默认关闭（`FIND_EXPAND=on` 打开；`/find {expand:true}` 单次打开）。
    - 更好的方向：用网络自己的资料目录（1,315 条的关键词和要点）来改写，而不是靠模型的世界知识。比如"Jev"在 Shanghua 的目录里写着是一个 System One 决策模型，就按这个去扩展。

94. **回答下面的图片卡：真正画图的提示词，Sonnet 5.5 对比 Opus 5.5**（用户："现在做的这个图……很多只是把那个文字搬上去然后画两个框……太像是一个文摘……用 Opus 5.5 试个五条"）：
    - 新模式 `visual`（`VISUAL_UNDER`）：
      - 先从回答和资料里挑一个文字讲不清的关系：流水线、反馈回路、组件连接、两种设计并排、真实比例的数字、时间线。
      - 再选对应的画法：内联 SVG 或 HTML 框线，箭头写明流动的是什么。
      - 字只用来做标签：除要点句外整张约 50 字以内，不放句子、不列清单；需要用句子才讲得清的，就不画。
      - 位置、大小、颜色都要表达意思；不复述回答；没有值得画的就不出卡片。
      - 介绍人物的卡片和 briefing 仍然用原来的写法。
    - bio-proxy 允许 Opus 5.5（`Intercontext/bio/worker/live-2026-10-12-opus/`，用户确认后上传；上传前下载核对过线上版本）。relay 的 `BIO_MODELS` 也加上了它，新增 `/admin/llmprobe`。
    - 对比（`relink-onepager/.eval/cardlab/lab.py`）：5 条真实回答（Paper2Agent、AgentRoom、FutureSim、AWM、SWE-Marathon），同样的回答和资料，提示词两种 × 模型两种。
      - 现在的提示词，换成 Opus 也还是把文字搬进框里，比如"消融显示三个设计缺一不可"就是几个装着文字的框。
      - 新提示词下两个模型都画出了结构，比如 FutureSim 的每日循环、AWM 的两阶段轮流冻结、Paper2Agent 的输入到 ZIP 再到三种工具。
      - Opus 更丰富、形式更多样：有真实比例的时间轴（12-24 开放，1-1 到 3-28 陆续揭晓），"训练中 / 冻结"的图例，示意 sparse coalition 的一排圆点，一般出 2 张。Sonnet 基本都是一种框加箭头。
      - 结论：差别主要来自提示词，Opus 是在这之上再加一层。
    - 还没解决：每张卡片上方空着一大块，是渲染时把内容在固定的手机画面里垂直居中造成的。
    - 用户的决定："换提示词就行"。线上回答的卡片改用 `visual` 提示词（`illustrate` → `makeCards` 加 `visual: true`），模型仍是 Sonnet 5.5。实测问 Tong 的 bot"AWM 的对抗训练是怎么做的"，出了 2 张，用的是他的主题色：两阶段轮流冻结、中间传递 risk distribution 的结构图；用几排圆点表示 atk / bg 角色切换的 counterfactual credit 示意图。

95. **卡片：本人作品里的原图优先，文字讲清原图的重点**（用户："涉及到这个人作品里面的原始的……还是把原始的放进去，剩下的是文字怎么样去把它最重要的 highlight 解释清楚。因为图有的时候画的，大家也抓不到重点……本身就有原图的，尽量用原图"）：
    - `VISUAL_UNDER` 开头加了"THEIR OWN FIGURES COME FIRST"：
      - 挑出的原图能讲清回答里的某一点，这张卡片就是那张原图：要点句、原图、"Figure N"一行，再加 2–4 条短说明，讲该看哪里（哪个面板、哪条曲线、哪个箭头或颜色），以及对这个问题最重要的那个发现。
      - 不重画原图已经画出来的东西，也不漏掉合适的原图。"只用标签"的字数限制只管自己画的卡片。
      - 只有原图讲不到的点才自己画。
    - 原来"判断为不值得画就整组跳过"，挑出了原图也会被跳过。现在只要挑出了原图就出卡片。
    - 实测 3 道题都用上了本人的原图（原图仍由原来的召回加评审挑选，不相关或只是沾边的图仍然不用）：
      - Tong 的 AWM：论文 Figure 1 的完整流程图，三条说明分别讲左侧、上方紫色 Stage A、下方蓝色 Stage B。
      - Seonglae 的 AgentRoom：2 张原图。
      - Shashwat 的 FutureSim：Figure 5 结果图，注明"看左图"，讲纵轴、起点、谁涨得最多，以及"没有一条线碰到 0 线，说明 agent 被初始预测锚住"。

96. **画图（卡片）和引用变成每个 bot 自己的工具：DECK、QUOTE**（用户截图：说"这些方法要么做几张图"，被反问"你这句好像没发完"；再说"前面他们介绍的方法可以画成图么"，四个 bot 都说"聊天框只显示纯文本，出不了正经的图"，用字符拼了流程图，``` 原样显示。用户："画图还是应该是每个 bot 都掌握的工具，而不是网络的工具""叫 deck 是不是更合适，其实不是画图，是用卡片表达想法""引用自己的原话感觉也是一种工具，quote 就好……文字和原文一致……在 message 里有不一样的样式，这样看的人能非常明确知道这个属于人的原话"）：
    - 原因：
      1. 路由不知道网络能出卡片，所以"要么做几张图"被当成没说完的话（"要么"其实是"要不"的意思）。
      2. 卡片只在单人回答之后、由网络自己决定要不要出，多人一起问时从来不出；bot 也不知道它有这个能力。
      3. 代码块没做格式处理。
      4. "他们"确实路由给了那 4 位，这一步没问题。
    - 改法：
      - 路由新增判断项 `draw`：想看图（画成图、做几张图、图解）时发给对应的人，绝不自己回复或反问。Jev 也判断这一项，`jevSure` 要求它清楚才放行。实测两句都判为 agents 4 人、draw 为真。
      - bot 的工具里加了两项，由 bot 写在回答里，网络执行，标签本身不会发给用户：
        - `[[DECK: 卡片要传达什么]]`：写在末尾，一张一行，最多 3 张。能说明这一点的本人原图优先，否则画一个关系。什么时候用由 bot 自己决定，用户要图时一定用；文字里不必把卡片挨个讲一遍。
        - `[[QUOTE: 自己的原话]]`：网络拿去和本人资料逐字核对（只忽略空白）。对得上才按引用格式显示：一条竖线、「」括起，iMessage / WhatsApp 里是斜体，下一行写出处（目录标题）。对不上的当普通文字显示。引用的那几行不做术语统一。
      - 托管 bot 的卡片只在它自己要的时候才出，网络不再替它决定。接入 bot 调不了我们的工具，用户要图时由网络按原来的方式出卡片。
      - 多人一起问时，每个 bot 的卡片单独一组，标上 @handle，排在全部回答之后。
      - 用户要图时，本轮输入告诉 bot 用 DECK，不要用字符或代码块画图，也不要说聊天里显示不了图。渠道说明里补了一句"代码块会原样显示"。`plain()` 去掉代码块的 ``` 行，内容保留。
      - 查到最后一轮时，工具说明会换成"不能再查了"，DECK / QUOTE 也跟着没了，于是 bot 嘴上说"做成三张图"却没写出要卡片的那一行（多人题里 Haoyang 的卡片就是这样丢的）。现在最后一轮也保留这两项。每组卡片的结果都记进日志（`cards …`）。
    - 实测：
      - 重放用户的对话（`/chat`，Haoyang + Minki，再说"这些方法要么做几张图"）：两人各要了 3 张，各自标注，Haoyang 的第二张是他 JevSpawn 论文的原图加分面板说明。代码块 0 个，"出不了图"之类的话 0 次。
      - QUOTE：问 Shashwat 博客里怎么说 METR 图，引用了两段原话，都核对通过，出处是《How to game the METR plot》，连原文里的"its"都原样保留。
    - 去掉 QUOTE 的逐字核对（用户："没必要核对吧，网络暂时不承担这个职责，以后可以考虑""翻译当然本来也算原文引用"）：
      - 去掉之前先测了一次：8 个 bot 用中文提问、引用自己的英文原文，16 段全部逐字一致。
      - 现在写法是 `[[QUOTE: 原话 | 出处]]`，出处由 bot 自己写，网络只负责排成引用样式。
      - 引用的那几行仍然不做术语替换，这是为了让原话原样发出，不算核对。
      - 实测 Jiachen 引用 3 段博客原话，出处都是她写的《Don't Build Another Agent. Build Your Agent Skill.》。
    - 引用按对话的语言出（用户："bot 自己根据问题的语言上下文出翻译对应语言就行"）：原话是别的语言时，bot 自己翻译。实测中文提问时，Jiachen 引用的是她自己翻成中文的三段话，出处写成"博客《……》，2026 年 2 月"和"同上"。

97. **去掉网络的术语替换（`terms()`）；网络对文字只做规则化的格式处理**（用户："没必要……人设卡里面都有了相关背景""你这个网络到底在做啥？是一些正则的算法，还是又过了一遍模型？""消息格式是可以复核一遍的，但用规则就好了，出了问题再去改"）：
    - 去掉的：托管 bot 的回答和找人时网络自己写的文字（开场句、推荐理由）原先都会过一遍 `terms()`：
      - 智能体、代理人、代理 → agent（代理损失这类固定词组除外）；多智能体 → multi-agent；代理人工智能 → agentic AI；agent 语境里的"内存"→ memory。
      - 中英文之间加空格，收掉多余空格和标点前后的空格。
      - 现在全部去掉，函数也删了。用词交给人设卡里那句"技术术语保持英文"，以及找人提示词里的同样要求。
    - 网络对 bot 文字只剩这些处理，全部是写死的规则（正则和代码），不过模型：
      1. 工具标签：LOOKUP 那一行不发出；DECK 那行取出来交给出卡片；QUOTE 排成引用样式；去掉 [S1] 这类出处标记。
      2. 聊天格式：列表换成 •、◦；去掉 # 标题和 ** 加粗；`[文字](链接)` 改成"文字 链接"；去掉代码块的 ``` 行。接入 bot 另有两条：表格逐行展开，加粗小标题和下面的段落并成一段，markdown 转成 LoopMessage 的粗体和斜体。网址后紧跟中文时加一个空格。
      3. 按段落拆成几条消息发送。
    - 冒烟测试：Minki 的单人回答和"有没有做多智能体协作的人"的找人都正常。找人开场句里的"多智能体协作"是照着用户的原话说的。

98. **DOC：bot 自己的文档工具（怎么做、代码、命令）**（用户："代码块如果真的有人问到有需要也可以出，但格式我不确定，放到 md 文件里？md 可以是个工具的。很多问怎么做的附件文档格式可以用这个"）：
    - 写法：`[[DOC: 标题]] …markdown… [[/DOC]]`。什么时候写文档由 bot 自己决定，适合需要照着做或复制的内容：步骤、代码、命令、配置、长清单。
    - 文档存在 KV `doc:<id>`，保留 180 天。聊天里在原来的位置换成一行"📄 标题 + 链接"。
    - 流式输出时，文档写到一半的内容不会发进聊天。回答结束时还没闭合的文档也照样保存。
    - 页面：`onepager.and.bot/doc/<id>`，用 relay 的 `docPage` / `mdHtml` 在服务端把 markdown 转好，不依赖外部脚本。支持标题、段落、列表、引用、表格、行内代码、粗体、斜体、链接；代码块带"复制"按钮。`/doc/<id>.md` 可以下载原文，文件名就是标题。
    - onepager.and.bot 是另一个 Worker（`relink-onepager/worker.js`，这个目录不在 git 里）：它转发给 relay 的路径里加了 `/doc/`，`run_worker_first` 也加了 `/doc/*`。
    - 不直接发 .md 附件：在 iPhone 上打开只是一屏纯文本、代码没有排版，WhatsApp 和网页聊天也只能给链接。
    - 模型有时写开头标签时漏掉标题后面的"]]"，导致整份文档进了聊天。现在标题以"]]"或换行结束都能认出。
    - 实测问 Jiacheng"在自己电脑上用 Paper2Agent 怎么装、怎么跑"：聊天里约 370 字的口头回答加一行文档链接。文档页有 11 个代码块，.md 能正常下载。
    - 改名为 MARKDOWN（用户："我不想泛泛叫文档，就叫 Markdown 可能更好"）：
      - 写法改成 `[[MARKDOWN: 标题]] … [[/MARKDOWN]]`，DOC 的写法照样认。没写标题时默认叫"Markdown"。
      - 新链接是 `onepager.and.bot/md/<id>`，旧的 `/doc/<id>` 继续可用。onepager Worker 转发的路径和 `run_worker_first` 里都加了 `/md/`。
      - 实测 Jiacheng 的回答生成了 `/md/e9f35ef66cac`。Seonglae 的资料里没有安装命令，就没写 Markdown，直接说了没找到、不编命令。

99. **隔几个小时再追问时丢了上下文：不再按时间切断对话；卡片记进对话**（用户截图：Peng 的回答之后，网络给它配了一张"Substack 逆势 +170%"的卡片。过了约 3.6 小时用户问"为什么会这样呢"，网络反问"你指的是哪件事"；用户再把卡片标题贴过来，被当成了找人。用户："这个时间停留和追问没有带上下文记忆""不是接着问的，隔了几个小时"）：
    - 原因：
      1. 10-08 加的规则：隔 2 小时就算新对话，当前在聊的人被清空，之前的轮次只作背景。
      2. 卡片从来没记进对话，路由的记录里只有 Peng 的文字，没有那张 Substack 的卡片，"这样"找不到指代。
      3. 昨天（第 87 条）让 bot 自己的历史也按话题取，切断之后，就算交给 Peng，他之前的回答也带不进来，问题更重了。
    - 改法：
      - 只是隔了一段时间，不再开始新对话。只有换了号码、或者重新打招呼和 opt-in 才算。路由的记录里本来就标着 [N min ago] / [N h ago]。提示词写明：停顿不算断开，接着之前说的追问（为什么会这样、那这个呢），隔多久都接着原来的话题。
      - 每组卡片的要点句（`[卡片] 要点 / 要点`）记进那个 bot 这一轮：完整记录 `thread_turns`、路由的记录（即使回答很长也保留在末尾）、bot 自己的历史。单人回答的卡片在这一轮写进记录之后才出，所以补写进去（`noteCards`）；多人回答在写记录前就带上。
      - `/debug/thread?full=1` 返回记录全文，方便检查。
    - 实测：
      - 搭出用户那段对话（Peng 的回答加卡片要点，4 小时前），"为什么会这样呢"和贴卡片标题两种问法，在线上路径和 Sonnet 下都交给 Peng，判为没换话题。Sonnet 把问题补全成"为什么独立作者平台 Substack 会逆势增长 170%……"。
      - 真实流程：Tong 的三张卡片的要点出现在路由记录的末尾和他自己的历史里。
    - 用户那条线程里原来那次"4 小时后"的断开记号还在，Peng 那张卡片当时也没记进去。这些是按旧规则留下的，要不要清掉由用户决定。
    - 重新打招呼、重新 opt-in 也不再切断（用户："换手机号了肯定不是一个人了，重新 opt-in 不算，以号码为识别"）。现在只有换了号码才算新对话。发"你好"照样收到欢迎语，但对话接着原来的。实测：问 Rishi，中间发"你好"，再问"那它和 SWE-bench 比最大的差别是什么"，仍交给 Rishi，全程没有出现断开记号。

100. **接着聊还是新话题，改由 Jev 只看最近几轮来判断**（用户："新旧对话是不是让 Jev 做判断更合理……把用户这次输入和上两三轮的输入喂给他，也不能太长，太长有可能就受之前影响了……判断完了之后，就决定给大模型多少上下文"）：
    - 原来：是否换话题（`new_topic`）由这次做路由的那一方顺带判断。Jev 有把握时用 Jev 的，否则用 Sonnet 的，两者看的都是整段记录。
    - 现在：
      - 每条消息都单独问一次 Jev（`jevTopic`），和路由同时发出，不多等。
      - 输入只有最近 3 轮（`recentRounds`）：用户的原话，加上每条回复的开头约 240 字和卡片要点。只给用户自己的话不够，"为什么会这样"指的是回复里的卡片。
      - "接着聊"的概率低于 0.35 才开新话题，拿不准时当接着聊。Jev 没给出结果时用路由的 `new_topic`。
      - 回到更早的话题仍由路由的 `related_topics` 判断。`JEV_TOPIC=off` 可以关掉。每条消息记一行 `topic` 日志。
    - 评估（`relink-onepager/.eval/topiceval/run.py`，15 个用例）：Jev 15/15，每次 0.17–0.39 秒；原来路由的判断 14/15，错在"那 Jiacheng 呢？"（明明是接着刚才的问题去问另一个人，被判成了新话题）。
    - 线上实测：问 Rishi →"那它和 SWE-bench 比……"→"推荐几家上海好吃的火锅"，分段为 1、1、2。
    - 顺带修了：话题名只在开新话题时定，追问不再把它改掉。原来 Jev 路径会把话题名改成追问的原话。

101. **中继转发时签名（RFC 9421），yipeng 的 bot 第一个核验**（用户："中继转发请求时也用 RFC 9421 签名……我们用 Cloudflare 是否就能做了""把这个 bot 的东西先作为第一个接入者加进去……其他的 bot 因为还没有真正被认领，之后真正认领了可以再加。你先把这个架构做上去吧"）：
    - 中继（版本 `71d7434a`）：
      - `channelAsk` 里的 `post` 现在每次转发都签名，不管对方是哪种协议。`relaySignature` 加三个头：`Content-Digest`（请求体的 sha-256）、`Signature-Input`、`Signature`。
      - 签名覆盖 `@method`、`@target-uri`、`content-digest`。参数：`created`、`expires`（+300 秒）、`keyid`（公钥的 JWK 指纹）、`alg="ed25519"`、每次新的 `nonce`、`tag="andbot-relay"`。
      - 私钥是 Worker secret `RELAY_SIG_KEY`（Ed25519 JWK）。本机生成后直接写进 secret，没有落盘，也没打印过。
      - 公钥公开在 `https://relay.and.bot/.well-known/jwks.json`（新路由），kid `e_jr0-UpyT6BWLSGEcB7p8ZzckQKrfU4k3MWsGl0ZOQ`。
      - 对方回的 `x-andbot-relay` 头（verified / invalid / unsigned）记进 channel trail 的 `signature`。没回这个头的记 `not reported`。
      - 用的是 Workers 自带的 Web Crypto，不需要付费功能，也不多发请求。每次转发只多算一次 sha-256 和一次 Ed25519 签名。
    - yipeng 的 bot（bio-proxy `/ask`，即 i.and.bot 的 API）第一个核验，记录在 `Intercontext/bio/worker/live-2026-10-13-relay-sig/`：
      - 核验 tag、alg、覆盖项、时间窗、nonce 防重放、Content-Digest，再用 JWKS 里的公钥验签。结果写进响应头 `x-andbot-relay`。
      - 没签名的请求照常回答。i.and.bot 网页自己调这个 API 时不带签名，所以它仍是 L1-compat。
      - 本地用同样的签名代码测了 7 种情况，全部符合：正常、重放、没签名、改请求体、改 URL、过期、假签名。
      - 10-13 用户确认后上传。线上测试：通过中继问 yipeng，trail 记为 `verified`；直接调 API 不带签名是 `unsigned`，带假签名是 `invalid`；网页那样的提问照常回答。
    - 其他 bot：中继已经对所有转发签名。以后哪个 bot 被认领、接进来，它的主人在自己那边加核验就行，中继这边不用再改。
    - 协议：`spec/andbot-v0.md` 新增 §5.3（签名的具体参数和核验步骤），§8.4.1 加了"所有协议都签名；公开的 bot 可以只核验不拒绝，仍是 L1-compat"，§14 写进了参考实现。

102. **选人卡片没有大图时，名字贴到正文上方**（用户："没大幅图片的时候，选人卡片里没图的人名字位置太高了，容易看不到，可以调整到更靠近下方正文"）：
    - 原因：截图时页面高 900px，卡片被撑到约 836px。没有大图的卡片，名字留在顶上，正文在剩下的空间里垂直居中，中间空出一大块。
    - 改法（`deckPage`，版本 `3391826f`）：有名字、没大图的卡片加 class `nohero`。名字 `margin-top:auto`，正文紧跟在名字下面，两者作为一组在卡片里居中。有大图的卡片和不带名字的回答卡片不变。
    - 本地用 Chrome 按截图尺寸（432×900）渲染改前改后对比过；上线后 `onepager.and.bot/d/7e4889941ee4?render=1&card=0`（Pranjal Aggarwal，没有照片）已是新排版。已经发出去的卡片图片不会变，之后新生成的才是新排版。

103. **按号码区号决定回复语言；香港、澳门、台湾用繁体；新的欢迎语**（用户："能不能根据号码的区号区域回复有语言差别……中国的号码就用中文，香港的号码就用繁体中文，这个应该可以配置吧""开头就是 Hey，我是 and.bot 网络，这里有 108 位 AI 研究员，和越来越多独特的人……"）：
    - 判断规则（用户 10-14 定的："语言就是对方第一次打招呼……先按照他的区号回对应语言，然后根据他的输入来定义这个语言……香港的号……后面给你打英文，那你后面的上下文就应该回切到英文"；中继版本 `ca7f1355`）：
      - 英文的打招呼（opt-in 那句、hi、hello）本身不算语言，一律按号码区号回，不管之前聊过什么：香港号回繁体，内地号回简体，其他回英文。（最初会沿用这个号码之前的对话；用户用美国手机发 opt-in，因为之前聊的是中文，收到了中文欢迎语，所以改成只看区号，中继版本 `39d56199`。）
      - 之后看他自己写的：有中文就回中文；英文句子（有 who/what/is/the 这类词，或三个以上英文词）就回英文。
      - 看不出语言的消息（名字、链接、数字、只写两个术语）沿用他上一句看得出语言的话，但只往回看到最近一次打招呼为止；打招呼之后还没说过话，就按区号（中继版本 `e81f95bf`）。语言是代码判断的，以前的对话没有放进任何 prompt。
      - 简体还是繁体：先看他写的字，再看最近几句，最后看区号。
      - 实测（香港网页访客）："I'm in!" → 繁体欢迎语；"who is working on computer-use agents?" → 英文；"Pranjal Aggarwal" → 英文；"那他最近在做什麼？" → 繁体。
    - 区号表（`LANG_REGIONS`）：86 → zh-Hans-CN，852 → zh-Hant-HK，853 → zh-Hant-MO，886 → zh-Hant-TW。KV `lang:regions`（`{"区号": "zh-Hant-HK", …}`）可以整张替换，不用部署。
    - 简繁判断（`scriptOf`）：数只有一种写法才用的字。转换（`toHant`）：OpenCC s2tw 在 GB 2312 上逐字生成的 2,312 对，用台湾标准字形（為、說、裡），香港读者也最熟悉。
    - 只转网络自己的话（`out()`：FINDER 或没有 handle 的消息，包括欢迎语、状态提示、"更多"、道歉、WhatsApp 说明），bot 的原话从不转换。
    - bot 自己写繁体：
      - 托管的 bot 在 THIS TURN 里拿到一行 `Reads: Traditional Chinese (number from Hong Kong)`。语言规则补了一句：消息本身看不出语言时，用 Reads 里的语言。
      - 找人时每个人的推荐理由和人物卡文字，直接让模型写繁體中文。逐字转换会有"乾淨→幹淨""頭髮→頭發"这类错，所以模型能写的地方不靠转换。
      - 接入的 bot 只拿到数据，不加指令：信封 `ext.asker_lang`，聊天协议里写作 `<question from="asker" lang="zh-Hant-HK">`。
    - 卡片：繁体读者的 deck 记为 `hant: true`，页面整体转繁体。普惠体 3 的 105 Heavy（原来的粗体）根本没有繁体字形，所以繁体 deck 的粗体改用 95 ExtraBold 的子集 `fonts/puhuiti/puhuiti-700t.woff2`（12,214 个字形：原简体集、对应繁体、Big5 常用字，1.67MB，在 relink-onepager `site/` 下）。细体和常规本来就有繁体。
    - 欢迎语改成用户的原话（10-14 又改了一次，中继版本 `0fa8c175`）：三段，"Hi，这里是 and.bot 网络，有 108 位 AI 研究员，和一些独特的人。" / "你可以直接用名字、技术方向、参会地点，以及任何想知道的概念、项目、状态来聊。" / 三个点："哪里在招 agent 和强化学习的人？""谁适合带我夜游亚特兰大？""今年 NeurIPS 上下文方向有趣的论文"。用户："状态来聊，不要找人""下两个也分段放两个点，再加一个点"。一条消息发出，段落之间空一行。英文版按用户改的（中继版本 `2cb2e90c`）："Hi, this is and.bot network: 108 AI researchers and some unique minds." / "Name, topic, conference city, or any concept, project or status you're curious about."（research area 后来按用户改成 topic） / 同样三个点（and.bot 前不加 the；"some unique minds" 是用户的词）；人数还是有参会城市的人数，现在 108；成员专属的称呼和例子照旧。
    - 网页聊天可以带 `lang`（`zh-Hant-HK` 等），当作浏览器语言，以后网页可以传 `navigator.language`，现在用来测试，不碰真实号码。
    - 测试（中继版本 `cfbd6ceb`，onepager `3221951f`）：
      - 三个网页联系人发 "I'm in!"，分别是繁体、简体、英文欢迎语。
      - 香港访客用繁体找"誰在做強化學習？"，状态、开场白、"更多"都是繁体。
      - 只发 "Pranjal Aggarwal"，bot 自己用繁体回答。
      - 用粤语问"有冇人做 computer-use agent？"，推荐理由是繁体，生成的卡片图片也是繁体，粗体字形完整。

104. **网页上的手机语言随 opt-in 带给 bot，先于区号**（用户："body 本身就根据用户点击时候……拿到的号码吗？还拿不到对吧？能拿到它的系统语言吗？""我觉得可以按照网页上拿到的这个语言"）：
    - 点按钮时拿不到号码，但网页能读到手机的系统语言（`navigator.language`）。
    - 网页打开时调 `/api/optin?channel=sms|whatsapp&lang=<手机语言>`。中继用自己的 `LOOP_API_KEY` 调 LoopMessage `POST /api/v1/opt-in/generate-url/`：
      - `body` 是 `I'm in!\n\n[opt-in-code]`，`sender_type: "shared"`，外加 `lang` 字段。
      - 返回号码和预填文字，网页照原来的方式拼链接（iOS 要 `&body=`）。
      - 代码每人不同（如 `"#9QYS-!gwSa"`），里面保留我们原来的 `!gwSa`，所以消息照样路由到我们的账号。预填文字看起来和原来一样。
    - 对方发出后，LoopMessage 在 webhook 的 `parameters` 里带回 `lang`。中继把它存进这个联系人（`setLang`），之后它先于区号起作用。
    - 换算（`optinLang`）：zh-Hans → 简体；zh-Hant、zh-HK、zh-MO、zh-TW → 繁体；只有 zh → 简体；其他语言 → 英文。
    - 顺序变成：手机语言（经网页 opt-in）→ 区号 → 之后跟着本人的输入。没经过网页直接 opt-in 的人照旧按区号。
    - 网页（relink-onepager `site/index.html`，不在 git 里）要不到专属链接时，照旧用固定的 `I'm in! "!gwSa"` 和记住的号码。
    - 注意：
      - 专属代码 24 小时没用就失效。
      - 用专属链接时，号码由 LoopMessage 给，不再用"同一台设备记住第一次的号码"。
    - webhook 记录（`/debug/loop`）多了 `language`（LoopMessage 自己给的语言代码）和 `params`（带回了哪些字段）。
    - 测试（中继 `5c68e77a`）：
      - headless Chrome 以 zh-HK、en-US 打开网页，两个按钮都拿到了专属代码。
      - 中继对 zh-HK、zh-CN、en-US 分别换算成 zh-Hant-HK、zh-Hans-CN、en。
      - 真机发 opt-in 的端到端还没测。

105. **网页对话：手机上点进去铺满屏幕；一组卡片左右滑**（用户："网页示意的手机屏幕还是有点太短了，感觉手机上点击之后应该调浏览器的全屏模式，只出信息界面，并且没有用 iMessage 那种多图滑动模式，平铺的图并不好弄"）。改的是 relink-onepager `site/index.html`（不在 git 里，改前的备份在当时的临时目录）：
    - 手机（≤719px）上点对话框或输入框，聊天铺满屏幕（`.phone.full`）：手机外框、假状态栏、home 条都去掉，左上角返回键和系统返回键退出（`history.pushState`）。
    - 安卓 Chrome 同时进浏览器全屏（`requestFullscreen`，藏地址栏）。iPhone Safari 不给网页元素全屏，就铺满可见区域。
    - 键盘弹出时按 `visualViewport` 缩高，输入框留在键盘上面。
    - 页面里的手机示意框也从 80svh 加高到 88svh。
    - 同一组卡片（`/api/d/<id>/c<n>.jpg`）放进一个气泡左右滑（`.pics-row`，scroll-snap），每张占 66%，下一张露出，一直延伸到屏幕右边。同组之间不再插"…"。说明文字（如"这几位的自我介绍（左右滑）"）在下面。铺满时点卡片放大。
    - 测试：puppeteer 模拟 390×844 安卓手机。
      - 点对话后铺满 844px。
      - 问"谁在做多智能体强化学习？"，8 张卡片进了同一行，能左右滑。
      - 点返回键退出。
    - 用户 iPhone 截图后又改了两处：
      - 胶囊在输入以后停在半空，不贴着输入框。原因是 Safari 底部工具栏出来后，底部安全区变成 0，输入栏变矮，但胶囊位置只在输入框内容高度变化时才重算（ResizeObserver 不看 padding）。现在按输入栏此刻的实际位置算，屏幕、键盘、工具栏一变就重算；模拟测下来间距一直是 0。
      - 卡片上的机构放到名字下面（中继 `deckPage`：`.hd .who` 竖排，中继版本 `b575c293`）。长的机构名，比如 University of Illinois at Urbana-Champaign，原来和名字挤在一行，会超出卡片。
      - 点输入框要立刻铺满，不等发送（用户："一点输入框就应该进入这样这个全屏，而不是等发出去"）。iPhone 上焦点和键盘先到，原来要等点了发送才铺满。现在手指抬起时就进（`touchend`，移动超过 10px 算滑页面，不进），再把焦点交回输入框。模拟测：点输入框就铺满、焦点在输入框；划过对话框不进。
    - 网页对话第一条气泡保留原来的欢迎语，用户定的："网页欢迎语不变"。IM 的欢迎语已经换了。

106. **选人卡片：上面那句改成两行内的标题，放不下就当要点**（用户截图：Kavana Venkatesh 的卡片上，黑体那句写了五行。用户："真的是太 overwhelming 了……像 New Yorker 或者 Economist，或者 The Information 的标题一样，大概就是两行，最多最多两行……字体不一定要更大，不要和人的字体一样大……比下面文字大一点就好了""如果它其实就是一个要点，那不如就在下面这个直接就是一个点就好了"）：
    - 字号：从 18px/27px 粗体降到 16px/23px（要点 14px，名字 20px）。
    - 提示词（`POINTS_SYS` 的 why）：写成卡片标题，只点出这个人为什么合适这次的请求，具体，不说空话，不加句号。两行放得下：中文约 20 字，英文约 9 个词。技术名词长，只留最要紧的一个。细节交给下面的要点，不重复。
    - `headlineFits` 按字宽估算（中文 16、大写 10.5、小写和数字 8.4、空格 4.2，上限 620px，约两行）。放不下的那句当成第一个要点，上面就不放标题。生成超时、改用备用卡片时，用的是找人结果里那句长理由，也走这条。
    - 测试（中继版本 `62d5abba`）：
      - 英文 "who works on security of multi-agent systems?"：标题都在两行内，如 "Catching cascade attacks across LLM agent teams"。
      - 中文"谁在做企业 IT 运维的 agent？"：标题一行，如"MAST：企业 agent 为何失败的诊断框架"。一张超时的备用卡片，长理由降成了第一个要点。

107. **节点、每个 bot 自己的开放规则、多渠道接入**（用户："会议就是节点……bot 当然自己也是节点……对 event 节点开放什么、对一个 bot 节点开放什么，他都可以决定……也可以基于一个上下文的种类或者一个具体的文件去限制""如果它有一个 ChatGPT 可以立即接入，它有个邮箱也可以立即接入"）。完整设计和测试见 `docs/nodes-design-2026-10-15.md`。
    - 模型：
      - 活动和 bot 都是节点；一个人一个 bot。
      - 每个 bot 自己写开放规则（KV `policies`）：对谁可以是 `members`、`node:<活动>`、`bot:<handle>`、`followers`、`*`；开放什么可以是 all、summary、none、某几种材料或某几份文件。
      - 没写规则的 bot 只对同一活动的人开放，所以两个活动天然不通。
    - 执行：
      - 找人、问人、检索、目录、查资料、回答里提到的其他人，全按规则过滤。
      - 节点层（NeurIPS 城市和场次、其他活动的节点层）只给同在那个活动的人。人设卡里的 NeurIPS 场次挪到了每一轮的输入（persona v5）。
      - 只有 NeurIPS 在视野里时，提示词和原来逐字相同。
    - 入口：
      - opt-in 链接或网页带 `node`，或者发活动码（`AIE26`）就加入那个活动；
      - "关注 @handle"就加入那个 bot 的节点；
      - ChatGPT 用远程 MCP `/mcp/<key>`，地址在 `/mcp-key?node=` 领；
      - 邮件走 Worker 的 `email()`，回信给原发件人。要先开通 Email Routing，还没开。
      - 除了手机号，其他入口都是 `web-` 联系人，不走 iMessage 发送。
    - 测试节点 aie-2026：8 个成员（包括 swyx），加上 4 个开放规则的示例。隔离测试全部通过，修了两处泄漏（一条找人路径没过滤、人设卡带 NeurIPS 场次）。中继版本 `7cd26bc7`。
    - swyx 的 bot：材料是 58 份公开来源，在 `Intercontext/relink-relay/pool/agents_aie/swyx.json`。用 `PUT /admin/agent/swyx?node=aie-2026&role=organizer` 直接放进 AIE。
    - 目录生成改成每 20 条一批（中继版本 `4c83dd1b`）。一次生成 50 条以上时 JSON 会断。
    - 关注加上"开放给某个 bot 节点"的规则也测过了。

108. **活动资料库（archive）和 AI Engineer World's Fair 2026 的 20 位讲者**（用户："event 下面有一种 archive……大家演讲的 transcript""活动资料库主要还是一个 file system，是一个文件库……会对它做索引，但不做全文 chunking""先选 20 场左右的演讲作为 archive……把那些 speaker 的信息也做一下 bot"）。详见 `docs/nodes-design-2026-10-15.md` 第 8 节。
    - 资料库：
      - 是 `archive-<活动>` 这个 agent，每个文件整份存，目录就是索引（关键词、要点由模型分批生成），不切段、不做向量。
      - 回答时先看目录，需要讲具体内容就整份打开文件（`read: "file"`）。
      - 默认对所有人开放。它不是人：不进人员名单，找人时不出现。
      - 人设卡写的是"这个活动的公开资料库"。
    - 数据：World's Fair 2026 的 20 场单人演讲，文字稿约 34 万字；20 位讲者都建了 bot，放进 aie-2026。
    - 路由：提到活动名或别名并问演讲的消息，直接交给资料库；资料库只附提问人能问到的讲者 @handle。
    - 中继版本 `e10437a3`。

109. **活动范围开关、卡片只给完全开放的人、AI Engineer 上海 2026 节点、并发写入修复**。详见 `docs/nodes-design-2026-10-15.md` 第 9、10 节。
    - 范围（用户："我只加入了 AIE 上海这个 node，怎么控制……不要检索到另一个还没连入进来的人或 node 的信息？"）：
      - 所有读取都先经过 `reachFor`，只在这个提问人的范围里进行。
      - 新加 `node:<id>.scope = "node"`：只从这类活动进来的人，"对所有人开放"的规则和其他活动的公开资料库对他不生效。
      - 卡片配图来自全部图库，所以只给对提问人完全开放的人。
    - 上海节点：
      - 数据取自官网的讲者数据，22 位讲者加 2 位组织者都建了 bot；
      - 资料库里是 21 场演讲的题目和摘要；
      - 活动码 `AIESH26`，范围 `node`。
    - 并发：名单、成员表、节点层的修改都改为经同一个 Durable Object（`_registry`）排队执行。并行建 bot 时丢的 5 条已经补回。
    - 中继版本 `bb0e5027`。

110. **用哪个链接进哪个网络；单独的聊天页；单位字段改短**（用户："没有说明的话，发了信息会连到哪个节点？""是我们给他的那个里面就带一个码……就用那个来判断他是进哪个网络""那个切换可能不是用户能切换的，得是我发出去的时候就配置好的"）：
    - 没有指定活动时进来的人：按 NeurIPS（默认节点）看待。
    - 修了一个问题：新用户先说过话再发活动码，会被当成 NeurIPS 老成员。
      - 现在每个联系人记下第一次来的时间（`since`）。只有 10-15 之前就有对话的号码才算 NeurIPS 成员。
      - 新用户发了上海的码，就只在上海。
    - 活动码可以放进 opt-in 那句话里：`I'm in! AIESH26 "#xxxx-!gwSa"`。中继在打招呼的消息里认出活动码，就把人加进那个活动。
      - `/optin?code=` 生成的预填消息会带上这个码。
      - 公开接口 `GET /code/<CODE>` 返回码对应的活动名。
    - 单独的聊天页（`relink-onepager/chat-site/index.html`，还没部署，等域名）：
      - 整页是手机上的 iMessage 界面。第一条消息末尾写"也可以在 iMessage 或 WhatsApp 上直接找我"，下面跟两个小按钮（用户："直接做在第一条消息下面……这两个按钮不用做得那么宽"）。
      - 活动由发出去的链接决定：`?c=<活动码>`，不带就是 NeurIPS；第一次带码进来后会记住。用户不能切换。
      - 页面里提问就问这个活动的网络；两个按钮的预填消息带这个活动的码。
      - 每个活动各自一段对话。
      - 本地预览：`node serve-chat.mjs`（端口 8792，`/api` 转到线上）。
      - 10-16 上线到 **lab.and.bot**：
        - Worker `andbot-lab`，目录 `relink-onepager/chat-site`（`site/index.html`、`worker.js`、`wrangler.toml`），不在 git 里。
        - `/api/*` 和 `/d/*` 转给中继。
        - 不带参数打开会 302 到 `?c=AIESH26`，进 AI Engineer 上海。用户："帮我配 lab.and.bot 这个域名吧，是 AIE 的带参数"。
      - 顶部仿照 Messages：左边返回箭头，右边电话和视频图标（只是装饰）。名字下面不显示活动名。头像是 🐙，苹果设备上显示苹果的 3D 章鱼。用户："把 iMessage 本身的拨打电话、拨打视频那些 icon 放上""把头像换成……章鱼，3D 的"。
    - 单位字段：
      - 收集材料的子任务把核验说明写进了单位，长到 500 多字，找人列表原样显示。
      - 44 个新 bot 的单位改成官方的"职位, 公司"。
      - 原来的长说明存成 `affiliation_note`，只进 bot 自己的人设（WHO YOU ARE），名单里不显示。
      - 新接口 `PATCH /admin/profile/<h>`。
    - 中继版本 `aad10082`。

测试（`/debug/sim`，测试联系人 `web-test-mt1…5`）：复现了截图里的对话（因果 AI → Loka 爱好 → 什么是 casual ai → 对啊就是问这个 → 他明明是男生啊 → 那他最近在做什么），六句都落在 @lokali，纠正后用「他」；数字选人、「更多」、对话中途换新找人、英文提问都正常。

**已知运营问题（非代码）**：在 LoopMessage Sandbox 联系人列表里的号码，所有回复都被改走 Sandbox 发信号（+1 737-429-4452），并受 24 小时窗口限制；窗口过期后 `/message/send/` 返回 400（code 200，"24h sandbox message window limit exceeded"）。要测共享号码，需先把号码移出 Sandbox 列表再重新 opt-in。

111. **网页里的卡片图：下完一张再显示一张，网页 2 倍、iMessage 3 倍**（10-16。用户："图片渲染出现得特别缓慢……经常是没渲染好、只渲染了一半就直接出来了""你下好了一张就下一张呗，先放个浅色占位也行……别渲染出一半""网页用 2 倍，iMessage 用 3 倍吧"）。
   - 实测（8 张卡的一组）：渲染共 10 秒，主要花在截图上（每张 2–6 秒，同一个浏览器里排队）；每张 1200×2598、180–350 KB，8 张约 1.9 MB。服务端截图前已经等字体和图片加载好，"半张图"是网页一拿到地址就插进对话、浏览器边下边画造成的。Browser Rendering 没有碰到限制（上限 200 个会话，当时只开着 1 个）。
   - card-render：`cards(id, scale = 3)`，`scale` 为 2 时按 2 倍截图、JPEG 质量 84，其他情况照旧 3 倍、质量 90。改前改后的线上代码和 `upload.sh` 在 `card-render/live-2026-10-16/`（只换代码，绑定不动）。
   - relay：两处 `this.env.RENDER.cards(id)` 改成 `cards(id, contact.startsWith("web-") ? 2 : 3)`。网页联系人拿 800×1732 的图，同一题实测 8 张共 939 KB（原来约 1.9 MB）；iMessage 不变。
   - 网页（lab `chat-site/site/index.html` 和 onepager `site/index.html`）：新增 `loadPic`，图片先显示成卡片比例（400/866，个人照片 1/1）的浅灰占位，整张下载并解码完才换上去，淡入 0.25 秒；所有图片排成一个队列一张一张下载。还在占位的图点了不放大。限速约 300 KB/s 实测：8 张依次完整出现，大约每 1.2 秒一张，占位和成图同高，对话不跳。
   - 没做边缘缓存：每组卡片只给一个人看一次，浏览器自己会缓存，CDN 缓存几乎不会命中。

113. **飞书里发云文档链接，读成本人的材料**（10-28，未部署；112 留给飞书/企业微信渠道本身。用户："在飞书里是可以接受直接写飞书文档进来的"）：
   - 中继 `feishuWebhook`：任何消息类型里出现 feishu.cn / larksuite.com / larkoffice.com 的 docx、wiki 链接（最多 5 个），就交给新的 `feishuDocIngest`，不再走普通对话；链接之外还有 30 字以上的话，读完再照常排一轮对话。
   - `feishuDocRead`：wiki 先用 `/wiki/v2/spaces/get_node` 换成真正的文档，只读 docx（`/docx/v1/documents/:id` 取标题，`/raw_content` 取正文）。表格、多维表格、旧版文档回一句"导出成 PDF 或 Word 再发"。
   - 读到的文字经服务绑定 `JOIN` 发到 andbot-join 新接口 `POST /join/api/im/text`（请求头 `x-claim-key` = `JOIN_CLAIM_KEY`），进这个联系人自己的草稿；没有就新建，KV `imdraft:<contact>` 记着，7 天和草稿一起过期。回一句"读到了《标题》，约 N 字，已放进你的资料"。
   - 没权限（400/403/404 或 1770032、1770002、131006 等）只回一句：在文档「…」→「更多」→「添加文档应用」里加上应用（名字取 `FEISHU_APP_NAME`，默认 AIEsh Network），不绕过。
   - 要开的权限：`docx:document:readonly`、`wiki:wiki:readonly`，发新版本。新变量可选 `FEISHU_APP_NAME`。备份 `index.prev183.js`（= 改之前的 prev182）；andbot-join 备份 `join/worker.prev-feishudoc.js`。两边 `wrangler deploy --dry-run` 都过了；真实文档、外部租户的文档都没测过。

## 还没做
- 陈宇森的手机号还没登记（拿到后：`wrangler kv key put --namespace-id 17ecd0d6f90d44919d0036ce2a53e9c6 --remote owner:<号码> chenyusen`）。
- interest 实验的结果还没导入 `dir:extra`（本机没有那一轮的数据）。

## 合并时注意
- bundle 是 esbuild 产物，`live.patch` 里的行号对不上源码，按上面清单逐条对着源码改。
- 部署用的 `wrangler.toml` 是从线上设置反推的（AI、`BIO_LLM` → `bio-proxy#LLM`、DO `CONTACT`/`PERSON`、KV `RL`）；以源码仓库里的为准。
- secrets（`LOOP_API_KEY`、`OPENROUTER_API_KEY`、`TEST_KEY`、`WEBHOOK_SECRET`）没动，部署后确认过仍在。
- 10-13 新增 secret `RELAY_SIG_KEY`（中继签名私钥，§101）。从源码部署时要保留它，否则转发不再签名，`/.well-known/jwks.json` 也会变空。

113b. **113 已上线，读不了的文档转给云端浏览器**（10-28，中继 e529bbab + andbot-join 3cb98093，备份 index.prev184.js）：应用打不开的文档（多半是别的组织的）不再只回"添加文档应用"，而是把链接交给 andbot-join `/join/api/im/text {links}`；文档公开的话，云端浏览器按访客身份读，并把同一知识库里的文档一起读进来，回复里会说明。飞书后台还要开 `docx:document:readonly` 和 `wiki:wiki:readonly` 两个权限。
