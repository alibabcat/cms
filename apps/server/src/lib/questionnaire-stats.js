import { QUESTIONS, QUESTION_COUNT } from './questionnaire.js'

const DAY_MS = 86_400_000
const TEMPERATURES = ['HOT', 'WARM', 'LUKEWARM', 'COLD']
const STATUSES = ['COMPLETED', 'IN_PROGRESS', 'ABANDONED']
const CRM_STATUSES = ['SYNCED', 'PENDING', 'SKIPPED', 'FAILED', 'INVALID']

// Days are counted on the Tehran calendar, the one the admins live on.
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' })

function countBy(rows, keys, pick) {
  const counts = Object.fromEntries(keys.map((key) => [key, 0]))
  for (const row of rows) {
    const key = pick(row)
    if (key in counts) counts[key] += 1
  }
  return counts
}

/** The utm_source a row's visitor arrived with, lower-cased, or '' when they came without one. */
function sourceOf(row) {
  const source = row.attribution?.utm?.utm_source
  return typeof source === 'string' ? source.trim().toLowerCase().slice(0, 100) : ''
}

/**
 * Started and completed questionnaires per utm_source, busiest first. Sources past the
 * first `limit` are summed into one '(other)' row; '' is the visitors with no UTM.
 */
export function sourceBreakdown(rows, limit = 10) {
  const by = new Map()
  for (const row of rows) {
    const source = sourceOf(row)
    const entry = by.get(source) || { source, started: 0, completed: 0 }
    entry.started += 1
    if (row.status === 'COMPLETED') entry.completed += 1
    by.set(source, entry)
  }
  const list = [...by.values()].sort((a, b) => b.started - a.started || a.source.localeCompare(b.source))
  if (list.length <= limit) return list
  const rest = list.slice(limit).reduce((sum, r) => ({ source: '(other)', started: sum.started + r.started, completed: sum.completed + r.completed }), { source: '(other)', started: 0, completed: 0 })
  return [...list.slice(0, limit), rest]
}

function average(values) {
  const list = values.filter((value) => Number.isFinite(value))
  return list.length ? Math.round(list.reduce((sum, value) => sum + value, 0) / list.length) : null
}

/**
 * What the admin charts show, from every submission row (id, status,
 * answeredCount, scores, temperature, crmStatus, attribution, dates and answers):
 * a daily trend of the last `days` days, how leads split by status,
 * temperature and CRM outcome, the combined-score distribution, the question
 * where unfinished questionnaires stopped, and how each question was answered.
 */
export function questionnaireStats(rows, { days = 30, now = new Date() } = {}) {
  const completed = rows.filter((row) => row.status === 'COMPLETED')

  const daily = []
  const byDay = new Map()
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = dayKey.format(new Date(now.getTime() - i * DAY_MS))
    if (byDay.has(day)) continue
    const bucket = { day, started: 0, completed: 0 }
    byDay.set(day, bucket)
    daily.push(bucket)
  }
  for (const row of rows) {
    const started = byDay.get(dayKey.format(new Date(row.createdAt)))
    if (started) started.started += 1
    if (row.completedAt) {
      const done = byDay.get(dayKey.format(new Date(row.completedAt)))
      if (done) done.completed += 1
    }
  }

  // Ten 10-point bins; a perfect 100 falls in the last one.
  const scoreBins = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9, count: 0 }))
  for (const row of completed) {
    if (!Number.isFinite(row.combinedScore)) continue
    scoreBins[Math.min(9, Math.max(0, Math.floor(row.combinedScore / 10)))].count += 1
  }

  // An unfinished questionnaire with N answers stopped at question N + 1.
  const dropoff = Array.from({ length: QUESTION_COUNT }, (_, i) => ({ question: i + 1, count: 0 }))
  for (const row of rows) {
    if (row.status === 'COMPLETED') continue
    const at = Math.min(QUESTION_COUNT, Math.max(1, (Number(row.answeredCount) || 0) + 1))
    dropoff[at - 1].count += 1
  }

  const questions = QUESTIONS.map((question) => {
    const counts = question.options.map(() => 0)
    let answered = 0
    for (const row of rows) {
      const value = row.answers && typeof row.answers === 'object' ? row.answers[String(question.id)] : undefined
      const picked = question.type === 'multi' ? (Array.isArray(value) ? value : []) : Number.isInteger(value) ? [value] : []
      if (!picked.length) continue
      answered += 1
      for (const index of picked) if (Number.isInteger(index) && index >= 0 && index < counts.length) counts[index] += 1
    }
    const correctIndex = question.section === 'education' && question.correctOption ? Number(question.correctOption) - 1 : null
    return {
      id: question.id,
      section: question.section,
      type: question.type,
      question: question.question,
      answered,
      correctIndex,
      options: question.options.map((label, index) => ({ label, count: counts[index] })),
    }
  })

  return {
    total: rows.length,
    days,
    status: countBy(rows, STATUSES, (row) => row.status),
    temperature: countBy(completed, TEMPERATURES, (row) => row.temperature),
    crm: countBy(rows, CRM_STATUSES, (row) => row.crmStatus),
    sources: sourceBreakdown(rows),
    averages: {
      education: average(completed.map((row) => row.educationScore)),
      sales: average(completed.map((row) => row.salesScore)),
      combined: average(completed.map((row) => row.combinedScore)),
    },
    daily,
    scoreBins,
    dropoff,
    questions,
  }
}
