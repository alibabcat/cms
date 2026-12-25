import { prisma } from '../config.js'
import { sendTextSms } from '../services/ippanel.js'

/**
 * The SMS a visitor gets once they complete the questionnaire, set in the admin
 * panel (settings, «پیامک پرسشنامه»). Plain Setting rows:
 *   questionnaireSmsEnabled  'true' to send
 *   questionnaireSmsLink     the address put in place of {link}
 *   questionnaireSmsText     the message; {name} and {link} are filled in
 */
export const QUESTIONNAIRE_SMS_KEYS = ['questionnaireSmsEnabled', 'questionnaireSmsLink', 'questionnaireSmsText']

export async function readQuestionnaireSms() {
  const rows = await prisma.setting.findMany({ where: { key: { in: QUESTIONNAIRE_SMS_KEYS } } }).catch(() => [])
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  return {
    enabled: v.questionnaireSmsEnabled === 'true',
    link: String(v.questionnaireSmsLink || '').trim(),
    text: String(v.questionnaireSmsText || '').trim(),
  }
}

/** One automatic SMS per phone in this many days, whatever number of times it fills the form. */
export const QUESTIONNAIRE_SMS_PHONE_DAYS = 30
/** Automatic SMS sent in one day, at most; past it they wait for the next day's retry. */
export const QUESTIONNAIRE_SMS_DAILY_CAP = 300

const NAME_MAX = 30
const LINK_LIKE = /(https?:|www\.|[a-z0-9-]+\.(?:[a-z]{2,})(?:\/|\b))/i

/**
 * The visitor's name as it may appear in the SMS. The name is typed by anyone on the
 * public form, so it must not carry a link, a number to call or a {placeholder}
 * under the brand's sender line: anything link-like falls back to «دوست», digits
 * and symbols are dropped, and it is cut to a short name's length.
 */
