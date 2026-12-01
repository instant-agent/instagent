-- neurip-mail (11-23): invite mail service for neu.rip
CREATE TABLE IF NOT EXISTS invitee (
  handle TEXT PRIMARY KEY,           -- <handle>.neu.rip
  call TEXT NOT NULL,                -- how the mail greets them (宇森, Tom)
  email TEXT NOT NULL,
  data TEXT NOT NULL,                -- JSON: focus, hero, note, alt, q, people, vibe[[kind,when,title,where]], prompts[]
  inviter TEXT,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS send (
  id TEXT PRIMARY KEY,               -- our id
  handle TEXT NOT NULL,
  email TEXT NOT NULL,
  test INTEGER NOT NULL DEFAULT 0,   -- 1 = a copy to the user, not counted in the daily cap
  token_id TEXT,                     -- the signed "who" part of the /t/ link (h<handle>.<4hex>), never the full token
  resend_id TEXT,
  subject TEXT,
  status TEXT NOT NULL,              -- queued | sent | delivered | delayed | bounced | complained | failed
  error TEXT,
  sent_at INTEGER NOT NULL,
  last_event_at INTEGER
);
CREATE INDEX IF NOT EXISTS send_by_resend ON send(resend_id);
CREATE INDEX IF NOT EXISTS send_by_time ON send(sent_at);
CREATE TABLE IF NOT EXISTS event (
  id TEXT PRIMARY KEY,               -- svix-id (dedupe)
  send_id TEXT,
  resend_id TEXT,
  type TEXT NOT NULL,
  at INTEGER NOT NULL,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS suppress (
  email TEXT PRIMARY KEY,
  reason TEXT NOT NULL,              -- unsubscribe | bounce | complaint | manual
  at INTEGER NOT NULL
);

ALTER TABLE send ADD COLUMN token_hash TEXT; -- 11-23 join key with neu.rip invite_opens
-- 11-30: batches (mailing) and per-send tracking: delivered, mail opened (Resend open tracking), link opened / first chat / confirmed (neu.rip invite_opens)
CREATE TABLE IF NOT EXISTS batch (
  id TEXT PRIMARY KEY,               -- first500-1129
  title TEXT, note TEXT,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mailing (
  batch TEXT NOT NULL,
  invitee_id TEXT NOT NULL,          -- the invite identity: p<author_id> | a<jobseeker_id> | h<handle> (= private-rnd invitee.invitee_id)
  name TEXT NOT NULL, call TEXT, email TEXT NOT NULL,
  grp TEXT, tier TEXT, venue TEXT,
  channel TEXT NOT NULL DEFAULT 'resend', -- resend | alimail (the user sends from their own mailbox)
  ctx TEXT,                          -- JSON: what context we hold (chars per source), for checking only
  content TEXT,                      -- JSON mail content (focus, hero, …); set = ready
  state TEXT NOT NULL DEFAULT 'listed', -- listed | ready | sent | skipped
  send_id TEXT, note TEXT,
  created INTEGER NOT NULL, updated INTEGER NOT NULL,
  PRIMARY KEY (batch, invitee_id)
);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
ALTER TABLE send ADD COLUMN batch TEXT;
ALTER TABLE send ADD COLUMN invitee_id TEXT;
ALTER TABLE send ADD COLUMN channel TEXT NOT NULL DEFAULT 'resend';
ALTER TABLE send ADD COLUMN variant TEXT;
ALTER TABLE send ADD COLUMN delivered_at INTEGER;
ALTER TABLE send ADD COLUMN mail_open_at INTEGER;
ALTER TABLE send ADD COLUMN mail_opens INTEGER;
ALTER TABLE send ADD COLUMN link_open_at INTEGER;
ALTER TABLE send ADD COLUMN link_opens INTEGER;
ALTER TABLE send ADD COLUMN link_scans INTEGER;
ALTER TABLE send ADD COLUMN link_kind TEXT;
ALTER TABLE send ADD COLUMN chat_at INTEGER;
ALTER TABLE send ADD COLUMN confirm_at INTEGER;
CREATE INDEX IF NOT EXISTS send_by_token ON send(token_hash);
CREATE INDEX IF NOT EXISTS mailing_by_send ON mailing(send_id);
-- 11-30: schedule (each person at 09:00–10:00 in their own time zone, by wave)
ALTER TABLE mailing ADD COLUMN tz TEXT;          -- IANA time zone of their institution
ALTER TABLE mailing ADD COLUMN wave INTEGER;     -- 1 = first sending day (weekends skipped)
ALTER TABLE mailing ADD COLUMN slot INTEGER;     -- minutes after 09:00 local (0–50)
ALTER TABLE mailing ADD COLUMN send_at INTEGER;  -- UTC ms, set by POST /admin/mailing/<batch>/schedule {start}
CREATE INDEX IF NOT EXISTS mailing_due ON mailing(state, send_at);
-- 11-30: who it is from (null = neu.rip; "neurips.bio" = Peng <yipeng@neurips.bio>, key RESEND_KEY_BIO)
ALTER TABLE mailing ADD COLUMN sender TEXT;
-- 11-30: the short address each mail carries (mail.neu.rip/<8>), forwarding to the signed /t/ link; clicks counted
CREATE TABLE IF NOT EXISTS short (code TEXT PRIMARY KEY, link TEXT NOT NULL, token_hash TEXT, created INTEGER NOT NULL, clicks INTEGER NOT NULL DEFAULT 0, first_click INTEGER, last_click INTEGER);
CREATE INDEX IF NOT EXISTS short_by_token ON short(token_hash);
