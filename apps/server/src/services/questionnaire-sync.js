import { prisma } from '../config.js'
import { sendQuestionnaireLeadToCrm } from './questionnaire-crm.js'
import { scoreAnswers, scoringModelName } from '../lib/questionnaire.js'
import { readLeadSettings } from '../lib/lead-settings.js'
import { leadTemperatureFor } from './leads.js'

const STALE_AFTER_MS = 15 * 60_000

function errorText(error) {
  if (!error) return ''
  if (typeof error === 'string') return error.slice(0, 500)
  try {
    return JSON.stringify(error).slice(0, 500)
  } catch {
    return String(error).slice(0, 500)
  }
}

/**
 * Send one submission to the CRM and record the outcome on the local row. `model` is the
 * questionnaire's scoring (lib/lead-settings.js), read when not given. The lead's
 * temperature is the site's (services/leads.js), worked out fresh unless `freshLead` is
 * false: the 5-minute sweep makes do with the minute-old list.
 */
export async function syncQuestionnaireLead(submission, model, { freshLead = true } = {}) {
  try {
    // Progress rows deliberately do not score themselves on every keystroke;
    // scoring happens when a lead is sent. Recompute here so a stale partial
    // draft is qualified from all answers received so far, not from empty fields.
    const scoring = model || (await readLeadSettings()).questionnaire
    const computed = scoreAnswers(submission.answers && typeof submission.answers === 'object' ? submission.answers : {}, scoring)
    const scoredSubmission = {
      ...submission,
      scoringModel: scoringModelName(scoring),
      correctCount: computed.correctCount,
      educationScore: computed.educationScore,
      salesScore: computed.salesScore,
      combinedScore: computed.combinedScore,
      temperature: computed.temperature,
    }
    // Without it the lead goes anyway, its temperature left to the half-hourly push.
    const leadTemperature = await leadTemperatureFor(submission.phone, { fresh: freshLead }).catch(() => null)
    const crm = await sendQuestionnaireLeadToCrm(scoredSubmission, leadTemperature)
    // The CRM contract says 4xx answers are permanent input/auth problems and
    // must not be retried; only network failures and 5xx answers stay eligible.
    const permanent = !crm?.ok && Number.isInteger(crm?.status) && crm.status >= 400 && crm.status < 500
    const status = crm?.ok ? (crm.skipped ? 'SKIPPED' : 'SYNCED') : permanent ? 'INVALID' : 'FAILED'
    const updated = await prisma.questionnaireSubmission.update({
      where: { id: submission.id },
      data: {
        correctCount: computed.correctCount,
        educationScore: computed.educationScore,
        salesScore: computed.salesScore,
        combinedScore: computed.combinedScore,
        temperature: computed.temperature,
        crmStatus: status,
        crmAttempts: { increment: 1 },
        crmSyncedAt: status === 'SYNCED' || status === 'SKIPPED' ? new Date() : null,
        crmError: status === 'FAILED' || status === 'INVALID' ? errorText(crm?.error || crm?.message || 'CRM sync failed') : status === 'SKIPPED' ? 'CRM not configured' : null,
      },
    })
    return { ok: status === 'SYNCED' || status === 'SKIPPED', status, crm, submission: updated }
  } catch (err) {
    await prisma.questionnaireSubmission.update({
      where: { id: submission.id },
      data: { crmStatus: 'FAILED', crmAttempts: { increment: 1 }, crmSyncedAt: null, crmError: errorText(err.message || err) },
    }).catch(() => {})
    return { ok: false, status: 'FAILED', error: err }
  }
}

/**
 * Leads do not wait for a perfect questionnaire forever: a completed or
 * explicitly abandoned one goes immediately, while an in-progress draft that
 * has not moved for 15 minutes is treated as abandonment and sent incomplete,
 * when it has a phone (only drafts from the older contact-first page do).
 * Failed sends stay eligible here so a CRM outage does not lose the lead, up
 * to the CRM contract's five delivery attempts.
 */
// One sweep at a time in this process: the 5-minute timer and a recompute's drain
// (services/lead-recompute.js) would otherwise pick the same rows and send them twice.
let sweeping = null

export function syncStaleQuestionnaireLeads(now = new Date()) {
  if (sweeping) return sweeping.then(() => ({ checked: 0, sent: 0, failed: 0, busy: true }))
  sweeping = sweepQuestionnaireLeads(now).finally(() => {
    sweeping = null
  })
  return sweeping
}

async function sweepQuestionnaireLeads(now) {
  const scoring = (await readLeadSettings()).questionnaire
  const staleBefore = new Date(now.getTime() - STALE_AFTER_MS)
  const due = await prisma.questionnaireSubmission.findMany({
    where: {
      crmStatus: { in: ['PENDING', 'FAILED'] },
      crmAttempts: { lt: 5 },
      // Contact details come after the last question; a draft without a phone
      // is not a lead and stays local.
      phone: { not: '' },
      OR: [
        { status: 'COMPLETED' },
        { status: 'ABANDONED' },
        { status: 'IN_PROGRESS', updatedAt: { lt: staleBefore } },
      ],
    },
    orderBy: { updatedAt: 'asc' },
    take: 20,
  })

  let sent = 0
  let failed = 0
  for (const submission of due) {
    const result = await syncQuestionnaireLead(submission, scoring, { freshLead: false })
    if (result.ok) sent += 1
    else failed += 1
  }
  return { checked: due.length, sent, failed }
}
