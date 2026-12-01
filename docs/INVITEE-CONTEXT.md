# 受邀人预建上下文：数据设计

状态：第一版已实现（2026-11-29，分支 `q/invitee-context-design`），功能开关关闭，未部署；实施情况见第 12 节。本文给出 NeurIPS 2026 潜在受邀人的数据设计：发出邀请前，先用已获取的资料为每位潜在受邀人建好上下文；对方接受邀请、打开页面时，名字、机构、LoRA 标签、资料列表和联系方式都已经填好，由本人确认或修改。

数字为 2026-11-28 / 29 的只读计数，以当时的线上库为准。本文不含任何个人数据样例。

## 1. 已定决策

| # | 问题 | 决定 |
| --- | --- | --- |
| 1 | 范围 | 有邮箱的论文作者，加上招聘门户名单里有邮箱的人；两边按邮箱合并为同一个受邀人 |
| 2 | 预建到哪一层 | 所有人只预建卡片（名字、机构、LoRA 标签、资料列表、联系方式候选）；接受邀请时再建成 bot，或认领已有的预建 bot |
| 3 | 接受前对别人可见吗 | 不可见。预建内容只给本人看；接受后才进目录、参与匹配 |
| 4 | "接受"怎么算 | 本人在设置页 Node 一步点"确认"。只打开链接不算，链接可能被转发 |
| 5 | 默认填充哪个邮箱 | 邀请发到的那个排第一，其余作为候选；本人点"是我的"才算确认 |
| 6 | 默认开关 | 所有个人联系方式（本人资料里写出的、外部收集到的）一律默认 `ask`，在设置页单独成一组（用户 11-29："个人联系方式都默认 问我，分开"，取代 11-28 的 `agent`）；资料链接默认 `agent`；"邀请你的人写的"默认 `ask` |
| 7 | 重新抓取会不会覆盖本人修改 | 接受前可以随时重建；接受后预建内容不再自动覆盖，新发现只作为候选让本人确认 |
| 8 | 一人多个编号 | 以邮箱为准合并；拿不准的不自动合并，列入人工核对 |
| 9 | 新表放哪 | 含联系方式的表（`invitee`、`contact_candidate` 等）放私有库 `instagent-neurips-private-rnd`，只由新的联系方式服务读取（第 11 节）；公开页面数据放公开库 |

私有库因此保留，不删除：它从"不绑定任何 Worker 的备份库"变成"只绑定联系方式服务的受邀人库"。旧表 `attendee`、`contact_email`、`author_contact` 在读取方切换后按第 5 节退役。

## 2. 现状

### 2.1 数据分布

| 数据 | 位置 | 数量 | 说明 |
| --- | --- | --- | --- |
| 作者 | `instagent-neurips-public-context.person` | 37,210 | 公开日程中的全部作者 |
| 作者联系方式 | `instagent-neurips-private-rnd.author_contact` | 37,218 行，15,754 人有邮箱 | 按 `author_id` 一人一行；`emails`、`email_sources` 是拼接文本 |
| 招聘门户名单 | `neurip-search-rd.jobseeker` | 7,114 人，7,092 人有邮箱 | 编号为邮箱 SHA-1 前 12 位；2,656 人对上 `author_id`，4,692 人有 CV |
| 参会名单（旧） | `instagent-neurips-private-rnd.attendee` | 2,981 | 编号规则与 `jobseeker` 相同，其中 2,977 人已在 `jobseeker` 中 |
| CV 结构化内容 | `neurip-search-rd.cv` | 4,681 | 头衔、现职、教育、经历、技能等 |
| CV 中的电话 | `neurip-search-rd.cv_phone` | 2,352 行（2,178 人） | 含 E.164 格式 |
| 按姓名的联系方式 | `neurip-search-rd.contact` | 14,167 | 按姓名合并，955 行与他人重名 |
| 社交账号 | `neurip-search-rd.social` | 2,215 | 公开主页上的粉丝数和核实方式 |
| 周边活动 | `neurip-search-rd.side_event` / `side_event_person` / `event_person_link` | 121 / 577 / 37 | 公开 Luma 页面 |
| 页面卡片 | `instagent-neurips-public-context.person_draft` | 604 | 108 个演示学者（`agents/`）、167 个参会者（`cv:`）、329 个作者（`relay:`） |
| 预建 bot | Relay `PersonAgent`，记录在 `progress_cv.prebuilt_handle` | 4,639 | `relink-relay/pool/cv_prebuild.py` 按 CV 建，未认领 |

