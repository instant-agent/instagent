# bio-proxy 线上热修（2026-10-10）

线上 `bio-proxy` 的代码比本机 `bio/worker/src` 新（本机源码里没有 `LLM` 这个 WorkerEntrypoint）。这次直接改了线上 bundle，只换代码（Cloudflare API `PUT /workers/scripts/bio-proxy/content`），bindings 和 secrets 没动。

改动只有一处：`LLM.chat()`（relink-relay 通过 service binding `BIO_LLM` 调用）。
- 原来：直连 OpenRouter，非 2xx 原样返回。
- 现在：OpenRouter 回 403 时（大陆 / 香港访客：Worker 发出的子请求带着访客的国家，Anthropic 模型被拒），用 `PROXY_SECRET` + `x-or-key` 改走 Vercel 代理 `https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions` 重试，和 `/ask` 的大陆 / 香港分流是同一个代理。

现场证据：relink-relay 日志里 country=CN 的 /chat 请求出现 `bio LLM 403 — falling back`，同时 relay 自己的 OPENROUTER_API_KEY 已失效（401），最后落到 Workers AI。

第二处（同日）：新增 `LLM.chatStream(req)`，参数同 `chat()`，带 `stream: true` 调 OpenRouter（同样的 403 → Vercel 重试），把 SSE 解析成纯文本字节流返回，供 relink-relay 逐段推送。

第三处（2026-10-11）：`LLM.MODELS` 白名单加了 `anthropic/claude-sonnet-5.5`（relink-relay 生成「对得上」卡片的 HTML 用；文字回答仍是 4.6）。白名单之外的模型名会被悄悄换成 4.6，所以只改调用参数没用，必须改这一行。上传方式同上（只换代码），由用户本人执行 `upload.sh`；第一次因为 multipart 里的文件名是 `index.new.js` 被拒（`No such module: index.js`），线上未受影响，改成 `filename=index.js` 后成功。上传后确认：白名单里有 5.5，`api.and.bot` 200，relay 对话正常。

文件：`index.before.js`（线上原版）、`index.after.js`（现版）、`live.patch`。回滚：把 `index.before.js` 用同一个 API 传回去。
合并到源码时，把这段 403 重试加进 `LLM.chat()`。
