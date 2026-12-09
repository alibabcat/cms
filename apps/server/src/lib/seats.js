/**
 * Seat accounting for gatherings and capped courses. `item` names what is
 * counted: `{ eventId }`, `{ erpEventId }` or `{ courseId }` (the capacities live in
 * data/event-capacity.json and data/course-capacity.json).
 *
 * A seat is taken by a PAID order, and also *held* by a PENDING one for a short
 * while: the buyer is on the gateway page with money about to move, and letting
 * someone else take that seat meanwhile would oversell. A pending order older
 * than the hold is treated as abandoned. (If its owner does finish paying after
 * that, the callback still marks it PAID — the money has moved — so the event
 * can end up one or two over; the admin sees it on the orders page.)
 */
export const HOLD_MINUTES = 20

// Namespaces for pg_advisory_xact_lock(int, int); the second key is the id.
const LOCK_NAMESPACE = { eventId: 0x6576 /* "ev" */, courseId: 0x636f /* "co" */, erpEventId: 0x6567 /* "eg" */ }

function takenWhere(item, now) {
  const cutoff = new Date(now.getTime() - HOLD_MINUTES * 60 * 1000)
  return {
    ...item,
    order: {
      OR: [{ status: 'PAID' }, { status: 'PENDING', createdAt: { gt: cutoff } }],
    },
  }
}

/** `db` is the prisma client or an interactive-transaction client. */
export async function seatCounts(db, item, now = new Date()) {
  const [taken, paid] = await Promise.all([
    db.orderItem.aggregate({ _sum: { qty: true }, where: takenWhere(item, now) }),
    db.orderItem.aggregate({ _sum: { qty: true }, where: { ...item, order: { status: 'PAID' } } }),
  ])
  return { taken: taken._sum.qty || 0, paid: paid._sum.qty || 0 }
}

/**
 * Serialises every seat check-and-insert for one event/course until the surrounding
 * transaction ends, so two buyers can never both take the last seat.
 * `$executeRaw` rather than `$queryRaw`: the function returns `void`, which
 * Prisma cannot deserialise as a result column.
 */
export function lockSeats(tx, item) {
  const [key, id] = Object.entries(item)[0]
  // An ERP gathering's id is a uuid: hashed to the int the lock takes (a collision only serialises two events).
  if (typeof id === 'string') return tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE[key]}::int, hashtext(${id}))`
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE[key]}::int, ${id}::int)`
}
