import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly, allowRoles } from '../middleware/auth.js'
import {
  cleanInstructor,
  cleanReview,
  publicInstructor,
  teachesCourse,
  displayOrder,
  workflowStatus,
  touchesContent,
} from '../lib/instructors.js'
import { readPickerSettings } from '../lib/picker-settings.js'
import { audit, changedFields } from '../lib/audit.js'
import { canPublish } from '../lib/roles.js'
import { toCsv, sendCsv } from '../lib/csv.js'

// «الان وقتشه» instructors: public reads for the course page and /instructors/<slug>,
// and the panel's routes behind /admin/instructors.
//
// Publishing is draft → approved → published (AD-13). An editor (lib/roles.js) writes
// drafts; only an admin approves and publishes. Editing an approved draft before it is
// published sends it back to draft, so what goes live is what was approved. A preview
// (AD-12) shows any instructor, published or not, to a signed-in panel account.

const router = Router()

const VIDEOS = { include: { student: true } }
const PUBLIC_INCLUDE = { videos: VIDEOS, reviews: true }
const editors = [authRequired, allowRoles('EDITOR')]

function prismaError(res, e) {
  if (e?.code === 'P2002') return res.status(400).json({ message: 'این نامک برای مدرس دیگری ثبت شده است' })
  if (e?.code === 'P2025') return res.status(404).json({ message: 'یافت نشد' })
  throw e
}

const withStatus = (row) => ({ ...row, status: workflowStatus(row) })

// ---------- Public ----------

// Published instructors: mentors first, then teachers in the admin's order, or rotated
// daily when the picker settings say so. `?course=<erpProductId>` keeps one course's.
router.get('/', async (req, res) => {
  const [rows, settings] = await Promise.all([prisma.instructor.findMany({ where: { published: true } }), readPickerSettings()])
  const course = req.query.course
  const list = course ? rows.filter((r) => teachesCourse(r, course)) : rows
  res.json(displayOrder(list, { rotate: settings.order === 'rotate' }).map(publicInstructor))
})

// One published instructor with their published student videos and reviews.
router.get('/:slug', async (req, res, next) => {
  if (req.params.slug === 'admin') return next()
  const row = await prisma.instructor.findFirst({
    where: { slug: String(req.params.slug).toLowerCase(), published: true },
    include: PUBLIC_INCLUDE,
  })
  if (!row) return res.status(404).json({ message: 'مدرس یافت نشد' })
  res.json(publicInstructor(row))
})

// ---------- Panel ----------

router.get('/admin/all', ...editors, async (req, res) => {
  const rows = await prisma.instructor.findMany({
    orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    include: { _count: { select: { videos: true, reviews: true } } },
  })
  res.json(rows.map(withStatus))
})

// The page as the public would see it, for any instructor: the website calls this with
// the visitor's session cookie when /instructors/<slug>?preview=1 is opened from the panel.
router.get('/admin/preview/:slug', authRequired, allowRoles('EDITOR', 'ANALYST'), async (req, res) => {
  const row = await prisma.instructor.findFirst({ where: { slug: String(req.params.slug).toLowerCase() }, include: PUBLIC_INCLUDE })
  if (!row) return res.status(404).json({ message: 'مدرس یافت نشد' })
  res.json({ ...publicInstructor(row), status: workflowStatus(row) })
})

router.get('/admin/export', authRequired, adminOnly, async (req, res) => {
  const rows = await prisma.instructor.findMany({
    orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    include: { _count: { select: { videos: true, reviews: true } } },
  })
  const STATUS = { DRAFT: 'پیش‌نویس', APPROVED: 'تأیید شده', PUBLISHED: 'منتشر شده' }
  await audit(req, 'instructor.export', 'instructor', '', `${rows.length} ردیف`)
  sendCsv(res, 'instructors', toCsv([
    ['شناسه', (r) => r.id],
    ['نامک', (r) => r.slug],
    ['نام', (r) => r.name],
    ['نوع', (r) => (r.type === 'MENTOR' ? 'مدرس ناظر' : 'مدرس')],
    ['عنوان', (r) => r.title],
    ['سابقه بازار', (r) => r.marketExperience],
    ['سابقه تدریس', (r) => r.teachingExperience],
    ['برنامه کلاس', (r) => r.scheduleText],
    ['نوع برگزاری', (r) => r.classMode],
    ['دوره‌ها (ERP)', (r) => (Array.isArray(r.courseIds) ? r.courseIds.join(' ') : '')],
    ['ویدئوی دانشجو', (r) => r._count.videos],
    ['نظرات', (r) => r._count.reviews],
    ['وضعیت', (r) => STATUS[workflowStatus(r)]],
    ['تأیید توسط', (r) => r.approvedBy || ''],
    ['ترتیب', (r) => r.sortOrder],
    ['آخرین تغییر', (r) => r.updatedAt],
  ], rows))
})

router.post('/', ...editors, async (req, res) => {
  const { data, error } = cleanInstructor(req.body)
  if (error) return res.status(400).json({ message: error })
  try {
    const row = await prisma.instructor.create({ data })
    await audit(req, 'instructor.create', 'instructor', row.id, row.name)
    res.status(201).json(withStatus(row))
  } catch (e) {
    prismaError(res, e)
  }
})

