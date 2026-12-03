# 个人版架构

从仓库根目录运行 `npm run personal:start`。启动器在本机连接网页、Relay、Join、模型、日历和卡片服务。配置、持久化目录和恢复方法见[安装说明](../scripts/standalone/README.md)。

## 个人资料和授权

- `andbot-join/` 接收本人提交的文字、链接、文件，保存草稿并处理读取任务。确认建号后，它把资料写给对应的 PersonAgent。
- `relink-relay/live/context/person-agent.js` 保存个人资料、材料、分享设置和逐项授权。修改显示名沿用原有内部身份。
- `context/personal-access.js` 决定主人、指定读者和匿名访问的权限。旧安装的个人规则仍可读取，活动成员、关注关系和活动节点不参与判断。通过 `/admin/policy/:handle` 修改时，每个主人的规则独立保存；删除个人规则会覆盖旧值。
- `context/scene-page.js` 提供公开个人页及访客问答。访客看到主人公开的介绍，下载和问答分别检查当前权限。文件链接在打开时再次检查。

## 对话、渠道和网页

- `relink-relay/live/index.js` 接收网页和各消息渠道的请求。ContactThread 保存单个联系人的会话。IdentityRegistry 负责账号绑定及身份状态。
- `relink-relay/live/instant/` 包含个人聊天工具和渠道适配。直接询问已知 Agent 时，先检查目标是否存在及对当前读者的授权。
- `relink-onepager/neurips-site/` 提供主页、访客页和个人设置。`chat-site/` 与 Join 提供建号和材料编辑流程。
- `instagent-connect/` 管理日历授权及订阅。`scripts/standalone/program.mjs` 导入部署者提供的公开会议日程。`card-render/` 将个人卡片渲染为图片。

## 按改动选择测试

在根目录运行 `npm test`。另用 `npm --prefix andbot-join run test:workerd` 检查真实 Worker 下的登记和存储，用 `npm run cloudflare:check` 在本机试构建。版本兼容检查为 `node tests/compat/worker-upgrade.mjs <旧版目录>`。
