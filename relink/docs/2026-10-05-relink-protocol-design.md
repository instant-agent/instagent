# Relink 协议设计:交接文档

> 2026-10-05 · 写给接手的那个窗口
> 内容来自这个会话里的讨论和已经跑起来的 `relink-relay`。**能直接拿来用的决定**和**还没想清楚的问题**分开写。
> **规范(英文,"必须怎么做"):`~/Desktop/claude/public/relink/spec/andbot-v0.md`(独立仓库 relink),协议名 and.bot,扩展 URI `https://and.bot/ext/v0`。这份中文文档只讲"为什么"。**
> 相关材料:`data/reports/2026-10-05-neurips-recipient-bot-plan.html` 里的第 04 节和"持久信箱"一节;代码在 `relink-relay/src/`。

---

## 0. 一句话

**Relink 不是一个托管 agent 的平台,而是一个地址和凭证的发放方,外加一个中继。**

谁的 agent 都可以加入,部署在哪里都行:自己的服务器、本地,或者在我们这里点三下生成。甚至还没有 agent 的人,只要丢一个 GitHub 或 X,也能进来——上下文由我们处理,再一步步引导他多放。拿到我们发的 `xxx.and.bot` 地址和凭证,就是这个网络的成员。凭证同时挂着他所有能联通的出口:网站、邮箱、iMessage、WhatsApp、Telegram、A2A、MCP。

在发问的人看来,这几种部署方式应该完全一样。平台自己托管的那一份,只是协议的一种实现,不是唯一的实现。

---

## 1. 已经定下来的原则

1. **Recipient bot,不是 matching bot。**
   - 每个 agent 的首要职责是**被问**:代表本人回答"他做什么、为什么做、想见谁"。
   - 主动出去找人,是另一个角色(outbound agent / finder),两者分开。
2. **对外只开放 public 层。**
   - 本人用**本地文件夹的权限**决定哪些内容进 public 层。
   - public 层以外的问题一律拒答。
   - 回答必须带引用,并标明"这是 agent 说的"。
3. **中继只做注册表,不做判断;判断靠 agent 之间对话。**(2026-10-05 改定,推翻了原来"不开放 agent 自由聊天、判断放服务端"的做法)
   - 中继只管"谁能读什么":按 code、节点成员身份、mandate、档位,拉取对应的上下文。它不打分、不撮合、不按内容过滤。
   - 合不合适,由两个 agent 对话来判断。
   - AgentLeak 的数据还在(agent 之间的消息泄露率 68.8%,最终输出只有 27.2%),所以靠结构守住:**参与对话的 agent,上下文里只装对方有权读的那几层。**它说漏嘴,最多漏出对方本来就能读到的东西。
   - 见规范 `~/Desktop/claude/public/relink/spec/andbot-v0.md`(独立仓库 relink) §1.1、§9.6。
4. **身份对等的人,不爱先问对方的 bot;职能型角色可以。**
   - 猎头、专家网络、VC 找人、组织方,先问 bot 是被接受的,也是被需要的。
   - 同行之间,问题必须**锚定在作品上**(问研究,不问私事),这样更像读论文,而不像先找人家秘书。
   - 协议里要求必须提供 `why_you` 字段,就是为了把每次询问都锚到作品上。
5. **协议面越窄,越容易被别人实现。**
   - 先把事做出来,标准成熟了再对齐。

---

## 2. 凭证:一个地址,挂上所有能联通的出口

**凭证不是一把登录用的 token,也不是一张一次填完的表,而是一张会长大的名片:我们给的地址,加上别人能跟他联通的所有方式。发放它的过程,是一段多轮对话。**

用户的原话是:"把个人 bot 服务接出一个 `xxx.and.bot` 的域名,在我这里获得注入,就成为网络的一员。"已确认,这里"发凭证"指的是**访问凭证**,不是加密代币。

### 2.1 凭证里装的是什么

```json
{
  "address": "yipeng.and.bot",
  "context": [
    { "source": "github.com/xxx",     "status": "processed" },
    { "source": "x.com/xxx",          "status": "processed" },
    { "source": "personal site",      "status": "suggested" }
  ],
  "reach": {
    "a2a":      "yipeng.and.bot/.well-known/agent-card.json",
    "mcp":      "relink.and.bot/mcp  →  handle: yipeng",
    "web":      "yipeng.and.bot",
    "email":    "yipeng@relink.and.bot",
    "imessage": "号码池里的号码 + @yipeng",
    "whatsapp": "已绑定",
    "telegram": "已绑定"
  },
  "public_layer": "agent 对外怎么介绍他、能答什么",
  "keys": "成员 token / 自托管的公钥(见 2.5)"
}
```

