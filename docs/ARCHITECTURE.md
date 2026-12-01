# and.bot / Intercontext 架构总览

项目按三个产品职责组织，基础设施由三者共用。职责与部署单元可以不同。例如匹配和个人资料共用 Relay，但各自管理自己的规则和状态。线上版本以发布记录为准。

## 改一个需求，从哪里下手

| 职责 | 入口和代码 | 状态与调用边界 |
|---|---|---|
| **Instant** · 用户通过什么渠道进来，结果怎样发回 | Relay 的 `instant/dingtalk*.js`、`instant/feishu*.js`、`instant/email.js`、`instant/wxkf*.js`、`instant/card-pages.js`；普通网页和其他聊天入口沿 `live/index.js` 的路由定位。Join 和活动页面分别在 `andbot-join/site/`、`relink-onepager/`。 | 渠道模块负责验签、解包、转交和回执。每个联系人的会话、历史与待发送消息由 `ContactThread` 管理。`instant/receipts.js` 根据已拿到的工具结果补答。 |
| **a Network** · 哪些人可以互相发现，怎样建立连接 | Relay 的 `network/scope.js` 管活动可见范围，`network/discovery.js` 组织找人请求，`network/ranking.js` 管排序，`match.js` 组织匹配。`network/connection.js` 管双方连接，`network/presence.js` 和 `network/event-room.js` 管活动参与和房间调度，管理接口在 `network/event-room-routes.js`。 | 成员资格约束候选集。双方的同意和撤销通过原有成对对象处理，渠道只负责展示和传递操作。 |
| **Context Container** · 一个人的材料从哪里来，谁能看，怎样回答 | Join 的 `material-reader.js` 读取材料，`Draft` 与 `reader-queue.js` 管草稿和任务。Relay 的 `context/source-routes.js` 接资料管理请求，`context/sources.js` 读写源文，`context/retrieval.js` 检索，`context/answer.js` 生成回答。 | Join 通过 Relay 接口交付材料。`context/person-agent.js` 中的 `PersonAgent` 持有个人资料与访问规则，检索按调用者权限筛选，再交给模型。跨渠道身份由 `IdentityRegistry` 管理。见[跨入口绑定](BOT-BINDING.md)。 |
| **Infra** · 模型、存储、定时、日历和发布 | Relay 的 `model-client.js`、`worker-runtime.js`、`scheduled.js`；Bio 的 `model-gateway.ts`、`retrieval.ts`；卡片渲染在 `card-render/`。Connect 的 `connect-service.js` 提供日历接口，`vault.js` 保存日历连接，`meeting-store.js` 管理一个参与者的会面记录和对应的占时与预约，`access.js` 处理访问码和订阅。 | Relay 经 `BIO_LLM` 调模型，经 `CONNECT` 调日历，经 `RENDER` 渲染卡片。Connect 经 Relay 的 `AgendaHook` 送回通知。发布目标与绑定见[目标清单](../scripts/cloudflare/targets.json)。 |

每段会话的原始记录由 `ContactThread` 持有，`instant/thread-memory.js` 在该联系人的 SQLite 表中读写消息与提及人物的关系。对话中的回忆与可供他人查询的个人资料有不同的授权范围。

IM 个别测试码由生产 Relay 的 `_im-test-codes`（复用 `ContactThread` 绑定）管理。首次写入读取已有 KV `testcodes`；之后签发、撤销与 IM 入测校验以对象内的记录为准，成功的写入同步更新原 KV 键供旧版读取。发布不会改写数据；首次管理写入会在对象内原子备份旧列表与保存写入意图，再更新 KV。备份不通过 HTTP 或 RPC 返回。不再手工改这个 KV 键。同步出错返回 503，新版立即拒绝待同步的撤销码、暂不接受未同步的新码；再次执行写操作前会恢复同步，签发接口可传 `Idempotency-Key`（16–128 位字母、数字、下划线或连字符）：同一次签发复用唯一的键，完成后 24 小时内重试返回原码；若未传键且响应不明，先查列表再重试。若发生同步失败，回切旧版前先在新版重试写操作并核对 KV。撤销个人码只阻止新入测，不清除已经入测的联系人状态。staging 的管理端 IM 测试发送需由生产明确确认实际目的地还在测试，查询失败不发送。网页联系人只发到已确认的私聊：Loop 私人收件地址、与入测身份一致的微信客服或钉钉私聊，以及已收到过可信私聊消息的飞书会话。没有飞书私聊记录的旧会话需先发一条消息。新版 staging 遇到尚未切换的对象时，不走旧的发送接口；普通定时推送仍走原兼容路径。微信客服遇到旧生产返回且缺少明确的 API 地址时，staging 暂停发送，直到生产返回带版本的渠道配置；未确认的配置最多缓存 5 秒。

