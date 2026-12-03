# 项目日志与问题定位

所有发布目标使用同一套结构化日志，Worker 输出到 Cloudflare Workers Logs。覆盖范围由 `scripts/cloudflare/targets.json` 的 12 个目标及其实际导入模块确定，包括站点、Relay、Join、Bio、Connect 和卡片渲染，以及 Join 的 Desk 容器。Desk 使用同一实现向标准输出写 JSON 行，并接收原阅读任务的关联头。覆盖测试会阻止这些模块重新引入直接打印的旧日志。命令行工具的终端输出与历史快照保留各自用途。

共享实现位于 `relink-relay/live/observability.js`，所有服务直接引用同一实现。日志格式版本为 `schema_version = 1`。配置中的 `LOG_ENV` 标明 production 或 staging，共享的 Bio 等服务按实际部署环境记录。

本地运行时日志输出在启动终端；项目不额外写本地日志文件。在线 Worker 在 Cloudflare 的 Workers Logs 中查询，Desk 则输出容器 JSON 日志。命令行实时查看 Worker 时，使用对应配置的 `wrangler tail --config <配置路径>`。

## 出问题时怎样查

1. 从 HTTP 响应头取 `X-Trace-Id`。Join 页面展示的错误编号和 `X-Request-Id` 也沿用该编号。渠道问题可以先按服务、时间和 `channel` 找到回执事件。
2. 在 Cloudflare 的账号级 Observability 中查询 `trace_id = "编号"`，跨 Worker 查看同一处理链。按时间排序，再用 `parent_span_id` 看每个步骤由谁调用。
3. 找到 `failed`、`rejected` 或 `model.retry`。查看阶段、状态码、尝试次数、耗时和实际模型。旧诊断事件提供 `component` 和 `location`，可以定位文件并搜索事件名。
4. 队列重试沿用原 trace，并生成新的 span。批量合并多条任务时，通过 `queue.batch_link` 的 `linked_trace_id` 继续查询合批后的链路。
5. 渠道接受记录与后续回调可通过 `receipt_id` 关联。该字段是供应商消息编号的摘要。

常用筛选如下，具体时间范围在控制台选择。

```text
trace_id = "一条处理链的 UUID"
service = "bio-proxy" AND level = "error"
event = "model.retry"
event = "channel.receipt" AND outcome = "unknown"
event = "reader.save_attempt" AND attempt > 1
event = "build.step_result" AND outcome = "failed"
```

Relay 返回 5xx 时，从 `relay.http.5xx` 获取 `trace_id`，再用同一编号查询整条链。个人 Agent 写入看 `agent.write.failed`，资料写入看 `source.write.failed`。`step` 表示失败的操作，`reason` 表示异常类别，有可靠的下游状态码时记录 `status`。

Loop 发送看 `loop.send.failed`。`provider_request` 表示请求未正常返回，`provider_response` 和 `status` 表示供应商返回了 HTTP 错误。成功响应缺少消息编号时记录 `loop.send.unconfirmed`，投递结果仍需通过渠道回执核实。

