# bio-proxy 线上补丁：流式回答的结束标记（2026-10-12 已上线）

## 为什么
`LLM.chatStream` 只转发 `delta.content`。上游中途断开或报错时，流照常结束，调用方分不清"答完了"还是"断了"。

实际发生过：iMessage 里 Jiachen 的回答停在"所以我一度以为毕业"，后面没有了。

## 改了什么
- `chatStream` 新增可选参数 `end_marker: true`。
  - 打开时，流的最后多发一段 NUL + `END:<finish reason>`。
  - 原因取值：上游给的 finish reason（`stop` / `length`…）；上游没给就是 `none`；上游发了 error 就是 `error`。
- 不传这个参数时，行为和之前完全一样。i.and.bot 等其他调用方不受影响。

## relink-relay 一侧（已上线）
- 请求时带 `end_marker: true`，结束标记不会进入回答文字。
- 结束原因不是 `stop` 时，从断开处续写，补完再发。
- 这个补丁上传之前，relay 用"最后一句是否完整"来判断，同样会续写。上传之后连"断在句号上"的情况也能识别出来。

## 验证（上线后）
- relay `POST /admin/streamtest`：正常答完的结尾是 `\0END:stop`；`max_tokens` 不够时是 `\0END:length`。
- 真实回答里没有混进结束标记。

## 上传
```
bash /Users/YI/Desktop/claude/public/Intercontext/bio/worker/live-2026-10-12/upload.sh
```
- 只替换代码，不动绑定和密钥。
- 脚本从本机 wrangler 登录信息读取令牌，文件里没有存任何密钥。
- 输出 `bio-proxy updated` 即成功。

## 文件
- `index.before.js`：线上当前版本（= `live-2026-10-10/index.after.js`）
- `index.after.js`：打完补丁的版本
- `live.patch`：两者的差异
