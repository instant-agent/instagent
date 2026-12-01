# neu.rip 本地前端开发（仅限本地，不部署）

## 快速上手：本地前端 + 测试环境后端

页面（HTML、脚本、样式）用你本地的代码，数据来自线上测试环境，用的是你自己在 neu.rip 上的登录。**页面上的操作都是真实的**：发 Knock、改设置都会写进测试环境。

前提：仓库放在普通目录（不要放 `/tmp`），不需要 Cloudflare 账号，也不需要任何密钥。以下命令都在仓库根目录执行。

### 1. 启动本地前端

```sh
npm ci --prefix bio/worker                                   # 第一次，装 wrangler
HOST=shaoxuan.neu.rip scripts/neurip-local/start-live.sh      # 换成你自己的地址；不填 HOST 就是 www.neu.rip
```

- 服务在 `http://localhost:8799`，按 `Ctrl+C` 停止。启动时会打印当前连接的后端和代表的地址。
- 可选环境变量：`HOST`（页面代表哪个地址）、`BACKEND`（`test` 是默认值，`prod` 连正式环境）、`PORT`（默认 8799）。
- 换地址或后端时，停掉后带新变量重新启动。改前端文件不需要重启。

### 2. 用 whistle 走真实地址（推荐，自动带上登录）

whistle 需要全局安装，用终端的 `w2` 命令开启和关闭：

```sh
npm install -g whistle                                       # 第一次
w2 ca                                                        # 第一次：把 whistle 根证书装进钥匙串并信任（会弹窗确认）
w2 start                                                     # 开启 whistle，代理端口 8899
w2 add scripts/neurip-local/whistle.rules.js --force         # 第一次，或规则文件有更新时：加载规则（规则集 neurip-local）
w2 proxy 8899                                                # 打开系统全局代理
```

然后在已经登录过的浏览器里打开 `https://你的地址.neu.rip`，页面就来自本地代码。也可以不开全局代理，只给一个浏览器设代理 `127.0.0.1:8899`，比如用 SwitchyOmega。

用完关闭，**先关代理，再停 whistle**，顺序反了会断网：

```sh
w2 proxy 0                                                   # 关闭系统全局代理
w2 stop                                                      # 停止 whistle
```

规则只拦截 `neu.rip`、`*.neu.rip`、`insta.gent`、`*.insta.gent`，其他网站原样转发。规则加载一次后会保存在 whistle 里，下次 `w2 start` 直接生效。本地前端没启动时，这些地址会打不开，关掉代理即可恢复访问线上真实站点。

### 3. 或者用 localhost，不需要代理

1. 在已经登录真实地址的浏览器里，打开开发者工具 → Network，点任意一个发往该网站的请求，复制整行 `Cookie` 请求头。
2. 打开 `http://localhost:8799/__local/session`，粘贴后点 “Use these”。

### 其他

**确认是否生效**：打开 `/__local/backend`，能看到当前连的是哪个后端、页面代表哪个地址、请求是否经过 whistle。

**改代码**：改 `relink-onepager/neurips-site/site/` 下的文件，刷新页面即可看到。

**这种方式做不到的**：`worker.js` 里数据接口（`/me`、`/api` 等）的改动，因为数据请求由线上站点处理。这类改动用下面的虚构数据环境（`start.sh`）调试，或者在 `.dev.vars` 里配好 `TESTENV_CODE` 后，让本地直接连测试后端。

**正式环境**：用 `BACKEND=prod` 启动，直连正式后端 `relink-relay`。需要 wrangler 登录项目账号，并且要有正式环境的会话（aie.and.bot、lab.and.bot 的登录）；neu.rip 的登录属于测试环境。

---

## Local stack with fictional data (`start.sh`)

The site Worker (`relink-onepager/neurips-site/worker.js`) and the relay (`relink-relay/live/index.js`) run in one
`wrangler dev --local` process. The site's `RELAY` and `STAGING` bindings both reach the local relay. All state lives in
`.state/` (Durable Objects, KV, D1). No remote bindings, no Cloudflare resources, no secrets. The data is fictional.

| file | what |
| --- | --- |
| `site.local.toml`, `site-entry.mjs` | The site served as `https://yusen.neu.rip`, with the same `NR_DEFAULT_ENV = "test"` path production uses. `POST /__local/seed` writes the fixture. `GET /__local/login` gives the browser a session that owns `yusen`. Browser requests to `/api/__local/*` are refused. |
| `relay.local.toml`, `relay-entry.mjs` | The relay with staging's flags (`CONN_SYNC`, `PERSON_LOG`, ...). `/__local/seed` and `/__local/session` answer only when `LOCAL_DEV = "on"`. |
| `fixture.mjs` | The fictional people, knocks, mutual threads, viewed log, and PC rows under the ids in `PROFILES.yusen`. |
| `start.sh`, `seed.mjs`, `reset.sh` | Start the stack and seed it once; seed alone; wipe state. |
| `verify.mjs`, `browser-check.mjs` | Checks over HTTP through the site port. The browser check uses headless Chrome with a throwaway profile. |

## Commands

Run these from the repository root.

