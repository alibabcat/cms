import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { normalizePhone } from '../services/ippanel.js'
import { isPanelRole } from '../lib/roles.js'
import { searchSsoAccounts, lookupSsoAccount, createSsoAccount } from '../services/sso.js'

const router = Router()

const DAY = 24 * 60 * 60 * 1000

/**
 * Orders carry `userId` only when the buyer happened to be signed in at
 * checkout — the checkout page never forces a login (see CheckoutView), so a
 * guest order lands with `userId = null` and nothing but the contact fields.
 * An order with no `userId` is still attributed to an account whose phone (as
 * its newest order recorded it) matches. `linkedBy` records which of the two routes was used, and orders that
 * match no account at all are reported separately as guest buyers.
 */
function attributeOrders(users, orders) {
  const byUserId = new Map(users.map((u) => [u.id, []]))
  const byPhone = new Map()
  for (const u of users) {
    const phone = normalizePhone(u.phone)
    if (phone) byPhone.set(phone, u.id)
  }

  const guests = new Map()
  for (const order of orders) {
    let userId = order.userId && byUserId.has(order.userId) ? order.userId : null
    let linkedBy = userId ? 'account' : null

    if (!userId) {
      const matched = byPhone.get(normalizePhone(order.customerPhone))
      if (matched) {
        userId = matched
        linkedBy = 'phone'
      }
    }

    if (userId) {
      byUserId.get(userId).push({ ...order, linkedBy })
      continue
    }

    // No account behind this one: bucket it under the phone it was placed with.
    const key = normalizePhone(order.customerPhone) || `#${order.id}`
    const guest = guests.get(key) || {
      name: order.customerName,
      phone: order.customerPhone,
      orders: 0,
      paidOrders: 0,
      totalSpent: 0,
      lastOrderAt: null,
    }
    guest.orders += 1
    if (order.status === 'PAID') {
      guest.paidOrders += 1
      guest.totalSpent += order.total
    }
    if (!guest.lastOrderAt || order.createdAt > guest.lastOrderAt) guest.lastOrderAt = order.createdAt
    guests.set(key, guest)
  }

  return { byUserId, guests: Array.from(guests.values()) }
}

function summarize(orders) {
  let paidOrders = 0
  let totalSpent = 0
  let lastPurchaseAt = null
  let linkedByPhone = 0

  for (const o of orders) {
    if (o.linkedBy === 'phone') linkedByPhone += 1
    if (o.status !== 'PAID') continue
    paidOrders += 1
    totalSpent += o.total
    const at = o.paidAt || o.createdAt
    if (!lastPurchaseAt || at > lastPurchaseAt) lastPurchaseAt = at
  }

  return {
    orders: orders.length,
    paidOrders,
    totalSpent,
    lastPurchaseAt,
    // True when at least one purchase was only found by phone, i.e. bought as a
    // guest. Surfaced so the panel can flag it rather than silently merging.
    hasGuestPurchase: linkedByPhone > 0,
    courses: Array.from(
      new Set(orders.filter((o) => o.status === 'PAID').flatMap((o) => o.items.map((i) => i.title)))
    ),
  }
}

// ---------- Admin: registrations and who bought what ----------
router.get('/admin/all', authRequired, allow('users'), async (req, res) => {
  const [accounts, orders, questionnaires] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'USER' },
      select: { id: true, createdAt: true, ssoId: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        customerName: true,
        customerPhone: true,
        customerEmail: true,
        nationalCode: true,
        birthDate: true,
        fatherName: true,
        province: true,
        city: true,
        address: true,
        status: true,
        total: true,
        paidAt: true,
        createdAt: true,
        items: { select: { title: true } },
      },
    }),
    // Only questionnaires filled while signed in belong to an account; a guest's
    // stays on the questionnaires page with the contact data they typed.
    prisma.questionnaireSubmission.findMany({
      where: { userId: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, userId: true, status: true, progress: true, combinedScore: true, temperature: true, createdAt: true },
    }),
  ])
  const latestQuestionnaire = new Map()
  for (const q of questionnaires) if (!latestQuestionnaire.has(q.userId)) latestQuestionnaire.set(q.userId, q)

  // This site keeps no copy of who people are (lib/sso-account.js): each one is
  // shown as their newest order recorded them. Orders are newest first.
  const newest = new Map()
  for (const o of orders) if (o.userId && !newest.has(o.userId)) newest.set(o.userId, o)
  const users = accounts.map((u) => {
    const o = newest.get(u.id)
    return {
      ...u,
      name: o?.customerName || '', phone: o?.customerPhone || null, email: o?.customerEmail || null,
      nationalCode: o?.nationalCode || '', birthDate: o?.birthDate || '', fatherName: o?.fatherName || '',
      province: o?.province || '', city: o?.city || '', address: o?.address || '',
    }
  })

  const { byUserId, guests } = attributeOrders(users, orders)

  const rows = users.map((u) => ({
    ...u,
    ...summarize(byUserId.get(u.id) || []),
    questionnaire: latestQuestionnaire.get(u.id) || null,
  }))

  const now = Date.now()
  const registeredIn = (days) =>
    users.filter((u) => now - new Date(u.createdAt).getTime() <= days * DAY).length

  const buyers = rows.filter((r) => r.paidOrders > 0)
  const guestBuyers = guests.filter((g) => g.paidOrders > 0)
  const revenue = orders.reduce((sum, o) => (o.status === 'PAID' ? sum + o.total : sum), 0)

  res.json({
    summary: {
      registered: users.length,
      registeredLast7Days: registeredIn(7),
      registeredLast30Days: registeredIn(30),
      buyers: buyers.length,
      guestBuyers: guestBuyers.length,
      // Share of registered accounts that have paid for at least one course.
      conversionRate: users.length ? Math.round((buyers.length / users.length) * 100) : 0,
      paidOrders: orders.filter((o) => o.status === 'PAID').length,
      totalOrders: orders.length,
      revenue,
    },
    users: rows,
    guestBuyers: guestBuyers.sort((a, b) => b.totalSpent - a.totalSpent),
  })
})

