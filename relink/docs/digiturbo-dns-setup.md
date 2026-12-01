# relay.digiturbo.cn 配置说明（给 digiturbo.cn 管理员）

你好！我们想借 digiturbo.cn 的一个子域 `relay.digiturbo.cn`，用作**微信客服的消息回调地址**。微信客服要求回调地址必须是备案过的域名，所以要用到 digiturbo.cn。

你这边只需要在 DNS（阿里云 / 万网 解析）里**加几条记录**，不用服务器、不用上传证书，也不会影响 digiturbo.cn 主站和其他记录。

---

## 1. 要加的记录（都要加）

在 digiturbo.cn 的 DNS 解析里新增下面 4 条（主机记录一栏照抄，阿里云会自动补上 `.digiturbo.cn`）：

| 类型 | 主机记录 | 记录值 | 用途 |
|---|---|---|---|
| CNAME | `relay` | `relay-cn.and.bot` | 把子域指到我们的服务 |
| TXT | `_acme-challenge.relay` | `kqdO3ChJjVKb6Ha0mNYP-4evXLGg7wDrF5RXQY2MJ28` | HTTPS 证书验证（第 1 条） |
| TXT | `_acme-challenge.relay` | `QjvHVVvS1ZeFLvLOo0XO0GllR2zldSUcB_tDOGSxVro` | HTTPS 证书验证（第 2 条，和上一条同名，两条都要） |
| TXT | `_cf-custom-hostname.relay` | `df958647-e41d-48ca-bd83-02c345075e2f` | 证明这个子域交给我们使用 |

TTL 都用默认即可（600 秒）。

证书签好之后，两条 `_acme-challenge` TXT 可以留着也可以删，不影响；证书由 Cloudflare 自动续期。

## 2. 可能要加的（看情况）

**CAA 记录：** 先看一下 digiturbo.cn 有没有 CAA 类型的记录。
- 没有：跳过这一步。
- 有：请再加两条，允许我们的证书签发机构：

| 类型 | 主机记录 | 记录值 |
|---|---|---|
| CAA | `@` | `0 issue "letsencrypt.org"` |
| CAA | `@` | `0 issue "pki.goog"` |

## 3. 怎么确认加好了

在任意电脑终端里运行：

```
nslookup -type=CNAME relay.digiturbo.cn
nslookup -type=TXT _acme-challenge.relay.digiturbo.cn
```

第一条结果里出现 `relay-cn.and.bot`、第二条出现上面那两串 TXT，就对了。DNS 生效一般几分钟。

之后由我们这边确认证书签好；成功后浏览器打开 `https://relay.digiturbo.cn/wxkf` 会有响应（不是网页，是接口）。

## 4. 想请你帮忙确认的两件事

1. **digiturbo.cn 的备案主体**是哪家公司？（微信客服要求回调域名的备案主体和开通微信客服的企业一致或相关，我们要核对一下。）
2. digiturbo.cn 现在的**接入商**是哪家（阿里云 / 腾讯云 / 其他）？子域指向境外的 Cloudflare 一般没问题；如果你们接入商对子域解析有特别要求，告诉我们一声。

## 5. 常见问题

**会不会影响 digiturbo.cn 主站？**
不会。只新增 `relay` 这一个子域（以及它下面的两个验证用 TXT），主站、邮箱和其他子域的记录都不动。

**这个子域上会放什么内容？**
没有网页内容，只是一个接口地址，用来接收微信客服推送的"有新消息"通知。消息本身是加密的，只有我们的服务能解开。

**以后不用了怎么办？**
删掉上面这几条记录就行，不会留下其他东西。

**需要给你们什么账号或权限吗？**
不需要。你们不用给我们任何 digiturbo.cn 的账号权限，我们也不需要你们的服务器。

---

有任何问题随时找我，谢谢帮忙！