```sh
scripts/neurip-local/start.sh            # start on :8797 and seed once (PORT=, INSPECTOR_PORT= to change)
scripts/neurip-local/start.sh --reset    # wipe .state/, start, seed again
node scripts/neurip-local/seed.mjs       # seed a running stack (does nothing if already seeded)
scripts/neurip-local/reset.sh            # wipe .state/ while the stack is stopped
node scripts/neurip-local/verify.mjs     # /me, /api/identity/session, /api/conn, /api/conn/thread, /api/viewed
SHOT=/tmp/mutual.png node scripts/neurip-local/browser-check.mjs http://localhost:8797
```

In the browser, open `http://localhost:8797/__local/login`. It sets `__Host-andbot_session` (Chrome accepts Secure
cookies on `http://localhost` and `http://127.0.0.1`) and redirects to `/`. Each visit makes a new session bound to
`yusen` through the relay's `attachWebOwner`.

The seed goes through the relay's own code paths:
- the directory goes through `_registry.registryEdit("upsert")`;
- the pairs go through `conn|a|b` `connKnock`, then `connSet(accept)`, `connSaid` and `connLine`, and `CONN_SYNC` writes both people's `cev|` logs;
- the viewed log goes through `self|yusen.plogAppend`.

The PC rows are written with SQL into the site's local D1.

## Against a real relay (`start-live.sh`)

The site and its pages run from this checkout; `/api` goes to a deployed relay. **Everything done on the page is real**,
as the signed-in person: a knock answered here is answered on that relay.

| `BACKEND` | backend | how |
| --- | --- | --- |
| `test` (default) | the test relay `relink-relay-staging`, what www.neu.rip and every `<handle>.neu.rip` use today | the data requests (`/api`, `/me`, `/pc`, `/d`, `/i`, `/t`, `/join`) go to the real site at the same address, which adds the test environment's code itself; nothing secret is needed here. With `TESTENV_CODE` in `.dev.vars`, the local site talks to the test relay directly instead |
| `prod` | the production relay `relink-relay` | directly; its `CONN_SYNC` is off, so Mutual answers `off` there, as it does in production |

The pages (`/`, `/context`, scripts, styles) are always this checkout's. Only the chosen backend is reachable; the other
relay answers 503. In `prod` mode the public context library is the real one (remote D1, read only; needs a wrangler
login on the project account). Invite opens stay local. `GET /__local/backend` says which backend, host and mode a
request got.

`TESTENV_CODE` is a Cloudflare secret shared by the neu.rip site, the aie site and both relays, and cannot be read
back. Changing it means changing all four at once, and neu.rip fails for everyone in between, so test mode does not
need it.

| file | what |
| --- | --- |
| `live.toml`, `live.remote.toml`, `live-entry.mjs` | The site with its data from the real site (`test`) or with `RELAY` replaced by HTTPS to the production relay (`prod`), as a service binding would reach it. `live.remote.toml` adds the real public context library for `prod` and for test with `TESTENV_CODE`. |
| `start-live.sh` | Starts it on :8799 (`PORT`, `INSPECTOR_PORT`, `HOST`, `BACKEND`). |
| `whistle.rules.js` | The rule set for a globally installed whistle (`npm install -g whistle`), loaded with `w2 add`. |

```sh
BACKEND=test scripts/neurip-local/start-live.sh       # or BACKEND=prod
HOST=yusen.neu.rip scripts/neurip-local/start-live.sh # a person's address
```

### On localhost

Start it for the address you want to be (`HOST=shaoxuan.neu.rip`, `www.neu.rip` by default), then sign in once:

1. in a browser signed in on that real address, open the developer tools → Network, click any request to the site and
   copy its whole `Cookie` request header;
2. open `http://localhost:8799/__local/session`, paste it, press "Use these".

Only the sign-in cookies are kept: the session (`__Host-andbot_session`), the invitation (`nr_inv`; on a person's
address this is what makes you its owner, so a session alone shows the visitor's page) and the test switch (`nr_env`,
`nr_tg`). The session value alone is also accepted. `?clear=1` forgets them. A session belongs to one relay: copy it from
a browser that uses the same one. neu.rip sessions are test-relay sessions; the production relay knows only sessions
from its own entries (aie.and.bot, lab.and.bot).

In `prod` mode the local site checks no invitation (it has no `INVITE_KEY`), so a person's address shows its owner's
card to anyone here; the relay still decides who you are.

### Through whistle (the real address, your real cookies)

whistle is installed globally and run with `w2` (see the quick start above for the commands): `w2 ca` once to trust
its root certificate, `w2 start`, `w2 add scripts/neurip-local/whistle.rules.js --force` once (the rule set
`neurip-local` is kept by whistle), then `w2 proxy 8899` for the system proxy or one browser pointed at `127.0.0.1:8899`.
Turn it off with `w2 proxy 0` first, then `w2 stop`.

The rules open HTTPS only for `neu.rip`, `*.neu.rip`, `insta.gent` and `*.insta.gent`, and send those requests to
:8799 with the real host in `x-local-host`; other sites pass through untouched. Open `https://www.neu.rip` in that
browser: the page is served from this checkout, with the cookies that browser already has. A different `PORT` for
`start-live.sh` needs `LIVE_PORT=<port> w2 add … --force` so the rules point at it.
