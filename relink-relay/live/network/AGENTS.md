# a Network 活动、匹配与连接

适用于 `relink-relay/live/network/`。用户能看到哪些成员由 [scope.js](scope.js) 决定。[discovery.js](discovery.js) 按范围找人，[ranking.js](ranking.js) 排序。主动推荐的匹配流程在上层 [match.js](../match.js)。

- 新增找人、排序、组局、活动成员和跨人目录逻辑收在本域，包括相应的提示词、工具定义和后台任务。使用个人资料时调用 Context 的授权读取接口，通用日历或排版函数放到其所属共享模块，避免渠道或个人资料反向导入本域。
- 活动成员、共享节点和个人开放规则决定候选及可用材料。新增排序或筛选条件时复用同一份可见范围，在只参加一个活动、跨活动和已撤销授权的示例上检查返回名单。
- [connection.js](connection.js) 处理同一对联系人的连接状态。把双方的同意、拒绝、撤销和提醒写回原来的配对对象。渠道回执不能代替对方的决定。活动房间的调度由 [event-room.js](event-room.js) 持有，路由只接收请求并交给调度方。
- 查找和排序从 `node --test tests/deployment/network-discovery.test.mjs` 开始。改推荐或房间时分别跑 `node --test tests/deployment/match.test.mjs` 或 `node --test tests/deployment/event-room*.test.mjs`。
- 修改一场分享的投票、评论和卡片投递记录时，从 [talk-room.js](talk-room.js) 开始。网页和聊天共用原来的 `talk|<id>` 对象；改票后核对各渠道票数，并重放一次确认总数。
- 议程查询和聊天卡片共用 [agenda-format.js](agenda-format.js) 的场次分类、上海时间和双语字段取值。
