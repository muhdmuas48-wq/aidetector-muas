-- Skema pangkalan data Cloudflare D1 (SQLite).
-- Jalankan: npx wrangler d1 execute aidetector --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS scans (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at     TEXT    NOT NULL,
  title          TEXT    NOT NULL,
  content        TEXT    NOT NULL,
  ai_score       INTEGER NOT NULL,
  verdict        TEXT    NOT NULL,
  flagged_count  INTEGER NOT NULL,
  word_count     INTEGER NOT NULL,
  char_count     INTEGER NOT NULL,
  sentence_count INTEGER NOT NULL,
  metrics        TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS flagged_sentences (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id        INTEGER NOT NULL,
  sentence_index INTEGER NOT NULL,
  text           TEXT    NOT NULL,
  score          INTEGER NOT NULL,
  reason         TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_flagged_scan ON flagged_sentences(scan_id);