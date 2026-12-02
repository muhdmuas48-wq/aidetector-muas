'use strict';

/**
 * src/db.js
 * ============================================================================
 * Lapisan penyimpanan untuk Cloudflare Workers menggunakan D1 (SQLite).
 *
 * Semua query menggunakan prepared statement + bind (parameterized query).
 * `env.DB` ialah binding D1 yang ditakrifkan dalam wrangler.toml.
 * ============================================================================
 */

const INSERT_SCAN = `
  INSERT INTO scans
    (created_at, title, content, ai_score, verdict, flagged_count,
     word_count, char_count, sentence_count, metrics)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

const INSERT_FLAGGED = `
  INSERT INTO flagged_sentences (scan_id, sentence_index, text, score, reason)
  VALUES (?, ?, ?, ?, ?)
`;

const LIST_SCANS = `
  SELECT id, created_at, title, ai_score, verdict, flagged_count,
         word_count, char_count, sentence_count
  FROM scans
  ORDER BY id DESC
`;

const GET_SCAN = `SELECT * FROM scans WHERE id = ?`;
const GET_FLAGGED = `
  SELECT sentence_index, text, score, reason
  FROM flagged_sentences
  WHERE scan_id = ?
  ORDER BY sentence_index ASC
`;
const DELETE_SCAN = `DELETE FROM scans WHERE id = ?`;
const DELETE_FLAGGED = `DELETE FROM flagged_sentences WHERE scan_id = ?`;

/**
 * Simpan satu imbasan penuh ke D1.
 * @param {object} env   Persekitaran Worker (mengandungi binding DB)
 * @param {{overall:object, sentences:Array}} report
 * @param {string} rawText
 * @returns {Promise<number>} id imbasan baharu
 */
async function createScan(env, report, rawText) {
  const { overall, sentences } = report;
  const m = overall.metrics;
  const createdAt = new Date().toISOString();
  const title = String(rawText).replace(/\s+/g, ' ').trim().slice(0, 70) || '(tanpa tajuk)';

  // Masukkan rekod utama dahulu untuk memperoleh id.
  const result = await env.DB.prepare(INSERT_SCAN).bind(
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
  ).run();

  const scanId = Number(result.meta.last_row_id);

  // Kemudian masukkan ayat yang ditanda (dalam satu batch).
  const flagged = sentences.filter((s) => s.flagged);
  if (flagged.length) {
    const statements = flagged.map((s) =>
      env.DB.prepare(INSERT_FLAGGED).bind(scanId, s.index, s.text, s.score, s.reason)
    );
    await env.DB.batch(statements);
  }

  return scanId;
}

/** Senarai ringkas semua imbasan. */
async function listScans(env) {
  const { results } = await env.DB.prepare(LIST_SCANS).all();
  return results || [];
}

/** Butiran penuh satu imbasan + ayat ditanda. */
async function getScan(env, id) {
  const scan = await env.DB.prepare(GET_SCAN).bind(id).first();
  if (!scan) return null;

  let metrics = {};
  try {
    metrics = JSON.parse(scan.metrics);
  } catch {
    metrics = {};
  }

  const flagged = await env.DB.prepare(GET_FLAGGED).bind(id).all();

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
    sentences: flagged.results || []
  };
}

/** Padam satu imbasan (termasuk ayat ditanda). */
async function deleteScan(env, id) {
  const results = await env.DB.batch([
    env.DB.prepare(DELETE_FLAGGED).bind(id),
    env.DB.prepare(DELETE_SCAN).bind(id)
  ]);
  return Number(results[1].meta.changes) > 0;
}

module.exports = { createScan, listScans, getScan, deleteScan };