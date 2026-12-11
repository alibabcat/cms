import { prisma } from '../config.js'
import { sendLeadToCrm } from './crm.js'
import { visitorJourney } from './visitor-journey.js'

// The CRM contract allows five delivery attempts.
export const MAX_CRM_ATTEMPTS = 5
// The request that saved a message sends it itself; the sweeper leaves it alone
// this long so the two never send the same message at once.
const SETTLE_MS = 2 * 60_000

function errorText(error) {
  if (!error) return ''
  if (typeof error === 'string') return error.slice(0, 500)
  try {
    return JSON.stringify(error).slice(0, 500)
  } catch {
    return String(error).slice(0, 500)
  }
}

function attributionOf(message) {
  const value = message.attribution
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

/** Sends one contact message to the CRM and writes the outcome on its row. Never throws. */
export async function syncContactMessage(message) {
  try {
    const { utm, landingPage, referrer, visitorId } = attributionOf(message)
    const ids = [message.visitorId, visitorId].filter(Boolean)
    const journey = ids.length ? await visitorJourney({ visitorIds: ids }) : null
    const crm = await sendLeadToCrm({
      name: message.name,
      phone: message.phone,
      email: message.email || undefined,
      subject: message.subject || '',
      message: message.message,
      form: message.form || undefined,
      utm,
      landingPage,
      referrer,
      journey,
      submittedAt: message.createdAt instanceof Date ? message.createdAt : new Date(message.createdAt),
    })
    // 4xx is bad data or a wrong key: sending it again changes nothing. Network errors
    // and 5xx stay eligible for the sweeper.
    const permanent = !crm?.ok && (crm?.message === 'Invalid lead payload' || (Number.isInteger(crm?.status) && crm.status >= 400 && crm.status < 500))
    const status = crm?.ok ? (crm.skipped ? 'SKIPPED' : 'SYNCED') : permanent ? 'INVALID' : 'FAILED'
    await prisma.message.update({
      where: { id: message.id },
      data: {
        crmStatus: status,
        crmAttempts: { increment: 1 },
        crmSyncedAt: status === 'SYNCED' ? new Date() : null,
        crmError: status === 'FAILED' || status === 'INVALID' ? errorText(crm?.error || crm?.message || 'CRM sync failed') : status === 'SKIPPED' ? 'CRM not configured' : null,
      },
    })
    return { ok: status === 'SYNCED' || status === 'SKIPPED', status, crm }
  } catch (err) {
    await prisma.message
      .update({ where: { id: message.id }, data: { crmStatus: 'FAILED', crmAttempts: { increment: 1 }, crmSyncedAt: null, crmError: errorText(err.message || err) } })
      .catch(() => {})
    return { ok: false, status: 'FAILED', error: err }
  }
}

/** Resends contact messages whose CRM delivery failed (network error, CRM down, 5xx). */
export async function retryUnsyncedMessages(now = new Date()) {
  const due = await prisma.message.findMany({
    where: {
      crmStatus: { in: ['PENDING', 'FAILED'] },
      crmAttempts: { lt: MAX_CRM_ATTEMPTS },
      createdAt: { lt: new Date(now.getTime() - SETTLE_MS) },
    },
    orderBy: { createdAt: 'asc' },
    take: 20,
  })
  let sent = 0
  let failed = 0
  for (const message of due) {
    const result = await syncContactMessage(message)
    if (result.ok) sent += 1
    else failed += 1
  }
  return { checked: due.length, sent, failed }
}
