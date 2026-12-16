/** lib/analytics.js, lib/csv.js and lib/picker-settings.js. Run: npm test (apps/server) */
process.env.JWT_SECRET ||= 'test'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const a = await import('../src/lib/analytics.js')
const { toCsv, csvCell } = await import('../src/lib/csv.js')
const { cleanPickerSettings, PICKER_DEFAULTS } = await import('../src/lib/picker-settings.js')

test('events: unknown names and bad fields are dropped; a bad visitor id refuses the batch', () => {
  assert.match(a.cleanEvents({ visitorId: 'x' }).error, /visitor/)
  const { rows } = a.cleanEvents({
    visitorId: 'abcdef123456',
    device: 'mobile',
    utm: { source: 'Instagram', campaign: 'yalda' },
    events: [
      { name: 'card_select', instructor: 'Ali-Rezaei', courseId: 'p1', path: '/courses/x' },
      { name: 'delete_everything' },
      { name: 'profile_view', instructor: '../etc', path: 'http://evil' },
    ],
  })
  assert.equal(rows.length, 2)
  assert.deepEqual([rows[0].instructor, rows[0].source, rows[0].device, rows[0].path], ['ali-rezaei', 'instagram', 'mobile', '/courses/x'])
  assert.deepEqual([rows[1].instructor, rows[1].path], ['', ''])
  const many = a.cleanEvents({ visitorId: 'abcdef123456', events: Array(100).fill({ name: 'course_view' }) })
  assert.equal(many.rows.length, a.MAX_EVENTS_PER_REQUEST)
})

test('Do-Not-Track and Global Privacy Control do not stop tracking', () => {
  assert.equal(a.optedOut, undefined)
})

test('the per-IP limiter refuses past its budget and resets after the window', () => {
  let t = 0
  const allow = a.makeLimiter({ max: 10, windowMs: 1000, now: () => t })
  assert.equal(allow('ip', 8), true)
  assert.equal(allow('ip', 5), false)
  assert.equal(allow('other', 5), true)
  t = 2000
  assert.equal(allow('ip', 5), true)
})

test('report range: both days included, last 30 days by default', () => {
  const r = a.reportRange({ from: '2026-12-01', to: '2026-12-02' })
  assert.equal(r.from.toISOString(), '2026-12-01T00:00:00.000Z')
  assert.equal(r.to.toISOString(), '2026-12-03T00:00:00.000Z')
  const d = a.reportRange({}, new Date('2026-12-10T15:00:00Z'))
  assert.equal(d.to.toISOString(), '2026-12-11T00:00:00.000Z')
  assert.equal((d.to - d.from) / 86400000, 30)
})

test('per-teacher rows: rates use visitors in the same range, null without a denominator', () => {
  const rows = a.instructorRows(
    [
      { name: 'profile_view', instructor: 'ali', events: 12, visitors: 10 },
      { name: 'instructor_choose', instructor: 'ali', events: 3, visitors: 2 },
      { name: 'video_play', instructor: 'ali', events: 7, visitors: 5 },
    ],
    [{ slug: 'ali', name: 'علی' }, { slug: 'sara', name: 'سارا' }],
  )
  const ali = rows.find((r) => r.slug === 'ali')
  assert.deepEqual([ali.name, ali.profileViews, ali.chosen, ali.videoPlays, ali.profileToChoice], ['علی', 10, 2, 7, 20])
  assert.equal(rows.find((r) => r.slug === 'sara').profileToChoice, null)
})

test('CSV: BOM for Excel, quoting, and no formula injection', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  assert.equal(csvCell('a,b'), '"a,b"')
  const csv = toCsv([['نام', (r) => r.n]], [{ n: 'علی' }])
  assert.equal(csv, '\uFEFFنام\r\nعلی\r\n')
})

test('picker settings: defaults, cleaned values, bad JSON refused', () => {
  assert.deepEqual(cleanPickerSettings(undefined).value, { ...PICKER_DEFAULTS, faqs: [] })
  const { value } = cleanPickerSettings(JSON.stringify({ order: 'rotate', effects: 'false', faqs: [{ q: 'س', a: 'ج' }, { q: '' }], extra: 1 }))
  assert.equal(value.order, 'rotate')
  assert.equal(value.effects, false)
  assert.deepEqual(value.faqs, [{ q: 'س', a: 'ج' }])
  assert.equal('extra' in value, false)
  assert.match(cleanPickerSettings('{nope').error, /نامعتبر/)
})

