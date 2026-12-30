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
const { sendQuestionnaireSms, fillQuestionnaireSms, safeSmsName, retryUnsentQuestionnaireSms, tehranDayStart, QUESTIONNAIRE_SMS_DAILY_CAP, QUESTIONNAIRE_SMS_BACKLOG_CAP, QUESTIONNAIRE_SMS_MAX_FAILURES } = await import('../src/lib/questionnaire-sms.js')

let settings = {}
const updates = []
let sent = []
let recentForPhone = null
let sentToday = 0
let lastFindFirst = null
let unsent = []
let lastFindMany = null
let sentRows = []
let lastHadQuery = null
let lastCount = null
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
    count: async (args) => { lastCount = args; return sentToday },
    findMany: async (args) => {
      if (args.where.smsSentAt !== null) { lastHadQuery = args; return sentRows }
      lastFindMany = args
      return unsent
    },
  },
})
globalThis.fetch = async (url, init) => {
  sent.push(JSON.parse(init.body))
  return { ok: true, status: 200, json: async () => ({ meta: { status: true }, data: { message_id: 1 } }) }
}

const row = { id: 3, name: 'سارا', phone: '09121234567', smsSentAt: null }
const on = { ippanelApiKey: 'k', ippanelSender: '3000', questionnaireSmsEnabled: 'true', questionnaireSmsLink: 'https://x.test/a', questionnaireSmsText: '{name} عزیز، {link}' }

beforeEach(() => { updates.length = 0; sent = []; recentForPhone = null; sentToday = 0; lastFindFirst = null; unsent = []; lastFindMany = null; sentRows = []; lastHadQuery = null; lastCount = null })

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

// 12:00 in Tehran, and that many hours before it.
const NOON = new Date('2026-12-23T08:30:00Z')
const NIGHT = new Date('2026-12-22T23:30:00Z')
const ago = (hours, from = NOON) => new Date(from.getTime() - hours * 3600_000)

test('retry: completed rows that never had the SMS are sent it now', async () => {
  settings = on
  unsent = [{ ...row, completedAt: ago(1) }, { ...row, id: 4, phone: '09129998877', completedAt: ago(2) }]
  const r = await retryUnsentQuestionnaireSms({ now: NOON })
  assert.equal(r.sent, 2)
  assert.equal(sent.length, 2)
  assert.deepEqual(updates.map((u) => u.id), [3, 4])
  const w = lastFindMany.where
  assert.equal(w.status, 'COMPLETED')
  assert.equal(w.smsSentAt, null)
  assert.equal(w.smsCount, 0)
  // Not the row a visitor just completed (the completion request sends that one).
  assert.ok(w.completedAt.lte < new Date(NOON.getTime() - 4 * 60_000))
  // However old the row is, it is still picked up.
  assert.equal(w.completedAt.gte, undefined)
})

test('retry: a row completed weeks ago is sent too', async () => {
  settings = on
  unsent = [{ ...row, completedAt: ago(24 * 40) }]
  assert.equal((await retryUnsentQuestionnaireSms({ now: NOON })).sent, 1)
})

test('retry: older rows wait for the day; one from the last 24 hours does not', async () => {
  settings = on
  unsent = [{ ...row, completedAt: ago(48, NIGHT) }, { ...row, id: 4, phone: '09129998877', completedAt: ago(1, NIGHT) }]
  await retryUnsentQuestionnaireSms({ now: NIGHT })
  assert.deepEqual(updates.map((u) => u.id), [4])
})

test('retry: older rows leave part of the daily cap to new visitors', async () => {
  settings = on
  sentToday = QUESTIONNAIRE_SMS_BACKLOG_CAP
  unsent = [{ ...row, completedAt: ago(48) }, { ...row, id: 4, phone: '09129998877', completedAt: ago(1) }]
  await retryUnsentQuestionnaireSms({ now: NOON })
  assert.deepEqual(updates.map((u) => u.id), [4])
})

test('retry: a repeat by a phone that had the SMS is never sent, even a month on', async () => {
  settings = on
  unsent = [{ ...row, completedAt: ago(24 * 40) }]
  sentRows = [{ phone: row.phone, smsSentAt: ago(24 * 41) }]
  assert.equal((await retryUnsentQuestionnaireSms({ now: NOON })).sent, 0)
  assert.equal(sent.length, 0)
})

test('retry: a failed row is tried again after half an hour, an old one once a day', async () => {
  settings = on
  const failed = { ...row, smsError: 'x' }
  unsent = [
    { ...failed, id: 5, phone: '09120000005', completedAt: ago(3), updatedAt: ago(0.2) },
    { ...failed, id: 6, phone: '09120000006', completedAt: ago(3), updatedAt: ago(1) },
    { ...failed, id: 7, phone: '09120000007', completedAt: ago(72), updatedAt: ago(3) },
    { ...failed, id: 8, phone: '09120000008', completedAt: ago(72), updatedAt: ago(25) },
  ]
  await retryUnsentQuestionnaireSms({ now: NOON })
  assert.deepEqual(updates.map((u) => u.id), [6, 8])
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
  unsent = [{ ...row, completedAt: ago(1) }]
  sentToday = QUESTIONNAIRE_SMS_DAILY_CAP
  const r = await retryUnsentQuestionnaireSms({ now: NOON })
  assert.equal(r.sent, 0)
  assert.equal(sent.length, 0)
})

test('a failed send is counted on the row', async () => {
  settings = { questionnaireSmsEnabled: 'true', questionnaireSmsText: 'سلام' }
  delete process.env.IPPANEL_API_KEY
  await sendQuestionnaireSms(row)
  assert.deepEqual(updates[0].smsFailures, { increment: 1 })
})

test('retry: a row that failed too many times is no longer read, and a pass is bounded', async () => {
  settings = on
  unsent = [{ ...row, completedAt: ago(1) }]
  await retryUnsentQuestionnaireSms({ now: NOON })
  assert.deepEqual(lastFindMany.where.smsFailures, { lt: QUESTIONNAIRE_SMS_MAX_FAILURES })
  assert.ok(lastFindMany.take > 0 && lastFindMany.take <= 500)
})

test('retry: past sends are read only for the phones being retried, and only recent enough ones', async () => {
  settings = on
  unsent = [{ ...row, completedAt: ago(24 * 40) }, { ...row, id: 4, phone: '+98 912 999 8877', completedAt: ago(1) }]
  await retryUnsentQuestionnaireSms({ now: NOON })
  assert.deepEqual(lastHadQuery.where.OR, [{ phone: { endsWith: '9121234567' } }, { phone: { endsWith: '9129998877' } }])
  assert.equal(lastHadQuery.where.smsSentAt.gte.getTime(), ago(24 * 70).getTime())
})

test('the daily cap counts from midnight in Tehran', async () => {
  // 00:10 on the 23rd in Tehran is 20:40 UTC on the 22nd.
  assert.equal(tehranDayStart(new Date('2026-12-22T20:40:00Z')).toISOString(), '2026-12-22T20:30:00.000Z')
  assert.equal(tehranDayStart(NOON).toISOString(), '2026-12-22T20:30:00.000Z')
  assert.equal(tehranDayStart(new Date('2026-12-22T20:20:00Z')).toISOString(), '2026-12-21T20:30:00.000Z')
  settings = on
  await retryUnsentQuestionnaireSms({ now: NOON })
  assert.equal(lastCount.where.smsSentAt.gte.toISOString(), '2026-12-22T20:30:00.000Z')
})
