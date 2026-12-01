# NeurIPS 社交抓取运行手册

第一批在 `andbot-join-staging` 读个人站、GitHub、Bluesky 和 Hugging Face，第二批在生产 `andbot-join` 读 X。LinkedIn 11-30 试跑时两条线都撞上登录墙，已暂停，见设计文档第 2 节。两边共用 D1 `instagent-neurips-private-rnd` 和 R2 `neurips-crawl`。生产使用已有的 A/B 登录。 [抓取设计](../../../docs/NEURIPS-SOCIAL-CRAWL.md) · [Join 接口](../../../andbot-join/README.md) · [D1 规则](../../../docs/NEURIPS-D1.md)

## 操作准备

- 从仓库根目录执行 `cd relink-relay/pool/social`。准备 Apple Silicon 上的 arm64 Node.js 22+、npm、ego lite 和可操作目标 Cloudflare 账户的 Wrangler 登录态。脚本在 `~` 调用 `arch -arm64 npx -y wrangler@4`。
- 两个 Worker 缺少 `GITHUB_TOKEN` 时，从安全环境提供 `GITHUB_TOKEN`，或准备 `gh auth token` 对应的 GitHub 登录。已有值会保留。生产 Join 读取 GitHub 时也使用此 token。
- `run.mjs` 默认使用 staging。`--env staging` 访问 `https://andbot-join-staging.luckily-app.workers.dev`，可由 `JOIN_STAGING_ORIGIN` 覆盖。`--env prod` 通过 `ego-browser nodejs` 访问 `https://api.and.bot` 的现有路由。两边分别读取 `~/.config/relink/join_reader_key_staging` 和 `~/.config/relink/join_reader_key_prod`，可用所选环境的 `READER_KEY` 或 `READER_KEY_FILE` 覆盖。

## 上线顺序

1. 由发布负责人合入并记录待发布 SHA，确认 staging hold 已解除。若 R2 桶或 D1 schema 尚未准备，先审阅 `sh setup.sh --resources-only`，经批准后再加 `--apply`。 [发布指南](../../../docs/DEPLOYMENT.md) · [发布队列](../../../docs/RELEASE-QUEUE.md)
2. 先发 staging，再发生产。核对两个 Worker 的部署版本、`CRAWL`、`PRIV` 和 `CRAWL_PLATFORMS`。生产沿用 `api.and.bot`，`workers_dev` 保持关闭。
3. 执行 `sh setup.sh` 审阅本地计划。预演包含三个建表及两个建索引的条件执行计划和两边的凭据准备。获准后运行 `sh setup.sh --apply --prepare-only`，补齐资源和缺失的 GitHub secret，并轮换两边的 `READER_KEY`。新值通过 stdin 上传并写入权限为 `600` 的本地文件，脚本只报告路径。轮换后请同步现有调用方。发生回滚时由发布负责人恢复相应 Worker 的稳定版本，保留 R2 和 D1 数据。

## 第一批 · Staging

先预演一个批次，随后用同一 run ID 和批大小继续。每批最多 20 人。

```sh
node run.mjs enqueue --env staging --run first500-1129 --batch 20 --batches 1
node run.mjs enqueue --env staging --run first500-1129 --batch 20 --batches 1 --apply
node run.mjs status --env staging --run first500-1129 --apply
node run.mjs enqueue --env staging --run first500-1129 --batch 20 --from-batch 2 --apply
```

## 第二批 · 生产

先确认本地 Tabbit reader 没有指向生产 A/B 使用的同一 LinkedIn 或 X 账号，再核对生产云端登录可用。首日由发布负责人为生产设置 `CRAWL_DAILY_OVERRIDE='{"linkedin":20,"x":20}'`，在入队前确认设置已生效。每站在 UTC 日内最多 20 次 crawl 导航，A/B 合计，LinkedIn 的资料页和动态页各计一次。观察两站无封号或账号异常后，再移除此限制，恢复常规额度。

使用独立 run ID，从首个 5 人批次开始，检查两站结果和失败原因，出现验证或 `rate_limited` 时立即停止后续入队。常规额度按站点和账号线计算，默认是站点日上限的 50%，可用 `READER_PACE` 中的 `crawlDaily` 调整。X 若无明确日上限，按 24 个小时额度折算。Join 有该站云端任务时，crawl 本轮让路。

```sh
node run.mjs enqueue --env prod --run first500-social-1129 --batch 5 --batches 1
node run.mjs enqueue --env prod --run first500-social-1129 --batch 5 --batches 1 --apply
node run.mjs status --env prod --run first500-social-1129 --apply
```

