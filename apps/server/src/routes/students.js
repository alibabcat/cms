import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly, allowRoles } from '../middleware/auth.js'
import { cleanStudent, cleanVideo, publicVideos, videoPublishBlocker } from '../lib/instructors.js'
import { audit, changedFields } from '../lib/audit.js'
import { canPublish } from '../lib/roles.js'
import { toCsv, sendCsv } from '../lib/csv.js'
import { erpTeachers } from '../lib/erp-teachers.js'

// Students and their testimonial videos: admin CRUD behind /admin/students, and one
// public read of published videos. A video is public only when it and its student are
// both PUBLISHED; the consent record never leaves the admin routes.
//
// An editor (lib/roles.js) may add and change students and videos as drafts; marking
// them approved or published, and deleting what is no longer a draft, is an admin's. A
// video stating a financial result is published only with its evidence and risk note
// (videoPublishBlocker, SV-13).

const router = Router()
const editors = [authRequired, allowRoles('EDITOR')]

/** An editor's write: anything they set to APPROVED/PUBLISHED is refused. */
function statusAllowed(req, data) {
  return !data.status || data.status === 'DRAFT' || canPublish(req.user?.role)
}
const NOT_YOURS = 'تأیید و انتشار فقط با مدیر است'

/** An editor's change to an approved or published row sends it back to draft for review. */
function backToDraft(req, before, data) {
  if (!canPublish(req.user?.role) && before.status !== 'DRAFT') data.status = 'DRAFT'
}

function notFound(res, e, what) {
  if (e?.code === 'P2025') return res.status(404).json({ message: `${what} یافت نشد` })
  if (e?.code === 'P2003') return res.status(400).json({ message: 'مدرس یا دانشجوی انتخاب‌شده وجود ندارد' })
  throw e
}

// ---------- Public ----------

/** ERP teacher id → name, for the panel; empty when the ERP cannot be asked. */
async function teacherNames() {
  const rows = await erpTeachers().catch(() => [])
  return new Map(rows.map((t) => [t.id, t.name]))
}

// Published videos; `?instructor=<ERP teacher id>` keeps one teacher's.
router.get('/videos', async (req, res) => {
  const where = { status: 'PUBLISHED', student: { status: 'PUBLISHED' } }
  if (req.query.instructor) where.teacherId = String(req.query.instructor)
  const rows = await prisma.studentVideo.findMany({ where, include: { student: true } })
  res.json(publicVideos(rows))
})

// ---------- Admin: students ----------

router.get('/admin/all', ...editors, async (req, res) => {
  const rows = await prisma.student.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'desc' }],
    include: { videos: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
  })
  const names = await teacherNames()
  res.json(rows.map((s) => ({ ...s, videos: s.videos.map((v) => ({ ...v, instructor: v.teacherId ? { id: v.teacherId, name: names.get(v.teacherId) || 'مدرس غیرفعال' } : null })) })))
})