### 2.2 已有链路

- **邀请身份**：`relink-onepager/neurips-site/invite.mjs` 生成签名链接，身份为 `p<author_id>`、`a<12 位编号>`、`g<名字>` 或 `h<handle>`。`worker.js` 的 `inviteOf` 校验签名。
- **卡片**：`/me` 从 `person_draft` 读这个人的 `facets`（六个维度、`who`、`events`、`near`），在设置页和对话页显示。卡片由 `relink-relay/pool/cv_drafts.py` 生成。
- **认领 bot**：`worker.js` 的 `botOf` / `codeInv` 用 `person_draft.src` 找到 handle，经 `AGENT_VOUCH_KEY` 告诉 Relay 这个 bot 属于当前访客。
- **逐条授权**（PR #196）：`relink-relay/live/context/share.js` 与 `PersonAgent` 的 `share`、`share_ok`、`share_req`、`held_src` 表。每条资料和每条联系方式按地址（`shareKeyOf` / `contactKey`）有一个模式：`agent`（agent 逐次判断）或 `ask`（本人同意后才给某人）。本人资料里出现的联系方式由 `contactItems()` 解析，存在 `contacts:v1`。设置页通过 `POST /api/self` 的 `share`、`share_answer`、`share_list` 读写。

### 2.3 缺口

1. 有卡片的只有 604 人，潜在受邀人约 2 万；现有卡片只用了 CV 和少量主页。
2. `botOf` / `codeInv` 只认 `agents/` 和 `cv:` 两种 `src`，329 个 `relay:<handle>` 卡片的主人打开链接后看得到卡片，但接不上自己的预建 bot。
3. 没有记录受邀状态的地方：打开链接只写 cookie，并在 `neurips-invite-opens` 中按链接摘要记一次打开。
4. 联系方式只来自本人资料（`contacts:v1`）。爬取、门户、CV 中的邮箱和电话进不了本人的页面。
5. 同一个人的编号分散在 `author_id`、`att:`/求职者编号、`cv_id`、预建 handle、`side_event_person.person_key`、`social.person_id` 中，没有统一的对应表。

## 3. 总体流程

```mermaid
flowchart LR
  SRC["作者库 · 招聘门户 · CV · 主页 · 社交 · 周边活动"] --> RES["身份合并<br/>invitee"]
  RES --> CAND["联系方式候选<br/>contact_candidate"]
  RES --> CARD["预建卡片<br/>person_draft"]
  CARD --> INV["发出邀请<br/>status = invited"]
  INV --> OPEN["打开链接<br/>status = opened"]
  OPEN --> ACC["Node 一步确认<br/>status = accepted"]
  ACC --> PA["本人 PersonAgent<br/>资料 · 联系方式 · 授权模式"]
  CAND --> PA
```

