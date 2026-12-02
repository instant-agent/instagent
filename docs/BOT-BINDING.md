# 已有 bot 跨入口绑定

本功能在 Web 和现有 IM 之间关联同一个个人 bot，无需设置账号密码或重复录入。代码已接入当前发布使用的 `relink-relay/live/`；此文不代表生产已经发布。

## 使用流程

1. 新入口 B：网页打开 `/bind/`，点击“生成绑定码”；IM 私聊发送“绑定已有 bot”。
2. 原入口 A：在已绑定的原浏览器打开 `/bind/` 输入该码，或在 IM 私聊发送“绑定入口 Bxxxxxxxxxx”。
3. A 检查目标入口和 bot，点击确认，或发送“确认绑定 Bxxxxxxxxxx”。
4. B 在网页等待状态更新，或在 IM 发送“绑定状态”。成功后使用同一个 bot 和原有资料。

绑定码由服务端安全随机生成，独立于首次建 bot 的 J 码和活动码。有效期 5 分钟，必须先预览再确认；重新生成会撤销上一枚待确认码。验证码不会进入模型、普通聊天队列或 Loop 最近消息诊断。

Web、飞书、企业微信机器人、微信客服、iMessage、WhatsApp 使用相同的授权服务。邮件和 MCP 不开放本轮新增绑定。群聊不能授权或取得绑定码，个人资料请在私聊录入。旧微信桥的普通问答仍可使用，但它的 `/chat` 请求始终视为匿名，不从传入的 contact 取得本人权限。

## Web 会话

浏览器 Cookie 为 `__Host-andbot_session`：`HttpOnly; Secure; SameSite=Lax; Path=/`，不设置 Domain，有效期 30 天。Cookie 中只有随机令牌，服务端只保存其哈希。确认或恢复后轮换令牌。网页聊天从服务端会话取得 contact，忽略浏览器自报的 contact。

写接口要求允许的 Origin、`x-andbot-request: 1` 和 JSON。`lab.and.bot` 的 `/api/identity/*` 和 `/api/chat` 使用同域服务转发；本地开发也保留请求原点，避免泛放行任意 localhost 来源。Cookie 不跨子域、设备或浏览器同步，也不能让已关闭的页面接收通知。

主要接口（浏览器访问时加 `/api` 前缀）：

| 接口 | 用途 |
| --- | --- |
| `POST /identity/session`、`GET /identity/session` | 创建或查询会话与绑定状态；GET 不创建凭证 |
| `POST /identity/begin` | 新入口取码 |
| `POST /identity/preview`、`POST /identity/confirm` | 原入口先查看再明确确认 |
| `GET /identity/bindings`、`POST /identity/unlink` | 查询和解除已绑定入口；不能解除最后一个可用入口 |
| `POST /identity/restore` | 使用原草稿凭证一次性交换 Web 会话归属 |
| `GET /identity/restore-web`、`POST /identity/restore-web` | 查询或核验由当前浏览器的 Web 聊天创建的 bot |

## 历史归属迁移

- 保留已有 IM contact 及其线程，缺记录的新身份使用确定性 contact。Registry 内的稳定身份记录优先于可能过时的 KV，解析失败停止处理，不回退为另一个联系人的权限。飞书文档、微信客服事件和普通消息共用相同解析路径。
- 飞书、企业微信和微信客服通过已验证回调/连接及精确的历史 contact 归属迁移。渠道、应用/租户和账号共同确定身份。iMessage 和 WhatsApp 的新身份分别存储，发送回复明确指定原渠道。
- 电话号只按完整号码的 `owner-exact:` 证明迁移，旧 `owner:` 的末 11/10 位键只保留兼容，不足以授予新入口权限。新建 bot 会同时写入完整索引；历史原草稿通过全部证明校验后可补齐完整索引。只有尾号索引、缺少完整归属证明的历史手机入口，需从原 Web 或其他已验证入口授权，不自动认领。
- 原 Web 的 `draftId + token` 只在草稿 token、关键构建步骤、完整 contact、实际 bot profile 及构建来源时间一致时可恢复。operator 无明确 contact 的草稿、部分失败的构建、同名重建 bot 的旧证明均拒绝恢复。
- 原草稿证明只交换一次，并永久记录交换身份。同一身份重试幂等，换新会话重放返回 `proof_used`；解绑或会话过期不会恢复该证明的可用性。需要换浏览器时走 B 出码、A 确认。
- Web 聊天新建草稿记录服务端验过的浏览器会话。首次绑定只用该会话的 Cookie。Join 核对建号来源、关键构建步骤和账号归属，绑定服务在事务中核对当前会话和首次绑定限制。没有建号记录的历史草稿仍用原草稿凭证或其他已绑定入口。独立版没有活动步骤，资料写入和归属完成后即可核验。
- 两条 Web 恢复路径都通过 Relay 的管理接口 `/admin/agent/:handle/build-provenance` 读取已保存的建号来源和操作标识。接口不可用时保留重试状态。

