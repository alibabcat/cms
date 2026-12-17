import { sendLeadToCrm } from './crm.js'
import { visitorJourney } from './visitor-journey.js'
import { QUESTIONS, TEMPERATURE_LABELS, answerSummary, answerText, questionnaireSnapshot, scoringModelName } from '../lib/questionnaire.js'

const keyOf = (id) => String(id)
const pick = (answers, id) => answerText(QUESTIONS.find((q) => q.id === id) || { options: [], type: 'single' }, answers?.[keyOf(id)])

/**
 * The score fields of one submission as the CRM keeps them on the lead, with the full
 * snapshot (the CRM reads the temperature from the snapshot first). Sent with the lead,
 * and alone by services/lead-recompute.js when the scores are worked out again.
 */
export function questionnaireScoreValues(submission) {
  const answers = submission.answers && typeof submission.answers === 'object' ? submission.answers : {}
  const completed = submission.status === 'COMPLETED'
  const temperatureLabel = submission.temperature ? TEMPERATURE_LABELS[submission.temperature] || submission.temperature : ''
  return {
    education_score: submission.educationScore ?? 0,
    correct_count: submission.correctCount ?? 0,
    sales_score: submission.salesScore ?? 0,
    combined_score: submission.combinedScore ?? 0,
    lead_temperature: completed ? submission.temperature || '' : 'INCOMPLETE',
    lead_temperature_label: completed ? temperatureLabel : 'ناتمام',
    scoring_model: submission.scoringModel || scoringModelName(),
    questionnaire_snapshot: questionnaireSnapshot(answers, {
      correctCount: submission.correctCount,
      educationScore: submission.educationScore,
      salesScore: submission.salesScore,
      combinedScore: submission.combinedScore,
      temperature: submission.temperature,
      temperatureLabel,
    }, submission),
  }
}

/**
 * Shape one questionnaire submission as a Kiawosch CRM lead. The readable
 * message carries the qualification summary; structured details are also sent
 * in customValues so sales can filter or report on them inside the CRM.
 */
export async function sendQuestionnaireLeadToCrm(submission) {
  const answers = submission.answers && typeof submission.answers === 'object' ? submission.answers : {}
  const completed = submission.status === 'COMPLETED'
  const answeredCount = submission.answeredCount ?? answerSummary(answers).length
  const temperatureLabel = submission.temperature ? TEMPERATURE_LABELS[submission.temperature] || submission.temperature : ''
  const statusLabel = completed ? 'تکمیل‌شده' : 'ترک ناقص'
  const scoreLine = completed
    ? `امتیاز ترکیبی: ${submission.combinedScore ?? 0} از ۱۰۰${temperatureLabel ? ` — لید ${temperatureLabel}` : ''}`
    : `امتیاز اولیه از پاسخ‌های ثبت‌شده: ${submission.combinedScore ?? 0} از ۱۰۰ (پرسشنامه ناتمام است)`

  const lines = [
    `وضعیت پرسشنامه: ${statusLabel} (${answeredCount} از ۲۰)`,
    scoreLine,
    `امتیاز آموزشی: ${submission.educationScore ?? 0} از ۱۰۰ (${submission.correctCount ?? 0} پاسخ صحیح از ۶)`,
    `امتیاز فروش: ${submission.salesScore ?? 0} از ۱۰۰`,
  ]

  const goal = pick(answers, 5)
  const concern = pick(answers, 6)
  const startTime = pick(answers, 17)
  const nextInterest = pick(answers, 20)
  if (goal) lines.push(`هدف: ${goal}`)
  if (concern) lines.push(`دغدغه: ${concern}`)
  if (startTime) lines.push(`زمان شروع: ${startTime}`)
  if (nextInterest) lines.push(`علاقه بعدی: ${nextInterest}`)

  const answerRows = answerSummary(answers)
  const questionValues = Object.fromEntries(answerRows.map((row) => [`q${row.id}`, row.answer]))
  const scores = questionnaireScoreValues(submission)

  const rawCustomValues = {
    form: 'questionnaire',
    questionnaire_id: submission.id,
    completion_status: completed ? 'complete' : 'incomplete',
    answered_count: answeredCount,
    question_count: 20,
    education_score: scores.education_score,
    correct_count: scores.correct_count,
    sales_score: scores.sales_score,
    combined_score: scores.combined_score,
    lead_temperature: scores.lead_temperature,
    lead_temperature_label: scores.lead_temperature_label,
    scoring_model: scores.scoring_model,
    job_status: pick(answers, 1),
    age_group: pick(answers, 2),
    market_familiarity: pick(answers, 3),
    experienced_markets: pick(answers, 4),
    goal,
    concern,
    education_history: pick(answers, 7),
    obstacle: pick(answers, 8),
    daily_time: pick(answers, 15),
    learning_style: pick(answers, 16),
    start_time: startTime,
    training_budget_view: pick(answers, 18),
    teacher_familiarity: pick(answers, 19),
    post_result_interest: nextInterest,
    ...questionValues,
    questionnaire_snapshot: scores.questionnaire_snapshot,
  }
  // CRM duplicates merge customValues key-by-key. An empty answer must not erase
  // a useful value already on the lead from an earlier, more complete submission.
  const customValues = Object.fromEntries(
    Object.entries(rawCustomValues).filter(([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0)),
  )

  // The campaign that brought the visitor, sent the way contact-form leads send it.
  const attribution = submission.attribution && typeof submission.attribution === 'object' && !Array.isArray(submission.attribution) ? submission.attribution : {}

  const ids = [submission.visitorId, attribution.visitorId].filter(Boolean)
  const journey = ids.length || submission.userId ? await visitorJourney({ visitorIds: ids, userId: submission.userId || undefined }) : null

  return sendLeadToCrm({
    journey,
    utm: attribution.utm,
    landingPage: attribution.landingPage,
    referrer: attribution.referrer,
    name: submission.name,
    phone: submission.phone,
    email: submission.email,
    subject: completed ? 'نتیجه کامل پرسشنامه ارزیابی معامله‌گری' : 'پرسشنامه ناتمام ارزیابی معامله‌گری',
    message: lines.join('\n'),
    source: 'website',
    customValues,
  })
}
