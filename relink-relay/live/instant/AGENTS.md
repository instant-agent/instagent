# Instant 渠道与会话

适用于 `relink-relay/live/instant/`。收到消息时，先沿渠道的 webhook 找到验签、解包和重复事件处理，再看交给 `ContactThread` 的输入。发消息时，从同一渠道的发送适配器查回执、有效期和失败语义。

- 决定活动成员资格、匹配对象或某份材料能不能读时，调用对应领域的接口。渠道只把已决定的结果转成用户能看到的文本、卡片或图片。
- 共享渠道模块只负责验签、确认发送者身份、传输和回执；活动卡片的按钮与动作由 Network 在完整产品入口注册，渠道只分发已注册的动作。
- 聊天议程的半天、会场、翻页按钮和各渠道卡片在 [agenda-view.js](agenda-view.js) 中生成。修改展示时，运行 `node --test tests/deployment/agenda-view.test.mjs tests/deployment/agenda-feishu-runtime.test.mjs` 核对卡片内容和回调投递。
- 网页聊天的分段回复、心跳和重试由 [web-chat-stream.js](web-chat-stream.js) 处理。修改发送顺序时，运行 `node --test tests/deployment/web-gone.test.mjs`；修改断线后的回复保存时，用版本兼容测试核对本人从 `/held` 取回的内容和次数。进行中的标记、`/held` 的 `busy` 以及断线回复存到哪里由 [web-turn.js](web-turn.js) 决定，改动后运行 `node --test tests/deployment/web-turn.test.mjs tests/deployment/neurip-reply-catchup.test.mjs`。
- 联系人的消息与提及记录写入该 `ContactThread` 的存储。重放 webhook、卡片点击或重试分段发送时，用事件或消息标识确认已完成的部分，保留未完成部分的恢复信息。
- 改飞书投递运行 `node --test tests/deployment/feishu-delivery.test.mjs`。钉钉运行 `node --test tests/deployment/dingtalk.test.mjs`。如果改了入站身份或会话恢复，再从本地 Worker 回调入口验证第一次、重复一次和重启后的结果。