## 授权与生命周期

`IdentityRegistry` 是独立的 SQLite Durable Object，只协调少量授权元数据，不存聊天和 bot 材料。挑战消费、B 的唯一归属和绑定提交在同一对象事务中执行。KV 不是新绑定的授权依据。

多个入口可属于同一用户/同一 bot。已属于其他 bot 的入口不能被覆盖；解除绑定持久保留撤销记录，旧 owner KV 或旧草稿证明不能自动恢复。绑定不合并历史聊天、未完成草稿、任务或活动状态。

删除 bot 时先原子撤销全部入口并保留 handle 的退役记录，再清理 bot 和目录。**删除过的 handle 在本版本中不能重新创建**，以免旧凭证或遗留索引取得同名新 bot 的权限；需要新建时使用新 handle。普通未删除 bot 的资料更新不受此限制。

## 验证与发布边界

```sh
npm ci --ignore-scripts --prefix bio/worker
npm ci --ignore-scripts --prefix andbot-join
npm run test:identity
npm run test:deployment
node scripts/cloudflare/release.mjs check --targets andbot-join,relink-relay,andbot-lab
```

测试包含纯状态机、HTTP/草稿证明、真实本地 workerd 的 SQLite 事务、并发竞争、重启持久化和模拟渠道回调；外部 IM 请求被本地测试拦截。CI 已接入身份测试。

2026-10-31 本地验证：身份测试 89/89、发布控制与语料测试 26/26 通过，andbot-join、relink-relay、andbot-lab 三个目标离线构建通过，修改模块及页面内联脚本语法检查、diff 空白检查通过。

当前锁定的 Wrangler 是 4.100.0，Miniflare 4.20260611.0，workerd 1.20260611.1。该运行时不支持生产配置 `2026-09-01` 的兼容日期，运行时测试明确使用 `2026-06-11`；生产配置未降级。离线构建可以验证发布模块和配置，不能证明生产兼容旗标或真实 IM 投递成功。

发布目标为 andbot-join、relink-relay、andbot-lab。Relay 保留原 v1 迁移，追加 `v2-identity` 创建 IdentityRegistry；`no_bundle` 模式显式包含四个身份模块。无需新增业务密钥，但依赖现有 IM 密钥和内部 JOIN 证明密钥；启用本功能后飞书回调要求配置且匹配 FEISHU_VERIFY_TOKEN。发布前应核对这些配置，并在对应环境逐渠道验证。此开发过程未执行生产部署或真实用户消息发送。

## 一个联系人只有一个 bot（11-30）

NeurIPS 真机测试发现：同一联系人在注册表里已拥有预置 bot，又在网页确认了旧草稿，建出第二个 bot 并覆盖旧 KV `owner:`；聊天按注册表认第一个，「个人页」按 `imdraft:` 打开第二个。

