# Intercontext Standalone

`main` 是组织仓的默认分支，也是个人版日常开发和上游同步的基线。克隆本仓后，在 `main` 上运行 `npm run personal:start` 即可启动个人版。首次安装、登录和供应商配置见[个人版使用说明](scripts/standalone/README.md)。

`q/standalone-public-candidate` 保存待审查的开源候选快照。日常使用请从 `main` 开始。

and.bot / Relink：每个人一个读过自己公开材料的 bot，通过一个中继连到 iMessage、WhatsApp、飞书、企业微信、微信客服、网页、邮件和 MCP。

从[架构总览](docs/ARCHITECTURE.md)按职责找代码：Instant 负责渠道和会话，a Network 负责匹配和连接，Context Container 负责个人材料与访问权限，Infra 提供模型、日历等共用服务。

跨入口绑定的使用流程、历史凭证迁移、测试命令和发布边界见 [docs/BOT-BINDING.md](docs/BOT-BINDING.md)。

Relay 生产与预发的发布入口都是 `relink-relay/live/index.js`。`relink-relay/src/` 是另有配置的 TypeScript 实现。开发约定见 [AGENTS.md](AGENTS.md)，本地安装与测试见[测试入口](docs/ARCHITECTURE.md#按改动选择测试)。

在 staging 上用模拟账号跑多账号往返测试（找人、敲门、接受等，可铺到几十上百组），见 [tests/staging-eval](tests/staging-eval/README.md)：写剧本，在 Actions 的 **Staging eval** 里运行，密钥只在 `staging-eval` 环境里。

GitHub `main` 分支流水线的发布目录、Cloudflare 配置和验证要求见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。是否已启用并完成部署，以工作流配置和实际运行记录为准。

| 目录 | 内容 |
|---|---|
| `bio/` | i.and.bot 个人页；`bio/worker/` 是 bio-proxy（api.and.bot，LLM 网关） |
| `relink-relay/` | 消息中继、活动网络与个人上下文。`live/` 维护发布入口及模块，`pool/` 提供离线建 bot 的脚本和数据 |
| `andbot-join/` | lab.and.bot/join：opt-in 页、网页读取和建 bot 服务 |
| `card-render/` | 人物卡渲染服务 |
| `instagent-connect/` | 日历连接、订阅授权、日程合并与通知 |
| `relink/` | Relink 协议、参考服务、agent 代码、测试与实验资料（原 github.com/101Peng/relink，10-30 起以本仓库目录为准）；设计与历史报告用于追溯，不直接代表当前线上行为 |
| `relink-onepager/` | 站点与网关代码：`site/`、`aie-site/`、`chat-site/`、`deck/`、`tool-forms/`、`lab-vercel/`、`relink-gate/` 及根目录 `worker.js`；不是外部开发目录 |
| `aie-shanghai/` | AIE 上海：企业微信客服桥 `wecom-kf-bridge/`、接入说明、合同、头像、a network logo |
| `imsg-bridge/` | 早期 iMessage 桥 |
| `mcp-server/` | i.and.bot 的 MCP 服务 |
| `router/` | OpenRouter 代理 |
| `research/` `research_notes/` `reports/` | 调研和设计稿 |
