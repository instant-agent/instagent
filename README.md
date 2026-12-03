# Intercontext Standalone

Intercontext Standalone 让你在自己的电脑上运行一个能读懂个人材料的 AI 助手。你可以把项目笔记、文章和文档交给它，在网页上提问，也可以授权他人查询指定材料。每次回答前，助手会先按提问者的权限筛选材料，再检索相关内容交给模型。

## 快速开始

以下步骤适用于 macOS。首次安装需要 Node.js 22.15 或更高版本（推荐 24）、Python 3 和 Chrome。

1. 在仓库根目录按照[本机安装指南](scripts/standalone/README.md#在新电脑上准备)安装依赖、下载并校验检索模型，并配置文本模型服务所需的 API 密钥。
2. 启动服务，保持终端窗口打开。

   ```sh
   npm run personal:start
   ```

3. 用 Chrome 打开[本机网页](http://localhost:8884/)，点击 **Create your agent**。输入名字，粘贴一段材料，等待读取完成，再选择用户名并点击 **使用当前网页账号确认**。

第一次体验可以用一段示例笔记，比如「读书会每周六上午十点在一楼举行」。建好助手后，问它「读书会什么时候开始？」。重启服务后，用同一个 Chrome 用户目录打开网页，可以继续使用原账号和材料。

## 材料与数据

- **支持的来源**包括粘贴的文本、网页链接、有文字层的 PDF，以及 Word、PowerPoint 和 Excel 文件。图片识别需要另配视觉模型。
- **本机存储**保存材料、检索向量、聊天记录和授权状态。本地检索模型查找相关段落，再发送给你配置的文本模型生成回答。你可以使用 DeepSeek 或提供 OpenAI 兼容接口的服务。
- **备份与恢复**需要保管整个 `.artifacts/standalone/` 目录，其中包含本机存储和私有密钥。网页登录依赖当前浏览器的 Cookie。

你也可以按已知地址向另一个 Agent 提问，对方每次读取材料时都会检查授权。托管 Network 接口尚未提供，默认关闭，不影响单机使用。

## 接入其他工具

在已登录网页的 **BYO Agents** 中可以取得个人 MCP 地址，让支持模型上下文协议（MCP）的本机客户端调用助手。这个地址包含个人凭据，请像 API 密钥一样保管。

如需从飞书、钉钉、微信客服、iMessage 或 WhatsApp 收发消息，或连接日历和邮箱，请使用自己的服务商账号。接收入站消息还需要服务商可以访问的 HTTPS 回调地址。各渠道所需的配置见[供应商接入指南](scripts/standalone/README.md#选配供应商)。

## 开发导航

| 我想了解 | 从这里开始 |
| --- | --- |
| 本机如何启动网页和后端服务 | [个人版启动入口](scripts/standalone/start.mjs) |
| 文件和网页如何变成可检索的材料 | [材料读取模块](andbot-join/material-reader.js) |
| 谁能查询某份材料，助手怎样生成回答 | [个人上下文模块](relink-relay/live/context/) |
| 渠道身份和网页账号怎样关联 | [跨入口绑定说明](docs/BOT-BINDING.md) |
| 如何验证注册、材料权限和渠道回信 | [本地验收命令](scripts/standalone/README.md#复跑本地验收) |
| 各服务如何协作 | [架构总览](docs/ARCHITECTURE.md) |

## 开源准备状态

个人版采用 [MIT 许可证](LICENSE)。发行工件从干净的 `main` 按固定提交导出完整 Git 跟踪树，保留适用的第三方声明。详见[源码导出](scripts/standalone/README.md#publishing-and-source-export)和[分发范围](scripts/standalone/README.md#代码来源与分发范围)。
