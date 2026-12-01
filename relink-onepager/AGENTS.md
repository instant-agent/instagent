# 站点与网页入口

适用于 `relink-onepager/`。这里有多个独立发布的站点。改页面前先核对目标的 Wrangler 配置。改静态文件时以该站点的 `assets.directory` 为准。

- 根 [worker.js](worker.js) 服务 Onepager，公开域名先经过 [relink-gate](relink-gate/wrangler.toml) 再访问它。保留这层访问控制，域名路由挂在 Gate。
- [chat-site](chat-site/wrangler.toml) 把聊天和入驻分别转给 `RELAY`、`JOIN`。[aie-site](aie-site/wrangler.toml) 和 [neurips-site](neurips-site/wrangler.toml) 各有自己的入口、资源和绑定。跨站链接或回跳变动时，用原始请求路径验证页面、静态资源和接口各自到达正确的服务。
- [neurips-contacts](neurips-contacts/wrangler.toml) 是唯一绑定私有 NeurIPS 库的 Worker，没有路由，只经 neu.rip 的 `CONTACTS` 服务绑定调用，每次只操作一个受邀人。改它或 neu.rip 的 `/api/invitee/*` 时，运行 `node --test tests/deployment/neurips-contacts.test.mjs tests/deployment/neurips-invitee-api.test.mjs tests/identity/neurips-contacts-rpc.test.mjs tests/frontend/context-invitee.test.mjs`。设计见 [受邀人预建上下文](../docs/INVITEE-CONTEXT.md)。
- 修改 neu.rip 页面的可点击元素时同步 [事件登记表](neurips-site/site/ui-map.js)。改登记表或埋点接口时，运行 `node --test tests/deployment/neurips-ui-events.test.mjs`。
- 运行 `npm run test:web` 检查导航和错误反馈，再用目标站点的本地服务检查改动页面。变更 Gate 或域名映射时加跑 `node --test tests/deployment/instagent-domain.test.mjs`。
