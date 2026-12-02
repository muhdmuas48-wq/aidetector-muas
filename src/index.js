'use strict';

/**
 * src/index.js
 * ============================================================================
 * Entry point Cloudflare Worker untuk AI Text Detector.
 *
 * Endpoint:
 *   POST   /api/analyze      - analisis teks & simpan ke D1
 *   GET    /api/history      - senarai semakan terdahulu
 *   GET    /api/scans/:id    - butiran laporan
 *   DELETE /api/scans/:id    - padam rekod
 *
 * Semua laluan lain dihidang sebagai fail statik dari public/ (binding ASSETS).
 * ============================================================================
 */

import analyzer from '../analyzer.js';
import db from './db.js';

const { analyzeText } = analyzer;
const { createScan, listScans, getScan, deleteScan } = db;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  try {
    // POST /api/analyze
    if (pathname === '/api/analyze' && method === 'POST') {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Body JSON tidak sah.' }, 400);
      }

      const text = (body && body.text) || '';
      if (!String(text).trim()) {
        return json({ error: 'Teks kosong. Sila masukkan teks untuk dianalisis.' }, 400);
      }

      const report = analyzeText(text);
      const id = await createScan(env, report, text);

      return json({ id, ...report }, 201);
    }

    // GET /api/history
    if (pathname === '/api/history' && method === 'GET') {
      return json({ scans: await listScans(env) });
    }

    // /api/scans/:id
    const match = pathname.match(/^\/api\/scans\/(\d+)$/);
    if (match) {
      const id = Number(match[1]);

      if (method === 'GET') {
        const scan = await getScan(env, id);
        if (!scan) return json({ error: 'Rekod tidak ditemui.' }, 404);
        return json(scan);
      }

      if (method === 'DELETE') {
        const ok = await deleteScan(env, id);
        if (!ok) return json({ error: 'Rekod tidak ditemui.' }, 404);
        return json({ ok: true });
      }

      return json({ error: 'Kaedah tidak dibenarkan.' }, 405);
    }

    return json({ error: 'Endpoint tidak ditemui.' }, 404);
  } catch (err) {
    console.error('[error]', err);
    return json({ error: 'Ralat pelayan dalaman.' }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }

    // Fail statik (index.html, style.css, app.js, dll.)
    return env.ASSETS.fetch(request);
  }
};