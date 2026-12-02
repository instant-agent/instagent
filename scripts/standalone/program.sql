-- Public programme tables from relink-relay/pool/pubctx_build.py.
CREATE TABLE IF NOT EXISTS source (id TEXT PRIMARY KEY, kind TEXT, url TEXT, fetched_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT,
  session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT,
  openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT,
  topic_area TEXT, topic TEXT, code_url TEXT, abstract TEXT, abstract_src TEXT, abstract_url TEXT, fulltext_url TEXT);
CREATE TABLE IF NOT EXISTS person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT,
  n_papers INTEGER, neurips_url TEXT, src TEXT);
CREATE TABLE IF NOT EXISTS authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT,
  PRIMARY KEY (paper_id, person_id));
CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT,
  when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT);
CREATE TABLE IF NOT EXISTS session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT,
  abstract TEXT, link TEXT, url TEXT, src TEXT, PRIMARY KEY (session_id, pos));
CREATE INDEX IF NOT EXISTS session_venue ON session(venue, start_utc);
CREATE INDEX IF NOT EXISTS authorship_person ON authorship(person_id);
CREATE INDEX IF NOT EXISTS paper_venue ON paper(venue, start_utc);
CREATE VIRTUAL TABLE IF NOT EXISTS paper_fts USING fts5(paper_id UNINDEXED, title, abstract, topic, authors, tokenize='porter unicode61 remove_diacritics 2');
CREATE VIRTUAL TABLE IF NOT EXISTS item_fts USING fts5(name, people, tokenize='porter unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS program_import (id INTEGER PRIMARY KEY CHECK(id = 1));
