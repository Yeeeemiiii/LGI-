import { checkLength, count, normalise } from './textCount'

const words = (n) => Array(n).fill('hello').join(' ')

test('counts words in German, French, Yoruba and English', () => {
  expect(count('Ich heiße Mia und wohne in Köln.', 'de')).toBe(7)
  expect(count("J'aime les livres et j'écris à ma amie.", 'fr')).toBeGreaterThanOrEqual(8)
  expect(count('Mo nífẹ̀ẹ́ láti kọ ìwé', 'yo')).toBe(5)
  expect(count('Hello, my name is Mia.', 'en')).toBe(5)
})

test('counts Chinese letters and digits, ignoring spaces and punctuation', () => {
  expect(count('你好，我叫小明。 我今年 12 岁。', 'zh')).toBe(12)
})

test('length checks use the right limits', () => {
  expect(checkLength(words(29), 'en').reason).toBe('too_short')
  expect(checkLength(words(30), 'en').ok).toBe(true)
  expect(checkLength(words(1500), 'en').ok).toBe(true)
  expect(checkLength(words(1501), 'en').reason).toBe('too_long')
  expect(checkLength('字'.repeat(49), 'zh').reason).toBe('too_short')
  expect(checkLength('字'.repeat(50), 'zh').ok).toBe(true)
  expect(checkLength('hello', 'xx').reason).toBe('unknown_language')
})

test('normalise composes accents and strips invisible characters', () => {
  expect(normalise('é')).toBe('é')
  expect(normalise('a​b')).toBe('ab')
  expect(normalise('a\r\nb')).toBe('a\nb')
})