开启 `A2A_CONTEXT` 的调用者通过公共 A2A 入口询问外接 A2A Agent 时，自己的 `ContactThread` 保存续聊状态。每个联系人最多保留 16 段会话，距上一次成功答复超过 24 小时后重新开始。中继优先使用对端签发的会话 ID；对端没有签发时，后续问题可带上最近四轮对话。更换密钥、收件 Agent、端点或开放范围会隔离前文，重置联系人会清理本地记录，并为之后发往对端的消息生成新的投递 ID。每段会话保存最近四个有消息 ID 的投递回执，共用 32 KiB 的回复缓存。同一消息重试能取回原回复和回复 ID，超出缓存预算的回执会返回已投递提示。外接 Agent 失败时，托管 Agent 在同一次会话调用中生成备用答复。该答复沿用同一套回执，重试时保留原回复 ID 和来源，下一次发往外接 Agent 的对话历史只包含它参与的轮次。

人物索引以 D1 中的资料和开放范围为准。批量导入逐人返回结果，只有显式提交空数组才会清空这个人的提取条目，本人手写的内容会保留。导入先准备本次所需的新向量，并补算缺失的旧向量。模型计算成功后才一起提交成员状态、资料和全文索引，期间本人确认加入或退出时优先采用本人的决定。

撤回资料时，Relay 在同一批 D1 写入中删除资料和全文记录，并保存待删的向量 ID。向量服务接受删除后，Relay 清除待删记录。失败的删除会在同一人的下一次资料写入或撤回时重试。已有条目保留原 ID，撤回后重新添加会分配新 ID，因此迟到的向量删除只作用于旧条目。按来源撤回时，Relay 更换资料版本。整份撤回后，向量清理完成即移除该人物的版本记录，重新添加会获得新版本。抽取端在读来源前为该人物取得版本，随结果返回 `sourceRevision`。导入事务核对同一版本，撤回前生成的结果和缺少版本的旧抽取文件都需要重新抽取。未绑定人物索引的环境仍可预览抽取结果。直接编写的管理端条目仍支持原有格式。向量写入后按 D1 中的当前入网状态和可见性校正，旧清理回执只能确认它读到的清理批次。确认加入或退出时，D1 同时登记待同步的向量。首次读取和后续定时任务按最新状态校正，看到目标命名空间后才清除记录。定时任务每次最多处理 20 条。

## Relay 怎样接线

`relink-relay/live/index.js` 是已配置的生产入口，负责选择处理路径、连接依赖和导出持久对象类。跟踪问题时，从入口沿导入找到上表中的模块。领域模块只接收需要的能力，不能反向导入入口。

HTTP 路由逐模块迁移到显式定义：`context/source-routes.js` 管资料管理接口，`agent-http-routes.js` 管人物卡片、个人 A2A 调用及管理端人物接口，`instant/http-routes.js` 管聊天、会话查询与渠道回调入口。`mcp-http-routes.js` 管连接器入口，`identity-web.js` 管网页身份，`network/event-room-routes.js` 与 `network/admin-http-routes.js` 管活动房间和活动管理，`ops-http-routes.js` 管运维页面、数据和快照。每条定义包含稳定接口名、方法、匹配函数、鉴权策略及处理函数；`http-routing.js` 将同一次匹配结果交给鉴权和业务处理，并保存请求级接口信息。`observability.js` 直接读取该信息，人物别名和 `/relay` 入口别名不会产生另一套告警规则。公开材料在 `public-http-routes.js`，投票在 `network/talk-http-routes.js`，其余管理及调试入口在 `admin*-http-routes.js` 与 `debug-http-routes.js`。入口保留环境准备、主机规则、模块分发及未匹配兜底；未选中接口时只记 `/other`，不维护另一份 URL 告警规则。迁移范围、兼容边界与验证方法见 [Relay HTTP 路由](RELAY-HTTP-ROUTING.md)。

```mermaid
flowchart LR
  Channel[Instant 渠道] --> Thread[ContactThread 会话]
  Thread -->|找人或连接| Network[a Network]
  Thread -->|分享投票、评论和卡片记录| Talk["network/talk-room.js · 每场分享一个对象"]
  Thread -->|问个人资料| Person[Context Container · PersonAgent]
  Join[Join · Draft 和材料读取] -->|提交材料| Person
  Network -->|读取可见资料| Person
  Person -->|检索与生成| Bio[Bio 模型网关]
  Thread -->|日历| Connect[Connect · Vault]
  Thread -->|发送结果| Channel
  Thread -->|聊天议程| Agenda["instant/agenda-view.js · 按半天和会场排版"]
  Agenda -->|文本或卡片| Channel
  Thread -->|网页分段回复| WebStream[instant/web-chat-stream.js]
  WebStream -->|断线后由原联系人对象保存回复，WEB_MISSED_PERSON 打开时存本人待收箱| Thread
  WebStream -->|这一轮进行中的标记 web:turn，/held 据此返回 busy| WebTurn[instant/web-turn.js]
```

