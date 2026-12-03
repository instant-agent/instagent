# 个人版 Relay HTTP 路由

入口是 `relink-relay/live/index.js`。各模块在匹配请求方法和路径后，交给 `http-routing.js` 检查该路由声明的权限，再执行处理函数。请求日志记录匹配的路由和失败阶段。

| 模块（相对于 `relink-relay/live/`） | 负责的入口 |
|---|---|
| `identity-web.js`、`identity.js` | 网页会话、绑定与身份核验 |
| `instant/http-routes.js` | 聊天和渠道请求 |
| `agent-http-routes.js` | 个人资料、访客页面、个人 Agent 问答 |
| `context/source-routes.js` | 管理端查看和更新个人材料 |
| `context/policy-route.js` | 管理端读取、设置或撤销指定 Agent 的分享规则 |
| `mcp-http-routes.js`、`mcp-context.js` | 个人连接器与一次性材料上传 |
| `public-http-routes.js` | 个人卡片、头像和已授权下载 |
| `admin-http-routes.js` | 个人建号、显示名和管理操作 |

个人连接器按密钥关联的联系人核验当前账号，再向目标 PersonAgent 查询授权。匿名访客使用公开规则。文件分享链接打开时重新检查读者及材料状态。有关主要组件和测试命令，见[架构总览](ARCHITECTURE.md)。
