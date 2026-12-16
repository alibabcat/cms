import express, { Router } from 'express'
import { Prisma } from '@prisma/client'
import { prisma, JWT_SECRET } from '../config.js'
import { authRequired, allow as allowPerm, getClientIp } from '../middleware/auth.js'
import { cleanEvents, makeLimiter, reportRange, instructorRows, rate, FUNNEL, EVENT_LABEL, DEVICES, orderSums, withSales, formRows } from '../lib/analytics.js'
import { erpTeachers } from '../lib/erp-teachers.js'
import { audit } from '../lib/audit.js'
import { normalizeUtmDate } from '../lib/utm.js'
import { toCsv, sendCsv } from '../lib/csv.js'
import { SESSION_COOKIE, readCookie } from '../lib/session.js'
import { linkVisitor, visitorJourney, cleanVisitorId } from '../services/visitor-journey.js'
import jwt from 'jsonwebtoken'

// «الان وقتشه» analytics: the browser's events in, and the report (BI-01..15) out, for an
// admin or an analyst (lib/roles.js).
//
// What the site can count itself: visits, the picker, profiles, videos, choices and
// how many reached the registration form, all from events; and payments on the course,
// from this site's orders (a PAID order is a paid بیعانه or pre-registration). A final
// registration is the ERP's, and an order does not yet record which teacher was chosen,
// so the report shows choices per teacher and payments per course.

const router = Router()
const allow = makeLimiter()

// A browser seen signed in is tied to the account (services/visitor-journey.js), at most
// once an hour per browser and account, from the session cookie alone: no database
// read on the hot path.
const recentlyLinked = new Map()
function linkSignedIn(req, visitorId) {
  const token = readCookie(req, SESSION_COOKIE)
  if (!token) return
  let userId
  try {
    userId = Number(jwt.verify(token, JWT_SECRET)?.id)
  } catch {
    return
  }
  if (!Number.isInteger(userId) || userId <= 0) return
  const key = `${visitorId}:${userId}`
  const now = Date.now()
  if (recentlyLinked.get(key) > now) return
  recentlyLinked.set(key, now + 3600_000)
  if (recentlyLinked.size > 50_000) for (const [k, until] of recentlyLinked) if (until < now) recentlyLinked.delete(k)
  linkVisitor(visitorId, userId)
}

/**
 * Stores a batch of the browser's events. Mounted at /api/s/e (index.js), a path ad
 * blockers have no rule for, and at the old /api/analytics/events for pages still open
 * on an earlier bundle.
 */
export const ingestEvents = [express.text({ type: 'text/plain', limit: '32kb' }), async (req, res) => {
  let body = req.body
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    try {
      body = JSON.parse(String(body))
    } catch {
      return res.status(400).json({ message: 'invalid body' })
    }
  }
  const { rows, error } = cleanEvents(body)
  if (error) return res.status(400).json({ message: error })
  if (!rows.length) return res.status(204).end()
  if (!allow(getClientIp(req), rows.length)) return res.status(429).json({ message: 'too many events' })
  try {
    await prisma.analyticsEvent.createMany({ data: rows })
  } catch (e) {
    // A lost event is not worth a visitor's error; it is logged.
    console.error('[analytics] could not store events:', e.message)
  }
  res.status(204).end()
  linkSignedIn(req, rows[0].visitorId)
}]

// sendBeacon posts text/plain, which express.json() leaves alone.
router.post('/events', ...ingestEvents)

// ---------- Report ----------

const reportReaders = [authRequired, allowPerm('instructor-report')]
const pageReaders = [authRequired, allowPerm('page-report')]
// One visitor's path is shown beside the reports, and beside a questionnaire, a message or an order.
const journeyReaders = [authRequired, allowPerm('instructor-report', 'page-report', 'questionnaires', 'messages', 'orders')]

function filters(q) {
  const { from, to } = reportRange(q)
  const parts = [Prisma.sql`"createdAt" >= ${from} AND "createdAt" < ${to}`]
  if (DEVICES.includes(q.device)) parts.push(Prisma.sql`"device" = ${q.device}`)
  if (typeof q.course === 'string' && q.course) parts.push(Prisma.sql`"courseId" = ${q.course}`)
  return { from, to, where: Prisma.join(parts, ' AND ') }
}