`ContactThread.inbound` 的对话编排、HTTP 模块分发及主机/环境边界仍在 `index.js`。`PersonAgent` 在上下文模块中定义，由生产入口以原名导出。修改这些路径时，保留原请求顺序、授权、对象名称和存储键。针对涉及的职责增加直接测试，再从原入口验证同一行为。各模块的发布配置也须覆盖本地测试运行的导入链。

## 按改动选择测试

使用 Node 24，按[工作流](../.github/workflows/cloudflare.yml)安装锁定的依赖。在根目录运行 `npm test` 可执行发布、身份和网页三组回归。`npm run cloudflare:check` 对目标做本地试构建，之后运行 `npm run typecheck:bio` 检查 Bio 的类型。

| 改动 | 本地验证入口 | 检查什么 |
|---|---|---|
| 推荐、匹配 | `node --test tests/deployment/match.test.mjs` | 给定成员和偏好，检查选中的人、去重和发送结果。 |
| 身份绑定、跨渠道恢复 | `npm run test:identity` | 包含本地 Worker 运行时，可检查重复绑定、并发和重启后的归属。外部渠道由测试替代。 |
| 投票、断线回复、个人资料或日历连接的版本兼容 | `node tests/compat/worker-upgrade.mjs /path/to/old-checkout` | 参数是旧版仓库目录。脚本用虚构投票、聊天、资料和日历，在同一份临时 SQLite 数据上依次启动旧版、新版、旧版，检查旧数据可读，以及新版写入、撤销权限后回切的结果。 |
| 网页、草稿、材料读取 | `npm run test:web`；改读取队列另跑 `node --test andbot-join/test/reader-queue.test.mjs` | 页面显示与服务端状态是否一致，读取失败或繁忙后任务能否继续。自动验收草稿 HTTP、持久化与恢复时运行 `npm --prefix andbot-join run test:workerd`；需要浏览器手工联调时，仍可使用 Join 的本地 HTTP 服务。 |
| 日历和活动合并 | `node --test instagent-connect/test/connect.test.mjs` | 同一活动来自两处时只出现一次，保留正确的时区和空闲时段。 |
| Relay 新增导入、发布配置 | `node --test tests/deployment/relay-globs.test.mjs`；构建指定目标用 `node scripts/cloudflare/release.mjs check --targets relink-relay` | 前者从真实入口检查导入环以及生产、预发、harness 和 test 四份模块清单。后者验证目标能否构建。 |

测试交付示例：改「同一日程去重」时，用两份来自不同来源、指向同一活动的记录，检查合并后只显示一条；再用时间相近的两个不同活动，检查两条都保留。若改动还涉及聊天通知，再从 Relay 入口检查通知的收件人和显示内容。

and.bot 是一张"人的网络"：每个人有一个自己的 bot，bot 读过这个人公开的材料。别人可以在各种聊天应用里问它，可以找人，也可以通过它和本人搭上话。
下面沿用历史流程图的四个编号，方便从具体业务动作追到代码。它们横跨上表的产品职责。

| # | 模块 | 一句话 | 主要代码 |
|---|---|---|---|
| ① | 消息中继 | 各聊天应用进来的消息，按联系人排好队，处理完从原渠道发回去；也负责人与人之间的转达 | `ContactThread`、各渠道 webhook |
| ② | 搜索与生成 | 判断这句话要干什么，然后找人、让某个人的 bot 回答，或者生成卡片 | `decide`、`find`、`PersonAgent.ask` |
| ③ | 网页解析 | 把一个人放进来的链接、文件、导出包读成文字，只留和本人有关的 | `andbot-join`（lab.and.bot/join）、中继里的 `pageText` 等 |
| ④ | 个人上下文 | 每个人一个独立存储：材料切片和向量、目录、语气、人物卡、开放规则 | `PersonAgent`、KV 目录 `dir:*` |

---

## 总图

```mermaid
flowchart LR
  subgraph IN["① 渠道"]
    LOOP["iMessage / WhatsApp<br/>LoopMessage → /loop"]
    FS["飞书 /feishu"]
    WC["企业微信智能机器人<br/>长连接"]
    KF["微信客服 /wxkf<br/>relay.digiturbo.cn"]
    WEB["网页 /chat"]
    MAIL["Email"]
    AG["MCP / A2A"]
  end

  IN --> CT["ContactThread（DO）<br/>每个联系人一条线程<br/>排队 · 历史 · 发送"]
  CT --> DEC{"decide<br/>Jev 先判，<br/>拿不准再问路由模型"}

  DEC -->|"find：找人"| FIND["find()<br/>② 搜索"]
  DEC -->|"agent / agents：问某人"| ASK["PersonAgent.ask<br/>② 生成"]
  DEC -->|"archive：问活动议程"| ARC["活动档案"]
  DEC -->|"knock / 回 / 联系方式"| CONN["人与人连接<br/>conn*"]

  FIND --> PA[("④ PersonAgent（DO）<br/>每人一个")]
  ASK --> PA
  FIND --> DIR[("KV 目录快照 / dir:extra")]
  CONN --> CT2["对方的 ContactThread"]

  JOIN["③ andbot-join<br/>lab.and.bot/join"] -->|"建 bot：ingest → catalog → style → cards"| PA
  JOIN --> DIR

  FIND & ASK --> LLM["bio-proxy（api.and.bot）<br/>LLM 网关：chat / chatStream / decide"]
  FIND & ASK --> WAI["Workers AI<br/>embedding · rerank · 改写"]
  FIND --> CR["card-render<br/>人物卡图片"]

  CT -->|"回复"| IN
```

