# i.and.bot 线上改动：允许 Peng & Bot 评价别人的研究（2026-10-12 已上线）

## 背景
i.and.bot 是 Cloudflare Pages 项目 `yi-peng-bio`。直接上传部署，生产分支 `main`，没有 Functions，线上只有一个 `index.html`。它的源码不在这台机器上，这次以线上版本为底改的。

这个页面在浏览器里带着自己的 `SYSTEM_PROMPT`（Peng & Bot 人设）。中心网络调用 `api.and.bot/ask` 时，通过 `endpoint.system_from` 读的就是这段提示词。

## 改了什么（只有这 4 处）
1. SCOPE 新增一条：别人请 Peng 评价其他人的研究时（比如网络里的研究者，"用你的上下文复利框架看看这两位的研究区别"），属于话题范围。结合 Peng 自己的上下文和框架作答，分清哪些出自对方资料、哪些是 Peng 的看法，不编造对方的事实。
2. 话题外的那条，"第三方技术分析"改为"不是在问 Peng 怎么看的第三方技术分析"。
3. 顶部邮箱：Cloudflare 自动改写过的写法还原成原文。上线后 Cloudflare 会再次改写。
4. 删掉 Cloudflare 注入的邮箱解码脚本。上线后它会自动重新注入。

## 文件
- `index.before.html`：改之前的线上版本，原样下载，用于回滚
- `site/index.html`：改之后的版本，就是这次部署的内容
- `deploy.sh`：把 `site/` 部署到 yi-peng-bio 的生产环境（`wrangler pages deploy`）

## 验证
- 线上页面里有新增的那条规则；邮箱照常被 Cloudflare 处理。
- 中心网络重新读到的提示词是 6856 字。问 yipeng"用上下文复利看 Jiachen 和 Jiacheng 的区别"，它会作答，不再以"不聊第三方"婉拒。

## 注意
另一台机器上如果还有 i.and.bot 的源码，下次从那里部署前，先把这 4 处同步过去，否则会被覆盖回旧版。
