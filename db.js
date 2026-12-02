'use strict';

/**
 * db.js
 * ============================================================================
 * Lapisan penyimpanan SQLite menggunakan modul terbina dalam Node.js
 * (`node:sqlite`, stabil mulai Node 22.5+). Tiada pemasangan native diperlukan.
 *
 * Semua query menggunakan PREPARED STATEMENT (parameterized query) supaya
 * selamat daripada SQL injection.
 * ============================================================================
 */

const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const DB_PATH = path.join(__dirname, 'detector.sqlite');

const db = new DatabaseSync(DB_PATH);

// Auto-cipta jadual sekiranya belum wujud.
db.exec(`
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
    reason         TEXT    NOT NULL,
    FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_flagged_scan ON flagged_sentences(scan_id);
`);

// --- Prepared statements (dikompil sekali, digunakan berulang kali) ---------
const stmtInsertScan = db.prepare(`
  INSERT INTO scans
    (created_at, title, content, ai_score, verdict, flagged_count,
     word_count, char_count, sentence_count, metrics)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const stmtInsertFlagged = db.prepare(`
  INSERT INTO flagged_sentences (scan_id, sentence_index, text, score, reason)
  VALUES (?, ?, ?, ?, ?)
`);

const stmtListScans = db.prepare(`
  SELECT id, created_at, title, ai_score, verdict, flagged_count,
         word_count, char_count, sentence_count
  FROM scans
  ORDER BY id DESC
`);

const stmtGetScan = db.prepare(`SELECT * FROM scans WHERE id = ?`);
const stmtGetFlagged = db.prepare(`
  SELECT sentence_index, text, score, reason
  FROM flagged_sentences
  WHERE scan_id = ?
  ORDER BY sentence_index ASC
`);
const stmtDeleteScan = db.prepare(`DELETE FROM scans WHERE id = ?`);
const stmtDeleteFlagged = db.prepare(`DELETE FROM flagged_sentences WHERE scan_id = ?`);

// --- Fungsi awam -----------------------------------------------------------

/**
 * Simpan satu imbasan penuh (laporan + ayat ditanda) ke SQLite.
 * @param {{overall:object, sentences:Array}} report
 * @param {string} rawText
 * @returns {number} id imbasan baharu
 */
function createScan(report, rawText) {
  const { overall, sentences } = report;
  const m = overall.metrics;
  const createdAt = new Date().toISOString();
  const title = String(rawText).replace(/\s+/g, ' ').trim().slice(0, 70) || '(tanpa tajuk)';

  db.exec('BEGIN');
  try {
    const info = stmtInsertScan.run(
      createdAt,
      title,
      String(rawText),
      overall.aiScore,
      overall.verdict,
      overall.flaggedCount,
      m.wordCount,
      m.charCount,
      m.sentenceCount,
      JSON.stringify(m)
    );
    const scanId = Number(info.lastInsertRowid);

    for (const s of sentences) {
      if (s.flagged) {
        stmtInsertFlagged.run(scanId, s.index, s.text, s.score, s.reason);
      }
    }
    db.exec('COMMIT');
    return scanId;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Senarai ringkas semua imbasan (untuk panel sejarah). */
function listScans() {
  return stmtListScans.all();
}

/** Butiran penuh satu imbasan + ayat ditanda. */
function getScan(id) {
  const scan = stmtGetScan.get(id);
  if (!scan) return null;

  let metrics = {};
  try {
    metrics = JSON.parse(scan.metrics);
  } catch {
    metrics = {};
  }

  return {
    id: scan.id,
    createdAt: scan.created_at,
    title: scan.title,
    content: scan.content,
    overall: {
      aiScore: scan.ai_score,
      verdict: scan.verdict,
      flaggedCount: scan.flagged_count,
      metrics
    },
    sentences: stmtGetFlagged.all(id)
  };
}

/** Padam satu imbasan (termasuk ayat ditanda). */
function deleteScan(id) {
  db.exec('BEGIN');
  try {
    stmtDeleteFlagged.run(id);
    const info = stmtDeleteScan.run(id);
    db.exec('COMMIT');
    return Number(info.changes) > 0;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { db, createScan, listScans, getScan, deleteScan };