## X 官方 API（备用）

X 先用生产的 A/B 登录线读（见上面的第二批），遇到登录墙、验证、频繁限速，或额度跟不上时，再按下面的步骤打开 API（11-30，Qi："优先用现有的 cookie 进行爬取，如果后续有问题再开启付费 api 模式"）。开发者账号 Intercontext 已开通，充值页在控制台的 Billing → Credits。

1. 在 X Developer Console（console.x.com）为 App 充值，设好开支上限，取得 App 的 Bearer Token。
2. 由维护人写入两个 Worker：`wrangler secret put X_BEARER_TOKEN --name andbot-join`（staging 用 `andbot-join-staging`），值从 stdin 输入。
3. 再写 `X_SOURCE`，值为 `api`。写入后不用重新部署，删除这个 secret 即可关闭。
4. 每天轮询单独由 `X_POLL_DAYS` 控制，默认不设，即不轮询；由 Qi 决定何时开启（11-30："轮询任务不需要打开，添加开关，后面我来开启"）。开启时写入 `X_POLL_DAYS=7`，只对开启之后经 API 读成功的人生效；删掉这个 secret 就停止所有轮询。
   - 首批 31 人已经用登录线读完，不重读（11-30，Qi："不需要重读"），所以他们不会被轮询。
5. 打开 API 后，先用一个新 run ID 入队 5 人，检查 Workers Logs 中 `x_api.read` 的 `count`，以及有没有 `x_api.fallback`。出现 `credits`、`usage_capped` 时先处理 X 账户，期间读取自动回到浏览器线。开了轮询的话，第二天看 `status` 的 `polling` 和日志里的 `x_api.poll`。

## LinkedIn：经 Apify 读取（staging）

1. 确认 `andbot-join-staging` 上已有 `APIFY_TOKEN`，Apify 账户已经升级到付费套餐，并设好了每月用量上限。
2. 打开预爬取：写入 secret，不需要重新部署。
   - 单独跑 LinkedIn 写 `LINKEDIN_SOURCE=apify:<run_id>,<run_id>`：这些 run 只入队 LinkedIn，本地 feed 正在入队的其他 run 不受影响。
   - 全量写 `LINKEDIN_SOURCE=apify`：之后所有新入队的任务都会带上 LinkedIn，包括本地 feed 正在入队的 run 的后续批次。
3. 先用一个新 run ID 入队 5 人。下一轮 cron 会提交一个 Apify 批次，再下一轮取回结果。
   - 看 `status` 里 linkedin 的结果，以及日志中的 `linkedin_apify.started` 和 `linkedin_apify.run_failed`。
   - 在 Apify 控制台的 Runs 页面核对人数和费用。
4. 打开入驻：先把 `LINKEDIN_JOIN` 设成测试账号的联系方式（逗号分隔），走一遍入驻，确认没问题，Qi 说"上"之后再改成 `on`。
5. 关闭时删掉对应的 secret。已经提交的批次照常取回。

## LinkedIn 最近 30 天的帖子（staging）

1. 写 secret `LINKEDIN_POSTS_RUNS=<run_id>`，不需要重新部署。名单用 LinkedIn 主页已经抓成功的人。
2. 用 `feed.mjs` 按这个 run 入队。被点名的 run 只入队 `linkedin_posts`。
3. 30 天内没发帖的人记为 `ok` + `no_recent_posts`，不算失败，复跑也不会再抓。

## 解除网站暂停

登录线遇到限流后，两条线都会对该网站暂停（默认 12 小时）。要提前恢复：

```sh
curl -X POST -H "x-reader-key: $KEY" -H 'content-type: application/json' -d '{"site":"x"}' https://api.and.bot/join/api/reader/unpause
```

先用 `GET /join/api/reader/status` 的 `sitePauses` 看暂停到什么时候。解除后建议先只读少量账号确认没有再被限流；如果又被限流，会按 `READER_PAUSE_HOURS`（默认 12 小时）重新暂停。

## LinkedIn：第三方试测

`linkedin-probe.mjs` 把一组 LinkedIn `/in/` 地址交给一家数据服务，把各家的返回整理成同一格式，再统计送达率、可用率（除姓名外还有职位、简介、经历或帖子）、各字段填充率（含 about 是否完整、经历是否带描述）和错误码。原始记录和汇总写入 `out/`（已 gitignore），终端只打印计数。

