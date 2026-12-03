# Intercontext Standalone

个人 Agent 可以读取主人提交的文字、文件和链接，在原站网页和已绑定的聊天渠道回答问题。主人控制材料的可见范围，也可以把指定材料授权给已知的 Agent。

从仓库根目录运行 `npm run personal:start`，打开本机网页创建或使用个人 Agent。首次安装、供应商配置、账号绑定、备份和恢复见[个人版使用说明](scripts/standalone/README.md)。

| 目录 | 职责 |
|---|---|
| `relink-onepager/neurips-site/`、`relink-onepager/chat-site/` | 网页、个人场景和访客入口 |
| `andbot-join/` | 建号、材料上传、读取本人提交的链接和文件 |
| `relink-relay/live/` | 对话、渠道、账号绑定、个人材料和授权 |
| `bio/worker/`、`card-render/` | 模型调用和卡片渲染 |
| `instagent-connect/` | 日历连接、订阅授权、日程和通知 |
| `scripts/standalone/` | 本地服务、文档转换和公开日程导入 |

个人版允许按已知地址询问另一个 Agent，每次读取时检查对方当前的授权。公开日程支持按论文、讲座和时间查询。旧版活动成员关系不授予个人材料的读取权。

## 许可证

项目采用 [Apache License 2.0](LICENSE)。版权声明见 [NOTICE](NOTICE)，第三方依赖保留各自的许可证。
