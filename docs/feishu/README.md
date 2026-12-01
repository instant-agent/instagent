# 飞书应用配置：A Network@AIEsh

| | 应用 | 租户 | 状态 |
|---|---|---|---|
| 新 | `cli_aa6fc49d8438dcfe`「A Network@AIEsh」 | FOKS（企业，已认证） | 2026-10-30 建好，版本 1.0.0 待提交审核 |
| 旧 | `cli_aa5634522c38dd1a`「AIEsh Network」 | 飞书个人版 | 1.0.1（2026-10-25）；中继已换到新应用，旧的不再收消息 |

个人版要个人实名认证才能开外部共享，所以搬到认证过的企业里重建。下面是配置，以后再建照着做。

## 基本信息

| 项 | 值 |
|---|---|
| 名称 | A Network@AIEsh |
| 描述 | A Network@AIEsh：AI Engineer 上海 2026 的 agent network。在飞书里问人、找人、和他们各自的 bot 对话。 |
| 图标 | `app-icon.png`（240×240） |

## 功能

只开「机器人」，设置全部默认。

## 权限

`scopes.json` 是旧应用「批量导入/导出权限」导出的原样 JSON：tenant 139 个、user 107 个。新应用在「权限管理 → 批量操作 → 批量导入/导出 → 导入」里粘贴它，一次加完。

## 事件与回调

| 项 | 值 |
|---|---|
| 事件订阅方式 | 发送到开发者服务器，`https://relay.and.bot/feishu` |
| 事件 | `im.message.receive_v1`（接收消息 v2.0） |
| 回调订阅方式 | 发送到开发者服务器，地址同上 |
| 回调 | `card.action.trigger`（卡片回传交互；talk 卡片投票、评论） |
| 加密策略 | Encrypt Key + Verification Token |

中继收到请求时：有 `encrypt` 字段就用 `FEISHU_ENCRYPT_KEY` 解密；设了 `FEISHU_VERIFY_TOKEN` 就校验 token。保存请求地址时飞书会马上发校验请求，所以先换 secret 再填地址。

## 安全设置

重定向 URL、IP 白名单、H5 可信域名都为空。以后做用户授权读文档时再加重定向 URL。

## 版本

- 可用范围：指定成员。
- 外部共享：允许机器人加入外部群、允许外部用户发起单聊。
- 企业里提交后要管理员审核。

## 中继的 secret

中继只支持一个飞书应用。换应用时：

1. 在 `~/.config/relink/feishu-new.env` 里填三行：`FEISHU_APP_SECRET=`、`FEISHU_ENCRYPT_KEY=`、`FEISHU_VERIFY_TOKEN=`。
2. 运行 `relink-relay/feishu-secrets.sh <app_id> "<应用名>"`：写入 `FEISHU_APP_ID`、`FEISHU_APP_NAME` 和这三项，删掉那个文件，清掉缓存的 `feishu:tat`。

换应用后，飞书用户的 open_id 会变，老用户在中继里算新联系人。
