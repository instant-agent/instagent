# Relink 人才池进度：108 人上线，73 人达标

2026-10-07 · relink-relay（Cloudflare Worker，每人一个 Durable Object）

**结论先说：人数不是瓶颈了，个人上下文才是。** 108 位 NeurIPS 2026 作者已经全部验证、入库、能在 iMessage 里直接聊；但按「本人话语 ≥ 15k 字符」的标准，现在只有 73 人达标。差的那 35 人，大多不是人不行，是 X 深读和 LinkedIn 还没跑到他们。

## 现在的盘子

| | 人数 |
|---|---|
| 已验证并上线 | 108 |
| 本人话语 ≥ 15k 字符 | **73** |
| 有 X 回复（带上下文） | 57 |
| 有 LinkedIn | 35 |
| 本人话语中位数 | 23k 字符 |

身份验证一条没松：每个人都在 NeurIPS 2026 官方日程的作者名单里，社交账号必须有证据是本人（主页链接、bio 写同一机构、或发过这篇论文），光名字对上不算。

## 人从哪来？三个渠道，效率差很多

1. **X 公告反向漏斗**——搜「accepted to NeurIPS 2026」之类的帖子，再对官方作者名单。早期主力，后来基本搜干了。
2. **Bluesky 公告**——同样思路，量小，现在也搜干了。
3. **从日程正向找（这轮主力）**——从 9,242 篇论文里挑 agent / memory / context / 多智能体 / RSI 相关的第一作者，分批交给 subagent 去找主页和社交账号，再走同一套验证。每 120 人大概能出 10–20 个合格的。**这条路的好处是按主题找人**，不再依赖谁恰好发了中稿帖，所以新进来的人几乎都在 agent 方向上：SkillsBench、Agents' Last Exam、Memento No More、Dr. MAS、Meta^n（RSI）、AgentRoom……

日程里还有约 300 位主题相关的第一作者没搜过，够再补一轮。

## 个人上下文：论文只占 3.5%

每个人的材料按「谁的话」分三层，检索时权重不同：

- **self（本人原话）**：主页、CV、X 帖子和回复、Bluesky、博客、LinkedIn——讲「他怎么想」只用这层
- **lead（一作 / 自己的 repo）**：可以说「他提出了」
- **contrib（合作论文 / 别人的 repo）**：只能说「参与、第 k 作者、共 n 人」，检索降权 20%

新加的两条补充通道：

- **X 回复带上下文**：每条回复配上它在回谁、回的什么（fxtwitter 取父帖）。回复才是真实表达方式，所以优先拿。按互动数、长、短抽样，最多 80 条。
- **LinkedIn**：只读主页上链着的账号（身份确定），取头部信息、工作经历、本人发的帖。差异性信息很多——比如 Alireza 在 Google 的实习写的是 "Working on agents"，还有 Lowe's、伊朗 Sotoon 的经历，主页上都没有。

## Agent 表达：这轮修了什么

用户反馈「每个人 agent 的口吻没有注意他们个人风格」，确实——之前 voice 画像只在「有观点时」才用，大部分回答是同一个简历助手的口吻。改了四处：

1. **整段回答都用本人的语气**：prompt 里直接放 6 条本人原话做示范，emoji / 感叹号的频率也跟本人走
2. **路由不再改写用户原话**：之前「你的研究很有趣啊」被改成「介绍一下你的研究」，于是吐了一份简历
3. **闲聊回闲聊**：一句话进来就一两句话回去，不再每轮自我介绍
4. **iMessage 里去掉 [S4] 标记和链接卡片**

另外：找人不再限 3 个、不写正则规则，全交给模型按上下文判断（有多少合适就给多少）；多人对比问题会真的比较，而不是把几段介绍拼在一起。

## 卡在哪

**X 深读停了。** Tabbit 里新开的 tab 报 `debuggable: false`，X 页面滚动时脚本执行一律 35 秒超时。需要重启 Tabbit 浏览器再继续。

还没补的：约 30 人的 X 深读、约 25 人的 LinkedIn（新加入的 49 人）。

## 下一步

1. 重启 Tabbit → 跑完新人的 X 深读和 LinkedIn（无人值守 4–5 小时）
2. 按 15k 线裁剪，预计 90+ 达标；不够就再派一轮 subagent
3. 待定：主题核心的人（比如 agent memory 的 Haozhen Zhang、RSI 的 Zae Myung Kim）补完后仍略低于 15k，是破例保留还是一律按线走

## 代码在哪

- `relink-relay/src/` — Worker：`contact.ts`（模型路由）、`directory.ts`（找人）、`person.ts`（每人的 agent、voice、角色归属）
- `relink-relay/pool/` — 建池脚本：`xfunnel.py`（验证）、`enrich_pool.py`、`social_pool.py`、`tag_roles.py`、`merge_linkedin.py`、`pull_xdeep.py`、`reconcile.py`（并发 ingest 时目录 KV 会互相覆盖，用它补）、`xdeep.js`（Tabbit 里跑的 X 深读脚本）
- `relink-relay/pool/agents/` — 108 人的材料（已提交）
- 原始抓取数据和日志不进 git（见 `pool/.gitignore`），内容已经合进 `agents/`