async function buildReport(q) {
  const { from, to, where } = filters(q)
  const instructorFilter = typeof q.instructor === 'string' && q.instructor ? Prisma.sql` AND "instructor" = ${q.instructor}` : Prisma.empty

  const [totals, perInstructor, videos, sources, devices, instructors] = await Promise.all([
    prisma.$queryRaw`SELECT "name", COUNT(*)::int AS events, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where}${instructorFilter} GROUP BY "name"`,
    prisma.$queryRaw`SELECT "name", "instructor", COUNT(*)::int AS events, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where}${instructorFilter} AND "instructor" <> '' GROUP BY "name", "instructor"`,
    prisma.$queryRaw`SELECT "videoId", "instructor",
        COUNT(*) FILTER (WHERE "name" = 'video_play')::int AS plays,
        COUNT(*) FILTER (WHERE "name" = 'video_complete')::int AS completes,
        COUNT(DISTINCT "visitorId") FILTER (WHERE "name" = 'video_play')::int AS viewers
      FROM "AnalyticsEvent" WHERE ${where}${instructorFilter} AND "name" IN ('video_play', 'video_complete') AND "videoId" <> ''
      GROUP BY "videoId", "instructor" ORDER BY plays DESC LIMIT 100`,
    prisma.$queryRaw`SELECT "source", "medium", "campaign",
        COUNT(DISTINCT "visitorId") FILTER (WHERE "name" = 'course_view')::int AS visitors,
        COUNT(DISTINCT "visitorId") FILTER (WHERE "name" = 'instructor_choose')::int AS chose,
        COUNT(DISTINCT "visitorId") FILTER (WHERE "name" = 'checkout_view')::int AS checkout
      FROM "AnalyticsEvent" WHERE ${where}${instructorFilter} GROUP BY "source", "medium", "campaign" ORDER BY visitors DESC LIMIT 100`,
    prisma.$queryRaw`SELECT "device", "name", COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where}${instructorFilter} GROUP BY "device", "name"`,
    // Teachers now live in the ERP; the report still names them when it cannot be asked.
    erpTeachers().then((rows) => rows.filter((t) => t.type === 'TEACHER')).catch(() => []),
  ])

  const total = Object.fromEntries(totals.map((t) => [t.name, { events: t.events, visitors: t.visitors }]))
  const funnel = FUNNEL.map((name, i) => {
    const visitors = total[name]?.visitors || 0
    const prev = i > 0 ? total[FUNNEL[i - 1]]?.visitors || 0 : null
    return { name, label: EVENT_LABEL[name], events: total[name]?.events || 0, visitors, fromPrevious: prev == null ? null : rate(visitors, prev) }
  })
  const other = ['video_play', 'video_complete', 'compare_add', 'favorite_add', 'consult_request'].map((name) => ({
    name,
    label: EVENT_LABEL[name],
    events: total[name]?.events || 0,
    visitors: total[name]?.visitors || 0,
  }))

  const deviceTable = DEVICES.concat('').map((device) => {
    const v = (n) => devices.find((d) => d.device === device && d.name === n)?.visitors || 0
    return { device: device || 'unknown', courseViews: v('course_view'), chosen: v('instructor_choose'), checkout: v('checkout_view') }
  }).filter((d) => d.courseViews || d.chosen || d.checkout)

  // Payments on the courses that have teachers: this site's orders, by when they were placed.
  const courseIds = typeof q.course === 'string' && q.course
    ? [q.course]
    : [...new Set(instructors.flatMap((i) => (Array.isArray(i.courseIds) ? i.courseIds.map(String) : [])))]
  let orders = { started: 0, paid: 0, failed: 0, paidAmount: 0 }
  if (courseIds.length) {
    const grouped = await prisma.order.groupBy({
      by: ['status'],
      where: { createdAt: { gte: from, lt: to }, items: { some: { erpProductId: { in: courseIds } } } },
      _count: { _all: true },
      _sum: { total: true },
    })
    const s = (st) => grouped.find((g) => g.status === st)
    orders = {
      started: grouped.reduce((n, g) => n + g._count._all, 0),
      paid: s('PAID')?._count._all || 0,
      failed: (s('FAILED')?._count._all || 0) + (s('CANCELED')?._count._all || 0),
      // Only what the gateway verified (BI-11).
      paidAmount: s('PAID')?._sum.total || 0,
    }
  }
  const chosen = total.instructor_choose?.visitors || 0
  return {
    range: { from, to: new Date(to.getTime() - 1) },
    definitions: {
      visitor: 'بازدیدکننده یکتا: یک مرورگر (شناسه تصادفی ذخیره‌شده در مرورگر) در بازه انتخاب‌شده، صرف‌نظر از تعداد بازدید.',
      chosen: '«انتخاب مدرس» یعنی زدن دکمه انتخاب پیش از ثبت‌نام؛ ثبت‌نام یا پرداخت نیست.',
      paid: 'پرداخت موفق: سفارش‌های این سایت برای دوره‌های دارای مدرس که درگاه تأیید کرده است (بیعانه یا پیش‌ثبت‌نام). ثبت‌نام قطعی در ERP ثبت می‌شود.',
    },
    funnel,
    other,
    instructors: instructorRows(perInstructor, instructors.filter((i) => !q.instructor || i.slug === q.instructor)),
    videos,
    sources: sources.map((s) => ({ ...s, source: s.source || 'ناشناخته' })),
    devices: deviceTable,
    orders: { ...orders, choiceToPaid: rate(orders.paid, chosen) },
  }
}

