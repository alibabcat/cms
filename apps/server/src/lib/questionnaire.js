import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

function loadQuestionnaire() {
  const candidates = [
    process.env.QUESTIONNAIRE_FILE,
    resolve(here, '../data/questionnaire.json'),
    resolve(here, '../../../website/src/data/questionnaire.json'),
  ].filter(Boolean)

  for (const path of candidates) {
    try {
      return JSON.parse(readFileSync(path, 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  }
  throw new Error(`questionnaire.json not found; looked in:\n  ${candidates.join('\n  ')}`)
}

function loadScoring() {
  const candidates = [
    process.env.QUESTIONNAIRE_SCORING_FILE,
    resolve(here, '../data/questionnaire-scoring.json'),
  ].filter(Boolean)

  for (const path of candidates) {
    try {
      return JSON.parse(readFileSync(path, 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  }
  throw new Error(`questionnaire-scoring.json not found; looked in:\n  ${candidates.join('\n  ')}`)
}

// Correct answers and sales weights stay server-only. The browser receives the
// question catalogue, but not the key that would let someone game the lead score.
const scoring = loadScoring()
export const QUESTIONS = loadQuestionnaire().map((q) => ({ ...q, ...(scoring[String(q.id)] || {}) }))
export const QUESTION_COUNT = QUESTIONS.length
export const EDUCATION_QUESTION_COUNT = QUESTIONS.filter((q) => q.section === 'education').length

export const TEMPERATURE_LABELS = {
  HOT: 'داغ',
  WARM: 'گرم',
  LUKEWARM: 'نیمه‌گرم',
  COLD: 'سرد',
}

function keyOf(id) {
  return String(id)
}

function isPlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Validate the browser's answers against the authoritative catalogue. Answer
 * values are zero-based option indexes; q4 is the only multi-select and its
 * first option («هیچ») is exclusive.
 */
export function validateAnswers(input, { complete = false } = {}) {
  if (!isPlainObject(input)) return { ok: false, errors: ['پاسخ‌ها نامعتبر هستند'], answers: {} }

  const answers = {}
  const errors = []

  for (const question of QUESTIONS) {
    const key = keyOf(question.id)
    const raw = input[key]

    if (raw === undefined || raw === null || raw === '') {
      if (complete) errors.push(`پاسخ سؤال ${question.id} ارسال نشده است`)
      continue
    }

    if (question.type === 'multi') {
      if (!Array.isArray(raw) || raw.length === 0) {
        errors.push(`پاسخ سؤال ${question.id} باید شامل حداقل یک گزینه باشد`)
        continue
      }
      const indexes = [...new Set(raw.map((v) => Number(v)))]
      if (indexes.some((v) => !Number.isInteger(v) || v < 0 || v >= question.options.length)) {
        errors.push(`پاسخ سؤال ${question.id} نامعتبر است`)
        continue
      }
      if (indexes.includes(0) && indexes.length > 1) {
        errors.push(`در سؤال ${question.id} گزینه «هیچ» با سایر گزینه‌ها ترکیب نمی‌شود`)
        continue
      }
      answers[key] = indexes.sort((a, b) => a - b)
      continue
    }

    const index = Number(raw)
    if (!Number.isInteger(index) || index < 0 || index >= question.options.length) {
      errors.push(`پاسخ سؤال ${question.id} نامعتبر است`)
      continue
    }
    answers[key] = index
  }

  return { ok: errors.length === 0, errors, answers }
}

export function answerCounts(answers) {
  const answered = QUESTIONS.filter((q) => answers[keyOf(q.id)] !== undefined).length
  return {
    answered,
    total: QUESTION_COUNT,
    progress: Math.round((answered / QUESTION_COUNT) * 100),
  }
}

/**
 * Educational score: correct answers among q9-q14, out of 100.
 * Sales score: the weighted readiness answers q15-q20, out of 100.
 * Lead temperature weighs buying readiness far above knowledge: knowing more
 * about markets is no sign of wanting to buy (if anything, the one who knows
 * less needs a course more). The parts stay separate in the CRM.
 *
 * `model` is the admin's tuning (lib/lead-settings.js `questionnaire`): the percent of
 * the combined score taken from knowledge, and where each temperature begins.
 */
export const DEFAULT_QUESTIONNAIRE_MODEL = Object.freeze({ educationWeight: 20, hot: 80, warm: 60, lukewarm: 40 })

/** «education20-sales80»: which weighting produced a score, for the CRM. */
export const scoringModelName = (model = DEFAULT_QUESTIONNAIRE_MODEL) =>
  `education${model.educationWeight}-sales${100 - model.educationWeight}`

export function temperatureOf(combinedScore, model = DEFAULT_QUESTIONNAIRE_MODEL) {
  return combinedScore >= model.hot ? 'HOT' : combinedScore >= model.warm ? 'WARM' : combinedScore >= model.lukewarm ? 'LUKEWARM' : 'COLD'
}

export function scoreAnswers(answers, model = DEFAULT_QUESTIONNAIRE_MODEL) {
  let correctCount = 0
  for (const q of QUESTIONS.filter((question) => question.section === 'education')) {
    const selected = answers[keyOf(q.id)]
    if (Number.isInteger(selected) && selected === Number(q.correctOption) - 1) correctCount += 1
  }

  let salesRaw = 0
  let salesMax = 0
  for (const q of QUESTIONS.filter((question) => question.section === 'sales')) {
    salesMax += Number(q.salesCap) || 0
    const selected = answers[keyOf(q.id)]
    if (Number.isInteger(selected)) salesRaw += Number(q.salesScores?.[selected]) || 0
  }

  const educationScore = EDUCATION_QUESTION_COUNT ? Math.round((correctCount / EDUCATION_QUESTION_COUNT) * 100) : 0
  const salesScore = salesMax ? Math.min(100, Math.max(0, Math.round((salesRaw / salesMax) * 100))) : 0
  const educationWeight = model.educationWeight / 100
  const combinedScore = Math.round(educationScore * educationWeight + salesScore * (1 - educationWeight))
  const temperature = temperatureOf(combinedScore, model)

  return {
    correctCount,
    educationScore,
    salesScore,
    salesMax,
    combinedScore,
    temperature,
    temperatureLabel: TEMPERATURE_LABELS[temperature],
  }
}

export function answerText(question, value) {
  if (value === undefined || value === null) return ''
  if (question.type === 'multi') {
    return (Array.isArray(value) ? value : []).map((i) => question.options[i]).filter(Boolean).join('، ')
  }
  return question.options[value] || ''
}

/** Compact, human-readable copy of every answer for CRM/custom reporting. */
export function answerSummary(answers) {
  return QUESTIONS.map((q) => ({
    id: q.id,
    question: q.question,
    answer: answerText(q, answers[keyOf(q.id)]),
  })).filter((row) => row.answer)
}

export function questionnaireSnapshot(answers, score, submission = {}) {
  const completed = submission.status === 'COMPLETED'
  const answeredCount = submission.answeredCount ?? answerCounts(answers).answered
  return {
    version: 1,
    questionnaire_id: submission.id ?? null,
    scoring_model: submission.scoringModel || scoringModelName(),
    completion_status: completed ? 'complete' : 'incomplete',
    submitted_at: submission.completedAt || submission.abandonedAt || null,
    answered_count: answeredCount,
    question_count: QUESTION_COUNT,
    education_question_count: EDUCATION_QUESTION_COUNT,
    correct_count: score.correctCount ?? 0,
    education_score: score.educationScore ?? 0,
    sales_score: score.salesScore ?? 0,
    sales_max: score.salesMax ?? QUESTIONS.filter((question) => question.section === 'sales').reduce((total, question) => total + (Number(question.salesCap) || 0), 0),
    combined_score: score.combinedScore ?? 0,
    // No lead_temperature here: the CRM reads it from the snapshot first, and the lead's
    // temperature is the site's (services/lead-score-crm.js), not the questionnaire's.
    questions: QUESTIONS.map((question) => {
      const value = answers[keyOf(question.id)]
      const answerIndexes = question.type === 'multi'
        ? (Array.isArray(value) ? value : [])
        : Number.isInteger(value) ? [value] : []
      const answered = answerIndexes.length > 0
      const isEducation = question.section === 'education'
      const isSales = question.section === 'sales'
      const correctIndex = Number(question.correctOption) - 1
      const isCorrect = isEducation && answered ? answerIndexes[0] === correctIndex : null
      const earnedScore = isEducation && answered
        ? (isCorrect ? 1 : 0)
        : isSales && answered
          ? Number(question.salesScores?.[answerIndexes[0]]) || 0
          : null
      const maxScore = isEducation ? 1 : isSales ? Number(question.salesCap) || 0 : null
      return {
        id: question.id,
        section: question.section,
        type: question.type,
        question: question.question,
        options: question.options,
        answer: answerText(question, value) || null,
        answer_indexes: answerIndexes,
        is_correct: isCorrect,
        correct_answer: isEducation ? question.options[correctIndex] || null : null,
        earned_score: earnedScore,
        max_score: maxScore,
      }
    }),
  }
}

// ---------- Visitor report ----------
// What the visitor sees after finishing: their knowledge level, a score per
// skill area, and plain conclusions drawn from the test and profile answers.
// The sales score and lead temperature stay internal (CRM + admin only).

const TEST_TOPICS = {
  9: { label: 'رفتار پس از زیان', lesson: 'پس از هر زیان، علت را بررسی کنید و به برنامه پایبند بمانید؛ افزایش حجم یا ورود فوری برای «جبران» همان معامله انتقامی است.' },
  10: { label: 'هدف مدیریت ریسک', lesson: 'هدف مدیریت ریسک حذف زیان نیست؛ کنترل اندازه زیان و حفاظت از سرمایه است.' },
  11: { label: 'اهرم (لوریج)', lesson: 'اهرم سود و زیان را همزمان بزرگ می‌کند و باید متناسب با حد ضرر و اندازه حساب انتخاب شود.' },
  12: { label: 'نسبت سود به زیان', lesson: 'نرخ برد بالا به‌تنهایی کافی نیست؛ نسبت سود به زیان و هزینه معاملات تعیین می‌کند استراتژی سودآور است یا نه.' },
  13: { label: 'حد ضرر و پایبندی', lesson: 'وقتی بازار خلاف تحلیل حرکت می‌کند، حد ضرر را حذف نکنید و حجم را بالا نبرید؛ به مدیریت ریسک پایبند بمانید.' },
  14: { label: 'ارزیابی استراتژی', lesson: 'عملکرد استراتژی را با سابقه مستند و تعداد معاملات کافی بسنجید، نه با چند معامله موفق یا شهرت تحلیل‌گر.' },
}

const clamp100 = (n) => Math.max(0, Math.min(100, Math.round(n)))

function pick(answers, id) {
  const v = answers[keyOf(id)]
  return v === undefined ? null : v
}

function isCorrect(answers, id) {
  const q = QUESTIONS.find((question) => question.id === id)
  const v = pick(answers, id)
  return Boolean(q) && Number.isInteger(v) && v === Number(q.correctOption) - 1
}

function share(answers, ids) {
  return ids.filter((id) => isCorrect(answers, id)).length / ids.length
}

/**
 * The visitor-facing assessment of a completed questionnaire. Option indexes
 * refer to apps/website/src/data/questionnaire.json; change both together.
 */
export function assessmentReport(answers) {
  const score = scoreAnswers(answers)
  const familiarity = pick(answers, 3) // 0 none … 4 experienced trader
  const training = pick(answers, 7) // 0 none … 4 advanced
  const markets = Array.isArray(pick(answers, 4)) ? pick(answers, 4) : []
  const concern = pick(answers, 6)
  const obstacle = pick(answers, 8)
  const dailyTime = pick(answers, 15) // 0 <30min … 4 >4h

  const emotionIssue = concern === 2 || concern === 5 || obstacle === 4
  const experience = clamp100(
    ((Number.isInteger(familiarity) ? familiarity : 0) / 4) * 50
      + ((Number.isInteger(training) ? training : 0) / 4) * 35
      + (markets.some((m) => m > 0) ? 15 : 0),
  )

  const dimensions = [
    { key: 'knowledge', label: 'دانش مالی', score: score.educationScore },
    { key: 'risk', label: 'مدیریت ریسک و سرمایه', score: clamp100(share(answers, [10, 11, 13]) * 100) },
    { key: 'psychology', label: 'روانشناسی و کنترل هیجان', score: clamp100((isCorrect(answers, 9) ? 60 : 0) + (emotionIssue ? 0 : 40)) },
    { key: 'strategy', label: 'تحلیل و ارزیابی استراتژی', score: clamp100(share(answers, [12, 14]) * 100) },
    { key: 'experience', label: 'تجربه و سابقه آموزشی', score: experience },
    { key: 'time', label: 'زمان در دسترس', score: clamp100(((Number.isInteger(dailyTime) ? dailyTime : 0) / 4) * 100) },
  ]
  const dim = Object.fromEntries(dimensions.map((d) => [d.key, d.score]))

  const level = score.correctCount >= 5
    ? { key: 'strong', label: 'دانش مالی مناسب', headline: 'دانش مالی مناسبی دارید', text: 'اصول کلیدی معامله‌گری را به‌خوبی می‌شناسید. تمرکز بعدی شما باید اجرای منظم و تجربه عملی هدفمند باشد.' }
    : score.correctCount >= 3
      ? { key: 'fair', label: 'دانش پایه', headline: 'پایه خوبی دارید، اما خلأهای مهمی هست', text: 'بخشی از اصول را می‌دانید، اما چند مفهوم کلیدی هنوز جا نیفتاده و همین‌ها معمولاً منشأ زیان‌های بزرگ هستند.' }
      : { key: 'weak', label: 'نیازمند آموزش پایه', headline: 'پیش از معامله واقعی به آموزش اصولی نیاز دارید', text: 'مفاهیم پایه مدیریت ریسک و ارزیابی استراتژی هنوز برای شما شکل نگرفته است. ورود به بازار بدون این پایه، سرمایه را در معرض خطر جدی قرار می‌دهد.' }

  const stage = experience >= 65 ? 'باتجربه' : experience >= 35 ? 'در حال یادگیری' : 'تازه‌کار'

  // Conclusions, most important first. tone: good | warn | info
  const insights = []
  if (dim.risk === 100) {
    insights.push({ tone: 'good', title: 'مدیریت ریسک را درست می‌فهمید', text: 'هدف ریسک، اثر اهرم و رفتار درست در برابر حرکت مخالف بازار را می‌شناسید؛ این مهم‌ترین مهارت بقا در بازار است.' })
  } else {
    insights.push({ tone: 'warn', title: 'به آموزش مدیریت سرمایه و ریسک نیاز دارید', text: 'بیشتر حساب‌ها نه با تحلیل اشتباه، بلکه با مدیریت سرمایه ضعیف از بین می‌روند. یادگیری تعیین حجم، حد ضرر و اهرم مناسب اولویت اول شماست.' })
  }
  if (!isCorrect(answers, 9) || emotionIssue) {
    insights.push({ tone: 'warn', title: 'کنترل هیجان را جدی بگیرید', text: !isCorrect(answers, 9)
      ? 'واکنش شما پس از زیان نشانه خطر معامله انتقامی است. داشتن ژورنال معاملاتی و قانون توقف پس از زیان کمک بزرگی است.'
      : 'خودتان هیجان یا ترس از زیان را مانع اصلی می‌دانید. آموزش روانشناسی معامله و یک برنامه معاملاتی مکتوب این مانع را کوچک می‌کند.' })
  }
  if (dim.strategy < 100) {
    insights.push({ tone: 'warn', title: 'ارزیابی استراتژی را یاد بگیرید', text: 'برای قضاوت درباره یک استراتژی، به نسبت سود به زیان، هزینه معاملات و آمار تعداد کافی معامله نیاز دارید، نه چند نتیجه موفق.' })
  } else {
    insights.push({ tone: 'good', title: 'نگاه آماری به استراتژی دارید', text: 'می‌دانید سودآوری از نسبت سود به زیان و عملکرد مستند می‌آید؛ این نگاه شما را از استراتژی‌های فریبنده دور نگه می‌دارد.' })
  }
  if (obstacle === 3 || concern === 4) {
    insights.push({ tone: 'info', title: 'به یک استراتژی مدون نیاز دارید', text: 'نداشتن استراتژی مشخص را مانع خود دانسته‌اید. یک سیستم معاملاتی با قوانین ورود، خروج و مدیریت ریسک مکتوب، قدم بعدی شماست.' })
  }
  if (level.key === 'strong' && experience < 50) {
    insights.push({ tone: 'info', title: 'دانش دارید، تجربه عملی کم است', text: 'پایه نظری شما خوب است؛ تمرین روی حساب دمو یا حجم کوچک، زیر نظر یک منتور، دانش را به مهارت تبدیل می‌کند.' })
  }
  if (level.key !== 'strong' && Number.isInteger(familiarity) && familiarity >= 3) {
    insights.push({ tone: 'warn', title: 'معامله می‌کنید، اما پایه دانش کامل نیست', text: 'معامله در بازار واقعی با خلأهای آموزشی پرهزینه است. پیش از افزایش حجم، اصول را تکمیل کنید.' })
  }
  if (Number.isInteger(familiarity) && familiarity <= 1 && (!Number.isInteger(training) || training === 0)) {
    insights.push({ tone: 'info', title: 'از یک نقشه راه پایه شروع کنید', text: 'شما در ابتدای مسیر هستید. یک آموزش ساختارمند از مفاهیم پایه تا مدیریت ریسک، از سردرگمی و آزمون‌وخطای پرهزینه جلوگیری می‌کند.' })
  }
  if (obstacle === 1) {
    insights.push({ tone: 'info', title: 'تجربه عملی کسب کنید', text: 'کمبود تجربه عملی را مانع می‌دانید. تمرین منظم با حساب دمو و ثبت هر معامله در ژورنال، سریع‌ترین راه کسب تجربه است.' })
  }
  if (Number.isInteger(dailyTime) && dailyTime <= 1) {
    insights.push({ tone: 'info', title: 'زمان محدودی دارید', text: 'با زمان کمتر از یک ساعت در روز، سبک‌های معاملاتی میان‌مدت و یک برنامه آموزشی منظم و کوتاه برای شما مناسب‌تر است.' })
  }

  const topics = Object.entries(TEST_TOPICS).map(([id, topic]) => {
    const correct = isCorrect(answers, Number(id))
    return { id: Number(id), label: topic.label, correct, lesson: correct ? null : topic.lesson }
  })

  const strengths = dimensions.filter((d) => d.key !== 'time' && d.score >= 70).map((d) => d.label)
  const needs = dimensions.filter((d) => d.key !== 'time' && d.score < 50).map((d) => d.label)

  return {
    knowledge: {
      score: score.educationScore,
      correctCount: score.correctCount,
      total: EDUCATION_QUESTION_COUNT,
      level: level.key,
      label: level.label,
      headline: level.headline,
      text: level.text,
    },
    stage,
    dimensions,
    topics,
    insights,
    strengths,
    needs,
  }
}