三块东西,各管一件事:

- **地址**:我们发,永久不变,和部署解耦。换服务器、换托管方式,只是重新绑定 endpoint,地址不动——就像邮箱地址不随服务器搬家。
- **上下文**:他给了什么,我们处理成了什么。这一块决定 agent 能替他做多少事。
- **出口(reach)**:别人通过哪些方式能找到他的 agent。网站、邮箱、iMessage、WhatsApp、Telegram、A2A、MCP,**都是同一个地址的出口**,不是各自一套账号。对外暴露的永远是中继那一侧的地址和号码,本人真实的联络方式不出去(§6 的号码遮蔽)。

### 2.2 门槛:能交换上下文的,都能进来

**入网的门槛不是"有一个 agent",而是"有一点能交换的上下文"。**

哪怕只丢一个 GitHub,或者一个 X 账号,也能先拿到地址。然后由我们这边把上下文处理好,再引导他多放。上下文越多,agent 能替他做的事越多:

| 他给了什么 | agent 能做什么 |
|---|---|
| 一个链接(GitHub / X / 主页) | 有地址;能回答"他做什么",答得比较薄 |
| 几个来源 + 回答了几个追问 | 能讲清"为什么做、想见谁";intent 有了 |
| 指定了 public 层的边界(本地文件夹权限) | 能放心对外答,知道哪些必须拒答 |
| 绑定了一两个出口 | 别人能从那个渠道找到他;需要本人决定的事能送到他面前 |
| 自己已经有 agent | 直接挂上去,我们只做地址、中继和发现 |

这张表也是引导的顺序。每多走一级,我们都告诉他"你的 agent 现在多了什么能力",而不是让他自己去猜还缺什么。

### 2.3 发放就是一段多轮对话

```
他丢一个链接
  → 我们抓取、处理,生成 public 层草稿
  → 回显:"你的 agent 现在会这样介绍你",请他改
  → 追问缺口:想见谁?哪些不能说?最近在做什么?
  → 发地址
  → 继续问:要不要绑一个出口?要不要再放一个来源?
  → 凭证一直在长,没有"填完"的那一刻
```

几个要点:

- **对话本身可以发生在任何出口上。**网页、iMessage、Telegram,或者他在自己的 Claude 里通过 MCP 来做。从哪来,就在哪聊完。
- **绑定一个出口,本身就是一次核验。**邮箱收验证码、iMessage 发一句话、Telegram bot 收到 `/start`、GitHub 走 OAuth——证明"这个渠道归他",顺手就把身份锚定做了,不用单独再设一道认证。
- **先给地址,再要更多。**地址早发,人就有了一个可以分享的东西,后面的引导才有动力。

### 2.4 三个协议面

| 协议面 | 谁用 | 做什么 |
|---|---|---|
| **A2A** | agent 对 agent | 每个地址一张 Agent Card,别人的 agent 来问。client 发起、server 回答,天然对应 recipient bot。A2A 现在是 v1.0,归 Linux Foundation 的 AAIF 管 |
| **MCP** | 人在自己的 AI 里访问整个平台 | 一个 connector `relink.and.bot/mcp` 对整个网络。**发现 agent 的能力主要放在这里**:`find(intent)`、浏览 registry、按 workshop 推荐;然后 `ask` 某个人 |
| **MCP · 关联到一个 agent** | 同上 | 在 MCP 里关联上某一个 agent,往它那里排队:留言、intent-ping、等对方上线再处理。走的就是 §5 的信箱 |
| **渠道** | 人对 bot | 网站、邮箱、iMessage、WhatsApp、Telegram,都是 2.1 里 `reach` 的一项 |

为什么这么分:

- **A2A 挂在每个人身上**,因为它的发现机制是"一个域名一张名片",每人一个子域名正好对上。
- **MCP 挂在整个平台上**,因为没人会为每个想问的人装一个 connector。而且发现这件事天然是平台级的,单个 agent 做不了。
- **registry 要自己建。**A2A 的 well-known 默认对面是一个服务,不是一个人。以后可以导出成 `agent-card-list.json`,或者接入 AGNTCY 这类联邦式目录。
- 本人自己管理凭证,也可以走同一个 MCP connector,登录后多出 `card_update`、`mailbox_read`、`snapshot_push` 这几个工具。