router.get('/report', ...reportReaders, async (req, res) => {
  res.json(await buildReport(req.query))
})

router.get('/report/export', ...reportReaders, async (req, res) => {
  const r = await buildReport(req.query)
  await audit(req, 'analytics.export', 'analytics', '', `${req.query.from || ''} تا ${req.query.to || ''}`)
  const pct = (v) => (v == null ? '' : `${v}%`)
  const funnelRows = r.funnel.map((f) => ({ kind: 'قیف', name: f.label, a: f.visitors, b: f.events, c: pct(f.fromPrevious) }))
  const teacherRows = r.instructors.map((i) => ({
    kind: 'مدرس',
    name: i.name,
    a: i.profileViews,
    b: i.chosen,
    c: pct(i.profileToChoice),
    i,
  }))
  const sourceRows = r.sources.map((s) => ({ kind: 'منبع', name: [s.source, s.medium, s.campaign].filter(Boolean).join(' / '), a: s.visitors, b: s.chose, c: s.checkout }))
  const orderRow = [{ kind: 'پرداخت', name: 'سفارش‌های دوره‌های دارای مدرس', a: r.orders.paid, b: r.orders.started, c: r.orders.paidAmount }]
  sendCsv(res, 'alan-vaghteshe-report', toCsv([
    ['بخش', (x) => x.kind],
    ['عنوان', (x) => x.name],
    ['مقدار ۱ (بازدیدکننده / بازدید پروفایل / پرداخت موفق)', (x) => x.a],
    ['مقدار ۲ (رویداد / انتخاب / سفارش)', (x) => x.b],
    ['مقدار ۳ (نرخ / مبلغ پرداخت‌شده)', (x) => x.c],
    ['انتخاب کارت', (x) => x.i?.cardSelects ?? ''],
    ['شروع ویدئو', (x) => x.i?.videoPlays ?? ''],
    ['پایان ویدئو', (x) => x.i?.videoCompletes ?? ''],
    ['ورود به ثبت‌نام', (x) => x.i?.checkout ?? ''],
    ['درخواست مشاوره', (x) => x.i?.consults ?? ''],
  ], [...funnelRows, ...teacherRows, ...sourceRows, ...orderRow]))
})

// ---------- Pages and UTM ----------
// Every public page the browser opened (`page_view`), per page and per campaign: which
// pages a UTM link brought people to, and where their visits started.

// The UTM filters. '-' asks for visitors who came without that value.
const UTM_FILTERS = [['source', '"source"', (v) => v.toLowerCase()], ['medium', '"medium"', (v) => v.toLowerCase()], ['campaign', '"campaign"'], ['utmDate', '"utmDate"', normalizeUtmDate], ['content', '"content"']]

function pageFilters(q, { withUtm = true, name = 'page_view' } = {}) {
  const { from, to } = reportRange(q)
  const names = [].concat(name)
  const parts = [Prisma.sql`"name" IN (${Prisma.join(names)}) AND "createdAt" >= ${from} AND "createdAt" < ${to}`]
  if (DEVICES.includes(q.device)) parts.push(Prisma.sql`"device" = ${q.device}`)
  if (typeof q.path === 'string' && q.path.trim()) parts.push(Prisma.sql`"path" ILIKE ${`%${q.path.trim().slice(0, 200)}%`}`)
  if (withUtm) {
    for (const [key, column, normalize = (v) => v] of UTM_FILTERS) {
      const value = typeof q[key] === 'string' ? q[key].trim() : ''
      if (!value) continue
      parts.push(Prisma.sql`${Prisma.raw(column)} = ${value === '-' ? '' : normalize(value).slice(0, 150)}`)
    }
  }
  return { from, to, where: Prisma.join(parts, ' AND ') }
}