// ---------- Admin: link local accounts to the SSO ----------
// Students sign in through the KiaWosch SSO now, and the sign-in links an
// account by phone on its own. These are for doing it ahead of time, from the
// users page — the CMS counterpart of "add to SSO" in the LiveKit dashboard.

/** The SSO answer as the users page shows it, plus which local account holds it. */
async function withLocalLinks(accounts) {
  const linked = await prisma.user.findMany({
    where: { ssoId: { in: accounts.map((a) => a.id) } },
    select: { id: true, name: true, ssoId: true },
  })
  const bySub = new Map(linked.map((u) => [u.ssoId, u]))
  return accounts.map((a) => ({
    sub: a.id,
    name: a.name,
    phone: a.phoneNumber,
    nationalId: a.nationalId,
    // A synthetic placeholder address is not a real email, so it is not shown.
    email: a.email?.endsWith('.sso.local') ? null : a.email,
    linkedTo: bySub.get(a.id) ? { id: bySub.get(a.id).id, name: bySub.get(a.id).name || a.name } : null,
  }))
}

router.get('/admin/sso-search', authRequired, allow('users'), async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (q.length < 3) return res.json({ accounts: [] })
  try {
    res.json({ accounts: await withLocalLinks(await searchSsoAccounts(q)) })
  } catch (e) {
    res.status(503).json({ message: e.message })
  }
})

/**
 * Link one local user. With `sub`, to that SSO account (picked from the search);
 * without, automatically: the SSO account with the same phone, else a new one.
 * Answers `{ user, outcome: 'linked' | 'created' | 'already' }`.
 */
async function linkToSso(user, sub) {
  if (user.ssoId && (!sub || sub === user.ssoId)) return { user, outcome: 'already' }
  if (isPanelRole(user.role)) throw Object.assign(new Error('حساب مدیر سایت به SSO متصل نمی‌شود'), { status: 400 })

  let target = sub
  let outcome = 'linked'
  if (target) {
    if (!(await lookupSsoAccount({ sub: target }))) throw Object.assign(new Error('این حساب در SSO یافت نشد'), { status: 404 })
  } else {
    const phone = normalizePhone(user.phone)
    if (!phone) throw Object.assign(new Error('کاربر شماره موبایل ندارد و خودکار متصل نمی‌شود'), { status: 400 })
    const existing = await lookupSsoAccount({ phone })
    if (existing) target = existing.id
    else {
      target = (await createSsoAccount({ name: user.name, phone })).sub
      outcome = 'created'
    }
  }

  // One SSO account belongs to one local account.
  const holder = await prisma.user.findUnique({ where: { ssoId: target }, select: { id: true, name: true } })
  if (holder && holder.id !== user.id) {
    throw Object.assign(new Error(`این حساب SSO قبلاً به کاربر «${holder.name}» (#${holder.id}) متصل است`), { status: 409 })
  }
  const updated = await prisma.user.update({ where: { id: user.id }, data: { ssoId: target } })
  return { user: updated, outcome }
}

router.post('/admin/sso-link-all', authRequired, allow('users'), async (req, res) => {
  const users = await prisma.user.findMany({ where: { role: 'USER', ssoId: null }, orderBy: { id: 'asc' } })
  const results = []
  // One at a time: each may create an SSO account, and the next must see it.
  for (const user of users) {
    try {
      const { outcome } = await linkToSso(user)
      results.push({ id: user.id, name: user.name, outcome })
    } catch (e) {
      results.push({ id: user.id, name: user.name, outcome: 'failed', message: e.message })
    }
  }
  res.json({ results })
})

router.post('/admin/:id/sso-link', authRequired, allow('users'), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: Number(req.params.id) } })
  if (!user) return res.status(404).json({ message: 'کاربر یافت نشد' })
  const sub = typeof req.body?.sub === 'string' && req.body.sub.trim() ? req.body.sub.trim() : undefined
  try {
    const { user: updated, outcome } = await linkToSso(user, sub)
    res.json({ ssoId: updated.ssoId, outcome })
  } catch (e) {
    res.status(e.status || 503).json({ message: e.message })
  }
})

export default router
