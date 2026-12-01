# bio-proxy 补丁：Jev 决策调用（2026-10-12 已上线）

## 为什么
relink-relay 想试用 TypeSafe 的 Jev 来做路由判断，看能不能更快、更省。Jev 是 OpenRouter 上的决策模型（`typesafe/jev-1.13`），不生成文字：
- 输入一段状态（state）和若干个有类型的问题。
- 问题类型有三种：单选（choice）、是否（noul）、有序打分（score）。
- 返回每个选项的概率和置信度。

relay 自己的 OpenRouter 密钥是空的，OpenRouter 返回 401 "Missing Authentication header"。bio-proxy 的密钥可以正常使用，所以经由 bio-proxy 调用。

## 改了什么
`LLM` 入口新增一个方法 `decide({ model, state, questions })`：
- 转发到 OpenRouter 的 Decisions API（`POST /api/alpha/decisions`）。
- 只接受 Jev 模型（`typesafe/jev-*`），其他取值一律改用 `typesafe/jev-1.13`。
- 原样返回 `answers` 和 `usage`（含 `cost`）。

`chat` / `chatStream` 完全不变，i.and.bot 等其他调用方不受影响。

## relink-relay 一侧
- `jevRoute`：把路由要做的判断改写成 Jev 的问题，包括：
  - 动作：问一个人 / 问几个人 / 找人 / 网络自己回复
  - 消息是给谁的、在说谁
  - 判断项：照片、介绍、问题类型、比较、性别、还有吗、换话题
- 候选人只来自以下几处，最多 8 个：消息里点到名的人、当前在聊的人、上次列表里的人、对话里出现过的人。
- 要写文字的部分 Jev 做不了，仍由主模型负责：把追问改写成独立的问题、合并找人条件、网络自己的回复。
- 目前只用于评估（`POST /admin/routetest`，model 填 `typesafe/jev-1.13`），线上路由没有改。
- 评估结果：28 个用例各跑两次，Jev 54/56，中位 0.2 秒；Sonnet 5.5 也是 54/56，中位 1.8 秒（详见 relink 记录第 88 条）。

## 文件
- `index.before.js`：上传前的线上版本。10-12 下载核对过，和 `live-2026-10-12/index.after.js` 完全一致。
- `index.after.js`：加了 `decide` 的版本。
- `live.patch`：两者的差异。
- `upload.sh`：只替换代码，不动绑定和密钥。输出 `bio-proxy updated` 即成功。

## 上传（10-12 用户确认后已上传，输出 bio-proxy updated；`chat` / `chatStream` 验证正常）
```
bash /Users/YI/Desktop/claude/public/Intercontext/bio/worker/live-2026-10-12-jev/upload.sh
```
