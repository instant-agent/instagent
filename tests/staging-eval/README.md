# staging 往返测试

用模拟账号（以及替身）在 staging 上按剧本跑多账号往返对话：A 找人、敲门 B，B 看到、接受，A 再问进展……同一个剧本可以一次铺到几十上百组账号。

入口：仓库 **Actions → [Staging eval](../../actions/workflows/staging-eval.yml)**。只想拿模拟号登录链接、以某人身份问一句、或新建测试号：见 [OPS.md](OPS.md)。第一次正式运行（11-26，2 组模拟号，敲门 → 等待 → 接受，10/10 通过）可以在 Actions 记录里看到。现有批量模拟号：`qa-sim-0001` … `qa-sim-0004`（数量见 `sims.json`）。

**密钥不发给任何人。** 测试都在 GitHub Actions 里跑，密钥只存在仓库的 `staging-eval` 环境里。你要做的只是写剧本、点运行、看结果。

---

## 1. 跑一次（3 分钟）

1. 打开仓库的 **Actions** → 左侧 **Staging eval** → 右上 **Run workflow**。
2. 填三项：
   - **action**：`run`
   - **scenario**：剧本文件路径，先用 `tests/staging-eval/scenarios/mutual-knock-accept.json`
   - **max_turns**：最多跑多少轮对话（每轮约 $0.2）。第一次填 `20`。
3. 点 **Run workflow**，等它变绿（一组约 1–2 分钟）。
4. 点进这次运行：
   - 页面上的 **Summary** 就是结果表：每一步通过了几组、中位耗时、失败的回复原文；
   - 底部 **Artifacts** 可以下载完整记录：每一步的回复、走的路径、判断层读成什么、找人用的条件。

**开跑前在协作群里说一声，或告诉发布负责人。** 跑的过程中如果有人发布 staging，状态会被重置，那段结果作废。工作流同一时间只跑一个，后点的会排队。

---

## 2. 写剧本

剧本是一个 JSON 文件，放在 `tests/staging-eval/scenarios/` 下，推到你自己的 `q/<主题>` 分支。运行时 **Use workflow from** 选你的分支，scenario 填你的文件路径。

最小的例子：两个人，一个敲门，一个接受。

```json
{
  "name": "敲门 → 接受",
  "node": "conn-test",
  "cast": [ { "A": "simconna", "B": "simconnb" } ],
  "script": [
    { "who": "A", "say": "Please knock @{B.handle}. Say I'd like to compare notes.", "expect": { "reply_any": ["Sent", "已送达"] } },
    { "wait": 8 },
    { "who": "B", "check": "conn", "peer": "A", "expect": { "badge": 1, "state": "wait" } },
    { "who": "B", "say": "Accept @{A.handle}'s request." },
    { "wait": 8 },
    { "who": "A", "check": "conn", "peer": "B", "expect": { "state": "open" } },
    { "who": "A", "say": "Did @{B.handle} accept?", "expect": { "reply_any": ["accepted", "接受"] } }
  ]
}
```

### 字段

| 字段 | 意思 |
|---|---|
| `name` | 结果页上的标题 |
| `node` | 对话所在节点：`neurips-2026`（真实网络）、`sim-lab`（全是模拟号的封闭节点）、`conn-test` |
| `cast` | 谁演哪个角色。每一项跑一遍剧本，写几项就跑几组。值是模拟号的 handle，或 `{"standin": "<真人 handle>"}`（见第 4 节） |
| `cast_from_pool` | 不想手写时，从模拟号池里自动配：`{"count": 50, "node": "sim-lab", "roles": {"A": "sim", "B": "sim"}}` 就是 50 组 A/B |
| `script` | 按顺序执行的步骤（见下表） |
| `max_turns` | 剧本自己的轮数上限，运行时填的 max_turns 会覆盖它 |

### 步骤

| 写法 | 做什么 |
|---|---|
| `{"who": "A", "say": "…"}` | A 发一句话。可以用 `{B.handle}`、`{B.name}` 引用别的角色 |
| `{"wait": 8}` | 等 8 秒，比如等对方那边状态刷新 |
| `{"who": "B", "check": "conn", "peer": "A"}` | 读 B 的 Mutual，看和 A 之间的状态 |
| `{"who": "A", "check": "viewed"}` | 读 A 的「看过的人」 |

同一个模拟号在一个 cast 里出现两次，比如 `{"A": "simdaniel", "A2": "simdaniel"}`，就是同一个人的两个会话（两台设备），用来测跨设备。

### 检查（expect）

每一步都可以加 `expect`，不满足就记为失败，并写明原因。

| 写法 | 通过条件 |
|---|---|
| `"reply_has": "xx"` 或 `["xx","yy"]` | 回复里都包含 |
| `"reply_any": ["xx","yy"]` | 回复里至少包含一个 |
| `"reply_not": "xx"` | 回复里不包含 |
| `"searched": true / false` | 这一轮跑了 / 没跑找人 |
| `"student": "no"` / `"yes"` / `null` | 找人时的学生条件 |
| `"city": "Sydney"` | 找人时的城市条件 |
| `"conflict": true` | 判断层认出和长期规则冲突 |
| `"exit_to": "find"` | 这一轮交给了谁（`find`、某个人的 handle、`neurips-agenda`…） |
| `"cards_kind": "play"` | 人物卡类型 |
| `"max_seconds": 30` | 这一轮不超过 30 秒 |
| `"http_error": 413` | 期望被拒，比如访客超长消息 |
| conn 的 `"badge": 1`、`"state": "wait"/"open"`、`"dir": "in"/"out"` | Mutual 里的角标和状态 |
| viewed 的 `"min": 3` | 「看过的人」至少几位 |

