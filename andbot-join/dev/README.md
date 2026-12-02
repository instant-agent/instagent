# 本地运行与自动化测试

普通开发入口使用正式 Join Worker 和页面源码，不提供模拟聊天、模拟确认或故障注入接口：

```sh
cd andbot-join
npm run dev
```

默认地址为 http://127.0.0.1:8788/join/，可用 `JOIN_LOCAL_PORT` 更改端口。Wrangler 使用本地 KV、R2 和 Durable Objects；完整聊天、消息确认、模型解析和跨 Worker 调用需要配置实际服务绑定。这个入口不模拟外部服务成功。

安装 `andbot-join/` 和 `bio/worker/` 的锁定依赖后，可在 `andbot-join/` 运行与 CI 相同的 14 项 HTTP 集成测试。

```sh
npm run test:workerd
```

测试从 [wrangler.local.jsonc](../test/support/wrangler.local.jsonc) 读取配置，直接把 HTTP 请求交给本地 workerd。每轮使用独立的草稿、对象存储和 KV。模型、消息与外部网页使用替身。上传恢复用例先制造一次对象写入失败，再用同一个上传 ID 重试，成功后重复上传并立即读取草稿，确认只存了一份材料。

只复查这条上传路径时，可按用例名称运行。

```sh
JOIN_TEST_WORKER=1 node --test --test-name-pattern='a failed upload can retry' test/integration.local.test.mjs
```

手动检查同一夹具时，可以启动 Wrangler 开发服务，然后从另一个终端或浏览器访问。

```sh
npm run test:harness
# 在另一个终端执行
npm run test:local
JOIN_TEST_ORIGIN=http://127.0.0.1:8788 node --test test/identity.local.test.mjs
```

`npm test` 运行单元测试。单独运行的 HTTP 集成测试需要选择上述一种本地入口。发布使用仓库正式配置。
