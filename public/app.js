'use strict';

/* ==========================================================================
   app.js — logik frontend AI Text Detector
   ========================================================================== */

const $ = (id) => document.getElementById(id);

const els = {
  text: $('textInput'),
  file: $('fileInput'),
  fileLabel: $('fileLabel'),
  wordCount: $('wordCount'),
  charCount: $('charCount'),
  analyzeBtn: $('analyzeBtn'),
  clearBtn: $('clearBtn'),
  inputError: $('inputError'),
  reportEmpty: $('reportEmpty'),
  reportBody: $('reportBody'),
  reportMeta: $('reportMeta'),
  scoreRing: $('scoreRing'),
  scoreValue: $('scoreValue'),
  verdict: $('verdict'),
  flaggedSummary: $('flaggedSummary'),
  metricsGrid: $('metricsGrid'),
  flaggedList: $('flaggedList'),
  flaggedEmpty: $('flaggedEmpty'),
  flaggedCount: $('flaggedCount'),
  historyList: $('historyList'),
  historyEmpty: $('historyEmpty'),
  refreshHistory: $('refreshHistory')
};

let currentScanId = null;

/* ---------- Kiraan masa nyata ---------- */
function updateCounters() {
  const text = els.text.value;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  els.wordCount.textContent = words;
  els.charCount.textContent = text.length;
}

els.text.addEventListener('input', updateCounters);

/* ---------- Muat naik fail .txt ---------- */
els.file.addEventListener('change', () => {
  const file = els.file.files && els.file.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    els.text.value = String(reader.result || '');
    els.fileLabel.textContent = file.name;
    updateCounters();
  };
  reader.readAsText(file);
});

/* ---------- Analisis ---------- */
els.analyzeBtn.addEventListener('click', async () => {
  const text = els.text.value.trim();
  els.inputError.hidden = true;

  if (!text) {
    els.inputError.textContent = 'Sila masukkan teks terlebih dahulu.';
    els.inputError.hidden = false;
    return;
  }

  els.analyzeBtn.disabled = true;
  els.analyzeBtn.textContent = 'Menganalisis...';

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ralat analisis.');

    currentScanId = data.id;
    renderReport(data);
    await loadHistory();
  } catch (err) {
    els.inputError.textContent = err.message;
    els.inputError.hidden = false;
  } finally {
    els.analyzeBtn.disabled = false;
    els.analyzeBtn.textContent = 'Analisis Teks';
  }
});

/* ---------- Kosongkan ---------- */
els.clearBtn.addEventListener('click', () => {
  els.text.value = '';
  els.file.value = '';
  els.fileLabel.textContent = '';
  els.inputError.hidden = true;
  currentScanId = null;
  updateCounters();
  els.reportBody.hidden = true;
  els.reportEmpty.hidden = false;
  els.reportMeta.textContent = '';
});

/* ---------- Render laporan ---------- */
function scoreClass(score) {
  if (score >= 70) return 'high';
  if (score >= 45) return 'med';
  return 'low';
}

function scoreColor(score) {
  if (score >= 70) return '#d64545';
  if (score >= 45) return '#e08a1e';
  return '#2e9e5b';
}

