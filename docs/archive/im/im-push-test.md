# IM 真机推送测试的设计与安全边界

源自 2026-11-27 的 `im-push-test.html`，原调查基于 `q/im-channel-format` 的 `44ae1fa4`，之后补记了管理发送保护 `f9a0f4c2`。调查来自读码，其中扮演模拟账号后能否收到真机回复和推送属于推断。本文保留测试设计和改造历史，当前行为按 `a261ef82` 源码核对。执行真实渠道测试需要单独授权，staging 有 neu.rip 真实用户。[仓库规则](../../../AGENTS.md) · [发布队列](../../RELEASE-QUEUE.md)

## 原调查的发现与后续变化

- 五个渠道具备入测转发：Loop 下的 iMessage、WhatsApp，以及微信客服、飞书、钉钉。生产识别入测标记 `test:<测试码>` 或 staging 的网页交接码，并为渠道联系人保留 30 天入测标记。退出测试会取消后续转发。企业微信长连接直接进入自身入站处理，仍缺少同类入测路径。[Relay 入口](../../../relink-relay/live/index.js) · [HTTP 路由](../../RELAY-HTTP-ROUTING.md)
- 原调查需要手工维护生产 KV 的测试码。`95aa9d1c` 加入生产 `/admin/testcodes`；后来的实现用 `_im-test-codes` 管理签发、撤销和校验，并同步兼容 KV，首次写入前保留旧数据。代码中的配置总码与签发的个别码有不同来源。[架构总览](../../ARCHITECTURE.md) · [测试码实现](../../../relink-relay/live/instant/test-codes.js) · [测试码用例](../../../tests/deployment/test-codes.test.mjs)
- staging 可经内部服务绑定取得生产渠道配置，具备触达真实设备的能力。原调查所列的微信客服代理地址和代理密钥缺口已补上，后续实现对不明的微信传输配置保守失败。借用清单仍无 `LOOP_SENDER`，原调查也未验证其影响。[渠道配置实现](../../../relink-relay/live/instant/test-env-keys.js)
- 当时发现 staging 的 `/admin/notify`、`/admin/sendtest`、`/admin/matchpics/:key` 发送分支可绕过普通排队推送的检查。`f9a0f4c2` 加保护，`b388d4c6`、`cd494234` 进一步收紧。主干中直接发送要求生产对实际目标返回肯定的入测结果，未知或失败时拒绝。普通排队推送在无法取得生产判断时仍可采用三天内转发记录作兼容兜底；生产明确答复未入测时，该兜底不适用。入测标记也可能来自网页交接，所以授权测试对象仍需单独确认。[管理路由](../../../relink-relay/live/admin-tools-http-routes.js) · [投递准入](../../../relink-relay/live/instant/test-reach.js) · [准入用例](../../../tests/deployment/test-reach.test.mjs)

## 保留的验证设计

| 对照项 | 原调查准备收集的证据 |
| --- | --- |
| 对话基线 | 记录找人卡、问某人及照片、议程、长回答的真机截图。议程依赖 AIE 活动范围，长回答用于比对段落和条数。 |
| 新旧效果 | 同样输入分别观察旧路径与 `IM_PHOTO`、`WA_OUTBOX` 路径。`sims` 按联系人或其归属账号判断。原调查提出用已入测的真机扮演模拟账号以命中开关；回复、模拟账号互推与实际送达均未验证，命中开关本身无法证明送达权限。 |
| 主动推送 | 将连接请求和推荐卡分开观察，记录路由、暂存和客户端结果。原计划用已入测且符合节点与推送额度条件的非模拟测试成员验证推荐推送；静默模拟账号与推送资格是单独的条件。 |
| 收尾 | 清理当轮测试连接、临时账号状态和测试码，并按发布规程交还 hold。归档保留验证设计和清理责任。 |

原调查的缺口是跨渠道真机基线和端到端截图。仓库 [staging 往返测试](../../../tests/staging-eval/README.md) 提供模拟多账号对话与连接剧本，渠道客户端渲染需要另行取证。`im-preview.html` 已按要求删除，可用 `node scripts/im-preview/build.mjs <输出文件>` 以虚构场景生成对照。参见 [渠道形态对照](im-channel-format.md) 与 [预览脚本](../../../scripts/im-preview/build.mjs)。