- 归属以 Relay 的 `ownerOf`（注册表优先，注册表无 handle 时读构建写的 owner 绑定）为准。Join 通过 `GET /admin/owner?contact=`（管理鉴权，只读）读取，见 `andbot-join/contact-owner.js`。读取失败返回 503，Join 按“待处理”处理：不建 bot、不写草稿；确认中等待读完的草稿下次闹钟再试。
- 建 bot（`startBuild`，覆盖确认页、聊天确认、确认码和带联系人的运营构建）时，联系人已拥有其他 bot 就返回 `contact_has_bot` 和该 bot 当前的 handle；`owner` 步骤写绑定前再查一次，不覆盖已有归属。给自己预置 bot 建草稿（`role.handle` 与归属相同）照常。
- 聊天里的材料、想认识的人、设置和「个人页」（`im/text`、`im/say`、`im/aims`、`im/prefs`、`im/review` 等）按 `imdraft:<contact>` 找草稿，但仅当该草稿建成或正建到联系人拥有的 bot；否则改用该 bot 自己的草稿（`onboarding:<handle>` 或 `adopt:<handle>`），没有就不打开旧草稿。`imdraft:` 本身不改。旧草稿的确认页不再从材料提取兴趣标签（`/taste`）。
- 网页接续（`handOver`）只给没有 bot 的联系人复制网页草稿的 `imdraft:`；认领预置 bot（`wantedClaim`）本来就不覆盖已有 bot。
- 先后上线：旧 Relay 没有该接口时返回 404 `not found`，Join 视为旧版本：聊天草稿按原行为解析，建 bot 保持待处理，Relay 上线后自动恢复。已经分叉的线上数据由人工处理，代码不迁移。

## 运营把一个 bot 并入另一个（11-30）

`POST /admin/fold {from, to, contact?, dry?, lang?}`（管理鉴权，staging 和生产都有；实现在 `relink-relay/live/network/fold.js`）。用于预置 bot 已被认领、本人又建了自己的 bot 的情况：把 `from` 并入 `to`，`from` 保留为别名。

- 步骤沿用聊天里的 `wantedMerge`，但不需要本人回「是」，也不要求有人在等：等 `from` 回复的人转成发给 `to` 的请求（等本人下次发消息时以请求卡出现，不立即发送）；`from` 有、`to` 没有的资料加到 `to`；写 `wanted:merged:<from>` 和对应 `wanted:<code>.merged`；从 presets 和各活动成员里移除 `from`；清空 `from` 的等待列表。
- 传了 `contact`：先用注册表 `foldContact` 把这个联系人从 `from` 移到 `to`（单个事务，`from` 的其他绑定不动），再更新 `owner:`、`ownerc:<to>`、`imdraft:`（指向建成 `to` 的草稿）、`review:`、`agentof:`。`ownerc:<from>` 保留，`from` 不 retire。联系人属于第三个 bot、注册表读不到时拒绝，什么都不写。
- 完整别名（用户 11-30 确认）：`from` 和它用过的名字都登记为 `to` 的名字（KV `handles` 的 `byShown[from] = to`，同改名后的旧名，由 `_registry` 的 `alias` 编辑写入），所以 ＠from、ask_person、knock、`from.and.bot`、`/a/from`、卡片都解析到 `to`；Join 的 `handleFree` 也认为它已被占用。注册表用 `holdHandle {fold: true}` 把 `from` 标为替 `to` 保留（`retired: true, heldFor: to`），不能再被认领、导入或新建；与删除 bot 的 `retireHandle` 不同，它的绑定不撤销，PersonAgent 数据也不删，只是不再对外。`from` 从目录（`dir`、`dir:full`）和人物索引里撤掉，找人时不会同一人出现两次。`byShown` 本来就是多名对一 id，旧版本照常读取。
- 默认 `dry`：只返回将要改动的内容（`plan`）。不论是否 dry，都先读出受影响的 KV 和注册表记录原样放在 `before`，执行前请保存。中途失败返回 500 和已完成的步骤（`done`），可以重跑。

## 接入自己的 agent：A2A 和 MCP（10-31 设计，待实现）

目标：有自己 agent 的人，用 A2A 把它接进来当自己的 bot；用 Claude、ChatGPT 的人，用 MCP 把资料交进来，或者替自己说话。两种都是同一个人的「入口」，走上面同一套绑定：B 出码、A 确认、`IdentityRegistry` 记录。这一节实现后，上面「邮件和 MCP 不开放本轮新增绑定」的限制对 MCP 取消。

### 现在已有的（中继 `relink-relay/live/index.js`，10-31 查过）