export function safeSmsName(name) {
  const raw = String(name || '')
  if (LINK_LIKE.test(raw)) return 'دوست'
  const clean = raw
    .replace(/[0-9۰-۹٠-٩]/g, '')
    .replace(/[^\p{L}\p{M}\s‌-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX)
    .trim()
  return clean || 'دوست'
}

export function fillQuestionnaireSms(text, { name, link }) {
  return String(text)
    .replaceAll('{name}', safeSmsName(name))
    .replaceAll('{link}', link || '')
    .trim()
}

function sentTodayCount() {
  const dayStart = new Date()
  dayStart.setHours(0, 0, 0, 0)
  return prisma.questionnaireSubmission.count({ where: { smsSentAt: { gte: dayStart } } })
}

async function autoSendBlocked(submission) {
  const digits = String(submission.phone).replace(/\D/g, '')
  const tail = digits.slice(-10)
  if (tail.length < 10) return true
  const since = new Date(Date.now() - QUESTIONNAIRE_SMS_PHONE_DAYS * 86400000)
  const recent = await prisma.questionnaireSubmission.findFirst({
    where: { id: { not: submission.id }, phone: { endsWith: tail }, smsSentAt: { gte: since } },
    select: { id: true },
  })
  if (recent) return true
  return (await sentTodayCount()) >= QUESTIONNAIRE_SMS_DAILY_CAP
}

/**
 * Sends the completion SMS for a just-completed submission and records the outcome
 * on the row (smsSentAt, or smsError). Called once, by the request that completed
 * it, so a retried submit never sends twice; a row already marked sent is skipped.
 * `manual`: sent by an admin from the questionnaire table, whether or not it is enabled.
 * `again`: the admin's resend to someone who already had it.
 * Never throws.
 */
export async function sendQuestionnaireSms(submission, { manual = false, again = false } = {}) {
  try {
    if (!submission?.phone || (submission.smsSentAt && !again)) return { sent: false, skipped: true }
    const cfg = await readQuestionnaireSms()
    // An admin's send from the table goes out even while automatic sending is off.
    if ((!cfg.enabled && !manual) || !cfg.text) return { sent: false, skipped: true }
    // The phone on the public form is not verified, so the automatic send is held to
    // one per phone in a while and to a daily ceiling; an admin's send is not.
    if (!manual && (await autoSendBlocked(submission))) return { sent: false, skipped: true }
    const r = await sendTextSms(submission.phone, fillQuestionnaireSms(cfg.text, { name: submission.name, link: cfg.link }))
    await prisma.questionnaireSubmission.update({
      where: { id: submission.id },
      data: r.sent
        ? { smsSentAt: new Date(), smsError: null, smsCount: { increment: 1 } }
        : { smsError: String(r.error || 'ارسال نشد').slice(0, 300) },
    })
    return r
  } catch (e) {
    console.error('[questionnaire-sms]', e.message)
    return { sent: false, error: e.message }
  }
}

/** Of the daily cap, how much the retry may use on older rows; the rest is for new visitors. */
export const QUESTIONNAIRE_SMS_BACKLOG_CAP = 200
/** The retry leaves a just-completed row to the request that completed it for this long. */
const RETRY_AFTER_MS = 5 * 60_000
/** A failed row is tried again after this long (its updatedAt moves on each failure). */
const RETRY_GAP_MS = 30 * 60_000
/** Rows completed longer ago than this are older rows: tried in the day only, a failed one once a day. */
const FRESH_MS = 24 * 3600_000
const RETRY_BATCH = 50
const DAY_HOURS = { from: 9, to: 21 }

const tehranHour = (date) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', hour: 'numeric', hourCycle: 'h23' }).format(date))
const phoneTail = (phone) => String(phone).replace(/\D/g, '').slice(-10)

let retrying = false

/**
 * Run every few minutes (index.js): completed submissions whose SMS never went out
 * (sending was off, gateway down, a failed send, the daily cap reached) are sent it
 * now, however old they are, newest first. Each goes through the automatic send, so
 * the per-phone limit and the daily cap still hold and an admin's later send is never
 * doubled. A repeat by a phone that already had its SMS is left alone. Never throws.
 */
export async function retryUnsentQuestionnaireSms({ now: at = new Date() } = {}) {
  if (retrying) return { sent: 0, skipped: true }
  retrying = true
  try {
    const cfg = await readQuestionnaireSms()
    if (!cfg.enabled || !cfg.text) return { sent: 0 }
    const now = at.getTime()
    const [unsent, had, today] = await Promise.all([
      prisma.questionnaireSubmission.findMany({
        where: {
          status: 'COMPLETED',
          smsSentAt: null,
          smsCount: 0,
          phone: { not: '' },
          completedAt: { lte: new Date(now - RETRY_AFTER_MS) },
        },
        select: { id: true, name: true, phone: true, smsSentAt: true, smsError: true, completedAt: true, updatedAt: true },
        orderBy: { completedAt: 'desc' },
      }),
      prisma.questionnaireSubmission.findMany({ where: { smsSentAt: { not: null } }, select: { phone: true, smsSentAt: true } }),
      sentTodayCount(),
    ])
    const lastSent = new Map()
    for (const r of had) {
      const tail = phoneTail(r.phone)
      lastSent.set(tail, Math.max(lastSent.get(tail) || 0, r.smsSentAt.getTime()))
    }
    const hour = tehranHour(at)
    const daytime = hour >= DAY_HOURS.from && hour < DAY_HOURS.to
    let backlogLeft = daytime ? QUESTIONNAIRE_SMS_BACKLOG_CAP - today : 0
    const rows = []
    for (const row of unsent) {
      if (rows.length >= RETRY_BATCH) break
      const completed = row.completedAt.getTime()
      // A repeat: this phone had the SMS after this row, or in the days before it.
      if ((lastSent.get(phoneTail(row.phone)) || 0) >= completed - QUESTIONNAIRE_SMS_PHONE_DAYS * 86400000) continue
      const old = completed < now - FRESH_MS
      if (row.smsError && row.updatedAt.getTime() > now - (old ? FRESH_MS : RETRY_GAP_MS)) continue
      if (old && backlogLeft-- <= 0) continue
      rows.push(row)
    }
    let sent = 0
    for (const row of rows) {
      const r = await sendQuestionnaireSms(row)
      if (r.sent) sent++
    }
    if (sent) console.log(`[questionnaire-sms] retry sent ${sent} of ${rows.length}`)
    return { sent }
  } catch (e) {
    console.error('[questionnaire-sms] retry failed:', e.message)
    return { sent: 0, error: e.message }
  } finally {
    retrying = false
  }
}
