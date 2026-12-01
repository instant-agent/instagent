# Cloudflare 自动发布与 R2 构建资料

本仓库是发布输入的正式来源。工作流位于 `.github/workflows/cloudflare.yml`，服务白名单位于 `scripts/cloudflare/targets.json`。

PR 运行本地验证。`main` 通过验证后进入发布作业，发布结果以该提交的 GitHub Actions 记录为准。

## 1. 发布范围与入口

发布账号固定为 `9703892dd87aa43afd6c5ee96cf21c44`。2026-10-31 已只读核验以下 8 个 Worker、相关服务绑定以及现有业务 Secrets 名称；未读取 Secrets 值。流水线会再次检查目标和服务依赖存在，不负责在新账号中初始化整个系统。

### 核心 Worker

| Worker | 唯一生产配置 | 主要依赖 |
|---|---|---|
| bio-proxy | `bio/worker/wrangler.toml` | D1、Vectorize、Workers AI、模型和缓存业务 Secrets |
| card-render | `card-render/wrangler.toml` | Browser Rendering、共享 KV |
| andbot-join | `andbot-join/wrangler.toml` | R2、Draft DO、AI、Browser、Bio 和 Relay |
| relink-relay | **`relink-relay/live/wrangler.toml`** | Person/Contact DO、KV、Bio、Join、Render、渠道 Secrets |

### 站点与网关 Worker

| Worker | 唯一生产配置 | 说明 |
|---|---|---|
| relink-onepager | `relink-onepager/wrangler.toml` | 资产来源为 `site/`，公开入口仍由 Gate 控制 |
| andbot-lab | `relink-onepager/chat-site/wrangler.toml` | `lab.and.bot`，聊天与入驻父站 |
| andbot-aie | `relink-onepager/aie-site/wrangler.toml` | `aie.and.bot`，资产来源为该目录下 `site/` |
| relink-gate | `relink-onepager/relink-gate/wrangler.toml` | 依赖的其他站点服务必须已存在；不创建这些外部服务 |

Relay 的 `src/` 是当前 TypeScript 实现，`live/` 是生产 bundle 快照。它们是不同入口，不能只因均已更新就假定功能完全等价。当前流水线明确发布 `live/`，修改 `src/` 不会自动重建或替换 `live/index.js`。需要切换到 TS 构建时，应先验证行为一致并显式修改发布清单。

**不通过递归扫描配置发布。** 历史快照、协议参考服务 `relink/`、`router/`、早期 `imsg-bridge/`、研究演示、Vercel 镜像和 Docker 微信桥不在这 8 个生产目标中。用户已明确个人页 `i.and.bot` 的 Pages 保持现状；本工作流不发布任何 Pages 项目。

AIE 发布使用已提交的 `aie-site/site/`。`deck/`、`tool-forms/` 是独立素材，流水线不会擅自覆盖已维护的站点资产；需要采用素材变更时，应先把变更同步进正式 `site/` 后提交。

## 2. 首次配置

### GitHub

在仓库 **Settings → Secrets and variables → Actions** 配置：

| 名称 | 位置 | 用途 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Repository Secret | 发布目标 Worker，访问部署元数据并读写构建用 R2 |
| `CLOUDFLARE_ACCOUNT_ID` | Variable，可选 | 默认使用清单中的已核验账号；设置后必须与其一致，防止误发到其他账号 |

工作流兼容 Account ID 放在同名 Secret 中，但它不是敏感密钥，无需为此创建 Secret。`GITHUB_TOKEN` 由 Actions 自动提供，用于只读检查当前 `main` HEAD，不需要个人 GitHub PAT。

本机 Wrangler/CF CLI 的 OAuth 登录态不能代替长期 GitHub Actions 部署凭据，也不会被复制进 GitHub。业务模型、LoopMessage、飞书和微信密钥继续保存在既有 Worker Secrets 中，流水线不逐项导出或重灌。

### R2 与现有资源

已创建私有 Bucket：`intercontext-build-artifacts`；核验时 `r2.dev` 公开访问为关闭状态。流水线只用 API/CLI 访问，不创建公开下载域名。不要复用 Join 的用户上传 Bucket。

现有 Relay 和 Join 的 Durable Objects 迁移标签均为 `v1`。Relay 的生产配置补齐同一迁移记录，后续发布继续携带该历史；不会重命名或重建 DO。其他存储的初始化、数据回填和 Vectorize 导入不属于代码发布步骤。