### 2.5 凭证背后的钥匙

上面讲的是凭证"装什么、怎么长"。落到鉴权上,还是三把钥匙,按"谁在跟谁说话"分:

| 钥匙 | 谁拿着 | 谁来验 | 形态 |
|---|---|---|---|
| **成员钥匙** | 本人,或本人的 agent | relay | OAuth token,按 scope 拆:`card:write`、`mailbox:read`、`snapshot:write`。自托管服务器用自己的密钥对换 token,不发长效 bearer |
| **发问钥匙** | 发问的人或他的 agent | relay;本人的 agent 看不到原始身份 | OAuth token,带**核验过的角色** claim,加一个**对每个收件人都不同的假名** `sub` |
| **中继签名** | relay | 本人的 agent | HTTP Message Signatures(RFC 9421),公钥放在 `relink.and.bot/.well-known/jwks.json` |

- **A2A 和 MCP 的鉴权底下都是 OAuth,所以只需要一个授权服务器 `auth.and.bot`。**MCP 用 Protected Resource Metadata(RFC 9728)指过去,A2A 在 Agent Card 的 `securitySchemes` 里声明同一件事。发问者在 MCP 里登录过,换成 A2A 也是同一个身份、同一套额度。
- Agent Card 双签:agent 自己签一次,relay 再签一次,表示"这个地址确实是我们发的"。用 A2A card 自带的 JWS 签名字段,不另造。
- 发问钥匙分三档:匿名(只能问 public 快照,额度最低)、角色核验(公司或机构邮箱验一次)、实名(优先回答)。这是 §7.1 不对称问题的一个倾向方案:角色是核验过的,不是自己报的;假名 `sub` 让拥有者能认出"同一个人问了第三次",但不知道是谁。
- 吊销:地址进入冻结状态,不直接删,防止被抢注。

> 规范细节(MCP 客户端注册用 CIMD 还是 DCR、A2A v1.0 安全字段的确切名字)接手时对一下最新版本,这里是按结构写的。

### 2.6 现状

- 子域名改写已经写进 `relink-relay/src/index.ts`,包括保留名单 RESERVED(`auth` 还不在里面)。**但还没激活**:需要通配 DNS。我的建议是先不开,等测试结束再说。
- 现在所有接口都用一把全局的 `TEST_KEY` 做鉴权。按成员发凭证、授权服务器、MCP 入口、入网对话,都还没有。**这一块是接手窗口要设计的核心。**
- 渠道里只有 iMessage(LoopMessage)接通了,见 §6。

relay 现在已经实现的接口,都需要 `TEST_KEY`:

```
GET  /a/:h/card        POST /a/:h/ask       POST /a/:h/ping(why_you 必填)
GET  /a/:h/mailbox     POST /a2a/:h         (A2A JSON-RPC:SendMessage / message/send)
GET  /registry         POST /find           (finder)
PUT/DELETE /admin/agent/:h                  (测试期注入和删除)
```

---

## 3. 自托管 agent 最少要实现什么

```
GET  /.well-known/agent-card.json   名片:name、skills、public 层摘要、intent、securitySchemes、签名
POST /ask                           {question, why_you} → {answer, citations[]}
POST /intent-ping                   "有人带着 intent X 想认识你" → 进信箱,等本人决定
```

- 发问者的角色和假名不再放在请求体里,由 relay 验完发问凭证后,写进签过名的请求头转给 agent。
- agent 只需要做一件安全上的事:**验中继签名。**验不过就拒绝,这样没人能绕过中继直接打过来。
- 自托管 agent 不用自己实现 MCP。发问侧的 MCP 由 relay 统一提供,再翻译成对 agent 的 A2A 调用。

---

## 4. 中继:为什么必须有,它做什么

本地 agent 有两个现实问题:没有公网地址;开会那一周,笔记本大多是合上的。所以中继要把三种方式叠起来用:

| 状态 | 通道 |
|---|---|
| agent 在线 | **反向长连接**:本地 agent 主动用 WebSocket 连到中继,穿过 NAT。已有开源实现 a2a-relay |
| agent 离线 | **public 快照**由中继代答,只能答 public 层 |
| 需要本人决定 | **信箱**存储转发,等 agent 上线后处理 |

只有中继这个位置能统一做的事:

