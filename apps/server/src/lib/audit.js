import { prisma } from '../config.js'

/**
 * Records an admin-panel change (AD-16): who, what, and on which row. Never throws, so
 * a failed write to the log never fails the change itself; it is reported instead.
 */
export async function audit(req, action, entity, entityId = '', summary = '') {
  const user = req.user || {}
  try {
    await prisma.auditLog.create({
      data: {
        actorId: Number.isInteger(user.id) && user.id > 0 ? user.id : null,
        actorName: String(user.name || user.email || 'نامشخص').slice(0, 120),
        action,
        entity,
        entityId: String(entityId ?? ''),
        summary: String(summary || '').slice(0, 500),
      },
    })
  } catch (e) {
    console.error(`[audit] could not record ${action} on ${entity} ${entityId}:`, e.message)
  }
}

/** The names of the fields a partial update set, for the log line. */
export const changedFields = (data) => Object.keys(data || {}).join('، ')