// Paid orders, credited to the campaign the buyer's browser remembered (Order.attribution).
const ORDER_UTM = {
  source: Prisma.sql`lower(COALESCE("attribution"->'utm'->>'utm_source', ''))`,
  medium: Prisma.sql`lower(COALESCE("attribution"->'utm'->>'utm_medium', ''))`,
  campaign: Prisma.sql`COALESCE("attribution"->'utm'->>'utm_campaign', '')`,
  utmDate: Prisma.sql`COALESCE("attribution"->'utm'->>'utm_date', '')`,
  content: Prisma.sql`COALESCE("attribution"->'utm'->>'utm_content', '')`,
}

function orderFilters(q) {
  const { from, to } = reportRange(q)
  const paid = Prisma.sql`COALESCE("paidAt", "createdAt")`
  const parts = [Prisma.sql`"status" = 'PAID' AND ${paid} >= ${from} AND ${paid} < ${to}`]
  for (const [key, , normalize = (v) => v] of UTM_FILTERS) {
    const value = typeof q[key] === 'string' ? q[key].trim() : ''
    if (value) parts.push(Prisma.sql`${ORDER_UTM[key]} = ${value === '-' ? '' : normalize(value).slice(0, 150)}`)
  }
  return Prisma.join(parts, ' AND ')
}

const TEHRAN = Prisma.sql`(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tehran')`
const TEHRAN_DAY = Prisma.sql`to_char(${TEHRAN}, 'YYYY-MM-DD')`
const TEHRAN_FIRST = Prisma.sql`to_char(MIN(${TEHRAN}), 'YYYY-MM-DD')`
const TEHRAN_LAST = Prisma.sql`to_char(MAX(${TEHRAN}), 'YYYY-MM-DD')`