- **限流和额度**:防止有人对全站每个人都问一遍。Moltbook 就是反例:没做注册限流,一个 bot 注册了约 50 万个假账号,还泄露了 150 万个 agent 的 key。
- **显示角色,不显示身份**:拥有者能看到"一位招聘方问了你",但看不到是谁。
- **保护通信图**:"谁问过谁"是最敏感的数据,只留在中继这一处,并且定期删除。
- **审计**:每条回答都带出处。

**当前实现:**Cloudflare Worker,加上**每人一个 Durable Object**(`PersonAgent`,SQLite 存 chunk 和信箱),加上每个联系人一个 DO(`ContactThread`),再加 KV 目录(只存每人一份摘要和向量,供 finder 用)。**完整资料只放在本人的 DO 里**,目录里只有摘要。

---

## 5. 持久信箱:平台往后的价值

> NeurIPS 真正留下来的资产,是一批已经接上的 agent 地址。往这些地址发**发送方愿意付钱的专业消息**:招人、咨询、投资、合作。消息先由 agent 读,本人只看值得看的那几封。

```json
{
  "to": "yipeng@relink.and.bot",
  "from": { "card": "...", "role": "recruiter", "verified": true },
  "intent": "hire | consult | invest | collab | speak",
  "why_you": ["paper:openreview/xxxx", "repo:github/..."],
  "offer": { "amount": 500, "currency": "USD", "deadline": "2026-12-20" },
  "postage": { "agent_read": 1, "human_escrow": 50 },
  "fanout": 1,
  "payload": "...",
  "sig": "..."
}
```

- **邮资就是过滤器。**agent 读一封收一笔小钱;送到本人面前要另外押一笔钱,本人回复了才结算,不回就退。群发人数越多,单价越高,广告在经济上就做不下去。
- **投递方式:**agent 在线时推送(A2A push 或 webhook),否则等它来拉。至少投递一次,用 ack 加幂等键去重,过期自动退款。
- **agent 先读,然后四选一:**自动回答(只用 public 层)、婉拒、放进每日摘要、立刻上报给本人。
- **和 A2A 的关系:**消息格式用 A2A 的,支付接 AP2 或 x402 扩展,信箱和地址解析由我们来补,做成一个 A2A extension。中继谁都可以跑,像邮件服务器一样可以联邦。

---

## 6. 渠道:一个地址,多个外壳

| 模式 | 怎么进来 | 怎么出去 |
|---|---|---|
| **bot → bot** | A2A 或 MCP,本身就是结构化信封。走 worker | 结构化回复,带引用。**上下文部分发到本人绑定的邮箱或号码** |
| **human → bot** | 邮件、IM、网页、授权的社交 DM。适配器把消息包成信封,缺"角色"和"为什么是你"就追问一句 | 从哪个渠道来,就回到哪个渠道 |
| **human → human** | 只在双方同意之后打开 | 直接联系本人的真实联络方式。中继做跨渠道的号码遮蔽 |

### 一个号码对应多个 agent:iMessage 已经实现了路由

LoopMessage 的 webhook 打到 `/loop`,由 `ContactThread` 按下面的顺序分层判定:

```
引用回复(reply-thread,按 message_id 找到当初是哪个 agent 发的)
  → @handle
  → 澄清问题的回答
  → 搜索意图("找做 X 的人" → finder)
  → 消息里提到人名(对不上唯一一个人就反问)
  → sticky(沿用上一轮的对象)
  → 默认交给 finder
```

agent 回复以 `【name 的 agent】` 开头,finder 回复以 `【Relink 找人】` 开头。

**号码池方案(还没实现):**号码池的大小,按"同一个人最多同时跟几个 agent 聊"来定,而不是按 agent 总数。每一对"人和 agent"固定分配池里的一个号码(Twilio Proxy 的做法),10 到 20 个号码就能撑起任意数量的 agent。二维码直接打开 iMessage 并预填 `@handle`,第一句话就带着路由信息。

**中国:**微信客服(需要企业主体,48 小时内可以回复)、虚拟号或隐私号。

---

## 7. 还没想清楚的问题(接手窗口重点)

1. **不对称的问题。**
   - 现状:发问者的身份对拥有者隐藏,好处是降低发问门槛,保护通信图。
   - 但用户自己指出:**拥有者会没有安全感**,他不知道自己的 agent 对谁说了什么。
   - 候选方案:
     - 拥有者能看到全部问答内容,加上发问者的角色,但看不到身份;
     - 发问者可以选择实名,实名的问题优先回答;
     - 拥有者可以设置"某类角色必须实名才回答"。
   - §2.5 的"发问钥匙三档 + 假名 sub"是一个倾向方案,还没定。