- **往外问别人的 agent**：KV `endpoint:<handle>` = `{url, protocol, …}`，协议有 `andbot/0`、`a2a`、`openai-chat`、`sse-text`。`a2a` 时中继发 JSON-RPC `message/send`，`metadata["https://and.bot/ext/v0"]` 里带 `askEnvelope`。20 秒没回或连不上，就用托管快照代答。只能由运营 `PUT /admin/endpoint/<handle>` 设置，本人不能自己接。
- **别人来问我们的 bot**：`card()` 生成 Agent Card（JSON-RPC，protocolVersion 1.0，不流式，不推送），`a2a()` 只接 `message/send` / `SendMessage`，同步回答，**不鉴权**。名片和入口挂在 `<handle>.and.bot` 子域名上，这些子域名现在不通，等于外面找不到。
- **MCP**：`/mcp-key` 发个人连接器地址 `/mcp/mk_…`，进来的人是匿名的 `web-` 联系人，只能和网络聊天，不能交资料，也不认本人。

### 1. 用 A2A 接入自己的 agent

**10-31 已实现（待部署）**：`PUT /join/api/draft/<id>/agent {card_url}` 读名片、发一次带口令的 `message/send`、回答里有口令才接上；build 步骤 `endpoint` 写 `endpoint:<handle>`（协议 `a2a`）。给 Claude Code / Codex / OpenClaw 用的说明在 `https://aie.and.bot/agent.md`（`relink-onepager/aie-site/site/agent.md`；调用的接口仍在 `lab.and.bot/join/api`）：建草稿、交资料、说这次想达成什么、接自己的 agent、发确认码、去确认页。测试 `andbot-join/test/backend-agent.test.mjs`。下面是原设计。

**本人这边的流程**
1. 在 join 页面或聊天里选「接入我自己的 agent」，填 agent 的 Agent Card 地址（或 A2A 入口地址）。
2. 中继读名片，检查：HTTPS；有 JSONRPC 接口；能回 `message/send`。
3. **证明这个 agent 是你的**：中继发一条带一次性口令的 `message/send`（`metadata["https://and.bot/ext/v0"].kind = "verify"`），agent 回答里原样带回口令；或者在名片的 `x-andbot.verify` 里写口令。两种做到一种即可。通不过就不接，不靠运营手设。
4. 写 `endpoint:<handle>`（协议 `a2a`），并在 `IdentityRegistry` 记一个 `a2a` 入口，绑定到这个人已有的 bot（没有就新建，走 join 建 bot 的流程，材料可以先空）。
5. 之后网络里有人问 TA，中继先问 TA 的 agent；没回再用托管快照。TA 的 agent 怎么答是 TA 自己的事，中继不改它的口吻（见 memory「channeling connected bots」）。

**中继发给对方 agent 的内容**：问题、对话上下文、发问人的角色和 tier（`askEnvelope`），不带任何人的联系方式。对方 agent 回的内容照样受这个人在确认页设的两栏（公开 / Agent 来换）约束：中继按 `prefs:<handle>.lanes` 过滤引用和附件，联系方式只在本人或「Agent 来换」允许时交换。

**解除**：`POST /identity/unlink` 解掉 `a2a` 入口时，同时删 `endpoint:<handle>`，回到托管 bot。

### 2. 让外面的 agent 能问我们的 bot（A2A 对外）

- **地址**（10-31 已实现，待部署）：每个新建的 bot 在 join 的 build 步骤 `domain` 里得到自己的 Workers custom domain `<handle>.and.bot` → relink-relay（Cloudflare API，`CF_API_TOKEN`）。不用 `*.and.bot/*` 通配路由：路由排在 custom domain 前面，会截走 lab、relay、tabbit 等所有现有子域名。已有 Worker 或任何 DNS 记录的名字、保留名（含 `relay-cn`、`saas-fallback`）都不动；zone 的 SaaS fallback origin 永远不改。名片在 `https://<handle>.and.bot/.well-known/agent-card.json`，路径形式 `https://relay.and.bot/a/<handle>/card` 也能用。子域名上的所有响应带 `X-Robots-Tag: noindex, nofollow`，`/robots.txt` 全部禁止，不让搜索引擎收录。
- **名片内容**：`provider.organization` 改成 `and.bot`（去掉 internal test）；skills 用这个人自己写的「这次想达成 / 兴趣」里公开的部分；不放联系方式。
- **鉴权**：`securitySchemes` 声明 Bearer。调用方先在 `/mcp-key` 同一处拿一个 key，key 记调用方是谁、额度多少。没有 key 只能读名片。以后换成 OAuth（10-05 设计里的 `auth.and.bot`），A2A 和 MCP 用同一个授权服务器。
- **权限**：回答走 `askPerson`，和 IM 里问一样按这个人的设置：只用公开栏的材料；想要联系方式就变成一次「认识请求」（knock），由本人或本人的 Agent 决定，不在 A2A 回复里直接给。
- **方法**：先补 `tasks/get`（同步结果也返回 task，方便 SDK）；`message/stream`、推送以后再说。
- **验证**：用 A2A 官方 SDK 的客户端和 A2A Inspector 实际连一遍，测试脚本放进 `npm run test:identity` 旁边。

