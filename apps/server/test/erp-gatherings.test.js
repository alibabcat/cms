/**
 * Gatherings defined in the ERP (lib/catalogue.js): a non-educational product whose
 * event type is meetup is sold here like an events.json gathering, at the ERP's
 * price, keyed by its product id; and it can never pass as a (free) course.
 *
 * The ERP is a fake fetch. Run: npm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.ERP_API_URL = 'http://erp.test/api'
process.env.PANEL_API_URL = 'http://panel.test/api'
process.env.PANEL_SERVICE_TOKEN = 'token'

const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default

const gathering = {
  id: 'g-uuid', code: 'EV1', name: 'دورهمی آذر', type: 'non_educational', eventType: 'meetup',
  totalAmount: '3000000', capacity: 40, plans: [{ planId: 'pl-1' }], startDate: '2026-12-10T20:30:00.000Z', startTime: '17:00', salesEndDate: null,
  website: { slug: 'dorehami-2', closed: false, gathering: { city: 'تهران', newcomersOnly: true } },
}
const course = { id: 'c-uuid', code: 'ED1', name: 'دوره', type: 'educational', eventType: null, website: {} }
// What the CRM answers a discount preview with, through the panel; each test sets it.
let preview = []
let previewBody = null
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('http://panel.test/')) return new Response(JSON.stringify({ data: [course, gathering] }), { status: 200 })
  previewBody = JSON.parse(init.body)
  return new Response(JSON.stringify({ data: preview }), { status: 200 })
}

const { getEventById, getPublishedEvents, tehranInstant, eventIdOf } = await import('../src/lib/catalogue.js')
const { erpCourse, gatheringDiscount } = await import('../src/services/erp.js')

test('an ERP gathering is found by its product id, at the ERP price, keyed by erpEventId', async () => {
  const e = await getEventById('g-uuid')
  assert.equal(e.title, 'دورهمی آذر')
  assert.equal(e.price, 3_000_000)
  assert.equal(e.capacity, 40)
  assert.equal(e.newcomersOnly, true)
  assert.deepEqual(e.key, { erpEventId: 'g-uuid' })
  // 17:00 in Tehran on the ERP's day.
  assert.equal(e.startsAt.toISOString(), '2026-12-11T13:30:00.000Z')
  assert.equal(e.closesAt.toISOString(), e.startsAt.toISOString())
  assert.equal(e.noTime, false)
})

test('events.json ids still resolve, and a course is not a gathering', async () => {
  assert.equal((await getEventById(1))?.key.eventId, 1)
  assert.equal(await getEventById('c-uuid'), null)
  const ids = (await getPublishedEvents()).map((e) => e.id)
  assert.ok(ids.includes(1) && ids.includes('g-uuid') && !ids.includes('c-uuid'))
})

test('a gathering cannot be registered as a free course', async () => {
  assert.equal(await erpCourse('g-uuid'), null)
  assert.equal((await erpCourse('c-uuid'))?.id, 'c-uuid')
})

test('a CRM discount code is priced on the plan the proforma will use; a refusal carries the CRM reason', async () => {
  const buyer = { ssoId: 'sub-1', phone: '09120000000', name: 'نام' }
  preview = [{ planId: 'other', discountApplied: true, discountAmount: 1 }, { planId: 'pl-1', discountApplied: true, discountAmount: '600000' }]
  assert.equal(await gatheringDiscount(buyer, 'g-uuid', 'KIA20'), 600_000)
  assert.deepEqual(previewBody, { productId: 'g-uuid', mobile: '09120000000', fullName: 'نام', discountCode: 'KIA20' })
  preview = [{ planId: 'pl-1', discountApplied: false, discountAmount: 0, discountReason: 'کد تخفیف برای این محصول نیست' }]
  await assert.rejects(gatheringDiscount(buyer, 'g-uuid', 'KIA20'), { message: 'کد تخفیف برای این محصول نیست', status: 400 })
  // Signed in without an SSO account: no lead to price it for.
  await assert.rejects(gatheringDiscount({ phone: '0912' }, 'g-uuid', 'KIA20'), { status: 401 })
})

test('helpers', () => {
  assert.equal(tehranInstant(null, '10:00'), null)
  assert.equal(tehranInstant('2026-12-11T00:00:00.000Z', 'bad').toISOString(), '2026-12-10T20:30:00.000Z')
  assert.equal(eventIdOf({ eventId: 1, erpEventId: null }), 1)
  assert.equal(eventIdOf({ eventId: null, erpEventId: 'g' }), 'g')
  assert.equal(eventIdOf({ eventId: null, erpEventId: null }), null)
})

test('an ERP slug is Latin only: a Persian one falls back to the code, and with neither the item has no slug', async () => {
  const { erpSlug } = await import('../src/lib/catalogue.js')
  assert.equal(erpSlug({ code: 'EV1', website: { slug: ' Dorehami-2 ' } }), 'dorehami-2')
  assert.equal(erpSlug({ code: 'EV1', website: { slug: 'دورهمی-آذر' } }), 'ev1')
  assert.equal(erpSlug({ code: 'EV1', website: { slug: 'a b' } }), 'ev1')
  assert.equal(erpSlug({ code: 'کد', website: { slug: 'دورهمی' } }), null)
  assert.equal(erpSlug({ code: 'EV1' }), 'ev1')
})
