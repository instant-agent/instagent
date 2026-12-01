# MCP 个人场景定制

`and_bot_update_scene` 接收自然语言偏好，生成并保存个人场景。本人个人域名主页的开场动画与访客页共用 `PersonAgent.profile.look`，一次保存更新两处。不会把场景变成本人工作主页的常驻背景。

用户授权：新增 MCP 工具定制自己的开场场景，“修改后两处一起更新”，并要求“开始开发”。属于第 2 类明确要求的改动；本次不更改环境开关。

## 调用

```json
{
  "name": "and_bot_update_scene",
  "arguments": {
    "prompt": "深蓝背景，星空和轨道风格，不显示文字"
  }
}
```

- `prompt` 为 1–4,000 个字符，其他参数拒绝。账号来自本人页面签发的连接器，不接受指定另一个 handle。
- 复用现有 SVG 模板、图案和配色。模型不生成或执行脚本，不接收任意视频、图片上传；动画速度等能力受现有模板限制。
- 只修改视觉字段和场景词语，其他资料不变。新增词语必须来自用户本次描述，不能编造个人经历。用户描述交给现有模型服务，生成的场景文字会展示在公开个人页。
- 成功返回两处更新范围、预览链接、环境、公开页是否启用及 60 秒缓存提示。staging 预览需使用已连接测试后端的浏览器。
- 不自动打开本人关闭的公开场景页。`SCENE_PAGES` 未开启时拒绝调用；工具仍出现在列表里。
- 每位用户每小时最多 20 次调用，复用现有计数器。重复调用会重新生成；结果未知时先查看页面，避免盲目重试。

## 写入与兼容

入口沿用 `/mcp/:key` 的鉴权和 `mcp.rpc` 路由日志。生成前后核对连接器记录，由该人的 PersonAgent 保存。模型执行期间不持有对象锁；保存时在短临界区核对场景、名称和公开页开关是否变化，变化则拒绝旧结果。

用户定制标记为 `look_auto: false`，普通自动生成不再替换它。自动生成、翻译的迟到结果也核对原场景，不能覆盖新的修改。存储沿用现有 `look` 格式，旧页面仍可读；回滚到没有这些检查的旧服务后，不再具备迟到写入保护。

## 本地验证

```sh
node --test tests/deployment/mcp-scene*.test.mjs tests/deployment/scene-spec.test.mjs tests/deployment/relay-globs.test.mjs
npm run test:deployment
npm run test:identity
node scripts/cloudflare/release.mjs check --targets relink-relay
```

`mcp-scene-http.test.mjs` 从本地真实 MCP HTTP 入口发现第 7 个工具并执行调用，PersonAgent 使用真实 SQLite，模型用固定替身，账号为虚构的 `fixture-alice`。断言最终保存的共享场景、原资料和公开开关，无效及非本人连接器不能修改。模块用例覆盖生成期间撤销、并发修改、开关变化、非法模型输出及迟到的翻译/自动生成。

本地替身验证不代表真实模型对审美偏好的效果，也不代表已合并、部署或完成真实 Codex 联调。

2026-11-30 本地结果：部署测试 1,835 项通过，身份测试 182 项通过；最终模块提取后重跑 PersonAgent 等定向身份测试 10 项通过，Relay 构建通过。首轮部署测试因工作树缺少 Join 依赖失败，按锁文件安装后全量重跑通过。分支 `q/mcp-personal-scene`，未合并、未部署，真实模型和浏览器效果未验证。
