// Letter text rules in the browser (live counter). The server runs the same rules and is the final judge:
// penpal-firebase/functions/lib/text.js. Keep the two in step.
export const LIMITS = {
  de: { unit: 'words', min: 30, max: 1500 },
  fr: { unit: 'words', min: 30, max: 1500 },
  yo: { unit: 'words', min: 30, max: 1500 },
  en: { unit: 'words', min: 30, max: 1500 },
  zh: { unit: 'characters', min: 50, max: 2500 } // letters and digits only; spaces and punctuation are ignored
}

// NFC, unified line breaks, and removal of invisible characters.
export function normalise(input) {
  return String(input == null ? '' : input)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
}

function segmenterFor(lang) {
  try {
    return new Intl.Segmenter(lang === 'zh' ? 'zh-Hans' : lang, { granularity: 'word' })
  } catch (e) {
    return new Intl.Segmenter('en', { granularity: 'word' })
  }
}

export function count(text, lang) {
  const t = normalise(text)
  if (lang === 'zh') return (t.match(/[\p{L}\p{N}]/gu) || []).length
  let n = 0
  for (const s of segmenterFor(lang).segment(t)) if (s.isWordLike) n += 1
  return n
}

// -> { ok, count, unit, min, max, reason } with reason 'unknown_language' | 'too_short' | 'too_long' | null
export function checkLength(text, lang) {
  const lim = LIMITS[lang]
  if (!lim) return { ok: false, count: 0, unit: null, min: 0, max: 0, reason: 'unknown_language' }
  const n = count(text, lang)
  const reason = n < lim.min ? 'too_short' : n > lim.max ? 'too_long' : null
  return { ok: reason === null, count: n, unit: lim.unit, min: lim.min, max: lim.max, reason }
}
