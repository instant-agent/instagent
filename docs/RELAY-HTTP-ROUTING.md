# Relay HTTP 路由

新增、修改和解决冲突时必须遵循 [Relay HTTP / URL 路由约定](../relink-relay/live/AGENTS.md#http--url-路由约定)。该规则约束定义归属、纯匹配、显式鉴权、日志复用和行为测试；本文记录接口范围及兼容行为。

## 当前范围

2026-11-27，基于 `462ddd1e`，第一批迁移资料管理与人物 Agent 接口（PR #93），第二批迁移聊天、会话查询与渠道回调入口。用户授权：“那按你的建议修改吧”及“先发pr，然后继续改造发新的pr”，属于第 2 类明确要求的改动。没有改变对话策略、模型、存储格式或功能开关，没有部署。

| 定义文件 | 接口范围 | 权限 |
| --- | --- | --- |
| `relink-relay/live/context/source-routes.js` | `/admin/sources/:handle` 的读取、新增、extend、replace；`/admin/srctext/:handle` 的读取、补全文本 | 原管理密钥 |
| `relink-relay/live/context/contact-routes.js` | `POST /contact-seed/:handle`：受邀人接受邀请时，把候选联系方式交给本人的 PersonAgent（2026-11-29，[受邀人预建上下文](INVITEE-CONTEXT.md)）；`DELETE /admin/contact-seed/:handle`：运维按状态或 key 删除预置联系方式，只返回条数（2026-11-30） | `agent-vouch`：`AGENT_VOUCH_KEY` 担保的 handle 必须等于路径里的 handle；staging 另需 `x-testenv`；删除接口为 `admin` |
| `relink-relay/live/agent-http-routes.js` | 公开人物卡片、个人 A2A、管理端 card/ask/ping/mailbox/A2A | 公开资料检查、个人密钥及活动范围，或原管理密钥 |
| `relink-relay/live/instant/http-routes.js` | chat、demo/chat、visitor/chat（2026-11-30：未受邀访客在活动网页上的提问，鉴权同 `/chat`，这一轮只能用议程和论文，见 `network/visitor.js`）、handoff、held、conn/act/seen、viewed、self、self/file（2026-11-30：设置页上传文件，同 `/self` 一样只认本人的网页会话）、connect、settings、pulse；Loop/飞书/钉钉/微信回调及钉钉状态 | 路由层检查原 staging 转发限制；网页身份和渠道验签仍由原处理模块负责 |

第三批基于已包含 #98 的 `e1fb5828`，按用户“继续后面还有 MCP、身份、活动和运维接口需要继续迁移”接续：

| 定义文件 | 接口范围 | 权限 |
| --- | --- | --- |
| `mcp-http-routes.js` | 连接器密钥页面、MCP RPC、一次性上传 | 原 staging 转发检查；密钥与上传凭证由原处理函数检查 |
| `identity-web.js` | session、begin、preview、confirm、bindings、unlink、restore、review、onboarding/content | 原 staging 转发、来源、请求体、会话与所有者检查顺序 |
| `network/event-room-routes.js` | 活动房间事件、ownerpass、chatpass、drop、selfpairs、状态 | 显式管理密钥检查 |
| `network/admin-http-routes.js` | 活动节点、成员、分层资料、归档/讲者、匹配任务、开放策略、活动码 | 显式管理密钥检查，原状态所有者写入 |
| `ops-http-routes.js` | 运维页面、数据 API、广播入口、快照上传及旧别名 | 空页面公开；数据分别检查 view/send/wanted/页面专用令牌；上传检查管理密钥 |

第四批基于 `7e6bb41b`，按用户“继续下一批改动，把 PR:91 关掉吧”迁移 testenv 与 prep/agent 工具：

| 定义文件 | 接口范围 | 权限 |
| --- | --- | --- |
| `testenv-http-routes.js` | keys、bound、person、hand、钉钉/微信转发及 staging 命名空间兜底 | keys/bound 先检查内部主机再检查服务密钥；staging 保留转发凭证检查 |
| `roles.js` | prep 记录、from-bot、read、collect、批量 prep-read | 原管理鉴权先于请求体与存储读取 |
| `agent-api.js` | endpoint-check、agent-key、agent/inbox、agent/ask | 管理密钥；或先检查 AGENT_INBOX 再检查 Bearer 密钥 |

Agent 工具使用 `agent-tool.*` 接口名，与人物问答 `agent.ask` 区分。

个人主页（11-30，`context/scene-page.js`，开关 `SCENE_PAGES`）在 `agent-http-routes.js` 加两个接口：`agent.visit.public`（POST `/a/:handle/visit`，策略 `scene-visit`：先查开关，staging 再查 `x-testenv`，然后读该人资料和主人开关）与 `agent.look.admin`（PUT `/a/:handle/look`，管理密钥）。处理函数由入口作为依赖传入，路由表本身不导入运行时。旧 Agent URL 告警分类已删除；#91 的独立分类方案由统一匹配结果替代。

第五批基于已包含 #108、#109 的 `1e4cdb50`，按用户“把剩余的公开材料、投票页面和 admin/debug 接口迁移掉，改完再发 PR”接续，属于第 2 类明确要求的改动：

| 定义文件 | 接口范围 | 权限 |
| --- | --- | --- |
| `public-http-routes.js` | optin、code、JWKS、照片、文档、材料卡片、缩略图、字体、wanted、核销页面及 stash 令牌写入 | 保留各接口原令牌、PIN、目录可见性和方法检查 |
| `network/talk-http-routes.js` | 投票状态、日历、投票、预检和未知投票路径 | 原公开协议；有效投票仍由 TalkRoom 写入 |
| `root-http-routes.js` | Relay 域名首页 | 原公开页面；个人域名仍先匹配人物入口 |
| `admin-media-http-routes.js` | 材料提取、pulse、staging-copy、卡片渲染、演讲与议程管理 | 原管理密钥 |
| `admin-tools-http-routes.js` | 广播、通知、IM 测试发送与测试码、材料/模型工具、人物索引及入场提取队列 | 原管理密钥；staging 的直接 IM 测试发送要求收件人已进入测试，测试码仍由生产管理 |
| `admin-http-routes.js` | 剩余人物、连接、核销、查找、账号、配置管理 | 原管理密钥；保留生产/测试环境差异 |
| `debug-http-routes.js` | 模拟请求、历史、线程、发送队列和重置 | 原管理密钥 |

上述业务入口不再在 `index.js` 中展开处理分支。入口仍负责主机规则、个人域名的 robots 响应、环境准备、命名空间限制、模块分发和未匹配请求兜底。最后两项旧 URL 告警分类（find、JWKS）已移除；未选中任何接口时只保留 `/other`，不要新增另一份 URL 到接口名的匹配表。

同步主干 `86bd2070`（#110、#112）时，新增的 `judge-parts`、`card-eval`、`dir-fts` 也归入 `admin-tools-http-routes.js`；`find-compare` 的 `stack` 参数分支在同一路由鉴权后处理，匹配阶段不解析请求体。保留评测接口仅 staging 可用、旧查找对比和新检索栈的参数语义。评测模型使用替身，目录重建仍委托原模块。

## 请求如何经过这些模块

MCP 的 `and_bot_update_scene` 沿用 `mcp.rpc` 和本人连接器凭据，生成并保存共享场景配置，更新本人开场和访客场景页。`context/mcp-scene.js` 负责工具契约与校验，PersonAgent 负责生成和带状态检查的保存，不新增 HTTP 路由或修改 `SCENE_PAGES` 配置。见[个人场景定制](MCP-PERSONAL-SCENE.md)。

1. `normalizeRelayRequest` 将 `api.and.bot/relay` 入口变成 Relay 的内部地址，保留方法、请求体、查询参数与请求头。
2. 原 `handlesLoad` / `resolveUrl` / `shownRequest` 处理人物改名；原 `fetch1` 保留响应中的禁止索引标记。
3. 准备环境后，聊天和渠道入口按定义检查转发限制并分发；不匹配的请求继续走原先行入口和命名空间限制。
4. 模块定义匹配方法、路径与人物域名别名，返回包含处理函数和参数的结果。匹配不会读请求体或存储。
5. `runRoute` 保存接口名，执行定义指定的权限检查，再执行同一结果里的处理函数。缺少鉴权实现时直接失败，不会调用业务。
6. 日志和 5xx 告警读取当前请求的结果，不重新匹配 URL。异步调用和并发请求用独立的请求上下文隔离。

## 日志含义

- `route_id`：实际选中的稳定接口名，例如 `sources.read`、`agent.rpc.public`、`agent.ask`。
- `http_route`：固定路径模板，例如 `/admin/sources/:handle`、`/a2a/:handle`。不记录具体人物、URL 查询参数或密钥。
- `http_auth`：该接口的权限策略。
- `http_phase`：`normalization`、`matching`、`authorization`、`handler`。失败时保留停下的位置。
- `http_route_source`：`matched` 表示真实匹配；未迁移接口的 5xx 分类是 `legacy-category`，不能据此认定处理函数已经执行。匹配前日志为 `unresolved`。

公开与管理 A2A 的权限行为不同，使用不同接口名。旧 `/a/:handle` 粗分类已移除，card、ask、ping、mailbox 各自可识别。

## 保留的兼容行为

- 个人密钥走公开 A2A；管理密钥走原管理调用。没有管理权限的 ask/ping/mailbox 请求仍返回 401，且不读业务请求体或个人资料。
- 公开 A2A 保留“查人物 → 请求体大小 → 密钥 → 频率限制 → 活动范围”的顺序。人物不存在时先返回 404；邀请活动仍按调用者范围授权。
- 管理 card/mailbox 保留原先未限制方法的行为。没有统一引入 405，也不扩大合法路径范围。
- `/a/:handle/.well-known/agent-card.json` 原本仅在公开分支接受，管理密钥访问仍不匹配；人物域名的同名别名仍接受管理访问。
- 未匹配请求继续经过原管理鉴权与 404 兜底；资料全文、补全、目录刷新和重试语义保持原样。

第二批还保留这些差异：受转发限制的网页入口在 staging 中连 `OPTIONS` 都先检查 `x-testenv`；demo/chat、settings、pulse 不额外加这一层。渠道只对 POST 检查转发凭证，钉钉 GET/HEAD 与微信 GET 继续由原协议处理。钉钉状态查询在 staging 返回未连接且不启动 Stream。未知 `/conn/` 子路径仍先经过 staging 命名空间限制，其他不支持的方法和尾斜杠不扩展成新接口。网页跨域头、demo 参数、连接操作参数和流式响应直接沿用原处理函数。

渠道和网页日志中的 `authorization` 表示路由层转发检查，`handler` 包含原处理函数内部的会话鉴权或渠道验签；没有把这些协议检查当作已通过。

第三批保持身份接口的 404/405/503 顺序；staging 转发检查仍在这些响应之前。MCP 仍先查连接器密钥，再决定 GET/DELETE 等协议行为，日志只记录 `/mcp/:key` 和 `/mcp-upload/:token`，不记录凭证。运维 API 即使方法不支持也先检查该用途的令牌，再返回 404；未知 API 仍检查 send 令牌。内部广播分发使用独立路由上下文，外层完成日志保留 `ops.broadcast`。活动接口原本接受任意方法的读取入口仍保留该行为，未统一改为 405。

第五批保留 `/md` 与 `/doc` 别名、缩略图缓存及原图回退、核销 PIN 错误计数。无效 stash 令牌仍回到管理鉴权。投票路径的 OPTIONS 对未知子路径也返回 204；状态和日历继续接受原方法，投票仍先查演讲再检查 POST。公开接口内部的凭证检查仍记在 `handler` 阶段；`public-handler` 不表示内部检查已经通过。主干新加入的确认后入场提取排队、批量改名读取失败保护也保留在新管理模块中。

第四批保留这些顺序：生产的 keys/bound 对外部主机的所有方法均返回 404；内部主机的不支持方法仍进入旧管理/404 兜底。staging 未知 testenv 路径也先检查转发凭证，日志中的 `testenv.fallback` 仅代表该命名空间检查。hand 查询只读取、不消耗记录。Agent 功能关闭时所有方法先返回 410，启用后先检查密钥再返回 405。管理 agent-key 不支持的方法鉴权后返回 null，继续旧兜底。prep 子路径的 GET 仍读取基础记录，PUT/DELETE 则在鉴权后返回 405。

## 本地验证与复跑

使用 Node 24，按锁文件安装 `bio/worker`、`andbot-join`、`card-render` 的依赖。测试只用虚构人物与资料，外部模型和消息投递不调用。

```sh
node --test tests/deployment/relay-routing.test.mjs tests/deployment/relay-routing-runtime.test.mjs
node --test tests/deployment/relay-instant-routing.test.mjs tests/deployment/relay-instant-routing-runtime.test.mjs
node --test tests/deployment/relay-service-routing.test.mjs tests/deployment/relay-service-routing-runtime.test.mjs
node --test tests/deployment/relay-remaining-routing.test.mjs tests/deployment/relay-admin-behavior.test.mjs tests/deployment/relay-remaining-runtime.test.mjs tests/deployment/people-join.test.mjs
node --test tests/deployment/relay-tool-routing.test.mjs tests/deployment/relay-tool-routing-runtime.test.mjs
npm run test:deployment
npm run test:identity
node scripts/cloudflare/release.mjs check --targets relink-relay
```

模块测试检查精确匹配、别名、旧方法、密钥/范围拒绝、缺失策略与并发隔离。并发用暂停点让资料读取和补全交错执行，验证失败日志仍属于原请求。

真实入口测试由 `tests/deployment/relay-routing-worker.mjs` 在本地 Miniflare/workerd 中加载生产 `index.js`，分别设置 production/staging。以虚构 `fixture` 人物和 `renamed`、`oldname` 别名发起资料写入及读取，检查保存结果和实际对象归属；再请求卡片和 A2A，检查状态码、请求体上限与接口日志。注入资料读取失败、密钥存储失败，分别断言 `handler` 和 `authorization` 阶段的 500 告警。所有外网调用均禁止。该测试 Worker 不在发布目标中。

身份测试使用真实本地 SQLite 持久对象，涵盖旧片段、全文回填、无权限写入被拒绝及重启后的状态。四份 Relay 配置的模块清单与导入环由部署回归检查。

第二批测试从同一本地 Worker 入口分别检查 production/staging 的 OPTIONS、转发凭证、无会话聊天、飞书验证挑战、Loop 拒绝、钉钉验证与状态、微信未配置时的 503 告警，以及未知路径和方法。模块测试检查拒绝前不读请求体、不调用业务，以及流式响应未被提前消费。原身份运行时回归继续覆盖有效回调、重放和持久化；外部服务使用替身。

本地 workerd 使用依赖支持的 `2026-06-11` 兼容日期。生产配置的本地试构建另行执行；尚未在线验证 Cloudflare 发布后的日志聚合、告警查询及真实渠道流量。上线仍交发布负责人，并遵守 staging hold。

第三批用虚构活动、成员和快照检查：管理拒绝时不读请求体；原节点/成员写入模块收到相同参数；活动码和快照保存到原键；分页、筛选和费用时间窗口传入原运维查询。真实入口分别运行 production/staging，检查身份未配置、错误方法、MCP 失效凭证与注入读取失败、不同用途令牌隔离、快照旧别名、活动开关关闭，以及不产生投递的无效广播请求。身份完整会话、恢复与撤销回归由 `test:identity` 覆盖；未调用真实模型或发送消息。

第五批把受迁移影响的源码截取断言替换为新模块行为测试，原领域状态测试继续保留。虚构材料、人物和投票作为初始数据，检查响应、原存储键、失败后无写入、重放投票、材料导入失败、账号只读查找、测试连接批量清理、提取模型选择、确认后排队及通知顺序。本地真实 Worker 在 production/staging 两种配置下逐一请求新增管理定义，确认 401、鉴权阶段和接口日志一致，并检查材料别名、旧令牌回退、改名后授权写入和投票预检。外部模型及发送使用替身，不发真实消息。跨版本检查使用 `node tests/compat/worker-upgrade.mjs <本次主干基线目录>`，让旧版、新版、旧版共用临时 SQLite；线上发布和实际流量尚未验证。

第四批使用虚构服务密钥、转发码与 prep 记录，覆盖内部主机/环境/方法组合、拒绝前不读请求体、凭证输出字段过滤、只读 hand 查询、person 原对象写入、Agent 开关/密钥/方法顺序与 prep 非法写法不破坏记录。真实 Worker 入口分别验证 production/staging 的状态码、稳定接口名及 KV 保存结果；禁止真实外网调用或渠道投递。原 `agent-api`、`roles`、`prepared-read` 行为回归继续运行。
