// Ties a browser's anonymous analytics id to a person, and loads that person's journey
// (lib/journey.js) for the CRM and the admin.

import { prisma } from '../config.js'
import { summarizeJourney } from '../lib/journey.js'

export const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/
export const cleanVisitorId = (value) => (typeof value === 'string' && VISITOR_RE.test(value.trim()) ? value.trim() : '')

/** Records that this browser was used while signed in to `userId`. Never throws. */
export async function linkVisitor(visitorId, userId) {
  const id = cleanVisitorId(visitorId)
  if (!id || !Number.isInteger(userId) || userId <= 0) return
  try {
    await prisma.visitorIdentity.upsert({
      where: { visitorId_userId: { visitorId: id, userId } },
      create: { visitorId: id, userId },
      update: { lastSeen: new Date() },
    })
  } catch (e) {
    console.error('[analytics] could not link visitor:', e.message)
  }
}

/** Every browser id known for this person: the given ones, and those seen signed in to `userId`. */
export async function visitorIdsFor({ visitorIds = [], userId } = {}) {
  const ids = new Set(visitorIds.map(cleanVisitorId).filter(Boolean))
  if (Number.isInteger(userId) && userId > 0) {
    const linked = await prisma.visitorIdentity.findMany({ where: { userId }, select: { visitorId: true }, orderBy: { lastSeen: 'desc' }, take: 20 })
    for (const l of linked) ids.add(l.visitorId)
  }
  return [...ids].slice(0, 20)
}

/** The person's journey, or null when nothing is known or the lookup fails. Never throws. */
export async function visitorJourney({ visitorIds = [], userId } = {}) {
  try {
    const ids = await visitorIdsFor({ visitorIds, userId })
    if (!ids.length) return null
    const events = await prisma.analyticsEvent.findMany({
      where: { visitorId: { in: ids } },
      orderBy: { createdAt: 'asc' },
      take: 5000,
      select: { name: true, path: true, source: true, medium: true, campaign: true, utmDate: true, content: true, kind: true, label: true, target: true, durationSec: true, createdAt: true },
    })
    return summarizeJourney(events, ids)
  } catch (e) {
    console.error('[analytics] could not load journey:', e.message)
    return null
  }
}
