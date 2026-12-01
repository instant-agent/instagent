-- resend-archive (11-30): our own copy of everything Resend knows about our mail, kept past Resend's retention.
-- Modelled on tabbit-mailer (outbox + email_event with source webhook/backfill + raw payload), as a separate database.
-- Filled by neurip-mail: the Resend webhook writes each event the moment it arrives; a cron every 10 minutes pages
-- GET /emails (needs a full-access key) and fills whatever the webhook missed. Bodies are not kept (they hold sign-in links).

-- 发送表: one row per email Resend accepted, ours or another project's on the same Resend team
CREATE TABLE IF NOT EXISTS email (
  resend_id     TEXT PRIMARY KEY,
  from_addr     TEXT,
  to_addr       TEXT,                -- first recipient, lower case
  to_all        TEXT,                -- JSON array when more than one
  cc TEXT, bcc TEXT, reply_to TEXT,
  subject       TEXT,
  created_at    TEXT,                -- Resend's time (ISO)
  tags          TEXT,                -- JSON {name: value} as sent (who, kind, variant, batch)
  source        TEXT,                -- neurip-mail = a row in neurip-mail.send; other = sent from elsewhere on the team
  send_id TEXT, batch TEXT, invitee_id TEXT, variant TEXT, test INTEGER,
  -- 状态 (materialised from email_event; the truth is email_event)
  status        TEXT,                -- sent | delivered | delayed | bounced | complained | failed | suppressed
  last_event    TEXT, last_event_at TEXT,
  delivered_at  TEXT,
  opened_at     TEXT, open_count  INTEGER NOT NULL DEFAULT 0,
  clicked_at    TEXT, click_count INTEGER NOT NULL DEFAULT 0,
  bounced_at    TEXT, bounce_type TEXT,
  complained_at TEXT, failed_at TEXT,
  first_seen    TEXT NOT NULL,       -- when we first stored it
  api_synced_at TEXT                 -- last time the Resend API was read for it
);
CREATE INDEX IF NOT EXISTS email_by_to ON email(to_addr);
CREATE INDEX IF NOT EXISTS email_by_time ON email(created_at);
CREATE INDEX IF NOT EXISTS email_by_batch ON email(batch, invitee_id);

-- 状态表: every status event, raw, never updated
CREATE TABLE IF NOT EXISTS email_event (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  resend_id  TEXT NOT NULL,
  email      TEXT,
  type       TEXT NOT NULL,          -- sent / delivered / delivery_delayed / opened / clicked / bounced / complained / failed / suppressed / received
  ts         TEXT NOT NULL,          -- when it happened (Resend's created_at; for api rows, when we saw last_event change)
  source     TEXT NOT NULL,          -- webhook | api | migrated
  svix_id    TEXT,
  payload    TEXT,                   -- the event's data object (≤4,000 chars), headers/html dropped
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS email_event_uniq ON email_event(resend_id, type, ts);
CREATE UNIQUE INDEX IF NOT EXISTS email_event_svix ON email_event(svix_id);
CREATE INDEX IF NOT EXISTS email_event_email ON email_event(email, ts);

-- 用户行为: what the person did after the mail, beyond Resend (neu.rip link opens, chat, confirm; unsubscribe; reply)
CREATE TABLE IF NOT EXISTS behavior (
  resend_id  TEXT NOT NULL,
  kind       TEXT NOT NULL,          -- mail_open | link_open | link_scan | chat | confirm | unsubscribe | reply
  email      TEXT,
  invitee_id TEXT,
  first_at   TEXT NOT NULL,
  last_at    TEXT,
  n          INTEGER NOT NULL DEFAULT 1,
  detail     TEXT,                   -- e.g. link kind (human / scanner), reply subject
  source     TEXT NOT NULL,          -- resend | neu.rip | unsubscribe-page | mail
  updated_at TEXT NOT NULL,
  PRIMARY KEY (resend_id, kind)
);
CREATE INDEX IF NOT EXISTS behavior_by_kind ON behavior(kind, first_at);

CREATE TABLE IF NOT EXISTS sync_state (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL);
