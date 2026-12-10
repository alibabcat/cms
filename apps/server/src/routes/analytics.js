import express, { Router } from 'express'
import { Prisma } from '@prisma/client'
import { prisma } from '../config.js'
import { authRequired, allowRoles, getClientIp } from '../middleware/auth.js'
import { cleanEvents, optedOut, makeLimiter, reportRange, instructorRows, rate, FUNNEL, EVENT_LABEL, DEVICES } from '../lib/analytics.js'
import { audit } from '../lib/audit.js'
import { toCsv, sendCsv } from '../lib/csv.js'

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

// sendBeacon posts text/plain, which express.json() leaves alone.
router.post('/events', express.text({ type: 'text/plain', limit: '32kb' }), async (req, res) => {
  if (optedOut(req)) return res.status(204).end()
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
})

// ---------- Report ----------

const readers = [authRequired, allowRoles('ANALYST')]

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
    prisma.instructor.findMany({ where: { type: 'TEACHER' }, select: { slug: true, name: true, courseIds: true } }),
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

router.get('/report', ...readers, async (req, res) => {
  res.json(await buildReport(req.query))
})

router.get('/report/export', ...readers, async (req, res) => {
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

export default router
