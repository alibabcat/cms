import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { prisma, CLIENT_URL } from '../config.js'
import { authRequired, allowRoles } from '../middleware/auth.js'
import { audit, changedFields } from '../lib/audit.js'
import { cleanLinkInput, cleanSlug, destination, isBot, deviceOf, referrerHost, randomSlug, fillDays, externalHost } from '../lib/short-links.js'

// Short links, kiawosch.co/l/<slug> (apps/website/src/app/l/[slug]/route.js), to a page of
// this site or another website: made and
// read in /admin/links by an admin or an analyst. A link is switched off, never deleted:
// its clicks are kept (no analytics data is deleted).

const router = Router()
const staff = [authRequired, allowRoles('ANALYST')]

// ---------- The redirect ----------
// Called by the website's /l/<slug> route with the visitor's user agent and referrer.
router.get('/go/:slug', async (req, res) => {
  const slug = cleanSlug(req.params.slug)
  const link = slug ? await prisma.shortLink.findUnique({ where: { slug } }) : null
  if (!link || !link.active) return res.status(404).json({ message: 'لینک یافت نشد' })
  const ua = String(req.headers['user-agent'] || '')
  if (!isBot(ua)) {
    try {
      await prisma.$transaction([
        prisma.shortLinkClick.create({ data: { linkId: link.id, device: deviceOf(ua), referrer: referrerHost(req.headers.referer, CLIENT_URL) } }),
        prisma.shortLink.update({ where: { id: link.id }, data: { clicks: { increment: 1 }, lastClickAt: new Date() } }),
      ])
    } catch (e) {
      // A lost count is not worth a visitor's broken link.
      console.error('[links] could not count click:', e.message)
    }
  }
  res.json({ url: destination(link) })
})

// ---------- Admin ----------
const withUrl = (link, recent = 0) => ({ ...link, destination: destination(link), external: externalHost(link.targetUrl), recentClicks: recent })

router.get('/admin', ...staff, async (req, res) => {
  const since = new Date(Date.now() - 7 * 86400000)
  const [links, recent] = await Promise.all([
    prisma.shortLink.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 }),
    prisma.shortLinkClick.groupBy({ by: ['linkId'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
  ])
  const last7 = new Map(recent.map((r) => [r.linkId, r._count._all]))
  res.json(links.map((l) => withUrl(l, last7.get(l.id) || 0)))
})

router.post('/admin', ...staff, async (req, res) => {
  const { data, error } = cleanLinkInput(req.body, { creating: true })
  if (error) return res.status(400).json({ message: error })
  const typed = Boolean(data.slug)
  // A random slug is retried on the rare clash; a typed one that exists is refused.
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = typed ? data.slug : randomSlug(attempt < 3 ? 6 : 8)
    try {
      const link = await prisma.shortLink.create({ data: { ...data, slug, createdById: req.user?.id || null } })
      await audit(req, 'link.create', 'shortLink', String(link.id), `/l/${slug} → ${link.targetUrl}`)
      return res.status(201).json(withUrl(link))
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e
      if (typed) return res.status(409).json({ message: `کد «${slug}» قبلاً استفاده شده است` })
    }
  }
  res.status(500).json({ message: 'ساخت کد لینک ممکن نشد؛ دوباره تلاش کنید' })
})

router.put('/admin/:id', ...staff, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(404).json({ message: 'لینک یافت نشد' })
  const { data, error } = cleanLinkInput(req.body)
  if (error) return res.status(400).json({ message: error })
  const existing = await prisma.shortLink.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'لینک یافت نشد' })
  const link = await prisma.shortLink.update({ where: { id }, data })
  await audit(req, 'link.update', 'shortLink', String(id), `/l/${link.slug}: ${changedFields(data)}`)
  res.json(withUrl(link))
})

const TEHRAN_DAY = Prisma.sql`to_char((("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tehran'), 'YYYY-MM-DD')`

// One link's clicks: per Tehran day over `days`, and per device and referring site.
router.get('/admin/:id/stats', ...staff, async (req, res) => {
  const id = Number(req.params.id)
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30))
  const since = new Date(Date.now() - days * 86400000)
  if (!Number.isInteger(id)) return res.status(404).json({ message: 'لینک یافت نشد' })
  const [daily, devices, referrers] = await Promise.all([
    prisma.$queryRaw`SELECT ${TEHRAN_DAY} AS day, COUNT(*)::int AS clicks FROM "ShortLinkClick" WHERE "linkId" = ${id} AND "createdAt" >= ${since} GROUP BY day ORDER BY day`,
    prisma.$queryRaw`SELECT "device", COUNT(*)::int AS clicks FROM "ShortLinkClick" WHERE "linkId" = ${id} AND "createdAt" >= ${since} GROUP BY "device" ORDER BY clicks DESC`,
    prisma.$queryRaw`SELECT "referrer", COUNT(*)::int AS clicks FROM "ShortLinkClick" WHERE "linkId" = ${id} AND "createdAt" >= ${since} GROUP BY "referrer" ORDER BY clicks DESC LIMIT 20`,
  ])
  res.json({ days, daily: fillDays(daily, days), devices, referrers })
})

export default router
