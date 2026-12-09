/** services/erp.js: checkout's answers in the CRM's shape. Run: npm test (apps/server) */
process.env.JWT_SECRET ||= 'test'
process.env.PANEL_API_URL = 'http://panel.test/api'
process.env.PANEL_SERVICE_TOKEN = 'panel-token'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { buyerProfile, crmDate, jalaliToGregorian, latinDigits } = await import('../src/services/erp.js')

test('Jalali dates become the CRM birth_date form', () => {
  assert.deepEqual(jalaliToGregorian(1375, 1, 1), [1996, 3, 20])
  assert.deepEqual(jalaliToGregorian(1369, 6, 30), [1990, 9, 21])
  assert.deepEqual(jalaliToGregorian(1403, 12, 30), [2025, 3, 20])
  assert.equal(crmDate('۱۳۷۵/۰۱/۰۱'), '1996-03-20T00:00:00.000Z')
  assert.equal(crmDate('1990-09-21'), '1990-09-21T00:00:00.000Z')
  assert.equal(crmDate('دیروز'), '')
})

test('the profile uses the CRM keys, Latin digits, and leaves empties out', () => {
  assert.equal(latinDigits('۰۰۱۲٣'), '00123')
  assert.deepEqual(buyerProfile({ customerEmail: ' a@b.co ', nationalCode: '۰۰۱۲۳۴۵۶۷۸', birthDate: '۱۳۶۹/۰۶/۳۰', province: 'تهران', city: '', fatherName: 'رضا', note: ' ' }), {
    email: 'a@b.co',
    customValues: { national_id: '0012345678', birth_date: '1990-09-21T00:00:00.000Z', father_name: 'رضا', state: 'تهران' },
  })
  assert.deepEqual(buyerProfile({ customerEmail: 'none' }), { email: undefined, customValues: {} })
})

test('past buyers: one call per buyer from their latest paid order; no SSO account is counted, not sent', async () => {
  const { prisma } = await import('../src/config.js')
  const orders = [
    { id: 3, customerPhone: '0912', customerName: 'سارا', nationalCode: '۰۰۱۲', city: 'تهران', user: { ssoId: 'sub-1' } },
    { id: 2, customerPhone: '0912', customerName: 'سارا', nationalCode: 'old', user: { ssoId: 'sub-1' } },
    { id: 1, customerPhone: '0935', customerName: 'امیر', user: null },
  ]
  Object.defineProperty(prisma, 'order', { configurable: true, value: { findMany: async () => orders } })
  const calls = []
  globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ data: { leadId: 'l' } }) } }
  const { syncBuyerProfiles } = await import('../src/services/erp.js')
  assert.deepEqual(await syncBuyerProfiles({ log: () => {} }), { buyers: 2, sent: 1, noSso: 1, failed: 0 })
  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /\/service\/students\/sub-1\/course-orders\/profile$/)
  assert.deepEqual(calls[0].body.customValues, { national_id: '0012', city: 'تهران' })
})
