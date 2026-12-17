import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { prisma, CLIENT_URL } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { audit, changedFields } from '../lib/audit.js'
import { cleanLinkInput, cleanSlug, destination, isBot, deviceOf, referrerHost, randomSlug, fillDays, externalHost, titleKey, linkReportRows, rangeDays } from '../lib/short-links.js'
import { reportRange } from '../lib/analytics.js'

// Short links, kiawosch.co/l/<slug> (apps/website/src/app/l/[slug]/route.js), to a page of
// this site or another website: made and
// read in /admin/links by an admin or an analyst. A link is switched off, never deleted:
// its clicks are kept (no analytics data is deleted).

const router = Router()
// The report page reads the links too; only the links page changes them.
const readers = [authRequired, allow('links', 'link-report')]
const writers = [authRequired, allow('links')]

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

router.get('/admin', ...readers, async (req, res) => {
  const since = new Date(Date.now() - 7 * 86400000)
  const [links, recent] = await Promise.all([
    prisma.shortLink.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 }),
    prisma.shortLinkClick.groupBy({ by: ['linkId'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
  ])
  const last7 = new Map(recent.map((r) => [r.linkId, r._count._all]))
  res.json(links.map((l) => withUrl(l, last7.get(l.id) || 0)))
})

router.post('/admin', ...writers, async (req, res) => {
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

router.put('/admin/:id', ...writers, async (req, res) => {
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

// ---------- Report: per link and per title (/admin/reports?tab=links) ----------
// Clicks come from ShortLinkClick. What the visitors did next comes from the events their
// browser sent while it remembered the link (AnalyticsEvent.shortLink, from utm_link, kept
// 30 days like the campaign), and paid orders from Order.attribution.utm.utm_link. Only a
// link to a page of this site can be followed past the click.
// `title` or `link` narrows the daily trend and the pages to one title or one link.
router.get('/admin/report', ...readers, async (req, res) => {
  const { from, to } = reportRange(req.query)
  const links = await prisma.shortLink.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 })
  // `title` may be '' (the links without one), so its presence, not its text, picks it.
  const title = typeof req.query.title === 'string' ? titleKey({ title: req.query.title }) : null
  const slug = typeof req.query.link === 'string' ? cleanSlug(req.query.link) : ''
  const picked = slug ? links.filter((l) => l.slug === slug) : title != null ? links.filter((l) => titleKey(l) === title) : links
  const ids = picked.map((l) => l.id)
  const slugs = picked.map((l) => l.slug)

  const inRange = Prisma.sql`"createdAt" >= ${from} AND "createdAt" < ${to}`
  const events = Prisma.sql`e."shortLink" <> '' AND e."createdAt" >= ${from} AND e."createdAt" < ${to}`
  const tally = Prisma.sql`COUNT(DISTINCT e."visitorId") FILTER (WHERE e."name" = 'page_view')::int AS visitors,
      COUNT(*) FILTER (WHERE e."name" = 'page_view')::int AS views,
      COUNT(DISTINCT e."visitorId") FILTER (WHERE e."name" = 'form_submit')::int AS submitters,
      COUNT(*) FILTER (WHERE e."name" = 'form_submit')::int AS forms`
  const orderLink = Prisma.sql`COALESCE("attribution"->'utm'->>'utm_link', '')`
  const paidAt = Prisma.sql`COALESCE("paidAt", "createdAt")`
  // An empty pick (a title no link has) matches nothing rather than everything.
  const pickedEvents = slugs.length ? Prisma.sql`e."shortLink" IN (${Prisma.join(slugs)})` : Prisma.sql`FALSE`
  const pickedClicks = ids.length ? Prisma.sql`"linkId" IN (${Prisma.join(ids)})` : Prisma.sql`FALSE`

  // Questionnaires started in the range by a browser that still carried the link (attribution.utm.utm_link).
  const qLink = Prisma.sql`COALESCE("attribution"->'utm'->>'utm_link', '')`

  const [clicks, visits, titleVisits, orders, questionnaires, dailyClicks, dailyVisits, pages] = await Promise.all([
    prisma.$queryRaw`SELECT "linkId", COUNT(*)::int AS clicks FROM "ShortLinkClick" WHERE ${inRange} GROUP BY "linkId"`,
    prisma.$queryRaw`SELECT e."shortLink" AS key, ${tally} FROM "AnalyticsEvent" e WHERE ${events} GROUP BY e."shortLink"`,
    prisma.$queryRaw`SELECT regexp_replace(btrim(l."title"), '\s+', ' ', 'g') AS key, ${tally}
      FROM "AnalyticsEvent" e JOIN "ShortLink" l ON l."slug" = e."shortLink" WHERE ${events} GROUP BY 1`,
    prisma.$queryRaw`SELECT ${orderLink} AS slug, COUNT(*)::int AS paid, COALESCE(SUM("total"), 0)::bigint AS revenue
      FROM "Order" WHERE "status" = 'PAID' AND ${paidAt} >= ${from} AND ${paidAt} < ${to} AND ${orderLink} <> '' GROUP BY 1`,
    prisma.$queryRaw`SELECT ${qLink} AS slug, COUNT(*)::int AS started,
        COUNT(*) FILTER (WHERE "status" = 'COMPLETED')::int AS completed,
        COUNT(DISTINCT "phone") FILTER (WHERE "status" = 'COMPLETED')::int AS people
      FROM "QuestionnaireSubmission" WHERE ${inRange} AND ${qLink} <> '' GROUP BY 1`,
    prisma.$queryRaw`SELECT ${TEHRAN_DAY} AS day, COUNT(*)::int AS clicks FROM "ShortLinkClick" WHERE ${inRange} AND ${pickedClicks} GROUP BY day`,
    prisma.$queryRaw`SELECT to_char(((e."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tehran'), 'YYYY-MM-DD') AS day,
        COUNT(DISTINCT e."visitorId")::int AS visitors
      FROM "AnalyticsEvent" e WHERE ${events} AND ${pickedEvents} AND e."name" = 'page_view' GROUP BY day`,
    // The pages those visitors opened, and the forms they sent there.
    prisma.$queryRaw`SELECT e."path", ${tally} FROM "AnalyticsEvent" e
      WHERE ${events} AND ${pickedEvents} AND e."path" <> '' AND e."name" IN ('page_view', 'form_submit')
      GROUP BY e."path" ORDER BY visitors DESC, views DESC LIMIT 100`,
  ])

  const { byLink, byTitle } = linkReportRows({ links, clicks, visits, titleVisits, orders, questionnaires })
  const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0)
  const visitorsOn = new Map(dailyVisits.map((d) => [d.day, d.visitors]))
  const clicksOn = new Map(dailyClicks.map((d) => [d.day, d.clicks]))
  const days = [...new Set([...visitorsOn.keys(), ...clicksOn.keys()])].map((day) => ({ day, clicks: clicksOn.get(day) || 0, visitors: visitorsOn.get(day) || 0 }))
  res.json({
    range: { from, to: new Date(to.getTime() - 1) },
    pick: slug ? { link: slug } : title != null ? { title } : null,
    totals: {
      links: links.length,
      clicks: sum(byLink, 'clicks'),
      paid: sum(byLink, 'paid'),
      revenue: sum(byLink, 'revenue'),
      qStarted: sum(byLink, 'qStarted'),
      qCompleted: sum(byLink, 'qCompleted'),
    },
    byTitle,
    byLink,
    daily: rangeDays(from, to, days, ['clicks', 'visitors']),
    pages,
  })
})

// One link's clicks: per Tehran day over `days`, and per device and referring site.
router.get('/admin/:id/stats', ...readers, async (req, res) => {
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
