import { Router } from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import { prisma } from '../config.js'
import { authRequired, allow, hasPermission } from '../middleware/auth.js'
import { cleanReview, displayOrder, publicInstructor } from '../lib/instructors.js'
import { erpTeachers, forCourse } from '../lib/erp-teachers.js'
import { readPickerSettings } from '../lib/picker-settings.js'
import { audit, changedFields } from '../lib/audit.js'

// «الان وقتشه» instructors. The teachers themselves, their classes and capacity are the
// ERP's (catalog → «مدیریت مدرسین», and each product's «مدرسین»); this API reads them
// (lib/erp-teachers.js) and adds what this site keeps: published student videos and
// written reviews, attributed by ERP teacher id. Only active teachers reach the site.

const router = Router()

const editors = [authRequired, allow('instructors')]
// The students page picks a student's teacher from the same list.
const listReaders = [authRequired, allow('instructors', 'students')]
const canPublish = (req) => hasPermission(req, 'publish')
const VIDEO_WHERE = { status: 'PUBLISHED', student: { status: 'PUBLISHED' } }

/** The ERP down with nothing cached: answers 503 and returns null. */
async function teachersOr503(res) {
  try {
    return await erpTeachers()
  } catch (e) {
    console.warn('[instructors] ERP teacher list unavailable:', e.message)
    res.status(503).json({ message: 'فهرست مدرسین در دسترس نیست؛ کمی بعد دوباره تلاش کنید' })
    return null
  }
}

// ---------- Public ----------

// Active teachers: mentors first, then teachers in the ERP's order, or rotated daily when
// the picker settings say so. `?course=<erpProductId>` keeps one course's, each with that
// course's class and `seats` ({ capacity, taken, remaining, full }). With `&videos=1` as
// well, each teacher carries their published student videos, for the course page's
// «تجربه دانشجویان».
router.get('/', async (req, res) => {
  const rows = await teachersOr503(res)
  if (!rows) return
  const rotate = (await readPickerSettings()).order === 'rotate'
  const list = req.query.course ? forCourse(rows, req.query.course, { rotate }) : displayOrder(rows, { rotate })
  if (req.query.course && req.query.videos === '1') {
    const ids = list.map((r) => r.id)
    const videos = ids.length
      ? await prisma.studentVideo.findMany({ where: { ...VIDEO_WHERE, teacherId: { in: ids } }, include: { student: true } })
      : []
    return res.json(list.map((row) => publicInstructor({ ...row, videos: videos.filter((v) => v.teacherId === row.id) })))
  }
  res.json(list.map((row) => publicInstructor(row)))
})

// The ERP's import of the instructors this site kept before the move (all of them,
// published or not). Same token the ERP already uses for /orders/erp-deposits.
router.get('/erp-export', async (req, res) => {
  const expected = process.env.ERP_WEBSITE_PAYMENT_TOKEN || ''
  if (!expected) return res.status(503).json({ message: 'ERP_WEBSITE_PAYMENT_TOKEN تنظیم نشده است' })
  const presented = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const digest = (s) => createHash('sha256').update(s).digest()
  if (!presented || !timingSafeEqual(digest(presented), digest(expected))) return res.status(401).json({ message: 'توکن نامعتبر است' })
  const rows = await prisma.instructor.findMany({ orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }] })
  res.json({ data: rows.map(({ id, createdAt, updatedAt, approvedAt, approvedBy, ...row }) => row) })
})

// One active teacher with their published student videos and reviews.
router.get('/:slug', async (req, res, next) => {
  if (req.params.slug === 'admin') return next()
  const rows = await teachersOr503(res)
  if (!rows) return
  const row = rows.find((r) => r.slug === String(req.params.slug).toLowerCase())
  if (!row) return res.status(404).json({ message: 'مدرس یافت نشد' })
  const [videos, reviews] = await Promise.all([
    prisma.studentVideo.findMany({ where: { ...VIDEO_WHERE, teacherId: row.id }, include: { student: true } }),
    prisma.instructorReview.findMany({ where: { teacherId: row.id } }),
  ])
  res.json(publicInstructor({ ...row, videos, reviews }))
})

// ---------- Panel ----------

// The teachers as the panel lists them (read only: they are edited in the ERP), with how
// many student videos and reviews this site holds for each.
router.get('/admin/all', ...listReaders, async (req, res) => {
  const rows = await teachersOr503(res)
  if (!rows) return
  const [videos, reviews] = await Promise.all([
    prisma.studentVideo.groupBy({ by: ['teacherId'], where: { teacherId: { not: null } }, _count: { _all: true } }),
    prisma.instructorReview.groupBy({ by: ['teacherId'], where: { teacherId: { not: null } }, _count: { _all: true } }),
  ])
  const count = (groups, id) => groups.find((g) => g.teacherId === id)?._count._all ?? 0
  res.json(rows.map((r) => ({ ...r, _count: { videos: count(videos, r.id), reviews: count(reviews, r.id) } })))
})

// ---------- Reviews (MP-10), by ERP teacher id ----------

/** An editor writes drafts; approving or publishing a review is an admin's. */
function reviewStatusAllowed(req, data) {
  return !data.status || data.status === 'DRAFT' || canPublish(req)
}

router.get('/:teacherId/reviews', ...editors, async (req, res) => {
  res.json(await prisma.instructorReview.findMany({ where: { teacherId: String(req.params.teacherId) }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }))
})

router.post('/:teacherId/reviews', ...editors, async (req, res) => {
  const { data, error } = cleanReview(req.body)
  if (error) return res.status(400).json({ message: error })
  if (!reviewStatusAllowed(req, data)) return res.status(403).json({ message: 'تأیید و انتشار نظر فقط با مدیر است' })
  const teacherId = String(req.params.teacherId)
  const rows = await teachersOr503(res)
  if (!rows) return
  if (!rows.some((r) => r.id === teacherId)) return res.status(404).json({ message: 'مدرس یافت نشد' })
  const row = await prisma.instructorReview.create({ data: { ...data, teacherId } })
  await audit(req, 'review.create', 'review', row.id, `مدرس ${teacherId}: ${row.authorName}`)
  res.status(201).json(row)
})

router.put('/reviews/:reviewId', ...editors, async (req, res) => {
  const { data, error } = cleanReview(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  if (!reviewStatusAllowed(req, data)) return res.status(403).json({ message: 'تأیید و انتشار نظر فقط با مدیر است' })
  const id = Number(req.params.reviewId)
  const before = await prisma.instructorReview.findUnique({ where: { id } })
  if (!before) return res.status(404).json({ message: 'نظر یافت نشد' })
  // An editor's change to a published review takes it back to draft for an admin to check.
  if (!canPublish(req) && before.status !== 'DRAFT') data.status = 'DRAFT'
  const row = await prisma.instructorReview.update({ where: { id }, data })
  await audit(req, 'review.update', 'review', id, changedFields(data))
  res.json(row)
})

router.delete('/reviews/:reviewId', ...editors, async (req, res) => {
  const before = await prisma.instructorReview.findUnique({ where: { id: Number(req.params.reviewId) } })
  if (!before) return res.status(404).json({ message: 'نظر یافت نشد' })
  if (before.status !== 'DRAFT' && !canPublish(req)) return res.status(403).json({ message: 'حذف نظر تأییدشده فقط با مدیر است' })
  await prisma.instructorReview.delete({ where: { id: before.id } })
  await audit(req, 'review.delete', 'review', before.id, before.authorName)
  res.json({ ok: true })
})

export default router