test('page views carry every UTM field, utm_date folded to 1405_09_10', () => {
  const { rows } = a.cleanEvents({
    visitorId: 'abcdef123456',
    utm: { source: 'Telegram', medium: 'social', campaign: 'questionnaire', term: 'trading', content: 'story1', date: '۱۴۰۵/۹/۱۰' },
    events: [{ name: 'page_view', path: '/questionnaire' }],
  })
  assert.equal(rows.length, 1)
  assert.deepEqual(
    [rows[0].name, rows[0].source, rows[0].term, rows[0].content, rows[0].utmDate, rows[0].path],
    ['page_view', 'telegram', 'trading', 'story1', '1405_09_10', '/questionnaire'],
  )
})

test('the short link a visitor came through (utm_link) is kept as a slug, anything else dropped', () => {
  const row = (link) => a.cleanEvents({ visitorId: 'abcdef123456', utm: { link }, events: [{ name: 'page_view', path: '/' }] }).rows[0].shortLink
  assert.equal(row('Yalda-IG'), 'yalda-ig')
  assert.equal(row('../admin'), '')
  assert.equal(row(undefined), '')
})

test('page paths are decoded, without query or trailing slash, and only site paths', () => {
  assert.equal(a.cleanPath('/articles/%D8%A8%D8%A7%D8%B2%D8%A7%D8%B1/?utm_source=x#top'), '/articles/بازار')
  assert.equal(a.cleanPath('/'), '/')
  assert.equal(a.cleanPath('//evil.example/x'), '')
  assert.equal(a.cleanPath('https://evil.example'), '')
  assert.equal(a.cleanPath('/bad%E0%A4%A'), '/bad%E0%A4%A')
})

test('clicks, forms and leaving a page keep their fields; nonsense is bounded', () => {
  const { rows } = a.cleanEvents({
    visitorId: 'visitor-12345',
    events: [
      { name: 'click', path: '/courses', kind: 'whatsapp', label: '  پیام   در واتساپ ', target: 'https://wa.me/989121234567' },
      { name: 'click', path: '/', kind: 'something-else', label: 'x' },
      { name: 'form_start', path: '/contact', kind: 'contact', label: 'contact' },
      { name: 'page_leave', path: '/courses', durationSec: 99999, scrollPct: 140 },
      { name: 'page_leave', path: '/courses', durationSec: 'abc', scrollPct: -5 },
      { name: 'click', path: '/', durationSec: 50 },
    ],
  })
  assert.equal(rows.length, 6)
  assert.deepEqual([rows[0].kind, rows[0].label, rows[0].target], ['whatsapp', 'پیام در واتساپ', 'https://wa.me/989121234567'])
  assert.equal(rows[1].kind, 'button')
  assert.equal(rows[2].kind, 'contact')
  assert.deepEqual([rows[3].durationSec, rows[3].scrollPct], [7200, 100])
  assert.deepEqual([rows[4].durationSec, rows[4].scrollPct], [0, 0])
  assert.equal(rows[5].durationSec, 0, 'only page_leave carries a duration')
})

test('paid orders are summed per campaign and date, and a campaign with sales but no views is still listed', () => {
  const sums = a.orderSums([
    { source: 'instagram', medium: 'story', campaign: 'yalda', utmDate: '1405_09_10', paid: 2, revenue: 4000000n },
    { source: 'instagram', medium: 'post', campaign: 'yalda', utmDate: '1405_09_12', paid: 1, revenue: 1000000n },
    { source: 'telegram', medium: '', campaign: 'nowruz', utmDate: '', paid: 1, revenue: 500000n },
  ])
  assert.deepEqual(sums.byCampaign.get('yalda'), { paidOrders: 3, revenue: 5000000 })
  assert.deepEqual(sums.byUtmDate.get('1405_09_10'), { paidOrders: 2, revenue: 4000000 })
  const rows = a.withSales([{ campaign: 'yalda', views: 10, visitors: 4 }], sums.byCampaign, (r) => r.campaign, (key) => ({ campaign: key, views: 0, visitors: 0 }))
  assert.deepEqual(rows, [
    { campaign: 'yalda', views: 10, visitors: 4, paidOrders: 3, revenue: 5000000 },
    { campaign: 'nowruz', views: 0, visitors: 0, paidOrders: 1, revenue: 500000 },
  ])
})

test('form events become started / sent / abandoned per form', () => {
  const rows = a.formRows([
    { form: 'contact', path: '/contact', name: 'form_start', visitors: 10 },
    { form: 'contact', path: '/contact', name: 'form_submit', visitors: 6 },
    { form: 'contact', path: '/contact', name: 'form_abandon', visitors: 3 },
    { form: 'newsletter', path: '/', name: 'form_start', visitors: 2 },
  ])
  assert.deepEqual(rows[0], { form: 'contact', path: '/contact', started: 10, submitted: 6, abandoned: 3 })
  assert.equal(rows[1].form, 'newsletter')
})