### 部署单元

| Worker | 域名 / 入口 | 作用 | 代码在哪 |
|---|---|---|---|
| `relink-relay` | relay.and.bot、relay.digiturbo.cn（Cloudflare for SaaS） | 模块 ①②④ 共用服务。持久对象（Durable Object）包括会话 `ContactThread`、个人材料 `PersonAgent`、身份 `IdentityRegistry` 和计数 `RateCount` | 发布清单选用 `relink-relay/live/wrangler.toml`，入口为同目录的 `index.js`；`relink-relay/src/` 有独立的 TypeScript 入口 |
| `andbot-join` | lab.and.bot/join | 模块 ③：opt-in 页、读取队列、建 bot | 本仓库 `andbot-join/`，说明见其中的 README |
| `bio-proxy` | api.and.bot | LLM 网关（多模型、流式、Jev Decisions），也是 i.and.bot 个人页的后端 | 本仓库 `bio/worker/` |
| `card-render` | 只有服务绑定 `RENDER` | 把人物卡渲染成图片 | 本仓库 `card-render/` |
| `instagent-connect` | Relay 的 `CONNECT` 绑定与日历授权、订阅链接 | 管理个人日历、授权链接、会面和通知 | `instagent-connect/worker.js` 导出 `Connect` 和 `Vault` |
| `imsg-bridge` | — | 早期 i.and.bot 的 iMessage 桥（LoopMessage → api.and.bot/ask），与中继分开 | 本仓库 `imsg-bridge/` |
| `mcp-server` | 本地 stdio | 把 i.and.bot 的资料和问答作为 MCP 工具 | 本仓库 `mcp-server/` |

中继通过服务绑定访问模型网关（`BIO_LLM`）、卡片渲染（`RENDER`）、材料读取（`JOIN`）、日历（`CONNECT`）和 Workers AI（`AI`）。共享目录使用 KV `RL`。定时任务由 `scheduled.js` 按环境配置调度。

### 站点、协议与活动接入目录

这些目录已纳入本仓库，与上面的业务 Worker 一起维护：

| 目录 | 归属与边界 |
|---|---|
| `relink-onepager/` | 站点与入口网关：根目录 `worker.js` 提供静态站点并向 `relink-relay` 转发接口；`aie-site/`、`chat-site/`、`deck/`、`tool-forms/`、`lab-vercel/`、`relink-gate/` 分别保存活动页、聊天入口及相关站点代码。各子项目的发布方式以其配置和部署说明为准 |
| `relink/` | Relink 协议、参考服务与 agent 实现，含 `spec/`、`src/`、`test/`、实验资料和 `docs/`；原独立仓库内容从 2026-10-30 起以本仓库目录为准，不与 `relink-relay/` 混作同一个部署入口 |
| `aie-shanghai/` | AIE 上海活动接入与交付资料；`wecom-kf-bridge/` 为微信客服桥接服务，其他接入说明、合同和图片按活动资料维护 |

`relink/docs/`、站点中的报告以及历史 bundle 记录可用于追溯设计和变更，不能单独证明当前线上行为，也不应自动成为发布输入。

GitHub `main` 分支流水线的明确目录映射、资源配置与验证要求见 [部署说明](DEPLOYMENT.md)。发布输入以本仓库纳管的目录和工作流配置为准；是否已在 `main` 启用并完成部署，需查看实际运行记录。

---

## ① 消息中继：往各个应用的转发

**职责：**收消息、认人、按顺序处理、从原渠道回复，不丢也不重复；在两个人之间转达请求和消息。

```mermaid
sequenceDiagram
  participant App as 聊天应用
  participant WH as 渠道入口（/loop /feishu /wxkf …）
  participant CT as ContactThread（联系人|enam）
  participant D as decide + 处理
  participant OUT as 渠道发送（imSend / Loop / 邮件）

  App->>WH: 新消息（各家签名 / 加密）
  WH->>WH: 验签、解密、去重，马上回 200
  WH->>CT: enqueue（waitUntil 里做）
  CT->>CT: alarm 按顺序取出；崩了用 recover 补
  CT->>D: inbound → decide
  D-->>CT: 分段文字 / 卡片 / 图片
  CT->>OUT: outbox → sendOrdered
  OUT->>App: 按渠道格式发出
```

**线程：**每个联系人对应一个 `ContactThread` 实例，名字是 `<联系人>|enam`。网页、飞书、微信客服的联系人用 `web-…` 这类内部号。两人之间的连接状态存在 `conn|a|b` 这个实例里。

