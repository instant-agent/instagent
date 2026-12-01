# bio-proxy 补丁：允许看图候选模型（2026-10-28，未上传）

## 为什么
入驻材料里的图片（飞书文档、个人网站、文件夹里的图）要有可召回的描述：图上文字逐字、一句话画面、类型、留不留。用户要比较便宜的看图模型：千问 Qwen3-VL 和 Haiku 5.5，Sonnet 做参照。bio-proxy 只放行名单上的模型，名单外的会被悄悄换成 Sonnet 4.6，所以先加名单。

## 改了什么
`LLM.MODELS` 加三行：`anthropic/claude-haiku-5.5`、`qwen/qwen3-vl-235b-a22b-instruct`、`qwen/qwen3-vl-30b-a3b-instruct`。消息原样转给 OpenRouter，图片用 `image_url`（data URI）就能传过去。另外 `chat()` 的返回多带 `model` 和 `usage`（实际回答的模型和 token 数），用来核对没被悄悄换成 Sonnet 4.6、算每张图的成本；只读 `text` 的调用方不受影响。其他行为不变。

OpenRouter 价格（10-28，每百万 token，输入/输出）：Haiku 5.5 $0.10/$0.50；Qwen3-VL 235B $0.21/$1.90；Qwen3-VL 30B $0.15/$0.60；参照 Sonnet 5.5 $2/$10。

## 文件
- `index.before.js`：10-28 从线上下载的版本（比 live-2026-10-17-no-reasoning 新，别的会话后来改过）
- `index.after.js`：加了三个模型
- `live.patch`：差异
- `upload.sh`：只替换代码，不动绑定和密钥；输出 `bio-proxy updated` 即成功

## 上传（要用户确认）
```
bash /Users/YI/Desktop/claude/public/Intercontext/bio/worker/live-2026-10-28-vision/upload.sh
```
上传前再下载一次线上代码，和 index.before.js 对一下，防止中间又有人改过。