上述生产配置保留 `keep_vars = true`，避免删除控制台已有普通变量；部署不会主动移除既有 Secrets。后续希望删除普通变量时，需要明确处理，不能假定从本地配置删除后线上会同步删除。

## 3. 工作流如何运行

### PR 校验

PR 和 `main` 的 CI 使用锁定依赖。发布控制与 Bio 类型、身份与兼容性、网页与 Join 分成三组并行测试，同时按目标清单试构建。所有测试组和构建都成功，原必需检查 `validate` 才通过。Join 上传测试通过 HTTP 请求直接调用本地 workerd 的真实 Draft、SQLite 和 R2。需要交互排障时仍可启动 Wrangler 本地服务。

PR 的身份与兼容性组还会检出该 PR 的基线提交，在同一份本地存储上依次运行旧版、新版、旧版，检查发布和回滚时读取已有数据的行为。PR 校验使用隔离的本地存储。

### main 发布

`push` 到 `main` 或在 `main` 手动运行工作流时，校验成功后进入发布作业。直接推送也属于 `push`；若要求只能经 PR 合并进入生产，需由仓库规则约束 `main` 的写入方式。

```mermaid
flowchart TD
  A[main 更新] --> B[无凭据测试、构建与类型检查]
  B --> C[确认提交仍为 main HEAD，现有服务及 R2 可访问]
  C --> D[生成资料，按完整 SHA 上传私有 R2]
  D --> E[下载到全新路径，校验 manifest、commit 和 SHA-256]
  E --> F[把验证后的 TS 放入 Bio 构建路径]
  F --> G[本次目标全部 dry-run 成功]
  G --> S[完整发布先更新 Join 和 Relay 预发]
  S --> T[验证预发身份隔离、上传重放及读回]
  T --> H[按清单逐个部署生产目标]
  H --> I[验证活跃版本标签和完整提交说明]
  I --> J[公开服务非付费 GET 检查，记录结果]
```

生产作业使用固定 concurrency group，`cancel-in-progress: false`，避免中途取消已进行部分发布的流程；开始写入及开始发布前检查 `main` HEAD，拒绝已过时的提交。

全部目标先通过构建屏障，再部署第一个 Worker。发布是多个服务的顺序更新，**不是跨服务事务**；中途失败时停止后续发布，并记录已更新服务及它们发布前的版本。每个目标发布后都要核对部署元数据。公开 API 和站点还会接受只读健康检查。

完整发布在更新生产前先确认预发版本、AIE 网关指向的 Join 以及预发文件桶。随后通过正常入口创建一次性私有草稿，验证本人上传和读回、重复上传只产生一份材料、访客无法读取，最后删除草稿。临时凭据由草稿接口签发。任何检查失败都停止后续生产更新。只有 NeurIPS 站点变更时沿用单站点发布，发布作业不预建 Join 桌面镜像；只有 Markdown 变更时记录跳过，发布作业不安装构建依赖。两者均不减少 `validate` 的覆盖范围。

发布作业保留 14 天的 `release-status-<run-id>-<attempt>` 附件，记录提交、选中服务的状态及发布前后的版本。发布报告尚未生成时，从失败的步骤日志排查。队列会核验指定 PR 提交的 CI、预发是否被测试占用，以及当前主干的发布结果。主干自身的检查已失败时，由发布负责人审查修复 PR 并按恢复流程处理。[发布队列与恢复步骤](RELEASE-QUEUE.md)

## 4. file-texts.ts 的 R2 方案

本轮采用 **构建时下载**，不改变 Bio 的运行时问答与检索方式。

资料源为 `bio/sources/*.md`，排除 `_` 开头的档案文件，按文件名稳定排序。`bio/worker/scripts/file-texts.mjs` 生成原有格式的 TS，并生成包含完整提交 SHA、内容 SHA-256、字节数和资料统计的 manifest；不打印正文。

```text
intercontext-build-artifacts/
  bio/file-texts/<完整 Git SHA>/file-texts.ts
  bio/file-texts/<完整 Git SHA>/manifest.json
```

每次发布先生成并上传该提交的对象，再下载到新的临时路径。只有提交、摘要、长度、格式和统计校验通过，才复制为 `bio/worker/src/file-texts.ts` 并参与构建。下载失败不会回退使用残留本地文件；R2 上的 TS 不会被远程执行。

