process.env.JWT_SECRET ||= 'test'
process.env.CRM_INBOUND_URL = 'http://crm.test/api/integrations/leads/inbound'
process.env.CRM_API_KEY = 'crm-key'

// config.js needs JWT_SECRET when it loads, so the modules are imported after it is set.
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { cleanLeadSettings, LEAD_DEFAULTS } = await import('../src/lib/lead-settings.js')
const { leadScore, collectSignals, isConsultMessage, leadTemperatureValues } = await import('../src/lib/lead-score.js')
const { scoreAnswers, scoringModelName, temperatureOf } = await import('../src/lib/questionnaire.js')
const { rescore, crmHeldIds } = await import('../src/services/lead-recompute.js')
const { planPush, MIN_CHANGE } = await import('../src/services/lead-score-crm.js')
const { updateLeadValuesInCrm, crmUpdateUrl } = await import('../src/services/crm.js')
const { questionnaireScoreValues } = await import('../src/services/questionnaire-crm.js')

const NOW = new Date('2026-12-17T12:00:00Z')
const daysAgo = (d) => new Date(NOW.getTime() - d * 86_400_000)
const settings = () => cleanLeadSettings({}).value.lead

test('lead settings: defaults, clamping and threshold order', () => {
  const { value } = cleanLeadSettings({})
  assert.equal(value.questionnaire.educationWeight, 20)
  assert.equal(value.lead.signals.orderUnpaid.points, LEAD_DEFAULTS.lead.signals.orderUnpaid.points)

  const clamped = cleanLeadSettings({ questionnaire: { educationWeight: 150 }, lead: { signals: { checkoutView: { points: -5, max: 999 } } } }).value
  assert.equal(clamped.questionnaire.educationWeight, 100)
  assert.deepEqual(clamped.lead.signals.checkoutView, { points: 0, max: 50 })

  assert.ok(cleanLeadSettings({ questionnaire: { hot: 50, warm: 60 } }).error)
  assert.ok(cleanLeadSettings({ lead: { hot: 20, warm: 30 } }).error)
  assert.ok(cleanLeadSettings('{not json').error)
})

test('questionnaire model: weight and thresholds come from the settings', () => {
  const answers = { 9: 0, 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 4, 16: 0, 17: 0, 18: 0, 19: 4, 20: 2 }
  const equal = scoreAnswers(answers, { educationWeight: 50, hot: 80, warm: 60, lukewarm: 40 })
  assert.equal(equal.combinedScore, 50)
  assert.equal(equal.temperature, 'LUKEWARM')
  const salesOnly = scoreAnswers(answers, { educationWeight: 0, hot: 90, warm: 60, lukewarm: 40 })
  assert.equal(salesOnly.combinedScore, 100)
  assert.equal(salesOnly.temperature, 'HOT')
  assert.equal(scoringModelName({ educationWeight: 30 }), 'education30-sales70')
  assert.equal(temperatureOf(59, { hot: 80, warm: 60, lukewarm: 40 }), 'LUKEWARM')
})

test('lead score: an unpaid order yesterday is hot, the same a month ago has faded', () => {
  const s = { ...settings(), hot: 25, warm: 10 }
  const fresh = leadScore({ orders: [{ status: 'FAILED', createdAt: daysAgo(0) }] }, s, NOW)
  assert.equal(fresh.score, 30)
  assert.equal(fresh.temperature, 'HOT')
  assert.equal(fresh.reasons[0].key, 'orderUnpaid')

  const old = leadScore({ orders: [{ status: 'FAILED', createdAt: daysAgo(28) }] }, s, NOW)
  assert.equal(old.score, 2) // 30 × ½⁴
  assert.equal(old.temperature, 'COLD')
})

test('lead score: paid orders do not count, nothing outside the window counts', () => {
  const s = settings()
  assert.equal(leadScore({ orders: [{ status: 'PAID', createdAt: daysAgo(1) }] }, s, NOW).score, 0)
  assert.equal(leadScore({ orders: [{ status: 'PENDING', createdAt: daysAgo(61) }] }, s, NOW).score, 0)
})

test('lead score: only `max` occurrences of a signal count, and the total is capped at 100', () => {
  const s = settings()
  const clicks = Array.from({ length: 10 }, () => ({ name: 'click', kind: 'whatsapp', createdAt: daysAgo(0) }))
  const r = leadScore({ events: clicks }, s, NOW)
  const click = r.reasons.find((x) => x.key === 'contactClick')
  assert.equal(click.count, 10)
  assert.equal(click.points, 24) // 3 × 8
  const lots = {
    orders: [{ status: 'FAILED', createdAt: daysAgo(0) }],
    messages: [{ form: 'instructor-consult:ali', createdAt: daysAgo(0) }, { form: 'contact', subject: 'سلام', createdAt: daysAgo(0) }],
    questionnaires: [{ combinedScore: 100, completedAt: daysAgo(0) }],
    events: [...clicks, { name: 'checkout_view', createdAt: daysAgo(0) }],
  }
  assert.equal(leadScore(lots, s, NOW).score, 100)
})

