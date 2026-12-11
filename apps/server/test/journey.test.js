/**
 * lib/journey.js: a person's path through the site, as the CRM lead and the admin get it.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { summarizeJourney, journeyText } = await import('../src/lib/journey.js')
const { cleanAttribution } = await import('../src/services/crm.js')

const at = (iso) => new Date(iso)
const events = [
  { name: 'page_view', path: '/', source: 'instagram', medium: 'story', campaign: 'yalda', utmDate: '1405_09_10', createdAt: at('2026-12-01T08:00:00Z') },
  { name: 'page_leave', path: '/', durationSec: 90, createdAt: at('2026-12-01T08:01:30Z') },
  { name: 'click', path: '/', kind: 'whatsapp', label: 'واتساپ', target: 'https://wa.me/98912', source: 'instagram', medium: 'story', campaign: 'yalda', utmDate: '1405_09_10', createdAt: at('2026-12-01T08:01:00Z') },
  { name: 'page_view', path: '/courses/forex', source: 'telegram', medium: 'channel', campaign: 'nowruz', utmDate: '1405_09_12', createdAt: at('2026-12-03T10:00:00Z') },
  { name: 'page_view', path: '/courses/forex', source: 'telegram', medium: 'channel', campaign: 'nowruz', utmDate: '1405_09_12', createdAt: at('2026-12-03T10:05:00Z') },
  { name: 'video_play', path: '/courses/forex', videoId: '/v.mp4', createdAt: at('2026-12-03T10:06:00Z') },
  { name: 'form_submit', path: '/questionnaire', kind: 'q', createdAt: at('2026-12-03T10:20:00Z') },
]

test('the journey has the first campaign, every campaign since, the pages and the actions', () => {
  const j = summarizeJourney(events, ['visitor-1', 'visitor-1', ''])
  assert.deepEqual(j.visitorIds, ['visitor-1'])
  assert.equal(j.firstSeen, '2026-12-01T08:00:00.000Z')
  assert.equal(j.lastSeen, '2026-12-03T10:20:00.000Z')
  assert.equal(j.days, 2)
  assert.equal(j.pageViews, 3)
  assert.equal(j.readingMinutes, 1.5)
  assert.deepEqual([j.firstTouch.campaign, j.firstTouch.landingPage], ['yalda', '/'])
  assert.equal(j.lastTouch.campaign, 'nowruz')
  assert.deepEqual(j.campaigns.map((c) => [c.campaign, c.utmDate, c.pageViews]), [['yalda', '1405_09_10', 1], ['nowruz', '1405_09_12', 2]])
  assert.deepEqual(j.pages, [{ path: '/courses/forex', views: 2 }, { path: '/', views: 1 }])
  assert.deepEqual([j.videoPlays, j.contactClicks, j.formsSubmitted], [1, 1, 1])
  assert.equal(j.clicks[0].kind, 'whatsapp')
})

test('no events, no journey; the text names the first campaign and the pages', () => {
  assert.equal(summarizeJourney([]), null)
  assert.equal(journeyText(null), '')
  const text = journeyText(summarizeJourney(events, ['visitor-1']))
  assert.match(text, /اولین بازدید: 2026-12-01 از instagram \/ story \/ yalda \/ 1405_09_10/)
  assert.match(text, /\/courses\/forex ×2/)
})

test('a form keeps the browser id that ties it to the journey; a malformed one is dropped', () => {
  assert.equal(cleanAttribution({ visitorId: 'abc-123_XYZ', landingPage: '/' }).visitorId, 'abc-123_XYZ')
  assert.equal(cleanAttribution({ visitorId: 'bad id!', landingPage: '/' }).visitorId, undefined)
  assert.deepEqual(cleanAttribution({ visitorId: 'abc-123_XYZ' }), { visitorId: 'abc-123_XYZ' })
})
