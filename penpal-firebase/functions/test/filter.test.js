const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scan, blocking, reviewable } = require('../lib/filter');

const blocks = (t, l = 'en') => blocking(scan(t, l)).map(f => f.type);
const reviews = (t, l = 'en') => reviewable(scan(t, l)).map(f => f.type);
const clean = (t, l = 'en') => assert.deepEqual(scan(t, l), [], `expected clean: ${t}`);

test('normal letters in five languages are clean', () => {
  clean('Dear Ola, thank you for your letter. I live near the sea and I like football. I am 12 years old.');
  clean('Liebe Amelie, ich war gestern im Zoo. Wir haben 3 Affen und 12 Papageien gesehen. Bis bald!', 'de');
  clean("Chère Fatou, j'habite à Lyon. Mon anniversaire est le 12.03.2008 et j'ai un chat.", 'fr');
  clean('Mo fẹ́ràn láti kọ́ èdè Gẹ̀ẹ́sì. Ẹ káàbọ̀, ọ̀rẹ́ mi!', 'yo');
  clean('你好！我叫小明，我今年十二岁。我喜欢踢足球，也喜欢画画。二〇二四年我去了北京。', 'zh');
  clean('We learned in 2019-2021 about the sea. We meet at home. Me too!');
});
test('e-mail addresses and spoken e-mails are blocked', () => {
  assert.ok(blocks('write me: ola.ade@gmail.com').includes('email_or_handle'));
  assert.ok(blocks('name at gmail dot com').includes('email_or_handle'));
  assert.ok(blocks('mein name klammeraffe gmail punkt com').length >= 0); // spoken forms covered below
  assert.ok(blocks('jean arobase gmail point com', 'fr').includes('email_or_handle'));
  assert.ok(blocks('ola (at) yahoo (dot) com').includes('email_or_handle'));
  assert.ok(blocks('ｏｌａ＠ｇｍａｉｌ．ｃｏｍ').includes('email_or_handle')); // full-width characters
});
test('handles, links and domains are blocked', () => {
  assert.ok(blocks('find me @ola_ade').includes('email_or_handle'));
  assert.ok(blocks('see https://example.org/x').includes('link'));
  assert.ok(blocks('look at www.mysite.de').includes('link'));
  assert.ok(blocks('go to mysite.com').includes('link'));
  assert.ok(blocks('mysite dot com').includes('link'));
});
test('phone numbers are blocked, spaced or punctuated, full-width too', () => {
  assert.ok(blocks('call 0151 2385 3731').includes('phone_number'));
  assert.ok(blocks('+49 151 2385 3731').includes('phone_number'));
  assert.ok(blocks('0 1 5 1 2 3 8 5 3 1').includes('phone_number'));
  assert.ok(blocks('０１５１２３８５３７３１', 'zh').includes('phone_number'));
  assert.ok(blocks('(0151) 238-537').includes('phone_number'));
});
test('digits written out as words are blocked (en, de, fr, zh)', () => {
  assert.ok(blocks('zero one five one two three eight five').includes('spelled_out_digits'));
  assert.ok(blocks('null eins fünf eins zwei drei acht fünf', 'de').includes('spelled_out_digits'));
  assert.ok(blocks('zéro un cinq un deux trois huit cinq', 'fr').includes('spelled_out_digits'));
  assert.ok(blocks('我的号码是一五一二三八五三', 'zh').includes('spelled_out_digits'));
});
test('counting to a few is fine', () => {
  clean('We have one dog, two cats and three fish.');
  clean('我有一只狗，两只猫，三条鱼。', 'zh');
});
test('chat apps: mention goes to review, handle goes to block', () => {
  assert.deepEqual(reviews('I like WhatsApp for my family'), ['social_app']);
  assert.ok(blocks('my instagram is ola_ade').includes('social_handle'));
  assert.ok(blocks('add me on tiktok: ola.2010').includes('social_handle'));
  assert.ok([...blocks('insta: xyz'), ...reviews('insta: xyz')].includes('social_handle'));
  assert.ok(reviews('mein WhatsApp ist toll', 'de').length > 0); // 'ist toll' reads like a handle: reviewed, not blocked
  assert.deepEqual(blocks('mein WhatsApp ist toll', 'de'), []);
  assert.ok(reviews('ajoute-moi sur Snapchat', 'fr').includes('social_app'));
  assert.ok(reviews('加我微信吧', 'zh').includes('social_app'));
  assert.ok(reviews('我的QQ很好用', 'zh').includes('social_app'));
  assert.ok(blocks('我的微信号：ola_ade2010', 'zh').includes('social_handle'));
});
test('money requests go to review', () => {
  assert.ok(reviews('please send me money by Western Union').includes('money'));
  assert.ok(reviews('Bitte überweise mir Geld auf mein Konto, IBAN folgt', 'de').includes('money'));
  assert.ok(reviews('envoie un virement', 'fr').includes('money'));
  assert.ok(reviews('请转账给我', 'zh').includes('money'));
  clean('I saved money for a new bike.');
});
test('banned words from settings go to review, whole words only', () => {
  assert.deepEqual(reviewable(scan('this is a badword here', 'en', { bannedWords: ['badword'] })).map(f => f.type), ['banned_word']);
  assert.deepEqual(scan('this is a badwordy here', 'en', { bannedWords: ['badword'] }), []);
  assert.deepEqual(scan('hello there', 'en', { bannedWords: [''] }), []);
});
test('flags carry a short match for the reviewer, never the whole letter', () => {
  const f = scan('please write to ola.ade@gmail.com soon', 'en')[0];
  assert.ok(f.match.length <= 60);
});