Workers Logs 会提取 JSON 字段供筛选，账号级查询可跨服务检索。[Cloudflare 结构化日志](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

## 字段与结果含义

| 字段 | 用途 |
| --- | --- |
| `timestamp`, `service`, `environment` | 时间、实际服务、环境 |
| `event`, `level`, `schema_version` | 事件、级别、格式版本 |
| `trace_id`, `span_id`, `parent_span_id` | 处理链、当前步骤、父步骤 |
| `duration_ms` | 当前步骤从开始到结束的毫秒数 |
| `job_id`, `attempt`, `queue_ms` | 任务、尝试次数、等待时间 |
| `channel`, `outcome`, `receipt_id` | 渠道、投递状态、回执摘要 |
| `model`, `provider`, `status` | 模型请求、供应商、状态码 |
| `metadata.model`, `metadata.via` | 网关使用量记录里的实际模型和路由 |
| `flag`, `variant`, `enabled` | 功能开关及实际命中结果 |
| `component`, `location`, `metadata` | 迁移后的诊断事件位置和安全元数据 |

`started` 表示进入步骤。`completed` 表示正常返回，业务层还需结合返回状态或回执。明确的 `ok: false`、错误结果和 HTTP 错误记录为 `rejected`，抛异常记录为 `failed`。流式模型调用在读完时结束，取消记录为 `cancelled`。

渠道的 `accepted` 表示渠道接口接受，`deferred` 表示暂存待发，`unknown` 表示无法确认结果。Loop 的 `delivered` 与 `rejected` 来自已有的渠道回调。网页的 `stream_closed` 表示服务端流结束。飞书、钉钉、微信客服、企业微信和邮件按其现有接口回执记录接受状态。

只有 started 的步骤可能仍在运行，也可能遇到进程终止或日志丢失。结合平台异常、持久任务状态和下一次恢复事件判断。

## 核心流程

- 网页或渠道 → `worker.fetch` → `rpc.enqueue` → `queue.enqueued` → alarm 的 `queue.process` → Agent。
- Agent → `agent.turn` → `agent.tool` → `person.answer` → `context.retrieve` → `model.call` → Bio 的 `rpc.chat` / `rpc.chatTools` / `rpc.chatStream`。
- Bio 记录供应商重试、降级和实际模型用量。流式调用继续保留原 trace，结束或取消只记录一次终态。
- 回复经过 `channel.send` 和 `channel.receipt`。延后发送、摘要合批、Loop 失败回调与重试记录保留关联信息。
- Join 的资料队列记录入队、租用、保存尝试和完成。建造记录保存 trace，后续 alarm 按相同 trace 记录每个 `build.step_attempt` 与 `build.step_result`。
- 匹配与活动队列保存 trace，批处理保留来源链接。Connect 与 Render 的内部 RPC 沿用调用者 trace。

## 新代码怎样接入

Worker 默认导出使用 `observeWorker(service, worker)`。它创建请求上下文并在响应头返回 trace。内部 HTTP 服务绑定经 `observeEnv` 转发关联头，外部供应商请求使用原有 fetch。

内部 RPC 使用可选的末尾 `remoteLogContext`，参数数量登记在 `rpc-log-contracts.js`。`observeEnv` 只为已登记的方法补齐该参数。接收端通过 `withService` 和 `logSpan` 恢复上下文。签名测试防止参数位置漂移。旧调用方省略参数时自动生成新的 trace，旧接收方会忽略额外参数。

业务步骤使用 `logSpan(event, fields, operation)`，中间决策使用 `logEvent(event, fields, level)`。上下文由 AsyncLocalStorage 隔离，跨异步存储边界将 `traceContext()` 写入任务的 `logContext`，消费时恢复。旧任务缺少字段时按旧业务状态继续执行并建立新关联。

已有诊断日志统一经过 `createLogger`。它保留事件位置、数值、状态码和经过限制的模型路由信息。新增业务日志优先使用有明确含义的字段。禁止写入消息正文、提示词、工具参数、地址、联系方式、令牌或供应商原始响应。日志写入失败不触发业务重试。

## 验证与发布

使用 Node 24。所有数据采用虚构测试账号，外部模型、邮件和渠道使用替身。

```sh
npm run test:deployment
npm run test:identity
npm run test:web
npm --prefix andbot-join test
npm --prefix andbot-join run test:workerd
npm run typecheck:bio
npm run cloudflare:check
node tests/compat/worker-upgrade.mjs /path/to/baseline-checkout
node --test tests/compat/desk-logging.mjs
```

2026-11-27 本地 Node 24 核验：deployment 1055 项、identity 150 项、web 353 项、Join 单元测试 324 项通过。Join 默认跳过的 16 项已分别通过 `test:workerd` 跑完 14 项，以及启动本地测试夹具后通过 `identity.local.test.mjs` 跑完 2 项。旧版基线 `f6164f46` → 当前代码 → 旧版的 SQLite/KV 兼容检查通过。

提交 PR 前同步到 `main` 的 `56cc0e57`，补迁移该提交新增的 MCP 阅读说明日志；再次运行 deployment，1056 项通过，Relay staging/production 构建通过。以 `56cc0e57` 为基线的升级与回滚检查也通过。其他本地结果复用上面的完整验证。

Bio 类型检查、12 个 Worker 的构建与实际 Desk 容器测试通过。全量构建成功后的重复构建遇到 Docker Hub 429；最终复核分别完成 11 个目标的 `cloudflare:check` 和 Join 的 `wrangler deploy --dry-run --containers-rollout=none`。Desk 复用已成功构建的镜像，核对镜像内 server、日志实现及 RPC 协议表的 SHA-256 与最终源码完全一致，并通过真实容器 HTTP 测试；没有跳过容器运行验证，也没有执行发布。

复跑两项本地页面联调时，先在一个终端执行 `npm --prefix andbot-join run test:harness`，再在另一终端执行 `JOIN_TEST_ORIGIN=http://127.0.0.1:8788 node --test andbot-join/test/identity.local.test.mjs`。

`logging-native.test.mjs` 通过真实本地 Worker RPC 调用 Bio，核对普通和流式回答的关联及外发边界。`agenda-feishu-runtime.test.mjs` 从真实渠道 HTTP 入口重放消息，经过 Durable Object 队列和 alarm，检查只发一张卡、回执与入站 trace 一致。`observability.test.mjs` 覆盖并发、取消、失败、脱敏和日志输出故障。`logging-coverage.test.mjs` 检查所有部署入口、旧日志迁移及 RPC 参数协议。

`logging-queues.test.mjs` 验证保存失败、租约过期后的重试、旧任务和合批关联。`logging-receipts.test.mjs` 从真实 Loop 回调入口验证失败、补发和送达的同一 trace。`desk-logging.mjs` 在全量构建后启动实际容器镜像，验证 HTTP 关联和 JSON 输出，不访问外部页面。

本次属于用户明确要求的改动，原话为“整个项目统一的日志体系”。发布仍由项目发布负责人执行。发布后用模拟账号复核 Cloudflare 中的跨服务筛选、回执状态和流式终态，确认实际环境及部署版本生效。
