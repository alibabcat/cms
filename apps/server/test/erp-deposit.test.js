/**
 * services/erp.js: selling a course's بیعانه and reporting it to the ERP.
 *
 * Upstreams (ERP, panel-api, CRM) are a fake fetch; the order table is a fake
 * prisma.order. What matters: the ERP's plans are offered as it sends them, the
 * report carries the order's amount and track id, success and failure are both
 * written on the order, and nothing that is not a paid, unreported deposit is
 * ever sent.
 *
 * Run: npm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.ERP_API_URL = 'http://erp.test/api'
process.env.ERP_WEBSITE_PAYMENT_TOKEN = 'website-token'
process.env.PANEL_API_URL = 'http://panel.test/api'
process.env.PANEL_SERVICE_TOKEN = 'panel-token'
process.env.CRM_INBOUND_URL = 'http://crm.test/api/integrations/leads/inbound'
process.env.CRM_API_KEY = 'crm-key'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const erp = await import('../src/services/erp.js')

const updates = []
Object.defineProperty(prisma, 'order', {
  configurable: true,
  value: { update: async ({ where, data }) => { updates.push({ id: where.id, ...data }); return { id: where.id, ...data } } },
})

let requests = []
/** routes: { 'METHOD url-or-url-suffix': [status, body] } */
function upstream(routes) {
  requests = []
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET'
    const key = `${method} ${url}`
    requests.push({ key, headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null })
    const hit = Object.entries(routes).find(([k]) => {
      const [m, suffix] = k.split(' ')
      return m === method && String(url).endsWith(suffix)
    })
    if (!hit) throw new Error(`unexpected request ${key}`)
    const [status, body] = hit[1]
    return { ok: status < 400, status, json: async () => body }
  }
}
beforeEach(() => { updates.length = 0 })

const user = { id: 7, ssoId: 'sub-1', name: 'دانشجو', phone: '09120000000', email: '' }

test('plans: the ERP course carries its plans and their بیعانه, no sign-in needed', async () => {
  const plans = [{ planId: 'p-inst', planName: 'اقساطی', netAmount: 50_000_000, deposit: 5_000_000 }]
  upstream({ 'GET http://erp.test/api/public/courses': [200, { data: [{ id: 'prod-1', name: 'دوره', plans }] }] })
  assert.deepEqual((await erp.erpCourse('prod-1')).plans, plans)
  assert.equal(requests.some((r) => r.key.includes('panel.test')), false)
})

test('plans: while the ERP is down, the last list it answered is used', async () => {
  // The test above left a good answer behind.
  upstream({ 'GET http://erp.test/api/public/courses': [503, {}] })
  assert.equal((await erp.erpCourse('prod-1')).plans[0].planId, 'p-inst')
  globalThis.fetch = async () => { throw new Error('fetch failed') }
  assert.equal((await erp.erpCourse('prod-1')).plans[0].planId, 'p-inst')
})

test('proforma: a buyer without an SSO account is refused before anything is called', async () => {
  upstream({})
  await assert.rejects(erp.issueProforma({ ...user, ssoId: null }, 'p-inst'), (e) => e.status === 401)
  assert.equal(requests.length, 0)
})

test('course: a passed sales end date marks it ended; an unknown id is null', async () => {
  upstream({ 'GET http://erp.test/api/public/courses': [200, { data: [{ id: 'prod-1', name: 'دوره', salesEndDate: '2020-01-01T00:00:00Z' }] }] })
  assert.equal((await erp.erpCourse('prod-1')).salesEnded, true)
  assert.equal(await erp.erpCourse('nope'), null)
})

const paidOrder = { id: 31, status: 'PAID', proformaId: 'pf-1', total: 5_000_000, trackId: '123456', erpReportedAt: null }

test('report: a paid deposit is sent with its amount and track id, and marked reported', async () => {
  upstream({ 'POST http://erp.test/api/website/deposit-payments': [200, { data: { transactionId: 'tx-9', duplicate: false } }] })
  await erp.reportDeposit(paidOrder)
  const sent = requests[0]
  assert.equal(sent.headers.authorization, 'Bearer website-token')
  assert.deepEqual(sent.body, { proformaId: 'pf-1', amount: 5_000_000, trackId: 123456 })
  assert.equal(updates.length, 1)
  assert.equal(updates[0].erpTransactionId, 'tx-9')
  assert.equal(updates[0].erpError, null)
  assert.ok(updates[0].erpReportedAt instanceof Date)
})

