import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { getPublishedEvents } from '../lib/catalogue.js'

const router = Router()

router.get('/', authRequired, allow('dashboard'), async (req, res) => {
  // The catalogue is a static file, not a table — see lib/catalogue.js.
  const events = (await getPublishedEvents()).length

  const [articles, orders, paidOrders, users, unreadMessages, revenueAgg, recentOrders] = await Promise.all([
    prisma.article.count(),
    prisma.order.count(),
    prisma.order.count({ where: { status: 'PAID' } }),
    prisma.user.count({ where: { role: 'USER' } }),
    prisma.message.count({ where: { read: false } }),
    prisma.order.aggregate({ _sum: { total: true }, where: { status: 'PAID' } }),
    prisma.order.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    }),
  ])

  res.json({
    events,
    articles,
    orders,
    paidOrders,
    users,
    unreadMessages,
    revenue: revenueAgg._sum.total || 0,
    recentOrders,
  })
})

/**
 * Revenue breakdown by hour, day or month.
 * Query: ?period=hour|day|month  (default: day)
 *        &from=ISO  &to=ISO       (optional date range)
 * Returns: [{ bucket: 'YYYY-MM-DD HH:00', count, revenue }, ...]
 */
router.get('/revenue', authRequired, allow('dashboard'), async (req, res) => {
  const period = ['hour', 'day', 'month'].includes(req.query.period) ? req.query.period : 'day'
  const from = req.query.from ? new Date(req.query.from) : null
  const to = req.query.to ? new Date(req.query.to) : null

  const where = { status: 'PAID' }
  if (from || to) {
    where.paidAt = {}
    if (from) where.paidAt.gte = from
    if (to) where.paidAt.lte = to
  }

  const orders = await prisma.order.findMany({
    where,
    select: { total: true, paidAt: true },
    orderBy: { paidAt: 'asc' },
  })

  // Group orders into time buckets
  const buckets = new Map()
  for (const o of orders) {
    const d = o.paidAt ? new Date(o.paidAt) : new Date(o.createdAt || Date.now())
    let key
    if (period === 'hour') {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`
    } else if (period === 'day') {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    } else {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    }
    const existing = buckets.get(key) || { bucket: key, count: 0, revenue: 0 }
    existing.count += 1
    existing.revenue += o.total
    buckets.set(key, existing)
  }

  res.json(Array.from(buckets.values()))
})

export default router
