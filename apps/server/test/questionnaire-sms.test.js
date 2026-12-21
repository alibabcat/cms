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
const { sendQuestionnaireSms, fillQuestionnaireSms } = await import('../src/lib/questionnaire-sms.js')

let settings = {}
const updates = []
let sent = []
Object.defineProperty(prisma, 'setting', {
  configurable: true,
  value: {
    findMany: async () => Object.entries(settings).map(([key, value]) => ({ key, value })),
    findUnique: async ({ where }) => (where.key in settings ? { key: where.key, value: settings[where.key] } : null),
  },
})
Object.defineProperty(prisma, 'questionnaireSubmission', {
  configurable: true,
  value: { update: async ({ where, data }) => { updates.push({ id: where.id, ...data }); return { id: where.id, ...data } } },
})
globalThis.fetch = async (url, init) => {
  sent.push(JSON.parse(init.body))
  return { ok: true, status: 200, json: async () => ({ meta: { status: true }, data: { message_id: 1 } }) }
}

const row = { id: 3, name: 'سارا', phone: '09121234567', smsSentAt: null }
const on = { ippanelApiKey: 'k', ippanelSender: '3000', questionnaireSmsEnabled: 'true', questionnaireSmsLink: 'https://x.test/a', questionnaireSmsText: '{name} عزیز، {link}' }

beforeEach(() => { updates.length = 0; sent = [] })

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
