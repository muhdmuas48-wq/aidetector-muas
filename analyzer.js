'use strict';

/**
 * analyzer.js
 * ============================================================================
 * Enjin analisis teks AI (versi asas tempatan / heuristik statistik).
 *
 * Modul ini sengaja direka bentuk secara MODULAR supaya bahagian "pemarkahan"
 * mudah ditukar kepada model/API luaran (contohnya OpenAI, Claude, atau model
 * pengesanan AI tersuai) pada masa hadapan tanpa mengubah struktur data.
 *
 * Kontrak output (API stabil):
 * {
 *   overall: {
 *     aiScore: number,            // 0..100 anggaran skor AI keseluruhan
 *     verdict: string,            // label ringkas
 *     metrics: { ... },           // metrik statistik dokumen
 *     flaggedCount: number
 *   },
 *   sentences: [
 *     { index, text, score, reason, flagged }
 *   ]
 * }
 * ============================================================================
 */

// ---------------------------------------------------------------------------
// 1. Sumber perbendaharaan kata (boleh dikembangkan / dimuat dari fail JSON)
// ---------------------------------------------------------------------------

/** Frasa transisi yang kerap muncul dalam teks jana AI. */
const TRANSITION_PHRASES = [
  'in conclusion',
  'in summary',
  'to summarize',
  'to sum up',
  'overall',
  'however',
  'moreover',
  'furthermore',
  'in addition',
  'additionally',
  'consequently',
  'therefore',
  'thus',
  'in essence',
  'it is important to note',
  'it is worth noting',
  'plays a crucial role',
  'plays a vital role',
  'in today\'s',
  'ever-evolving',
  'in the realm of',
  'when it comes to',
  'not only',
  'on the other hand',
  'as a result',
  'for instance',
  'for example',
  'in other words',
  'first and foremost',
  'last but not least'
];

/** Klise / ayat pembuka yang biasa digunakan model bahasa. */
const CLICHE_PHRASES = [
  'delve into',
  'delving into',
  'navigate the complexities',
  'tapestry',
  'testament to',
  'a testament to',
  'in the ever-changing landscape',
  'unlock the potential',
  'harness the power',
  'pave the way',
  'shed light on',
  'a double-edged sword',
  'in conclusion',
  'it is essential to',
  'crucial in shaping',
  'the world of',
  'embark on a journey',
  'rich history',
  'cannot be overstated',
  'multifaceted'
];

/** Penanda bahasa tidak formal / manusia (mengurangkan skor AI). */
const INFORMAL_MARKERS = [
  'gonna', 'wanna', 'gotta', 'kinda', 'sorta', 'ain\'t', 'yeah', 'yep',
  'nope', 'lol', 'omg', 'btw', 'tbh', 'idk', 'u', 'ur', 'pls', 'plz',
  'dont', 'cant', 'wont', 'im', 'ive', 'isnt', 'doesnt', 'didnt', 'thats'
];

// ---------------------------------------------------------------------------
// 2. Utiliti statistik
// ---------------------------------------------------------------------------

