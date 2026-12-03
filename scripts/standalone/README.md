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

在仓库根目录创建私有文件 `.env`（权限 `0600`），选择一种文本模型配置：

- **DeepSeek**：设置 `DEEPSEEK_API_KEY` 即可使用内置配置。
- **OpenAI 或兼容服务**：按下面的示例填写服务商提供的 HTTPS API 基础地址、模型名和对应的密钥。启动器会在基础地址后追加 `/chat/completions`。例如 OpenAI 使用 `https://api.openai.com/v1`，OpenRouter 使用 `https://openrouter.ai/api/v1`。修改后重启服务。

```dotenv
MODEL_BASE_URL=https://api.openai.com/v1
MODEL_NAME=replace-with-your-model-id
MODEL_API_KEY=replace-with-your-provider-key
```

填写任一 `MODEL_*` 示例项即启用兼容模式，三项都需要填写。选择支持 Chat Completions 的模型；流式回复、工具调用和结构化输出需要模型支持相应功能。系统会把提问及相关材料发送到你填写的地址。本机网页入口为 [lab.localhost](http://lab.localhost:8884/)。

## 选配供应商

PDF 的文字层、Word（DOCX）、PowerPoint（PPTX）和 Excel（XLSX）在本机提取。扫描 PDF 没有文字层时会显示读取失败。可以把页面另存为图片，配置下表中的视觉模型再上传。网页读取队列随本机服务启动。对于无法直接读取的链接，请使用页面提供的个人授权入口（如适用），或粘贴你有权提供的正文。

每个 Worker 读取仓库根目录属于自己的私有环境文件，格式为每行 `名称=值`。修改后重新启动。生成的身份、签名和日历加密密钥由启动器单独保存。以下文件都受 Git 忽略规则保护。

| 功能 | 文件 | 需要的配置 |
| --- | --- | --- |
| 图片、扫描件视觉模型 | `.env.bio` | `OPENROUTER_API_KEY` 和支持图片的 `OPENROUTER_VISION_MODEL`。普通文字使用上面配置的文本模型。 |
| 使用自己的 Cloudflare 文档转换服务 | `.env.join` | 显式设置 `DOCUMENT_PROVIDER=cloudflare`、`DOCUMENT_ACCOUNT_ID` 和 `DOCUMENT_API_TOKEN`，此时待转换文件发送到自己的 Workers AI 账号。使用原服务返回的 Markdown。[接口文档](https://developers.cloudflare.com/api/resources/ai/subresources/to_markdown/methods/transform/) |
| Google 日历、Gmail、Outlook | `.env.connect` | 自己 Composio 项目的 `COMPOSIO_API_KEY`，以及所用服务的 `COMPOSIO_GOOGLE_AUTH_CONFIG`、`COMPOSIO_GMAIL_AUTH_CONFIG` 或 `COMPOSIO_OUTLOOK_AUTH_CONFIG`。回调须能返回自己的 Connect 实例。邮件收件域另设 `MAIL_DOMAIN`。 |
| iMessage、WhatsApp | `.env.relay` | 自己的 LoopMessage 账号、`LOOP_API_KEY`、`LOOP_SENDER` 及入站 `WEBHOOK_SECRET`。号码须支持所选渠道。 |
| 飞书 | `.env.relay` | `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`FEISHU_VERIFY_TOKEN`，启用加密时另设 `FEISHU_ENCRYPT_KEY`。 |
| 钉钉 | `.env.relay` | `DINGTALK_APP_KEY` 和 `DINGTALK_APP_SECRET`。 |
| 微信客服 | `.env.relay` | `WXKF_CORPID`、`WXKF_SECRET`、`WXKF_TOKEN`、`WXKF_AESKEY`，以及所用客服账号。 |
| 入站电子邮件 | 邮件服务商 | 配置属于自己的邮件域名与 Cloudflare Email Routing，将入站邮件交给 Relay 的 `email` 入口。 |
| 站点内的渠道入口 | `.env.site` | 自己的 `PERSONAL_FEISHU_URL`、`PERSONAL_DINGTALK_URL`、`PERSONAL_WECHAT_URL`。 |
| 站点与个人页的显示域名 | `.env.site` | 可设 `PERSONAL_SITE_DOMAIN` 和 `PERSONAL_HANDLE_DOMAIN`。默认分别为 `neu.rip` 和 `and.bot`；这两个值只改变显示，不改变本机地址或服务之间的请求。 |

第三方消息回调需要供应商可到达的 HTTPS 地址。本机入口仅监听回环地址，适合本地验收。授权给外部应用的 MCP 地址可从已登录网页的 **BYO Agents** 获取。地址含个人凭据，交给在本机运行的客户端使用。

## 公共议程与论文

个人版不提供公共会议资料库。个人账号、聊天和资料授权仍在本机独立存储。

## 复跑本地验收

- `npm test` 运行部署规则、身份及网页回归。它不部署服务。`npm run cloudflare:check` 试构建原 Worker 目标。
- `npm --prefix andbot-join run test:workerd` 运行草稿、读取、建号和恢复的真实 Worker 回归。
- `node --test --test-name-pattern='standalone channel' tests/identity/runtime.test.mjs` 使用虚构入站消息和发送替身，核对六类渠道的回信与会话存储。
- `node --test instagent-connect/test/standalone-calendar.test.mjs` 在本机测试 ICS 日程导入、忙闲分享和撤销。`node scripts/standalone/verify-card.mjs` 使用本机正在运行的服务和 Chrome 渲染虚构卡片，首次会下载渲染所用的 Chromium。
- `node tests/frontend/standalone-onboarding.mjs` 使用新 Chrome 会话创建虚构账号，验证原站操作。需要可加载的 Playwright Core，可通过 `PLAYWRIGHT_MODULE` 指定安装位置。准备好测试用本人和读者两个账号后，运行 `node tests/frontend/standalone-material-access.mjs` 验证指定读者、文件字节和 A2A 撤销。

## 代码来源与分发范围

独立版最初基于 `instant-agent/Intercontext@6191e18977e22f7aa892a76de0a85c19a49cae56` 的文件快照。组织仓的默认分支为 `main`，本地使用和日常开发从该分支开始。

个人授权和材料在 `relink-relay/live/context/`。个人 Agent 可以读取主人提交的资料，按授权回应已知地址的请求。

Optional Network questions: redeem an invitation on the hosted service while signed in as the owner. Configure only `INTERCONTEXT_NETWORK_ORIGIN` and `INTERCONTEXT_NETWORK_ACCESS_TOKEN` in the launcher's private environment. Never copy hosted cookies or owner connectors. After validation, sign in to the local web chat as the same handle and use `/network @handle your question`. This only shares the question. Keep both variables unset for personal-only use.

## Publishing and source export

Local checks do not publish. GitHub Actions deploys only when an operator manually runs the deployment workflow on `main`. In your own repository, commit a Wrangler config under `deploy/` for infrastructure you own. In the `standalone-deployment` environment, set `STANDALONE_WRANGLER_CONFIG` to that file and set `CLOUDFLARE_ACCOUNT_ID` and the `CLOUDFLARE_API_TOKEN` secret. Repeat for each Worker configuration you intend to deploy. Do not use a team configuration or credentials from another installation.

For a deployed site, set `PERSONAL_WEB_ORIGIN` to its exact HTTPS origin, for example `https://people.example.org`. If you route personal subdomains to the site, set `PERSONAL_HANDLE_DOMAIN` to the zone you control. Use the same handle domain on Relay and set Relay `SELF_ORIGIN` to the public HTTPS origin that serves its MCP and A2A paths. The local launcher does not enable remote host routing; use the `localhost` address it prints.

After reviewing the entire tracked tree on clean `main`, run `node scripts/standalone/export-public.mjs FULL_MAIN_SHA NEW_OUTPUT_DIRECTORY`. Use a new path outside the checkout whose parent already exists. The output includes `source.tar`, a `source/` repository with one root commit and no remote, and `manifest.json` with hashes. The tool does not publish. It refuses unsupported entries rather than omitting any tracked content. It does not certify that the source is safe to publish; review that separately.
