# 用企业微信「微信客服」接入 and.bot：试接说明（2026-10-26）

给愿意帮忙试接的朋友。需要的条件：一个**已认证的企业微信**，一个**已备案的域名**（备案主体和企业微信的企业主体一致或有关联），一台**有固定公网 IP 的服务器**。

做完之后，任何微信用户点一个链接或扫一个码，就能直接和 and.bot 对话，不用加好友，也不用装 app。

**全程不需要把任何密钥交给 and.bot。** 企业微信的 Secret、Token、EncodingAESKey 都只放在你的服务器上。

---

## 1. 为什么用「微信客服」

| 方式 | 谁能来聊 | 适不适合 |
|---|---|---|
| 企业微信「智能机器人」（长连接） | 只有这个企业的成员 | 不适合，参会者不是你企业的人。and.bot 已经做过这条，只覆盖企业内部 |
| 企业微信自建应用的消息回调 | 只有企业成员 | 不适合 |
| **企业微信「微信客服」** | **任何微信用户**：点客服链接或扫码就能进 | **适合，这次试的就是它** |
| 微信公众号（服务号） | 任何关注了的人 | 也行，但要另外有一个认证服务号 |
| 微信 ClawBot | 只给自己用，别人加不了 | 不适合 |

## 2. 为什么需要备案域名和固定 IP

- **回调地址**：企业微信只接受备案主体和企业主体一致或有关联的域名。不符合时，后台会报"域名主体校验未通过，需配置备案主体与当前企业主体相同或有关联关系的域名"。and.bot 的域名在 Cloudflare 上，所以回调必须落在你的域名上。
- **调接口的 IP**：调接口的服务器 IP 要加进应用的「企业可信 IP」，否则会返回 60020（not allow to access from your ip）。Cloudflare 没有固定的出口 IP，所以收发消息的桥接服务要放在你的服务器上。

## 3. 在企业微信后台开通（按官方文档）

### 3.1 建一个自建应用
1. 打开企业微信管理后台 → **应用管理** → 自建 → **创建应用**。名字可以叫 and.bot；可见范围至少包括管理员，以及以后可能要人工接待的同事。
2. 记下三样东西：
   - **AgentId** 和 **Secret**：在应用详情页。
   - **CorpID**：在「我的企业」→ 企业信息页最下方。
3. 注意：从 2023-12-01 起，新企业不能再用「微信客服」系统应用的 Secret 调接口，要用这个自建应用的 Secret 换 access_token。

### 3.2 配置这个应用的开发者接口
在应用详情页下方的「开发者接口」里：
1. **接收消息** → 设置 API 接收：
   - **URL**：`https://你的备案域名/wecom/kf`（第 4 节的桥接服务）；
   - **Token**、**EncodingAESKey**：随机生成。

   点保存时，企业微信会向这个 URL 发一个校验请求，桥接服务必须已经部署好，并能正确解密、原样返回 echostr。
2. **企业可信 IP**：填你服务器的公网出口 IP。
3. 如果后台提示需要「可信域名」，也填你的备案域名。

### 3.3 开通微信客服，建客服账号
1. 管理后台 → **应用管理** → **微信客服** → 创建客服账号。名称可以叫 and.bot，头像我们可以提供。
2. 在账号详情里复制「**客服链接**」或下载二维码，微信用户就从这里进入会话。

### 3.4 把客服账号交给自建应用管理
1. 在「微信客服」页面点 **「API」** 小按钮。
2. 在「**可调用接口的应用**」里选上 3.1 建的自建应用。
3. 在「**通过 API 管理微信客服账号**」→「企业内部开发」里，把 3.3 的客服账号交给这个应用管理。

交出去以后，这个账号的消息和事件都会回调到 3.2 的 URL，后台原生的接待规则不再生效。

**注意：** 客服账号对应的接待人员必须在应用的可见范围内，否则会返回 60030。

## 4. 桥接服务要做的事

建议用官方的加解密库（WXBizMsgCrypt，各种语言都有）处理回调。

1. **收回调**
   - **GET**：校验 URL，解密后返回 echostr。
   - **POST**：解密 XML，`Event` 为 `kf_msg_or_event`，拿到 `Token` 和 `OpenKfId`。
   - **先回 `success`**，后面的事放到后台去做。企业微信几秒内收不到响应就会重试，而 and.bot 回答一个问题常常要 20–50 秒。
2. **拉消息**：调 `POST https://qyapi.weixin.qq.com/cgi-bin/kf/sync_msg?access_token=…`，body 是 `{cursor, token, open_kfid, limit}`。
   - `token` 用回调里的，10 分钟内有效。
   - `cursor` 第一次不填，之后每次都把返回的 `next_cursor` 存进数据库，下次带上。
   - 一直拉到 `has_more = 0` 为止。不能用 msg_list 是否为空来判断停不停。
   - 只能拉到最近 3 天的消息。
