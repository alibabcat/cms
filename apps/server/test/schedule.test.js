/**
 * lib/schedule.js: the admin's scheduled events (lives, webinars, launches) and
 * what the public /events page and the home strip get.
 *
 * Run: pnpm test (apps/server)
 */
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const s = await import('../src/lib/schedule.js')

test('the form is cleaned: title and start required, link http(s) or a site path', () => {
  const { data, error } = s.cleanScheduleInput({
    title: '  لایو اینستاگرام ',
    description: ' تحلیل بازار \n',
    startsAt: '2026-12-25T20:00:00+03:30',
    linkUrl: 'https://instagram.com/kiawosch',
    linkLabel: '',
    imageUrl: '',
    published: true,
  })
  assert.equal(error, undefined)
  assert.deepEqual(data, {
    title: 'لایو اینستاگرام',
    description: 'تحلیل بازار',
    startsAt: new Date('2026-12-25T16:30:00Z'),
    endsAt: null,
    linkUrl: 'https://instagram.com/kiawosch',
    linkLabel: '',
    imageUrl: '',
    published: true,
  })

  assert.match(s.cleanScheduleInput({ startsAt: '2026-12-25T20:00:00Z' }).error, /عنوان/)
  assert.match(s.cleanScheduleInput({ title: 'x', startsAt: 'nope' }).error, /زمان/)
  assert.match(s.cleanScheduleInput({ title: 'x', startsAt: '2026-12-25T20:00:00Z', linkUrl: 'javascript:alert(1)' }).error, /لینک/)
  assert.match(s.cleanScheduleInput({ title: 'x', startsAt: '2026-12-25T20:00:00Z', endsAt: '2026-12-25T19:00:00Z' }).error, /پایان/)
  assert.equal(s.cleanScheduleInput({ title: 'x', startsAt: '2026-12-25T20:00:00Z', linkUrl: '/courses' }).data.linkUrl, '/courses')
  assert.equal(s.cleanScheduleInput({ title: 'x', startsAt: '2026-12-25T20:00:00Z', linkUrl: '//evil.example' }).error !== undefined, true)
})

test('an event is upcoming, live until its end (or 3 hours), then past', () => {
  const start = new Date('2026-12-25T16:30:00Z')
  const e = { startsAt: start, endsAt: null }
  assert.equal(s.phaseOf(e, new Date('2026-12-25T16:00:00Z')), 'upcoming')
  assert.equal(s.phaseOf(e, new Date('2026-12-25T18:00:00Z')), 'live')
  assert.equal(s.phaseOf(e, new Date('2026-12-25T19:31:00Z')), 'past')
  const withEnd = { startsAt: start, endsAt: new Date('2026-12-25T17:00:00Z') }
  assert.equal(s.phaseOf(withEnd, new Date('2026-12-25T17:01:00Z')), 'past')
})

test('the public list: published only, live and upcoming first by start, past newest first and capped', () => {
  const now = new Date('2026-12-25T12:00:00Z')
  const at = (iso, extra = {}) => ({ id: iso, title: iso, startsAt: new Date(iso), endsAt: null, published: true, ...extra })
  const rows = [
    at('2026-12-27T12:00:00Z'),
    at('2026-12-26T12:00:00Z'),
    at('2026-12-25T11:00:00Z'), // live
    at('2026-12-26T00:00:00Z', { published: false }),
    ...Array.from({ length: 8 }, (_, i) => at(`2026-11-0${i + 1}T12:00:00Z`)),
  ]
  const out = s.publicSchedule(rows, now)
  assert.equal(out.now, now.toISOString())
  assert.deepEqual(out.upcoming.map((e) => [e.id, e.phase]), [
    ['2026-12-25T11:00:00Z', 'live'],
    ['2026-12-26T12:00:00Z', 'upcoming'],
    ['2026-12-27T12:00:00Z', 'upcoming'],
  ])
  assert.equal(out.past.length, 6)
  assert.equal(out.past[0].id, '2026-11-08T12:00:00Z')
  assert.equal('published' in out.upcoming[0], false)
})

test('an image is https or a site path; http is refused (the site is https)', () => {
  const base = { title: 'x', startsAt: '2026-12-25T20:00:00Z' }
  assert.equal(s.cleanScheduleInput({ ...base, imageUrl: 'https://cdn.example/a.jpg' }).data.imageUrl, 'https://cdn.example/a.jpg')
  assert.equal(s.cleanScheduleInput({ ...base, imageUrl: '/uploads/a.jpg' }).data.imageUrl, '/uploads/a.jpg')
  assert.match(s.cleanScheduleInput({ ...base, imageUrl: 'http://cdn.example/a.jpg' }).error, /تصویر/)
  assert.match(s.cleanScheduleInput({ ...base, imageUrl: 'javascript:alert(1)' }).error, /تصویر/)
})
