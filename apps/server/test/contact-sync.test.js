/**
 * services/contact-sync.js: a contact message reaches the CRM, and a failed send is retried.
 *
 * The CRM is a fake fetch; prisma.message is a fake table. What matters: the outcome is
 * written on the row, 4xx is never retried, network/5xx are, and the retry sends the
 * message's own time, subject, form and campaign.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.CRM_INBOUND_URL = 'http://crm.test/api/integrations/leads/inbound'
process.env.CRM_API_KEY = 'crm-key'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const { syncContactMessage, retryUnsyncedMessages, MAX_CRM_ATTEMPTS } = await import('../src/services/contact-sync.js')

const updates = []
let rows = []
let findManyArgs = null
Object.defineProperty(prisma, 'message', {
  configurable: true,
  value: {
    update: async ({ where, data }) => { updates.push({ id: where.id, ...data }); return { id: where.id, ...data } },
    findMany: async (args) => { findManyArgs = args; return rows },
  },
})

const sent = []
function crmAnswers(status, body = {}) {
  globalThis.fetch = async (url, init) => {
    sent.push(JSON.parse(init.body))
    return { ok: status < 400, status, json: async () => body }
  }
}

const message = {
  id: 7,
  name: 'رضا احمدی',
  phone: '09123456789',
  email: 'reza@example.com',
  subject: 'درخواست مشاوره دوره',
  message: 'سلام',
  form: 'صفحه تماس',
  attribution: { utm: { utm_source: 'instagram' }, landingPage: '/contact', referrer: 'https://instagram.com/' },
  createdAt: new Date('2026-12-08T09:00:00.000Z'),
}

beforeEach(() => {
  updates.length = 0
  sent.length = 0
  rows = []
})

test('a delivered message is marked SYNCED and carries its own time, form and campaign', async () => {
  crmAnswers(201, { duplicate: true, data: { id: 'lead-1' } })
  const result = await syncContactMessage(message)
  assert.equal(result.ok, true)
  assert.equal(result.crm.duplicate, true)
  assert.equal(updates[0].crmStatus, 'SYNCED')
  assert.deepEqual(updates[0].crmAttempts, { increment: 1 })
  assert.equal(sent[0].customValues.submittedAt, '2026-12-08T09:00:00.000Z')
  assert.equal(sent[0].customValues.form, 'صفحه تماس')
  assert.equal(sent[0].customValues.subject, 'درخواست مشاوره دوره')
  assert.deepEqual(sent[0].customValues.utm, { utm_source: 'instagram' })
  assert.equal(sent[0].customValues.landingPage, '/contact')
})

test('a 5xx leaves the message FAILED for the retry', async () => {
  crmAnswers(503, { message: 'down' })
  const result = await syncContactMessage(message)
  assert.equal(result.ok, false)
  assert.equal(updates[0].crmStatus, 'FAILED')
  assert.match(updates[0].crmError, /down/)
})

test('a network error leaves the message FAILED for the retry', async () => {
  globalThis.fetch = async () => { throw new Error('ECONNREFUSED') }
  await syncContactMessage(message)
  assert.equal(updates[0].crmStatus, 'FAILED')
})

test('a 4xx is marked INVALID and is not retried', async () => {
  crmAnswers(400, { message: ['mobile must match'] })
  await syncContactMessage(message)
  assert.equal(updates[0].crmStatus, 'INVALID')
})

test('a phone the CRM would refuse is INVALID without a request', async () => {
  crmAnswers(201)
  await syncContactMessage({ ...message, phone: '123' })
  assert.equal(sent.length, 0)
  assert.equal(updates[0].crmStatus, 'INVALID')
})

test('the retry picks only pending or failed messages under the attempt cap, after they settle', async () => {
  crmAnswers(201, { data: { id: 'lead-1' } })
  rows = [{ ...message, id: 1 }, { ...message, id: 2 }]
  const now = new Date('2026-12-08T12:00:00.000Z')
  const result = await retryUnsyncedMessages(now)
  assert.deepEqual(result, { checked: 2, sent: 2, failed: 0 })
  assert.deepEqual(findManyArgs.where.crmStatus, { in: ['PENDING', 'FAILED'] })
  assert.deepEqual(findManyArgs.where.crmAttempts, { lt: MAX_CRM_ATTEMPTS })
  assert.ok(findManyArgs.where.createdAt.lt < now)
  assert.deepEqual(updates.map((row) => row.id), [1, 2])
})