### 3. MCP：同一个人的另一个入口

- **绑定**：MCP 连接器地址也可以走「B 出码、A 确认」绑到本人。绑了以后，这个连接器就是本人，不再是匿名 `web-` 联系人。
- **绑了之后多出的工具**：`add_material`（把资料交进来，进 join 草稿，同 `im/text`）、`say_this_time`（说这次想达成、兴趣，同 `im/say`）、`review_link`（拿确认页链接，同 `im/review`）。没绑的连接器只有现在的 `and_bot_message`。
- **join 流程里的 MCP**：就是这里绑过的连接器，不另做一套口令（join 原型里的 `lab.and.bot/mcp` 和 `K8F2-Q7` 是占位）。

### 不做的

- 不把网络内部 bot 之间的匹配改成 A2A。内部调用更快，权限和同意都在中继里，A2A 不管这些。
- 自己接入的 agent 不能绕过确认页：没确认过（没有 `review:<contact>`）的人，同样只能搜 archive。

### 上线前要一起查的

- 中继 `ContactThread` 的 `history` 表会存消息内容。人和人转达承诺「不明文存储」，要确认转达的原话不进这张表，或者送达后就删。

## 反方向：在新入口说「我是谁」，码发到老入口（11-01）

用户定的：在任何新入口（飞书、微信、iMessage、WhatsApp，以后 A2A、MCP）说自己是某个已有的人，验证方式是网络给 TA 已经在用的老入口发一个临时码，在新入口输入这个码就挂上。同一个人本来就可能有好几种接入方式，builder 也一样。

1. 新入口 B 说「我是 yipeng」「I'm @yipeng」「我是 Yi Peng」（handle 或目录里唯一的名字；「我是 yipeng 的朋友」不算）。只在 B 还没绑定时生效。
2. `IdentityRegistry.claim`：生成 6 位数字码（`crypto.getRandomValues`，均匀），只存 HMAC；10 分钟有效；每个 B 每小时 5 次、每个 bot 每小时 10 次、每个来源每小时 20 次。返回这个 bot 已绑定的入口。
3. 中继把码发到老入口：registry 里的绑定入口，加上旧的 `owner:` 索引（只有手机号后 11/10 位，没有国家码；用存在过的对话线程判断是 +1 还是 +86，缓存在 `ownedby:<handle>` 一天）。飞书、微信客服按它们的会话发，iMessage / WhatsApp 用 Loop 发。码不进模型、不进聊天记录、不进 Loop 最近消息日志。
4. B 收到一句：码发到了 @yipeng 之前用的「iMessage（尾号 78）」，把 6 位数字发到这里。只显示渠道和后两位。
5. B 发 6 位数字 → `IdentityRegistry.redeem`：对上了就把 B 绑到这个 bot；错 5 次作废；过期作废；码只对发起的那个 B 有效。
6. 老入口只在网页用过（发不了消息）：告诉 B 去原来的浏览器打开 /bind/，或者走上面「B 出码、A 确认」。

测试：`tests/identity/claim.test.mjs`。

还没做：绑定前在 B 里交的资料（比如转发的飞书文档）不会自动并到这个 bot；A2A / MCP 入口的 claim。

## 每个入口的账号信息（11-01）

- 飞书：`open_id`（每个应用不同）、`tenant_key`；名字要 `contact:user.base:readonly`，只看得到本组织的人。现在的应用没有这个权限。
- 微信客服：`external_userid`，昵称用 `kf/customer/batchget`。
- iMessage / WhatsApp：手机号或 Apple ID 邮箱。
- 名字只用来称呼（线程里存 `im:name`，交给 join 当默认名字），本人可以改；从来不当身份证明。线程里也存 `im:who`（渠道和 id）。
