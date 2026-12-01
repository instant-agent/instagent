# bio-proxy 补丁：核验中心网络的转发签名（2026-10-13 已上线）

## 为什么
用户 10-13 决定：中继转发请求时用 RFC 9421 签名。yipeng 的 bot（i.and.bot，接在 `https://api.and.bot/ask`）作为第一个接入者核验签名。其他 bot 还没有真正被认领，认领后再加。

中继那边已经上线（relink 记录第 101 条）：
- 每次转发给接入的 bot 都带 `Content-Digest`、`Signature-Input`、`Signature` 三个头。
- 签名用 Ed25519，公钥在 `https://relay.and.bot/.well-known/jwks.json`。

## 改了什么
在 `app.post("/ask")` 前加了一个 `/ask` 中间件：
- 没有签名头：记为 `unsigned`，照常回答。网页聊天和公开 API 都是这种请求（L1 兼容），不拒绝。
- 有签名头，下面每一项都要成立，才是 `verified`，否则是 `invalid`：
  - `tag="andbot-relay"`，`alg="ed25519"`。
  - 签名覆盖 `@method`、`@target-uri`、`content-digest`。
  - `created` 在 5 分钟内（允许快 60 秒），`expires` 没过。
  - `nonce` 没用过（内存记 10 分钟，防重放）。
  - `Content-Digest` 等于请求体的 sha-256。
  - 用 JWKS 里对应 `keyid` 的公钥验签通过。JWKS 缓存 1 小时，遇到不认识的 keyid 会重新取。
- 结果写进响应头 `x-andbot-relay`（verified / invalid / unsigned）。中继把它记进 channel trail 的 `signature` 字段。
- 签了名的请求会打一行日志 `and.bot relay signature: …`。

现在 `invalid` 也照常回答，只做记录。这个 bot 以后要拒绝伪造请求，改成直接返回 401 就行，这是 bot 主人的决定。

其他行为不变。

## 本地测试（上传前）
用和中继同样的签名代码生成测试密钥对来签请求：
- 正常签名：verified，之后请求体还能读。
- 同一个 nonce 再发一次：invalid。
- 没签名：unsigned。
- 改了请求体：invalid。
- 改了 URL：invalid。
- 15 分钟前的签名：invalid。
- 假签名：invalid。

## 文件
- `index.before.js`：上传前的线上版本（10-13 下载核对过，就是 `live-2026-10-12-opus/index.after.js`）
- `index.after.js`：加了签名核验的版本
- `live.patch`：两者的差异
- `upload.sh`：只替换代码，不动绑定和密钥。输出 `bio-proxy updated` 即成功

## 线上测试（10-13 上传后）
- 通过中继问 yipeng 一句：channel trail 记为 `signature: "verified"`（上传前同样的请求是 `not reported`）。
- 直接调 `api.and.bot/ask`、不带签名：响应头 `x-andbot-relay: unsigned`。
- 带假签名：`x-andbot-relay: invalid`。
- 网页那样不带签名的提问照常流式回答，CORS 头还在。

## 上传（10-13 用户确认后已上传，输出 bio-proxy updated）
```
bash /Users/YI/Desktop/claude/public/Intercontext/bio/worker/live-2026-10-13-relay-sig/upload.sh
```
