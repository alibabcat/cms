/**
 * The questionnaire's completion SMS as the routes send it (routes/questionnaire.js):
 * POST /:id/complete sends it once, and POST /admin/sms-test sends the saved text to
 * one number for an admin.
 *
 * QuestionnaireSubmission, Setting, User and ApiToken are in-memory fakes of prisma;
 * IPPanel is a fake fetch (the CRM is not configured, so it is never called). The
 * routes run on a real express app on a free port.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.IPPANEL_API_KEY = 'ipp'
process.env.IPPANEL_SENDER = '3000'
delete process.env.CRM_INBOUND_URL
delete process.env.CRM_API_KEY

const { test, beforeEach, after } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const express = (await import('express')).default
const jwt = (await import('jsonwebtoken')).default
const { prisma, JWT_SECRET } = await import('../src/config.js')
const { QUESTIONS } = await import('../src/lib/questionnaire.js')
const routes = (await import('../src/routes/questionnaire.js')).default

// ---------- in-memory prisma ----------
let rows, settings
const users = [
  { id: 1, role: 'ADMIN', ssoId: null, name: 'مدیر' },
  { id: 2, role: 'USER', ssoId: null, name: 'کاربر' },
]
const apiTokens = [{ id: 9, token: 'api_script', name: 'script' }]
const matches = (row, where = {}) => Object.entries(where).every(([k, v]) => {
  if (v && typeof v === 'object' && 'not' in v) return row[k] !== v.not
  return row[k] === v
})
const apply = (row, data) => {
  for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === 'object' && 'increment' in v ? (row[k] || 0) + v.increment : v
  return row
}
Object.defineProperty(prisma, 'questionnaireSubmission', {
  configurable: true,
  value: {
    findUnique: async ({ where }) => rows.find((r) => r.id === where.id) || null,
    updateMany: async ({ where, data }) => {
      const hit = rows.filter((r) => matches(r, where))
      hit.forEach((r) => apply(r, data))
      return { count: hit.length }
    },
    update: async ({ where, data }) => apply(rows.find((r) => r.id === where.id), data),
    // The automatic send's per-phone and daily checks.
    findFirst: async ({ where }) => rows.find((r) =>
      r.id !== where.id?.not &&
      String(r.phone || '').endsWith(where.phone?.endsWith ?? '') &&
      r.smsSentAt && r.smsSentAt >= where.smsSentAt.gte) || null,
    count: async ({ where }) => rows.filter((r) => r.smsSentAt && r.smsSentAt >= where.smsSentAt.gte).length,
  },
})
Object.defineProperty(prisma, 'setting', {
  configurable: true,
  value: {
    findUnique: async ({ where }) => (where.key in settings ? { key: where.key, value: settings[where.key] } : null),
    findMany: async ({ where }) => Object.entries(settings).filter(([k]) => where.key.in.includes(k)).map(([key, value]) => ({ key, value })),
    upsert: async ({ where, update }) => { settings[where.key] = update.value; return { key: where.key, value: update.value } },
  },
})
Object.defineProperty(prisma, 'auditLog', { configurable: true, value: { create: async () => ({}) } })
Object.defineProperty(prisma, 'user', { configurable: true, value: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) || null } })
Object.defineProperty(prisma, 'apiToken', {
  configurable: true,
  value: { findUnique: async ({ where }) => apiTokens.find((t) => t.token === where.token) || null, update: async () => ({}) },
})

// ---------- fake IPPanel ----------
let sms
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  if (!String(url).includes('ippanel')) throw new Error(`unexpected request ${url}`)
  const body = JSON.parse(init.body)
  sms.push({ to: body.params.recipients[0], message: body.message })
  return { ok: true, status: 200, json: async () => ({ meta: { status: true }, data: { message_id: 1 } }) }
}

// ---------- app ----------
const app = express()
app.use(express.json())
app.use('/api/questionnaire', routes)
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api/questionnaire`
after(() => { server.close(); globalThis.fetch = realFetch })

const call = (path, body, headers = {}, method = 'POST') =>
  realFetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json() }))
const bearer = (userId) => ({ Authorization: `Bearer ${jwt.sign({ id: userId }, JWT_SECRET)}` })

// Every question answered (option 0 is valid for single and multi alike).
const answers = Object.fromEntries(QUESTIONS.map((q) => [String(q.id), q.type === 'multi' ? [0] : 0]))

/** The completion SMS is not awaited by the route; give it a moment to leave. */
async function settle() {
  for (let i = 0; i < 50 && !rows[0].smsSentAt && !rows[0].smsError; i++) await new Promise((r) => setTimeout(r, 10))
}

