# 微信客服转发程序

将微信客服消息转发给你配置的回答服务，并把回答发回微信。

- 跑在你的服务器上：这台服务器的公网 IP 要填进应用的「企业可信 IP」。
- 企业微信的 Secret、Token、EncodingAESKey 只存在这台服务器的 `.env` 里，不发给任何人。
- 只用 Node 自带的模块，没有第三方依赖。需要 Node 18 或更高版本，也可以用 Docker 跑。

## 1. 填配置

```bash
cp .env.example .env
vi .env        # 填写企业微信凭据和自托管回答服务配置
```

## 2. 先自检（建议）

```bash
node test.js                             # 离线自检，不连外网，应显示 all checks passed
node --env-file=.env server.js --check   # Node 20.6 以上；Node 18 先 export .env 里的变量再跑
```

`--check` 会逐项打 ✓ 或 ✗：
- 企业 ID 和 Secret 对不对；
- 企业可信 IP 有没有生效（没生效会显示 60020）；
- 客服账号有没有交给这个应用；
- 能不能连上回答服务。

## 3. 跑起来

二选一。

**Docker**
```bash
docker build -t wecom-kf .
docker run -d --name wecom-kf --restart always --env-file .env -p 127.0.0.1:8790:8790 -v "$PWD/data:/app/data" wecom-kf
docker logs -f wecom-kf
```

**直接用 Node**（用 pm2 保活，Node 20.6 以上）
```bash
pm2 start server.js --name wecom-kf --node-args="--env-file=.env"
pm2 logs wecom-kf
```

## 4. 让备案域名的一个路径转给它

nginx 在已有站点的 `server { … }` 里加一段，再 `nginx -s reload`：

```nginx
location /wecom/kf {
    proxy_pass http://127.0.0.1:8790;
    proxy_set_header Host $host;
}
```

打开 `https://你的域名/wecom/kf/health`，看到 `"ok":true` 就说明转发通了。

## 5. 回企业微信后台保存 URL

在应用 → 接收消息 → 设置 API 接收里，URL 填 `https://你的域名/wecom/kf`，点保存。

企业微信会马上来访问一次做校验。日志里出现 `URL check passed` 就是通过了。程序要先跑起来，再点保存。

## 6. 测试

用手机微信打开客服链接，确认收到欢迎语。再发一条测试消息并检查回复。

## 常见问题

- **保存 URL 时提示校验失败**：先看程序在不在跑、`/wecom/kf/health` 能不能打开，再看 `.env` 里的 Token 和 EncodingAESKey 是不是和后台那一页的一模一样。
- **日志里出现 60020**：这台服务器的公网 IP 没填进应用的「企业可信 IP」。用 `curl ifconfig.me` 可以查到这台服务器的 IP。
- **有欢迎语，但发消息没有回答**：跑一次 `--check`，确认客服账号由这个应用管理。若不是，在微信客服 → API → 通过 API 管理微信客服账号里把它交给这个应用。
- **回答为什么最多 5 条**：企业微信的规定，用户发消息后 48 小时内最多能回 5 条。程序会把一个回答合并成 5 条以内。
- **重启会不会丢东西**：不会。拉消息的进度存在 `data/state.json` 里，重启后接着拉。