export async function buildPagesReport(q, { matrixLimit = 300 } = {}) {
  const { from, to, where } = pageFilters(q)
  const { where: unfiltered } = pageFilters(q, { withUtm: false })
  const { where: clickWhere } = pageFilters(q, { name: 'click' })
  const { where: formWhere } = pageFilters(q, { name: ['form_start', 'form_submit', 'form_abandon'] })
  const { where: leaveWhere } = pageFilters(q, { name: 'page_leave' })
  const orderWhere = orderFilters(q)
  const [totals, daily, pages, landings, byCampaign, byUtmDate, bySource, campaignByDate, campaignByDay, matrix, options, engagement, clicks, forms, orderTotals, ordersByUtm] = await Promise.all([
    prisma.$queryRaw`SELECT COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors,
        COUNT(DISTINCT "visitorId") FILTER (WHERE "campaign" <> '' OR "source" <> '')::int AS "utmVisitors"
      FROM "AnalyticsEvent" WHERE ${where}`,
    prisma.$queryRaw`SELECT ${TEHRAN_DAY} AS day, COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors,
        COUNT(DISTINCT "visitorId") FILTER (WHERE "campaign" <> '' OR "source" <> '')::int AS "utmVisitors"
      FROM "AnalyticsEvent" WHERE ${where} GROUP BY day ORDER BY day`,
    prisma.$queryRaw`SELECT "path", COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where} AND "path" <> '' GROUP BY "path" ORDER BY visitors DESC, views DESC LIMIT 200`,
    // Where each visitor's first view in the range was: the page their visit started on.
    prisma.$queryRaw`SELECT "path", COUNT(*)::int AS entries FROM (
        SELECT DISTINCT ON ("visitorId") "visitorId", "path" FROM "AnalyticsEvent" WHERE ${where} ORDER BY "visitorId", "createdAt"
      ) first GROUP BY "path"`,
    // Every campaign on the site, with the sources and link dates it came through.
    prisma.$queryRaw`SELECT "campaign", COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors, COUNT(DISTINCT "path")::int AS pages,
        array_remove(array_agg(DISTINCT "source"), '') AS sources, array_remove(array_agg(DISTINCT "utmDate"), '') AS dates,
        ${TEHRAN_FIRST} AS "firstDay", ${TEHRAN_LAST} AS "lastDay"
      FROM "AnalyticsEvent" WHERE ${where} GROUP BY "campaign" ORDER BY visitors DESC, views DESC LIMIT 200`,
    prisma.$queryRaw`SELECT "utmDate", COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors, COUNT(DISTINCT "path")::int AS pages,
        array_remove(array_agg(DISTINCT "campaign"), '') AS campaigns
      FROM "AnalyticsEvent" WHERE ${where} GROUP BY "utmDate" ORDER BY "utmDate" DESC LIMIT 200`,
    prisma.$queryRaw`SELECT "source", "medium", COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where} GROUP BY "source", "medium" ORDER BY visitors DESC LIMIT 100`,
    prisma.$queryRaw`SELECT "campaign", "utmDate", COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors, COUNT(DISTINCT "path")::int AS pages
      FROM "AnalyticsEvent" WHERE ${where} AND ("campaign" <> '' OR "utmDate" <> '')
      GROUP BY "campaign", "utmDate" ORDER BY "utmDate" DESC, visitors DESC LIMIT 300`,
    prisma.$queryRaw`SELECT ${TEHRAN_DAY} AS day, "campaign", COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where} AND "campaign" <> ''
      GROUP BY day, "campaign" ORDER BY day DESC, visitors DESC LIMIT 500`,
    prisma.$queryRaw`SELECT "path", "source", "medium", "campaign", "utmDate", "content",
        COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${where} AND "path" <> ''
      GROUP BY "path", "source", "medium", "campaign", "utmDate", "content" ORDER BY visitors DESC, views DESC LIMIT ${matrixLimit}`,
    // The filter lists, from the range alone so picking one value does not empty the others.
    prisma.$queryRaw`SELECT 'source' AS kind, "source" AS value, COUNT(DISTINCT "visitorId")::int AS visitors FROM "AnalyticsEvent" WHERE ${unfiltered} GROUP BY "source"
      UNION ALL SELECT 'campaign', "campaign", COUNT(DISTINCT "visitorId")::int FROM "AnalyticsEvent" WHERE ${unfiltered} GROUP BY "campaign"
      UNION ALL SELECT 'utmDate', "utmDate", COUNT(DISTINCT "visitorId")::int FROM "AnalyticsEvent" WHERE ${unfiltered} GROUP BY "utmDate"`,
    // How long each visitor read each page in all (a hidden tab reports its time so far,
    // so one visit can leave several rows) and how far down they got, averaged per page.
    prisma.$queryRaw`SELECT "path", COUNT(*)::int AS readers, ROUND(AVG(sec))::int AS "avgSec", ROUND(AVG(scroll))::int AS "avgScroll" FROM (
        SELECT "visitorId", "path", SUM("durationSec") AS sec, MAX("scrollPct") AS scroll
        FROM "AnalyticsEvent" WHERE ${leaveWhere} AND "path" <> '' GROUP BY "visitorId", "path"
      ) v GROUP BY "path"`,
    prisma.$queryRaw`SELECT "kind", "label", "target", COUNT(*)::int AS clicks, COUNT(DISTINCT "visitorId")::int AS visitors, COUNT(DISTINCT "path")::int AS pages
      FROM "AnalyticsEvent" WHERE ${clickWhere} GROUP BY "kind", "label", "target" ORDER BY visitors DESC, clicks DESC LIMIT 150`,
    prisma.$queryRaw`SELECT "kind" AS form, "path", "name", COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "AnalyticsEvent" WHERE ${formWhere} GROUP BY "kind", "path", "name"`,
    prisma.$queryRaw`SELECT COUNT(*)::int AS paid, COALESCE(SUM("total"), 0)::bigint AS revenue,
        COUNT(*) FILTER (WHERE ${ORDER_UTM.campaign} <> '' OR ${ORDER_UTM.source} <> '')::int AS "utmPaid",
        COALESCE(SUM("total") FILTER (WHERE ${ORDER_UTM.campaign} <> '' OR ${ORDER_UTM.source} <> ''), 0)::bigint AS "utmRevenue"
      FROM "Order" WHERE ${orderWhere}`,
    prisma.$queryRaw`SELECT ${ORDER_UTM.source} AS source, ${ORDER_UTM.medium} AS medium, ${ORDER_UTM.campaign} AS campaign, ${ORDER_UTM.utmDate} AS "utmDate",
        COUNT(*)::int AS paid, COALESCE(SUM("total"), 0)::bigint AS revenue
      FROM "Order" WHERE ${orderWhere} GROUP BY 1, 2, 3, 4`,
  ])
  const entries = new Map(landings.map((l) => [l.path, l.entries]))
  const leaves = new Map(engagement.map((l) => [l.path, l]))
  const sales = orderSums(ordersByUtm)
  const optionList = (kind) => options.filter((o) => o.kind === kind && o.value).sort((a, b) => b.visitors - a.visitors).slice(0, 100).map((o) => ({ value: o.value, visitors: o.visitors }))
  return {
    range: { from, to: new Date(to.getTime() - 1) },
    totals: totals[0] || { views: 0, visitors: 0, utmVisitors: 0 },
    daily,
    pages: pages.map((p) => ({ ...p, entries: entries.get(p.path) || 0, avgSec: leaves.get(p.path)?.avgSec ?? null, avgScroll: leaves.get(p.path)?.avgScroll ?? null })),
    byCampaign: withSales(byCampaign, sales.byCampaign, (r) => r.campaign, (key) => ({ campaign: key, views: 0, visitors: 0, pages: 0, sources: [], dates: [], firstDay: null, lastDay: null })),
    byUtmDate: withSales(byUtmDate, sales.byUtmDate, (r) => r.utmDate, (key) => ({ utmDate: key, views: 0, visitors: 0, pages: 0, campaigns: [] })),
    bySource: withSales(bySource, sales.bySource, (r) => `${r.source}|${r.medium}`, (key) => ({ source: key.split('|')[0], medium: key.split('|')[1], views: 0, visitors: 0 })),
    campaignByDate: withSales(campaignByDate, sales.byCampaignDate, (r) => `${r.campaign}|${r.utmDate}`, (key) => ({ campaign: key.split('|')[0], utmDate: key.split('|')[1], views: 0, visitors: 0, pages: 0 }), (key) => key !== '|'),
    orders: { ...(orderTotals[0] ? { paid: orderTotals[0].paid, revenue: Number(orderTotals[0].revenue), utmPaid: orderTotals[0].utmPaid, utmRevenue: Number(orderTotals[0].utmRevenue) } : { paid: 0, revenue: 0, utmPaid: 0, utmRevenue: 0 }) },
    clicks,
    forms: formRows(forms),
    campaignByDay,
    matrix,
    // Dates newest first (1405_09_10 sorts as text); the others by visitors.
    options: { source: optionList('source'), campaign: optionList('campaign'), utmDate: optionList('utmDate').sort((a, b) => b.value.localeCompare(a.value)) },
  }
}

