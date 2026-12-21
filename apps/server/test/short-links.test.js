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

test('tags are trimmed, kept once whatever their case, and capped', () => {
  assert.deepEqual(s.cleanTags([' یلدا ', 'Story', 'story', '', 'کمپین   پاییز']), ['یلدا', 'Story', 'کمپین پاییز'])
  assert.deepEqual(s.cleanTags('یلدا، instagram ,'), ['یلدا', 'instagram'])
  assert.equal(s.cleanTags(Array.from({ length: 20 }, (_, i) => `t${i}`)).length, s.MAX_TAGS)
  assert.equal(s.cleanTags(['x'.repeat(50)])[0].length, s.MAX_TAG_LENGTH)
  assert.deepEqual(s.cleanLinkInput({ tags: ['a', 'A'] }).data, { tags: ['a'] })
  assert.equal(s.cleanLinkInput({ title: 'x' }).data.tags, undefined, 'an edit that sends no tags keeps them')
})

test('a page of this site learns which short link it was (utm_link); another website does not', () => {
  const link = { slug: 'yalda-ig', targetUrl: '/questionnaire', utmSource: 'instagram', utmCampaign: 'yalda' }
  assert.equal(s.destination(link), '/questionnaire?utm_source=instagram&utm_campaign=yalda&utm_link=yalda-ig')
  assert.equal(s.destination({ ...link, addUtm: false }), '/questionnaire?utm_link=yalda-ig')
  assert.equal(s.destination({ ...link, targetUrl: 'https://t.me/kiawosch' }), 'https://t.me/kiawosch?utm_source=instagram&utm_campaign=yalda')
})

test('the report adds links up per title, unique visitors counted once per title', () => {
  const links = [
    { id: 1, slug: 'a', title: ' یلدا  اینستاگرام', targetUrl: '/q', active: true },
    { id: 2, slug: 'b', title: 'یلدا اینستاگرام', targetUrl: '/q', active: true },
    { id: 3, slug: 'c', title: '', targetUrl: 'https://t.me/x', active: false },
  ]
  const { byLink, byTitle } = s.linkReportRows({
    links,
    clicks: [{ linkId: 1, clicks: 10 }, { linkId: 2, clicks: 5 }, { linkId: 3, clicks: 7 }],
    visits: [{ key: 'a', visitors: 8, views: 20, submitters: 2, forms: 2 }, { key: 'b', visitors: 4, views: 6, submitters: 1, forms: 1 }],
    titleVisits: [{ key: 'یلدا اینستاگرام', visitors: 11, views: 26, submitters: 3, forms: 3 }],
    orders: [{ slug: 'a', paid: 1, revenue: 1000000n }, { slug: 'b', paid: 2, revenue: 500000n }],
    questionnaires: [{ slug: 'a', started: 6, completed: 4, people: 4 }, { slug: 'b', started: 2, completed: 1, people: 1 }],
  })
  assert.deepEqual(byLink.map((l) => [l.slug, l.clicks, l.visitors, l.paid, l.revenue, l.external]), [['a', 10, 8, 1, 1000000, false], ['c', 7, 0, 0, 0, true], ['b', 5, 4, 2, 500000, false]])
  assert.deepEqual(byTitle.map((t) => [t.title, t.links, t.clicks, t.visitors, t.paid, t.revenue]), [['یلدا اینستاگرام', 2, 15, 11, 3, 1500000], ['', 1, 7, 0, 0, 0]])
  assert.deepEqual(byLink.map((l) => [l.slug, l.qStarted, l.qCompleted]), [['a', 6, 4], ['c', 0, 0], ['b', 2, 1]])
  assert.deepEqual(byTitle.map((t) => [t.title, t.qStarted, t.qCompleted, t.qPeople]), [['یلدا اینستاگرام', 8, 5, 5], ['', 0, 0, 0]])
})

test('the report trend lists every day of the range, a quiet day as 0', () => {
  const days = s.rangeDays(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-04T00:00:00Z'), [{ day: '2026-12-02', clicks: 3, visitors: 2 }], ['clicks', 'visitors'])
  assert.deepEqual(days, [{ day: '2026-12-01', clicks: 0, visitors: 0 }, { day: '2026-12-02', clicks: 3, visitors: 2 }, { day: '2026-12-03', clicks: 0, visitors: 0 }])
})