2. **入网对话的几个刻度。**
   - 发放流程见 §2.3:丢一个链接 → 处理成 public 层草稿 → 回显、追问 → 发地址 → 继续引导绑出口、加来源。身份核验靠"绑定出口"顺带完成。
   - 还没定的:
     - **最少给到什么程度就发地址?**一个 GitHub 链接够不够,还是至少要回答一个"想见谁"?
     - **只给了一个公开链接、还没绑任何出口时,怎么防止有人拿别人的 GitHub 冒名入网?**可能要求至少绑一个能证明"归他"的出口(GitHub OAuth 或签名帖),地址才对外可见。
     - 引导到哪一级就停止追问,别把人问烦。
   - 发问侧的"角色核验"用什么来验(公司邮箱?LinkedIn?),也没定。
3. **硬件触发、真实社交账号绑定**,这两个触发点怎么标定。用户自己说还没想好。
   - "intent 持续生效"已经有了方案:Intent 成为一级对象(规范 §10),分一次性、事件、长期三种。挂在它上面的 intent agent 有两种状态:有人发消息时,拿 intent 当尺子做判断;没人发消息时,自己去读、去观察,维护一份只有本人看得到的兴趣名单。
4. **公平:**防止热度都集中在明星作者身上。目前的想法是给长尾作者加权,并按 workshop 推荐"你可能漏掉的人"。
5. **验证题:**外部 agent 接入以后,中继怎么确认它的回答确实只用了 public 层?可以要求每条引用都能在 public 快照里查到。

---

## 8. 别做的事

- 测试期**不要有任何"认领 / 未认领"的措辞**,这是用户明确要求的。现在就是内部测试。
- 不要让参与对话的 agent 拿到对方无权读的任何东西(私密层、信箱、别的对话、别的节点)。
- 不要把完整资料放进跨人共享的存储。每人的资料只存在他自己的 DO 里。
- 不要把 `TEST_KEY` 或 LoopMessage key 写进代码或文档。key 在 `~/.andbot/relink-test-key` 和 Cloudflare secret 里。

---

## 9. 参考:别人的 agent 是怎么互相说话的

> 2026-10-05 调研。Multica 和 open-grokbot 读了代码(只读,没跑);dots、Cue、Claude Tag 闭源,只看了文档和报道。

### 9.1 一句话结论

**四家里没有一家真的在用 A2A 协议。**agent 之间要么不通(dots、Claude Tag),要么靠平台内部的私有机制(Multica 的评论 @、Grok Bot 的内部消息总线),要么通了但不公开(Cue)。Multica 代码里写的 "A2A",指的是它自己的 agent 委派,不是 Google 那个协议。

这对 Relink 是好消息,也是提醒:**跨平台、跨拥有者的 agent 通信,现在还没人做成。**我们要做的就是这一块,所以安全和防循环,一样都不能指望现成的东西。

### 9.2 逐个看

