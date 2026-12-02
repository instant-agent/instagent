CREATE TABLE IF NOT EXISTS person_social_text (
  source_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL,
  url TEXT,
  text TEXT,
  text_ref TEXT,
  sha256 TEXT,
  chars INTEGER,
  posted_at TEXT,
  fetched_at TEXT NOT NULL,
  verified TEXT,
  origin TEXT DEFAULT 'prebuilt',
  run_id TEXT NOT NULL,
  PRIMARY KEY (source_id, run_id)
);
CREATE INDEX IF NOT EXISTS pst_person ON person_social_text (person_id, run_id);

CREATE TABLE IF NOT EXISTS person_social_image (
  person_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL,
  url TEXT,
  r2_key TEXT NOT NULL,
  mime TEXT,
  w INTEGER,
  h INTEGER,
  bytes INTEGER,
  how TEXT,
  is_primary INTEGER DEFAULT 0,
  fetched_at TEXT NOT NULL,
  verified TEXT,
  run_id TEXT NOT NULL,
  PRIMARY KEY (person_id, sha256, run_id)
);

-- person_social_status.reason is no_source for a skipped platform without a verified link (design section 7).
-- No comments inside statements: setup.sh flattens each statement onto one line for wrangler --command.
CREATE TABLE IF NOT EXISTS person_social_status (
  person_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  url TEXT,
  state TEXT NOT NULL,
  reason TEXT,
  chars INTEGER,
  latest_at TEXT,
  run_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (person_id, platform, run_id)
);
CREATE INDEX IF NOT EXISTS pss_run ON person_social_status (run_id);