const ON = {
  questionnaireSmsEnabled: 'true',
  questionnaireSmsLink: 'https://kiawosch.test/next',
  questionnaireSmsText: '{name} عزیز، نتیجه را ببینید: {link}',
}

beforeEach(() => {
  sms = []
  settings = { ...ON }
  rows = [{
    id: 5, accessToken: 'tok', name: '', phone: '', email: '', userId: null, answers: {},
    status: 'IN_PROGRESS', crmStatus: 'PENDING', crmAttempts: 0, attribution: null, visitorId: '',
    smsSentAt: null, smsError: null, completedAt: null,
  }]
})

const complete = (extra = {}) => call('/5/complete', { token: 'tok', answers, name: 'سارا رضایی', phone: '۰۹۱۲۱۲۳۴۵۶۷', ...extra })

test('completing the questionnaire sends the filled SMS to the phone typed in', async () => {
  const res = await complete()
  assert.equal(res.status, 200)
  await settle()
  assert.deepEqual(sms, [{ to: '+989121234567', message: 'سارا رضایی عزیز، نتیجه را ببینید: https://kiawosch.test/next' }])
  assert.ok(rows[0].smsSentAt instanceof Date)
  assert.equal(rows[0].status, 'COMPLETED')
})

test('a second submit of a completed questionnaire sends no second SMS', async () => {
  await complete()
  await settle()
  const again = await complete()
  assert.equal(again.body.alreadyCompleted, true)
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sms.length, 1)
})

test('with the SMS switched off, completing sends nothing', async () => {
  settings.questionnaireSmsEnabled = 'false'
  const res = await complete()
  assert.equal(res.status, 200)
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sms.length, 0)
  assert.equal(rows[0].smsSentAt, null)
})

test('a gateway failure is written on the row and the visitor still gets the result', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({ meta: { status: false, message: 'line blocked' } }) })
  try {
    const res = await complete()
    assert.equal(res.status, 200)
    assert.ok(res.body.result)
    await settle()
    assert.equal(rows[0].smsSentAt, null)
    assert.equal(rows[0].smsError, 'line blocked')
  } finally {
    globalThis.fetch = async (url, init = {}) => {
      const body = JSON.parse(init.body)
      sms.push({ to: body.params.recipients[0], message: body.message })
      return { ok: true, status: 200, json: async () => ({ meta: { status: true }, data: { message_id: 1 } }) }
    }
  }
})

test('an incomplete submit is refused and sends nothing', async () => {
  const res = await call('/5/complete', { token: 'tok', answers: { 1: 0 }, name: 'سارا', phone: '09121234567' })
  assert.equal(res.status, 400)
  assert.equal(sms.length, 0)
})

test('admin test send: the saved text, with the name given, goes to the number typed', async () => {
  const res = await call('/admin/sms-test', { phone: '09351112233', name: 'تست' }, bearer(1))
  assert.equal(res.status, 200)
  assert.deepEqual(sms, [{ to: '+989351112233', message: 'تست عزیز، نتیجه را ببینید: https://kiawosch.test/next' }])
})

test('admin test send works while the SMS is switched off, so it can be tried first', async () => {
  settings.questionnaireSmsEnabled = 'false'
  const res = await call('/admin/sms-test', { phone: '09351112233' }, bearer(1))
  assert.equal(res.status, 200)
  assert.equal(sms[0].message, 'دوست عزیز، نتیجه را ببینید: https://kiawosch.test/next')
})

test('admin test send refuses a bad number and an empty text', async () => {
  assert.equal((await call('/admin/sms-test', { phone: '12345' }, bearer(1))).status, 400)
  settings.questionnaireSmsText = ''
  assert.equal((await call('/admin/sms-test', { phone: '09351112233' }, bearer(1))).status, 400)
  assert.equal(sms.length, 0)
})