`scenarios/` 里有现成的例子可以照着改：
- `mutual-knock-accept.json`：敲门、接受；
- `standing-rule-two-sessions.json`：长期规则跨会话生效；
- `standin-graph.json`：以真人身份问关系；
- `many-pairs-template.json`：同一流程铺到很多组。

---

## 3. 几十上百个账号

### 3.1 先建模拟号（只需建一次）

1. 在 **Run workflow** 里选 **action** = `create-sims`，**sims_from** = `1`，**sims_to** = `100`。这会建出 `qa-sim-0001` … `qa-sim-0100`。
2. 跑完后，把 `sims.json` 里 `qa_sims.count` 改成 `100`，开 PR 合进去（走发布负责人）。之后所有人的剧本都能用这批账号。

这批账号是什么样的：
- **都放在封闭节点 `sim-lab` 里：** 真实用户搜不到、碰不到它们。
- **名字以 `qa-sim-` 开头，系统按前缀把它们当模拟号：** 它们的敲门、留言永远到不了真人，也不会出现在真人的推荐里。
- **每个人有不同的假身份：** 研究方向、职业阶段、参会城市、在找什么、业余爱好，按编号组合出来。

建号会让每个 bot 跑一遍自己的模型步骤，每个几美分。第一次建议先建 10 个看看。

每个模拟号都设成「敲门要等对方接受」（和真人默认一样），所以敲门 → 等待 → 接受的往返可以测。

### 3.2 一个剧本铺到很多组

```json
{
  "name": "100 组：找人 → 敲门 → 接受",
  "node": "sim-lab",
  "cast_from_pool": { "count": 50, "node": "sim-lab", "roles": { "A": "sim", "B": "sim" } },
  "script": [ … ]
}
```

- 100 个账号两两一组，最多 50 组。组数超过账号能配出的数量时，会自动减少，并在日志里说明。
- 同时最多跑 6 组（**parallel**），这是共享数据库的上限。同一个账号不会同时出现在两组里。
- 先估花费再跑：日志第一行会给出预计轮数和大约花费。达到 **max_turns** 就自动停，已经跑完的照样出结果。
- 每组跑之前会自动清空这些账号的对话状态，所以同一批账号可以反复用。

---

## 4. 扮演已导入的真人（替身）

在 cast 里写 `{"standin": "<handle>"}`，这个角色就以那位真人的身份说话。系统读他真实的资料、论文和关系图来回答。他发出的敲门、留言会走完整流程，但**只记录、不送达**，对方什么也收不到。

适合测：以真实身份问关系、问引荐、按真实身份推荐。

- 替身没有网页会话，所以不能做 `check: conn` / `viewed`。
- 不能用 `yipeng`（Peng 本人）。工具会直接拒绝。
- 两个真人之间的往返（A 敲门、B 接受）测不了，因为替身的动作不送达。往返请用模拟号。

---

## 5. 安全检查是自动的

每组跑完，工具会：
- 把这一组里所有敲门（包括模拟号之间的）在系统里撤回并清掉；
- 如果发现某个模拟号的敲门真的落到了真人的记录上，结果页顶部会标出 **LEAK**，这次运行记为失败（红色）。

看到 LEAK 时，马上告诉发布负责人和 networking。

---

## 6. 规矩

- **staging 就是线上：** neu.rip 的真实用户都在上面。只用模拟号和替身测，不要碰真人账号。
- **测试通过不等于上线：** 把结果页链接发给 Peng，由他决定。
- **staging 和生产用同一个模型**（Sonnet 5.5）：结果代表生产。
- **花费：** 每轮约 $0.2。大规模之前先用 2–3 组试跑剧本，确认检查写对了再铺开。

---

## 7. 常见问题

| 现象 | 处理 |
|---|---|
| 全部步骤报 `no session` | staging 正在发布，等几分钟再跑 |
| 回复里是 AIE Shanghai 的内容 | 剧本没写 `node`，或写错了 |
| 第一句很长的话被拒（413） | 刚认领的一分钟内偶尔会出现。记下时间，报给 context 窗口 |
| `xxx is not a sim` | cast 里写了不在 `sims.json` 里的 handle。真人请用 `{"standin": …}` |
| 两组结果互相串 | 不会出现：调度保证同一账号不同时跑两组。如果真遇到，请报告 |

---

## 管理员一次性设置

在仓库的 Settings → Environments 新建 `staging-eval`，加三个 secret：

- `STAGING_OPS_KEY`：staging 运维密钥
- `TESTENV_CODE`：测试环境码
- `NR_INVITE_KEY`：neu.rip 邀请签名密钥

可以在这个环境里设置「需要审批」，限定谁能跑。

本地也能跑（需要 Node 24，以及上面三个环境变量）：

```bash
node tests/staging-eval/run.mjs tests/staging-eval/scenarios/mutual-knock-accept.json --max-turns 20
```

在国内访问 workers.dev 需要加 `NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:7897`。
