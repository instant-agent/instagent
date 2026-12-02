# 在本机打开个人 Agent

从仓库根目录运行 `npm run personal:start`。在 Chrome 打开 [本机 neu.rip](http://localhost:8884/)，点 **Create your agent**。输入名字，粘贴文字或上传文件，等待读取完成。点下一步、选择用户名并确认，再选 **使用当前网页账号确认**。建好后回到首页，打开个人设置可查看上传的材料。网页身份保存在当前浏览器的 Cookie 中。

在这台 Mac 上，双击同目录的 **Open Agent.command** 可打开专用 Chrome 用户目录。这个目录保存自己的本机登录。首次从其他电脑克隆时需要重新注册，或通过已绑定的渠道走原站绑定流程。草稿、向量、授权和聊天数据保存在 `.artifacts/standalone/storage`。重启服务会继续使用它。备份或移动账号时，将整个 `.artifacts/standalone` 连同其私有密钥一起保管。

## 在新电脑上准备

需要 Node.js 22.15 以上（仓库推荐 24）、Chrome 和提供 `llama-server` 的 llama.cpp。本机的材料向量由 Qwen3-Embedding-0.6B 生成。下面是 macOS 的安装和模型校验步骤。

```sh
brew install llama.cpp
npm ci
npm ci --prefix bio/worker
npm ci --prefix andbot-join
npm ci --prefix card-render
python3 -m venv .artifacts/standalone/converter-env
.artifacts/standalone/converter-env/bin/pip install -r scripts/standalone/converter-requirements.txt
mkdir -p .artifacts/models
curl -fL --retry 2 -o .artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf \
  https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf
echo '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439  .artifacts/models/Qwen3-Embedding-0.6B-Q8_0.gguf' | shasum -a 256 -c -
```

在仓库根的私有文件 `.env` 设置 `DEEPSEEK_API_KEY`，文件权限设为 `0600`。服务通过 Bio 的原模型入口请求官方 `deepseek-flash`。语料生成、网页、Join、Relay、Bio、Connect 和卡片都由原模块处理。所有存储和 Worker 绑定都在本机。原 lab 站点地址是 [lab.localhost](http://lab.localhost:8884/)。

## 选配供应商

PDF 的文字层、Word（DOCX）、PowerPoint（PPTX）和 Excel（XLSX）在本机提取。扫描 PDF 没有文字层时会显示读取失败。可以把页面另存为图片，配置下表中的视觉模型再上传。网页读取队列随本机服务启动。需要网站登录的链接可在 `.env.join` 配置原读取账号，或直接粘贴正文。配置 `READER_LOCAL_SITES` 的网站需要同时运行原项目的本机浏览器读取器。

每个 Worker 读取仓库根目录属于自己的私有环境文件，格式为每行 `名称=值`。修改后重新启动。生成的身份、签名和日历加密密钥由启动器单独保存。以下文件都受 Git 忽略规则保护。

| 功能 | 文件 | 需要的配置 |
| --- | --- | --- |
| 图片、扫描件视觉模型 | `.env.bio` | `OPENROUTER_API_KEY` 和支持图片的 `OPENROUTER_VISION_MODEL`。普通文字继续走 DeepSeek。 |
| 自己管理的模型代理 | `.env.bio` | `MODEL_PROXY_ORIGIN` 和 `PROXY_SECRET`。启用前核对代理归属，使用 HTTPS；代理会收到对应的模型凭据。 |
| 使用自己的 Cloudflare 文档转换服务 | `.env.join` | 显式设置 `DOCUMENT_PROVIDER=cloudflare`、`DOCUMENT_ACCOUNT_ID` 和 `DOCUMENT_API_TOKEN`，此时待转换文件发送到自己的 Workers AI 账号。使用原服务返回的 Markdown。[接口文档](https://developers.cloudflare.com/api/resources/ai/subresources/to_markdown/methods/transform/) |
| Google 日历、Gmail、Outlook | `.env.connect` | 自己 Composio 项目的 `COMPOSIO_API_KEY`，以及所用服务的 `COMPOSIO_GOOGLE_AUTH_CONFIG`、`COMPOSIO_GMAIL_AUTH_CONFIG` 或 `COMPOSIO_OUTLOOK_AUTH_CONFIG`。回调须能返回自己的 Connect 实例。邮件收件域另设 `MAIL_DOMAIN`。 |
| iMessage、WhatsApp | `.env.relay` | 自己的 LoopMessage 账号、`LOOP_API_KEY`、`LOOP_SENDER` 及入站 `WEBHOOK_SECRET`。号码须支持所选渠道。 |
| 飞书 | `.env.relay` | `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`FEISHU_VERIFY_TOKEN`，启用加密时另设 `FEISHU_ENCRYPT_KEY`。 |
| 钉钉 | `.env.relay` | `DINGTALK_APP_KEY` 和 `DINGTALK_APP_SECRET`。 |
| 微信客服 | `.env.relay` | `WXKF_CORPID`、`WXKF_SECRET`、`WXKF_TOKEN`、`WXKF_AESKEY`，以及所用客服账号。 |
| 入站电子邮件 | 邮件服务商 | 配置属于自己的邮件域名与 Cloudflare Email Routing，将入站邮件交给 Relay 的 `email` 入口。 |
| 站点内的渠道入口 | `.env.site` | 自己的 `PERSONAL_FEISHU_URL`、`PERSONAL_DINGTALK_URL`、`PERSONAL_WECHAT_URL`。 |

第三方消息回调需要供应商可到达的 HTTPS 地址。本机入口仅监听回环地址，适合本地验收。授权给外部应用的 MCP 地址可从已登录网页的 **BYO Agents** 获取。地址含个人凭据，交给在本机运行的客户端使用。

模型拟好邮件或外部服务的写入操作后，会显示操作详情。账号本人核对后，在已登录网页聊天中发送对应确认指令。确认只可使用一次，10 分钟后过期。日历和邮件的只读查询直接执行。

## 公共议程与论文

本机公共资料库初始为空。第一次启动后，若已有自己的公开会议 SQLite 资料库，停下服务，运行 `node scripts/standalone/program.mjs import /绝对路径/public-program.sqlite`，再启动。导入器使用原公开表结构和作者署名，禁止覆盖已有目录。个人账号、聊天和资料授权独立存储。

## 复跑本地验收

- 启动本地服务后，运行下列个人版检查。
- `node --test --test-name-pattern='standalone channel' tests/identity/runtime.test.mjs` 使用虚构入站消息和发送替身，核对六类渠道的回信与会话存储。
- `node --test instagent-connect/test/standalone-calendar.test.mjs` 在本机测试 ICS 日程导入、忙闲分享和撤销。`node scripts/standalone/verify-card.mjs` 使用本机正在运行的服务和 Chrome 渲染虚构卡片，首次会下载渲染所用的 Chromium。
- `node tests/frontend/standalone-onboarding.mjs` 使用新 Chrome 会话创建虚构账号，验证原站操作。需要可加载的 Playwright Core，可通过 `PLAYWRIGHT_MODULE` 指定安装位置。准备好测试用本人和读者两个账号后，运行 `node tests/frontend/standalone-material-access.mjs` 验证指定读者、文件字节和 A2A 撤销。
- `npm run test:security` 校验资料授权、外部地址读取和接入操作的安全边界。
- `npm run check:build` 使用本机启动器的配置试构建七个 Worker。构建无需模型文件或部署凭据。

GitHub Actions 的 **Standalone CI** 用 Node 24 分别运行安全、身份、网页和构建检查。测试使用本地 Worker 和替身。测试矩阵完成后，**validate** 汇总结果。

## 分发范围

这个候选版本保留个人 Agent 的本地入口。公共会议资料由部署者按需导入。浏览器读取器如需使用 Tabbit，请在启动读取器前配置 `TABBITDANCE_PROJECT_ROOT`。

`npm run check:distribution -- <提交>` 核对该提交与分发文件清单。公开分发使用单一根提交。确定项目许可证并完成最终扫描后，从该根提交生成发布包。
