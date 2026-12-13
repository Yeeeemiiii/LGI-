const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalise, count, checkLength, LIMITS } = require('../lib/text');

const words = (n, w = 'hello') => Array.from({ length: n }, () => w).join(' ');

test('NFC: decomposed Yoruba and German letters are composed', () => {
  const decomposed = 'ẹ́ ọ́ ü';
  const out = normalise(decomposed);
  assert.equal(out, out.normalize('NFC'));
  assert.equal(normalise('ä'), 'ä');
});
test('invisible characters and control characters are removed, line breaks unified', () => {
  assert.equal(normalise('he​llo'), 'hello');
  assert.equal(normalise('a\r\nb\rc'), 'a\nb\nc');
  assert.equal(normalise('a\u0007b'), 'ab');
  assert.equal(normalise(null), '');
});
test('word count: en, de, fr', () => {
  assert.equal(count('Hello dear friend, how are you?', 'en'), 6);
  assert.equal(count('Liebe Freundin, wie geht es dir? Mir geht es gut.', 'de'), 10);
  assert.equal(count("Chère amie, j'aime beaucoup Paris.", 'fr') >= 5, true);
});
test('word count: Yoruba with tone marks and under-dots counts whole words', () => {
  assert.equal(count('Ẹ káàbọ̀ sí ilé wa', 'yo'), 5);
  // the same sentence typed with decomposed accents counts the same
  assert.equal(count('Ẹ káàbọ̀ sí ilé wa', 'yo'), 5);
});
test('Chinese counts letters and digits, ignores spaces and punctuation', () => {
  assert.equal(count('你好，朋友！今天 天气 很好。', 'zh'), 10);
  assert.equal(count('我有3个苹果。', 'zh'), 6);
});
test('limits: 30 to 1500 words, Chinese 50 to 2500 characters', () => {
  assert.equal(checkLength(words(29), 'en').reason, 'too_short');
  assert.equal(checkLength(words(30), 'en').ok, true);
  assert.equal(checkLength(words(1500), 'de').ok, true);
  assert.equal(checkLength(words(1501), 'fr').reason, 'too_long');
  assert.equal(checkLength('字'.repeat(49), 'zh').reason, 'too_short');
  assert.equal(checkLength('字'.repeat(50), 'zh').ok, true);
  assert.equal(checkLength('字'.repeat(2500), 'zh').ok, true);
  assert.equal(checkLength('字'.repeat(2501), 'zh').reason, 'too_long');
  assert.equal(checkLength('x', 'xx').reason, 'unknown_language');
  assert.deepEqual(Object.keys(LIMITS).sort(), ['de', 'en', 'fr', 'yo', 'zh']);
});
test('a letter padded with invisible characters does not count extra', () => {
  assert.equal(count('a​b​ c', 'en'), 2);
});
