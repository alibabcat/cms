process.env.JWT_SECRET ||= 'test'
process.env.CRM_INBOUND_URL = 'http://crm.test/api/integrations/leads/inbound'
process.env.CRM_API_KEY = 'crm-key'

const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { QUESTIONS, scoreAnswers, validateAnswers } = await import('../src/lib/questionnaire.js')
const { sendQuestionnaireLeadToCrm } = await import('../src/services/questionnaire-crm.js')

function answersByIndex(entries) {
  return Object.fromEntries(Object.entries(entries).map(([id, value]) => [String(id), value]))
}

test('questionnaire scores correct educational answers and weighted sales answers', () => {
  const answers = answersByIndex({
    9: 2,
    10: 2,
    11: 2,
    12: 1,
    13: 2,
    14: 2,
    15: 4,
    16: 0,
    17: 0,
    18: 0,
    19: 4,
    20: 2,
  })

  const score = scoreAnswers(answers)
  assert.equal(score.correctCount, 6)
  assert.equal(score.educationScore, 100)
  assert.equal(score.salesScore, 100)
  assert.equal(score.combinedScore, 100)
  assert.equal(score.temperature, 'HOT')
})

test('questionnaire temperature weighs sales readiness above knowledge', () => {
  const answers = answersByIndex({
    9: 2,
    10: 0,
    11: 0,
    12: 1,
    13: 0,
    14: 0,
    15: 2,
    16: 2,
    17: 2,
    18: 2,
    19: 2,
    20: 1,
  })

  const score = scoreAnswers(answers)
  assert.equal(score.correctCount, 2)
  assert.equal(score.educationScore, 33)
  assert.equal(score.salesScore, 46)
  assert.equal(score.combinedScore, 43)
  assert.equal(score.temperature, 'LUKEWARM')
})

test('questionnaire: a ready buyer with little knowledge is still hot', () => {
  // q9-q14 all wrong, q15-q20 at the readiest answers (as in the full-marks test).
  const answers = answersByIndex({ 9: 0, 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 4, 16: 0, 17: 0, 18: 0, 19: 4, 20: 2 })
  const score = scoreAnswers(answers)
  assert.equal(score.educationScore, 0)
  assert.equal(score.salesScore, 100)
  assert.equal(score.combinedScore, 80)
  assert.equal(score.temperature, 'HOT')
})

test('questionnaire validation enforces complete answers and q4 exclusivity', () => {
  const incomplete = validateAnswers({}, { complete: true })
  assert.equal(incomplete.ok, false)
  assert.equal(incomplete.errors.length, QUESTIONS.length)

  const invalidMulti = validateAnswers({ 4: [0, 1] }, { complete: false })
  assert.equal(invalidMulti.ok, false)

  const validMulti = validateAnswers({ 4: [1, 3] }, { complete: false })
  assert.equal(validMulti.ok, true)
  assert.deepEqual(validMulti.answers['4'], [1, 3])
})

test('questionnaire CRM lead carries scores and structured answer details', async () => {
  let sent = null
  globalThis.fetch = async (url, init) => {
    sent = { url, body: JSON.parse(init.body) }
    return { ok: true, status: 201, json: async () => ({ duplicate: false, data: { id: 'lead-1' } }) }
  }

  const answers = answersByIndex({ 5: 0, 9: 2, 17: 0, 20: 3 })
  const res = await sendQuestionnaireLeadToCrm({
    id: 42,
    name: 'رضا احمدی',
    phone: '09123456789',
    email: 'reza@example.com',
    status: 'COMPLETED',
    answers,
    answeredCount: 20,
    correctCount: 1,
    educationScore: 17,
    salesScore: 70,
    combinedScore: 44,
    temperature: 'LUKEWARM',
  }, { lead_temperature: 'HOT', lead_temperature_label: 'داغ' })

  assert.equal(res.ok, true)
  assert.equal(sent.body.mobile, '09123456789')
  assert.equal(sent.body.customValues.form, 'questionnaire')
  assert.equal(sent.body.customValues.questionnaire_id, 42)
  assert.equal(sent.body.customValues.completion_status, 'complete')
  assert.equal(sent.body.customValues.answered_count, 20)
  assert.equal(sent.body.customValues.start_time, 'همین حالا')
  assert.equal(sent.body.customValues.education_score, 17)
  assert.equal(sent.body.customValues.sales_score, 70)
  assert.equal(sent.body.customValues.combined_score, 44)
  // «دمای لید» is the site's lead temperature; the questionnaire's own never reaches the CRM.
  assert.equal(sent.body.customValues.lead_temperature, 'HOT')
  assert.equal(sent.body.customValues.lead_temperature_label, 'داغ')
  assert.equal('lead_temperature' in sent.body.customValues.questionnaire_snapshot, false)
  assert.match(sent.body.customValues.message, /دمای لید در سایت: داغ/)
  assert.equal(sent.body.customValues.goal, 'ایجاد درآمد دوم')
  assert.equal(sent.body.customValues.q9, 'بررسی علت زیان و پایبندی به برنامه')

  const snapshot = sent.body.customValues.questionnaire_snapshot
  assert.equal(snapshot.version, 1)
  assert.equal(snapshot.questionnaire_id, 42)
  assert.equal(snapshot.completion_status, 'complete')
  assert.equal(snapshot.question_count, 20)
  assert.equal(snapshot.sales_max, 100)
  assert.equal(snapshot.questions.length, 20)
  const q9 = snapshot.questions.find((question) => question.id === 9)
  assert.equal(q9.question, 'پس از یک معامله زیان‌ده معمولاً چه واکنشی نشان می‌دهید؟')
  assert.equal(q9.answer, 'بررسی علت زیان و پایبندی به برنامه')
  assert.deepEqual(q9.answer_indexes, [2])
  assert.equal(q9.is_correct, true)
  assert.equal(q9.correct_answer, 'بررسی علت زیان و پایبندی به برنامه')
  assert.equal(q9.earned_score, 1)
  assert.equal(q9.max_score, 1)
  const q17 = snapshot.questions.find((question) => question.id === 17)
  assert.equal(q17.answer, 'همین حالا')
  assert.equal(q17.earned_score, 25)
  assert.equal(q17.max_score, 25)
  assert.equal(q17.options.length, 5)
})