test('report: a refusal is written on the order and it stays unreported', async () => {
  upstream({ 'POST http://erp.test/api/website/deposit-payments': [409, { message: 'پرونده مالی این پیش‌فاکتور هنوز در ERP ساخته نشده است' }] })
  await erp.reportDeposit(paidOrder)
  assert.equal(updates.length, 1)
  assert.equal(updates[0].erpReportedAt, undefined)
  assert.match(updates[0].erpError, /پرونده مالی/)
})

test('report: an unreachable ERP is written on the order, never thrown', async () => {
  globalThis.fetch = async () => { throw new Error('ECONNREFUSED') }
  await erp.reportDeposit(paidOrder)
  assert.match(updates[0].erpError, /ERP/)
})

test('report: nothing is sent for an unpaid, non-course or already reported order', async () => {
  upstream({})
  await erp.reportDeposit({ ...paidOrder, status: 'PENDING' })
  await erp.reportDeposit({ ...paidOrder, proformaId: null })
  await erp.reportDeposit({ ...paidOrder, erpReportedAt: new Date() })
  // A course registration with nothing paid: no payment to report.
  await erp.reportDeposit({ ...paidOrder, total: 0, trackId: null })
  assert.equal(requests.length, 0)
  assert.equal(updates.length, 0)
})

test('plan: a registration goes on the one-payment plan, else the first, else none', () => {
  const inst = { planId: 'inst', prepayment: 350, installments: [{ amount: 1 }] }
  const cash = { planId: 'cash', prepayment: 0, installments: [] }
  assert.equal(erp.defaultPlan([inst, cash]).planId, 'cash')
  assert.equal(erp.defaultPlan([inst]).planId, 'inst')
  assert.equal(erp.defaultPlan([
    { planId: 'high', deposit: 3_000_000, prepayment: 0, installments: [] },
    { planId: 'low', deposit: 2_000_000, prepayment: 0, installments: [] },
  ]).planId, 'low')
  assert.equal(erp.defaultPlan([]), null)
  assert.equal(erp.defaultPlan(undefined), null)
})

test('an ERP image goes to the browser through the site, never at the ERP address', () => {
  assert.equal(erp.erpAsset('/uploads/products/a b.jpg'), '/erp-media/uploads/products/a%20b.jpg')
  assert.equal(erp.erpAsset('http://erp.test/uploads/x.png'), '/erp-media/uploads/x.png')
  assert.equal(erp.erpAsset('https://cdn.example/x.png'), 'https://cdn.example/x.png')
  assert.equal(erp.erpAsset(''), '')
})

// ---- A gathering bought on the site: its پرونده مالی is opened after payment ----

/** The order's ERP gathering item and its buyer's SSO account, as the fake tables hold them. */
function gatheringTables(erpEventId = 'g-1') {
  // Like the real table, an update answers with the whole row.
  const rows = new Map()
  Object.defineProperty(prisma, 'order', {
    configurable: true,
    value: { update: async ({ where, data }) => {
      updates.push({ id: where.id, ...data })
      const row = { ...(rows.get(where.id) || paidGathering), ...data }
      rows.set(where.id, row)
      return row
    } },
  })
  Object.defineProperty(prisma, 'orderItem', { configurable: true, value: { findFirst: async () => (erpEventId ? { erpEventId } : null) } })
  Object.defineProperty(prisma, 'user', { configurable: true, value: { findUnique: async () => ({ ssoId: 'sub-1' }) } })
}
const gatheringList = { data: [{ id: 'g-1', name: 'دورهمی', eventType: 'meetup', plans: [{ planId: 'gp', planName: 'نقدی', netAmount: 2_500_000, deposit: 0 }] }] }
const paidGathering = { id: 40, status: 'PAID', proformaId: null, userId: 7, total: 2_500_000, trackId: '555', customerPhone: '09121111111', customerName: 'خریدار', erpReportedAt: null, customerEmail: 'b@x.co', nationalCode: '0012345678', city: 'تهران', province: 'تهران', fatherName: '', note: '  ' }

test('gathering: once paid, its proforma is issued on its plan and the full payment reported', async () => {
  gatheringTables()
  upstream({
    'GET http://erp.test/api/public/courses': [200, gatheringList],
    'POST http://panel.test/api/service/students/sub-1/course-orders': [200, { data: { proformaId: 'pf-g' } }],
    'POST http://erp.test/api/website/deposit-payments': [200, { data: { transactionId: 'tx-g' } }],
  })
  await erp.openGatheringCase(paidGathering)
  const issued = requests.find((r) => r.key.includes('course-orders'))
  // Everything the buyer filled in goes with it; empty answers stay out.
  assert.deepEqual(issued.body, { salesPlanId: 'gp', mobile: '09121111111', fullName: 'خریدار', email: 'b@x.co', customValues: { national_id: '0012345678', state: 'تهران', city: 'تهران' } })
  const reported = requests.find((r) => r.key.includes('deposit-payments'))
  assert.deepEqual(reported.body, { proformaId: 'pf-g', amount: 2_500_000, trackId: 555 })
  assert.equal(updates[0].proformaId, 'pf-g')
  assert.equal(updates.at(-1).erpTransactionId, 'tx-g')
})

