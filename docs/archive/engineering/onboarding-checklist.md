# 上手清单补记（2026-11-26）

原清单以 11 月 26 日的 `83b19dd` 为背景，包含当时的测试计数、发布快照和两个分支的交接。以下保留源码导航的差异与仍成立的工程观察，以 2026-11-29 的 `a261ef82` 复核。

## 入手时容易混淆的两条路径

- **Relay 的对话 harness。** 生产和 staging 两份仓库配置均为 `HARNESS=on`。`ContactThread.inbound` 进入对话决策时先调用 `hDecide`，无结果时再调用 `decide`。架构总览的 Jev 路由说明描述的是 `decide` 内部。渠道回调、队列及发送的行为因渠道而异，排查失败时从相应适配器和会话状态入手。这一条同时保留了原六图中的路由提示。[Relay 入口](../../../relink-relay/live/index.js) · [渠道与会话](../../../relink-relay/live/instant/AGENTS.md) · [架构总览](../../ARCHITECTURE.md)
- **Join 的本地测试 harness。** `npm --prefix andbot-join run test:harness` 启动本地 workerd，运行实际 Join 逻辑和页面，模型、消息及外部网页由夹具提供。普通 `dev` 入口需要配置真实服务绑定才能走完整流程。[Join 本地开发说明](../../../andbot-join/dev/README.md)

## 两条分支交接的后续

| 原稿主题 | `a261ef82` 复核 |
| --- | --- |
| Hub 文档上传和下载 | 主干已含上传 `6ecf96d9` 和下载按钮 `81bf817c`。源码与接入指南均有文档上传入口。旧分支的合并建议和当时手动部署的版本只适用于原快照。Hub 的线上版本须独立核对。 |
| NeurIPS 独立搜索及社交表 | 英文页面与社交表已随 `acdfc85f` 合入。重建说明已由 `7aa73d13` 纳入交接文档，重建表与刷新来源数据的时点仍有区别。独立搜索服务的发布由它自己的交接文档说明。 |

[Hub 接入指南](../../../project-hub-mcp/docs/接入指南.md) · [独立搜索交接](../../../neurip-search/交接-search.md)

Hub 的上传和同步脚本当前都读取再整体写回 `docs:index`。同步脚本保留读取时已存在的上传条目。两个写入方读到同一旧目录后相继写回时，后写一方可能覆盖另一方添加的目录项，独立键中的正文可能仍在。这是从当前源码推导的并发窗口，原稿未给出复现结果。[Hub 写入](../../../project-hub-mcp/worker.js) · [Hub 同步](../../../project-hub-mcp/sync-docs.mjs)

## 读旧发布记录时

原稿中的 12 个目标是 11 月 26 日发布样例的口径。当前清单有 13 个目标，含受邀人联系方式 Worker。判断一次发布更新了哪些服务，以该次提交的工作流和发布状态附件为准。测试计数、hold 值和手动部署版本也只对各自核验时点有效。[发布目标清单](../../../scripts/cloudflare/targets.json) · [发布工作流](../../../.github/workflows/cloudflare.yml) · [部署说明](../../DEPLOYMENT.md) · [发布队列](../../RELEASE-QUEUE.md)
