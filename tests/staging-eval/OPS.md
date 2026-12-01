# 操作手册：staging（模拟号、扮演、建号）和生产（邀请真人）

两套入口，互不相通：

- **staging**：Actions → **Staging eval**，只碰模拟号和替身，随时可跑。
- **生产**：Actions → **Production ops**，给真人签正式邀请。只有名单上的人能运行，见文末[生产操作](#生产操作邀请真人进正式环境)。

## staging 操作（不需要密钥）

团队成员都可以用，**不需要任何密钥**。密钥只放在仓库 `staging-eval` 环境的 secrets 里，由 GitHub Actions 代为使用，运行的人看不到。只要你对仓库 instant-agent/Intercontext 有写权限。

入口：仓库 **Actions → Staging eval → Run workflow**（右上角），选 **action**，填对应几项，点运行。结果在这次运行的 **Summary** 页上。

| 想做什么 | action | 要填 |
|---|---|---|
| 拿一个模拟号的登录链接，自己在浏览器里当他聊 | `invite` | **handle**：命名模拟号；要从头开始就勾 **fresh** |
| 以某个人的身份说一句话，看回复 | `ask` | **handle**、**question** |
| 新建一批测试用户 | `create-sims` | **sims_from**、**sims_to** |
| 按剧本跑多账号往返（找人、敲门、接受……） | `run` | **scenario**、**max_turns** |

## invite：模拟号登录链接

可以拿链接的命名模拟号（`sims.json`）：`simmira`、`simkai`、`simdaniel`、`simsuyan`（在 neurips-2026），`simconna`、`simconnb`（在 conn-test）。

- 链接形如 `https://simkai.neu.rip/t/…`，打开后就是这个模拟号的 staging 会话。
- 同一个链接再打开是同一个会话。勾选 **fresh** 会换一台“新设备”，从头开始。
- 模拟号的敲门和留言只记录，不会送到真人。
- **真人的链接不在这里给**，要用 [生产操作](#生产操作邀请真人进正式环境)。qa-sim-* 的链接也不给，因为会暴露测试环境码，要找负责人。

## ask：以某人身份说一句

- **handle** 是模拟号（命名模拟号或 `qa-sim-0001` 这类），就以模拟号的身份说。
- **handle** 是已导入的真人，就是**替身**：系统读他真实的资料、论文和关系图来回答。他发出的敲门、留言会走完整流程，但**只记录、不送达**，对方什么也收不到。
- Summary 上会显示回复原文、推荐卡图片、走了哪条路径、耗时，以及有没有敲门。
- 每次约 $0.2。不能扮演 yipeng。

## create-sims：新增用户

建出 `qa-sim-<from>` … `qa-sim-<to>`，都是编造的人设，在封闭节点 `sim-lab` 里，真人看不到、也找不到他们。每次最多 300 个，每个几美分。建完把 `sims.json` 里 `qa_sims.count` 改成新的数量，推到你的 `q/` 分支。

真人账号**不在这里建**，用 [生产操作](#生产操作邀请真人进正式环境) 签邀请；对方打开后自己在生产上建 bot。生产上不建模拟号。

## run：剧本

见 [README.md](README.md)。

## 规矩

- staging 上有 neu.rip 的真实用户。只用模拟号和替身，不要拿真人账号测。
- 同一时间只跑一个，后点的会排队。有人发布 staging 时状态会重置，那段结果作废。开跑前在群里说一声。
- 不要把 Summary 里的模拟号链接贴到公开的地方。

## 生产操作：邀请真人进正式环境

入口：仓库 **Actions → Production ops → Run workflow**。这里签的是**正式环境**的邀请链接（`www.neu.rip/i/…`）：打开的人以这个身份进入生产，在生产上建自己的 bot。生产是干净的，只给真人用，不建模拟号、不做测试。

**只有名单上的人能运行。** 名单是仓库变量 `PROD_OPS_ACTORS`（GitHub 用户名，逗号分隔；没设时只有负责人 101Peng），在 Settings → Secrets and variables → Actions → Variables 里改。不在名单上的人点运行会直接失败；只能从 main 分支运行，改过的分支拿不到密钥。密钥只放在 `prod-ops` 环境的 secrets 里，运行的人看不到。

| 要邀请谁 | kind | value 填什么 | 链接 |
|---|---|---|---|
| 资料库里没有的人 | `guest` | 名字，如 `Ada Lovelace`（1–80 字） | `www.neu.rip/i/g…` |
| 有论文的作者 | `author` | 资料库里的数字 id（`/pc/person/<id>`） | `www.neu.rip/i/p…` |
| 没有论文的参会者 | `attendee` | `att:` 加 12 位十六进制 | `www.neu.rip/i/a…` |
| 已有自己地址的人 | `handle` | 他的 handle，如 `ada` | `ada.neu.rip/i/h…` |

- 结果在这次运行的 **Summary** 页上。仓库是私有的，只有团队看得到；链接**只发给本人**，不要贴到群里或公开的地方。
- 同一个链接再打开是同一个会话；勾选 **fresh** 会签一个新的，对方从头开始。
- `handle` 只用于在生产上已经有地址的人；新来的人用 `guest`，他们确认后再选自己的 handle。
- 不能签 `yipeng` 和网络自己的地址（www、api、ops 等）。
- 本地有密钥的负责人也可以直接用 `node relink-onepager/neurips-site/invite.mjs`（不加 `--test`），签出来的是同一种链接。
