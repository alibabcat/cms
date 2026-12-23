/**
 * lib/questionnaire-sms.js: the SMS sent once a questionnaire is completed.
 *
 * prisma.setting and prisma.questionnaireSubmission are fakes; the SMS gateway is a
 * fake fetch. What matters: nothing goes out while it is off, {name} and {link} are
 * filled, the outcome is written on the row, and a row already sent is never sent again.
 *
 * Run: npm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const { sendQuestionnaireSms, fillQuestionnaireSms, safeSmsName, retryUnsentQuestionnaireSms, QUESTIONNAIRE_SMS_DAILY_CAP } = await import('../src/lib/questionnaire-sms.js')

let settings = {}
const updates = []
let sent = []
let recentForPhone = null
let sentToday = 0
let lastFindFirst = null
let unsent = []
let lastFindMany = null
Object.defineProperty(prisma, 'setting', {
  configurable: true,
  value: {
    findMany: async () => Object.entries(settings).map(([key, value]) => ({ key, value })),
    findUnique: async ({ where }) => (where.key in settings ? { key: where.key, value: settings[where.key] } : null),
  },
})
Object.defineProperty(prisma, 'questionnaireSubmission', {
  configurable: true,
  value: {
    update: async ({ where, data }) => { updates.push({ id: where.id, ...data }); return { id: where.id, ...data } },
    findFirst: async (args) => { lastFindFirst = args; return recentForPhone },
    count: async () => sentToday,
    findMany: async (args) => { lastFindMany = args; return unsent },
  },
})
globalThis.fetch = async (url, init) => {
  sent.push(JSON.parse(init.body))
  return { ok: true, status: 200, json: async () => ({ meta: { status: true }, data: { message_id: 1 } }) }
}

const row = { id: 3, name: 'سارا', phone: '09121234567', smsSentAt: null }
const on = { ippanelApiKey: 'k', ippanelSender: '3000', questionnaireSmsEnabled: 'true', questionnaireSmsLink: 'https://x.test/a', questionnaireSmsText: '{name} عزیز، {link}' }

beforeEach(() => { updates.length = 0; sent = []; recentForPhone = null; sentToday = 0; lastFindFirst = null; unsent = []; lastFindMany = null })

test('the name in the SMS carries no link, number or placeholder, and is short', () => {
  assert.equal(safeSmsName('سارا'), 'سارا')
  assert.equal(safeSmsName('برای جایزه به evil.example بروید'), 'دوست')
  assert.equal(safeSmsName('https://x.y'), 'دوست')
  assert.equal(safeSmsName('علی ۰۹۱۲۱۲۳۴۵۶۷ 0912'), 'علی')
  assert.equal(safeSmsName('{link} {name}'), 'link name')
  assert.ok(safeSmsName('ا'.repeat(160)).length <= 30)
  assert.equal(safeSmsName('!!!'), 'دوست')
})

test('automatic: a phone that had the SMS in the last 30 days is not sent it again', async () => {
  settings = on
  recentForPhone = { id: 99 }
  const r = await sendQuestionnaireSms(row)
  assert.equal(r.sent, false)
  assert.equal(sent.length, 0)
  assert.equal(lastFindFirst.where.phone.endsWith, '9121234567')
  assert.deepEqual(lastFindFirst.where.id, { not: 3 })
})

test('automatic: past the daily cap nothing is sent', async () => {
  settings = on
  sentToday = QUESTIONNAIRE_SMS_DAILY_CAP
  await sendQuestionnaireSms(row)
  assert.equal(sent.length, 0)
})

test("an admin's send is not held by the per-phone limit or the cap", async () => {
  settings = on
  recentForPhone = { id: 99 }
  sentToday = QUESTIONNAIRE_SMS_DAILY_CAP
  const r = await sendQuestionnaireSms(row, { manual: true })
  assert.equal(r.sent, true)
  assert.equal(sent.length, 1)
})

test('fill: {name} and {link} are replaced; a missing name reads «دوست»', () => {
  assert.equal(fillQuestionnaireSms('{name}: {link}', { name: 'علی', link: 'https://l' }), 'علی: https://l')
  assert.equal(fillQuestionnaireSms('{name}', { name: '  ' }), 'دوست')
})

test('while switched off nothing is sent and the row is left alone', async () => {
  settings = { ...on, questionnaireSmsEnabled: 'false' }
  await sendQuestionnaireSms(row)
  assert.equal(sent.length, 0)
  assert.equal(updates.length, 0)
})

test('switched on: the filled message goes to the phone and the row is marked sent', async () => {
  settings = on
  const r = await sendQuestionnaireSms(row)
  assert.equal(r.sent, true)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message, 'سارا عزیز، https://x.test/a')
  assert.deepEqual(sent[0].params.recipients, ['+989121234567'])
  assert.equal(updates[0].id, 3)
  assert.ok(updates[0].smsSentAt instanceof Date)
})

test('a row already sent is not sent again', async () => {
  settings = on
  await sendQuestionnaireSms({ ...row, smsSentAt: new Date() })
  assert.equal(sent.length, 0)
})

test('with no gateway configured the failure is written on the row', async () => {
  settings = { questionnaireSmsEnabled: 'true', questionnaireSmsText: 'سلام' }
  delete process.env.IPPANEL_API_KEY
  await sendQuestionnaireSms(row)
  assert.equal(sent.length, 0)
  assert.match(updates[0].smsError, /not configured/)
})

test('retry: completed rows that never had the SMS are sent it now', async () => {
  settings = on
  unsent = [row, { ...row, id: 4, phone: '09129998877' }]
  const r = await retryUnsentQuestionnaireSms()
  assert.equal(r.sent, 2)
  assert.equal(sent.length, 2)
  assert.deepEqual(updates.map((u) => u.id), [3, 4])
  const w = lastFindMany.where
  assert.equal(w.status, 'COMPLETED')
  assert.equal(w.smsSentAt, null)
  assert.equal(w.smsCount, 0)
  // Not the row a visitor just completed (the completion request sends that one),
  // nor old history, nor a row whose last try was moments ago.
  assert.ok(w.completedAt.lte < new Date(Date.now() - 4 * 60_000))
  assert.ok(w.completedAt.gte > new Date(Date.now() - 25 * 3600_000))
  assert.ok(w.updatedAt.lte < new Date(Date.now() - 29 * 60_000))
})

test('retry: while switched off nothing is read or sent', async () => {
  settings = { ...on, questionnaireSmsEnabled: 'false' }
  unsent = [row]
  const r = await retryUnsentQuestionnaireSms()
  assert.equal(r.sent, 0)
  assert.equal(lastFindMany, null)
  assert.equal(sent.length, 0)
})

test('retry: the per-phone limit and the daily cap still hold', async () => {
  settings = on
  unsent = [row]
  sentToday = QUESTIONNAIRE_SMS_DAILY_CAP
  const r = await retryUnsentQuestionnaireSms()
  assert.equal(r.sent, 0)
  assert.equal(sent.length, 0)
})
