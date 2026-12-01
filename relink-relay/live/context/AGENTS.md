# Context Container 个人资料

适用于 `relink-relay/live/context/`。每个 handle 对应一个 [PersonAgent](person-agent.js) 持久对象。资料采集来自 Join，原文、检索片段、图表和个人收件箱由该对象管理。

- 新增个人资料访问规则时，按已验证的本人身份、公开范围或明确授权决定能读哪些材料。活动资格由完整产品单独提供；缺失或读取失败不能扩大可见范围。覆盖本人、访客、单项授权及撤销后的下一次检索。
- 原文保存和旧片段重组在 [sources.js](sources.js)，管理接口鉴权在 [source-routes.js](source-routes.js)。保持旧记录可读。本人提交的完整文本优先，只有重组出来的副本才标记为拼接。
- [person-agent.js](person-agent.js) 只保留持久对象、存储结构和 RPC 方法，逻辑放在同目录模块里：[person-voice.js](person-voice.js)（摘要、语气、人设、身份、人物卡素材，读取一律经 `pubRows`）、[person-lookup.js](person-lookup.js)（回答中的现查）、[share.js](share.js)（逐条授权与联系方式）、[person-cards.js](person-cards.js)（人物卡）、[presets.js](presets.js)（预设人物）、[person-prompts.js](person-prompts.js) 和 [person-items.js](person-items.js)（提示词与人物索引条目）、[lookup.js](lookup.js)（现查用到的页面与成员资料）、[self-material.js](self-material.js)（本人在 neu.rip 设置页加链接、上传文件、删除或恢复资料；经 Join 的 `own=1` 直接交给 bot）、[ask-person.js](ask-person.js)（问一个人由谁回答、带给对方 bot 的对话与相关人物；本人自有服务那一段由入口传入）。新增逻辑放进对应模块，类里只加调用；需要入口能力（模型调用等）的，用工厂函数显式传入，参照 `createPersonCards`。
- 测试直接导入真实模块：`tests/deployment/support/person-agent-harness.mjs` 在 Node 里用内存 SQLite 运行 PersonAgent，`support/live-modules.mjs` 导入依赖 `cloudflare:workers` 的模块。不要再读源码截取函数。
- [retrieval.js](retrieval.js) 应用访问规则后再向模型提供材料。回答中的再次查找也须带同一提问者的权限，含需本人确认的条目时分别测试本人和访客。流式分段、引用和保存文档改 [answer.js](answer.js)。
- 运行 `node --test tests/deployment/sources-full.test.mjs tests/deployment/context-answer.test.mjs` 验证原文与输出。涉及权限、RPC 方法或 SQLite 结构时，运行 `node --test --test-name-pattern='PersonAgent|personal retrieval|admin source routes' tests/identity/runtime.test.mjs`。新旧数据要共存时使用[跨版本测试](../../../tests/AGENTS.md)。