test('gathering: the case not open yet keeps the proforma and leaves the report to the retry', async () => {
  gatheringTables()
  upstream({
    'GET http://erp.test/api/public/courses': [200, gatheringList],
    'POST http://panel.test/api/service/students/sub-1/course-orders': [200, { data: { proformaId: 'pf-g' } }],
    'POST http://erp.test/api/website/deposit-payments': [409, { message: 'پرونده مالی این پیش‌فاکتور هنوز در ERP ساخته نشده است' }],
  })
  await erp.openGatheringCase(paidGathering)
  assert.equal(updates[0].proformaId, 'pf-g')
  assert.match(updates.at(-1).erpError, /پرونده مالی/)
})

test('gathering: nothing is issued unpaid, free, already issued, or for a non-ERP gathering', async () => {
  gatheringTables()
  upstream({})
  await erp.openGatheringCase({ ...paidGathering, status: 'PENDING' })
  await erp.openGatheringCase({ ...paidGathering, total: 0 })
  await erp.openGatheringCase({ ...paidGathering, proformaId: 'pf-old' })
  gatheringTables(null)
  await erp.openGatheringCase(paidGathering)
  assert.equal(requests.length, 0)
  assert.equal(updates.length, 0)
})

test('gathering: a gathering with no plan in the ERP is written on the order, not thrown', async () => {
  gatheringTables()
  upstream({ 'GET http://erp.test/api/public/courses': [200, { data: [{ ...gatheringList.data[0], plans: [] }] }] })
  await erp.openGatheringCase(paidGathering)
  assert.match(updates[0].erpError, /طرح فروش/)
  assert.equal(requests.some((r) => r.key.includes('course-orders')), false)
})

// ---------- «الان وقتشه»: the chosen teacher ----------

const lineup = { teachers: [
  { id: 't-free', slug: 'ali', name: 'علی', type: 'TEACHER', seats: { capacity: 35, taken: 3, remaining: 32, full: false } },
  { id: 't-full', slug: 'sara', name: 'سارا', type: 'TEACHER', seats: { capacity: 35, taken: 35, remaining: 0, full: true } },
  { id: 't-closed', slug: 'reza', name: 'رضا', type: 'TEACHER', seats: { capacity: 35, taken: 3, remaining: 32, full: false, closed: true, open: false } },
  { id: 't-mentor', slug: 'kia', name: 'استاد کیاوش', type: 'MENTOR', seats: null },
] }

test('teacher: none chosen is allowed; a free class is taken by slug', () => {
  assert.equal(erp.chosenTeacher(lineup, ''), null)
  assert.equal(erp.chosenTeacher(lineup, undefined), null)
  assert.deepEqual(erp.chosenTeacher(lineup, ' ALI '), { id: 't-free', name: 'علی' })
})

test('teacher: a full class is refused with 409 before anything is issued', () => {
  assert.throws(() => erp.chosenTeacher(lineup, 'sara'), (e) => e.status === 409 && /تکمیل/.test(e.message))
})

test('teacher: a class closed by staff is refused with 409, even with seats free', () => {
  assert.throws(() => erp.chosenTeacher(lineup, 'reza'), (e) => e.status === 409 && /بسته/.test(e.message))
})

test('teacher: one the course does not offer, or a mentor, is refused', () => {
  assert.throws(() => erp.chosenTeacher(lineup, 'nobody'), (e) => e.status === 400)
  assert.throws(() => erp.chosenTeacher(lineup, 'kia'), (e) => e.status === 400)
})

test('report: the chosen teacher goes to the ERP with the deposit', async () => {
  upstream({ 'POST http://erp.test/api/website/deposit-payments': [200, { data: { transactionId: 'tx-9', seat: 'seated' } }] })
  await erp.reportDeposit({ id: 5, status: 'PAID', proformaId: 'pf-5', total: 1_000_000, trackId: '77', teacherId: 't-free' })
  assert.deepEqual(requests[0].body, { proformaId: 'pf-5', amount: 1_000_000, trackId: 77, teacherId: 't-free' })
  upstream({ 'POST http://erp.test/api/website/deposit-payments': [200, { data: { transactionId: 'tx-10' } }] })
  await erp.reportDeposit({ id: 6, status: 'PAID', proformaId: 'pf-6', total: 1_000_000, trackId: '78' })
  assert.equal('teacherId' in requests[0].body, false)
})