function renderReport(data) {
  const { overall } = data;
  const m = overall.metrics || {};

  els.reportEmpty.hidden = true;
  els.reportBody.hidden = false;
  els.reportMeta.textContent = data.id ? `#${data.id}` : '';

  // Ring skor
  const score = overall.aiScore ?? 0;
  els.scoreRing.style.setProperty('--pct', score);
  els.scoreRing.style.setProperty('--ringColor', scoreColor(score));
  els.scoreValue.textContent = score;
  els.verdict.textContent = overall.verdict || '—';
  els.flaggedSummary.textContent =
    `${overall.flaggedCount ?? 0} ayat ditandakan daripada ${m.sentenceCount ?? 0} ayat keseluruhan.`;

  // Grid metrik
  const metrics = [
    ['Perkataan', m.wordCount, 'Jumlah perkataan'],
    ['Aksara', m.charCount, 'Jumlah aksara'],
    ['Ayat', m.sentenceCount, `${m.paragraphCount ?? 0} perenggan`],
    ['Purata Panjang Ayat', m.avgSentenceLength, 'perkataan / ayat'],
    ['Sisihan Piawai', m.stdevSentenceLength, 'variasi panjang ayat'],
    ['Burstiness', m.burstiness, 'stdev ÷ purata'],
    ['Kepelbagaian Kosa Kata', m.lexicalDiversity, `${m.uniqueWords ?? 0} perkataan unik`],
    ['Frasa Transisi', m.transitionHits, 'frasa transisi / klise umum'],
    ['Klise', m.clicheHits, 'ungkapan klise']
  ];

  els.metricsGrid.innerHTML = '';
  for (const [label, value, hint] of metrics) {
    const div = document.createElement('div');
    div.className = 'metric';

    const l = document.createElement('div');
    l.className = 'm-label';
    l.textContent = label;

    const v = document.createElement('div');
    v.className = 'm-value';
    v.textContent = value ?? 0;

    const h = document.createElement('div');
    h.className = 'm-hint';
    h.textContent = hint;

    div.append(l, v, h);
    els.metricsGrid.appendChild(div);
  }

  // Senarai ayat ditandakan
  const flagged = (data.sentences || []).filter((s) => s.flagged || s.score >= 60);
  els.flaggedCount.textContent = flagged.length;
  els.flaggedList.innerHTML = '';
  els.flaggedEmpty.hidden = flagged.length > 0;

  for (const s of flagged) {
    const li = document.createElement('li');
    li.className = `flag-${scoreClass(s.score)}`;

    const top = document.createElement('div');
    top.className = 'f-top';

    const idx = document.createElement('span');
    idx.className = 'f-reason';
    idx.textContent = `Ayat ${(s.sentence_index ?? s.index ?? 0) + 1}`;

    const sc = document.createElement('span');
    sc.className = 'f-score';
    sc.style.color = scoreColor(s.score);
    sc.textContent = `${s.score}% AI`;

    top.append(idx, sc);

    const txt = document.createElement('p');
    txt.className = 'f-text';
    txt.textContent = s.text;

    const rsn = document.createElement('div');
    rsn.className = 'f-reason';
    rsn.textContent = s.reason || '';

    li.append(top, txt, rsn);
    els.flaggedList.appendChild(li);
  }
}

/* ---------- Sejarah ---------- */
async function loadHistory() {
  try {
    const res = await fetch('/api/history');
    const data = await res.json();
    const scans = data.scans || [];

    els.historyList.innerHTML = '';
    els.historyEmpty.hidden = scans.length > 0;

    for (const scan of scans) {
      const card = document.createElement('div');
      card.className = 'history-card';

      const title = document.createElement('div');
      title.className = 'h-title';
      title.textContent = scan.title;

      const meta = document.createElement('div');
      meta.className = 'h-meta';

      const badge = document.createElement('span');
      badge.className = `badge ${scoreClass(scan.ai_score)}`;
      badge.textContent = `${scan.ai_score}% AI`;

      const date = document.createElement('span');
      date.textContent = new Date(scan.created_at).toLocaleString('ms-MY');

      const wc = document.createElement('span');
      wc.textContent = `${scan.word_count} perkataan`;

      meta.append(badge, date, wc);

      const actions = document.createElement('div');
      actions.className = 'h-actions';

      const openBtn = document.createElement('button');
      openBtn.className = 'btn btn-ghost btn-sm';
      openBtn.textContent = 'Buka';
      openBtn.addEventListener('click', () => openScan(scan.id));

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-ghost btn-sm';
      delBtn.textContent = 'Padam';
      delBtn.addEventListener('click', () => removeScan(scan.id));

      actions.append(openBtn, delBtn);
      card.append(title, meta, actions);
      els.historyList.appendChild(card);
    }
  } catch (err) {
    console.error(err);
  }
}

async function openScan(id) {
  try {
    const res = await fetch(`/api/scans/${id}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ralat membuka rekod.');

    els.text.value = data.content || '';
    els.fileLabel.textContent = '';
    updateCounters();
    currentScanId = data.id;
    renderReport(data);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    alert(err.message);
  }
}

async function removeScan(id) {
  if (!confirm('Padam rekod ini daripada sejarah?')) return;
  try {
    const res = await fetch(`/api/scans/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Gagal memadam rekod.');
    if (currentScanId === id) {
      currentScanId = null;
      els.reportBody.hidden = true;
      els.reportEmpty.hidden = false;
    }
    await loadHistory();
  } catch (err) {
    alert(err.message);
  }
}

els.refreshHistory.addEventListener('click', loadHistory);

/* ---------- Init ---------- */
updateCounters();
loadHistory();