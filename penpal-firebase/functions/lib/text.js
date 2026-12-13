'use strict';
// Letter text handling. The SAME rules run in the browser (live counter) and on the server (authoritative).
const LANGS = ['de', 'fr', 'yo', 'zh', 'en'];
const LIMITS = {
  de: { unit: 'words', min: 30, max: 1500 },
  fr: { unit: 'words', min: 30, max: 1500 },
  yo: { unit: 'words', min: 30, max: 1500 },
  en: { unit: 'words', min: 30, max: 1500 },
  zh: { unit: 'chars', min: 50, max: 2500 }, // letters and digits only, spaces and punctuation ignored
};

// NFC, unified line breaks, and removal of invisible characters that could hide words from the filter.
function normalise(input) {
  return String(input == null ? '' : input)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[​-‍⁠﻿­]/g, '')
    // control characters except tab and newline
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function segmenterFor(lang) {
  try { return new Intl.Segmenter(lang, { granularity: 'word' }); }
  catch (e) { return new Intl.Segmenter('en', { granularity: 'word' }); }
}

function count(text, lang) {
  const t = normalise(text);
  if (lang === 'zh') return (t.match(/[\p{L}\p{N}]/gu) || []).length;
  let n = 0;
  for (const s of segmenterFor(lang).segment(t)) if (s.isWordLike) n++;
  return n;
}

// -> { ok, count, unit, min, max, reason }   reason: 'unknown_language' | 'too_short' | 'too_long' | null
function checkLength(text, lang) {
  const lim = LIMITS[lang];
  if (!lim) return { ok: false, count: 0, unit: null, min: 0, max: 0, reason: 'unknown_language' };
  const n = count(text, lang);
  const reason = n < lim.min ? 'too_short' : n > lim.max ? 'too_long' : null;
  return { ok: reason === null, count: n, unit: lim.unit, min: lim.min, max: lim.max, reason };
}

module.exports = { LANGS, LIMITS, normalise, count, checkLength };