首次连通验证已对基线 `7ffab38b23f2a0385dc577a76c60bf8ce3b30c52` 完成上传和回读：25 份源资料、153872 bytes，SHA-256 为 `8d188d13dfaf139b220bd7c3234c6f88a3c85ec5cf2a2d2a96d30590c24cffd2`。这是构建资料验证，不是生产发布记录。

资料已打包进 Worker，因此回滚到旧 Worker 版本会同时恢复该版本中打包的资料；外部数据库、KV 和其他资源数据不会随代码回滚。流水线不会通过一个可变 `latest` 对象让旧版本意外读取新资料。

## 5. 本地验证与维护

安装现有锁定依赖（Node 24、Wrangler 4.100.0；不使用机器上可能不同的全局 Wrangler）：

```bash
npm ci --prefix bio/worker --ignore-scripts
npm ci --prefix andbot-join --ignore-scripts
npm ci --prefix card-render --ignore-scripts
npm test
npm --prefix andbot-join run test:workerd
npm run cloudflare:check
npm run typecheck:bio
```

`cloudflare:check` 生成被 Git 忽略的资料模块和 `.release/` 本地构建记录。现有 Bio 类型配置补齐 Workers 的 ESNext 库并跳过第三方声明文件冲突，另修正两处类型声明；没有改变问答运行逻辑。`cloudflare:publish` 只允许可信的 GitHub `main` push/manual 环境，不能把本地假造环境变量当作授权方式。

其他入口：

```bash
npm run cloudflare:targets
node bio/worker/scripts/file-texts.mjs generate --output <TS文件> --manifest <manifest文件> --commit <完整提交SHA>
node bio/worker/scripts/file-texts.mjs verify --input <下载的TS文件> --manifest <下载的manifest> --commit <完整提交SHA>
```

### 安全与日志

- PR 不传生产凭据；生产凭据仅注入发布步骤，构建子进程移除 Cloudflare 凭据，Wrangler 子进程始终移除 GitHub Token。
- Actions 使用完整 commit SHA，默认 GitHub 权限为 `contents: read`；不使用 `pull_request_target` 检出执行外部 PR 代码。
- `.env`、`.dev.vars`、生成模块和 `.release/` 不进入 Git；示例配置只能使用占位符。
- Wrangler 原始输出只写受限制的本地文件，不直接输出到 Actions 日志，也不上传为构建附件；安全诊断仅含阶段、退出码、受控错误码和文件位置。发布摘要只含提交、对象路径、摘要和版本 ID，成功及失败均保留。
- 本轮不扩展部署 Token 的最小权限设计或有效期、轮换机制。密钥真实值不写入源码、文档、截图或聊天。

### 回滚与异常

发布记录保存在 `.release/publish-<SHA前缀>-*/release.json`，包含每个 Worker 的发布前后版本。GitHub 作业摘要持续记录本次提交、R2 对象、各服务状态，以及发布前后的部署 ID 和 Worker Version ID；失败时也保留已记录的回滚依据。若失败，先查看作业摘要和记录，确认哪些服务已变更，不要把整个工作流简单视为“全失败、无线上变化”。

需要回滚时，由维护者按记录选择明确的旧版本，使用项目锁定的 Wrangler，并指定正确账号和服务；例如下面命令只作操作格式说明，版本与服务必须来自实际记录：

```bash
CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44 \
  ./bio/worker/node_modules/.bin/wrangler rollback <旧版本ID> --name <Worker名>
```

回滚限制以 Cloudflare 当前规则为准。数据库迁移、业务数据更新或 Secrets 变化可能使旧版本不能直接回滚，不能自动逆向修改生产数据。

### .eval/relay/ 的处理

当前仓库没有根 `.eval/relay/` 或 `relink-onepager/.eval/relay/`，自动发布也不需要补回。生产配置、源码和锁文件均使用仓库路径；`relink-relay/deploy.sh` 及飞书 Secrets 辅助脚本已取消对原作者绝对路径的依赖。

历史 `live-*` 上传脚本、旧补丁和报告中的路径仅保留追溯用途，不属于流水线入口。不能为“清理路径”而删除生产 `live/index.js`，也不能将 `.eval` 的本地缓存重新提交为发布来源。新增忽略规则与历史资源排除清单共同防止误发布。

## 参考

- [Cloudflare GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [Wrangler 部署与 keep-vars](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
- [Durable Objects 迁移历史](https://developers.cloudflare.com/durable-objects/reference/durable-object-class-migrations-legacy/)
- [GitHub Actions 安全](https://docs.github.com/en/actions/reference/security/secure-use)
