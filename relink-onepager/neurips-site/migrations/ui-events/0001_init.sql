-- 明细：一行一次点击。保留 45 天，由每日定时任务删除
CREATE TABLE ui_events (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  rts    INTEGER NOT NULL,          -- 服务端收到时间 ms
  cts    INTEGER NOT NULL,          -- 客户端点击时间 ms（与 rts 偏差 > 1 天的丢弃）
  site   TEXT    NOT NULL,          -- neurip | join | lab | aie | onepager | relay
  env    TEXT    NOT NULL,          -- prod | test（服务端从 nr_env 判断）
  page   TEXT    NOT NULL,          -- 页面模板：home | official | context | visit | join | review | …（不存真实 URL）
  ev     TEXT    NOT NULL,          -- 事件名，如 agenda.slot_click；未登记的为 ui.unmapped
  kind   TEXT    NOT NULL,          -- click | submit | toggle | change | swipe | key | unmapped
  tgt    TEXT,                      -- 登记表允许的目标 id：会议 id、论文 id、公开 handle、渠道 key …
  props  TEXT,                      -- JSON，只含登记表声明的字段，≤ 512 字节
  vid    TEXT    NOT NULL,          -- 浏览器 id（neu.rip 用 nr-web）
  sid    TEXT    NOT NULL,          -- 会话 id（sessionStorage，空闲 30 分钟换新）
  seq    INTEGER NOT NULL,          -- 会话内序号，用于去重和还原顺序
  inv    TEXT,                      -- sha256(nr_inv) 前 16 位 = invite_opens.tok
  host   TEXT,                      -- 页面所属的 handle 子域（公开），www 为空
  dev    TEXT,                      -- mobile | desktop
  cc     TEXT,                      -- request.cf.country
  lang   TEXT,                      -- zh | en
  ver    TEXT,                      -- 页面构建版本（build.mjs 写入的短哈希）
  UNIQUE (sid, seq)                 -- sendBeacon 重发时 INSERT OR IGNORE
);
CREATE INDEX ui_events_ev_rts  ON ui_events (ev, rts);
CREATE INDEX ui_events_rts     ON ui_events (rts);
CREATE INDEX ui_events_inv_rts ON ui_events (inv, rts);
CREATE INDEX ui_events_vid_rts ON ui_events (vid, rts);

-- 按天汇总：长期保留
CREATE TABLE ui_daily (
  day   TEXT NOT NULL,              -- YYYY-MM-DD（UTC）
  site  TEXT NOT NULL,
  env   TEXT NOT NULL,
  page  TEXT NOT NULL,
  ev    TEXT NOT NULL,
  n     INTEGER NOT NULL,           -- 次数
  users INTEGER NOT NULL,           -- 去重 vid
  invs  INTEGER NOT NULL,           -- 去重受邀者
  PRIMARY KEY (day, site, env, page, ev)
);