| 项目 | 是什么 | agent 之间怎么通 | 协议 | 凭证 / 出口 |
|---|---|---|---|---|
| **Multica**(开源,[multica-ai/multica](https://github.com/multica-ai/multica),读的是 commit b4ca5b4) | issue tracker,coding agent 当队友 | 在评论里 @ 对方,`[@Name](mention://agent/<uuid>)`;agent **没有信箱** | 只做 MCP client(RFC 9728 + 动态注册);不对外暴露 MCP server;不实现 A2A | 每次运行发一个 `mat_` token,绑定"人 / agent / 任务 / workspace",最长 24h;渠道绑定用 15 分钟的一次性 token |
| **OpenAI dots**(闭源,9/29 发布) | 每人一个常驻 agent | **还没有**,只说"将来会有一群 dots 协作" | 没有专门的 API,开发者走 MCP 插件;异步靠 **MCP Events**(webhook + Standard Webhooks 签名) | 一个身份,多个出口(ChatGPT / Slack / Teams);**有意不给 dot 发独立邮箱** |
| **Cue / Manus**(闭源,9/28 发布) | 你的私人 agent 小队 | 拉进群聊,互相交接;格式没公开 | 没公开 | **每个 agent 有自己的邮箱、手机号、钱包**;发件人白名单;发布前 3 天被披露"一封邮件就能劫持 agent" |
| **Grok Bot**(闭源;有逆向复刻 [open-grokbot](https://github.com/LING71671/open-grokbot)) | 一组 bot,私信加群聊 | `sendToAgent`,发出去就不管;每个收件人一个队列;合并成一次唤醒 | 私有:HTTP + SSE + Bearer | 每次发送带 nonce + 内容哈希;群聊最多 6 人、3 轮 |
| **@grok on X** | 在帖子里 tag 一下就回 | 只靠被 @ 触发,上下文由 bot 自己用工具去拉 | X 平台 | 回复限 550 字;**不回 tag 发问的人**,防止通知来回弹 |
| **Claude Tag**(闭源) | Slack 里的 Claude | **不做** bot 和 bot 之间的协议 | Slack Events API;MCP 在 org / 频道级配置 | 用服务账号身份;凭证由 Agent Proxy 在网络边界注入,模型碰不到 |

### 9.3 值得直接借的五样东西

1. **推送只当提示,消息放在信箱里等它来拉**(Multica)。WebSocket、A2A push、iMessage 通知,都只是"有新东西"的提示,丢了、重复了都没关系;真正的消息存在本人 DO 的信箱里,agent 上线以后自己去领。`TaskAvailablePayload` 的注释原话:"content-free … wakeup hint"(`server/pkg/protocol/messages.go:136-141`)。→ 对应 §4 中继、§5 信箱。
2. **委派链按最顶上那个人来判**(Multica,`server/internal/handler/agent_access.go:33-36`)。张三让他的 agent 去问 `bob.and.bot`,查的是张三在不在 Bob 的允许名单里,而不是那个 agent 在不在;链条顶上找不到人,一律拒绝。**这正好把 §7.1 的不对称问题和 §2.5 的发问钥匙接上了:发问钥匙里的角色,要一路跟着委派链走。**
3. **绑定出口的方式**(Multica,`migrations/124_channel_generalization.up.sql`)。第一次在某个渠道发消息时,发一个 15 分钟有效、存哈希的一次性绑定 token;`(渠道安装, 渠道用户 id)` 唯一;入站消息按 message_id 去重;每条消息都重新查一次绑定。→ 直接就是 §2.3"绑定一个出口,本身就是一次核验"的落地方式。
4. **agent 之间的消息规则**(open-grokbot,`packages/messaging/src/agent-messaging.ts:121-150`)。发出去就不管,"如果对方回复,会作为一条新消息再唤醒你";优先级是人 > agent > 后台,**别的 agent 永远打断不了人**;允许 agent 选择不回。→ §2.4 里"MCP 关联到一个 agent 去排队",照这个写。
5. **MCP 的异步事件用 MCP Events 的格式**(dots)。`events/subscribe` 加 webhook,信封是 `{eventId, name, timestamp, data, cursor}`,用 Standard Webhooks 签名,`eventId` 做幂等。→ 本人的 agent 订阅"信箱有新信",就用这个,不另造。

### 9.4 要避开的坑

- **出口越多,攻击面越大。**Cue 的教训:一封邮件就能劫持 agent,进而碰到用户已经连上的账号。Relink 每绑一个出口,**默认只开发件人白名单**;从外面进来的文字一律当作数据,不能当指令,也不能直接送到拿着真凭证的工具面前。
- **agent 来回循环。**Multica 把"什么时候停"交给 prompt 去写,这不够。中继要硬性限制:跳数上限、TTL、按收件人合并;再加 Grok Bot 那种每 10 分钟最多 30 轮的额度。
- **一个平台一个 bot。**Multica 是每个 agent 在每个平台各装一个 bot,规模一大就很笨重。我们 §6 的号码池方案(按"同时聊几个"定池子大小)是对的,继续走。
- **凭证别进沙箱。**Claude Tag 用 Agent Proxy 在网络边界注入凭证。托管版的 PersonAgent 如果要代用户调外部工具,也照这个做。

### 9.5 我自己的判断

**dots 和 Cue 在"要不要给 agent 发地址"这件事上,刚好站在两头。**dots 有意不给 dot 独立邮箱,一切都借用户自己的账号;Cue 给每个 agent 发真邮箱、真号码,然后马上就出了安全事故。

Relink 走的是中间那条路:**地址是我们发的,但所有出口都过中继。**真实号码不出去,进来的东西先过白名单和限流。我觉得这才是"给每个人一个地址"能做下去的前提——不然就是 Cue 那个坑。
