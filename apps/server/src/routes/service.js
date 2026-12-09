import { Router } from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import { prisma, CLIENT_URL, CMS_SERVICE_TOKEN } from '../config.js'
import { registrationsOf } from '../lib/registrations.js'
import { withIdentity } from '../lib/sso-account.js'

/**
 * Server-to-server reads for the academy portal (panel-api), which shows a
 * student what they bought on this site under «وب‌سایت».
 *
 * The portal authenticates the student through the SSO, so it knows them by
 * their SSO subject — the same value stored here as `User.ssoId`. It calls
 * these routes from its own server with CMS_SERVICE_TOKEN; a browser never
 * does, and no user token is accepted here.
 */
const router = Router()

function secretEquals(a, b) {
  const ha = createHash('sha256').update(String(a)).digest()
  const hb = createHash('sha256').update(String(b)).digest()
  return timingSafeEqual(ha, hb)
}

router.use((req, res, next) => {
  if (!CMS_SERVICE_TOKEN) {
    return res.status(503).json({ message: 'CMS_SERVICE_TOKEN تنظیم نشده است' })
  }
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token || !secretEquals(token, CMS_SERVICE_TOKEN)) {
    return res.status(401).json({ message: 'توکن سرویس نامعتبر است' })
  }
  next()
})

// Only what the portal page shows. The identity fields collected at checkout
// (national code, address, …) stay on this site.
router.get('/users/:ssoId/website', async (req, res) => {
  const ssoId = String(req.params.ssoId || '').trim()
  if (!ssoId || ssoId.length > 200) {
    return res.status(400).json({ message: 'شناسه کاربر نامعتبر است' })
  }

  const user = await withIdentity(await prisma.user.findUnique({ where: { ssoId }, select: { id: true, ssoId: true, role: true, createdAt: true } }))

  // Not an error: plenty of portal students never bought anything here.
  if (!user) return res.json({ linked: false, siteUrl: CLIENT_URL })

  // Nothing from this site is shown until the account's mobile is proven.
  if (!user.phoneVerified) return res.json({ linked: false, phoneVerified: false, siteUrl: CLIENT_URL })

  const [registrations, orders] = await Promise.all([
    registrationsOf(user.id),
    prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        subtotal: true,
        discount: true,
        couponCode: true,
        total: true,
        refNumber: true,
        createdAt: true,
        paidAt: true,
        items: { select: { title: true, price: true, qty: true, eventId: true, erpEventId: true, courseId: true } },
      },
    }),
  ])

  res.json({
    linked: true,
    phoneVerified: true,
    // Image paths and page slugs above are relative to the public site.
    siteUrl: CLIENT_URL,
    profile: { name: user.name, phone: user.phone, createdAt: user.createdAt },
    registrations,
    orders,
  })
})

export default router