**渠道**（入口函数 → 发送方式）：

| 渠道 | 入口 | 发送 | 特别之处 |
|---|---|---|---|
| iMessage / WhatsApp | `/loop` → `loopWebhook` | LoopMessage API | 号码池；KV `loop:recent` 记最近到达（`/debug/loop`） |
| 飞书 | `/feishu` → `feishuWebhook` | `feishuOutbox` / `feishuStream` | 流式卡片、表情回应（`feishuReact`）、飞书文档链接会被读进资料 |
| 企业微信智能机器人 | DO 里的长连接：`wecomStart` / `wecomTick` / `wecomFrame` | `wecomSend` | WebSocket 由 alarm 保活 |
| 微信客服 | `/wxkf` → `wxkfWebhook` → `wxkfPull`（`kf/sync_msg`） | `wxkfSend`（`kf/send_msg`） | 回调必须是备案域名，所以走 relay.digiturbo.cn（SaaS）。48 小时内最多 5 条，所以每轮合成一条发；`enter_session` 带的 `scene_param` 就是活动码 |
| 网页 | `/chat` → `publicChat` | 流式响应 | 模拟和测试都走这里 |
| Email | `email()` → `emailIn` | Email Routing | 解析 MIME，只取新写的部分（`newWords`） |
| MCP / A2A | `mcpHandle`、`a2a`、`/.well-known/agent-card.json` | 同步返回 | ChatGPT 等 agent 以 `web-` 联系人身份接入 |

**人与人连接（knock）：**
`connKnockSend` → 对方收到请求卡 → `connAnswer` 接收或拒绝 → 接收后进入 open 状态，用"回：…"互相转达（`connTell`）→ 双方同意后交换联系方式（`connShare`）。另外支持撤回、结束、屏蔽。

几条原则：
- 拒绝是静默的，请求方只会看到"还没接收"。
- 对方离线时消息先放进 `conn:inbox`，等对方下次发言再一起给（`connwait`）。
- 每天发出的请求数有上限，请求附言里的电话和邮箱会被遮掉。
- 各人的 bot 看不到请求和消息的状态，也不会说出来。

**定时和限流：**cron 每分钟跑一次 `talkCron`：每场分享开始时推卡片，并汇总投票和评论。`hourly` 是按小时计的限流（MCP、邮件、发码）。连接请求送不到时记进 `connwait`，等对方下次发言再一起给。

**代码位置**　会话排队和恢复见 `ContactThread.enqueue`、`alarm` 和 `recover`。发送与接收飞书、钉钉和邮件见 `instant/feishu*.js`、`instant/dingtalk*.js` 和 `instant/email.js`。微信客服的回调、拉取与投递见 `instant/wxkf-webhook.js` 和 `instant/wxkf.js`。Loop 和网页聊天从 `index.js` 的 `loopWebhook` 与 `publicChat` 追踪。

---

## ② 搜索与生成

**职责：**弄清这句话要什么，再从网络里找人或让某个人的 bot 回答，生成文字和卡片。

### 路由

`ContactThread.decide`：
1. 打招呼、opt-in 那句话，直接回应，不搜索。
2. 提到某个活动的名字、又问到分享的，走活动档案（`archive`）。
3. 其余的先问 **Jev**：`jevRoute` 通过 `BIO_LLM.decide`（`typesafe/jev-1.13`）判断，约 0.2 秒。Jev 有把握、而且不需要写内容时，直接采用它的结果。
4. Jev 拿不准的，交给路由模型（`routerModel`）。

路由结果主要有：`find`（找人）、`agent`（问某个人）、`agents`（问几个人）、`reply`（直接回）、`archive`，还有连接相关的命令。
用户只回一个序号或名字（"2"、"第三个"）时，用 `jevPick` 解析成要介绍的那个人。

### 找人：`find()`

```mermaid
flowchart TB
  Q["请求"] --> V["embedding（qwen3-embedding-0.6b）<br/>可选 expandNeed 扩写（默认关）"]
  V --> S["和目录快照里每个人的资料向量比余弦<br/>只算提问者能看到的人（reach / grants）"]
  S --> SL["前 FIND_CAP（默认 70）人入围"]
  SL --> EV["每人的 PersonAgent.evidence：<br/>取最相关的 4 段材料（按开放规则过滤）"]
  EV --> PK["挑选模型读证据 + dir:extra（在找什么、常驻地）<br/>边写边吐 JSON，一个人完整了就先发"]
  PK --> CARD["makeCards / pickFigures → card-render<br/>人物卡（只发给人，不发给 agent）"]
  PK --> OUT["文字结果，按渠道分段发出"]
```

### 问某个人：`PersonAgent.ask`

