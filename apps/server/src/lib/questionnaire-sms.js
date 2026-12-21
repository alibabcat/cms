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

export function fillQuestionnaireSms(text, { name, link }) {
  return String(text)
    .replaceAll('{name}', String(name || '').trim() || 'دوست')
    .replaceAll('{link}', link || '')
    .trim()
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