// One person's path through the site: by a browser id, or by a site account (every
// browser it signed in from). Shown on a questionnaire, a message or an order.
router.get('/journey', ...journeyReaders, async (req, res) => {
  const visitorId = cleanVisitorId(String(req.query.visitorId || ''))
  const userId = Number(req.query.userId)
  if (!visitorId && !(Number.isInteger(userId) && userId > 0)) return res.status(400).json({ message: 'visitorId or userId is required' })
  res.json({ journey: await visitorJourney({ visitorIds: visitorId ? [visitorId] : [], userId: Number.isInteger(userId) && userId > 0 ? userId : undefined }) })
})

router.get('/pages', ...pageReaders, async (req, res) => {
  res.json(await buildPagesReport(req.query))
})

router.get('/pages/export', ...pageReaders, async (req, res) => {
  const r = await buildPagesReport(req.query, { matrixLimit: 10000 })
  await audit(req, 'analytics.export', 'analytics', 'pages', `${req.query.from || ''} تا ${req.query.to || ''}`)
  sendCsv(res, 'page-utm-report', toCsv([
    ['صفحه', (x) => x.path],
    ['utm_source', (x) => x.source],
    ['utm_medium', (x) => x.medium],
    ['utm_campaign', (x) => x.campaign],
    ['utm_date', (x) => x.utmDate],
    ['utm_content', (x) => x.content],
    ['بازدید', (x) => x.views],
    ['بازدیدکننده یکتا', (x) => x.visitors],
  ], r.matrix))
})

export default router
