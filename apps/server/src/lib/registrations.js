import { prisma } from '../config.js'
import { getCourseById, getEventById, eventIdOf } from './catalogue.js'
import { erpCourse, erpAsset } from '../services/erp.js'

/**
 * Everything a user has paid for: gathering seats, plus courses bought before
 * the site stopped selling them. `OrderItem` keeps the catalogue id plus the
 * title and price as they were at purchase time; everything else a card shows
 * is looked up in the catalogue. An entry dropped from the file is still
 * listed, from the stored fields alone.
 *
 * Shared by the site's own dashboard and the academy portal's read of it, so
 * the two never disagree about what someone owns.
 */
export async function registrationsOf(userId) {
  const paidOrders = await prisma.order.findMany({
    where: { userId, status: 'PAID' },
    include: { items: true },
    orderBy: { paidAt: 'desc' },
  })

  const seen = new Map()
  for (const o of paidOrders) {
    for (const item of o.items) {
      const bought = { title: item.title, price: item.price, orderId: o.id, purchasedAt: o.paidAt }
      const eventId = eventIdOf(item)
      if (eventId) {
        const key = `event:${eventId}`
        if (seen.has(key)) continue
        const e = await getEventById(eventId)
        seen.set(key, {
          kind: 'event',
          id: eventId,
          slug: e?.slug || null,
          image: e?.image || '',
          excerpt: e?.excerpt || '',
          startsAt: e?.startsAt || null,
          timeLabel: e?.timeLabel || '',
          noTime: e?.noTime === true,
          city: e?.city || '',
          ...bought,
        })
      } else if (item.erpProductId) {
        // A course registered on this site: its details are the ERP's.
        const key = `erp:${item.erpProductId}`
        if (seen.has(key)) continue
        const c = await erpCourse(item.erpProductId).catch(() => null)
        seen.set(key, {
          kind: 'course',
          id: item.erpProductId,
          slug: c?.website?.slug || (c?.code ? String(c.code).toLowerCase() : null),
          image: erpAsset(c?.imageUrl),
          excerpt: c?.website?.excerpt || c?.description || '',
          // The ERP's name, not the stored «ثبت‌نام … — plan» title.
          ...bought,
          title: c?.name || item.title,
        })
      } else if (item.courseId) {
        const key = `course:${item.courseId}`
        if (seen.has(key)) continue
        const c = getCourseById(item.courseId)
        seen.set(key, {
          kind: 'course',
          id: item.courseId,
          slug: c?.slug || null,
          image: c?.image || '',
          excerpt: c?.excerpt || '',
          ...bought,
        })
      }
    }
  }

  return Array.from(seen.values())
}
