'use strict';
// Automatic checks on letter text. Returns flags:
//   severity 'block'  = contact details; the letter is NOT sent, the writer is asked to remove them
//   severity 'review' = suspicious; the letter goes to a human reviewer even for trusted members
// Known limits (the human review is the safety net): spelled-out digits in Yoruba, creative obfuscation.
const TLD = '(?:com|net|org|edu|info|io|me|de|fr|ng|cn|co|uk|app|ly|tv|gl|biz|xyz)';
const DOT_WORD = '(?:dot|punkt|point)';
const AT_WORD = '(?:\\(at\\)|\\[at\\]|\\bat\\b|arobase|arrobase|klammeraffe)';

const DIGIT_WORDS = {
  en: 'zero|oh|one|two|three|four|five|six|seven|eight|nine',
  de: 'null|eins|ein|zwei|drei|vier|fuenf|funf|sechs|sieben|acht|neun',
  fr: 'zero|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf',
};
const ZH_DIGIT = '零〇一二三四五六七八九';

const APPS = [
  'whatsapp', 'whats app', 'instagram', 'insta', 'tiktok', 'tik tok', 'snapchat', 'telegram', 'facebook',
  'messenger', 'discord', 'skype', 'wechat', 'weixin', 'weibo', 'kakaotalk', 'viber',
  '微信', '微博', '抖音', '脸书',
];
const APP_RE = new RegExp('(?:' + APPS.map(a => a.replace(/ /g, '\\s?')).join('|') + ')|(?<![a-z])qq(?![a-z])', 'u');
const APP_HANDLE_RE = new RegExp(
  '(?:' + APPS.map(a => a.replace(/ /g, '\\s?')).join('|') + '|(?<![a-z])qq(?![a-z]))' +
  '\\s*(?:(?:号|號)?\\s*[:：=]|\\bis\\b|\\bist\\b|\\best\\b|c\'est|是|号|號)\\s*@?([\\p{L}\\p{N}._]{3,})', 'u');

const MONEY_RE = new RegExp([
  'western\\s?union', 'moneygram', 'paypal', 'bitcoin', 'crypto(?:currency)?', 'gift\\s?card', '\\biban\\b',
  'bank\\s+account', 'send\\s+(?:me\\s+)?money', 'pay\\s+me', 'überweis\\w*', 'ueberweis\\w*', 'virement', 'carte\\s+cadeau',
  '汇款', '匯款', '转账', '轉賬', '红包', '紅包',
].join('|'), 'u');

function fold(text) {
  // NFKC turns full-width digits, letters and punctuation (１２３, ＠, ．) into ASCII; then lower-case.
  return String(text).normalize('NFKC').toLowerCase();
}

function add(flags, severity, type, match) {
  flags.push({ severity, type, match: String(match).trim().slice(0, 60) });
}

function scan(text, lang, opts) {
  const flags = [];
  const t = fold(text);

  // 1. e-mail addresses, @handles
  const atHandle = t.match(/@\s?[a-z0-9_.]{2,}/);
  if (atHandle) add(flags, 'block', 'email_or_handle', atHandle[0]);
  const spokenEmail = t.match(new RegExp('[a-z0-9._-]+\\s*' + AT_WORD + '\\s*[a-z0-9-]+(?:\\.|\\s+' + DOT_WORD + '\\s+|\\s*\\(dot\\)\\s*|\\s*\\[dot\\]\\s*)' + TLD + '\\b'));
  if (spokenEmail) add(flags, 'block', 'email_or_handle', spokenEmail[0]);

  // 2. links and bare domains
  const url = t.match(/(?:https?:\/\/|www\.)\S+/);
  if (url) add(flags, 'block', 'link', url[0]);
  const domain = t.match(new RegExp('\\b[a-z0-9-]{2,}\\.' + TLD + '\\b'));
  if (domain) add(flags, 'block', 'link', domain[0]);
  const spokenDomain = t.match(new RegExp('\\b[a-z0-9-]{2,}\\s+' + DOT_WORD + '\\s+' + TLD + '\\b'));
  if (spokenDomain) add(flags, 'block', 'link', spokenDomain[0]);

  // 3. phone numbers: a run of 7 or more digits, with spaces . - ( ) / between them. Plain dates are ignored.
  const runs = t.match(/\+?\d[\d\s().\-\/]{5,}\d/g) || [];
  for (const run of runs) {
    const digits = run.replace(/\D/g, '');
    if (digits.length < 7) continue;
    if (/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(run.trim())) continue; // 12.03.2008
    if (/^(?:19|20)\d{2}\s*[-–\/]\s*(?:19|20)\d{2}$/.test(run.trim())) continue; // 2019-2021
    add(flags, 'block', 'phone_number', run);
    break;
  }

  // 4. digits written out as words (7 or more in a row)
  for (const l of ['en', 'de', 'fr']) {
    const w = DIGIT_WORDS[l];
    const re = new RegExp('(?:\\b(?:' + w + ')\\b[\\s,.\\-]*(?:and\\s+|und\\s+|et\\s+)?){7,}', 'u');
    const m = t.replace(/ü/g, 'u').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e').match(re);
    if (m) { add(flags, 'block', 'spelled_out_digits', m[0]); break; }
  }
  const zhDigits = t.match(new RegExp('[' + ZH_DIGIT + ']{7,}'));
  if (zhDigits) add(flags, 'block', 'spelled_out_digits', zhDigits[0]);

  // 5. chat apps and social networks
  const appHandle = t.match(APP_HANDLE_RE);
  if (appHandle) {
    const handle = appHandle[1];
    add(flags, /[0-9_.]/.test(handle) ? 'block' : 'review', 'social_handle', appHandle[0]);
  } else if (APP_RE.test(t)) {
    add(flags, 'review', 'social_app', (t.match(APP_RE) || [''])[0]);
  }

  // 6. money requests and scam words
  const money = t.match(MONEY_RE);
  if (money) add(flags, 'review', 'money', money[0]);

  // 7. banned words from the admin setting (whole-word match, any language)
  const banned = (opts && Array.isArray(opts.bannedWords)) ? opts.bannedWords : [];
  for (const b of banned) {
    const word = fold(b).trim();
    if (!word) continue;
    const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('(?<![\\p{L}\\p{N}])' + esc + '(?![\\p{L}\\p{N}])', 'u').test(t)) {
      add(flags, 'review', 'banned_word', word);
      break;
    }
  }
  return flags;
}

const blocking = (flags) => flags.filter(f => f.severity === 'block');
const reviewable = (flags) => flags.filter(f => f.severity === 'review');

module.exports = { scan, blocking, reviewable };
