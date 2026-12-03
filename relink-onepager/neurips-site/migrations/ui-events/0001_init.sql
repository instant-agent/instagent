-- One row per interaction. Kept 45 days; the daily scheduled task rolls them up and deletes older rows.
CREATE TABLE ui_events (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  rts    INTEGER NOT NULL,          -- server receive time, ms
  cts    INTEGER NOT NULL,          -- client event time, ms (dropped when more than a day off rts)
  site   TEXT    NOT NULL,          -- which site sent it
  env    TEXT    NOT NULL,          -- prod | test
  page   TEXT    NOT NULL,          -- page template: home | context | visit | … (never the real URL)
  ev     TEXT    NOT NULL,          -- event name from the registry (site/ui-map.js); ui.unmapped otherwise
  kind   TEXT    NOT NULL,          -- click | submit | toggle | change | swipe | key | unmapped
  tgt    TEXT,                      -- a target id the registry allows (a public handle, a channel key, …)
  props  TEXT,                      -- JSON with only the fields the registry declares, ≤ 512 bytes
  vid    TEXT    NOT NULL,          -- browser id
  sid    TEXT    NOT NULL,          -- session id (sessionStorage, renewed after 30 idle minutes)
  seq    INTEGER NOT NULL,          -- order within the session, for de-duplication
  host   TEXT,                      -- the handle subdomain the page belongs to (public); empty on www
  dev    TEXT,                      -- mobile | desktop
  cc     TEXT,                      -- request.cf.country
  lang   TEXT,                      -- zh | en
  ver    TEXT,                      -- page build version (short hash written by build.mjs)
  UNIQUE (sid, seq)                 -- a resent sendBeacon batch is ignored
);
CREATE INDEX ui_events_ev_rts  ON ui_events (ev, rts);
CREATE INDEX ui_events_rts     ON ui_events (rts);
CREATE INDEX ui_events_vid_rts ON ui_events (vid, rts);

-- Daily totals, kept long term.
CREATE TABLE ui_daily (
  day   TEXT NOT NULL,              -- YYYY-MM-DD (UTC)
  site  TEXT NOT NULL,
  env   TEXT NOT NULL,
  page  TEXT NOT NULL,
  ev    TEXT NOT NULL,
  n     INTEGER NOT NULL,           -- events
  users INTEGER NOT NULL,           -- distinct browsers
  PRIMARY KEY (day, site, env, page, ev)
);