/** Pecahkan teks kepada ayat (regex ringkas, cukup untuk analisis statistik). */
function splitSentences(text) {
  const normalized = String(text)
    .replace(/\r\n/g, '\n')
    .replace(/([.!?])\s+(?=[A-Z"'(])/g, '$1\u0001')
    .replace(/\n{2,}/g, '\u0001');

  return normalized
    .split('\u0001')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 0);
}

/** Token perkataan (huruf sahaja, sekurang-kurangnya 2 aksara). */
function tokenizeWords(text) {
  return (String(text).toLowerCase().match(/[a-z]{2,}/g) || []);
}

/** Kira min. */
function mean(nums) {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

/** Kira sisihan piawai (standard deviation) populasi. */
function standardDeviation(nums) {
  if (nums.length < 2) return 0;
  const m = mean(nums);
  const variance = mean(nums.map((n) => (n - m) ** 2));
  return Math.sqrt(variance);
}

/** Kira bilangan kemunculan frasa (tidak sensitif huruf besar/kecil). */
function countPhrases(lowerText, phrases) {
  let hits = 0;
  const matched = [];
  for (const phrase of phrases) {
    const idx = lowerText.indexOf(phrase);
    if (idx !== -1) {
      hits += 1;
      matched.push(phrase);
    }
  }
  return { hits, matched };
}

/** Bulatkan ke 1 titik perpuluhan. */
function round1(n) {
  return Math.round(n * 10) / 10;
}

/** Hadkan nilai antara min dan max. */
function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

// ---------------------------------------------------------------------------
// 3. Pemarkahan per-ayat
// ---------------------------------------------------------------------------

/**
 * Skor AI anggaran bagi satu ayat (0..100).
 * Semakin tinggi = semakin "berbunyi seperti dijana AI".
 *
 * @param {object} p
 * @param {string} p.text            Teks ayat
 * @param {number} p.wordCount       Bilangan perkataan ayat
 * @param {number} p.meanLength      Purata panjang ayat dokumen
 * @param {number} p.stdevLength     Sisihan piawai panjang ayat dokumen
 * @param {number} p.docLexicalDiv   Kepelbagaian kosa kata dokumen
 * @returns {{score:number, reasons:string[]}}
 */
function scoreSentence({ text, wordCount, meanLength, stdevLength, docLexicalDiv }) {
  const lower = text.toLowerCase();
  let score = 50;
  const reasons = [];

  // (a) Keseragaman panjang ayat — AI cenderung konsisten.
  const deviation = meanLength > 0 ? Math.abs(wordCount - meanLength) / meanLength : 0;
  const uniformity = stdevLength > 0 ? clamp(1 - stdevLength / Math.max(meanLength, 1), 0, 1) : 0.5;
  if (deviation < 0.25) {
    score += 10 + Math.round(uniformity * 10);
    reasons.push('Panjang ayat sangat seragam dengan purata dokumen');
  } else if (deviation > 0.9) {
    score -= 8;
    reasons.push('Panjang ayat menyimpang jauh daripada purata (lebih bernuansa manusia)');
  }

  // (b) Frasa transisi.
  const transitions = countPhrases(lower, TRANSITION_PHRASES);
  if (transitions.hits > 0) {
    score += Math.min(18, 9 * transitions.hits);
    reasons.push(`Menggunakan frasa transisi: "${transitions.matched[0]}"`);
  }

  // (c) Klise.
  const cliches = countPhrases(lower, CLICHE_PHRASES);
  if (cliches.hits > 0) {
    score += Math.min(15, 8 * cliches.hits);
    reasons.push(`Mengandungi ungkapan klise: "${cliches.matched[0]}"`);
  }

  // (d) Kepelbagaian kosa kata ayat.
  const words = tokenizeWords(text);
  const uniqueRatio = words.length ? new Set(words).size / words.length : 1;
  if (words.length >= 6 && uniqueRatio < 0.65) {
    score += 8;
    reasons.push('Kosa kata ayat kurang pelbagai (banyak pengulangan)');
  }
  if (docLexicalDiv > 0 && docLexicalDiv < 0.35) {
    score += 5;
  }

  // (e) Penanda tidak formal — lebih manusia.
  const informal = INFORMAL_MARKERS.filter((m) => new RegExp(`\\b${m}\\b`).test(lower));
  if (informal.length > 0) {
    score -= Math.min(20, 10 * informal.length);
    reasons.push(`Mengandungi bahasa tidak formal: "${informal[0]}"`);
  }

  // (f) Variasi tanda baca.
  if (/[!?]/.test(text)) {
    score -= 6;
    reasons.push('Menggunakan tanda soal/seru (variasi tanda baca manusia)');
  }

  // (g) Ayat terlalu pendek.
  if (wordCount < 4) {
    score -= 10;
    reasons.push('Ayat terlalu pendek untuk dinilai dengan yakin');
  }

  return { score: Math.round(clamp(score, 0, 100)), reasons };
}

// ---------------------------------------------------------------------------
// 4. Analisis dokumen penuh
// ---------------------------------------------------------------------------

/**
 * Analisis teks penuh dan hasilkan laporan.
 *
 * @param {string} rawText
 * @returns {{overall:object, sentences:Array}}
 */
function analyzeText(rawText) {
  const text = String(rawText || '').trim();

  if (!text) {
    return {
      overall: {
        aiScore: 0,
        verdict: 'Tiada teks',
        flaggedCount: 0,
        metrics: {
          wordCount: 0,
          charCount: 0,
          sentenceCount: 0,
          paragraphCount: 0,
          avgSentenceLength: 0,
          stdevSentenceLength: 0,
          burstiness: 0,
          lexicalDiversity: 0,
          uniqueWords: 0,
          transitionHits: 0,
          clicheHits: 0
        }
      },
      sentences: []
    };
  }

  const sentences = splitSentences(text);
  const words = tokenizeWords(text);
  const wordCount = words.length;
  const charCount = text.length;
  const paragraphCount = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;

  const sentenceWordCounts = sentences.map((s) => tokenizeWords(s).length);
  const avgSentenceLength = mean(sentenceWordCounts);
  const stdevSentenceLength = standardDeviation(sentenceWordCounts);
  const burstiness = avgSentenceLength > 0 ? stdevSentenceLength / avgSentenceLength : 0;

  const uniqueWords = new Set(words).size;
  const lexicalDiversity = wordCount > 0 ? uniqueWords / wordCount : 0;

  const lowerText = text.toLowerCase();
  const transitionHits = countPhrases(lowerText, TRANSITION_PHRASES).hits;
  const clicheHits = countPhrases(lowerText, CLICHE_PHRASES).hits;

  const scored = sentences.map((sentence, index) => {
    const wc = sentenceWordCounts[index];
    const { score, reasons } = scoreSentence({
      text: sentence,
      wordCount: wc,
      meanLength: avgSentenceLength,
      stdevLength: stdevSentenceLength,
      docLexicalDiv: lexicalDiversity
    });

    const flagged = score >= 60;
    const reason = reasons.length
      ? reasons.join('; ')
      : 'Tiada penanda AI yang jelas — gaya lebih semula jadi';

    return {
      index,
      text: sentence,
      score,
      flagged,
      reason: flagged ? reason : `${reason}. Skor di bawah ambang.`
    };
  });

  // Skor keseluruhan: purata berwajaran mengikut panjang ayat + faktor dokumen.
  const totalWords = scored.reduce((a, s) => a + tokenizeWords(s.text).length, 0) || 1;
  const weighted = scored.reduce((a, s) => a + s.score * tokenizeWords(s.text).length, 0) / totalWords;

  const docUniformity = avgSentenceLength > 0 ? clamp(1 - burstiness, 0, 1) : 0.5;
  const docFactor = docUniformity * 12 + clamp(transitionHits + clicheHits, 0, 10) * 1.5 - (lexicalDiversity > 0.55 ? 8 : 0);

  const aiScore = Math.round(clamp(weighted * 0.85 + docFactor + 8, 0, 100));
  const flaggedCount = scored.filter((s) => s.flagged).length;

  let verdict = 'Kemungkinan rendah dijana AI';
  if (aiScore >= 75) verdict = 'Kemungkinan tinggi dijana AI';
  else if (aiScore >= 50) verdict = 'Kemungkinan sederhana dijana AI';

  return {
    overall: {
      aiScore,
      verdict,
      flaggedCount,
      metrics: {
        wordCount,
        charCount,
        sentenceCount: sentences.length,
        paragraphCount,
        avgSentenceLength: round1(avgSentenceLength),
        stdevSentenceLength: round1(stdevSentenceLength),
        burstiness: round1(burstiness),
        lexicalDiversity: round1(lexicalDiversity),
        uniqueWords,
        transitionHits,
        clicheHits
      }
    },
    sentences: scored
  };
}

module.exports = {
  analyzeText,
  splitSentences,
  tokenizeWords,
  standardDeviation,
  mean,
  TRANSITION_PHRASES,
  CLICHE_PHRASES
};