```mermaid
flowchart LR
  Q2["问题 + 最近几轮"] --> RW["rewriteQuery<br/>改写成英文 + 关键词<br/>（llama-4-scout）"]
  RW --> RT["retrieve：向量 + 关键词打分<br/>→ bge-reranker 重排<br/>只在开放的材料里找"]
  RT --> SYS["turnSystem：persona + style（语气卡）<br/>+ 主人的说明 + 材料规则"]
  SYS --> GEN["llmStream（BIO_LLM.chatStream）<br/>回答被截断时用 resumeText 接着写"]
```

- 一句话提到几个人时，用 `crossContext`（`context/ask-person.js`）把相关几个人的材料放进同一个上下文；发给对方自有服务时，`pairwise` 生成提问人的化名。
- 原则：中继只负责把对的上下文送到；说话风格是每个 bot 自己的。所以不用模板，不替 bot 写固定句子，也不用 max_tokens 去卡长度。

**代码位置：**`decide`、`jevRoute` / `jevPick` / `jevTopic`、`find`、`expandNeed`、`makeCards` / `pickFigures` / `makeCharacter`、`askPerson`（`context/ask-person.js`，自有服务那一段由入口的 `askEndpoint` / `channelAsk` 负责）、`PersonAgent.ask` / `retrieve` / `evidence`、`llm` / `llmStream` / `resumeText`、顶部的 `embedAs` / `rewriteQuery` / `rerank`。模型网关在本仓库 `bio/worker/src/index.ts`（`LLM` entrypoint）。

---

## ③ 网页解析：读不同的网页

**职责：**把一个人给的东西（文字、文件夹、链接、各平台导出包、截图）读成干净的文字。只留"这是本人的，或者是讲本人的"那部分。读不到就记下来，不绕过。

```mermaid
flowchart TB
  IN3["lab.and.bot/join?c=活动码<br/>文字 · 文件夹 · 链接 · 导出包 · 截图"] --> KIND{"是什么"}
  KIND -->|文件| MD["Workers AI toMarkdown"]
  KIND -->|LinkedIn / X / IG 导出包| EXP["exports.js<br/>只读本人资料和帖子，不读私信和联系人"]
  KIND -->|截图| VIS["vision.js：Claude 逐字读"]
  KIND -->|个人网站| SITE["首页 + 站内最多 12 页 + RSS 最近 12 篇"]
  KIND -->|YouTube / Spotify / 小宇宙 / 即刻 / Bonjour| SRC["sources.js：oEmbed / RSS / JSON-LD"]
  KIND -->|要登录的平台主页<br/>LinkedIn · X · IG · 小红书 · 微博 · 知乎 · B站 …| Q["sites.js 认主页 → 读取队列"]
  Q --> CF["reader-cf.js：Browser Rendering<br/>READER_COOKIES，每 5 分钟最多 3 页"]
  Q -->|遇到验证就暂停 12 小时| LOC["reader-local：本机 Tabbit"]
  KIND -->|公开飞书文档| FSD["滚到底收 block 文字 + 同库目录"]
  SITE & SRC & CF & LOC & FSD --> UND["understand / keepIfTheirs<br/>先理解再保留：这页是本人的什么，依据哪句原话"]
  MD & EXP & VIS & UND --> R2[("R2 andbot-join + Draft DO")]
  UND -.->|读不到| MISS["_misses 记录，留给运营处理"]
```

中继里也有几条读取路径，用在聊天中途补资料或临时查：
- `pageText`：普通网页转文字。
- `githubRepoText`：README + 目录结构。
- `bioRead`：个人页链接。
- `feishuDocRead` / `feishuDocIngest`：聊天里发来的飞书文档。
- `PersonAgent.lookup`：回答时现查。

**离线批量**（活动讲者等）：本仓库 `relink-relay/pool/`：
- `build_pool.py`、`enrich_pool.py`、`social_pool.py`、`pull_xdeep.py`、`bsky_search.py`、`merge_linkedin.py`：收集和补全公开资料。
- `build_speaker.py`：把讲者建成 bot，按和 join 同样的步骤。
- 产物在 `agents*/`、`aie_shanghai_2026/`、`archive_aiewf2026/`。

**原则：**
- 按访客能看到的读。
- 遇到登录墙、403、429、人工验证就停下，提示用户粘贴内容或发截图。
- 每个网站有每天的读取上限。

**代码位置：**`andbot-join/`（`worker.js`、`sites.js`、`sources.js`、`exports.js`、`reader-cf.js`、`reader-local/`、`vision.js`），README 写得很全。中继侧见上面列的函数。

---

## ④ 创建每个人自己的上下文

**职责：**每个人一个 `PersonAgent`（Durable Object，名字就是 handle），把读到的材料变成能检索、能说话、能控制开放范围的上下文。

