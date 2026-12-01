# Connect 日历与授权

适用于 `instagent-connect/`。[worker.js](worker.js) 接收公开授权页、回调、订阅和转发邮件。Relay 通过命名入口 [Connect](connect-service.js) 请求日程或会面。[Vault](vault.js) 按所有者保存连接、授权和会面记录。

- 凭据只在所有者的 Vault 中密封保存。修改访问码、日历订阅或分享时，用现有 [access.js](access.js) 和 [crypto.js](crypto.js)，保留旧链接的有效期、订阅级别和撤销行为。空闲订阅不能出现事件标题。
- [meeting-store.js](meeting-store.js) 管一方的会面记录，并同步该方的临时占时和已订日程。改邀请、接受或取消时，从 Connect 接口验证双方各自保存的状态。改通知时保留按所属 Relay 环境选择 `HOOK` 或 `HOOK_STAGING` 的逻辑。
- 运行 `node --test instagent-connect/test/*.test.mjs`，覆盖规则、服务绑定和公开 HTTP 入口。持久化格式或加密数据有变化时，再按[跨版本测试说明](../tests/AGENTS.md)用旧订阅、已撤销授权和已预订会面验证回切。
