# Join 入驻与草稿

适用于 `andbot-join/`。入驻网页在 [site/](site/)，请求进入 [worker.js](worker.js)。这里负责收材料、读取和确认草稿，并通过 Relay 接口交付个人资料。

- 新增或调整建 Agent 步骤时，让个人身份、材料写入和可问答状态有独立的完成条件。加入活动和写跨人目录由完整产品接入；用无活动、无目录绑定的用例验证个人创建，再单独检查完整产品的入会和失败重试。
- `Draft` 拥有草稿进度和构建步骤，上传文件在 `FILES`。阅读任务的租用与恢复走 [reader-queue.js](reader-queue.js)，公开材料读取走 [material-reader.js](material-reader.js)。拆读取逻辑时保留返回的归属、跳过原因及草稿状态。
- 材料要区分本人作品、参与作品、转载和待确认来源。遇到登录或人工验证时保留站点已有的暂停、补交和重试流程。修改构建流程时要验证原任务能续跑，响应丢失后不会重复登记 bot。
- 逻辑用例运行 `npm --prefix andbot-join test`。涉及上传、草稿持久化或构建恢复时，运行 `npm --prefix andbot-join run test:workerd`，从 HTTP 入口验证真实本地 Worker 和存储。要在浏览器里操作测试夹具，见[本地开发说明](dev/README.md)。