```mermaid
flowchart LR
  SRC4["③ 读到的材料"] --> ING["ingest / addSources<br/>chunkSource 切片 → embedding"]
  ING --> DB[("SQLite<br/>chunks：source · project · url · role · text · vec<br/>figs：图库<br/>mailbox")]
  DB --> CAT["catalog:v2<br/>材料目录（找人和回答时看一眼）"]
  DB --> DG["digest:v2 / profile<br/>→ 目录快照的资料向量"]
  DB --> PER["persona:v2<br/>只用本人的自述"]
  DB --> STY["style 语气卡"]
  DB --> CARDS["人物卡 pcard / personal / generic<br/>头像"]
  OWN["主人的说明<br/>setOwnerNotes"] --> PER
  GR["开放规则 grants<br/>谁 × 什么：auto / ask / never"] --> RET["retrieve / evidence<br/>只在开放的材料里找"]
  DB --> RET
```

- **材料的身份：**每一段都标了 `role`：`self`（本人写的）、`lead`（第一作者或本人主导）、`contrib`（合著）。回答时会按这个分清"他说的"和"他参与的"。
- **建 bot 的顺序**（join 的 Draft alarm 和 `build_speaker.py` 用的是同一套）：
  1. ingest（`PUT /admin/agent`）
  2. member：加入活动节点
  3. catalog
  4. style
  5. cards
  6. avatar
  7. owner：保留兼容旧入口的联系人索引。跨渠道绑定由 `IdentityRegistry` 确认；旧手机号尾号索引不足以证明新入口的归属。历史凭证迁移条件见[跨入口绑定](BOT-BINDING.md)。
- **节点和层：**活动和 bot 都是节点（`node:<id>`）。每个活动是一层，这一层的信息（比如"在这个会上想找什么"，存在 `dir:extra`）只给同一层的成员看（`nodeState`、`eventsOf`、`joinNode`）。
- **开放规则：**每个 bot 按"谁 × 什么（材料类别、文件）"开放，用 `grantFor` / `grantMerge` / `grantKeys`。拿不准就先问清楚，不直接拒绝。
### 目录快照（`_registry`，属于 a Network）

目录是 a Network 的状态，写入方是名为 `_registry` 的 PersonAgent 对象（`network/registry-edit.js`），这里写在 ④ 之后，因为它由每个人的资料向量汇总而来。

- `_registry` 对象按人保存目录记录 `dr:<handle>`，并维护展示顺序。它向 KV 发布供 `find()` 等入口读取的目录快照，每条包含 handle、资料向量和简介。完整目录通过 `dir-store.js` 读取。没有分块清单时读取旧键 `dir:full`。新版本的块尚未全部可见时，读者尝试上一份完整快照。精简目录 `dir` 独立发布，仍供无需向量的入口读取。

**切换目录格式**分两次发布。第一版保持 `DIR_CHUNK_PUBLISH=off`，先让同一 KV 空间的所有目录读者和注册器支持两种格式。每个空间的所有目录写入必须经过同一个 `PERSON` 命名空间里的 `_registry` 对象。按仓库配置，`relink-relay-harness` 读取 staging 的 KV，且 `PERSON` 绑定到 staging 的 Worker。若在使用 harness，也须升级其读者，并核实实际绑定。独立注册器访问同一个 KV 空间时，应停写或改用同一个注册器。

确认旧版运行实例已切换，备份当前目录后，再将该环境注册器所在 Relay 的 `DIR_CHUNK_PUBLISH` 设为 `on`。首次分块发布会写完整快照。后续更新尽量沿用上一版的分块边界，按序列化内容的 SHA-256 摘要识别相同的块。未变的块沿用原键，变更的块写入新键。全部所需的块写好后，注册器才更新 `dir:full:manifest`。核对人数、顺序及末条记录，确认读到的是完整目录。

清单列出当前和上一版，读者按清单顺序拼接。内容和顺序都未改变时沿用原清单，保留上一次实际变更前的完整目录。两个版本可能共用同一块。只有两版都不再引用的旧块才会进入清理队列，至少保留 24 小时，再由后续发布分批清理。复用能减少完整目录的 KV 写入量。发布时仍会遍历有序目录，精简目录 `dir` 也仍整份写入一个 KV 值，适用单值 25 MiB 上限。

首次切换后，注册器会记住分块模式。读者兼容旧单键和早期的 v1 分块清单。已有 v1 清单的环境可在更新读者期间保持开关关闭，注册器继续发布 v1。启用块复用后，回滚目标须能读取 v2 清单，并能接续注册器中待发布和待清理的状态。只读单键的历史程序只能看到切换前的 `dir:full`。若确需回到旧程序，先确认最新目录能装进单个 KV 值，再在协调停写期间重建并核对旧键与注册器记录。超过 25 MiB 的目录应继续使用支持分块的版本。

**代码位置：**中继 `context/person-agent.js` 里的 `PersonAgent` 保留全部 RPC 方法（`ingest`、`addSources`、`digest`、`catalog`、`persona`、`style`、`identity`、`retrieve`、`evidence`、`ask`、`fig*`、`grantKeys`、`registryEdit` 等），具体逻辑按职责放在同目录的模块里：

