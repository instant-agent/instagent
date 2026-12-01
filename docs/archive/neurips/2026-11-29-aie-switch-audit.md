# AIE 与 NeurIPS 流量切换审计

原件为 `neurips-aie-switch-audit.md`。原审计发表于 2026-11-29，代码基线 `608a5cc0`，还使用了当日线上设置和 KV 的观察。本归档对照 `a261ef82`，仅凭本地代码、文档和历史复核。下列待决项记录当时的风险与决策边界，完成情况以对应发布和数据核查记录为准。

## 资料污染和活动行为

| 原审计项 | 归档结论 |
| --- | --- |
| 1 · 压测假页面 | #252（`608a5cc0`）已合入，Join staging 配置显式将 `READER_FAKE` 置为 `0`。原审计称 11-02 起至关闭前，需登录站点的链接可能被读成压测内容。影响可能跨 Join 草稿和已导入的 bot 原文。关配置和清理既有数据分别验收。本次未核实实际发布值、受影响范围或清理状态。 |
| 2 · NeurIPS 匹配与活动房间 | Relay 两套仓库配置的 `MATCH_CRON` 均不含 `neurips-2026`。`eroomEvent` 和 `ownerChatPass` 也按该清单过滤。是否开放属于会改变推荐效果的决定，沿用根规则的模拟账号验证和批准边界。 |
| 3 · 邀请门 | 站点 `gated()` 取决于邀请签名配置和 `INVITE_ONLY`。原审计记有当日入口开放的观察。仓库中的 `keep_vars` 配置使代码版本不足以确认线上取值。是否开放仍须以有授权的设置记录为准。 |
| 4–5 · 渠道归属 | 原审计观察到飞书、钉钉在识别交接身份前沿用 AIE 默认活动，并提请确认站点微信按钮的实际接入账号。按钮源码与旧入口共用兜底链接，只能说明链接相同。独立应用属于账号级资源决策。归档省略应用标识、客服链接和 KV 实值。 |
| 6 · 小聚归属 | 当前 `gatherRoute` 创建时仍从环境默认值或 `IM_NODE` 取活动，旧报告记录了两活动共池风险。拆分前需决定如何归属已有记录。 |

配置及实现见 [Join staging 配置](../../../andbot-join/wrangler.staging.toml)、[Relay staging 配置](../../../relink-relay/live/wrangler.staging.toml)、[Relay 入口](../../../relink-relay/live/index.js)、[NeurIPS 站点 Worker](../../../relink-onepager/neurips-site/worker.js) 和 [根规则](../../../AGENTS.md)。

## 跨站契约和发布边界

| 原审计项 | 归档结论 |
| --- | --- |
| 7–8 · AIE 链接与绑定 | 当前 Relay 仍有 AIE 域名的卡片、GIF 及绑定提示。现有绑定页在 chat-site 的 `/bind/`，NeurIPS 的切换设计要同时考虑落地页与跨入口身份。参见 [绑定说明](../../BOT-BINDING.md)。 |
| 9 · 无活动兜底 | `network/scope.js` 的 `IM_NODE` 仍默认 AIE。原审计建议把无活动状态作为独立设计处理，涉及加入活动与欢迎行为。 |
| 10 · lab 活动入口 | 原引路径漏了 `site/`。当前 [chat-site 页面](../../../relink-onepager/chat-site/site/index.html) 的 NeurIPS 入口仍传空 `node`，并把它描述为默认网络。活动归属取决于 Relay 的下游默认值及邀请判定，归档未验证线上生成的草稿。 |
| 11 · 身份证明来源 | [Join 的身份证明](../../../andbot-join/identity-proof.js) 仍生成固定来源文案。当前 [Relay 网页身份恢复](../../../relink-relay/live/identity-web.js) 校验 Join 响应、handle 格式和草稿证明 ID。原报告提出的完整来源文案匹配未在该路径中找到。 |
| 12 · 测试 hold | [发布队列](../../RELEASE-QUEUE.md) 在合并前读 hold。当前 [发布工作流](../../../.github/workflows/cloudflare.yml) 按差异选发布目标，纯 Markdown 可跳过发布，单站点有单独分支，工作流没有直接读取该变量。应按发布队列规则协调手动合并。 |
| 13 · 监控与环境切换 | 原审计把 AIE 网关冒烟的覆盖边界、staging 告警过滤、受邀人初始化标记列为切换风险。站点仍默认使用 staging Relay，受邀人联系方式导入还有独立状态，切换 Relay 时应区分投递验证与资料初始化。原审计对实际告警和联系人状态的判断没有在本次归档重测。 |
| 14 · 当时的文档差距 | [发布指南](../../DEPLOYMENT.md) 的 8 个 Worker 是 10-31 核验口径，当前 [目标清单](../../../scripts/cloudflare/targets.json) 有 13 项。站点默认环境见 [站点配置](../../../relink-onepager/neurips-site/wrangler.toml) 和 [根规则](../../../AGENTS.md)。当前服务职责见 [架构总览](../../ARCHITECTURE.md)，Join staging 是否手动发布以目标清单与工作流为准。 |

原件将 #160、#171、#238、#252 以及 AIE 欢迎语配置列为当时已处理。本地历史确认这些 PR 已合并。欢迎语状态是原审计的线上观察。