// Without the consent notes: they stay in the panel (TC-11).
router.get('/admin/export', authRequired, adminOnly, async (req, res) => {
  const rows = await prisma.studentVideo.findMany({
    orderBy: [{ studentId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    include: { student: true },
  })
  const names = await teacherNames()
  const STATUS = { DRAFT: 'پیش‌نویس', APPROVED: 'تأیید شده', PUBLISHED: 'منتشر شده' }
  await audit(req, 'student.export', 'student', '', `${rows.length} ویدئو`)
  sendCsv(res, 'student-videos', toCsv([
    ['دانشجو', (v) => v.student.name],
    ['رضایت انتشار نام', (v) => (v.student.showName ? 'بله' : 'خیر')],
    ['دوره', (v) => v.student.courseLabel],
    ['زمان شرکت', (v) => v.student.attendedAt],
    ['وضعیت دانشجو', (v) => STATUS[v.student.status] || v.student.status],
    ['عنوان ویدئو', (v) => v.title],
    ['مدرس', (v) => (v.teacherId ? names.get(v.teacherId) || v.teacherId : '')],
    ['مدت (ثانیه)', (v) => v.durationSec ?? ''],
    ['ادعای مالی', (v) => (v.financialClaim ? 'بله' : 'خیر')],
    ['شاخص', (v) => (v.featured ? 'بله' : 'خیر')],
    ['وضعیت ویدئو', (v) => STATUS[v.status] || v.status],
    ['آخرین تغییر', (v) => v.updatedAt],
  ], rows))
})

router.post('/', ...editors, async (req, res) => {
  const { data, error } = cleanStudent(req.body)
  if (error) return res.status(400).json({ message: error })
  if (!statusAllowed(req, data)) return res.status(403).json({ message: NOT_YOURS })
  const row = await prisma.student.create({ data })
  await audit(req, 'student.create', 'student', row.id, row.name)
  res.status(201).json(row)
})

router.put('/:id', ...editors, async (req, res) => {
  const { data, error } = cleanStudent(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  if (!statusAllowed(req, data)) return res.status(403).json({ message: NOT_YOURS })
  const id = Number(req.params.id)
  const before = await prisma.student.findUnique({ where: { id } })
  if (!before) return res.status(404).json({ message: 'دانشجو یافت نشد' })
  backToDraft(req, before, data)
  try {
    const row = await prisma.student.update({ where: { id }, data })
    await audit(req, 'student.update', 'student', id, `${row.name}: ${changedFields(data)}`)
    res.json(row)
  } catch (e) {
    notFound(res, e, 'دانشجو')
  }
})

// Deletes the student's videos with them (onDelete: Cascade).
router.delete('/:id', ...editors, async (req, res) => {
  const before = await prisma.student.findUnique({ where: { id: Number(req.params.id) } })
  if (!before) return res.status(404).json({ message: 'دانشجو یافت نشد' })
  if (before.status !== 'DRAFT' && !canPublish(req.user?.role)) return res.status(403).json({ message: 'حذف دانشجوی تأییدشده فقط با مدیر است' })
  try {
    await prisma.student.delete({ where: { id: before.id } })
    await audit(req, 'student.delete', 'student', before.id, before.name)
    res.json({ ok: true })
  } catch (e) {
    notFound(res, e, 'دانشجو')
  }
})

// ---------- Admin: a student's videos ----------

router.post('/:id/videos', ...editors, async (req, res) => {
  const { data, error } = cleanVideo(req.body)
  if (error) return res.status(400).json({ message: error })
  if (!statusAllowed(req, data)) return res.status(403).json({ message: NOT_YOURS })
  if (data.status === 'PUBLISHED') {
    const blocker = videoPublishBlocker(data)
    if (blocker) return res.status(400).json({ message: blocker })
  }
  try {
    const row = await prisma.studentVideo.create({ data: { ...data, studentId: Number(req.params.id) } })
    await audit(req, 'video.create', 'video', row.id, row.title)
    res.status(201).json(row)
  } catch (e) {
    notFound(res, e, 'دانشجو')
  }
})

router.put('/videos/:videoId', ...editors, async (req, res) => {
  const { data, error } = cleanVideo(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  if (!statusAllowed(req, data)) return res.status(403).json({ message: NOT_YOURS })
  const id = Number(req.params.videoId)
  const before = await prisma.studentVideo.findUnique({ where: { id } })
  if (!before) return res.status(404).json({ message: 'ویدئو یافت نشد' })
  backToDraft(req, before, data)
  // Checked on the video as it will be after this change.
  const after = { ...before, ...data }
  if (after.status === 'PUBLISHED') {
    const blocker = videoPublishBlocker(after)
    if (blocker) return res.status(400).json({ message: blocker })
  }
  try {
    const row = await prisma.studentVideo.update({ where: { id }, data })
    await audit(req, 'video.update', 'video', id, `${row.title}: ${changedFields(data)}`)
    res.json(row)
  } catch (e) {
    notFound(res, e, 'ویدئو')
  }
})

router.delete('/videos/:videoId', ...editors, async (req, res) => {
  const before = await prisma.studentVideo.findUnique({ where: { id: Number(req.params.videoId) } })
  if (!before) return res.status(404).json({ message: 'ویدئو یافت نشد' })
  if (before.status !== 'DRAFT' && !canPublish(req.user?.role)) return res.status(403).json({ message: 'حذف ویدئوی تأییدشده فقط با مدیر است' })
  try {
    await prisma.studentVideo.delete({ where: { id: before.id } })
    await audit(req, 'video.delete', 'video', before.id, before.title)
    res.json({ ok: true })
  } catch (e) {
    notFound(res, e, 'ویدئو')
  }
})

export default router
