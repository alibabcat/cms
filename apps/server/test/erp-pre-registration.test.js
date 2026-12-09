/**
 * A pre-registration course bought on the site: pick a day, pay the fixed deposit at Zibal,
 * then the server opens the ERP case, reports the deposit and the booked day.
 *
 * ERP, panel and Zibal are a fake fetch; the order tables are in-memory fakes.
 * Run: node --test test/erp-pre-registration.test.js (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.ERP_API_URL = 'http://erp.test/api'
process.env.ERP_WEBSITE_PAYMENT_TOKEN = 'website-token'
process.env.PANEL_API_URL = 'http://panel.test/api'
process.env.PANEL_SERVICE_TOKEN = 'panel-token'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const erp = await import('../src/services/erp.js')
const orders = await import('../src/routes/orders.js')

const plan = { planId: 'pl-web', planName: 'وب‌سایت' }
const preCourse = { id: 'pre-1', name: 'پیش‌ثبت‌نام', type: 'educational', eventType: null, website: {}, plans: [plan], preRegistration: true, preRegistrationAmount: 10_000_000 }
const ordinary = { id: 'c-1', name: 'دوره', type: 'educational', eventType: null, website: {}, plans: [{ planId: 'pl-1' }] }
let days = [{ date: '2026-12-13', full: false }, { date: '2026-12-14', full: true }]
let booking = [200, { data: { duplicate: false } }]
let daysFail = false
let daysUntil
let requests = []
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  const method = init.method || 'GET'
  requests.push({ key: `${method} ${u}`, headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null })
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body })
  if (u.endsWith('/public/courses')) return reply(200, { data: [preCourse, ordinary] })
  if (u.split('?')[0].endsWith('/public/pre-registration/days')) return daysFail ? reply(503, {}) : reply(200, daysUntil === undefined ? { data: days } : { data: days, until: daysUntil })
  if (u.includes('/course-orders')) return reply(200, { data: { proformaId: 'pf-1' } })
  if (u.endsWith('/website/deposit-payments')) return reply(200, { data: { transactionId: 'tx-1' } })
  if (u.endsWith('/website/consultation-bookings')) return reply(...booking)
  if (u.endsWith('/v1/request')) return reply(200, { result: 100, trackId: 99 })
  throw new Error(`unexpected request ${method} ${u}`)
}

// In-memory order table; update answers with the whole row, like the real one.
let rows
let created
function tables() {
  rows = new Map()
  created = []
  const items = [{ erpProductId: 'pre-1' }]
  Object.defineProperty(prisma, 'order', {
    configurable: true,
    value: {
      create: async ({ data }) => { const row = { id: 50, status: 'PENDING', ...data, items: data.items.create }; created.push(row); rows.set(50, row); return row },
      update: async ({ where, data }) => { const row = { ...rows.get(where.id), ...data }; rows.set(where.id, row); return row },
    },
  })
  Object.defineProperty(prisma, 'orderItem', { configurable: true, value: { findFirst: async (q) => (q.where.orderId ? items[0] : null) } })
  Object.defineProperty(prisma, 'setting', { configurable: true, value: { findUnique: async () => null } })
  Object.defineProperty(prisma, 'user', { configurable: true, value: { findUnique: async () => ({ ssoId: 'sub-1' }) } })
}
beforeEach(() => { requests = []; days = [{ date: '2026-12-13', full: false }, { date: '2026-12-14', full: true }]; booking = [200, { data: { duplicate: false } }]; daysFail = false; daysUntil = undefined; tables() })

const user = { id: 7, ssoId: 'sub-1', name: 'دانشجو', phone: '09120000000' }
const fields = { customerName: 'خریدار', customerPhone: '09120000000', customerEmail: '', note: '', nationalCode: '0012345678', birthDate: '1375/01/01', fatherName: 'پدر', province: 'تهران', city: 'تهران', address: 'خیابان' }
const fakeRes = () => ({ code: 0, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } })

test('a pre-registration course charges exactly its amount, not 0', async () => {
  const order = await orders.createCourseRegistration(user, fields, { erpProductId: 'pre-1', consultationDay: '2026-12-13' })
  assert.equal(order.total, 10_000_000)
  assert.equal(order.subtotal, 10_000_000)
  assert.equal(order.consultationDay, '2026-12-13')
  assert.equal(order.proformaId, undefined)
  const res = fakeRes()
  await orders.chargeOrder(res, order, null)
  const zibal = requests.find((r) => r.key.endsWith('/v1/request'))
  assert.equal(zibal.body.amount, 100_000_000) // rials
  assert.equal(res.code, 201)
  assert.match(res.body.payUrl, /start\/99$/)
  // No case is opened before the payment is confirmed.
  assert.equal(requests.some((r) => r.key.includes('course-orders')), false)
})

test('a pre-registration without a positive amount is refused, never charged 0', async () => {
  preCourse.preRegistrationAmount = null
  try {
    await assert.rejects(orders.createCourseRegistration(user, fields, { erpProductId: 'pre-1', consultationDay: '2026-12-13' }), { status: 400 })
  } finally { preCourse.preRegistrationAmount = 10_000_000 }
  assert.equal(created.length, 0)
})

test('refuses a Saturday or a full day at checkout', async () => {
  const pick = (consultationDay) => orders.createCourseRegistration(user, fields, { erpProductId: 'pre-1', consultationDay })
  await assert.rejects(pick('2026-12-19'), { status: 400 }) // a Saturday: the ERP does not list it
  await assert.rejects(pick('2026-12-14'), { status: 400 }) // listed but full
  await assert.rejects(pick(undefined), { status: 400 })
  daysFail = true
  await assert.rejects(pick('2026-12-13'), { status: 503 }) // never accept a day that could not be checked
  assert.equal(created.length, 0)
})

const paid = { id: 50, status: 'PAID', userId: 7, proformaId: null, total: 10_000_000, trackId: '99', consultationDay: '2026-12-13', erpReportedAt: null, erpBookingAt: null, customerPhone: '09120000000', customerName: 'خریدار' }

test('after payment issues the proforma on the website plan and reports deposit and day', async () => {
  rows.set(50, paid)
  const done = await erp.openPreRegistrationCase(paid)
  const issued = requests.find((r) => r.key.includes('course-orders'))
  assert.equal(issued.body.salesPlanId, 'pl-web')
  assert.deepEqual(requests.find((r) => r.key.endsWith('deposit-payments')).body, { proformaId: 'pf-1', amount: 10_000_000, trackId: 99 })
  const booked = requests.find((r) => r.key.endsWith('consultation-bookings'))
  assert.deepEqual(booked.body, { proformaId: 'pf-1', day: '2026-12-13' })
  assert.equal(booked.headers.authorization, 'Bearer website-token')
  assert.equal(done.proformaId, 'pf-1')
  assert.equal(done.erpTransactionId, 'tx-1')
  assert.ok(done.erpBookingAt instanceof Date)
})

test('retries posting the day until ERP has the case', async () => {
  rows.set(50, paid)
  booking = [409, { message: 'پرونده هنوز ساخته نشده است' }]
  const first = await erp.openPreRegistrationCase(paid)
  assert.equal(first.proformaId, 'pf-1')
  assert.ok(!first.erpBookingAt)
  assert.match(first.erpError, /پرونده/)
  // The retry does not issue a second proforma or repeat the deposit.
  requests = []
  booking = [200, { data: { duplicate: true } }]
  const second = await erp.reportBookingDay(first)
  assert.ok(second.erpBookingAt instanceof Date)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].body.day, '2026-12-13')
  // Once booked, nothing is sent again.
  requests = []
  await erp.reportBookingDay(second)
  assert.equal(requests.length, 0)
})

test('a day the ERP refuses for good is written on the order and marked not to retry', async () => {
  rows.set(50, { ...paid, proformaId: 'pf-1', erpReportedAt: new Date() })
  booking = [400, { message: 'این روز قابل رزرو نیست' }]
  const out = await erp.reportBookingDay(rows.get(50))
  assert.ok(!out.erpBookingAt)
  assert.ok(out.erpError.startsWith(erp.BOOKING_REFUSED))
})

test('an ordinary course still registers without payment', async () => {
  const order = await orders.createCourseRegistration(user, fields, { erpProductId: 'c-1' })
  assert.equal(order.total, 0)
  assert.equal(order.proformaId, 'pf-1')
  assert.equal(order.consultationDay, undefined)
  assert.equal(requests.some((r) => r.key.includes('pre-registration/days')), false)
})

test('retry: asks only for paid, unbooked pre-registrations older than a minute, never a refused booking', async () => {
  const wheres = []
  const original = prisma.order
  Object.defineProperty(prisma, 'order', { configurable: true, value: { ...original, findMany: async ({ where }) => { wheres.push(where); return [] } } })
  const before = Date.now()
  await erp.retryUnreportedDeposits()
  const w = wheres.find((x) => x.consultationDay)
  assert.deepEqual([w.status, w.consultationDay, w.erpBookingAt], ['PAID', { not: null }, null])
  assert.deepEqual(w.OR, [{ erpError: null }, { NOT: { erpError: { startsWith: erp.BOOKING_REFUSED } } }])
  assert.ok(w.paidAt.lt.getTime() <= Date.now() - 59_000 && w.paidAt.lt.getTime() >= before - 61_000)
})

test('a case that can never open (no course item, no plan) is marked so the retry stops', async () => {
  rows.set(50, paid)
  Object.defineProperty(prisma, 'orderItem', { configurable: true, value: { findFirst: async () => null } })
  const noItem = await erp.openPreRegistrationCase(paid)
  assert.ok(noItem.erpError.startsWith(erp.BOOKING_REFUSED))
  tables(); rows.set(50, paid)
  const saved = preCourse.plans
  preCourse.plans = []
  try {
    const noPlan = await erp.openPreRegistrationCase(paid)
    assert.ok(noPlan.erpError.startsWith(erp.BOOKING_REFUSED))
  } finally { preCourse.plans = saved }
  // A transient failure is not marked.
  tables(); rows.set(50, paid)
  const real = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('ECONNREFUSED') }
  try {
    const down = await erp.openPreRegistrationCase(paid)
    assert.ok(!down.erpError.startsWith(erp.BOOKING_REFUSED))
  } finally { globalThis.fetch = real }
})

test('a later successful deposit report keeps a booking refusal on the order', async () => {
  const refused = `${erp.BOOKING_REFUSED}: این روز قابل رزرو نیست`
  const done = await erp.reportDeposit({ ...paid, proformaId: 'pf-1', erpError: refused })
  assert.ok(done.erpReportedAt)
  assert.equal(done.erpError, refused)
  const other = await erp.reportDeposit({ ...paid, proformaId: 'pf-1', erpError: 'old deposit error' })
  assert.equal(other.erpError, null)
})

const coursePlans = async (productId) => {
  const layer = orders.default.stack.find((l) => l.route?.path === '/course-plans/:productId')
  const res = fakeRes()
  await layer.route.stack[0].handle({ params: { productId } }, res)
  return res
}
const daysRequests = () => requests.filter((r) => r.key.includes('pre-registration/days'))

test("course-plans asks the ERP for that product's days and passes until through", async () => {
  daysUntil = '2026-12-20'
  const res = await coursePlans('pre-1')
  assert.equal(daysRequests().length, 1)
  assert.match(daysRequests()[0].key, /\?productId=pre-1$/)
  assert.deepEqual(res.body.days, [{ date: '2026-12-13', full: false }, { date: '2026-12-14', full: true }])
  assert.equal(res.body.until, '2026-12-20')
})

test('course-plans: until is null when the ERP omits it or cannot be asked', async () => {
  assert.equal((await coursePlans('pre-1')).body.until, null)
  daysFail = true
  const res = await coursePlans('pre-1')
  assert.equal(res.body.days, null)
  assert.equal(res.body.until, null)
})

test("registration checks the day against the product's days", async () => {
  await orders.createCourseRegistration(user, fields, { erpProductId: 'pre-1', consultationDay: '2026-12-13' })
  assert.match(daysRequests()[0].key, /\?productId=pre-1$/)
})
