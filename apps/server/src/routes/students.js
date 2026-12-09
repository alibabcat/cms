import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { cleanStudent, cleanVideo, publicVideos } from '../lib/instructors.js'

// Students and their testimonial videos: admin CRUD behind /admin/students, and one
// public read of published videos. A video is public only when it and its student are
// both PUBLISHED; the consent record never leaves the admin routes.

const router = Router()

function notFound(res, e, what) {
  if (e?.code === 'P2025') return res.status(404).json({ message: `${what} یافت نشد` })
  if (e?.code === 'P2003') return res.status(400).json({ message: 'مدرس یا دانشجوی انتخاب‌شده وجود ندارد' })
  throw e
}

// ---------- Public ----------

// Published videos; `?instructor=<id>` keeps one instructor's.
router.get('/videos', async (req, res) => {
  const where = { status: 'PUBLISHED', student: { status: 'PUBLISHED' } }
  if (req.query.instructor) where.instructorId = Number(req.query.instructor)
  const rows = await prisma.studentVideo.findMany({ where, include: { student: true } })
  res.json(publicVideos(rows))
})

// ---------- Admin: students ----------

router.get('/admin/all', authRequired, adminOnly, async (req, res) => {
  const rows = await prisma.student.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'desc' }],
    include: { videos: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], include: { instructor: { select: { id: true, name: true } } } } },
  })
  res.json(rows)
})

router.post('/', authRequired, adminOnly, async (req, res) => {
  const { data, error } = cleanStudent(req.body)
  if (error) return res.status(400).json({ message: error })
  res.status(201).json(await prisma.student.create({ data }))
})

router.put('/:id', authRequired, adminOnly, async (req, res) => {
  const { data, error } = cleanStudent(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  try {
    res.json(await prisma.student.update({ where: { id: Number(req.params.id) }, data }))
  } catch (e) {
    notFound(res, e, 'دانشجو')
  }
})

// Deletes the student's videos with them (onDelete: Cascade).
router.delete('/:id', authRequired, adminOnly, async (req, res) => {
  try {
    await prisma.student.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch (e) {
    notFound(res, e, 'دانشجو')
  }
})

// ---------- Admin: a student's videos ----------

router.post('/:id/videos', authRequired, adminOnly, async (req, res) => {
  const { data, error } = cleanVideo(req.body)
  if (error) return res.status(400).json({ message: error })
  try {
    res.status(201).json(await prisma.studentVideo.create({ data: { ...data, studentId: Number(req.params.id) } }))
  } catch (e) {
    notFound(res, e, 'دانشجو')
  }
})

router.put('/videos/:videoId', authRequired, adminOnly, async (req, res) => {
  const { data, error } = cleanVideo(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  try {
    res.json(await prisma.studentVideo.update({ where: { id: Number(req.params.videoId) }, data }))
  } catch (e) {
    notFound(res, e, 'ویدئو')
  }
})

router.delete('/videos/:videoId', authRequired, adminOnly, async (req, res) => {
  try {
    await prisma.studentVideo.delete({ where: { id: Number(req.params.videoId) } })
    res.json({ ok: true })
  } catch (e) {
    notFound(res, e, 'ویدئو')
  }
})

export default router