| `--provider` | 服务 | key |
|---|---|---|
| `brightdata` | Bright Data LinkedIn Profiles Scraper，批量异步 | `BRIGHTDATA_API_KEY` 或 `~/.config/intercontext/brightdata-key` |
| `apify` | Apify 上的 HarvestAPI LinkedIn Profile Scraper（不用 cookie），异步 run | `APIFY_TOKEN` 或 `~/.config/intercontext/apify-key` |
| `enrichlayer` | Enrich Layer Person Profile v2，逐个请求 | `ENRICHLAYER_API_KEY` 或 `~/.config/intercontext/enrichlayer-key` |

key 文件权限设为 600。

```sh
node linkedin-probe.mjs --provider apify --file urls.txt --dry-run
node linkedin-probe.mjs --provider apify --file urls.txt --limit 50
node linkedin-probe.mjs --provider brightdata --snapshot sd_…
node linkedin-probe.mjs --provider brightdata --summarize out/brightdata-<id>.json
```

Bright Data 新账号刚开通时会返回 400 `Customer is not active`，几分钟后重试即可。Apify 免费账户每次运行最多 10 人，脚本默认按 `--batch 10` 分批，总共最多只能抓 200 个 profile，Enrich Layer 试用账户有 100 到 200 个额度，按额度用 `--limit` 控制人数。交给第三方的地址由 Qi 决定：先测公众人物，成员的地址要 Qi 同意后再送。

## 首批之后的受邀人（11-30）

名单从私有库生成，放在 `out/`（gitignore）：
- `roster-invitees-public-1130.json`：至少有一个已核验的主页、GitHub、Bluesky 或 HF 的人，共 11,785 人；
- `roster-invitees-x-1130.json`：有已核验 X 的人，共 1,546 人。

没有任何已核验来源的 8,573 人不入队。

- **长跑用 `feed.mjs`**（两边都适用）：队列里待处理的任务保持在 `--max-pending` 以内，进度记在 `out/feed-<run>.json`，中断后用同一条命令重启，会从记录的位置继续。
  - staging：抓完一轮立即开始下一轮，不等 5 分钟的 cron。各网站仍按自己的节奏读（每个主机、GitHub、Bluesky 每 20 秒一页）。
  - 生产：只负责入队，每 10 分钟看一次进度，读取由 cron 和 `CRAWL_DAILY_OVERRIDE` 的日上限控制。请求经 `ego-browser nodejs` 发出。
  - `--retry`（11-30，Qi："对于读取失败的，也记录一下，在整体任务完成后复跑一遍"）：整次 run 跑完后，把失败明细写到 `out/failed-<run>.json`（只有人、平台和原因）。原因是 `other`、`rate_limited`、`empty`、`login_required`、`dead_link` 的人，用 run `<run>-r1` 再跑一遍，只复跑一次；复跑的失败也记到 `out/failed-<run>-r1.json`。并入时每个平台取最近一次成功的 run，所以复跑失败也不会盖掉之前读到的内容。复跑时这个人的所有平台都会重读。
  ```sh
  nohup node feed.mjs --run invitees-pub-1130 --roster out/roster-invitees-public-1130.json --retry --apply >> out/feed-invitees-pub-1130.log 2>&1 &
  nohup node feed.mjs --env prod --run invitees-x-1130 --roster out/roster-invitees-x-1130.json --max-pending 2000 --retry --apply >> out/feed-invitees-x-1130.log 2>&1 &
  ```
- 生产 X 的日上限：11-30 从 60 提到 300（`{"linkedin":0,"x":300}`），观察没有登录墙和验证后再往上提。
- 两边都可以用 `run.mjs status --run <ID> --env <环境> --apply` 看进度。

## 进度与回滚

`enqueue` 回执的 `pending` 是当前 Worker 的全队列，`status` 的 `pending` 是当前 run。网络中断、409 或异常回执后，先用 `status` 核对进度，再按已收到的回执确定恢复点。`node run.mjs kick --env staging|prod --apply` 可手动触发所选环境的一轮，其中 `staging|prod` 填实际环境名。

停止抓取时先停止入队和手动触发，必要时由维护人使用已有的 `READER_PAUSE` 开关，并等待在途任务结束。该开关也暂停 Join 云端 reader。当前接口没有清队列功能。

当前 run 入队完毕且 `pending: 0` 后，运行 `node report.mjs --run-id <ID>` 只读查询远程 D1 并生成 `out/` 下的报告。核对名单覆盖率、各平台状态与近期正文统计。