test('lead score: questionnaire points scale with its combined score; active days counted once each', () => {
  const s = { ...settings(), halfLifeDays: 0 }
  const r = leadScore({ questionnaires: [{ combinedScore: 50, completedAt: daysAgo(2) }] }, s, NOW)
  assert.equal(r.score, 15) // 30 × 0.5

  const views = [0, 0, 0, 1, 2].map((d) => ({ name: 'page_view', createdAt: daysAgo(d) }))
  assert.equal(collectSignals({ events: views }).activeDay.length, 3)
})

test('lead score: a consult form leaves a message and an event; it counts once', () => {
  assert.equal(isConsultMessage({ form: 'instructor-consult:x' }), true)
  assert.equal(isConsultMessage({ subject: 'درخواست مشاوره دوره' }), true)
  assert.equal(isConsultMessage({ form: 'contact', subject: 'پیگیری' }), false)
  const signals = collectSignals({
    messages: [{ form: 'instructor-consult:x', createdAt: daysAgo(0) }],
    events: [{ name: 'consult_request', createdAt: daysAgo(0) }],
  })
  assert.equal(signals.consultRequest.length, 1)
})

test('recompute: only rows whose scores change are rewritten', () => {
  const answers = { 9: 0, 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 4, 16: 0, 17: 0, 18: 0, 19: 4, 20: 2 }
  const model = { educationWeight: 20, hot: 80, warm: 60, lukewarm: 40 }
  const current = scoreAnswers(answers, model)
  const row = { answers, correctCount: current.correctCount, educationScore: current.educationScore, salesScore: current.salesScore, combinedScore: current.combinedScore, temperature: current.temperature }
  assert.equal(rescore(row, model), null)
  const old = { ...row, combinedScore: 50, temperature: 'LUKEWARM' }
  assert.deepEqual(rescore(old, model), { correctCount: 0, educationScore: 0, salesScore: 100, combinedScore: 80, temperature: 'HOT' })

})

test('recompute: each number corrects only the questionnaire its CRM lead shows', () => {
  const held = crmHeldIds([
    { id: 1, phone: '09120000000', crmStatus: 'SYNCED', crmSyncedAt: daysAgo(10) },
    { id: 2, phone: '+989120000000', crmStatus: 'SYNCED', crmSyncedAt: daysAgo(1) },
    { id: 3, phone: '09120000000', crmStatus: 'FAILED', crmSyncedAt: null },
    { id: 4, phone: '09350000000', crmStatus: 'SYNCED', crmSyncedAt: daysAgo(5) },
  ])
  assert.deepEqual([...held].sort(), [2, 4])
})

test('questionnaire score values: the site\'s lead temperature, never the questionnaire\'s', () => {
  const v = questionnaireScoreValues({ id: 7, status: 'COMPLETED', answers: {}, educationScore: 0, salesScore: 100, combinedScore: 80, correctCount: 0, temperature: 'HOT', scoringModel: 'education20-sales80' }, leadTemperatureValues(null))
  assert.equal(v.lead_temperature, 'COLD')
  assert.equal(v.lead_temperature_label, 'سرد')
  assert.equal('lead_temperature' in v.questionnaire_snapshot, false)
  assert.equal('lead_temperature' in questionnaireScoreValues({ id: 7, status: 'COMPLETED', answers: {} }), false)
  assert.equal(v.scoring_model, 'education20-sales80')
  assert.equal(v.questionnaire_snapshot.scoring_model, 'education20-sales80')
  assert.equal('message' in v, false)
  assert.equal('form' in v, false)
})

test('CRM update: goes to /update, never /inbound; tells a missing lead from a missing endpoint', async () => {
  assert.equal(crmUpdateUrl('http://crm.test/api/integrations/leads/inbound'), 'http://crm.test/api/integrations/leads/update')
  const sent = []
  const reply = { status: 200, body: { data: { id: 'l1', updated: ['x'] } } }
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) })
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body }
  }
  const ok = await updateLeadValuesInCrm('۰۹۱۲۱۲۳۴۵۶۷', { site_lead_score: 70 })
  assert.equal(ok.ok, true)
  assert.equal(sent[0].url, 'http://crm.test/api/integrations/leads/update')
  assert.deepEqual(sent[0].body, { mobile: '09121234567', customValues: { site_lead_score: 70 } })

  reply.status = 404
  reply.body = { statusCode: 404, message: 'لیدی با این شماره پیدا نشد' }
  assert.equal((await updateLeadValuesInCrm('09121234567', {})).notFound, true)
  reply.body = { statusCode: 404, message: 'Cannot POST /api/integrations/leads/update' }
  const old = await updateLeadValuesInCrm('09121234567', {})
  assert.equal(old.missingEndpoint, true)
  assert.equal(old.notFound, false)
})

