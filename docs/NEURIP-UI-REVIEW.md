# neu.rip 个人页：PR 115 优化点在新前端上的去留（11-28）

[PR 115](https://github.com/instant-agent/Intercontext/pull/115)（分支 `q/neurip-ui-polish`，最后提交 `ca3f5490`）是在 11-27 的个人页上做的。之后 `main` 改了聊天里的卡片：有材料的人看到的是 LoRA 动画（`.ncard.filmed`），标签行只留给“保存 LoRA”用，在聊天里隐藏（`.ncard.filmed>.fc{display:none}`）。PR 115 因此关闭，不再合并；本文逐条记录它的改动在新页面上还能不能用，代码可从上述分支取回。

核对基于 `main` 的 `f3cbbd71`，本地 Wrangler 运行 `relink-onepager/neurips-site`，个人页由 `--local-upstream` 指向一个个人子域，手机 375×812 和桌面 1280×860、浅色和深色各看一遍。本地没有 relay，`/api/*` 返回 503，Mutual 和对话回复没有数据，未覆盖。

## 可以直接沿用（新页面上问题仍在）

| 优化点 | 新页面现状（本地实测） | PR 115 中的做法 |
| --- | --- | --- |
| 兜底保存图不含 Intent | `drawCard` 仍把 `intent` 一行画进图里，且用白底突出；主导出 `renderCard` 已去掉 Intent。属于泄露类修复 | `drawCard` 只取 interest、taste、skills、tools、repos |
| 二维码和截图库放本站 | 每次进页面都从 `cdn.jsdelivr.net`、`cdnjs.cloudflare.com` 拉 `qrcode` 和 `html-to-image` | 放到 `site/vendor/`（附来源与 sha256），`_headers` 给 `/vendor/*` 一年 immutable |
| 保存图只在需要时预生成 | 有材料的人进页面 1.2 秒后就在后台用 html-to-image 生成整张图，桌面浏览器也是（点“保存 LoRA”8 ms 就拿到预生成结果）。这段时间正好在播 LoRA 动画，前 5 秒测到一次 286 ms 的掉帧，未确认是否全由它造成 | 只有支持系统分享面板的设备才预生成，并放到 `requestIdleCallback` 里；其余设备点按时再生成 |
| 保存按钮忙碌态 | `saveCard` 没有防重复点击 | 生成期间按钮 `aria-busy`，第二次点击忽略 |
| 页面 ETag 重验证 | HTML 每次 `no-store`。页面现为 401 KB（gzip 约 124 KB），每次访问全量下载。`worker.js` 这段代码与 PR 时一致 | 弱 ETag（资源 etag + 是否受邀 + 域名），`private, no-cache`，同 ETag 回 304；邀请链接仍 `no-store`。附 `tests/deployment/neurip-page-revalidate.test.mjs` |
| 设置页语言跟随聊天页 | 聊天默认英文（`nr-lang`），设置页按浏览器语言：中文浏览器下聊天是英文、“查看与整理”打开后是中文 | `context.html` 读 `nr-lang`，未选时英文 |
| 设置页配色与字体对齐聊天页 | 深色下设置页底色 `#121212`、聊天 `#161616`；字体 system-ui 对 Inter | `context.css` 末尾覆盖成聊天页的 token |
| 步骤气泡的双重内边距和宽度 | 手机上“Join from your go-to IM”气泡：外层 14px 加内层 18px，标题比卡片内容多缩进约 22px；该气泡和 How it works 宽 92%，卡片 100%，右边缘不齐 | `.msg.opts{padding:0}`；手机上 `.msg.tstep,.msg.imstep{max-width:100%}`。Knock 现在收进 How it works，其中 `.msg.opts.tstep` 的内边距规则要按新结构重写 |
| 保存图预览适配屏幕 | `.cardshot` 样式与 PR 时相同，本次未在新页面上重测 | 图片限高到可视区，背景加深 |
| 图标延迟加载 | 页面加载时请求了 14 张图片；IM 图标的 `<img>` 仍没有 `loading="lazy"` | IM 图标加 `loading="lazy" decoding="async"`。收益小 |

### 移植状态（11-28，分支 `q/neurip-ui-review`）

上表各项均已移植，有两处按新页面调整：

- ETag 额外包含 Worker 写进页头的内容（个人页标题在 Worker 里，不在静态资源里），只改 Worker 也会让旧缓存失效。
- 气泡内边距只改手机上的列表气泡（`.msg.opts:not(.tstep)`）。有材料的人看不到 Knock 步骤（已收进 How it works），没有材料的人的 Knock 步骤保持原样。

本地验证（手机 375×812，系统语言中文）：页面不再请求外部 CDN；不支持分享面板时不预生成保存图，设置页框架在空闲时加载；连点两次“保存 LoRA”只出一张图，预览图和说明在一屏内；兜底图只画 INTEREST、TASTE、SKILLS、STACK，卡片上的 5 个 Intent 都没有画进去；设置页为英文，与聊天一致；IM 和 How it works 气泡与卡片左右对齐，无双重内边距；首页和个人页再次访问都返回 304、0 字节；`/vendor/*` 返回一年 immutable。测试：`node --test tests/deployment/neurip-page-carryover.test.mjs tests/deployment/neurip-page-revalidate.test.mjs`，以及 `npm run test:deployment`、`npm run test:web`。

## 不再适用（聊天里不再显示标签行）

- × 拆成独立按钮、触屏点按标签看出处、点按已划掉的标签恢复。
- 出处浮层在滚动时自动关闭、× 背景变淡。
- 手机上标签按类别单列排布。
- 卡片在浅色模式下的样式（`.ncard:not(.shot)` 一组）。新卡片用 `var(--ink)`，已跟随系统。

`data-t` 的点击逻辑和 `nr-drop` 仍在代码里，但聊天里看不到标签行，只剩“保存 LoRA”读取被划掉的项。整理入口改为“查看与整理”。按 `context.html` 的说明，设置页的 Knock 一步也用标签（点按看出处，× 移除），PR 115 的触屏交互改进可能适用于那里，尚未核对。

## 需要决定

1. **保存图是否跟随系统浅色/深色。** PR 115 按 11-27 的要求让主导出和兜底都跟随系统；`main` 之后的注释写的是“the saved badge keeps the purple card”。两者冲突，沿用前要确认。
2. **“保存 LoRA”保存的仍是旧的标签列表图**，与聊天里的 LoRA 动画不是同一个画面。要不要改成导出动画停住时的星图。

## 新页面的其他发现

- 桌面 1280×860：聊天区可见到 766px，动画说明文字在 705–782px，被输入框挡住下半；“查看与整理 / 保存 LoRA”在 790–843px，要滚动才看得到。卡片宽 520px，聊天区 878px。
- 手机：刚进页面时动画区约 1 秒是空白（约 460px 高）。
- 展开最后一项“Knock people”后，内容在可视区下方，不会自动滚入。
- 动画切换段落时，曾有一帧看到说明文字和来源标签（WHOEVER INVITED YOU · LINKEDIN …）重叠，之后未能复现，待复核。

## 沿用时的注意

- 第 3 类改动（改变用户看到的效果）按根目录 `AGENTS.md`：先给对比或只对模拟账号打开，用户说“上”再发。兜底图去掉 Intent 属于泄露修复，可按第 1 类处理。
- PR 115 的源码断言测试 `tests/deployment/neurip-card-touch.test.mjs` 大多针对已不显示的标签交互，不要整份搬回；ETag 测试可直接沿用。
