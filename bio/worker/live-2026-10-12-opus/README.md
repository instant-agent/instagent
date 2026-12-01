# bio-proxy 补丁：允许 Opus 5.5（2026-10-12 已上线）

## 为什么
用户想比较图片卡片的绘制质量：同样的回答和资料，Sonnet 5.5 和 Opus 5.5 各画一版。

relink-relay 调模型都经过 bio-proxy。bio-proxy 只允许名单上的模型，不在名单上的会被悄悄换成 Sonnet 4.6。所以要先把 Opus 5.5 加进名单，否则测出来的其实是 4.6。

## 改了什么
`LLM.MODELS` 加了一行：`"anthropic/claude-opus-5.5": {}`。

其他行为不变。调用方不指定 Opus，就不会用到它。

## 结果
- 5 条回答的对比：差别主要来自提示词，Opus 的图形式更丰富。
- 用户决定只换提示词，线上卡片仍用 Sonnet 5.5（详见 relink 记录第 94 条）。

## 文件
- `index.before.js`：上传前的线上版本（10-12 下载核对过，就是 `live-2026-10-12-jev/index.after.js`）
- `index.after.js`：加了 Opus 5.5 的版本
- `live.patch`：两者的差异（只有一行）
- `upload.sh`：只替换代码，不动绑定和密钥。输出 `bio-proxy updated` 即成功

## 上传（10-12 用户确认后已上传，输出 bio-proxy updated；上传后下载核对过线上已含 Opus 5.5）
```
bash /Users/YI/Desktop/claude/public/Intercontext/bio/worker/live-2026-10-12-opus/upload.sh
```