test('lead score push: only new, re-tempered or moved scores, and a zero for who left the list', () => {
  const row = (phone, score, temperature) => ({ phone, score, temperature, reasons: [{ label: 'درخواست مشاوره', count: 2, points: score }] })
  const pushed = {
    '09120000001': { s: 70, t: 'HOT' }, // moved a little: skipped
    '09120000002': { s: 40, t: 'WARM' }, // moved by MIN_CHANGE: written
    '09120000003': { s: 62, t: 'HOT' }, // fell to warm: written
    '09120000004': { s: 35, t: 'WARM' }, // gone from the list: zeroed
  }
  const plan = planPush([row('09120000001', 70 - (MIN_CHANGE - 1), 'HOT'), row('09120000002', 40 + MIN_CHANGE, 'WARM'), row('09120000003', 58, 'WARM'), row('09120000005', 20, 'COLD')], pushed, NOW)
  assert.deepEqual(plan.map((p) => p.phone).sort(), ['09120000002', '09120000003', '09120000004', '09120000005'])
  const zero = plan.find((p) => p.phone === '09120000004')
  assert.equal(zero.values.site_lead_score, 0)
  assert.equal(zero.values.site_lead_temperature, 'COLD')
  const fresh = plan.find((p) => p.phone === '09120000005')
  assert.equal(fresh.values.site_lead_temperature_label, 'سرد')
  assert.equal(fresh.values.site_lead_reasons, 'درخواست مشاوره ×2 (+20)')
  // The lead's «دمای لید» goes with it, and falls to cold with the score.
  assert.equal(plan.find((p) => p.phone === '09120000003').values.lead_temperature, 'WARM')
  assert.equal(fresh.values.lead_temperature_label, 'سرد')
  assert.equal(zero.values.lead_temperature, 'COLD')
})

// ---------- readPushed / leadTemperatureFor against a fake prisma ----------
{
  const { prisma } = await import('../src/config.js')
  const { readPushed, PUSHED_KEY } = await import('../src/services/lead-score-crm.js')
  const { leadTemperatureFor } = await import('../src/services/leads.js')

  let stored = {}
  const where = []
  const fake = (name, value) => Object.defineProperty(prisma, name, { configurable: true, value })
  fake('setting', {
    findUnique: async ({ where: w }) => (w.key in stored ? { key: w.key, value: stored[w.key] } : null),
    findMany: async () => [],
  })

  test('pushed: the first run under a new key carries the old phones, marked to be written again', async () => {
    stored = { leadScoreCrmPushed: JSON.stringify({ '09120000001': { s: 40, t: 'WARM' }, '09120000002': { s: 0, t: 'COLD' } }) }
    const pushed = await readPushed()
    assert.deepEqual(Object.keys(pushed), ['09120000001'])
    // Still listed: written once more. Left the list: zeroed.
    const row = { phone: '09120000001', score: 40, temperature: 'WARM', reasons: [] }
    assert.equal(planPush([row], pushed, NOW).length, 1)
    const gone = planPush([], pushed, NOW)
    assert.equal(gone[0].phone, '09120000001')
    assert.equal(gone[0].entry.t, 'COLD')
  })

  test('pushed: once the new key exists the old one is not read', async () => {
    stored = { [PUSHED_KEY]: JSON.stringify({ '09120000003': { s: 10, t: 'COLD' } }), leadScoreCrmPushed: JSON.stringify({ '09120000001': { s: 40, t: 'WARM' } }) }
    assert.deepEqual(Object.keys(await readPushed()), ['09120000003'])
  })

  test("lead temperature, fresh: only that number's rows are loaded and scored", async () => {
    stored = {}
    where.length = 0
    const q = (phone) => ({ id: 1, name: 'a', phone, userId: null, visitorId: null, attribution: null, status: 'COMPLETED', combinedScore: 90, temperature: 'HOT', createdAt: daysAgo(1), updatedAt: daysAgo(1), completedAt: daysAgo(1), abandonedAt: null })
    fake('questionnaireSubmission', { findMany: async (a) => { where.push(a.where); return [q('+989121112233'), q('09129998877')] } })
    fake('message', { findMany: async (a) => { where.push(a.where); return [] } })
    fake('order', { findMany: async (a) => { where.push(a.where); return [] } })
    fake('visitorIdentity', { findMany: async () => [] })
    fake('analyticsEvent', { findMany: async () => [] })
    const values = await leadTemperatureFor('09121112233', { fresh: true, now: NOW })
    assert.deepEqual(where[0], { phone: { endsWith: '9121112233' } })
    assert.deepEqual(where[2], { customerPhone: { endsWith: '9121112233' } })
    assert.equal(typeof values.lead_temperature, 'string')
  })
}