router.put('/:id', ...editors, async (req, res) => {
  const { data, error } = cleanInstructor(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  const id = Number(req.params.id)
  const before = await prisma.instructor.findUnique({ where: { id } })
  if (!before) return res.status(404).json({ message: 'مدرس یافت نشد' })
  // An approved draft that changes needs approving again.
  if (!before.published && before.approvedAt && touchesContent(data)) Object.assign(data, { approvedAt: null, approvedBy: null })
  try {
    const row = await prisma.instructor.update({ where: { id }, data })
    await audit(req, 'instructor.update', 'instructor', id, `${row.name}: ${changedFields(data)}`)
    res.json(withStatus(row))
  } catch (e) {
    prismaError(res, e)
  }
})

/**
 * Moves an instructor through the workflow: approve, publish, unpublish, or back to
 * draft. Admin only. Publishing needs an approval first (or the row to be live already).
 */
router.post('/:id/workflow', authRequired, adminOnly, async (req, res) => {
  const id = Number(req.params.id)
  const action = String(req.body?.action || '')
  const row = await prisma.instructor.findUnique({ where: { id } })
  if (!row) return res.status(404).json({ message: 'مدرس یافت نشد' })
  const by = req.user?.name || req.user?.email || 'مدیر'
  let data
  if (action === 'approve') data = { approvedAt: new Date(), approvedBy: by }
  else if (action === 'publish') {
    if (!row.approvedAt) return res.status(400).json({ message: 'ابتدا تغییرات را تأیید کنید، سپس منتشر کنید' })
    data = { published: true }
  } else if (action === 'unpublish') data = { published: false }
  else if (action === 'draft') data = { published: false, approvedAt: null, approvedBy: null }
  else return res.status(400).json({ message: 'عملیات نامعتبر است' })
  const updated = await prisma.instructor.update({ where: { id }, data })
  await audit(req, `instructor.${action}`, 'instructor', id, row.name)
  res.json(withStatus(updated))
})

// Their student videos stay, unattributed (onDelete: SetNull); their reviews go.
router.delete('/:id', authRequired, adminOnly, async (req, res) => {
  try {
    const row = await prisma.instructor.delete({ where: { id: Number(req.params.id) } })
    await audit(req, 'instructor.delete', 'instructor', row.id, row.name)
    res.json({ ok: true })
  } catch (e) {
    prismaError(res, e)
  }
})

// ---------- Reviews (MP-10) ----------

/** An editor writes drafts; approving or publishing a review is an admin's. */
function reviewStatusAllowed(req, data) {
  return !data.status || data.status === 'DRAFT' || canPublish(req.user?.role)
}

router.get('/:id/reviews', ...editors, async (req, res) => {
  res.json(await prisma.instructorReview.findMany({ where: { instructorId: Number(req.params.id) }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }))
})

router.post('/:id/reviews', ...editors, async (req, res) => {
  const { data, error } = cleanReview(req.body)
  if (error) return res.status(400).json({ message: error })
  if (!reviewStatusAllowed(req, data)) return res.status(403).json({ message: 'تأیید و انتشار نظر فقط با مدیر است' })
  try {
    const row = await prisma.instructorReview.create({ data: { ...data, instructorId: Number(req.params.id) } })
    await audit(req, 'review.create', 'review', row.id, `مدرس ${row.instructorId}: ${row.authorName}`)
    res.status(201).json(row)
  } catch (e) {
    if (e?.code === 'P2003') return res.status(404).json({ message: 'مدرس یافت نشد' })
    throw e
  }
})

router.put('/reviews/:reviewId', ...editors, async (req, res) => {
  const { data, error } = cleanReview(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  if (!reviewStatusAllowed(req, data)) return res.status(403).json({ message: 'تأیید و انتشار نظر فقط با مدیر است' })
  const id = Number(req.params.reviewId)
  const before = await prisma.instructorReview.findUnique({ where: { id } })
  if (!before) return res.status(404).json({ message: 'نظر یافت نشد' })
  // An editor's change to a published review takes it back to draft for an admin to check.
  if (!canPublish(req.user?.role) && before.status !== 'DRAFT') data.status = 'DRAFT'
  const row = await prisma.instructorReview.update({ where: { id }, data })
  await audit(req, 'review.update', 'review', id, changedFields(data))
  res.json(row)
})

router.delete('/reviews/:reviewId', ...editors, async (req, res) => {
  const before = await prisma.instructorReview.findUnique({ where: { id: Number(req.params.reviewId) } })
  if (!before) return res.status(404).json({ message: 'نظر یافت نشد' })
  if (before.status !== 'DRAFT' && !canPublish(req.user?.role)) return res.status(403).json({ message: 'حذف نظر تأییدشده فقط با مدیر است' })
  try {
    const row = await prisma.instructorReview.delete({ where: { id: Number(req.params.reviewId) } })
    await audit(req, 'review.delete', 'review', row.id, row.authorName)
    res.json({ ok: true })
  } catch (e) {
    prismaError(res, e)
  }
})

export default router