test('admin test send: not for an API token, someone signed out or an account without the permission', async () => {
  assert.equal((await call('/admin/sms-test', { phone: '09351112233' }, { Authorization: 'Bearer api_script' })).status, 403)
  assert.equal((await call('/admin/sms-test', { phone: '09351112233' })).status, 401)
  assert.equal((await call('/admin/sms-test', { phone: '09351112233' }, bearer(2))).status, 403)
  assert.equal(sms.length, 0)
})

// ---------- from the questionnaire table ----------
const get = (path, headers) => realFetch(`${base}${path}`, { headers }).then(async (r) => ({ status: r.status, body: await r.json() }))
const completedRow = (extra = {}) => Object.assign(rows[0], { status: 'COMPLETED', name: 'سارا', phone: '09121234567', ...extra })

test('table switch: shows the state, and turns automatic sending off and on again', async () => {
  assert.deepEqual((await get('/admin/sms-settings', bearer(1))).body, { enabled: true, hasText: true })
  const off = await call('/admin/sms-settings', { enabled: false }, bearer(1), 'PUT')
  assert.equal(off.status, 200)
  assert.equal(settings.questionnaireSmsEnabled, 'false')
  await complete()
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sms.length, 0)
  assert.equal((await call('/admin/sms-settings', { enabled: true }, bearer(1), 'PUT')).body.enabled, true)
  assert.equal(settings.questionnaireSmsEnabled, 'true')
})

test('table switch: cannot be turned on with no text, nor by a token or an account without the permission', async () => {
  settings = { questionnaireSmsEnabled: 'false' }
  assert.equal((await call('/admin/sms-settings', { enabled: true }, bearer(1), 'PUT')).status, 400)
  assert.equal((await call('/admin/sms-settings', { enabled: true }, { Authorization: 'Bearer api_script' }, 'PUT')).status, 403)
  assert.equal((await call('/admin/sms-settings', { enabled: true }, bearer(2), 'PUT')).status, 403)
  assert.equal(settings.questionnaireSmsEnabled, 'false')
})

test('send from the table: reaches someone who missed it while sending was off, and marks the row', async () => {
  settings.questionnaireSmsEnabled = 'false'
  completedRow()
  const res = await call('/admin/5/sms', {}, bearer(1))
  assert.equal(res.status, 200)
  assert.equal(sms.length, 1)
  assert.equal(sms[0].to, '+989121234567')
  assert.ok(res.body.submission.smsSentAt)
})

test('send from the table: never to someone who already got it, an unfinished row, or by a token', async () => {
  completedRow({ smsSentAt: new Date() })
  assert.equal((await call('/admin/5/sms', {}, bearer(1))).status, 409)
  completedRow({ smsSentAt: null, status: 'IN_PROGRESS' })
  assert.equal((await call('/admin/5/sms', {}, bearer(1))).status, 400)
  completedRow()
  assert.equal((await call('/admin/5/sms', {}, { Authorization: 'Bearer api_script' })).status, 403)
  assert.equal(sms.length, 0)
})

test('send from the table: a gateway failure answers 502 and is written on the row', async () => {
  completedRow()
  const saved = globalThis.fetch
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({ meta: { status: false, message: 'no credit' } }) })
  try {
    const res = await call('/admin/5/sms', {}, bearer(1))
    assert.equal(res.status, 502)
    assert.equal(res.body.submission.smsError, 'no credit')
  } finally {
    globalThis.fetch = saved
  }
})

test('resend from the table: with { again: true } it goes out again and the count goes up', async () => {
  const first = new Date('2026-01-01')
  completedRow({ smsSentAt: first, smsCount: 1 })
  const res = await call('/admin/5/sms', { again: true }, bearer(1))
  assert.equal(res.status, 200)
  assert.equal(sms.length, 1)
  assert.equal(res.body.submission.smsCount, 2)
  assert.ok(new Date(res.body.submission.smsSentAt) > first)
})

test('resend from the table: not by a token, and not for an unfinished row', async () => {
  completedRow({ smsSentAt: new Date(), smsCount: 1 })
  assert.equal((await call('/admin/5/sms', { again: true }, { Authorization: 'Bearer api_script' })).status, 403)
  completedRow({ status: 'IN_PROGRESS' })
  assert.equal((await call('/admin/5/sms', { again: true }, bearer(1))).status, 400)
  assert.equal(sms.length, 0)
})
