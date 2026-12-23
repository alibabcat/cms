import { prisma } from '../config.js'
import { DEFAULT_QUESTIONNAIRE_MODEL } from './questionnaire.js'

// How a lead's heat is worked out, tuned in /admin/lead-scoring and kept as one JSON
// value in the `Setting` table under LEAD_SETTINGS_KEY.
//
//  - questionnaire: how the 20-question assessment turns its two scores into a
//    temperature (lib/questionnaire.js scoreAnswers). Changing it changes only new
//    submissions until «محاسبهٔ دوباره» (services/lead-recompute.js) is run.
//  - lead: the points each thing a person did is worth (lib/lead-score.js), how fast
//    they fade and where hot and warm begin. Worked out live, so a change shows at once.

export const LEAD_SETTINGS_KEY = 'leadScoring'

/**
 * Everything a person can do that counts towards their lead score, in the panel's order.
 * `points` is what one occurrence is worth on the day it happened, `max` how many
 * occurrences count at most. `scaled`: points × the questionnaire's combined score / 100.
 */
export const LEAD_SIGNALS = [
  { key: 'orderUnpaid', label: 'سفارش ثبت‌شده ولی پرداخت‌نشده', points: 30, max: 1 },
  { key: 'checkoutView', label: 'رسیدن به صفحهٔ پرداخت', points: 20, max: 2 },
  { key: 'consultRequest', label: 'درخواست مشاوره', points: 25, max: 2 },
  { key: 'contactMessage', label: 'پیام از فرم تماس', points: 15, max: 2 },
  { key: 'questionnaire', label: 'پرسشنامه (به نسبت امتیاز کل آن)', points: 30, max: 1, scaled: true },
  { key: 'contactClick', label: 'کلیک روی تلفن، واتس‌اپ یا تلگرام', points: 8, max: 3 },
  { key: 'instructorChoose', label: 'انتخاب مدرس', points: 10, max: 1 },
  { key: 'courseView', label: 'دیدن صفحهٔ دوره یا پروفایل مدرس', points: 3, max: 5 },
  { key: 'compareFavorite', label: 'افزودن مدرس به مقایسه یا علاقه‌مندی‌ها', points: 4, max: 2 },
  { key: 'videoComplete', label: 'دیدن کامل یک ویدئو', points: 4, max: 3 },
  { key: 'activeDay', label: 'هر روزی که به سایت آمده', points: 3, max: 7 },
]
export const LEAD_SIGNAL_KEYS = LEAD_SIGNALS.map((s) => s.key)

export const LEAD_DEFAULTS = Object.freeze({
  // educationWeight: percent of the combined score from the knowledge test; the rest is buying readiness.
  questionnaire: DEFAULT_QUESTIONNAIRE_MODEL,
  lead: Object.freeze({
    signals: Object.freeze(Object.fromEntries(LEAD_SIGNALS.map((s) => [s.key, Object.freeze({ points: s.points, max: s.max })]))),
    // A signal is worth half as much after this many days, a quarter after twice as many.
    halfLifeDays: 7,
    // Only what happened in this many days counts.
    windowDays: 60,
    hot: 60,
    warm: 30,
    // Someone who paid for an order in this many days is a customer, not a lead (0: list them anyway).
    excludeBuyersDays: 60,
    // Write each person's score onto their CRM lead every half hour (services/lead-score-crm.js).
    // Off until an admin turns it on in /admin/lead-scoring: it writes to the live CRM.
    pushToCrm: false,
  }),
})

const int = (v, fallback, min, max) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

/** Cleaned settings from a stored or submitted value (an object or its JSON), or `{ error }`. */
export function cleanLeadSettings(input) {
  let raw = input
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw || '{}')
    } catch {
      return { error: 'تنظیمات امتیاز لید نامعتبر است' }
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {}
  const q = raw.questionnaire && typeof raw.questionnaire === 'object' ? raw.questionnaire : {}
  const l = raw.lead && typeof raw.lead === 'object' ? raw.lead : {}
  const s = l.signals && typeof l.signals === 'object' ? l.signals : {}
  const dq = LEAD_DEFAULTS.questionnaire
  const dl = LEAD_DEFAULTS.lead

  const questionnaire = {
    educationWeight: int(q.educationWeight, dq.educationWeight, 0, 100),
    hot: int(q.hot, dq.hot, 1, 100),
    warm: int(q.warm, dq.warm, 1, 100),
    lukewarm: int(q.lukewarm, dq.lukewarm, 0, 100),
  }
  if (!(questionnaire.hot > questionnaire.warm && questionnaire.warm > questionnaire.lukewarm)) {
    return { error: 'مرزهای دمای پرسشنامه باید به ترتیب «داغ > گرم > نیمه‌گرم» باشند' }
  }

  const lead = {
    signals: Object.fromEntries(
      LEAD_SIGNALS.map(({ key }) => {
        const v = s[key] && typeof s[key] === 'object' ? s[key] : {}
        return [key, { points: int(v.points, dl.signals[key].points, 0, 100), max: int(v.max, dl.signals[key].max, 0, 50) }]
      }),
    ),
    halfLifeDays: int(l.halfLifeDays, dl.halfLifeDays, 0, 365),
    windowDays: int(l.windowDays, dl.windowDays, 1, 365),
    hot: int(l.hot, dl.hot, 1, 100),
    warm: int(l.warm, dl.warm, 0, 100),
    excludeBuyersDays: int(l.excludeBuyersDays, dl.excludeBuyersDays, 0, 3650),
    pushToCrm: typeof l.pushToCrm === 'boolean' ? l.pushToCrm : dl.pushToCrm,
  }
  if (!(lead.hot > lead.warm)) return { error: 'مرز «داغ» لید باید از مرز «گرم» بیشتر باشد' }
  return { value: { questionnaire, lead } }
}

const defaults = () => cleanLeadSettings({}).value

export async function readLeadSettings() {
  const row = await prisma.setting.findUnique({ where: { key: LEAD_SETTINGS_KEY } }).catch(() => null)
  if (!row) return defaults()
  return cleanLeadSettings(row.value).value || defaults()
}

/** Stores cleaned settings; returns `{ value }` or `{ error }`. */
export async function saveLeadSettings(input) {
  const cleaned = cleanLeadSettings(input)
  if (cleaned.error) return cleaned
  const value = JSON.stringify(cleaned.value)
  await prisma.setting.upsert({ where: { key: LEAD_SETTINGS_KEY }, create: { key: LEAD_SETTINGS_KEY, value }, update: { value } })
  return cleaned
}