3. **逐条处理**
   - **微信用户发来的文字**（`origin = 3`、`msgtype = text`）：转给 and.bot（第 5 步）。
   - **图片、语音、文件等**：先回一句"目前只看得懂文字"。
   - **`event_type = enter_session`**（用户从客服链接进来）：
     - 读出 `scene_param`，里面是活动码，见第 6 节；
     - 如果带了 `welcome_code`，调 `kf/send_msg_on_event` 发欢迎语，要尽快发，文档有时限。
     - 建议在欢迎语里写明"这个对话由 and.bot 处理"。
   - **`msg_send_fail`**：记下来。`fail_type = 4` 表示会话已经超过 48 小时。
4. **会话状态**：只有会话处于「新接入待处理」或「由智能助手接待」时才能发消息。可以先调 `kf/service_state/trans`，把会话转成「由智能助手接待」，具体取值看下面「分配客服会话」那篇文档。
5. **调 and.bot**：试用阶段直接用公开的网页聊天接口，见下一节。
6. **回给用户**：调 `kf/send_msg`。
   - 发 `text` 时，`content` 每条不超过 2048 字节。
   - **用户主动发消息后的 48 小时内，最多能发 5 条**；用户再发消息，额度重新开始。所以要把 and.bot 回答的几段合并成 5 条以内。
   - 想做"点一下就选"的效果，可以用 `msgmenu`，里面 click 类菜单最多 10 个。

## 5. 调 and.bot（试用：公开接口，不用密钥）

```
POST https://lab.and.bot/api/chat
Content-Type: application/json

{
  "contact": "web-<12 位小写十六进制，由 CorpID+external_userid 算一个稳定的哈希>",
  "text": "用户发的那句话（不超过 500 字）",
  "lang": "zh-Hans",
  "node": "aie-shanghai-2026"
}
```

- **返回**：JSON，`reply` 是完整的回答。几段之间用空行隔开，可以按空行拆开再合并成 5 条以内。
- **图片卡片**：回答里如果有 `[[img:/api/d/<id>/c1.jpg]] 说明文字` 这样的标记，把它换成链接 `https://lab.and.bot/d/<id>`，再加上说明文字。
- **联系人编号**：`contact` 对同一个微信用户必须一直不变，and.bot 靠它记住上下文。不要把 external_userid 原样放进去，用哈希。
- **`node`**：决定这个人进哪个活动的网络。不填就是默认的 NeurIPS。
- **限制**：每个来源 IP 每小时 40 条，全站每小时 1500 条，单条 500 字以内。试用够用；正式用的话，我们会给一个带密钥、不受这个频率限制的接口。

## 6. 带活动码的客服链接

在客服链接后面加 `scene_param` 参数（URL 编码），用户进入会话时，`enter_session` 事件里会带回这个值。比如：

```
https://work.weixin.qq.com/kfid/kfcxxxxxxxx?enc_scene=…&scene_param=AIESH26
```

桥接服务收到 `AIESH26` 后，以后这个用户的消息都带 `"node": "aie-shanghai-2026"`。活动码和活动的对应表，我们会给你。具体参数写法以官方「获取客服账号链接」文档为准。

## 7. 测试清单

- [ ] 3.2 保存回调 URL 时校验通过。
- [ ] 手机微信点客服链接，收到欢迎语。
- [ ] 发"上海站有哪些讲 agent 基础设施的演讲？"，20–50 秒内收到回答，分成不超过 5 条。
- [ ] 用带 `scene_param=AIESH26` 的链接进入，回答的范围是上海站。
- [ ] 隔一段时间再问，and.bot 记得前面聊过什么，说明 `contact` 是稳定的。

## 8. 要发给我们的，以及我们会给你的

- **发给我们**：客服链接或二维码，你测试的时间段。**不要发任何 Secret、Token、EncodingAESKey。**
- **我们会给你**：头像图、活动码对应表，以及正式接口和密钥（等试通了再做）。

## 官方文档
- 微信客服概述：https://developer.work.weixin.qq.com/document/path/94638
- 接收消息和事件（sync_msg、事件类型）：https://developer.work.weixin.qq.com/document/path/94670
- 发送消息（send_msg、48 小时 5 条、msgmenu）：https://developer.work.weixin.qq.com/document/path/94677
- 发送欢迎语等事件响应消息：https://developer.work.weixin.qq.com/document/path/95122
- 分配客服会话（service_state）：https://developer.work.weixin.qq.com/document/path/94698
- 添加客服账号：https://developer.work.weixin.qq.com/document/path/94662
- 获取客服账号列表：https://developer.work.weixin.qq.com/document/path/94661
- 回调和加解密总说明：https://developer.work.weixin.qq.com/document/path/90238
