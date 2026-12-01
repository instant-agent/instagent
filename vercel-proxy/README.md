# OpenRouter Proxy (Vercel Edge)

OpenRouter API 反向代理，部署在 Vercel Edge Function 上，固定运行于美国东部 (iad1, Washington D.C.)。

## 用途

解决 CN/HK 用户无法直接调用 OpenRouter 上 Anthropic 模型（如 Claude Sonnet 4.6）的区域限制问题。bio-proxy (Cloudflare Worker) 检测到 CN/HK 用户后，将请求转发至此代理，由代理从美国 IP 调用 OpenRouter。

## 架构

```
非 CN/HK 用户 → bio-proxy (CF Worker) → OpenRouter (直连)
CN/HK 用户   → bio-proxy (CF Worker) → Vercel Proxy (US iad1) → OpenRouter
```

## 部署信息

- **平台**: Vercel Edge Function
- **区域**: `iad1` (US East, Washington D.C.)
- **Production URL**: https://vercel-proxy-nine-black.vercel.app
- **端点**: `POST /api/v1/chat/completions`
- **Vercel 项目**: `aiepeng-4655s-projects/vercel-proxy`

## 环境变量 (Vercel Dashboard / CLI)

| 变量 | 说明 |
|------|------|
| `OPENROUTER_API_KEY` | **仅作兜底**。调用方没带 `x-or-key` 时才用这把 |
| `PROXY_SECRET` | 代理鉴权密钥，客户端需在 `Authorization: Bearer <secret>` 中携带 |

## 鉴权

客户端请求携带 `Authorization: Bearer <PROXY_SECRET>`，代理验证通过后，优先用请求头 `x-or-key` 里的 OpenRouter key 转发，没有才用 env 里的 `OPENROUTER_API_KEY`。bio-proxy 会把 Cloudflare secret 里的 `OPENROUTER_API_KEY` 放进 `x-or-key` 带过来，所以 **OpenRouter key 只需要在 Cloudflare 一处维护**。

> 2026-09-11 事故：7/31 在 Cloudflare 换了 OpenRouter key，Vercel env 里那份没同步，旧 key 被 OpenRouter 判 `401 User not found`，大陆/香港用户的 `/ask` 全部 502，持续约六周。之后改成由 Worker 通过 header 传 key。

## 设置环境变量

```bash
npx vercel env add OPENROUTER_API_KEY production --value "<key>" --yes
npx vercel env add PROXY_SECRET production --value "<secret>" --yes
```

## 部署

```bash
cd vercel-proxy
npx vercel --yes --prod
```

## 测试

```bash
curl -X POST "https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <PROXY_SECRET>" \
  -d '{"model":"anthropic/claude-sonnet-4.6","max_tokens":20,"messages":[{"role":"user","content":"hi"}]}'
```

## bio-proxy 侧配置

bio-proxy (`bio/worker/src/index.ts`) 中通过 `cf-ipcountry` 检测用户地区：

- CN/HK 用户 → 请求发往 Vercel Proxy URL
- 其他用户 → 直连 OpenRouter

相关 Cloudflare Worker secret:
- `PROXY_SECRET`: 与 Vercel 环境变量中的 `PROXY_SECRET` 值相同

```bash
echo "<secret>" | npx wrangler secret put PROXY_SECRET  # 在 bio/worker 目录下执行
```

## 注意事项

- Vercel 免费版限制: 100GB bandwidth/月, Edge Function 执行无冷启动
- 之前尝试过 Cloudflare Worker 代理 (`router/` 目录)，但 CF Worker 无法固定运行区域，从亚洲边缘节点出口的 IP 仍被 OpenRouter 拦截
- PROXY_SECRET 当前值记录在 bio-proxy 和此项目的环境变量中，如需轮换，两处需同步更新

## Amazon Bedrock（11-04 起，Anthropic 模型走这里）

- **端点**: `POST /api/v1/bedrock`，请求体就是 Messages API（`model` 写 `claude-sonnet-5-5` / `claude-haiku-5-5` / `claude-opus-5-5`，`stream: true` 返回标准 SSE）
- **上游**: 默认 bedrock-runtime InvokeModel，Global inference profile（`global.anthropic.<id>`，无区域加价）；key 有 `bedrock-mantle:CreateInference` 后可设 `BEDROCK_API=mantle` 走 Messages 原生端点
- **鉴权**: 调用方带 `x-bedrock-key` 用自己的 key；或带 `Authorization: Bearer <PROXY_SECRET>`，用 env 里的 `BEDROCK_API_KEY`（bio-proxy 用这个）
- **计时**: 非流式回 `x-upstream-first-ms` / `x-upstream-ms` 头，流式最后一个 `event: timing`，只算 Vercel→Bedrock 这一段
- Replicate（`/api/v1/replicate`）已不再被 bio-proxy 调用，文件暂留

```bash
npx vercel env add BEDROCK_API_KEY production --sensitive < <key 文件>
```

> 部署注意：在 Intercontext 仓库里直接 `npx vercel --prod` 会被 Vercel 以“commit author 没有权限”拦下（Blocked），把 `api/ package.json vercel.json .vercel` 拷到仓库外的目录再部署。
