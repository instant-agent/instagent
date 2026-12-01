# Bot 的建立、目录可见性和三类向量

整理自 2026-11-27 的存储说明，以 2026-11-29 的 `a261ef82` 核对实现。容量测量及旧单键阈值见[目录容量基线](bottleneck-directory-limits.md)。

## 建好、上目录和入人物索引是三个动作

| 场景 | 建立和上目录 | 可在源码中看到的例子 |
| --- | --- | --- |
| 本人通过 Join 提交材料 | Join 从草稿读取已完成的材料，建 bot 时走上目录分支。当前构建代码中确认页用于查看和修改，旧草稿的未列出状态仍有兼容处理。 | [Join 构建步骤](../../../andbot-join/worker.js) |
| 为受邀人预建 bot | `listed=0` 会先保存个人材料及 `unlisted:<handle>`，普通找人目录里没有这条记录。活动房间可在适用流程读取该候选条目。确认列出后进入目录。 | [预建导入](../../../relink-relay/pool/ingest_prebuilt.py) · [Relay 管理路由](../../../relink-relay/live/admin-http-routes.js) · [活动房间](../../../relink-relay/live/network/event-room.js) |
| 管理端直接发布 | 管理路由收到不带 `listed=0` 的请求时执行目录写入。脚本的调用方式决定是否发布。 | [简历发布脚本](../../../relink-relay/pool/publish_cv500.py) · [讲者构建脚本](../../../relink-relay/pool/build_speaker.py) |

受邀人资料和联系方式还可依照当前流程单独预填。建好个人 bot、进入找人目录、取得活动范围内的可见性，以及进入人物索引的活跃候选集，各有自己的条件。[受邀人上下文](../../INVITEE-CONTEXT.md) · [活动可见范围](../../../relink-relay/live/network/scope.js) · [人物索引](../../../relink-relay/live/network/people-index.js)

## 数据如何分工

| 位置 | 数据与用途 | 增长方式 |
| --- | --- | --- |
| `PersonAgent` | 每个 handle 的个人材料、检索片段及其向量、语气与访问规则。问答在这个对象的资料里找片段，按提问者权限取用。 | 随单人材料量增长。 |
| Relay KV `RL` | 按用途保存个人元数据、渲染产物、归属索引和未列出的目录候选条目。 | 按键增长，单值仍受 KV 限制。 |
| `_registry` 与 KV 目录快照 | 每个已列出的 handle 的简介和全局资料向量，部分条目还有生活向量。完整快照按环境可采用版本化分块，精简版 `dir` 单独发布。 | 随目录人数及条目大小增长，完整读取还涉及组装和向量解包。 |
| 人物索引的 Vectorize 和 D1 | 向量对应所抽取的材料条目。Vectorize 召回相关条目，D1 存文本、引用与状态等信息。 | 随可索引材料和条目数增长，确认加入可入队抽取。 |

个人片段向量用于**问某个人的材料**，目录向量用于**按人的概况召回**，人物索引的向量用于**按条目召回**。当前 `FIND_STACK` 在两份正式配置中均为 `on`，找人融合目录向量、目录词项及已绑定的人物索引，再重排。原稿的 `FIND_INDEX=sims` 是较早的实验口径。增加单人材料或索引条目，主要增长的是相应存储。若改动也触发公开简介或向量刷新，已在目录里的条目也会更新。[架构总览](../../ARCHITECTURE.md) · [个人检索](../../../relink-relay/live/context/retrieval.js) · [目录存储](../../../relink-relay/live/dir-store.js) · [找人实现](../../../relink-relay/live/network/discovery.js)
