/**
 * lib/short-links.js: what a short link may be and where it sends a visitor.
 *
 * Run: pnpm test (apps/server)
 */
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const s = await import('../src/lib/short-links.js')

test('a slug is lower-case letters, digits and dashes; reserved words are refused', () => {
  assert.equal(s.cleanSlug(' Yalda Story '), 'yalda-story')
  assert.equal(s.cleanSlug('q_1405'), 'q-1405')
  assert.equal(s.cleanSlug('-x'), '')
  assert.equal(s.cleanSlug('یلدا'), '')
  assert.equal(s.cleanSlug('admin'), '')
  assert.equal(s.cleanSlug('a'.repeat(41)), '')
  assert.match(s.randomSlug(), /^[a-hj-km-np-z2-9]{6}$/)
})

test('a target is a site path or an http(s) address', () => {
  assert.equal(s.cleanTarget('/questionnaire'), '/questionnaire')
  assert.equal(s.cleanTarget('https://t.me/kiawosch'), 'https://t.me/kiawosch')
  assert.equal(s.cleanTarget('//evil.example'), '')
  assert.equal(s.cleanTarget('javascript:alert(1)'), '')
  assert.equal(s.cleanTarget('questionnaire'), '')
})

test('the form is cleaned: utm_date folded, source lower-cased, a bad target refused', () => {
  const { data } = s.cleanLinkInput({ targetUrl: '/questionnaire', slug: '', title: ' پست یلدا ', utmSource: 'Instagram', utmCampaign: 'Yalda', utmDate: '۱۴۰۵/۹/۱۰' }, { creating: true })
  assert.deepEqual(data, { targetUrl: '/questionnaire', slug: '', title: 'پست یلدا', utmSource: 'instagram', utmCampaign: 'Yalda', utmDate: '1405_09_10' })
  assert.match(s.cleanLinkInput({ targetUrl: 'ftp://x' }, { creating: true }).error, /مقصد/)
  assert.match(s.cleanLinkInput({ targetUrl: '/', slug: 'a b!' }, { creating: true }).error, /کد لینک/)
  assert.deepEqual(s.cleanLinkInput({ active: false }).data, { active: false }, 'an edit touches only what it sends')
})

test('the destination carries the UTM tags, replacing the target\'s own; a site path stays a path', () => {
  const link = { targetUrl: '/questionnaire?utm_source=old&x=1', utmSource: 'instagram', utmMedium: 'story', utmCampaign: 'yalda', utmTerm: '', utmContent: '', utmDate: '1405_09_10' }
  assert.equal(s.destination(link), '/questionnaire?utm_source=instagram&x=1&utm_medium=story&utm_campaign=yalda&utm_date=1405_09_10')
  assert.equal(s.destination({ ...link, targetUrl: 'https://t.me/kiawosch' }), 'https://t.me/kiawosch?utm_source=instagram&utm_medium=story&utm_campaign=yalda&utm_date=1405_09_10')
  assert.equal(s.destination({ targetUrl: '/courses' }), '/courses')
})

test('link previews are not counted; devices and referrers are read', () => {
  assert.ok(s.isBot('TelegramBot (like TwitterBot)'))
  assert.ok(s.isBot('WhatsApp/2.23'))
  assert.ok(s.isBot('facebookexternalhit/1.1'))
  assert.ok(s.isBot(''))
  assert.ok(!s.isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Instagram 300.0'))
  assert.equal(s.deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile'), 'mobile')
  assert.equal(s.deviceOf('Mozilla/5.0 (Linux; Android 13; SM-X700)'), 'tablet')
  assert.equal(s.deviceOf('Mozilla/5.0 (Windows NT 10.0)'), 'desktop')
  assert.equal(s.referrerHost('https://www.instagram.com/p/x', 'https://kiawosch.co'), 'instagram.com')
  assert.equal(s.referrerHost('https://kiawosch.co/x', 'https://kiawosch.co'), '')
  assert.equal(s.referrerHost('nope'), '')
})

test('every day of the range is listed, a quiet day as 0', () => {
  const rows = s.fillDays([{ day: '2026-12-12', clicks: 4 }], 3, new Date('2026-12-13T08:00:00Z'))
  assert.deepEqual(rows, [{ day: '2026-12-11', clicks: 0 }, { day: '2026-12-12', clicks: 4 }, { day: '2026-12-13', clicks: 0 }])
})

test('another website: typed without https, kept as is when UTM is off, its host named', () => {
  assert.equal(s.cleanTarget('t.me/kiawosch'), 'https://t.me/kiawosch')
  assert.equal(s.cleanTarget('www.instagram.com/kiawosch?igsh=1'), 'https://www.instagram.com/kiawosch?igsh=1')
  assert.equal(s.cleanTarget('wa.me/989121234567'), 'https://wa.me/989121234567')
  assert.equal(s.cleanTarget('localhost'), '')
  assert.equal(s.cleanTarget('http://intranet'), '', 'a host without a dot is not another website')
  assert.equal(s.cleanTarget('not a url'), '')
  const link = { targetUrl: 'https://panel.kiawosch.com/signup?ref=1', utmSource: 'sms', utmMedium: 'sms', addUtm: false }
  assert.equal(s.destination(link), 'https://panel.kiawosch.com/signup?ref=1')
  assert.equal(s.destination({ ...link, addUtm: true }), 'https://panel.kiawosch.com/signup?ref=1&utm_source=sms&utm_medium=sms')
  assert.equal(s.externalHost('https://www.instagram.com/x'), 'instagram.com')
  assert.equal(s.externalHost('/questionnaire'), '')
  assert.deepEqual(s.cleanLinkInput({ addUtm: false }).data, { addUtm: false })
})
