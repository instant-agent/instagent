# neu.rip livehouse 使用说明

neu.rip 的实时面板，和 AIE 的 Livehouse 分开。

## 打开

```
https://instagent.network/dashboard#t=<token>
```

- token 只能看，不能发消息、也不能改任何东西。
- 第一次打开后，token 存在这台设备的浏览器里，地址栏里的 `#t=…` 会自动去掉，以后直接开 `https://instagent.network/dashboard` 就行。
- token 打不开（换了设备或清了浏览器）：页面会出一个输入框，把整条链接或 token 粘进去回车。
- 取 token：在 Intercontext 仓库里运行 `node scripts/ops-links.mjs`，"neu.rip 实时面板"那一行就是完整链接。token 由 relay 的 OPS_KEY 算出，换 OPS_KEY 后 token 也会变。
- token 和链接当密码保管，不要贴进公开的群和文档。

## 页面上有什么

时间范围：今天（北京时间）、24 小时、7 天、全部。切换后，下面所有数字和日志都跟着变。

| 区块 | 内容 |
|---|---|
| 顶部四个数 | 入网人数、说过话的人、人均轮次、双向接通 |
| 更多 | 新人、用户消息、用户点击、bot 上线、匹配轮次、认识请求、接通、网页人均轮次、IM 人均轮次、模型成本、错误 |
| 邀请 | 所有批次合起来的漏斗：名单 → 已发 → 送达 → 打开邮件 → 点开链接 → 聊天 → 确认；点开某个批次，可以按分组、层级、城市、批次拆开看 |
| 最近 48 小时 | 每小时的消息数和新人数 |
| 渠道 | 网页、iMessage、WhatsApp、飞书、微信客服、钉钉、MCP、agent 各自的人数、新人、消息、人均轮次 |
| 速度和错误 | 网页一轮和 IM 回复的中位用时、最慢 5% 的用时，各类错误次数 |
| 大家在问 | 不止一个人问过的同一句话 |
| 打开最多 | 被打开最多的论文、海报、议程和列表 |
| 实时日志 | 每件事一行，可以按类型筛选（用户对话、网络回复、点击和打开、网络延迟、新人和 bot、匹配和认识、错误），可以搜用户说过的话；点某一行的人，只看这个人；每页 50 / 100 / 300 条 |

数据刷新：数字每 30 秒，日志每 10 秒（停在第一页时），邀请每 2 分钟。

人在日志里只显示短 id（网页访客是 `web-…`，其他是哈希），不显示名字、手机号或邮箱；说过的话里的邮箱和号码会被替换成 `[email]` / `[number]`。

## 口径

- **入网人数**：在这段时间里说过话、点过、回应过卡片、打开过对话或进过节点的人。
- **人均轮次**：消息和点击加起来，除以做过这些的人。
- **双向接通**：双方都想认识、已经接通的对数。
- **邀请漏斗**：来自邮件服务（mail.neu.rip），每个人走到哪一步就记在哪一步。
- **哪些算 neu.rip**：在 neu.rip 页面上说话的人、进了 neurips-2026 节点的人，以及他们之后在 IM 里的消息。AIE 的人和 i.and.bot 的访客不算。

## 接口监控

在 Livehouse 页选择「接口监控」，或打开 `/dashboard/ops`。这个页面需要值班人员的单独只读 token，可用 `/dashboard/ops#t=<token>` 打开。页面与 Livehouse 在浏览器里分别保存凭证。发布人员在现有 `neurip-dashboard` Worker 上配置 `OPS_MONITOR_TOKEN` secret，值为 32 个随机字节的无填充 base64url 编码。数据查询使用同账号的 `ANALYTICS_SQL` 绑定。该 Worker 独立手动部署，构建和发布时使用 Wrangler 4.145.0 或更新版本。

| 指标 | 口径 |
| --- | --- |
| Relay / Join 请求与 5xx | 按 Worker 统计 `worker.fetch.started` 和对应的 `relay.http.5xx` / `join.http.5xx`。5xx 比例是这两种计数相除。错误接口使用日志里已有的 `http_route`，最多显示 20 条。 |
| p50 / p95 / p99 | Cloudflare Worker HTTP 调用中约 50% / 95% / 99% 在对应时间内完成。使用采样权重计算整个窗口的分位值。 |
| 边缘请求、5xx 和 522 | Cloudflare HTTP 事件按域名统计。`api.and.bot` 仅包含 `/relay`、`/relay/*` 和 `/join/api/*`。522 已计入边缘 5xx。边缘流量和 Worker 日志属于不同统计层，两者不相加。 |
| 边缘状态码 | 使用相同域名和路径范围，按域名和状态码列出请求量最高的 20 组 4xx / 5xx。 |
| Relay 慢排队与异常回执 | 排队等待大于 5,000 毫秒的 `queue.process.started`，以及结果为 `rejected`、`unknown`、`deferred` 的 `channel.receipt`。 |
| Relay 渠道回执 | 按 Worker、渠道和结果聚合 `channel.receipt`，异常回执总数从同一批数据计算。 |
| Join 建造步骤 | 按 Worker、步骤和结果聚合 `build.step_result`。一次建造可能产生多条步骤记录。 |
| Bio / Bedrock | 统计 Bio 的普通、流式调用事件与重试。各事件独立采样，开始和完成的数量可能不同。 |

对照原 Cloudflare 看板时，使用新页显示的北京时间范围和同一 Worker，范围包含起点时刻，不包含结束时刻。部分 Cloudflare 数据使用采样估算。已授权的查询也可以通过 `/dashboard/ops/api?window=24h&end=<Unix 毫秒>` 固定时间范围。

## MCP

同样的数据可以给 agent 用，地址：

```
https://instagent.network/dashboard/mcp
```

- 协议：Streamable HTTP（无状态，JSON 返回）
- 认证：`Authorization: Bearer <token>`，和网页用同一个 token
- 只读

工具：

| 工具 | 参数 | 返回 |
|---|---|---|
| `livehouse_board` | `window`：`today`（默认）/ `24h` / `7d` / `all` | 页面上所有数字：人数、轮次、接通、渠道、速度、错误、48 小时、大家在问、打开最多 |
| `livehouse_invites` | 无 | 每个批次的邀请漏斗，以及按分组、层级、城市、批次拆开的结果 |
| `livehouse_log` | `window`、`group`（`say` / `out` / `tap` / `net` / `new` / `match` / `err`）、`q`（关键词）、`who`（某人的短 id）、`limit`（≤300）、`offset` | 实时日志，最新的在前 |

### 接入

Claude Code：

```
claude mcp add --transport http neurip-livehouse https://instagent.network/dashboard/mcp --header "Authorization: Bearer <token>"
```

其他支持 HTTP MCP 的客户端（Cursor、钉钉 / 飞书的智能体平台等），填同样的地址和 Header 即可。

### 直接调用

```
curl -s https://instagent.network/dashboard/mcp \
  -H "authorization: Bearer <token>" -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"livehouse_board","arguments":{"window":"24h"}}}'
```
