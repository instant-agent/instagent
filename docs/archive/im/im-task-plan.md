# IM 发送侧改造计划与交付记录

源自 2026-11-27 的 `im-task-plan.html`（`q/im-channel-format`）。原计划覆盖 iMessage、WhatsApp、微信客服、飞书、钉钉、企业微信，企业微信排最后。首批发送改造、测试码管理和投递保护经 PR #96（`f3cbbd71`）合入主干。渠道呈现与投递归 Instant，活动、匹配与连接归 a Network，个人材料与可见范围归 Context Container。历史调查见 [渠道形态对照](im-channel-format.md)，真机验证的历史设计见 [推送测试](im-push-test.md)。

## 原计划与主干对照

| 任务 | 原计划及依赖 | `a261ef82` 核对结果 |
| --- | --- | --- |
| T0 | 抽取段解析、微信客服与 iMessage 发送器，保持请求行为 | `0a21c89a` 已合入主干 |
| T1 | 飞书、钉钉、WhatsApp 内联分支复用段解析，依赖 T0 | 已接入 `readPart`，飞书两条路径各保留自己的投递处理 |
| T2 | 将文字格式移到 Instant，依赖 T0 | `252ac2a2` 已合入。`text.js` 实现 `textOfTurn`、`imMarkup`、`urlSpace` 等，Relay 的 `turnText` 仍负责传应用配置 |
| T3 | 恢复照片输出，先确定 Loop 可取图及访问边界，依赖 T1 | `613952b8` 为 iMessage、WhatsApp 增加 `IM_PHOTO`。原提议也讨论企业微信链接兜底，普通企业微信回复仍走 Markdown |
| T4 | WhatsApp 独立发送器，依赖 T1、T2 和真机基线 V；对比消息数、格式、附件与重试 | `613952b8` 增加 `WA_OUTBOX`，关闭时走原路径。后续提交针对不确定回执和明确拒绝细化重试；代码和替身验证无法确认真机效果 |
| T5 | WhatsApp 议程发图，依赖 T4，复用同一开关并保留 AIE 活动门槛 | `613952b8` 已接到 `agendaSend` |
| T6 | 先确认微信客服中 Markdown 实际出现频率，再决定是否处理，依赖 T2、V | 保留为原计划中的调查；主干发送器合并纯文字后发送 |
| T7 | 钉钉对话人物卡复用主动推送的按钮卡，复核 `dt:taps` 对应关系，依赖 T1 | 普通对话 outbox 仍单发图片且 `menu` 为空 |
| T8 | 调研飞书以外的等待提示，依赖 T4；微信客服一条提示会占用五条窗口额度中的一条 | 原来的 30–38 秒只代表当时估计，后续需结合搜索耗时和各渠道能力再判断 |
| T9 | 调研企业微信长连接的图片、模板卡与按钮，依赖 T1 | 普通出站发送 Markdown，欢迎事件已有模板卡；原计划的对话图片及按钮仍须单独评估 |
| T10 | 可选拆分 `connSend`，依赖 T1，仅当多个任务需要改主动推送路径时再做 | 仍有按渠道分发；原提议将这项排后以降低与匹配、连接并行改动的冲突 |
| V | 真机截图基线，原计划选找人、问某人、议程、连接请求四种回复 | 归档材料只有读码和本地替身记录。真机基线需要授权、测试对象和实际结果 |

主干依据：[Relay 分发与推送](../../../relink-relay/live/index.js) · [文字变换](../../../relink-relay/live/instant/text.js) · [Loop 发送器](../../../relink-relay/live/instant/loop.js) · [钉钉发送器](../../../relink-relay/live/instant/dingtalk.js) · [微信客服发送器](../../../relink-relay/live/instant/wxkf-outbox.js)。

## 保留的决策与历史验证

- 原计划将结构性抽取与用户可见变更分开，前者对比旧版请求与状态，后者先对模拟账号开 `sims` 并交付新旧对比。照片缺失当时被提议按修复处理，仓库实际对 Loop 照片走开关。WhatsApp 优先级基于 NeurIPS 场景判断，缺渠道使用量。发布分类、授权和 hold 以现行规则为准。[仓库规则](../../../AGENTS.md) · [发布队列](../../RELEASE-QUEUE.md)
- T0 交接以 `f6164f46` 为起点，原件记录新增 18 个行为用例、入口减少 144 行，并报告 34 组新旧输入的请求、消息 ID 与已发段记录一致。历史报告还记录 deployment 1062/1062、identity 150/150、模块覆盖检查 4/4 及两个 Relay 目标构建通过。这些数字属于原交接。可通过 `git show --stat 0a21c89a` 核对改动清单，现行用例使用虚构联系人与替身服务，覆盖图片、菜单、额度兜底及 Loop 发送。[Loop 用例](../../../tests/deployment/loop-outbox.test.mjs) · [微信客服用例](../../../tests/deployment/wxkf-outbox.test.mjs)