test('incomplete questionnaire CRM lead is marked partial and does not erase empty segments', async () => {
  let sent = null
  globalThis.fetch = async (url, init) => {
    sent = { body: JSON.parse(init.body) }
    return { ok: true, status: 201, json: async () => ({ duplicate: true, data: { id: 'lead-1' } }) }
  }

  await sendQuestionnaireLeadToCrm({
    id: 43,
    name: 'رضا احمدی',
    phone: '09123456789',
    status: 'ABANDONED',
    answers: { 17: 0 },
    answeredCount: 1,
    correctCount: 0,
    educationScore: 0,
    salesScore: 25,
    combinedScore: 13,
    temperature: 'COLD',
  })

  assert.equal(sent.body.customValues.completion_status, 'incomplete')
  // No site temperature given: the lead's temperature is left as it is.
  assert.equal('lead_temperature' in sent.body.customValues, false)
  assert.equal(sent.body.customValues.q17, 'همین حالا')
  assert.equal('goal' in sent.body.customValues, false)
  const snapshot = sent.body.customValues.questionnaire_snapshot
  assert.equal(snapshot.completion_status, 'incomplete')
  assert.equal('lead_temperature' in snapshot, false)
  assert.equal(snapshot.questions.find((question) => question.id === 17).answer, 'همین حالا')
  assert.equal(snapshot.questions.find((question) => question.id === 1).answer, null)
  assert.equal(snapshot.questions.find((question) => question.id === 9).earned_score, null)
})

test('visitor report: strong knowledge, no risk warning, sales data not exposed', async () => {
  const { assessmentReport } = await import('../src/lib/questionnaire.js')
  const report = assessmentReport(answersByIndex({ 3: 1, 7: 0, 8: 1, 9: 2, 10: 2, 11: 2, 12: 1, 13: 2, 14: 2, 15: 3 }))
  assert.equal(report.knowledge.correctCount, 6)
  assert.equal(report.knowledge.level, 'strong')
  assert.equal(report.knowledge.headline, 'دانش مالی مناسبی دارید')
  assert.equal(report.dimensions.find((d) => d.key === 'risk').score, 100)
  assert.ok(report.insights.some((i) => i.title === 'مدیریت ریسک را درست می‌فهمید'))
  assert.ok(report.insights.some((i) => i.title === 'دانش دارید، تجربه عملی کم است'))
  assert.ok(report.topics.every((t) => t.correct && t.lesson === null))
  const json = JSON.stringify(report)
  assert.equal(json.includes('salesScore'), false)
  assert.equal(json.includes('temperature'), false)
})

test('visitor report: weak risk answers conclude money management is needed', async () => {
  const { assessmentReport } = await import('../src/lib/questionnaire.js')
  const report = assessmentReport(answersByIndex({ 3: 4, 6: 5, 9: 0, 10: 0, 11: 0, 12: 0, 13: 0, 14: 2, 15: 0 }))
  assert.equal(report.knowledge.correctCount, 1)
  assert.equal(report.knowledge.level, 'weak')
  assert.equal(report.dimensions.find((d) => d.key === 'risk').score, 0)
  assert.equal(report.dimensions.find((d) => d.key === 'psychology').score, 0)
  const titles = report.insights.map((i) => i.title)
  assert.ok(titles.includes('به آموزش مدیریت سرمایه و ریسک نیاز دارید'))
  assert.ok(titles.includes('کنترل هیجان را جدی بگیرید'))
  assert.ok(titles.includes('معامله می‌کنید، اما پایه دانش کامل نیست'))
  assert.ok(titles.includes('زمان محدودی دارید'))
  assert.ok(report.topics.find((t) => t.id === 11).lesson)
  assert.ok(report.needs.includes('مدیریت ریسک و سرمایه'))
})

test('questionnaire CRM lead carries the campaign the visitor came from', async () => {
  let sent = null
  globalThis.fetch = async (url, init) => {
    sent = JSON.parse(init.body)
    return { ok: true, status: 201, json: async () => ({}) }
  }
  await sendQuestionnaireLeadToCrm({
    id: 7,
    name: 'رضا احمدی',
    phone: '09123456789',
    status: 'COMPLETED',
    answers: answersByIndex({ 5: 0 }),
    answeredCount: 20,
    attribution: { utm: { utm_source: 'instagram', utm_campaign: 'yalda' }, landingPage: '/questionnaire?utm_source=instagram', referrer: 'https://instagram.com/' },
  })
  assert.deepEqual(sent.customValues.utm, { utm_source: 'instagram', utm_campaign: 'yalda' })
  assert.equal(sent.customValues.landingPage, '/questionnaire?utm_source=instagram')
  assert.equal(sent.customValues.referrer, 'https://instagram.com/')
  assert.equal(sent.customValues.form, 'questionnaire')

  await sendQuestionnaireLeadToCrm({ id: 8, name: 'رضا احمدی', phone: '09123456789', status: 'COMPLETED', answers: {}, attribution: null })
  assert.equal('utm' in sent.customValues, false)
})
