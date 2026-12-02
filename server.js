'use strict';

/**
 * server.js
 * ============================================================================
 * Pelayan Express untuk AI Text Detector.
 *
 * Endpoint:
 *   POST   /api/analyze      - analisis teks & simpan ke SQLite
 *   GET    /api/history      - senarai semakan terdahulu
 *   GET    /api/scans/:id    - butiran laporan
 *   DELETE /api/scans/:id    - padam rekod
 * ============================================================================
 */

const express = require('express');
const path = require('node:path');

const { analyzeText } = require('./analyzer');
const { createScan, listScans, getScan, deleteScan } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- POST /api/analyze ------------------------------------------------------
app.post('/api/analyze', (req, res, next) => {
  try {
    const text = (req.body && req.body.text) || '';
    if (!String(text).trim()) {
      return res.status(400).json({ error: 'Teks kosong. Sila masukkan teks untuk dianalisis.' });
    }

    const report = analyzeText(text);
    const id = createScan(report, text);

    res.status(201).json({ id, ...report });
  } catch (err) {
    next(err);
  }
});

// --- GET /api/history -------------------------------------------------------
app.get('/api/history', (req, res, next) => {
  try {
    res.json({ scans: listScans() });
  } catch (err) {
    next(err);
  }
});

// --- GET /api/scans/:id -----------------------------------------------------
app.get('/api/scans/:id', (req, res, next) => {
  try {
    const scan = getScan(Number(req.params.id));
    if (!scan) return res.status(404).json({ error: 'Rekod tidak ditemui.' });
    res.json(scan);
  } catch (err) {
    next(err);
  }
});

// --- DELETE /api/scans/:id --------------------------------------------------
app.delete('/api/scans/:id', (req, res, next) => {
  try {
    const ok = deleteScan(Number(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Rekod tidak ditemui.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- 404 & error handler ----------------------------------------------------
app.use((req, res) => res.status(404).json({ error: 'Endpoint tidak ditemui.' }));

app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ error: 'Ralat pelayan dalaman.' });
});

app.listen(PORT, () => {
  console.log(`AI Text Detector berjalan di http://localhost:${PORT}`);
});