1. **合并**：由作者联系方式与招聘门户名单生成 `invitee`，输出合并报告（自动合并数、冲突数、待人工核对清单）。
2. **预建**：为每个 `invitee` 生成卡片和联系方式候选；输入资料变化时按 `input_sig` 重建。
3. **邀请**：发送时写 `invited_at` 和邀请邮箱。
4. **打开**：首次以有效链接打开时写 `opened_at`。
5. **接受**：本人确认后，把卡片建成 bot（或认领已有预建 bot），写入 PersonAgent，`invitee.status` 改为 `accepted`、`person_draft.status` 改为 `adopted`。
6. **之后**：预建流程只再写 `origin = prebuilt` 且本人未改过的内容；新发现进候选。社交材料库在接受时固定待并入清单，冲突项与接受后的新材料目前记为跳过。 [社交材料并入](NEURIPS-SOCIAL-CRAWL.md#6-接受邀请时方案-b)

## 4. 数据设计

### 4.1 `invitee`（新表，D1，含联系方式）

一行一位潜在受邀人，是整个流程的主键。

```sql
CREATE TABLE invitee (
  invitee_id    TEXT PRIMARY KEY,  -- 稳定编号，用于邀请链接
  author_ids    TEXT,              -- JSON 数组，合并后可能有多个
  jobseeker_id  TEXT,              -- 与旧 attendee 的 att: 编号同规则
  cv_id         TEXT,
  name          TEXT,
  institution   TEXT,
  ror_id        TEXT,
  venue         TEXT,              -- 参会城市
  student       TEXT,
  presenting    TEXT,
  job_seeking   INTEGER,           -- 只有本人可见
  invite_email  TEXT,              -- 邀请发到的邮箱
  status        TEXT NOT NULL,     -- prepared / invited / opened / accepted / declined / bounced
  handle        TEXT,              -- 一次性绑定的 bot，或已有的预建 bot
  card_version  INTEGER,
  merge_note    TEXT,              -- 合并依据或待核原因
  prepared_at TEXT, invited_at TEXT, opened_at TEXT, accepted_at TEXT, updated_at TEXT
);
CREATE INDEX invitee_status ON invitee (status);
CREATE INDEX invitee_handle ON invitee (handle);
```

- `invitee_id` 的规则：有作者编号的人沿用 `p<author_id>`（多个时取最小值），只在门户名单上的人沿用 `a<jobseeker_id>`。这样已经发出的邀请链接仍能对应。
- `status` 只按顺序前进；`declined`、`bounced` 可由人工改回。

### 4.2 `contact_candidate`（新表，D1，含联系方式）

替代 `author_contact.emails`、`attendee.email`、`jobseeker.email`、`cv_phone` 和 `contact` 的拼接或按姓名存储方式，一行一个值。

```sql
CREATE TABLE contact_candidate (
  invitee_id        TEXT NOT NULL,
  kind              TEXT NOT NULL,  -- email / phone / wechat / whatsapp
  value             TEXT NOT NULL,  -- 邮箱小写；电话为 E.164
  source            TEXT NOT NULL,  -- arxiv_pdf / openreview_pdf / latex / homepage / portal / cv
  confidence        TEXT,           -- verified / likely
  is_invite_target  INTEGER DEFAULT 0,
  seen_at           TEXT,
  PRIMARY KEY (invitee_id, kind, value, source)
);
```

- 只接收能挂到某个 `invitee_id` 的记录。`neurip-search-rd.contact` 中只按姓名对上的行不导入，它的来源都能从带编号的数据重新得到（见第 5 节）。
- 键与 PersonAgent 的 `contactKey(kind, value)` 规则一致，写入 PersonAgent 时不需要再换算。

### 4.3 `person_draft`（扩展，D1）

只加列，旧读取方照常工作。

| 新列 | 内容 |
| --- | --- |
| `invitee_id` | 对应受邀人 |
| `version` | 卡片版本 |
| `input_sig` | 输入资料的摘要，资料变化才重建 |
| `builder` | 生成脚本与模型 |
| `sources` | JSON：资料列表，每条含 url、标题、站点、默认模式 |
| `status` | `draft` / `adopted` |
| `adopted_at` | 接受时间 |

`src` 统一写成 `agents/<handle>.json` 或 `cv:<handle>`，不再写 `relay:<handle>`；或者让 `botOf` / `codeInv` 同时认 `relay:`。两者择一，解决第 2.3 节第 2 条。

卡片不写邮箱或电话。卡片只引用 `contact_candidate`，页面需要时按本人身份读取。

### 4.4 公开数据

| 变更 | 来源 | 说明 |
| --- | --- | --- |
| 新增 `side_event`、`side_event_person` | `neurip-search-rd` | 以后替代旧的 `event`（35 行，是 `side_event` 的子集）；`event` 暂不删除，neurip-search 的 `PUBLIC_TABLES` 还在用 |
| 新增 `event_person_link` | `neurip-search-rd` | 只收对上作者的记录，去掉 `jobseeker_id`、`cv_id` 两列：谁在求职名单上只有本人可见 |
| 新增 `social` | `neurip-search-rd.social` | 原样复制公开主页上的粉丝数和核实方式。原设计是并入 `link` 的新列，但 `social` 的大部分账号不在 `link` 里，并入要改写这张线上表，所以改为单独一张表 |

复制脚本：`relink-relay/pool/pubctx_from_search.mjs`。每张表先写进 `<表名>__new`，写完用一条语句整表替换，读取方不会读到写了一半的表。

### 4.5 PersonAgent（接受后，本人的数据）

沿用 PR #196 的授权机制，不另建授权表。

**联系方式预置**：`contacts:v1` 由本人资料重新解析，资料变化时整体重算，所以外部来源的联系方式要分开存，在 `contactItems()` 中合并：

```sql
CREATE TABLE IF NOT EXISTS contact_seed (
  key        TEXT PRIMARY KEY,  -- contactKey(kind, value)
  kind       TEXT, value TEXT,
  origin     TEXT,              -- invite / crawl / portal / cv
  status     TEXT,              -- candidate / confirmed / rejected
  is_primary INTEGER DEFAULT 0,
  at         TEXT
);
```

- `contactItems()` 返回资料解析项加上 `status <> 'rejected'` 的预置项；`setShare` 允许的地址同步包含预置项。
- `rejected` 保留，重新预建时不再加回同一个值。
- 运维删除预置项用 `DELETE /admin/contact-seed/:handle`（管理密钥），请求体 `{"status":"rejected"}` 或 `{"keys":[…]}`，只返回删除和剩余的条数。删掉 `rejected` 行后，同一个值下次预建会重新出现，所以只在私有库里对应的候选也已删除时使用（例如清理测试数据）。本人资料里也有的联系方式保留其开放设置，只来自外部的条目连同 `share`、`share_ok`、`share_req` 一起删除。
- 默认模式：所有联系方式默认 `ask`（`share.js` 的 `contactDefault`），本人自己改过的保持原样。对应决定第 6 条。
- 本人看到的显示规则：`candidate` 打码，点击后显示全文并可选"是我的 / 不是我的"。

**来源标记**：`contact_seed.origin` 和资料索引 `sourceIndex` 每条加 `origin`（`prebuilt` / `owner`）。预建流程只替换 `origin = prebuilt` 且本人没改过模式或内容的项。

**接受时写入**：卡片 `sources` → `addSources`（带 `origin = prebuilt`）；`contact_candidate` → `contact_seed`（邀请邮箱 `is_primary = 1`）；各项默认模式按上面的规则，不写入 `share` 表，由 `defaultMode` 推出，以便本人未改过的项以后能随规则调整。

## 5. `neurip-search-rd` 并入清单

| 表 | 处理 | 去向 |
| --- | --- | --- |
| `jobseeker` | 并入 | 邮箱 → `contact_candidate`（`source = portal`）；其余字段 → `invitee` |
| `cv` | 只作预建输入，不进线上 | 生成卡片时遵守 `cv_drafts.py` 的规则：不取邮箱、电话、成绩、签证、薪资、求职状态，除非本人公开主页上写过 |
| `cv_phone` | 并入 | `contact_candidate`（`kind = phone`，`source = cv`） |
| `contact` | 不直接并入 | 门户邮箱已在 `jobseeker`；论文邮箱以较新的 `author_contact` 为准；CV 邮箱按 `cv_id` 重新解析；主页来源（858 条）按 `author_id` 补抓 |
| `social` | 并入 | `link` 新列 |
| `side_event`、`side_event_person`、`event_person_link` | 并入 | 见第 4.4 节 |
| `js_paper` | 不并入 | 可由 `authorship` 重算 |
| `person`、`paper`、`authorship`、`session`、`session_item`、`link`、`org` | 不并入 | 本来就是公开库的副本 |
| `viewer`、`usage`、`seen`、`ask_log` | 不并入 | search 自己的运营记录 |

旧表退役：`attendee`、`contact_email`（私有库）和 `neurip-search-rd.contact`，在所有读取方切换后先备份再删除。

## 6. 读取方改动

| 位置 | 现状 | 改为 |
| --- | --- | --- |
| `relink-onepager/neurips-site/worker.js` `botOf`、`codeInv` | 只认 `agents/`、`cv:` | 读 `invitee.handle`，或兼容 `relay:` |
| `relink-onepager/neurips-site/worker.js` `/me` | 不返回联系方式 | 访客是本人时返回打码后的候选与确认状态 |
| `relink-relay/live/public-context.js` | 四类查询查公开库的 `attendee`，表已不存在，错误被吞掉 | 查 `invitee` 中可公开的字段 |
| `relink-relay/live/agenda.js` `findEmail` | 查已迁走的 `contact_email`，按姓名 | 查 `contact_candidate`，并只返回对方设为可给的值 |
| `neurip-search/worker.js` | `RD_TABLES` 含 `attendee`，表结构说明写着可读邮箱列 | 改为新表，更新提示词中的表结构 |
| `relink-relay/pool/pubctx_attendees.py` | 说明里教人带邮箱列用 `--file` 导入公开库 | 已停用（11-29）：运行即退出，导入公开库的说明已删除；参会人改由 `invitee` 生成流程进私有库 |

## 7. 数据使用规则

- 门户与 CV 的数据只用于给本人预填。给别人一律按授权模式，联系方式默认 `ask`。
- 求职状态、电话默认只有本人可见。
- 卡片、日志、提示词和样例中不出现邮箱、电话原文。
- 一个邮箱只能属于一个 `invitee`；冲突进人工核对，不自动拆分或合并。

## 8. 上线与兼容

- **类别**：第 3 类（新的数据流程）。先离线生成，挑测试账号走完"邀请 → 打开 → 确认 → 自动填好"，开关为 `sims`；用户说"上"后先 staging 再生产。
- **导入方式**：只用分批 `wrangler d1 execute --command`。`--file` 导入会暂停整个库，线上 Worker 正在读。`neurip-search/build_rd.py`、`build_contact.py` 等现有脚本需要相应改写。
- **单一写入方**：每张新表只有一个生成脚本。`neurip-search-rd` 的每日副本改为从新表单向复制，或改由 search 直接读新表，避免两个任务互相覆盖。
- **旧数据**：`person_draft` 只加列；`PersonAgent` 新表用 `CREATE TABLE IF NOT EXISTS`；`contactItems()` 读不到 `contact_seed` 时行为与现在一致。回滚到旧代码时新列、新表闲置，不影响读取。
- **备份**：改写 `person_draft`、退役旧表前，备份受影响的行；读不到旧数据时让操作失败，不写空值。

## 9. 相关的现有问题

不属于本设计，但实现时会碰到：

1. `relink-relay/live/public-context.js` 与 `neurip-search/worker.js` 查询已迁走的 `attendee`，结果静默为空（自 11-24 起）。（11-29 已修：公开库重新发布不含邮箱的 `attendee`，来自求职名单，见 [NeurIPS D1 表清单](NEURIPS-D1.md)）
2. `agenda.js` 的 `findEmail` 查已迁走的 `contact_email`，按姓名发信无法找到地址。（11-29 已修：按姓名在目录中找到对方，只用对方给发件人的地址；没有时向对方发授权申请）
3. 设置页把授权模式在服务器不可用时退回存在 `localStorage` 的 `nr-share`，对话页用同一个键存位置共享开关（`'on'` / `'off'`），两者互相覆盖。（11-29 已修：设置页改用 `nr-share-items`，旧数据迁移一次）
4. `dim_node` / `dim_edge` 没有写入脚本在仓库中。（仍未解决，已记入 [NeurIPS D1 表清单](NEURIPS-D1.md)）

## 10. 验证

- 合并：在本地 CSV 上跑合并，核对作者数、门户人数、合并数与冲突数，抽查冲突清单。
- 预建：虚构人员的资料生成卡片，确认卡片中没有邮箱、电话原文，`input_sig` 不变时不重建。
- 接受：本地 Worker 用测试邀请链接走完整流程，断言 `invitee.status`、`person_draft.status`、PersonAgent `contact_seed` 与 `share_list` 的最终状态；本人与访客分别检查可见内容。
- 兼容：旧版本页面读扩展后的 `person_draft`；旧 PersonAgent 读不到 `contact_seed` 时的行为。

## 11. 读取与展示邮箱

邮箱只在私有库和本人的 PersonAgent 里。私有库只在"接受邀请之前，本人看自己的候选"时用到；接受之后，确认过的联系方式在本人的 PersonAgent 里，给别人展示走 PR #196 的授权机制。

### 11.1 联系方式服务

`relink-onepager/neurips-contacts/`，Worker 名 `instagent-neurips-contacts`：

- 唯一绑定私有库的 Worker。没有路由、没有 workers.dev 地址，直接访问返回 404；只通过服务绑定（`CONTACTS`，entrypoint `Contacts`）给 neu.rip 调用。
- 方法每次只针对一个受邀人，没有搜索和列表：

| 方法 | 作用 |
| --- | --- |
| `candidatesFor(id)` | 候选联系方式，邮箱打码，附来源、是否邀请邮箱、本人的回答。每条用不透明的 `ref`（键的 SHA-256 前 16 位）标识，不返回键，因为键里含有原值 |
| `reveal(id, ref)` | 一条的完整值，记一次访问（只记操作，不记值） |
| `decide(id, ref, yes)` | 本人回答"是我的 / 不是我的"，存在 `contact_decision` |
| `opened(id)` / `accept(id)` | 状态只往前走：prepared → invited → opened → accepted |
| `seedFor(id)` | 接受之后才返回完整值，交给本人的 agent |
| `bindHandle(id, handle)` | 一次性绑定受邀人与 bot，拒绝两个方向的冲突 |
| `seeded(id, handle)` | 记录成功交付，沿用同一绑定规则 |

- `id` 是邀请链接里的身份：作者为 `p<author_id>`，门户与参会人为 `a<12 位编号>`。合并后的作者编号、并到作者身上的门户编号都能找到同一个人。

### 11.2 接受之前：本人看自己的候选

1. neu.rip 的 `/me` 在邀请校验通过、身份是 `p` 或 `a` 时，调 `candidatesFor`，把打码的候选放进返回值的 `invitee` 字段；第一次看到时记为 opened。
2. 设置页 Context 一步显示这些候选：打码的值、来源、"邀请发到这里"。点"显示"调 `POST /api/invitee/reveal` 看全文；"是我的 / 不是"调 `POST /api/invitee/decide`。
3. 三个接口只接受本站页面发起的请求（同源 Origin、`x-andbot-request: 1`、JSON），只操作这个浏览器所持邀请对应的人，返回 `cache-control: private, no-store`，不转发给 Relay。

### 11.3 接受时：交给本人的 agent

1. 本人在 Node 一步点"确认"，页面调 `POST /api/invitee/accept`。
2. neu.rip 调 `accept`，再用 `botOf` 找到这个人的 bot；有 bot 就调 `seedFor`，以 `AGENT_VOUCH_KEY` 担保身份调 Relay 的 `POST /contact-seed/<handle>`（浏览器在测试环境时走 staging Relay 并带 `x-testenv`），发送前验证 `bindHandle`，成功后调 `seeded`。
3. 接受时还没有 bot 的人，等之后 `/me` 发现他已经有 bot，再补交一次。
4. Relay 把它们写进 PersonAgent 的 `contact_seed`：新条目加入；本人已经回答过的条目保持原样；本人否认过的不再出现。

### 11.4 接受之后：别人怎么看到

- 所有联系方式默认 `ask`，不论来自本人资料还是 `contact_seed`（用户 11-29）；本人可以逐条改成 `agent`。
- `contact_seed` 里还没确认的（candidate）永远不给别人，即使本人放开了模式。
- 别人在对话里问时，确认过、且对这位提问者放开的条目，会以 `[contact]` 一段进入回答的上下文；`ask` 模式的条目，走已有的申请流程：生成 `share_req`，本人在设置页或对话里点"给"，写入 `share_ok`，并通知提问者。
- 本人问自己的 agent 时，能看到全部，未确认的标为 candidate。
- 设置页上，交给 agent 之后的联系方式显示在 Relay 的授权列表里，未确认的仍带"这是你的吗？"，回答经 `/api/self` 的 `contact_confirm` 写回。

### 11.5 还没做的

- 个人页 `<handle>.neu.rip` 对访客只显示兴趣、技能、技术栈。"访客已登录且 `share_ok` 有他时显示邮箱、其他人看到打码加'请求联系方式'按钮"还没做。
- 没有"所有人可见"的模式（`SHARE_MODES` 只有 `agent`、`ask`）。要不要加 `public`，由产品决定。

## 12. 实施状态（2026-11-29）

### 12.1 已完成

| 部分 | 位置 | 说明 |
| --- | --- | --- |
| 受邀人生成 | `relink-relay/pool/invitee_build.mjs` | fetch / build / schema / load 四步；输出在 `relink-relay/pool/invitee/`（已加入 `.gitignore`） |
| 私有库数据 | `instagent-neurips-private-rnd` | 已建 `invitee`、`contact_candidate`、`contact_decision`、`contact_access` 和索引；已写入 20,858 位受邀人（作者 16,939，只在门户名单上的 3,919）、30,431 条候选（邮箱 28,182 条、CV 电话 2,249 条；一个值有几个来源就有几行），全部为 `prepared` |
| 合并报告 | `relink-relay/pool/invitee/out/report.json` | 9 对同名作者合并；6 处冲突未自动处理：4 个邮箱被不同名字的作者共用、1 个门户邮箱已属于另一人、1 人有两条门户记录；5 位作者因邮箱全部冲突而没有生成 |
| 联系方式服务 | `relink-onepager/neurips-contacts/` | 新 Worker，已加入 `scripts/cloudflare/targets.json`，排在 `instagent-neurips-agent` 之前 |
| Relay | `context/share.js`、`context/person-agent.js`、`context/contact-routes.js`、`index.js` | `contact_seed` 表、`seedContacts`、`contactConfirm`、`contactsShared`、默认模式、回答上下文；`POST /contact-seed/:handle`（担保鉴权）；`/self` 的 `contact_confirm` |
| neu.rip | `relink-onepager/neurips-site/invitee.js`、`worker.js`、`wrangler.toml`、`site/context.html` | `/me` 的 `invitee`、`/api/invitee/*`、`CONTACTS` 绑定、设置页候选与确认、Node 确认即接受；`botOf` / `codeInv` 认 `relay:<handle>` |
| search | `neurip-search/worker.js` | R&D 白名单与表说明去掉已不存在的 `attendee` |
| 公开数据 | `instagent-neurips-public-context` | 已写入 `side_event` 121、`side_event_person` 577、`event_person_link` 27、`social` 2,215 |

顺带修复：设置页 `shareLoad` 调用了不存在的全局 `again()`，读到授权列表后抛错不重绘，改为 `repaintKeep()`。

### 12.2 开关与上线

- neu.rip：`INVITEE_CONTACTS` 未设时关闭；设为 `sims` 只对 `INVITEE_TEST_IDS` 列出的受邀人开放；设为 `on` 对所有受邀人开放。wrangler 配置未写这两个变量（`keep_vars`），部署本身不改变任何人看到的内容。
- 上线顺序：发布负责人按正常流程发布（新 Worker 先于站点）。部署后先在 staging 用测试邀请链接、`sims` 走一遍，用户说"上"后再设为 `on`。
- neurip-search 不在发布清单里，`worker.js` 的改动需要单独部署。

### 12.3 未做 / 待决定

1. **大规模预建卡片**：2 万人的 LoRA 卡片需要逐人调用模型（`cv_drafts.py` 的做法），按每人数千 token 估算，总成本在数百美元量级，需要用户确认预算后再跑。现在接受邀请时，没有卡片的人只预填联系方式。
2. 接受时还没有 bot 的人，建 bot 的流程沿用现有对话入口，本次没改。
3. 第 9 节的现有问题：`public-context.js` 的参会人查询（用户 11-28 说"先不修"）、`agenda.js` 的 `findEmail`（改为查本人 PersonAgent 的授权联系方式，需要按姓名找到 handle，另做）、`nr-share` 键名冲突、`dim_*` 来源。
4. 旧表退役、`event` 表删除：等读取方切换后再做，删除前备份。
5. 第 11.5 节：访客页面显示邮箱与 `public` 模式。

### 12.4 合并后的修复（2026-11-29）

PR #223 合并后复查发现，另开 PR 修复：

| 问题 | 修复 |
| --- | --- |
| 首次发布失败：发布工具不负责创建新 Worker（`release.mjs` 预检报 "Existing Worker not found"），`main` 的所有发布都被挡住 | 已用 `main` 的代码手动部署一次 `instagent-neurips-contacts`，之后的发布恢复正常。以后新增发布目标，合并前先手动部署一次 |
| 摘要、人设、语气、人物卡、身份读资料原文，正文里的联系方式可能进入所有人可见的内容 | `PersonAgent.pubRows` 读这些内容时，遮掉对所有人设为 `ask` 的联系方式；本人改了联系方式的开关后，这几份缓存作废重写。修复前已生成的缓存在资料或开关下次变化时重写 |
| 开关关着时 `/me` 也会多查一次 bot | `inviteeForMe` 只在需要交给 bot 时才查 |
| 联系方式服务缺 `nodejs_als` 兼容开关，与其他 Worker 不一致 | 已补上 |
| 没有地方记录"已发出邀请" | `invitee_build.mjs invited <ids>` 或 `invited --file <invite.mjs 输出>`：把 `prepared` 改为 `invited` 并记时间，合并后的编号也能找到 |

### 12.5 自有地址的受邀人（2026-11-29）

用自己地址受邀的人（`profiles.js`，`<handle>.neu.rip`，邀请身份 `h<handle>`）也能预填：

- 联系方式服务认 `h<handle>`：先找编号为 `h<handle>` 的受邀人，再找 `handle` 列等于它的受邀人。
- `/me` 对 `h` 身份也带上候选；接受时 `botOf` 直接取这个 handle。
- 准备数据：`invitee_build.mjs own <handle> --as <p<id>|a<12 位>>` 把 handle 写到已有的作者或门户受邀人旁边；不是作者也不在门户名单上的，用 `own <handle> --email <邮箱> [--email …]` 单独建一条，来源记为 `invite`，第一个邮箱是邀请邮箱。
- `invited` 命令也认 `h<handle>`。

### 12.6 人工裁定（2026-11-29）

自动合并处理不了的情况，记在本地的 `relink-relay/pool/invitee/overrides.json`（不进 git），`invitee_build.mjs build` 会读它，重建时保留这些裁定：

- `same_person`：几条作者记录是同一个人，例如 Mao Nishino 的两条作者记录（`possible_same` 也标了），连同他的门户记录合成 `p557730`。
- `multi_portal`：一个人有多条门户记录，指定主记录，其余记录的邮箱保留为候选、空缺字段由其余记录补上。例如 Yiliu Wang，主记录是关联了作者的那条。
- `exclude_authors`：不生成受邀人的作者记录（目前为空）。

邮箱被不同名字的作者共用的 4 处，按用户决定继续不用这些邮箱；6 位作者里只有 Anthony Widjaja Lin 有自己独有的邮箱，保留。

`load` 会清理重建后已不存在的受邀人和候选行（例如并进别人的 `p563942`），但只清理仍处于 `prepared` 的人；已邀请、已打开、已接受的人一律不动。用自有地址受邀的 `h<handle>`（由 `own` 命令写入，不来自生成）也不会被清理。
