# 2026-11-28 事故记录：neu.rip 的 iMessage 交接落入生产

源自 `staging-explainer.html`。原件结合仓库代码和当日只读线上记录，解释一位用户从 neu.rip 切到 iMessage 后被当成新用户的原因。本次在 `a261ef82` 上核对修复和回归用例。真实码值、个人入口、账号、号码尾号、精确事件时刻和原始消息正文已移除。

## 当时的路径和失效点

1. neu.rip 的默认聊天环境为 staging。用户通过个人邀请页在 staging 继续网页会话，预置 bot 的申领记录也在 staging。
2. 用户点 iMessage 后，页面从 `/im/optin` 获取 Loop 的收件地址和预填文本。该入口查的是生产环境里的角色，无法识别仅存在于 staging 的申领记录。页面当时也没有追加由网页环境签发的交接码，最终只带了 Loop opt-in 文本。
3. 用户发出预填短信后，Loop webhook 到达生产 Relay。生产未看到可用于转发的 staging 交接码，按本地入站处理；结果是将用户视为新联系人并索要资料。WhatsApp 按钮共用相同的预填流程，修复覆盖了两者。原件观察到的事件来自 iMessage。

原解释强调网页聊天和渠道回调的入口不同。仓库里两份 Relay 同用 `index.js`，会话对象和 `RL` KV 各用不同绑定。部分能力、数据资源和渠道配置可共享或经服务绑定访问。当前 staging 配置允许 `workers.dev`，因此旧稿的「只能由其他 Worker 访问」不能作为网络边界。`NR_DEFAULT_ENV = "test"` 是 neu.rip 的仓库默认配置，网页路由还检查 staging 服务绑定和测试环境配置。staging 接待真实用户时，用户可见变更按发布规则处理。[生产配置](../../../relink-relay/live/wrangler.toml) · [staging 配置](../../../relink-relay/live/wrangler.staging.toml) · [neu.rip 配置](../../../relink-onepager/neurips-site/wrangler.toml) · [网页路由](../../../relink-onepager/neurips-site/worker.js) · [仓库规则](../../../AGENTS.md)

## 三种码的用途

| 名称 | 用途 |
| --- | --- |
| Loop opt-in 码 | 渠道服务用来记录设备主动加入。 |
| 申领码 | 由预置 bot 所在环境识别，用以认领该 bot。 |
| 网页交接码（hand code） | 由网页所在环境签发，保存网页联系人的交接信息，也可携带身份申领线索。生产可只读询问 staging 是否签发过该码；目标环境消费时取出并删除。仓库里交接记录有效期为 6 小时，生产入测标记为 30 天。 |

[跨入口绑定文档](../../BOT-BINDING.md) · [Relay 签发和消费](../../../relink-relay/live/index.js) · [交接路由](../../RELAY-HTTP-ROUTING.md)

## 原记录支持的判断

- 原件称同一申领记录的只读查询在生产返回 404、在 staging 返回 200，支持两边的申领状态不同。
- 原件记录生产在调查当天收到涉事联系人的四次 22 字符入站和一次 25 字符回复，staging 无对应新增 Loop 记录。入站长度与当时的 opt-in 文本相符，回复长度与新用户引导相符。长度与分布支持上述路径分析。原始消息正文和人的身份无法靠这些计数确认。
- 原件还观察到另一组两次相同长度的入站，但无法确定入口和发件人，因而无法据此扩大受影响范围。以上是历史调查记录，本次归档只核对仓库。当前实现的 `loop:recent` 保留最近 100 个事件，`text` 字段保存字符数或绑定命令标记。其他元数据仍可能关联个人。

## 修复与核对

`918a2207` 经 PR #160（合并提交 `1c25d862`）进入主干。网页现在在获取 opt-in 的同时等待网页申领，再取或复用当前访问的交接码，存在时追加到预填消息。生产能识别 staging 签发的交接码并把消息转发过去。在交接码不可用时，页面仍以 Loop 原预填文本继续。回归用例分别覆盖页面附码、缺码兜底和生产识别转发，未提供这起事故的修复后真机结果。[页面实现](../../../relink-onepager/neurips-site/site/index.html) · [页面用例](../../../tests/deployment/neurip-imessage-hand.test.mjs) · [转发用例](../../../tests/deployment/testenv-hand.test.mjs)
