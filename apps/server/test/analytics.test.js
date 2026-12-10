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

test('Do-Not-Track and Global Privacy Control record nothing', () => {
  assert.equal(a.optedOut({ headers: { dnt: '1' } }), true)
  assert.equal(a.optedOut({ headers: { 'sec-gpc': '1' } }), true)
  assert.equal(a.optedOut({ headers: {} }), false)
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
