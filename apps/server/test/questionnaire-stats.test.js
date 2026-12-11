const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { QUESTIONS, QUESTION_COUNT } = await import('../src/lib/questionnaire.js')
const { questionnaireStats, sourceBreakdown } = await import('../src/lib/questionnaire-stats.js')

const now = new Date('2026-12-10T12:00:00Z')
const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000)

const rows = [
  { status: 'COMPLETED', answeredCount: QUESTION_COUNT, educationScore: 100, salesScore: 80, combinedScore: 90, temperature: 'HOT', crmStatus: 'SYNCED', createdAt: hoursAgo(2), completedAt: hoursAgo(1), answers: { 1: 0, 9: 2 } },
  { status: 'COMPLETED', answeredCount: QUESTION_COUNT, educationScore: 50, salesScore: 50, combinedScore: 50, temperature: 'LUKEWARM', crmStatus: 'FAILED', createdAt: hoursAgo(30), completedAt: hoursAgo(29), answers: { 1: 1 } },
  { status: 'COMPLETED', answeredCount: QUESTION_COUNT, educationScore: 100, salesScore: 100, combinedScore: 100, temperature: 'HOT', crmStatus: 'SYNCED', createdAt: hoursAgo(3), completedAt: hoursAgo(2), answers: {} },
  { status: 'IN_PROGRESS', answeredCount: 0, crmStatus: 'PENDING', createdAt: hoursAgo(5), completedAt: null, answers: {} },
  { status: 'ABANDONED', answeredCount: 4, crmStatus: 'SKIPPED', createdAt: hoursAgo(24 * 60), completedAt: null, answers: { 1: 1 } },
]

test('questionnaire stats count statuses, temperatures and CRM outcomes', () => {
  const stats = questionnaireStats(rows, { days: 30, now })
  assert.equal(stats.total, 5)
  assert.deepEqual(stats.status, { COMPLETED: 3, IN_PROGRESS: 1, ABANDONED: 1 })
  assert.deepEqual(stats.temperature, { HOT: 2, WARM: 0, LUKEWARM: 1, COLD: 0 })
  assert.equal(stats.crm.SYNCED, 2)
  assert.equal(stats.crm.FAILED, 1)
  assert.deepEqual(stats.averages, { education: 83, sales: 77, combined: 80 })
})

test('questionnaire stats bucket the last days and leave older rows out of the trend', () => {
  const stats = questionnaireStats(rows, { days: 30, now })
  assert.equal(stats.daily.length, 30)
  assert.equal(stats.daily.reduce((sum, day) => sum + day.started, 0), 4)
  assert.equal(stats.daily.reduce((sum, day) => sum + day.completed, 0), 3)
  assert.equal(stats.daily.at(-1).day, '2026-12-10')
})

test('questionnaire stats bin scores, place a perfect score in the last bin, and find where drafts stopped', () => {
  const stats = questionnaireStats(rows, { days: 30, now })
  assert.equal(stats.scoreBins[9].count, 2)
  assert.equal(stats.scoreBins[5].count, 1)
  assert.equal(stats.dropoff[0].count, 1)
  assert.equal(stats.dropoff[4].count, 1)
})

test('questionnaire stats count each option chosen and mark the correct one of a test question', () => {
  const stats = questionnaireStats(rows, { days: 30, now })
  const first = stats.questions.find((q) => q.id === 1)
  assert.equal(first.answered, 3)
  assert.equal(first.options[0].count, 1)
  assert.equal(first.options[1].count, 2)
  const nine = stats.questions.find((q) => q.id === 9)
  assert.equal(nine.correctIndex, Number(QUESTIONS.find((q) => q.id === 9).correctOption) - 1)
  assert.equal(stats.questions.find((q) => q.id === 1).correctIndex, null)
})

test('questionnaire stats split submissions by utm_source, with no-UTM kept apart', () => {
  const withSources = [
    { status: 'COMPLETED', attribution: { utm: { utm_source: 'Instagram' } } },
    { status: 'IN_PROGRESS', attribution: { utm: { utm_source: 'instagram' } } },
    { status: 'COMPLETED', attribution: { utm: { utm_source: 'telegram' } } },
    { status: 'COMPLETED', attribution: { landingPage: '/questionnaire' } },
    { status: 'ABANDONED', attribution: null },
  ]
  assert.deepEqual(sourceBreakdown(withSources), [
    { source: '', started: 2, completed: 1 },
    { source: 'instagram', started: 2, completed: 1 },
    { source: 'telegram', started: 1, completed: 1 },
  ])
  assert.deepEqual(sourceBreakdown(withSources, 1), [
    { source: '', started: 2, completed: 1 },
    { source: '(other)', started: 3, completed: 2 },
  ])
  assert.deepEqual(questionnaireStats(rows, { days: 30, now }).sources, [{ source: '', started: 5, completed: 3 }])
})