| 模块 | 职责 |
| --- | --- |
| `context/sources.js`、`context/source-routes.js` | 原文保存、旧片段重组、资料管理接口 |
| `context/retrieval.js` | 按提问者权限检索 |
| `context/person-voice.js` | 摘要（`DIGEST_SYS`）、语气、人设、身份、人物卡素材；只读所有人可读的内容（`pubRows`） |
| `context/person-lookup.js` | 回答中的现查 |
| `context/share.js`、`context/contact-routes.js` | 逐条授权、联系方式、受邀人联系方式写入 |
| `context/person-cards.js` | 人物卡（character file、personal line、通用卡、主题色、人物图、链接），由入口用 `createPersonCards` 注入模型调用 |
| `context/presets.js` | 预设人物的读取、缓存和开放规则 |
| `context/answer.js`、`context/person-prompts.js` | 回答生成与提示词 |
| `instant/answer-cards.js` | 把一条回答做成 1 到 3 张手机图卡（展示层，`createAnswerCards`） |
| `embedding.js` | 向量模型与相似度，context 和 network 共用 |
| `network/registry-edit.js` | `_registry` 对目录的串行写入 |

另有 `upsertDirectory`、`grant*`、`reachFor` 在入口和 `network/scope.js`。

---

> 上述函数索引主要使用 `relink-relay/live/` 的命名。其他服务按各自目录的配置独立构建；发布过程见[部署说明](DEPLOYMENT.md)。

## 存储一览

| 存储 | 键 / 表 | 内容 |
|---|---|---|
| KV `RL` | `dir:full:manifest` 与版本分块、旧键 `dir:full`、`dir:extra`、`dir:identity`、`dir:look` | 找人用的目录：资料向量、在找什么、身份、头像特征（只用于少数请求，从不说出口） |
| | `code:<码>` | 活动码 / join 确认码 → 节点 |
| | `owner:<号码或邮箱>` | 历史联系人索引；新入口的绑定需另查身份记录 |
| | `node:<id>` | 活动节点：别名、议程、成员 |
| | `wxkf:*` `loop:recent` `hints:<handle>` | 渠道状态、调试轨迹、个人问候 |
| DO `ContactThread` | `<联系人>\|enam`、`conn\|a\|b` | 对话历史、发件箱、`conn:*`（inbox / pending / chat / last …）、分享卡片状态 |
| DO `PersonAgent` | `<handle>` | SQLite `chunks` / `figs` / `mailbox` / `share*` / `contact_seed`，以及 `catalog:v2`、`digest:v2`、`persona:v2`、`contacts:v1`、语气卡、人物卡、开放规则 |
| DO `IdentityRegistry` | `registry-v1` | 跨渠道身份、绑定及撤销记录 |
| DO `Vault` | Connect 服务内的持久对象 | 个人日历连接及日程相关状态 |
| R2 `andbot-join` + DO `Draft` | 草稿 id | join 上传的文件、读出的文字、读取队列（`_reader`）、读不到的记录（`_misses`） |
| D1 `instagent-neurips-public-context` | 日程、论文、作者图谱、`person_draft`、周边活动、`social` | NeurIPS 公开资料库，Relay（`PC_NEURIPS`）、neu.rip、search.neu.rip 只读 |
| D1 `instagent-neurips-private-rnd` | `invitee`、`contact_candidate`、`contact_decision`、`contact_access`、`author_contact`、`attendee`、`contact_email`、`person_social_text`、`person_social_image`、`person_social_status` | `instagent-neurips-contacts` 提供受邀人和联系方式 RPC。`andbot-join-staging` 和生产 `andbot-join` 读取各自平台的已验证来源链接，并写入三张社交抓取表。见[私有库说明](NEURIPS-D1.md) |
| D1 `instagent-ui-events`（待创建） | `ui_events`、`ui_daily` | neu.rip Worker 写入点击明细和 UTC 日汇总，明细保留 45 天。前端和 Worker 共用[事件登记表](../relink-onepager/neurips-site/site/ui-map.js)。 |

NeurIPS 三个 D1 库每张表的写入方、读取方与个人信息，见 [NeurIPS D1 表清单](NEURIPS-D1.md)。

## 从哪里开始读

1. 本页 → `andbot-join/README.md`（opt-in 和读取的细节最全）。
2. 中继：追踪发布目标时，从[目标清单](../scripts/cloudflare/targets.json)指定的 `live/` 入口查 `ContactThread.inbound`、`decide`、`find` 和 `PersonAgent.ask`，再沿导入定位功能模块。开发独立 TS 入口时再看 `relink-relay/src/`。
3. 某个渠道出问题：从那个渠道的入口函数往下读（见 ① 的表）。
4. 模型网关从 `bio/worker/src/model-gateway.ts` 开始，检索从同目录的 `retrieval.ts` 开始。
5. 设计文档和模拟报告在本仓库 `relink/docs/`，比如 `aiesh-sim-report-2026-10-28.html`、`wxkf-callback-plan-2026-10-29.html`；结合当前代码与验证结果使用，不把历史报告当作当前部署状态。
